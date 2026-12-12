/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {apportionPaise,blank,priced,roundRatio,returnShare} from '../dist/core.mjs';

function random(seed) {
  let n=seed>>>0;
  return cap=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)%cap;};
}

test('proportional discounts conserve every paisa and are independent of scan order',()=>{
  const draw=random(0x51A299);
  for(let j=0;j<2200;j++){
    const rows=Array.from({length:2+draw(32)},(_,i)=>({sku:'P'+String(i).padStart(3,'0'),gross:draw(100000)+(j%9===0?10**12:0)}));
    const total=rows.reduce((n,r)=>n+r.gross,0);
    const amount=j%5===0?total:Math.floor(total*draw(10000)/10000);
    const allocated=apportionPaise(amount,rows);
    assert.deepEqual(allocated,[...apportionPaise(amount,[...rows].reverse())].reverse());
    assert.equal(allocated.reduce((n,a)=>n+a,0),amount);
    for(let i=0;i<rows.length;i++){
      const proportional=BigInt(amount)*BigInt(rows[i].gross);
      const delta=BigInt(allocated[i])*BigInt(total)-proportional;
      assert.ok(allocated[i]>=0&&allocated[i]<=rows[i].gross);
      assert.ok(total===0||(-BigInt(total)<delta&&delta<BigInt(total)));
    }
  }
  assert.deepEqual(apportionPaise(1,[{sku:'Z',gross:1},{sku:'A',gross:1}]),[0,1]);
});

test('tax, discount and total reconcile even on differently taxed multi-line bills',()=>{
  const state=blank();
  state.products=[['Z',101,0],['A',101,1800],['B',509,500]].map(([sku,price,tax],i)=>({id:String(i),sku,name:sku,price,tax,stock:20,value:0}));
  const items=[{id:'0',quantity:1},{id:'1',quantity:1},{id:'2',quantity:3}], deal={discountPercent:'13.77',discountAmount:'0.11'};
  const bill=priced(state,items,false,deal);
  const mirror=priced(state,[...items].reverse(),false,deal);
  const gross=1729;
  assert.equal(bill.discount,roundRatio(gross,1377,10000)+11);
  assert.equal(bill.net+bill.discount,gross);
  assert.equal(bill.total,bill.tax+bill.net);
  assert.equal(bill.total,mirror.total);
  assert.deepEqual(bill.rows,mirror.rows.reverse());
});

test('Rust/Wasm and JavaScript agree across rounding, ledger and arbitrary partial-return partitions',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(await readFile(new URL('../dist/shopx-money.wasm',import.meta.url)));
  const draw=random(0xA12193);
  for(let j=0;j<3000;j++){
    const cents=draw(10**9)+(j%3===0?10**14:0), units=1+draw(120);
    const a=BigInt(cents), n=BigInt(units), fraction=draw(units+1);
    assert.equal(w.shopx_round_ratio(a,BigInt(fraction),n),BigInt(roundRatio(cents,fraction,units)));
    const debit=BigInt(draw(10**9)),credit=BigInt(draw(10**9)), balance=BigInt(draw(10**9))-500000000n;
    assert.equal(w.shopx_posting_delta(balance,debit,credit),balance+debit-credit);
    let prior=0, total=0n;
    while(prior<units){
      const count=1+draw(units-prior);
      const expected=returnShare(cents,prior,count,units);
      const returned=w.shopx_return_share(a,BigInt(prior),BigInt(count),n);
      assert.equal(returned,BigInt(expected));assert.ok(returned>=0n);
      total+=returned;prior+=count;
    }
    assert.equal(total,a);
  }
});
