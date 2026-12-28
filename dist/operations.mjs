/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {prepareRecovery,validateWorkspaceShape,id,requireThat,outstanding} from './core.mjs';
import {execute} from './domain.mjs';
import {migrate,erpAction,saleParty,validateErp} from './erp.mjs';
import {bookAction,BOOK_ACTIONS,requireCentre} from './books.mjs';
const erpTypes=new Set(['party','purchase','purchase-order','purchase-cancel','supplier-payment','purchase-return','sale-return','voucher','lock']);
export const valid = (s,recovery=true) => {
  if(recovery)s=prepareRecovery(s);else validateWorkspaceShape(s);
  validateErp(s);
  let debits=0n;
  const limit=BigInt(Number.MAX_SAFE_INTEGER);
  for (const j of [...s.journal,...s.plans.filter(p=>p.status==='Open')]) for (const [,debit] of j.lines) debits+=BigInt(debit);
  requireThat(debits<=limit,'The ledger exceeds the supported amount range.');
  return s;
};
export function apply(s,type,payload,access,actor) {
  let next=s,result;
  const auditCount=s.audit.length;
  if (BOOK_ACTIONS.has(type)) result=bookAction(s,access,type,payload);
  else if (erpTypes.has(type)) result=erpAction(s,access,type,payload);
  else if (type==='sale') {
    const {p,due,customer}=saleParty(s,payload);
    const centre=payload.centre||'';
    requireCentre(s,centre);
    const journalSize=s.journal.length;
    const prior=p?s.invoices.filter(b=>!b.voided&&b.partyId===p.id).reduce((n,b)=>n+outstanding(b),0):0;
    const mutation=execute(s,access,actor,type,{...payload,customer});
    next=mutation.workspace;
    result=mutation.result;
    const bill=next.invoices.find(b=>b.id===result);
    bill.due=due;
    if (p) {
      requireThat(p.creditLimit==null||!outstanding(bill)||prior+outstanding(bill)<=p.creditLimit,
        'Customer credit limit exceeded. Use a paid sale or collect an existing balance first.');
      bill.customer=p.name;
      bill.partyId=p.id;
      bill.party={name:p.name,address:p.address,gstin:p.gstin};
    }
    if(centre)bill.centre=centre;
    if(centre)for(const entry of next.journal.slice(0,next.journal.length-journalSize))entry.centres=entry.lines.map(()=>centre);
  } else {
    const mutation=execute(s,access,actor,type,payload);
    next=migrate(mutation.workspace);
    result=mutation.result;
  }
  for (const row of next.audit.slice(0,type==='restore'?1:next.audit.length-auditCount)) {
    row.id??=id();
    row.actor??=actor.id==='local'?'Local workspace':actor.id;
  }
  return {next,result};
}
