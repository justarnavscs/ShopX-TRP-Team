/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paperReceipt} from '../dist/paper-receipt.mjs';
const base=()=>({id:'SX-000012',date:'2026-12-12',
  customer:'Counter & Co',store:{name:'A < B',address:'Shop 15',taxId:'X&Y',taxLabel:'Tax'},
  rows:[{sku:'TEA',name:'Tea bag',qty:2,price:5000,tax:900,net:9000}],
  net:9000,tax:900,total:9900,discount:1000,payments:[{date:'2026-12-12',amount:4000,method:'Cash'},{date:'2026-12-12',amount:2000,method:'Card'}],
  code:'AB12',phrase:'violet quiet paper'});

test('print layout uses original line values, itemises split payments and reconciles paise',()=>{
  const markup=paperReceipt(base());
  for(const x of ['A &lt; B','Counter &amp; Co','Tax ID: X&amp;Y','Tea bag','TEA','Receipt total','₹99.00','₹40.00','₹20.00','₹39.00','Verification code:'])assert.ok(markup.includes(x),x);
  assert.match(markup,/aria-hidden="true"/);
  assert.doesNotMatch(markup,/GST compliant|Payment confirmed automatically/);
});

test('voided or sample receipts cannot look like a request to pay',()=>{
  const voided={...base(),voided:{date:'2026-12-12',reason:'Wrong shop & duplicate'}};
  const html=paperReceipt(voided);
  assert.match(html,/Voided receipt/);
  assert.match(html,/Wrong shop &amp; duplicate/);
  assert.doesNotMatch(html,/Balance due|Payment due|Recorded payments/);
  assert.match(paperReceipt({...base(),demo:true}),/Sample receipt/);
});
