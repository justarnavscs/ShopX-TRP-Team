/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {event,id} from '../dist/core.mjs';
import {AppError} from '../dist/domain.mjs';
import {apply} from '../dist/operations.mjs';
import {splitCSVRow} from './csv-row.mjs';

const columns=['name','phone','gstin','address'];
export const CUSTOMER_TEMPLATE=columns.join(',')+'\r\n';
const stale='This customer review changed or expired. Refresh and preview the CSV again.';
const need=(ok,status,message)=>{if(!ok)throw new AppError(status,message);};
const cleanName=s=>s.normalize('NFKC').replace(/\p{Cf}/gu,'').trim().replace(/\s+/gu,' ').toLowerCase();
const phoneKey=phone=>phone.replace(/\D/g,'').replace(/^(?:0091|91|0)(?=\d{10}$)/,'');
const keys=p=>['name:'+cleanName(p.name),...(p.phone?['phone:'+phoneKey(p.phone)]:[]),
  ...(p.gstin?['gstin:'+p.gstin.trim().toUpperCase()]:[])];
function parseRow(line){
  const values=splitCSVRow(line,columns.length,'Use all four columns, including blank fields.');
  if(values.some(value=>/^[=+@-]/.test(cleanName(value))||/[\p{Cc}\p{Cs}\uFFFD\u202A-\u202E\u2066-\u2069]/u.test(value))){
    throw new Error('Remove formula prefixes, invalid characters or hidden controls.');
  }
  const [name,phone,gstin,address]=values;
  if(!cleanName(name)||name.length>90)throw new Error('Enter a customer name up to 90 characters.');
  if(/^pty-\d+$/.test(cleanName(name)))throw new Error('Use a customer name, not a party code.');
  if(phone&&!/^\d{7,15}$/.test(phone))throw new Error('Use 7–15 phone digits without symbols, or leave blank.');
  if(gstin&&!/^\d{2}[a-zA-Z]{5}\d{4}[a-zA-Z][a-zA-Z0-9][zZ][a-zA-Z0-9]$/.test(gstin))throw new Error('Use a 15-character GSTIN in the expected format, or leave blank.');
  if(address.length>240)throw new Error('Address cannot exceed 240 characters.');
  return {name,phone,gstin:gstin.toUpperCase(),address};
}

export function reviewCustomers(csv,s){
  need(typeof csv==='string'&&csv.length&&Buffer.byteLength(csv,'utf8')<=200_000,400,'Choose a nonempty UTF-8 CSV up to 200,000 bytes.');
  const lines=csv.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').split('\n');
  if(lines.at(-1)==='')lines.pop();
  need(lines.length<=301,400,'Import at most 300 customers per file.');
  const errors=[],rows=[];
  let errorCount=0;
  function issue(line,reason){if(++errorCount<=25)errors.push({line,reason});}
  if(lines[0]!==columns.join(','))issue(1,'Keep the exact four headers from the template in the same order.');
  else if(lines.length<2)issue(2,'Add at least one customer below the header.');
  else {
    const existing=new Set(s.parties.flatMap(keys)),seen=new Map();
    for(let i=1;i<lines.length;i++){
      const line=i+1;
      try {
        const customer=parseRow(lines[i]),ids=keys(customer);
        if(ids.some(key=>existing.has(key)))throw new Error('Name, phone or GSTIN matches an existing party, including suppliers and archived records.');
        const duplicate=ids.find(key=>seen.has(key));
        if(duplicate)throw new Error('Name, phone or GSTIN repeats line '+seen.get(duplicate)+'.');
        for(const key of ids)seen.set(key,line);
        rows.push({line,customer});
      }catch(error){issue(line,error.message);}
    }
  }
  if(errorCount)return {rows:[],errors,errorCount};
  const next=s.erpSeq.PTY??1;
  need(next+rows.length<1e12&&s.parties.length+rows.length<=100_000&&s.audit.length+rows.length+1<=100_000,
    422,'This batch exceeds a company record limit.');
  // Never attach a newly assigned party code to a legacy orphaned sale.
  const assigned=new Set(rows.map((_,i)=>'PTY-'+String(next+i).padStart(5,'0')));
  need(!s.invoices.some(b=>assigned.has(b.partyId)),409,'A receipt already refers to a new party code. Review the company records before importing.');
  return {rows,errors,errorCount};
}

export function createCustomerImport(){
  const secret=randomBytes(32);
  const sign=(user,rev,csv,expires)=>createHmac('sha256',secret)
    .update(JSON.stringify([user.id,rev,csv,expires])).digest('hex');
  function preview(s,user,{csv,rev}){
    need(user?.role==='owner',403,'Only the owner can import customers.');
    need(s.rev===rev,409,stale);
    const review=reviewCustomers(csv,s);
    if(review.errorCount)return review;
    const expires=Date.now()+600_000;
    return {...review,expires,signature:sign(user,s.rev,csv,expires)};
  }
  // Runs inside the standard command transaction after permissions, retry and revision checks.
  function commit(s,user,{csv,expires,signature,confirmed}){
    need(user?.role==='owner',403,'Only the owner can import customers.');
    need(confirmed===true,422,'Confirm the customer list before saving.');
    need(typeof csv==='string'&&Number.isSafeInteger(expires)&&expires>Date.now()
      &&typeof signature==='string'&&/^[a-f0-9]{64}$/.test(signature)
      &&timingSafeEqual(Buffer.from(signature),Buffer.from(sign(user,s.rev,csv,expires))),409,stale);
    const {rows,errorCount}=reviewCustomers(csv,s);
    need(!errorCount,409,stale);
    for(const {customer} of rows)apply(s,'party',{...customer,type:'Customer',creditLimit:'0'},{owner:true},user);
    event(s,'Imported new customers','Customer CSV',rows.length+' created · zero credit limit');
    Object.assign(s.audit[0],{id:id(),actor:user.id});
    return {next:s,result:{added:rows.length}};
  }
  return {preview,commit};
}
