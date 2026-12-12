/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createTeam} from '../team/server.mjs';
import {merchantVpa,upiUri,upiQrData} from '../dist/upi.mjs';

test('UPI URI escapes user text, retains the exact paise value and has a local QR',()=>{
  const uri=upiUri({vpa:'file-sales@bank',name:'A & B नमस्ते',paise:1,reference:'SX00112233445566778899AABB'});
  const {protocol,host,searchParams:fields}=new URL(uri);
  assert.equal(protocol,'upi:');
  assert.equal(host,'pay');
  assert.equal(fields.get('pa'),'file-sales@bank');
  assert.equal(fields.get('pn'),'A & B नमस्ते');
  assert.equal(fields.get('am'),'0.01');
  assert.equal(fields.get('cu'),'INR');
  assert.equal(fields.get('tr'),'SX00112233445566778899AABB');
  assert.equal(merchantVpa('shop@bank&am=0'),'');
  assert.throws(()=>upiUri({vpa:'file-sales@bank',name:'A & B',paise:0,reference:'SX00112233445566778899AABB'}));
  const pic=upiQrData(uri);
  assert.match(pic,/^data:image\/svg\+xml,/);
  assert.match(decodeURIComponent(pic),/<rect width="100%" height="100%" fill="white"\/>/);
  assert.throws(()=>upiQrData('javascript:alert(1)'));
});

test('only owner can configure UPI; cashier QR does not settle until merchant confirmation and cannot be reused',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shopx-upi-fixtures-'));
  const pick=createServer().listen(0,'127.0.0.1');await once(pick,'listening');
  const port=pick.address().port, origin='http://127.0.0.1:'+port;
  await new Promise(r=>pick.close(r));
  const app=createTeam({directory:dir,origin});app.server.listen(port,'127.0.0.1');
  await once(app.server,'listening');
  t.after(async()=>{await new Promise(r=>app.server.close(r));await rm(dir,{recursive:true,force:true});});
  function client(){
    let cookie='';
    return async function(path,v) {
      const result=await fetch(origin+path,{headers:{Connection:'close',...(cookie?{Cookie:cookie}:{}),...(v?{Origin:origin,'Content-Type':'application/json'}:{})},
        ...(v?{method:'POST',body:JSON.stringify(v)}:{})});
      const updated=result.headers.get('set-cookie');if(updated)cookie=updated.split(';')[0];
      return {status:result.status,body:await result.json()};
    };
  }
  const owner=client(),cashier=client(),out=client();
  const password='fixture passphrase 19';
  assert.equal((await owner('/api/auth/setup',{email:'owner@example.test',company:'A & B Shop',password,code:app.setupCode})).status,200);
  const inv=await owner('/api/team/invite',{email:'staff@example.test'});
  assert.equal((await cashier('/api/auth/join',{email:'staff@example.test',password,code:inv.body.link.split('#join=')[1]})).status,200);
  const command=(browser,rev,type,payload,key=randomBytes(12).toString('hex'))=>browser('/api/commands',{key,rev,type,payload});
  assert.equal((await owner('/api/team/upi-profile',{vpa:'example@bank&am=0'})).status,422);
  assert.equal((await cashier('/api/team/upi-profile',{vpa:'staff@bank'})).status,403);
  assert.equal((await cashier('/api/team/upi-profile')).status,403);
  assert.equal((await out('/api/team/upi-profile')).status,401);
  assert.equal((await owner('/api/team/upi-profile',{vpa:'example@bank'})).status,200);
  const prod=await command(owner,0,'product',{sku:'TEA',name:'Tea',barcode:'4520',price:'12.34',tax:'5',reorder:'1',stock:'10',cost:'8'});
  assert.equal(prod.status,200);
  const id=prod.body.result, sale={cart:[{id,quantity:2}],method:'UPI',customer:'Buyer'};
  assert.equal((await out('/api/team/upi-quote',{rev:1,sale})).status,401);
  const qr=await cashier('/api/team/upi-quote',{rev:1,sale});
  assert.equal(qr.status,200,JSON.stringify(qr.body));
  assert.equal(qr.body.paise,2591);
  assert.equal(new URL(qr.body.uri).searchParams.get('am'),'25.91');
  assert.equal(new URL(qr.body.uri).searchParams.get('pa'),'example@bank');
  let state=(await owner('/api/workspace')).body.workspace;
  assert.equal(state.invoices.length,0);
  assert.equal(state.products[0].stock,10);
  assert.equal((await command(cashier,1,'sale',sale)).status,422);
  assert.equal((await command(cashier,1,'sale',{...sale,upiQuote:qr.body.id,upiReference:'123456789012',upiConfirmed:false})).status,422);
  assert.equal((await command(cashier,1,'sale',{...sale,cart:[{id,quantity:1}],upiQuote:qr.body.id,upiReference:'123456789012',upiConfirmed:true})).status,409);
  assert.equal((await command(owner,1,'sale',{...sale,cart:[{id,quantity:1}],method:'Cash'})).status,200);
  const payload={...sale,upiQuote:qr.body.id,upiReference:'123456789012',upiConfirmed:true};
  const receiptKey=randomBytes(12).toString('hex');
  const receipt=await command(cashier,1,'sale',payload,receiptKey);
  assert.equal(receipt.status,200,JSON.stringify(receipt.body));
  assert.equal(receipt.body.workspace.invoices[0].total,2591);
  assert.equal(receipt.body.workspace.invoices[0].payments[0].upiReference,'123456789012');
  assert.equal((await command(cashier,1,'sale',payload,receiptKey)).body.result,receipt.body.result);
  assert.equal((await command(cashier,3,'sale',payload)).status,409);
  const next=await cashier('/api/team/upi-quote',{rev:3,sale});
  assert.equal(next.status,200);
  assert.equal((await command(cashier,3,'sale',{...payload,upiQuote:next.body.id})).status,409);
  assert.equal((await owner('/api/team/upi-profile',{vpa:'other@bank'})).status,200);
  assert.equal((await command(cashier,3,'sale',{...payload,upiQuote:next.body.id,upiReference:'987654321001'})).status,409);
  state=(await owner('/api/workspace')).body.workspace;
  assert.equal(state.invoices.length,2);
  assert.equal(state.products[0].stock,7);
});
