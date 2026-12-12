/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,saveProduct,today} from '../dist/core.mjs';
import {createPhysicalCount} from '../team/physical-count.mjs';

test('count preview rejects closed books, archived items, excess valuation and mismatched owner',()=>{
  const service=createPhysicalCount(),s=blank(),owner={id:'owner-id',role:'owner'};
  const p=saveProduct(s,{sku:'TEST',name:'Tea',stock:'2',cost:'1',tax:'0',price:'2',reorder:'0'});
  const input={id:p.id,rev:0,reason:'First count',counted:'3'};
  const preview=()=>service.preview(s,owner,input);
  const approved={...preview(),confirmed:true};
  assert.throws(()=>service.commit(s,{...owner,id:'other'},approved),{status:409});
  s.booksClosed=today();
  assert.throws(preview,{status:409});
  assert.throws(()=>service.commit(s,owner,approved),{status:409});
  s.booksClosed='';
  p.archived=true;
  assert.throws(preview,{status:422});
  p.archived=false;
  p.value=999_999_999_999_999;
  assert.throws(preview,{status:422});
  p.value=0;
  const result=service.commit(s,owner,{...preview(),confirmed:true});
  assert.equal(result.next.products[0].stock,3);
  assert.equal(result.next.stockLog[0].value,0);
  assert.equal(result.next.journal.length,1);
});
