/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {event,id,money,move,post,roundRatio,toCents,toCount,today} from '../dist/core.mjs';
import {AppError} from '../dist/domain.mjs';

const need=(ok,status,message)=>{if(!ok)throw new AppError(status,message);};
const stale='The count preview changed or expired. Refresh the company, recount and review again.';
const signed=n=>(n>0?'+':'')+n;
const limit=999_999_999_999_999;

function calculate(s,user,v,date){
  need(user?.role==='owner',403,'Only the owner can reconcile a physical count.');
  need(v?.rev===s.rev,409,stale);
  need(!s.booksClosed||date>s.booksClosed,409,'The books are closed for this date.');
  const product=s.products.find(p=>p.id===v.id&&!p.archived);
  need(product,422,'Choose an active product.');
  const {stock,value,sku,name}=product;
  const reason=typeof v.reason==='string'?v.reason.trim():'';
  need(reason&&reason.length<=100&&!/[\x00-\x1f\x7f]/.test(reason),422,'Enter a reason of up to 100 characters.');
  let counted;
  try{
    if(!['number','string'].includes(typeof v.counted))throw new Error();
    counted=toCount(v.counted);
  }catch{throw new AppError(422,'Count the whole units on hand, from 0 to 1,000,000.');}
  const delta=counted-stock;
  let amount=0, cost='';
  if(!stock&&delta>0){
    let unit;
    try{if(typeof v.cost==='string')unit=toCents(v.cost);}catch{}
    need(unit>0,422,'Enter a positive unit cost for stock found at zero on hand.');
    cost=v.cost.trim();
    amount=unit*delta;
  }else{
    need(v.cost===undefined||v.cost==='',422,'Do not enter a cost when there is already stock or no increase.');
    // Round the whole variance once, never a displayed unit cost times quantity.
    if(delta)amount=Math.sign(delta)*roundRatio(value,Math.abs(delta),stock);
  }
  need(Number.isSafeInteger(amount)&&value+amount<=limit,422,'This count exceeds the supported inventory value.');
  return {id:product.id,rev:s.rev,date,sku,name,stock,value,counted,cost,reason,delta,amount,closing:value+amount};
}

export function createPhysicalCount(){
  // Per-server secret: restarting invalidates unposted previews, not committed retries.
  const secret=randomBytes(32);
  const sign=(user,count,expires)=>createHmac('sha256',secret)
    .update(JSON.stringify([user.id,count,expires])).digest('hex');
  function preview(s,user,input){
    const count=calculate(s,user,input,today());
    const expires=Date.now()+5*60_000;
    return {count,expires,signature:sign(user,count,expires)};
  }
  // Called only inside the command transaction, after any exact retry is resolved.
  function commit(s,user,{count,expires,signature,confirmed}){
    const c=calculate(s,user,count,today());
    need(confirmed===true,422,'Check the counted quantity and confirm the difference.');
    const unchanged=Object.keys(c).length===Object.keys(count).length
      &&Object.keys(c).every(key=>Object.hasOwn(count,key)&&count[key]===c[key]);
    need(Number.isSafeInteger(expires)&&expires>Date.now()&&unchanged
      &&typeof signature==='string'&&/^[a-f0-9]{64}$/.test(signature)
      &&timingSafeEqual(Buffer.from(signature),Buffer.from(sign(user,c,expires))),409,stale);
    const ref='PC-'+id(), type='Physical count';
    if(c.delta){
      const product=s.products.find(p=>p.id===c.id);
      move(s,product,c.delta,c.amount,type,ref,c.date);
      const gain=Math.max(0,c.amount), loss=Math.max(0,-c.amount);
      if(gain||loss)post(s,type,ref,[['Inventory',gain,loss],['Stock adjustments',loss,gain]],c.date);
    }
    event(s,type,ref,c.date+' · '+c.sku+' · '+c.stock+' → '+c.counted+' ('+signed(c.delta)+
      ') · '+money(c.value)+' → '+money(c.closing)+' ('+(c.amount>0?'+':'')+money(c.amount)+
      ') · '+(c.cost?'unit cost ₹'+c.cost+' · ':'')+'rev '+c.rev+' · '+c.reason);
    Object.assign(s.audit[0],{id:id(),actor:user.id});
    return {next:s,result:ref};
  }
  return {preview,commit};
}
