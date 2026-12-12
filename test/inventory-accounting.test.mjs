/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,saveProduct,adjustStock,createBill,voidBill,post,today,dateOffset} from '../dist/core.mjs';
import {inventoryAccounting} from '../dist/books.mjs';

test('valuation preserves residual paise and reverses sales once without changing the source',()=>{
  const s=blank();
  const p=saveProduct(s,{name:'Tea',sku:'TEA',price:'45',stock:'2',cost:'10',tax:'0',reorder:'3'});
  adjustStock(s,p.id,{direction:'receive',quantity:'1',method:'Cash',cost:'10.01',reason:'Delivery'});
  const archived=saveProduct(s,{name:'Old',sku:'OLD',price:'5',stock:'0',tax:'0',reorder:'2'});
  archived.archived=true;
  const initial=structuredClone(s);
  const a=inventoryAccounting(s);
  assert.deepEqual(s,initial);
  assert.deepEqual([a.register,a.closing,a.variance,a.low],[3001,3001,0,1]);
  assert.equal(a.items[0].average,1000);
  assert.equal(a.items[1].average,null);
  const sale=createBill(s,[{id:p.id,quantity:1}],{method:'Cash'});
  const b=inventoryAccounting(s);
  assert.deepEqual([b.register,b.closing,b.variance,b.recent.length],[2001,2001,0,3]);
  assert.equal(b.recent[0].ref,sale.id);
  voidBill(s,sale.id,{reason:'Duplicate'});
  assert.equal(inventoryAccounting(s).closing,3001);
  assert.equal(inventoryAccounting(s).variance,0);
});

test('the full ledger drives the signed variance, independently of the latest 25 displayed rows',()=>{
  const s=blank();
  assert.equal(inventoryAccounting(s).lastDate,'');
  const p=saveProduct(s,{name:'Tea',sku:'TEA',price:'45',stock:'1',cost:'2',tax:'0',reorder:'0'});
  const later=dateOffset(today(),1);
  post(s,'Adjustment','A',[['Inventory',3,0],['Inventory',4,0],['Opening equity',0,7]],later);
  for(let i=0;i<26;i++)post(s,'Adjustment','B',[['Inventory',1,0],['Opening equity',0,1]],today());
  const r=inventoryAccounting(s);
  assert.deepEqual([r.register,r.closing,r.variance,r.recent.length,r.lastDate,r.recent[0].debit],[200,233,33,25,later,7]);
  p.value=240;
  assert.equal(inventoryAccounting(s).variance,-7);
  p.value=0.5;
  assert.throws(()=>inventoryAccounting(s),/unavailable/);
});
