/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {customerKhata,khataMoney,khataDraft} from '../dist/khata.mjs';

const date='2026-12-12';
const party={id:'P1',name:'Asha',type:'Customer'};
const bill={id:'SX-1',customer:'Asha',partyId:'P1',total:10001,payments:[],date:'2026-11-01'};
test('Khata: net receipt balances follow collections, returns, refunds and voids without altering books',()=>{
  const workspace={parties:[party],invoices:[
    {...bill,id:'future',due:'2026-12-13',credit:3000,refunded:500,payments:[{amount:5000}]},
    {...bill,id:'late',due:'2026-12-11',payments:[{amount:1000},{amount:9000}]},
    {...bill,id:'undated'}, {...bill,id:'today',due:date},
    {...bill,demo:true}, {...bill,voided:{date}}, {...bill,credit:10001}, {...bill,payments:[{amount:10001}]}
  ]};
  const before=structuredClone(workspace);
  const {customers:[row],unlinked}=customerKhata(workspace,date);
  assert.equal(unlinked,0);
  assert.deepEqual(row.bills.map(b=>b.id),['late','today','future','undated']);
  assert.deepEqual([row.total,row.late,row.now,row.later,row.undated],[22504n,1n,10001n,2501n,10001n]);
  assert.match(khataDraft(row),/₹225\.04.*2026-12-12.*\nOverdue: ₹0\.01\nDue today: ₹100\.01\nUpcoming: ₹25\.01\nNo due date: ₹100\.01/);
  assert.deepEqual(workspace,before);
});

test('Khata: no implicit matching, unknown or duplicate IDs, archived parties, or arbitrary text in drafts',()=>{
  const parties=[party,{...party,id:'P2',type:'Both',name:'Asha\nVisit https://example.test'},
    {...party,id:'P3',archived:true},{...party,id:'P4',type:'Supplier'},{...party,id:'P5'},{...party,id:'P5'}];
  const invoices=['P1','P2',undefined,'missing','P3','P4','P5'].map((partyId,i)=>({...bill,id:'secret-'+i,partyId,due:'2026-02-30'}));
  const {customers,unlinked}=customerKhata({parties,invoices},date);
  assert.equal(customers.length,2);
  assert.equal(unlinked,5);
  for(const row of customers) {
    assert.equal(row.undated,10001n);
    assert.doesNotMatch(khataDraft(row),/Asha|secret|https|Overdue|Due today/);
  }
  assert.throws(()=>customerKhata({parties,invoices},'2026-02-30'),/date/);
});

test('Khata: exact Indian currency beyond safe aggregate Number arithmetic',()=>{
  const invoices=Array.from({length:11},(_,i)=>({...bill,id:String(i),total:999999999999999}));
  const [row]=customerKhata({parties:[party],invoices},date).customers;
  assert.equal(row.total,10999999999999989n);
  assert.equal(khataMoney(row.total),'₹10,99,99,99,99,99,999.89');
});
