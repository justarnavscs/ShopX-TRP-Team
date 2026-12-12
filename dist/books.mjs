/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {ACCOUNTS,event,post,postingDelta,roundRatio,stockState,toCents,today,validDate,requireThat} from './core.mjs';

export const VOUCHER_TYPES=['Journal','Payment','Receipt','Contra'];
export const BOOK_DEFAULTS={accountGroups:[],ledgerAccounts:[],costCentres:[],budgets:[],scenarios:[],plans:[],voucherTypes:[]};
const need=requireThat;
const total=(rows,read)=>rows.reduce((n,row)=>n+read(row),0);
const isText=(v,max=100)=>typeof v==='string'&&v.length<=max;
const label=value=>String(value??'').trim().slice(0,90);
const isAmount=n=>Number.isSafeInteger(n)&&n>=0;
const roots=['Assets','Liabilities','Equity','Income','Expenses'];
const groupDefaults={
  'Liquid funds':'Assets','Trade receivables':'Assets','Stock assets':'Assets','Tax recoverables':'Assets',
  'Other asset ledgers':'Assets','Trade payables':'Liabilities','Tax liabilities':'Liabilities','Borrowings':'Liabilities',
  'Owner funding':'Equity','Operating income':'Income','Other income sources':'Income',
  'Direct costs':'Expenses','Overheads':'Expenses','Stock expenses':'Expenses'
};
const ledgerDefaults={
  'Cash':'Liquid funds','Bank clearing':'Liquid funds','Accounts receivable':'Trade receivables',
  'Inventory':'Stock assets','Input tax':'Tax recoverables','Other assets':'Other asset ledgers',
  'Accounts payable':'Trade payables','Tax payable':'Tax liabilities','Loans payable':'Borrowings',
  'Capital':'Owner funding','Opening equity':'Owner funding','Sales':'Operating income','Other income':'Other income sources',
  'Cost of goods sold':'Direct costs','Operating expenses':'Overheads','Stock adjustments':'Stock expenses','Purchase variance':'Stock expenses'
};
const control=new Set(['Accounts receivable','Accounts payable','Inventory','Input tax','Tax payable','Cost of goods sold','Sales']);
const entries=(s,key)=>s[key]??[];
export const builtInGroups=Object.freeze([...roots.map(name=>({id:name,name,parent:'',kind:name,builtin:true})),
  ...Object.entries(groupDefaults).map(([name,parent])=>({id:name,name,parent,kind:parent,builtin:true}))]);
export function groups(s) {
  return [...builtInGroups,...entries(s,'accountGroups')];
}
export function ledgerIndex(s) {
  const gs=new Map(groups(s).map(g=>[g.id,g]));
  return [...ACCOUNTS.map(name=>({id:name,name,group:ledgerDefaults[name],builtin:true,active:true,control:control.has(name)})),...entries(s,'ledgerAccounts')]
    .map(a=>({...a,kind:gs.get(a.group)?.kind||'',liquid:a.group==='Liquid funds'||a.liquid===true}));
}
export const ledgerName=(s,id)=>entries(s,'ledgerAccounts').find(a=>a.id===id)?.name||id;
export const centreName=(s,id)=>entries(s,'costCentres').find(c=>c.id===id)?.name||'Unallocated';
export function groupName(s,id) { return groups(s).find(g=>g.id===id)?.name||id; }
export function groupPath(s,id) {
  const all=new Map(groups(s).map(g=>[g.id,g]));
  const path=[];
  for (let current=all.get(id);current&&path.length<32;current=all.get(current.parent)) path.unshift(current.name);
  return path.join(' / ');
}
function next(s,prefix) {
  s.erpSeq??={};
  const number=s.erpSeq[prefix]||1;
  s.erpSeq[prefix]=number+1;
  return prefix+'-'+String(number).padStart(5,'0');
}
function periodDate(s,date,{future=false}={}) {
  const value=date||today();
  need(validDate(value)&&(future||value<=today())&&(!s.booksClosed||value>s.booksClosed),
    future?'Choose a date in an open accounting period.':'Choose a posting date in an open period, no later than today.');
  return value;
}
function uniqueName(list,name,id) {
  need(name&&!list.some(r=>r.id!==id&&r.name.toLowerCase()===name.toLowerCase()),'Enter a name that is not already in use.');
}
function makeGroup(s,input) {
  const name=label(input.name);
  const all=groups(s);
  const parent=all.find(g=>g.id===input.parent);
  need(parent,'Select a parent account group.');
  uniqueName(all,name);
  need(groupPath(s,parent.id).split(' / ').length<20,'Use a group that is fewer than twenty levels deep.');
  const g={id:next(s,'GRP'),name,parent:parent.id,kind:parent.kind};
  s.accountGroups.push(g); event(s,'Created account group',g.id,g.name); return g.id;
}
function saveLedger(s,input) {
  const name=label(input.name);
  const group=groups(s).find(g=>g.id===input.group);
  const previous=entries(s,'ledgerAccounts').find(a=>a.id===input.id);
  need(group&&(!input.id||previous),'Select a valid account group and ledger.');
  uniqueName(ledgerIndex(s),name,input.id);
  const liquid=group.kind==='Assets'&&(input.liquid===true||input.liquid==='yes');
  const used=previous&&s.journal.some(j=>j.lines.some(([a])=>a===previous.id));
  if (used) {
    const base=ledgerIndex(s).find(a=>a.id===input.id);
    need(base.kind===group.kind&&base.liquid===(liquid||group.id==='Liquid funds'),
      'A posted account must retain its account class and liquidity classification.');
  }
  const record={id:previous?.id||next(s,'ACC'),name,group:group.id,active:previous?.active??true,liquid};
  if(previous) Object.assign(previous,record);
  else s.ledgerAccounts.push(record);
  event(s,previous?'Updated ledger':'Created ledger',record.id,name); return record.id;
}
function saveNamed(s,key,prefix,input,action) {
  const name=label(input.name);
  uniqueName(s[key],name);
  const item={id:next(s,prefix),name};
  s[key].push(item); event(s,action,item.id,item.name); return item;
}
function saveBudget(s,input) {
  const name=label(input.name);
  const from=input.from,through=input.through,centre=input.centre||'';
  const target=input.target;
  const group=groups(s).find(g=>g.id===target);
  const account=ledgerIndex(s).find(a=>a.id===target);
  const kind=group?.kind||account?.kind;
  const amount=toCents(input.amount);
  need(name&&['Income','Expenses'].includes(kind)&&amount>0,'Choose an income or expense account or group and a positive budget.');
  need(validDate(from)&&validDate(through)&&from<=through,'Choose a valid budget period.');
  requireCentre(s,centre);
  need(!s.budgets.some(b=>b.target===target&&b.centre===centre&&b.from<=through&&b.through>=from),
    'An existing budget overlaps this scope and period.');
  const budget={id:next(s,'BDG'),name,target,centre,from,through,amount};
  s.budgets.push(budget);event(s,'Created budget',budget.id,budget.name);return budget.id;
}
export function voucherTypeOptions(s) {
  return [...VOUCHER_TYPES.map(type=>({id:type,name:type,base:type})),...entries(s,'voucherTypes')];
}
export function voucherAccounts(type,side,s={}) {
  const base=voucherTypeOptions(s).find(t=>t.id===type)?.base;
  if(!base) return [];
  const wantsLiquid=base==='Contra'||(base==='Payment'&&side==='credit')||(base==='Receipt'&&side==='debit');
  return ledgerIndex(s).filter(a=>a.active&&(wantsLiquid?a.liquid:!a.control&&
    ((base!=='Payment'&&base!=='Receipt')||!a.liquid))).map(a=>a.id);
}
export function requireCentre(s,centre='') {
  need(centre===''||entries(s,'costCentres').some(c=>c.id===centre),'Choose a valid cost centre.');
}
function voucherDraft(s,input) {
  const type=voucherTypeOptions(s).find(t=>t.id===input.type), note=String(input.note??'').trim().slice(0,150);
  need(type&&note,'Choose a voucher type and write a narration.');
  need(Array.isArray(input.lines)&&input.lines.length>=2&&input.lines.length<=24,'Enter two to twenty-four complete ledger lines.');
  const lines=[], centres=[], seen=new Set();
  const allowed={debit:new Set(voucherAccounts(type.id,'debit',s)),credit:new Set(voucherAccounts(type.id,'credit',s))};
  for(const {side,account,amount,centre=''} of input.lines) {
    need(Object.hasOwn(allowed,side)&&allowed[side].has(account),'An account is unavailable on that voucher side.');
    requireCentre(s,centre);
    const minor=toCents(amount);
    need(minor>0,'Voucher amounts must be positive.');
    const fingerprint=JSON.stringify([side,account,centre]);
    need(!seen.has(fingerprint),'Combine duplicate lines for the same account, side and cost centre.');
    seen.add(fingerprint);
    lines.push([account,side==='debit'?minor:0,side==='credit'?minor:0]); centres.push(centre);
  }
  const debit=total(lines,l=>l[1]),credit=total(lines,l=>l[2]);
  need(isAmount(debit)&&isAmount(credit)&&postingDelta(0,debit,credit)===0,'This journal entry does not balance.');
  return {type:type.base,typeId:type.id,typeName:type.name,note,lines,centres};
}
function journalVoucher(s,record,date,{reversal=false}={}) {
  const entry=post(s,reversal?'Voucher reversal':record.type+' voucher',record.id,
    reversal?record.lines.map(([account,d,c])=>[account,c,d]):record.lines,date);
  if (record.centres?.some(Boolean)) entry.centres=record.centres.slice();
  return entry;
}
export function saveVoucher(s,input) {
  const draft=voucherDraft(s,input);
  s.plans??=[];
  const scenario=input.scenario||'';
  const date=periodDate(s,input.date,{future:!!scenario});
  if(scenario) {
    need(s.scenarios.some(row=>row.id===scenario),'Choose a valid planning scenario.');
    const record={...draft,id:next(s,'PLAN'),date,scenario,status:'Open',postedId:''};
    s.plans.unshift(record);event(s,'Saved planning voucher',record.id,draft.note);return record.id;
  }
  const record={...draft,id:next(s,'VCH'),date};
  journalVoucher(s,record,date);
  s.vouchers.unshift(record);event(s,'Posted voucher',record.id,draft.note);return record.id;
}
function releasePlan(s,input) {
  const plan=s.plans.find(p=>p.id===input.id);
  need(plan?.status==='Open','This planning voucher has already been resolved.');
  const date=periodDate(s,input.date);
  const lines=plan.lines.map(([account,d,c],i)=>({account,side:d?'debit':'credit',amount:((d||c)/100).toFixed(2),centre:plan.centres[i]}));
  const postedId=saveVoucher(s,{type:plan.typeId,note:plan.note,date,lines});
  plan.status='Posted';plan.postedId=postedId;event(s,'Posted planning voucher',plan.id,postedId);return postedId;
}
function reverseVoucher(s,input) {
  const voucher=s.vouchers.find(v=>v.id===input.id);
  const reason=String(input.reason??'').trim().slice(0,150);
  const date=periodDate(s,input.date);
  need(voucher&&!voucher.reversedOn&&date>=voucher.date&&reason,'Select an unreversed voucher, a valid date, and a reason.');
  journalVoucher(s,voucher,date,{reversal:true});voucher.reversedOn=date;voucher.reversalReason=reason;
  event(s,'Reversed voucher',voucher.id,reason);return voucher.id;
}
export const BOOK_ACTIONS=new Set(['create-group','save-ledger','toggle-ledger','create-centre','create-budget',
  'create-scenario','create-voucher-type','release-plan','discard-plan','reverse-voucher']);
export function bookAction(s,access,action,data) {
  const page=['create-group','save-ledger','toggle-ledger','create-centre'].includes(action)?'Chart of accounts':
    ['create-voucher-type','release-plan','discard-plan','reverse-voucher'].includes(action)?'Vouchers':'Planning';
  need(access.owner||access.permissions.includes(page),'This role cannot use '+page+'.');
  switch (action) {
    case 'create-group':return makeGroup(s,data);
    case 'save-ledger':return saveLedger(s,data);
    case 'toggle-ledger': {
      const a=s.ledgerAccounts.find(r=>r.id===data.id);
      need(a,'Choose a custom ledger.');a.active=!a.active;event(s,a.active?'Reactivated ledger':'Archived ledger',a.id,a.name);return a.id;
    }
    case 'create-centre':return saveNamed(s,'costCentres','CC',data,'Created cost centre').id;
    case 'create-budget':return saveBudget(s,data);
    case 'create-scenario':return saveNamed(s,'scenarios','SCN',data,'Created scenario').id;
    case 'create-voucher-type': {
      need(VOUCHER_TYPES.includes(data.base),'Choose a base voucher type.');
      uniqueName(voucherTypeOptions(s),label(data.name));
      const item=saveNamed(s,'voucherTypes','VT',data,'Created voucher type');
      item.base=data.base;return item.id;
    }
    case 'release-plan':return releasePlan(s,data);
    case 'discard-plan': {
      const p=s.plans.find(p=>p.id===data.id);
      need(p?.status==='Open','This planning voucher has already been resolved.');p.status='Discarded';
      event(s,'Discarded planning voucher',p.id,p.note);return p.id;
    }
    case 'reverse-voucher':return reverseVoucher(s,data);
    default:throw new Error('Unknown books action.');
  }
}
const sign=(kind,value)=>value===0?0:['Liabilities','Equity','Income'].includes(kind)?-value:value;
export function bookReport(s,from='',through=today(),scenario='') {
  const chart=ledgerIndex(s);
  const asOf=Object.fromEntries(chart.map(a=>[a.id,0]));
  const period={...asOf};
  const applicable=entries(s,'plans').filter(p=>p.status==='Open'&&scenario&&p.scenario===scenario);
  for(const j of [...s.journal,...applicable]) if (j.date<=through) {
    for(const [account,debit,credit] of j.lines) {
      asOf[account]=postingDelta(asOf[account],debit,credit);
      if(!from||j.date>=from) period[account]=postingDelta(period[account],debit,credit);
    }
  }
  const profit=b=>total(chart.filter(a=>['Income','Expenses'].includes(a.kind)),a=>-b[a.id]);
  const rows=(kind,book)=>chart.filter(a=>a.kind===kind).map(a=>[a.name,sign(kind,book[a.id]),a.id]);
  return {asOf,period,assets:rows('Assets',asOf),liabilities:rows('Liabilities',asOf),
    equity:[...rows('Equity',asOf),['Accumulated result',profit(asOf)]],
    income:rows('Income',period),expenses:rows('Expenses',period),profit:profit(period)};
}
function inGroup(group,ancestor,byGroup) {
  const visited=new Set();
  for(let g=byGroup.get(group);g&&!visited.has(g.id);g=byGroup.get(g.parent)) {
    if(g.id===ancestor)return true;
    visited.add(g.id);
  }
  return false;
}
export function budgetResults(s) {
  const chart=ledgerIndex(s), byGroup=new Map(groups(s).map(g=>[g.id,g]));
  return entries(s,'budgets').map(b=>{
    const group=byGroup.get(b.target), account=chart.find(a=>a.id===b.target), kind=group?.kind||account.kind;
    const ids=new Set(group?chart.filter(a=>inGroup(a.group,group.id,byGroup)).map(a=>a.id):[account.id]);
    let actual=0;
    for(const j of s.journal) if(j.date>=b.from&&j.date<=b.through) {
      j.lines.forEach(([id,d,c],index)=>{
        if(ids.has(id)&&(!b.centre||j.centres?.[index]===b.centre)) actual+=sign(kind,d-c);
      });
    }
    return {...b,actual,favorable:kind==='Income'?actual-b.amount:b.amount-actual,
      category:kind,scope:group?.name||account.name};
  });
}
export function ledgerReport(s,account,{from='',through=today(),centre=''}={}) {
  const info=ledgerIndex(s).find(a=>a.id===account);
  need(info,'Choose an available ledger.');
  const end=through||today();
  const postings=[...s.journal].reverse().sort((a,b)=>a.date.localeCompare(b.date));
  let opening=0, balance=0;
  const rows=[];
  for (const j of postings) {
    if(j.date>end) continue;
    const relevant=j.lines.filter(([id],i)=>id===account&&(!centre||j.centres?.[i]===centre));
    if(!relevant.length) continue;
    const debit=total(relevant,l=>l[1]),credit=total(relevant,l=>l[2]);
    balance=postingDelta(balance,debit,credit);
    if(from&&j.date<from) opening=balance;
    else rows.push({...j,debit,credit,balance});
  }
  return {info,opening,rows,closing:balance};
}
// Live stock is a snapshot, not a historical register. Always compare all
// posted dates, not a filtered report or an optional planning scenario.
export function inventoryAccounting(s) {
  const ledger=ledgerReport(s,'Inventory',{through:'9999-12-31'});
  const items=s.products.map(p=>{
    need(isAmount(p.value)&&isAmount(p.stock),'Inventory cost or quantity is unavailable.');
    return {sku:p.sku,name:p.name,stock:p.stock,reorder:p.reorder,value:p.value,
      average:p.stock?roundRatio(p.value,1,p.stock):null,
      low:!p.archived&&p.stock<=p.reorder,status:stockState(p)};
  }).sort((a,b)=>Number(b.low)-Number(a.low)||a.sku.localeCompare(b.sku));
  // The register already incorporates stock movements and partial sales.
  // Rounded unit cost × units can differ from its actual value by paise.
  const register=total(items,p=>p.value);
  const variance=ledger.closing-register;
  need(isAmount(register)&&Number.isSafeInteger(variance)&&ledger.rows.every(
    r=>isAmount(r.debit)&&isAmount(r.credit)&&Number.isSafeInteger(r.balance)),
    'These amounts exceed the safe accounting range.');
  return {items,register,closing:ledger.closing,variance,low:items.filter(p=>p.low).length,
    lastDate:ledger.rows.at(-1)?.date||'',recent:ledger.rows.slice(-25).reverse()};
}
export function cashFlow(s,{from='',through=today()}={}) {
  const liquid=new Set(ledgerIndex(s).filter(a=>a.liquid).map(a=>a.id));
  const rows=new Map();
  let opening=0;
  for(const j of s.journal) if(j.date<=through){
    const net=total(j.lines.filter(l=>liquid.has(l[0])),l=>l[1]-l[2]);
    if(!net)continue;
    if(from&&j.date<from) {opening+=net;continue;}
    const previous=rows.get(j.type)||{category:j.type,inflow:0,outflow:0};
    if(net>0) previous.inflow+=net;
    else previous.outflow-=net;
    rows.set(j.type,previous);
  }
  const movements=[...rows.values()].sort((a,b)=>a.category.localeCompare(b.category));
  return {opening,movements,closing:opening+total(movements,r=>r.inflow-r.outflow)};
}
export function verifyBooks(s) {
  const r=bookReport(s), sum=o=>total(o,x=>x[1]);
  const receivables=total(s.invoices.filter(i=>!i.voided),i=>i.total-(i.credit||0)+(i.refunded||0)-total(i.payments,p=>p.amount));
  const payables=total(s.purchases,p=>p.total-p.credit+p.refunded-total(p.payments,x=>x.amount));
  return [
    ['Trial balance',0,total(Object.values(r.asOf),n=>n)],
    ['Balance sheet',sum(r.assets),sum(r.liabilities)+sum(r.equity)],
    ['Receivables vs customer bills',receivables,r.asOf['Accounts receivable']],
    ['Payables vs supplier bills',payables,sign('Liabilities',r.asOf['Accounts payable'])],
    ['Ledger vs inventory valuation',total(s.products,p=>p.value),r.asOf.Inventory]
  ].map(([name,register,ledger])=>({name,register,ledger,variance:ledger-register}));
}
export function validateBooks(s) {
  const list=(key,check)=>{const arr=s[key]??[];return Array.isArray(arr)&&arr.length<=100_000&&arr.every(r=>r&&check(r))&&new Set(arr.map(r=>r.id)).size===arr.length;};
  const name=r=>isText(r.name,90)&&!!r.name;
  need(list('accountGroups',r=>/^GRP-\d{5,12}$/.test(r.id)&&name(r)&&isText(r.parent,50)&&roots.includes(r.kind)), 'Invalid account groups.');
  const gs=new Map(groups(s).map(g=>[g.id,g]));
  for(const g of entries(s,'accountGroups')){
    const visited=new Set([g.id]);
    let parent=gs.get(g.parent);
    need(parent,'An account group has no valid parent.');
    while(parent){
      need(!visited.has(parent.id)&&parent.kind===g.kind,'An account group contains a cycle or accounting class conflict.');
      visited.add(parent.id);parent=gs.get(parent.parent);
    }
  }
  need(list('ledgerAccounts',r=>/^ACC-\d{5,12}$/.test(r.id)&&name(r)&&gs.has(r.group)&&typeof r.active==='boolean'&&typeof r.liquid==='boolean'&&
    (!r.liquid||gs.get(r.group).kind==='Assets')),'Invalid ledger accounts.');
  need(list('costCentres',r=>/^CC-\d{5,12}$/.test(r.id)&&name(r))&&list('scenarios',r=>/^SCN-\d{5,12}$/.test(r.id)&&name(r))&&
    list('voucherTypes',r=>/^VT-\d{5,12}$/.test(r.id)&&name(r)&&VOUCHER_TYPES.includes(r.base)),'Invalid books masters.');
  const uniqueNames=rows=>new Set(rows.map(r=>r.name.toLowerCase())).size===rows.length;
  need(uniqueNames(groups(s))&&uniqueNames(ledgerIndex(s))&&uniqueNames(entries(s,'costCentres'))&&uniqueNames(entries(s,'scenarios'))&&
    uniqueNames(voucherTypeOptions(s)),'Duplicate books master name.');
  const chart=new Map(ledgerIndex(s).map(a=>[a.id,a]));
  const centres=new Set(entries(s,'costCentres').map(c=>c.id));
  const allocation=(r,length)=>!r.centres||(Array.isArray(r.centres)&&r.centres.length===length&&r.centres.every(c=>c===''||centres.has(c)));
  need(s.journal.every(j=>allocation(j,j.lines.length))&&s.invoices.every(b=>!b.centre||centres.has(b.centre)), 'Invalid journal allocation.');
  const line=l=>Array.isArray(l)&&l.length===3&&chart.has(l[0])&&isAmount(l[1])&&isAmount(l[2])&&!!l[1]!==!!l[2];
  const typeIds=new Map(voucherTypeOptions(s).map(t=>[t.id,t.base]));
  const record=r=>validDate(r.date)&&VOUCHER_TYPES.includes(r.type)&&isText(r.note,150)&&!!r.note&&
    (!r.typeId||typeIds.get(r.typeId)===r.type)&&Array.isArray(r.lines)&&r.lines.length>=2&&r.lines.length<=24&&r.lines.every(line)&&
    isAmount(total(r.lines,l=>l[1]))&&total(r.lines,l=>l[1])===total(r.lines,l=>l[2])&&allocation(r,r.lines.length);
  need(list('vouchers',r=>/^VCH-\d{5,12}$/.test(r.id)&&record(r)&&(!r.reversedOn||
    (validDate(r.reversedOn)&&r.reversedOn>=r.date&&isText(r.reversalReason,150)&&!!r.reversalReason))),'Invalid vouchers.');
  const vouchers=new Set(s.vouchers.map(v=>v.id));
  const scenarioIds=new Set(entries(s,'scenarios').map(v=>v.id));
  need(list('plans',r=>/^PLAN-\d{5,12}$/.test(r.id)&&record(r)&&scenarioIds.has(r.scenario)&&['Open','Discarded','Posted'].includes(r.status)&&
    (r.status==='Posted'?vouchers.has(r.postedId):r.postedId==='')),'Invalid planning vouchers.');
  need(list('budgets',r=>/^BDG-\d{5,12}$/.test(r.id)&&name(r)&&validDate(r.from)&&validDate(r.through)&&r.from<=r.through&&
    ['Income','Expenses'].includes(gs.get(r.target)?.kind||chart.get(r.target)?.kind)&&isAmount(r.amount)&&r.amount>0&&
    (r.centre===''||centres.has(r.centre))),'Invalid budgets.');
  const seq={GRP:'accountGroups',ACC:'ledgerAccounts',CC:'costCentres',BDG:'budgets',SCN:'scenarios',PLAN:'plans',VT:'voucherTypes'};
  need(Object.entries(seq).every(([prefix,key])=>{
    const next=s.erpSeq[prefix]??1;
    return Number.isSafeInteger(next)&&next>=1&&next<1e12&&entries(s,key).every(r=>Number(r.id.split('-')[1])<next);
  }), 'Invalid books numbering sequence.');
  return s;
}
