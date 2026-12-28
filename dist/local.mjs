/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {blank,id,requireThat} from './core.mjs';
import {publicCheck,candidates,commandReply,AppError} from './domain.mjs';
import {migrate} from './erp.mjs';
import {valid,apply} from './operations.mjs';
const primary='default-company';
const key='shopx.active-company';
const access={owner:true,name:'Local workspace',permissions:[]};
let promise;
let active;
try {active=sessionStorage.getItem(key)||primary;} catch {active=primary;}
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
function storeDb() {
  if (!promise) promise=new Promise((resolve,reject)=>{
    const open=indexedDB.open('ShopX-TRP-Desk',1);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('companies',{keyPath:'id'});
      open.result.createObjectStore('writes',{keyPath:'id'});
    };
    open.onsuccess=()=>{open.result.onversionchange=()=>open.result.close();resolve(open.result);};
    open.onerror=()=>reject(open.error);
    open.onblocked=()=>reject(new Error('Close other ShopX tabs to finish the local database upgrade.'));
  });
  return promise;
}
async function transaction(mode,fn) {
  const db=await storeDb();
  const tx=db.transaction(['companies','writes'],mode);
  const done=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||new Error('The local operation was cancelled.'));
    tx.onerror=()=>reject(tx.error||new Error('The browser could not save this change.'));
  });
  const stores={companies:tx.objectStore('companies'),writes:tx.objectStore('writes')};
  try {
    const result=await fn(stores);
    await done;
    return result;
  } catch(error) {
    try {tx.abort();} catch {}
    await done.catch(()=>{});
    throw error;
  }
}
async function workspace() {
  return transaction('readwrite',async ({companies})=>{
    let entry=await req(companies.get(active));
    if (!entry || entry.sample) {
      active=primary;
      entry=await req(companies.get(primary));
    }
    if (!entry) {
      entry={id:primary,name:'My company',sample:false,workspace:migrate(blank('My company'))};
      await req(companies.add(entry));
    }
    const roster=await req(companies.getAll());
    return {workspace:valid(migrate(entry.workspace),false),access,
      company:{id:entry.id,sample:entry.sample},
      companies:roster.filter(c=>!c.sample).map(({id,name})=>({id,name}))};
  });
}
export async function pickCompany(selection) {
  const exists=await transaction('readonly',({companies})=>req(companies.getKey(selection)));
  requireThat(exists,'This workspace is unavailable.');
  active=selection;
  try {sessionStorage.setItem(key,active);} catch {}
}
export async function importCompany(snapshot) {
  const company=valid(migrate(structuredClone(snapshot)));
  requireThat(!company.demo&&!company.invoices.some(b=>b.demo),'Choose a backup from a live company.');
  company.rev=0;
  company.members=[];
  const entry={id:id(),name:company.store.name+' · restored',sample:false,workspace:company};
  await transaction('readwrite',({companies})=>req(companies.add(entry)));
  await pickCompany(entry.id);
}
export async function newCompany(name) {
  const title=String(name??'').trim().slice(0,90);
  requireThat(title,'Enter a company name.');
  const entry={id:id(),name:title,sample:false,workspace:migrate(blank(title))};
  await transaction('readwrite',({companies})=>req(companies.add(entry)));
  await pickCompany(entry.id);
}
export async function localRequest(path,body) {
  try {
    if (path.endsWith('/workspace')) return workspace();
    const data=JSON.parse(body);
    if (path.endsWith('/query')) {
      const current=(await workspace()).workspace;
      switch(data.query) {
        case 'verify': return {result:publicCheck(current,data)};
        case 'bank-candidates': return {result:candidates(current,access,data.id)};
        case 'bank-preview': {
          const {result}=apply(structuredClone(current),'bank-import',{text:data.text},access,{id:'local'});
          return {result:{added:result}};
        }
        case 'whatsapp': return {result:commandReply(current,access,data.command)};
        default: throw new AppError(404,'Unknown workspace query.');
      }
    }
    const company=active;
    const writeKey=company+':'+data.key;
    const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))),
      n=>n.toString(16).padStart(2,'0')).join('');
    const response=await transaction('readwrite',async ({companies,writes})=>{
      const entry=await req(companies.get(company));
      if (!entry) throw new AppError(409,'Select a workspace before saving.');
      const before=migrate(entry.workspace);
      const previous=await req(writes.get(writeKey));
      if (previous) {
        if (previous.fingerprint!==fingerprint) throw new AppError(409,'This action reference is already in use.');
        return {workspace:before,access,result:previous.result};
      }
      if (before.rev!==data.rev) throw new AppError(409,'This company changed in another tab. Refresh and review before retrying.');
      const {next,result}=apply(before,data.type,data.payload,access,{id:'local'});
      next.rev=data.rev+1;
      valid(next,data.type==='restore');
      await req(companies.put({...entry,name:next.store.name,workspace:next}));
      // Do not keep duplicate copies of financial records in the retry register.
      await req(writes.put({id:writeKey,fingerprint,result,at:Date.now()}));
      return {workspace:next,access,result};
    });
    return response;
  } catch(error) {
    if (error instanceof AppError) throw error;
    if (error?.name==='QuotaExceededError') throw new AppError(507,'Browser storage is full. Export a backup before freeing space.');
    if (error?.name==='SecurityError'||error?.name==='InvalidStateError') {
      throw new AppError(503,'This browser has blocked local storage. Open ShopX in a regular browser tab.');
    }
    throw new AppError(422,error.message||'The action could not be saved.');
  }
}
