/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {outstanding,requireThat,today,validDate} from './core.mjs';

// Keep paise intact even where formatting a large total via Number / 100 loses a cent.
export function khataMoney(paise) {
  const n=BigInt(paise);
  return '₹'+(n/100n).toLocaleString('en-IN')+'.'+String(n%100n).padStart(2,'0');
}

export const khataStatus={late:'Overdue',now:'Due today',later:'Upcoming',undated:'No due date'};

// A read-only projection, not a second ledger. Never match customers by name or phone.
export function customerKhata(workspace,asOf=today()) {
  requireThat(validDate(asOf),'Check the device date before reviewing balances.');
  const parties=new Map(), groups=new Map();
  for(const p of workspace.parties) {
    if(p.id)parties.set(p.id,parties.has(p.id)?null:p);
  }
  let unlinked=0;
  for(const bill of workspace.invoices) {
    if(workspace.demo||bill.demo||bill.voided) continue;
    const amount=outstanding(bill);
    if(amount===0) continue;
    const p=parties.get(bill.partyId);
    if(!p||p.archived||!['Customer','Both'].includes(p.type)||!Number.isSafeInteger(amount)||amount<0) {
      unlinked++;
      continue;
    }
    const due=validDate(bill.due)?bill.due:'';
    const status=!due?'undated':due<asOf?'late':due===asOf?'now':'later';
    const row=groups.get(p.id)??{id:p.id,name:p.name,asOf,total:0n,late:0n,now:0n,later:0n,undated:0n,bills:[]};
    row.total+=BigInt(amount);
    row[status]+=BigInt(amount);
    row.bills.push({id:bill.id,due,status,amount});
    groups.set(p.id,row);
  }
  const customers=[...groups.values()];
  const byDue=(a,b)=>(a.due||'9999-99-99').localeCompare(b.due||'9999-99-99');
  for(const row of customers)row.bills.sort(byDue);
  customers.sort((a,b)=>byDue(a.bills[0],b.bills[0])||a.name.localeCompare(b.name));
  return {customers,unlinked,asOf};
}

// No arbitrary customer/company text, contact info, payment links or invoice secrets.
export function khataDraft(row) {
  const details=Object.keys(khataStatus).filter(k=>row[k]>0n).map(k=>khataStatus[k]+': '+khataMoney(row[k]));
  return 'Hello, our records show an open balance of '+khataMoney(row.total)+' as of '+row.asOf+' (India).\n'+
    details.join('\n')+'\nIf you have already paid or the balance looks incorrect, please let us know so we can check. Thank you.';
}
