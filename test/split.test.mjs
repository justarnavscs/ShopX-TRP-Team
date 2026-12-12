/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,saveProduct,createBill,createOrder,balances,cashMovement,voidBill,outstanding,validateBackup,receivePayment} from '../dist/core.mjs';
import {execute} from '../dist/domain.mjs';
import {migrate,validateErp} from '../dist/erp.mjs';

const cash=amount=>({method:'Cash',amount}), card=amount=>({method:'Card',amount});
const bank=amount=>({method:'Bank transfer',amount});
function shop(){
  const s=migrate(blank());
  const p=saveProduct(s,{sku:'TEA',name:'Tea',price:'100.01',tax:'5',stock:'5',cost:'40',reorder:'1'});
  return {s,p,cart:[{id:p.id,quantity:1}]};
}
test('split checkout posts once per instrument, keeps one stock movement and reverses cleanly',()=>{
  const {s,p,cart}=shop();
  const order=createOrder(s,cart,{customer:'Buyer'});
  p.price=22222;
  const b=createBill(s,cart,{method:'Split',tenders:[cash('55.01'),card('30'),bank('20.00')]},order.id);
  assert.equal(b.total,10501);
  assert.equal(outstanding(b),0);
  assert.deepEqual(b.payments.map(r=>[r.method,r.amount]),[['Cash',5501],['Card',3000],['Bank transfer',2000]]);
  assert.equal(new Set(b.payments.map(r=>r.id)).size,3);
  assert.equal(p.stock,4);
  assert.equal(s.stockLog.filter(r=>r.ref===b.id).length,1);
  assert.equal(s.journal.filter(r=>r.type==='Payment').length,3);
  const ledger=balances(s);
  assert.equal(ledger['Bank clearing'].debit,5000);
  assert.deepEqual(ledger['Accounts receivable'],{debit:10501,credit:10501});
  assert.equal(cashMovement(s.journal,b.date).net,5501);
  validateErp(validateBackup(structuredClone(s)));
  assert.throws(()=>receivePayment(s,b.id,cash('0.01')),/balance/);
  voidBill(s,b.id,{reason:'Cancelled'});
  assert.equal(p.stock,5);
  assert.equal(cashMovement(s.journal,b.date).net,0);
  assert.deepEqual(balances(s)['Bank clearing'],{debit:5000,credit:5000});
  validateErp(validateBackup(s));
});
test('malformed, duplicate, mixed UPI, over and short splits do not change the workspace',()=>{
  const {s,cart}=shop(), before=structuredClone(s);
  const invalid=[[],null,'',undefined,[cash('105.01')],[null,cash('105.01')],
    [cash('100'),card('5')],[cash('100'),card('5.02')],[cash('105.01'),card('0')],
    [cash('100'),cash('5.01')],[cash('100'),card('5.010')],[cash('100'),card(['5.01'])],
    [cash('100'),card(5.01)],[cash('106'),card('-0.99')],[cash('100'),{...card('5.01'),upiReference:'TEST'}],
    [cash('100'),{method:'UPI',amount:'5.01'}],[cash('100'),{method:'On account',amount:'5.01'}]];
  for(const tenders of invalid)assert.throws(()=>createBill(s,cart,{method:'Split',tenders}));
  for(const method of ['On account','UPI','Cash','Split with balance']){
    assert.throws(()=>createBill(s,cart,{method,tenders:[bank('105'),card('0.01')]}));
  }
  assert.throws(()=>execute(s,{owner:false,permissions:['Point of sale']},{id:'fixture'},'sale',
    {cart,method:'Split with balance',partyId:'fixture',tenders:[cash('100')]}),e=>e.status===403);
  assert.deepEqual(s,before);
});
