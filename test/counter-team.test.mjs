/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchCode,scannerPresence,validProductPhoto} from '../dist/counter.mjs';
import {blank,saveProduct,validateBackup} from '../dist/core.mjs';
test('retail scanner only re-adds a code after consecutive absent samples',()=>{
  const sample=scannerPresence();
  assert.deepEqual(sample(['001234']),['001234']);
  assert.deepEqual(sample(['001234']),[]);
  assert.deepEqual(sample([]),[]);
  assert.deepEqual(sample(['001234']),[]);
  sample([]);sample([]);sample([]);
  assert.deepEqual(sample(['001234']),['001234']);
  const products=[{sku:'SOAP',barcode:'001234',archived:false}];
  assert.equal(matchCode(products,'soap').status,'found');
  assert.equal(matchCode(products,'001234').product,products[0]);
  assert.equal(matchCode(products,'1234').status,'unknown');
  assert.equal(matchCode(products,'bad\nvalue').status,'invalid');
  assert.equal(matchCode([{...products[0],archived:true}], 'soap').status,'archived');
});
test('catalogue categories and JPEG thumbnails survive validation; external and SVG photos fail',()=>{
  const s=blank('Counter');
  const data={sku:'SOAP',name:'Soap',barcode:'001234',price:'25',stock:'0',reorder:'0',tax:'0',category:'Personal care'};
  const jpeg='data:image/jpeg;base64,/9j/4A==';
  assert.equal(validProductPhoto(jpeg),true);
  const p=saveProduct(s,{...data,photo:jpeg});
  assert.equal(validateBackup(s).products[0].photo,jpeg);
  assert.equal(validateBackup(s).products[0].category,'Personal care');
  assert.throws(()=>saveProduct(s,{...data,photo:'https://example.net/image'},p.id),/thumbnail/);
  assert.throws(()=>saveProduct(s,{...data,photo:'data:image/svg+xml,<svg>'},p.id),/thumbnail/);
  saveProduct(s,{...data,photo:''},p.id);
  assert.equal(validateBackup(s).products[0].photo,'');
});
