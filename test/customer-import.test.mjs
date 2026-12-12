/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {createTeam} from '../team/server.mjs';
import {DatabaseSync} from 'node:sqlite';
import {reviewCustomers,CUSTOMER_TEMPLATE,createCustomerImport} from '../team/customer-import.mjs';

const csv=(...rows)=>CUSTOMER_TEMPLATE+rows.join('\r\n');
const requestKey=()=>randomBytes(12).toString('hex');
const password='synthetic fixture password';
const valid=csv('"Ritu, ""Gold""",0123456789,27abcde1234f1z5,"Lane 1, Pune"','Ravi,,,');
const empty={parties:[],erpSeq:{},invoices:[],audit:[],rev:0};

test('customer CSV enforces exact shape and batch bounds, safe text and normalized unique names and references',()=>{
  const data=reviewCustomers('\uFEFF'+valid,empty);
  assert.equal(data.errorCount,0);
  assert.deepEqual(data.rows[0],{line:2,customer:{name:'Ritu, "Gold"',phone:'0123456789',gstin:'27ABCDE1234F1Z5',address:'Lane 1, Pune'}});
  assert.equal(reviewCustomers(CUSTOMER_TEMPLATE,empty).errorCount,1);
  assert.equal(reviewCustomers('name,phone,gstin,address,balance\nSara,,,,5',empty).errorCount,1);
  const records=Array.from({length:300},(_,i)=>'Name '+i+',,,');
  assert.equal(reviewCustomers(csv(...records),empty).rows.length,300);
  assert.throws(()=>reviewCustomers(csv(...records,'Extra,,,'),empty),/300/);
  assert.throws(()=>reviewCustomers('₹'.repeat(66667),empty),/200,000/);
  const bad=reviewCustomers(csv('Good Name,,,','GOOD   NAME,,,','PTY-00001,,,','Third,9123456789,,',
    'Fourth,,27ABCDE1234F1Z5,','Another,,,=1','+name,,,','Test,,bad,','"Unclosed,,,','Last,12,,',
    'Extra,,,,','\u200b@bad,,,','-other,,,','Control,,,\t=bad','Missing,,','Too long,,,'+'a'.repeat(241),
    'Duplicate supplier,,,','Switch,,,＝test'),
    {...empty,parties:[{name:'Duplicate supplier',id:'PTY-00001',type:'Supplier',archived:true,phone:'+91 91234-56789',gstin:'27abcde1234f1z5'}]});
  assert.equal(bad.errorCount,17);
  assert.deepEqual(bad.rows,[]);
  assert.match(bad.errors[0].reason,/repeats line 2/);
  assert.throws(()=>reviewCustomers(valid,{...empty,invoices:[{partyId:'PTY-00002'}]}),/receipt already/);
});
test('preview expires after ten minutes and is bound to owner, revision and server instance',t=>{
  const api=createCustomerImport(), owner={role:'owner',id:'owner'};
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const payload={...api.preview(empty,owner,{csv:valid,rev:0}),csv:valid,confirmed:true};
  assert.equal(payload.expires,now+600_000);
  assert.throws(()=>api.commit(empty,{...owner,id:'other'},payload),/expired/);
  assert.throws(()=>api.commit({...empty,rev:1},owner,payload),/expired/);
  assert.throws(()=>createCustomerImport().commit(empty,owner,payload),/expired/);
  Date.now.mock.mockImplementation(()=>now+600_000);
  assert.throws(()=>api.commit(empty,owner,payload),/expired/);
});
test('customer import: owner only, atomic rollback, stale previews, unchanged books and exact retries',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-customers-test-'));
  const pick=createServer().listen(0,'127.0.0.1');await once(pick,'listening');
  const port=pick.address().port;await new Promise(r=>pick.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({directory,origin});app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  t.after(async()=>{await new Promise(r=>app.server.close(r));await rm(directory,{recursive:true,force:true});});
  function client(){
    let cookie='';
    return async (path,data)=>{
      const headers={...(cookie?{Cookie:cookie}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})};
      const res=await fetch(origin+path,data===undefined?{headers}:{method:'POST',headers,body:JSON.stringify(data)});
      if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
      return {status:res.status,headers:res.headers,body:res.headers.get('content-type').startsWith('application/json')?await res.json():await res.text()};
    };
  }
  const owner=client(), staff=client(), base='/api/team/customers/';
  const workspace=async()=>(await owner('/api/workspace')).body.workspace;
  const preview=async(csv,rev=0)=>(await owner(base+'preview',{csv,rev})).body;
  const command=(review,rev=0)=>({type:'customer-import',key:requestKey(),rev,
    payload:{csv:valid,confirmed:true,expires:review.expires,signature:review.signature}});
  const post=batch=>owner('/api/commands',batch);
  assert.equal((await staff(base+'template')).status,401);
  assert.equal((await owner('/api/auth/setup',{email:'owner@example.test',company:'Team fixture',password,code:app.setupCode})).status,200);
  const email='stock@example.test';
  const invite=await owner('/api/team/invite',{email,role:'stock-manager'});
  assert.equal((await staff('/api/auth/join',{email,password,code:invite.body.link.split('#join=')[1]})).status,200);
  assert.equal((await staff(base+'template')).status,403);
  assert.equal((await staff(base+'preview',{csv:valid,rev:0})).status,403);
  const template=await owner(base+'template');
  assert.equal(template.body,'name,phone,gstin,address\r\n');
  assert.match(template.headers.get('content-disposition'),/attachment.*shopx-new-customers-template\.csv/);
  const initial=await workspace();
  const invalid=await preview(csv('Good,,,','Bad,,,=formula'));
  assert.equal(invalid.errorCount,1);
  assert.equal(invalid.signature,undefined);
  const first=command(await preview(valid));
  assert.equal((await staff('/api/commands',first)).status,403);
  assert.equal((await post({...first,payload:{...first.payload,csv:valid.replace('Ravi','Rita')}})).status,409);
  assert.equal((await post({...first,payload:{...first.payload,confirmed:false}})).status,422);
  assert.deepEqual(await workspace(),initial);
  const extra=await post({type:'party',key:requestKey(),rev:0,payload:{name:'Supplier',type:'Supplier'}});
  assert.equal(extra.status,200);
  assert.equal((await post(first)).status,409);
  assert.equal((await post({...first,rev:1})).status,409);
  const before=await workspace();
  const batch=command(await preview(valid,1),1);
  // Simulate persistence failure after UPDATE workspace, in this throwaway DB only.
  const db=new DatabaseSync(join(directory,'shopx.sqlite'));
  try{
    db.exec("CREATE TRIGGER fail_retry BEFORE INSERT ON retries BEGIN SELECT RAISE(ABORT, 'synthetic rollback'); END");
    const failed=await post(batch);
    assert.ok(failed.status>=400);
    assert.deepEqual(await workspace(),before);
    db.exec('DROP TRIGGER fail_retry');
  }finally{db.close();}
  const [saved,retried]=await Promise.all([post(batch),post(batch)]);
  assert.equal(saved.status,200);
  assert.equal(retried.status,200);
  assert.equal(retried.body.result.added,2);
  assert.equal((await post({...batch,key:requestKey()})).status,409);
  assert.equal((await post({...batch,payload:{...batch.payload,csv:'Changed'}})).status,409);
  const state=await workspace();
  assert.equal(state.parties.length,3);
  assert.deepEqual(state.parties[2],before.parties[0]);
  assert.deepEqual(state.parties.slice(0,2).map(p=>[p.id,p.type,p.creditLimit]),[['PTY-00003','Customer',0],['PTY-00002','Customer',0]]);
  assert.equal(state.rev,2);
  assert.equal(state.audit[0].action,'Imported new customers');
  for(const collection of ['invoices','journal','stockLog','products','orders','purchases'])assert.deepEqual(state[collection],before[collection]);
  assert.equal((await preview(valid,2)).errorCount,2);
  assert.equal((await staff('/api/workspace')).body.workspace.parties.length,0);
});
