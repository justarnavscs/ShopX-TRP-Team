/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {METHODS,validDate,today,dateOffset,id,requireThat,toCount,toCents,roundRatio,post,event,
  move,paymentAccount,outstanding,returnShare} from './core.mjs';

import {BOOK_DEFAULTS,bookReport,saveVoucher,validateBooks,verifyBooks} from './books.mjs';
export {VOUCHER_TYPES,voucherAccounts} from './books.mjs';

export const COMPANY_DEFAULTS = {...BOOK_DEFAULTS,booksClosed:'',parties:[],purchases:[],purchaseOrders:[],creditNotes:[],debitNotes:[],vouchers:[],erpSeq:{}};
export function migrate(s) {
  return Object.assign(structuredClone(COMPANY_DEFAULTS),s);
}
const need = requireThat;
const clean = (v,max=90) => typeof v==='string'?v.trim().slice(0,max):'';
const total = (a,f) => a.reduce((n,x)=>n+f(x),0);
const safe = n => Number.isSafeInteger(n) && n>=0;
const text = (v,max=200) => typeof v==='string' && v.length<=max;
const ist = () => today();
const permittedDate = (s,d) => validDate(d) && d<=ist() && (!s.booksClosed||d>s.booksClosed);
export const amountDue = p => p.total-p.credit+p.refunded-total(p.payments,x=>x.amount);
const openDue = value => !value||validDate(value);
function sequence(s,prefix) {
  const next=s.erpSeq[prefix]||1;
  s.erpSeq[prefix]=next+1;
  return prefix+'-'+String(next).padStart(5,'0');
}
function dateFor(s,data) {
  const date=data.date||ist();
  need(permittedDate(s,date),'Choose a posting date in an open period, no later than today.');
  return date;
}
function party(s,key,type) {
  const p=s.parties.find(row=>row.id===key);
  need(p&&!p.archived&&(p.type===type||p.type==='Both'),'Choose an active '+type.toLowerCase()+'.');
  return p;
}
export function saleParty(s, input) {
  need(openDue(input.due),'Choose a valid due date.');
  const p=input.partyId?party(s,input.partyId,'Customer'):null;
  return {p,due:input.due||'',customer:p?.name||input.customer};
}
function saveParty(s,data) {
  const name=clean(data.name), type=data.type, gstin=clean(data.gstin,15).toUpperCase();
  need(name&&['Customer','Supplier','Both'].includes(type),'Enter a name and party type.');
  need(!gstin||/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin),'Enter a 15-character GSTIN in the expected format.');
  const ceiling=String(data.creditLimit??'').trim();
  const creditLimit=ceiling?toCents(ceiling):null;
  const fields={name,type,gstin,creditLimit,phone:clean(data.phone,28),address:clean(data.address,240)};
  const existing=s.parties.find(p=>p.id===data.id);
  need(!data.id||existing,'This party no longer exists.');
  need(!s.parties.some(p=>p.id!==data.id&&p.name.toLowerCase()===name.toLowerCase()),'A party already has this name.');
  if (existing) Object.assign(existing,fields);
  else s.parties.unshift({id:sequence(s,'PTY'),archived:false,...fields});
  event(s,existing?'Updated party':'Created party',name);
}
function purchaseRows(s,items) {
  need(Array.isArray(items)&&items.length>0&&items.length<=100,'Add 1 to 100 purchase lines.');
  need(new Set(items.map(x=>x.id)).size===items.length,'Use one line per product.');
  return items.map(item=>{
    const p=s.products.find(p=>p.id===item.id&&!p.archived);
    need(p,'An item is no longer available.');
    const qty=toCount(item.qty,1), cost=toCents(item.cost), rate=toCents(item.rate);
    need(rate<=10000,'Use a tax rate from 0% to 100%.');
    const net=cost*qty, tax=roundRatio(net,rate,10000);
    need(safe(net+tax),'A purchase amount exceeds the supported limit.');
    return {id:p.id,sku:p.sku,name:p.name,qty,cost,rate,net,tax};
  });
}
function purchaseValues(s,data,order) {
  const p=party(s,order?.partyId||data.partyId,'Supplier');
  const rows=order?.rows||purchaseRows(s,data.items);
  const net=total(rows,r=>r.net), tax=total(rows,r=>r.tax);
  need(safe(net+tax),'The purchase exceeds the supported limit.');
  need(openDue(data.due),'Choose a valid due date.');
  return {partyId:p.id,supplier:p.name,date:dateFor(s,data),due:data.due||'',vendorRef:clean(data.vendorRef),rows,net,tax,total:net+tax};
}
function createPurchaseOrder(s,data) {
  const order={...purchaseValues(s,data),id:sequence(s,'PO'),status:'Open',purchaseId:''};
  s.purchaseOrders.unshift(order); event(s,'Created purchase order',order.id);
  return order.id;
}
function receivePurchase(s,data) {
  const order=data.orderId?s.purchaseOrders.find(p=>p.id===data.orderId&&p.status==='Open'):null;
  need(!data.orderId||order,'The purchase order has already been processed.');
  need(!order||(data.date||ist())>=order.date,'A purchase cannot be posted before its order.');
  const bill={...purchaseValues(s,data,order),id:sequence(s,'PUR'),orderId:order?.id||'',payments:[],credit:0,refunded:0};
  need(data.method==='On account'||METHODS.includes(data.method),'Choose a payment method.');
  for (const row of bill.rows) {
    const p=s.products.find(p=>p.id===row.id&&!p.archived);
    need(p,'A product from this order is no longer available.');
    move(s,p,row.qty,row.net,'Purchase',bill.id,bill.date);
  }
  post(s,'Purchase',bill.id,[['Inventory',bill.net,0],['Input tax',bill.tax,0],['Accounts payable',0,bill.total]],bill.date);
  if (data.method!=='On account'&&bill.total) paySupplier(s,bill,{method:data.method},bill.total,bill.date);
  if (order) { order.status='Received'; order.purchaseId=bill.id; }
  s.purchases.unshift(bill); event(s,'Recorded purchase',bill.id);
  return bill.id;
}
function paySupplier(s,bill,data,amount,date) {
  need(bill&&METHODS.includes(data.method)&&amount>0&&amount<=amountDue(bill),'Payment must be positive and within the supplier balance.');
  bill.payments.push({date,amount,method:data.method});
  post(s,'Supplier payment',bill.id,[['Accounts payable',amount,0],[paymentAccount(data.method),0,amount]],date);
  event(s,'Paid supplier',bill.id);
}
function returnValues(s,original,notes,data) {
  need(original,'Choose an existing document.');
  const quantities=Array.isArray(data.items)?data.items:[];
  need(quantities.length>0 && new Set(quantities.map(x=>x.id)).size===quantities.length,'Choose one or more return items.');
  const date=dateFor(s,data);
  need(date>=original.date&&original.payments.every(p=>p.date<=date),'Post the return on or after the most recent payment.');
  const reason=clean(data.reason,150);
  need(reason,'Enter a reason for the return.');
  const rows=quantities.map(input=>{
    const line=original.rows.find(r=>r.id===input.id);
    const qty=toCount(input.qty,1);
    need(line,'This item is not in the original document.');
    const previous=total(notes,n=>total(n.rows.filter(l=>l.id===line.id),l=>l.qty));
    need(previous+qty<=line.qty,'The return quantity exceeds the remaining units.');
    const part=amount=>returnShare(amount,previous,qty,line.qty);
    return {id:line.id,sku:line.sku,name:line.name,qty,net:part(line.net),tax:part(line.tax),
      stockCost:Number.isSafeInteger(line.cost)?part(line.cost):0};
  });
  const net=total(rows,r=>r.net), tax=total(rows,r=>r.tax);
  return {date,reason,rows,net,tax,total:net+tax};
}
function creditSale(s,data) {
  const bill=s.invoices.find(b=>b.id===data.id&&!b.voided);
  const note={...returnValues(s,bill,s.creditNotes.filter(n=>n.billId===data.id),data),id:sequence(s,'CN'),billId:bill.id};
  const expected=outstanding(bill);
  const refund=Math.max(0,note.total-expected);
  need(!refund||METHODS.includes(data.method),'Choose the method used to refund the customer.');
  note.refund=refund; note.method=refund?data.method:'';
  for (const row of note.rows) {
    const p=s.products.find(x=>x.id===row.id);
    need(p,'The returned product no longer exists.');
    move(s,p,row.qty,row.stockCost,'Sales return',note.id,note.date);
  }
  const value=total(note.rows,r=>r.stockCost);
  const entry=post(s,'Sales return',note.id,[['Sales',note.net,0],['Tax payable',note.tax,0],
    ['Accounts receivable',0,note.total-refund],...(refund?[[paymentAccount(data.method),0,refund]]:[]),
    ['Inventory',value,0],['Cost of goods sold',0,value]],note.date);
  if(entry&&bill.centre)entry.centres=entry.lines.map(()=>bill.centre);
  bill.credit=(bill.credit||0)+note.total;
  bill.refunded=(bill.refunded||0)+refund;
  s.creditNotes.unshift(note); event(s,'Issued credit note',note.id,bill.id);
  return note.id;
}
function debitPurchase(s,data) {
  const bill=s.purchases.find(b=>b.id===data.id);
  const note={...returnValues(s,bill,s.debitNotes.filter(n=>n.billId===data.id),data),id:sequence(s,'DN'),billId:bill.id};
  const refund=Math.max(0,note.total-amountDue(bill));
  need(!refund||METHODS.includes(data.method),'Choose how the supplier has refunded you.');
  note.refund=refund; note.method=refund?data.method:'';
  for (const row of note.rows) {
    const p=s.products.find(x=>x.id===row.id&&!x.archived);
    need(p&&p.stock>=row.qty,'There is not enough available stock for this return.');
    row.stockCost=roundRatio(p.value,row.qty,p.stock);
    move(s,p,-row.qty,-row.stockCost,'Purchase return',note.id,note.date);
  }
  const value=total(note.rows,r=>r.stockCost), variance=value-note.net;
  post(s,'Purchase return',note.id,[['Accounts payable',note.total-refund,0],
    ...(refund?[[paymentAccount(data.method),refund,0]]:[]),['Input tax',0,note.tax],['Inventory',0,value],
    ['Purchase variance',Math.max(0,variance),Math.max(0,-variance)]],note.date);
  bill.credit+=note.total; bill.refunded+=refund;
  s.debitNotes.unshift(note); event(s,'Issued debit note',note.id,bill.id);
  return note.id;
}
export function erpAction(s,access,type,data) {
  const can=permission=>need(access.owner||access.permissions.includes(permission),'This role cannot use '+permission+'.');
  switch(type) {
    case 'party': can('Parties'); return saveParty(s,data);
    case 'purchase': can('Purchases'); return receivePurchase(s,data);
    case 'purchase-order': can('Purchases'); return createPurchaseOrder(s,data);
    case 'purchase-cancel': {
      can('Purchases');
      const order=s.purchaseOrders.find(p=>p.id===data.id&&p.status==='Open');
      need(order,'Only open purchase orders can be cancelled.');
      order.status='Cancelled'; event(s,'Cancelled purchase order',order.id); return;
    }
    case 'supplier-payment': can('Purchases'); return paySupplier(s,s.purchases.find(p=>p.id===data.id),data,toCents(data.amount),dateFor(s,data));
    case 'purchase-return': can('Purchases'); return debitPurchase(s,data);
    case 'sale-return': can('Accounting'); return creditSale(s,data);
    case 'voucher': can('Vouchers'); return saveVoucher(s,data);
    case 'lock': {
      need(access.owner,'Only the workspace owner can close a period.');
      need(validDate(data.date)&&data.date<ist(),'The closing date must be before today.');
      need(!s.booksClosed||data.date>s.booksClosed,'Choose a later closing date.');
      need(verifyBooks(s).every(check=>check.variance===0),'Resolve the ledger differences in Close review before locking the books.');
      s.booksClosed=data.date; event(s,'Closed accounting period',data.date); return;
    }
    default: throw new Error('Unknown workspace action.');
  }
}
export function aging(s,asOf=ist()) {
  const creditByBill=new Map();
  for (const note of [...s.creditNotes,...s.debitNotes]) if (note.date<=asOf) {
    creditByBill.set(note.billId,(creditByBill.get(note.billId)||0)+note.total-note.refund);
  }
  const rows=[];
  for (const [kind,docs] of [['Receivable',s.invoices],['Payable',s.purchases]]) for (const b of docs) {
    if (b.date>asOf||(b.voided&&b.voided.date<=asOf)) continue;
    const paid=total(b.payments.filter(p=>p.date<=asOf),p=>p.amount);
    const amount=b.total-paid-(creditByBill.get(b.id)||0);
    if (amount<=0) continue;
    const baseline=b.due||b.date;
    const bucket=baseline>=asOf?'Current':baseline>=dateOffset(asOf,-30)?'1–30 days':baseline>=dateOffset(asOf,-60)?'31–60 days':baseline>=dateOffset(asOf,-90)?'61–90 days':'90+ days';
    rows.push({kind,id:b.id,party:b.customer||b.supplier,due:baseline,bucket,amount});
  }
  return rows;
}
export const report=bookReport;
export function validateErp(s) {
  need(!s.booksClosed||validDate(s.booksClosed),'Invalid accounting period.');
  const list=(rows,shape)=>Array.isArray(rows)&&rows.length<=100_000&&rows.every(shape)&&new Set(rows.map(r=>r.id)).size===rows.length;
  const hasProduct=key=>s.products.some(p=>p.id===key);
  const lines=rows=>list(rows,r=>r&&hasProduct(r.id)&&text(r.name,90)&&text(r.sku,32)&&Number.isInteger(r.qty)&&r.qty>0&&r.qty<=1_000_000&&safe(r.net)&&safe(r.tax));
  const doc=r=>r&&text(r.id,20)&&validDate(r.date)&&safe(r.total)&&safe(r.net)&&safe(r.tax)&&lines(r.rows)&&
    r.net===total(r.rows,l=>l.net)&&r.tax===total(r.rows,l=>l.tax)&&r.total===r.net+r.tax;
  need(list(s.parties,r=>r&&text(r.id,20)&&text(r.name,90)&&['Customer','Supplier','Both'].includes(r.type)&&text(r.gstin,15)&&text(r.phone,28)&&text(r.address,240)&&(r.creditLimit==null||safe(r.creditLimit))&&typeof r.archived==='boolean'),'Invalid party data.');
  const sup=r=>doc(r)&&s.parties.some(p=>p.id===r.partyId)&&text(r.supplier,90)&&openDue(r.due)&&text(r.vendorRef,90)&&r.rows.every(l=>safe(l.cost)&&safe(l.rate)&&l.rate<=10000&&l.net===l.cost*l.qty&&l.tax===roundRatio(l.net,l.rate,10000));
  need(list(s.purchases,r=>sup(r)&&safe(r.credit)&&safe(r.refunded)&&r.refunded<=r.credit&&r.credit<=r.total&&Array.isArray(r.payments)&&r.payments.every(p=>p&&safe(p.amount)&&p.amount>0&&validDate(p.date)&&METHODS.includes(p.method))&&amountDue(r)>=0),'Invalid purchase register.');
  need(list(s.purchaseOrders,r=>sup(r)&&['Open','Received','Cancelled'].includes(r.status)&&
    (r.status==='Received'?s.purchases.some(p=>p.id===r.purchaseId):r.purchaseId==='')),'Invalid purchase orders.');
  const note=(r,books)=>doc(r)&&books.some(b=>b.id===r.billId)&&text(r.reason,150)&&safe(r.refund)&&r.refund<=r.total&&(!r.refund||METHODS.includes(r.method))&&r.rows.every(l=>safe(l.stockCost));
  need(list(s.creditNotes,r=>note(r,s.invoices))&&list(s.debitNotes,r=>note(r,s.purchases)),'Invalid return notes.');
  for (const [docs,notes] of [[s.invoices,s.creditNotes],[s.purchases,s.debitNotes]]) for (const doc of docs) {
    const entries=notes.filter(n=>n.billId===doc.id);
    need((doc.credit||0)===total(entries,n=>n.total)&&(doc.refunded||0)===total(entries,n=>n.refund),'Document totals do not match return records.');
  }
  need(s.erpSeq&&typeof s.erpSeq==='object'&&['PTY','PO','PUR','CN','DN','VCH'].every((prefix,i)=>{
    const next=s.erpSeq[prefix]??1;
    return Number.isSafeInteger(next)&&next>=1&&next<1e12&&[s.parties,s.purchaseOrders,s.purchases,s.creditNotes,s.debitNotes,s.vouchers][i].every(r=>r.id.startsWith(prefix+'-')&&Number(r.id.slice(prefix.length+1))<next);
  }),'Invalid numbering sequences.');
  return validateBooks(s);
}
