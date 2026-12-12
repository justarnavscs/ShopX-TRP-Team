/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {parseCsv,today} from '../dist/core.mjs';
import {AppError} from '../dist/domain.mjs';
import {apply,valid} from '../dist/operations.mjs';

const HEADER='shopx_sale_ref,date_ist,method,sku,quantity,unit_inr,tax_percent,bill_total_inr';
const METHODS=['Cash','Card','Bank transfer'];
const MAX_BILLS=50,MAX_ROWS=250,MAX_BYTES=65536;
const SKU=/^[A-Z0-9][A-Z0-9._-]{0,31}$/;
const REF=/^[A-Z][A-Z0-9._-]{0,47}$/;
const fail=(message,status=422)=>{throw new AppError(status,message);};
const decimal=n=>Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');
function parseAmount(value,row){
  if(!/^(0|[1-9][0-9]{0,12})(\.[0-9]{1,2})?$/.test(value))fail('Row '+row+': enter an unsigned decimal with up to two decimal places.');
  const [whole,fraction='']=value.split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
function parse(text,date){
  if(typeof text!=='string'||Buffer.byteLength(text)>MAX_BYTES)fail('Select a sales-transfer CSV up to 64 KiB.');
  let records;
  try{records=parseCsv(text.replace(/^\uFEFF/,''));}catch{fail('Invalid CSV quoting. Use the sales-transfer template.');}
  const [head,...rows]=records;
  if(head?.length!==8||head.join(',')!==HEADER)fail('Use Sales transfer CSV, not a receipts report, journal or backup.');
  if(!rows.length||rows.length>MAX_ROWS)fail('Use 1–250 item lines per file.');
  const groups=new Map();
  for(const [index,row] of rows.entries()){
    const [ref,day,method,sku,quantity,unit,rate,total]=row,n=index+2;
    if(row.length!==8||!REF.test(ref)||!SKU.test(sku))fail('Row '+n+': check the reference, SKU and eight required fields.');
    if(day!==date)fail('Row '+n+': only '+date+' (today in India) is allowed.');
    if(!METHODS.includes(method))fail('Row '+n+': use Cash, Card or Bank transfer for an already paid sale.');
    if(!/^[1-9][0-9]{0,6}$/.test(quantity)||Number(quantity)>1_000_000)fail('Row '+n+': quantity must be 1–1,000,000 whole units.');
    const expected=parseAmount(total,n),tax=parseAmount(rate,n);
    if(!expected||tax>10000)fail('Row '+n+': check the positive bill total and 0–100% tax rate.');
    const bill=groups.get(ref)||{ref,day,method,total:expected,items:[]};
    if(bill.method!==method||bill.total!==expected)fail(ref+': repeat the same method and full bill total on each line.');
    if(bill.items.some(i=>i.sku===sku))fail(ref+': combine repeated quantities into one row per SKU.');
    bill.items.push({sku,quantity:Number(quantity),price:parseAmount(unit,n),tax});
    groups.set(ref,bill);
    if(groups.size>MAX_BILLS)fail('Use at most 50 bills per file.');
  }
  return [...groups.values()];
}

// Keep the reference on the posted invoice itself: it survives backup, return and void.
// Native receipts get a stable, opaque reference without exposing their verification secrets.
function reference(bill){
  if(bill.saleTransferRef!==undefined){
    if(typeof bill.saleTransferRef!=='string'||!REF.test(bill.saleTransferRef))fail('Invalid saved sale reference.',409);
    return bill.saleTransferRef;
  }
  return 'SXT-'+createHash('sha256').update(JSON.stringify([bill.id,bill.date,bill.payments[0]?.id])).digest('hex').slice(0,32).toUpperCase();
}
export function saleReferences(s){
  const map=new Map();
  for(const bill of s.invoices){
    const key=reference(bill);
    if(map.has(key))fail('Two receipts share a transfer reference. Review the company backup.',409);
    map.set(key,bill);
  }
  return map;
}
function eligible(b,date){
  return b.date===date&&!b.voided&&!b.credit&&!b.refunded&&!b.discount&&!b.demo&&!b.orderId&&!b.centre&&!b.partyId&&!b.due&&
    b.customer==='Walk-in customer'&&b.payments.length===1&&b.payments[0].date===date&&METHODS.includes(b.payments[0].method)&&
    b.payments[0].amount===b.total&&b.total>0&&b.rows.length<=MAX_ROWS&&new Set(b.rows.map(r=>r.sku)).size===b.rows.length&&
    b.rows.every(r=>SKU.test(r.sku)&&!r.discount);
}
function matches(b,entry){
  if(!eligible(b,entry.day)||b.total!==entry.total||b.payments[0].method!==entry.method||b.rows.length!==entry.items.length)return false;
  return entry.items.every(i=>b.rows.some(r=>r.sku===i.sku&&r.qty===i.quantity&&r.price===i.price&&r.rate===i.tax));
}
export function exportSales(s){
  const date=today(),files=[],returned=new Set(s.creditNotes.map(n=>n.billId));
  let skipped=0,count=0,lines=0;
  for(const [ref,b] of saleReferences(s)){
    if(b.date!==date)continue;
    if(returned.has(b.id)||!eligible(b,date)){skipped++;continue;}
    // The bounded ASCII fields below cannot start a spreadsheet formula or contain a delimiter.
    const rows=b.rows.map(r=>[ref,date,b.payments[0].method,r.sku,r.qty,decimal(r.price),decimal(r.rate),decimal(b.total)].join(','));
    if(!files.length||count===MAX_BILLS||lines+rows.length>MAX_ROWS){
      files.push({csv:HEADER+'\r\n',bills:0});count=0;lines=0;
    }
    const file=files.at(-1);
    file.csv+=rows.join('\r\n')+'\r\n';file.bills++;count++;lines+=rows.length;
  }
  return {date,files,skipped,template:HEADER+'\r\n'};
}
export function createSalesTransfer(){
  // Short-lived previews need no database writes. Restarting invalidates outstanding reviews.
  const key=randomBytes(32);
  const sign=(user,rev,date,expires,text)=>createHmac('sha256',key).update(JSON.stringify([user.id,rev,date,expires,text])).digest('hex');
  return (s,user,access,request,confirm)=>{
    const date=today(),text=request.csv;
    if(!access.owner)fail('Only the owner can transfer sales.',403);
    if(s.booksClosed&&date<=s.booksClosed)fail('Today is in a closed period.',409);
    const groups=parse(text,date),known=saleReferences(s);
    if(confirm){
      const {rev,expires,proof}=request;
      if(request.paid!==true||!Number.isSafeInteger(rev)||!Number.isSafeInteger(expires)||expires<=Date.now()||
          typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof)||!timingSafeEqual(Buffer.from(sign(user,rev,date,expires,text)),Buffer.from(proof))){
        fail('Review this file again and confirm that the payments were already received.',409);
      }
    }
    const existing=[],added=[],products=new Map(s.products.filter(p=>!p.archived).map(p=>[p.sku,p]));
    let total=0;
    for(const entry of groups){
      const {ref,method,items}=entry,prior=known.get(ref);
      if(prior){
        if(s.creditNotes.some(n=>n.billId===prior.id)||!matches(prior,entry))fail(ref+': reference already used for a different, voided or returned sale.',409);
        existing.push({ref,id:prior.id});continue;
      }
      if(confirm&&request.rev!==s.rev)fail('Company records changed. Preview again before posting.',409);
      const cart=items.map(i=>{
        const p=products.get(i.sku);
        if(!p||p.tax!==i.tax||p.price!==i.price)fail(ref+': check active SKU, price and tax for '+i.sku+'.');
        if(i.quantity>p.stock)fail(ref+': insufficient stock of '+i.sku+' for this batch.');
        return {id:p.id,quantity:i.quantity};
      });
      const {result}=apply(s,'sale',{cart,method},access,user);
      const b=s.invoices[0];
      if(b.id!==result||!matches(b,entry))fail(ref+': total does not match the current tax-inclusive bill. Check prices and date.');
      b.saleTransferRef=ref;
      Object.assign(s.audit[0],{action:'Imported paid sale',detail:ref+' · '+method+' · owner recorded external payment'});
      added.push({...entry,id:result});
      total+=b.total;
    }
    if(added.length)valid(s);
    if(today()!==date)fail('The date changed. Start a new preview.',409);
    const result={added,existing,total,date};
    if(confirm)return result;
    const expires=Date.now()+10*60_000;
    return {...result,rev:s.rev,expires,proof:sign(user,s.rev,date,expires,text)};
  };
}
