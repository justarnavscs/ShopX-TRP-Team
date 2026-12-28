/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,saveProduct,createBill,validateBackup,voidBill,adjustStock} from '../dist/core.mjs';
import {validateErp,migrate} from '../dist/erp.mjs';
import {importCompany} from '../dist/local.mjs';
import {sealBackup,unsealBackup} from '../dist/drive.mjs';

function fixture(){
  const s=migrate(blank('Synthetic'));
  const p=saveProduct(s,{sku:'TEA',name:'Tea',price:'100',cost:'50',stock:'5',tax:'5',reorder:'1'});
  createBill(s,[{id:p.id,quantity:2}],{method:'Cash'});
  return s;
}
const cases={
  'coordinated wrong stock valuation':s=>{
    s.invoices[0].rows[0].cost++;s.invoices[0].cost++;
    s.products[0].value--;s.stockLog[0].value--;
    const lines=s.journal.find(j=>j.type==='Sale').lines;
    lines.find(l=>l[0]==='Inventory')[2]++;
    lines.find(l=>l[0]==='Cost of goods sold')[1]++;
  },
  'missing receipt audit':s=>s.audit=[],
  'missing journal':s=>s.journal=[],
  'balanced sale misclassification':s=>s.journal.find(j=>j.type==='Sale').lines[1][0]='Other income',
  'orphan payment':s=>s.journal.find(j=>j.type==='Payment').ref='SX-99999',
  'duplicate posting':s=>s.journal.push({...s.journal[0],id:'different'}),
  'payment amount':s=>s.invoices[0].payments[0].amount--,
  'unrecorded stock':s=>s.products[0].stock++,
  'unrecorded value':s=>s.products[0].value++,
  'missing movement':s=>s.stockLog.shift(),
  'offsetting fake quantities':s=>{s.stockLog[0].quantity--;s.stockLog[1].quantity++;},
  'unknown posting':s=>s.journal.push({...s.journal[0],id:'other',type:'Unknown'})
};
for(const [name,change] of Object.entries(cases))test('reject '+name+' before accessing local storage',async()=>{
  const s=fixture();
  change(s);
  assert.throws(()=>validateErp(validateBackup(s)),/reconcil/i);
  await assert.rejects(importCompany(s),/reconcil/i);
});
test('authenticated ciphertext can still contain invalid books',async()=>{
  const s=fixture(),pass='synthetic roundtrip';
  s.journal=[];
  const decoded=await unsealBackup(await sealBackup(s,pass),pass);
  await assert.rejects(importCompany(decoded),/reconcil/i);
});
test('legacy stock, SKU rename, removal and void reconcile',()=>{
  const s=fixture(),p=s.products[0];
  for(const row of s.stockLog)delete row.productId;
  validateErp(validateBackup(s));
  saveProduct(s,{sku:'CHAI',name:'Tea',price:'100',tax:'5',reorder:'1'},p.id);
  adjustStock(s,p.id,{direction:'remove',quantity:'1',reason:'damage'});
  voidBill(s,s.invoices[0].id,{reason:'error'});
  validateErp(validateBackup(s));
});
