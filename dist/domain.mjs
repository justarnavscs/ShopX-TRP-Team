/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import { METHODS, PERMISSIONS, blank, event, id, outstanding, saveProduct, adjustStock,
  createBill, createOrder, receivePayment, voidBill, post, toCents, today, bankRows,
  billStatus, verify, prepareRecovery, requireThat, countCash } from './core.mjs';

export const groups = ['products','invoices','orders','journal','stockLog','audit','bank','roles','members'];
const keys = Object.fromEntries(groups.map(name=>[name,name==='members'?'email':'id']));
export const recordKey = (group,row) => row[keys[group]];
export const allowed = (access, permission) => access.owner || access.permissions.includes(permission);
const reducedProduct = p => ({...p,value:0});
const email = value => String(value??'').trim().toLowerCase();
const validEmail = value => value.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const clean = (value,size) => typeof value==='string' ? value.trim().slice(0,size) : '';
const find = (rows,id) => rows.find(r=>r.id===id);
const need = (access, permission) => { if (!allowed(access,permission)) throw new AppError(403,'This action is unavailable for your role.'); };
export class AppError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
export function emptyWorkspace() {
  return {...blank(),members:[]};
}
export function accessFor(owner, user, workspace) {
  if (owner===user.id) return {owner:true,name:'Owner',permissions:PERMISSIONS};
  const member=workspace.members.find(m=>m.email===user.email&&(!m.subject||m.subject===user.id));
  const role=workspace.roles.find(r=>r.id===member?.roleId);
  return role ? {owner:false,name:role.name,permissions:role.permissions,member} : null;
}
export function present(s,a) {
  if (a.owner) return s;
  const can = key => allowed(a,key);
  return {
    ...blank(s.store.name), rev:s.rev, store:s.store,
    products:can('Inventory') ? s.products : can('Point of sale')||can('Orders') ? s.products.map(reducedProduct) : [],
    orders:can('Orders') ? s.orders.map(r=>({...r,cost:0,rows:r.rows.map(l=>({...l,cost:0}))})) : [],
    invoices:can('Accounting') ? s.invoices : can('Point of sale') ? s.invoices.map(r=>({...r,cost:0,rows:r.rows.map(l=>({...l,cost:0}))})) : [],
    journal:can('Accounting') ? s.journal : [],
    stockLog:can('Inventory') ? s.stockLog : [],
    bank:can('Bank feed') ? s.bank : [],
    members:[], roles:[], audit:can('Accounting') ? s.audit.filter(a=>a.cashCount).map(({id,at,action,ref,detail,cashCount})=>({id,at,action,ref,detail,cashCount})) : []
  };
}
export function publicCheck(s,data) {
  const bill=verify(s,clean(data.code,20),clean(data.phrase,70));
  return bill?{id:bill.id,date:bill.date,total:bill.total,status:billStatus(bill),demo:bill.demo}:null;
}
function backup(s,data) {
  requireThat(!s.products.length&&!s.invoices.length&&!s.orders.length&&!s.journal.length&&!s.bank.length,
    'Restore is available only before this store has operational records.');
  const next=prepareRecovery(data.workspace);
  requireThat(!next.demo&&!next.invoices.some(b=>b.demo),'Use a backup from a live store. Sample records stay in the prototype.');
  const newMembers=[];
  for (const m of s.members) if (next.roles.some(r=>r.id===m.roleId)) newMembers.push(m);
  const importedAudit=next.audit.map(row=>({at:row.at,action:row.action,ref:row.ref,detail:row.detail,...(row.cashCount?{cashCount:row.cashCount}:{}),id:id(),actor:'Imported backup'}));
  const snapshot={...next,members:newMembers,rev:s.rev,audit:[...s.audit,...importedAudit]};
  const staticKeys=['products','invoices','orders','journal','stockLog','bank','roles'];
  for (const key of staticKeys) requireThat(snapshot[key].length<=5_000,'This import exceeds 5,000 records in one data group.');
  event(snapshot,'Imported workspace backup',snapshot.store.name);
  return snapshot;
}
export function execute(s,access,actor,type,data) {
  let next=s, result=null;
  const error='The selected record no longer exists.';
  const at=s.audit.length;
  switch(type) {
    case 'product':
      need(access,'Inventory');
      requireThat(!data.id||find(s.products,data.id),error);
      result=saveProduct(s,data,data.id).id; break;
    case 'stock':
      need(access,'Inventory'); adjustStock(s,data.id,data); break;
    case 'archive': {
      need(access,'Inventory');
      const p=find(s.products,data.id);
      requireThat(p&&(p.archived||!p.stock),'Bring stock to zero before archiving.');
      requireThat(p.archived||!s.orders.some(o=>o.status==='Open'&&o.rows.some(r=>r.id===p.id)),'This product is needed by an open order.');
      p.archived=!p.archived;
      event(s,p.archived?'Archived product':'Restored product',p.sku); break;
    }
    case 'sale':
      need(access,'Point of sale');
      if (data.method==='Split with balance'&&!access.owner) throw new AppError(403,'Only the owner may leave a split balance.');
      if (data.orderId) need(access,'Orders');
      result=createBill(s,data.cart,data,data.orderId).id; break;
    case 'order':
      need(access,'Point of sale'); need(access,'Orders');
      result=createOrder(s,data.cart,data).id; break;
    case 'cancel-order': {
      need(access,'Orders');
      const order=find(s.orders,data.id);
      requireThat(order?.status==='Open','Only open orders can be cancelled.');
      order.status='Cancelled'; event(s,'Cancelled order',order.id); break;
    }
    case 'payment':
      need(access,'Accounting'); receivePayment(s,data.id,data); break;
    case 'void':
      need(access,'Accounting'); voidBill(s,data.id,data); break;
    case 'cash-count':
      need(access,'Accounting'); result=countCash(s,data); break;
    case 'expense': {
      need(access,'Accounting');
      const amount=toCents(data.amount), description=clean(data.description,90);
      requireThat(amount>0&&description&&METHODS.includes(data.method),'Enter an expense description, positive amount and payment method.');
      post(s,'Expense',description,[['Operating expenses',amount,0],[data.method==='Cash'?'Cash':'Bank clearing',0,amount]],today());
      event(s,'Recorded expense',description); break;
    }
    case 'bank-import':
      need(access,'Bank feed');
      result=bankRows(s,data.text); break;
    case 'bank-match': {
      need(access,'Bank feed');
      const row=find(s.bank,data.id);
      requireThat(row,error);
      const bill=s.invoices.find(b=>!b.voided&&b.payments.some(p=>p.id===data.match&&p.method!=='Cash'&&p.amount===row.amount));
      requireThat(typeof data.match==='string'&&(!data.match||(bill&&!s.bank.some(r=>r.id!==row.id&&r.payment===data.match))),'Choose an available matching payment.');
      row.match=bill?.id||'';
      row.payment=data.match;
      event(s,'Updated bank match',row.reference||row.date,row.match||'Unmatched'); break;
    }
    case 'store': {
      need(access,'Owner');
      s.store={name:clean(data.name,90),address:clean(data.address,300),taxId:clean(data.taxId,40),taxLabel:clean(data.taxLabel,24)};
      requireThat(s.store.name&&s.store.taxLabel,'Enter a store name and tax label.');
      event(s,'Updated store profile',s.store.name); break;
    }
    case 'role': {
      need(access,'Owner');
      const name=clean(data.name,60);
      const permissions=PERMISSIONS.filter(p=>Array.isArray(data.permissions)&&data.permissions.includes(p));
      const old=find(s.roles,data.id);
      requireThat(name&&permissions.length&&(!data.id||old),'Choose a role name and at least one module.');
      requireThat(!s.roles.some(r=>r.id!==data.id&&r.name.toLowerCase()===name.toLowerCase()),'A role already has this name.');
      if (old) Object.assign(old,{name,permissions});
      else s.roles.push({id:id(),name,permissions});
      event(s,'Saved role',name); break;
    }
    case 'member': {
      need(access,'Owner');
      const address=email(data.email);
      requireThat(validEmail(address)&&find(s.roles,data.roleId),'Choose a valid email address and role.');
      requireThat(address!==actor.email,'The owner already has full access.');
      const old=s.members.find(m=>m.email===address);
      if (old) old.roleId=data.roleId;
      else s.members.push({email:address,roleId:data.roleId,subject:''});
      event(s,'Granted staff role',address); break;
    }
    case 'revoke': {
      need(access,'Owner');
      const address=email(data.email);
      s.members=s.members.filter(m=>m.email!==address);
      event(s,'Revoked staff access',address); break;
    }
    case 'restore':
      need(access,'Owner');
      next=backup(s,data); break;
    default: throw new AppError(404,'Unknown workspace action.');
  }
  for (const row of next.audit.slice(0,type==='restore'?1:next.audit.length-at)) Object.assign(row,{id:id(),actor:actor.id});
  return {workspace:next,result};
}
export function candidates(s,a,id) {
  need(a,'Bank feed');
  const row=find(s.bank,id);
  if (!row) throw new AppError(404,'The bank row no longer exists.');
  const used=new Set(s.bank.filter(r=>r.id!==row.id&&r.payment).map(r=>r.payment));
  return s.invoices.filter(b=>!b.voided).flatMap(b=>b.payments.filter(p=>
    p.method!=='Cash'&&p.amount===row.amount&&!used.has(p.id)).map(p=>({receipt:b.id,method:p.method,date:p.date,id:p.id})));
}
export function commandReply(s,a,text) {
  need(a,'WhatsApp');
  const [verb,...args]=clean(text,100).toUpperCase().split(/\s+/);
  if (verb==='ORDER'&&allowed(a,'Orders')) {
    const order=find(s.orders,args[0]);
    return order?'Order '+order.id+' is '+order.status.toLowerCase()+'.':'This workspace has no matching order.';
  }
  if (verb==='VERIFY'&&allowed(a,'Verification')) {
    const bill=publicCheck(s,{code:args[0],phrase:args.slice(1).join(' ')});
    return bill?'Receipt '+bill.id+' · '+bill.status+'.':'This workspace has no matching receipt.';
  }
  return 'Allowed commands: HELP'+(allowed(a,'Orders')?', ORDER followed by an order ID':'')+
    (allowed(a,'Verification')?', VERIFY followed by a code and phrase':'')+'.';
}
