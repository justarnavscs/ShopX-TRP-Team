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

import {readFile} from 'node:fs/promises';
import {prepareRecovery,LegacyIdentityError,balances} from '../dist/core.mjs';
import {inventoryAccounting} from '../dist/books.mjs';
async function historical(){
  const raw=await readFile(new URL('./fixtures/legacy-rename.json',import.meta.url),'utf8');
  return unsealBackup(raw,'synthetic legacy fixture');
}
test('previous main encrypted SKU rename preserves ledger, stock, documents and original file',async()=>{
  const old=await historical(), original=structuredClone(old);
  assert.ok(old.stockLog.every(m=>!Object.hasOwn(m,'productId')));
  const restored=validateErp(prepareRecovery(old));
  assert.deepEqual(old,original);
  assert.deepEqual(restored,{...original,stockLog:original.stockLog.map(m=>({...m,productId:original.products[0].id}))});
  assert.deepEqual(balances(restored),balances(original));
  assert.deepEqual(inventoryAccounting(restored),inventoryAccounting(original));
  assert.equal(restored.products[0].stock,2);
  assert.equal(restored.products[0].value,10000);
  assert.equal(restored.invoices[0].total,21000);
  assert.deepEqual(prepareRecovery(restored),restored);
  const second=await unsealBackup(await sealBackup(restored,phrase),phrase);
  assert.deepEqual(prepareRecovery(second),restored);
});
const phrase='synthetic legacy fixture';
const fields=sku=>({sku,name:'Same name',stock:'4',price:'20',cost:'8',tax:'0',reorder:'1'});
test('single audited rename without a sale is recoverable even with unrelated stock',()=>{
  const s=migrate(blank());
  const p=saveProduct(s,fields('A'));
  saveProduct(s,fields('B'));
  saveProduct(s,fields('C'),p.id);
  for(const m of s.stockLog)delete m.productId;
  const copy=prepareRecovery(s);
  assert.equal(copy.stockLog.find(m=>m.sku==='A').productId,p.id);
  assert.equal(copy.stockLog.find(m=>m.sku==='B').productId,s.products[1].id);
});
test('two undocumented pairings cannot be resolved by matching quantities or product position',async()=>{
  const s=migrate(blank());
  const a=saveProduct(s,fields('A')), b=saveProduct(s,fields('B'));
  saveProduct(s,fields('C'),a.id);
  saveProduct(s,fields('D'),b.id);
  for(const m of s.stockLog)delete m.productId;
  const original=structuredClone(s);
  assert.throws(()=>validateBackup(s),LegacyIdentityError);
  await assert.rejects(importCompany(s),LegacyIdentityError);
  assert.deepEqual(s,original);
});
test('conflicting historical owners stop import and never overwrite an explicit ID',async()=>{
  const s=await historical();
  saveProduct(s,fields('TEA'));
  assert.equal(prepareRecovery(s).stockLog.at(-1).productId,s.products[0].id);
  // Re-create the ambiguous old-format case without stable IDs.
  for(const row of s.stockLog)delete row.productId;
  assert.throws(()=>prepareRecovery(s),LegacyIdentityError);
  const bad=await historical();
  bad.stockLog[0].productId='invalid-id';
  assert.throws(()=>prepareRecovery(bad),/reconcile/);
  const inconsistent=await historical();
  inconsistent.journal=[];
  assert.throws(()=>prepareRecovery(inconsistent),/reconcile/);
});
