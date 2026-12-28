import assert from 'node:assert/strict';
import {test} from 'node:test';
import {blank,balances,dateOffset,today,validateBackup,createOrder,createBill,saveProduct,priced,post} from '../dist/core.mjs';
import {migrate,validateErp} from '../dist/erp.mjs';
import {bookAction,bookReport,budgetResults,ledgerReport,saveVoucher,validateBooks,verifyBooks,cashFlow,voucherAccounts} from '../dist/books.mjs';
const owner={owner:true,permissions:[]};
const action=(s,key,data)=>bookAction(s,owner,key,data);
const createLedger=(s,name,group)=>action(s,'save-ledger',{name,group});
const line=(account,side,amount,centre='')=>({account,side,amount,centre});
const clone=s=>JSON.parse(JSON.stringify(s));

test('custom chart posts balanced ledgers and supports source-based drill-down',()=>{
  const s=migrate(blank());
  const operating=action(s,'create-group',{name:'Shop operation',parent:'Expenses'});
  const utilities=action(s,'create-group',{name:'Store utilities',parent:operating});
  const electricity=createLedger(s,'Electricity',utilities);
  const register=createLedger(s,'Main current account','Liquid funds');
  const capital=createLedger(s,'Initial contribution','Equity');
  const date=dateOffset(today(),-2);
  saveVoucher(s,{type:'Receipt',date,note:'Funding',lines:[line(register,'debit','500'),line(capital,'credit','500')]});
  const vt=action(s,'create-voucher-type',{name:'Expense payment',base:'Payment'});
  const id=saveVoucher(s,{type:vt,note:'Electricity',lines:[line(electricity,'debit','50'),line(register,'credit','50')]});
  const postings=ledgerReport(s,register,{from:today(),through:''});
  assert.equal(postings.opening,50000);
  assert.equal(postings.rows[0].ref,id);
  assert.equal(postings.closing,45000);
  assert.equal(bookReport(s).profit,-5000);
  assert.equal(cashFlow(s,{from:today()}).closing,45000);
  assert.equal(balances(s)[electricity].debit,5000);
  assert.deepEqual(verifyBooks(s).map(r=>r.variance),[0,0,0,0,0]);
  assert.throws(()=>action(s,'save-ledger',{id:electricity,name:'Electricity',group:'Income'}),/retain/);
  validateErp(validateBackup(clone(s)));
});
test('cost-centre splits, group budgets and reversals agree with the ledger',()=>{
  const s=migrate(blank());
  const east=action(s,'create-centre',{name:'East'}),west=action(s,'create-centre',{name:'West'});
  const ledger=createLedger(s,'Counter costs','Expenses');
  const id=saveVoucher(s,{type:'Payment',note:'Supplies across centres',lines:[
    line(ledger,'debit','90',east),line(ledger,'debit','25',west),line('Cash','credit','115')]});
  action(s,'create-budget',{name:'East expenses',target:'Expenses',centre:east,from:today(),through:today(),amount:'100'});
  const [first]=budgetResults(s);
  assert.equal(first.actual,9000);
  assert.equal(first.favorable,1000);
  assert.throws(()=>action(s,'create-budget',{name:'Duplicate',target:'Expenses',centre:east,from:today(),through:today(),amount:'100'}),/overlaps/);
  action(s,'reverse-voucher',{id,date:today(),reason:'Duplicate entry'});
  const after=ledgerReport(s,ledger,{centre:east});
  assert.equal(after.rows.length,2);
  assert.equal(after.closing,0);
  assert.equal(budgetResults(s)[0].actual,0);
  assert.throws(()=>action(s,'reverse-voucher',{id,date:today(),reason:'Again'}),/unreversed/);
  validateErp(validateBackup(clone(s)));
});
test('a planning voucher is isolated until explicitly posted and can only be released once',()=>{
  const s=migrate(blank());
  const scenario=action(s,'create-scenario',{name:'Busy month'});
  const revenue=createLedger(s,'Expected consulting income','Income');
  const id=saveVoucher(s,{type:'Receipt',scenario,date:dateOffset(today(),2),note:'Proposed service',
    lines:[line('Cash','debit','400.25'),line(revenue,'credit','400.25')]});
  assert.equal(s.journal.length,0);
  assert.equal(bookReport(s,'',dateOffset(today(),2),scenario).profit,40025);
  assert.equal(bookReport(s,'',dateOffset(today(),2)).profit,0);
  action(s,'release-plan',{id,date:today()});
  assert.equal(bookReport(s).profit,40025);
  assert.equal(bookReport(s,'',dateOffset(today(),2),scenario).profit,40025);
  assert.throws(()=>action(s,'release-plan',{id,date:today()}),/resolved/);
  validateErp(validateBackup(clone(s)));
});
test('master validation rejects cyclic imports and archived ledgers are unavailable for posting',()=>{
  const s=migrate(blank());
  const parent=action(s,'create-group',{name:'Parent',parent:'Income'});
  const child=action(s,'create-group',{name:'Child',parent});
  const account=createLedger(s,'Income component',child);
  action(s,'toggle-ledger',{id:account});
  assert.equal(voucherAccounts('Receipt','credit',s).includes(account),false);
  const copy=clone(s);
  copy.accountGroups.find(g=>g.id===parent).parent=child;
  assert.throws(()=>validateBooks(copy),/cycle/);
});
test('close review detects a difference between receivables and customer bills',()=>{
  const s=migrate(blank());
  post(s,'Broken subledger example','EXAMPLE',[['Accounts receivable',100,0],['Sales',0,100]],today());
  assert.equal(verifyBooks(s).find(c=>c.name.startsWith('Receivables')).variance,100);
});
test('fixed and percentage discounts are allocated in paise and survive order fulfillment',()=>{
  const s=migrate(blank());
  const a=saveProduct(s,{name:'Tea',sku:'TEA',price:'100',tax:'5',reorder:'0',stock:'3',cost:'25'});
  const b=saveProduct(s,{name:'Tin',sku:'TIN',price:'50',tax:'12',reorder:'0',stock:'3',cost:'20'});
  const cart=[{id:a.id,quantity:1},{id:b.id,quantity:1}], discounts={discountPercent:'10',discountAmount:'5'};
  const totals=priced(s,cart,false,discounts);
  assert.deepEqual(totals.rows.map(r=>r.discount),[1333,667]);
  assert.equal(totals.total,13953);
  const order=createOrder(s,cart,{...discounts,customer:'Test customer'});
  a.price=20000;
  const bill=createBill(s,cart,{method:'Cash'},order.id);
  assert.equal(bill.total,13953);
  assert.equal(bill.discount,2000);
  assert.equal(bill.cost,4500);
  assert.throws(()=>priced(s,cart,false,{discountPercent:'101'}),/0 and 100/);
  validateErp(validateBackup(clone(s)));
});

test('quoted checkout requires exactly the selected product identities and quantities',()=>{
  const s=migrate(blank());
  const a=saveProduct(s,{name:'A',sku:'A',price:'12.34',tax:'5',stock:'10',cost:'4',reorder:'0'});
  const b=saveProduct(s,{name:'B',sku:'B',price:'56.78',tax:'12',stock:'10',cost:'9',reorder:'0'});
  const c=saveProduct(s,{name:'C',sku:'C',price:'5.67',tax:'0',stock:'10',cost:'2',reorder:'0'});
  const cart=[{id:a.id,quantity:2},{id:b.id,quantity:1}];
  const order=createOrder(s,cart,{customer:'Synthetic customer',discountAmount:'1.01'});
  const before=clone(s);
  for(const mismatch of [
    [...cart,{id:c.id,quantity:1}],   // extra product
    [cart[0]],                       // missing product
    [cart[0],{id:c.id,quantity:1}],   // substituted product
    [{id:a.id,quantity:1},cart[1]],   // wrong quantity
    [...cart,cart[0]],                // duplicate product
  ]){
    assert.throws(()=>createBill(s,mismatch,{method:'Cash'},order.id));
    assert.deepEqual(s,before,'Rejection must not mutate any workspace records or sequences.');
  }
  const bill=createBill(s,[...cart].reverse(),{method:'Cash'},order.id);
  assert.equal(bill.total,order.total);
  assert.equal(bill.discount,order.discount);
  assert.deepEqual(bill.rows.map(r=>[r.id,r.qty]),order.rows.map(r=>[r.id,r.qty]));
  assert.equal(order.status,'Fulfilled');
  assert.equal(order.bill,bill.id);
  assert.equal(a.stock,8);
  assert.equal(b.stock,9);
  assert.equal(c.stock,10);
  assert.throws(()=>createBill(s,cart,{method:'Cash'},order.id),/processed/);
  validateErp(validateBackup(clone(s)));
});
