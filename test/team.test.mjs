/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createTeam} from '../team/server.mjs';
import {blank,saveProduct} from '../dist/core.mjs';
import {migrate} from '../dist/erp.mjs';
const pass='fixture only - passphrase';
const key=()=>randomBytes(12).toString('hex');
async function fixture(t) {
  const directory=await mkdtemp(join(tmpdir(),'shopx-team-test-'));
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  let app;
  const start=async()=>{app=createTeam({directory,origin});app.server.listen(port,'127.0.0.1');await once(app.server,'listening');};
  const stop=async()=>{if(app.server.listening)await new Promise((resolve,reject)=>app.server.close(e=>e?reject(e):resolve()));};
  await start();
  t.after(async()=>{await stop();await rm(directory,{recursive:true,force:true});});
  function browser(){
    let cookie='';
    return async (path,v,override={})=>{
      const headers={Connection:'close',...(cookie?{Cookie:cookie}:{}),...(v!==undefined?{Origin:origin,'Content-Type':'application/json'}:{}),...override};
      const res=await fetch(origin+path,{headers,...(v!==undefined?{method:'POST',body:JSON.stringify(v)}:{})});
      const set=res.headers.get('set-cookie');
      if(set) cookie=set.split(';')[0];
      return {status:res.status,body:res.headers.get('content-type').startsWith('application/json')?await res.json():await res.text(),headers:res.headers};
    };
  }
  const owner=browser(), outsider=browser();
  async function setup(){
    const res=await owner('/api/auth/setup',{email:'owner@example.test',company:'Fixture Store',password:pass,code:app.setupCode});
    assert.equal(res.status,200);
    assert.match(res.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  }
  const invite=async email=>(await owner('/api/team/invite',{email})).body.link.split('#join=')[1];
  return {directory,origin,owner,outsider,browser,setup,invite,restart:async()=>{await stop();await start();},code:app.setupCode};
}
test('only owner setup and invitations grant access; cashiers share live stock but cannot read books',async t=>{
  const f=await fixture(t), {owner,outsider}=f;
  const html=await outsider('/');
  assert.equal(html.status,200);
  assert.match(html.body,/content="team"/);
  assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal((await outsider('/api/workspace')).status,401);
  assert.equal((await outsider('/api/auth/setup',{email:'fake@example.test',company:'Unauthorized',password:pass,code:'a'.repeat(43)})).status,403);
  await f.setup();
  assert.equal((await outsider('/api/auth/setup',{email:'fake@example.test',company:'Unauthorized',password:pass,code:f.code})).status,403);
  assert.equal((await owner('/api/team/invite',{email:'no@example.test'},{Origin:'https://example.test'})).status,403);
  const staff=f.browser(), other=f.browser();
  const join=async (user,email,inv)=>user('/api/auth/join',{email,password:pass,code:inv});
  const a=await f.invite('staff@example.test'), b=await f.invite('other@example.test');
  assert.equal((await join(outsider,'wrong@example.test',a)).status,403);
  assert.equal((await join(staff,'staff@example.test',a)).status,200);
  assert.equal((await join(outsider,'staff@example.test',a)).status,403);
  assert.equal((await join(other,'other@example.test',b)).status,200);
  const command=(user,type,payload,rev,k=key())=>user('/api/commands',{type,payload,rev,key:k});
  const created=await command(owner,'product',{sku:'TEA',name:'Tea',barcode:'4520',price:'100',tax:'5',reorder:'1',stock:'5',cost:'50'},0);
  assert.equal(created.status,200);
  const id=created.body.result;
  const w=await staff('/api/workspace');
  assert.equal(w.body.workspace.store.name,'Fixture Store');
  assert.deepEqual(w.body.access.permissions,['Point of sale']);
  assert.equal(w.body.workspace.products[0].value,0);
  assert.equal(w.body.workspace.journal.length,0);
  assert.equal((await staff('/api/team/staff')).status,403);
  assert.equal((await staff('/api/team/invite',{email:'third@example.test'})).status,403);
  assert.equal((await staff('/api/query',{query:'whatsapp',command:'HELP'})).status,403);
  assert.equal((await command(staff,'stock',{id},1)).status,403);
  const sale={cart:[{id,quantity:2}],method:'Cash',customer:'Fixture customer'};
  assert.equal((await command(staff,'sale',{...sale,method:'On account'},1)).status,403);
  assert.equal((await command(staff,'sale',{...sale,discountAmount:'20'},1)).status,403);
  const k=key();
  const receipt=await command(staff,'sale',sale,1,k);
  assert.equal(receipt.status,200,JSON.stringify(receipt.body));
  const dupe=await command(staff,'sale',sale,1,k);
  assert.equal(dupe.body.result,receipt.body.result);
  assert.equal((await command(staff,'sale',{...sale,customer:'Another'},1,k)).status,409);
  assert.equal(receipt.body.workspace.invoices[0].total,21000);
  assert.equal(receipt.body.workspace.invoices[0].rows[0].cost,0);
  assert.equal(receipt.body.workspace.journal.length,0);
  assert.equal((await command(other,'sale',sale,1)).status,409);
  const w2=await other('/api/workspace');
  assert.equal(w2.body.workspace.products[0].stock,3);
  assert.equal(w2.body.workspace.invoices.length,0);
  await f.restart();
  const persisted=await owner('/api/workspace');
  assert.equal(persisted.body.workspace.invoices[0].total,21000);
  assert.equal(persisted.body.workspace.products[0].stock,3);
  assert.ok(persisted.body.workspace.journal.length>0);
  assert.equal((await owner('/api/team/revoke',{email:'staff@example.test'})).status,200);
  assert.equal((await staff('/api/workspace')).status,401);
  assert.equal((await staff('/api/auth/login',{email:'staff@example.test',password:pass})).status,401);
  assert.equal((await other('/api/workspace')).status,200);
});
test('validated migration imports into an empty team once and preserves owner controls',async t=>{
  const f=await fixture(t);await f.setup();
  const s=migrate(blank('Migrated company'));
  saveProduct(s,{sku:'BOLT',name:'Bolt',price:'10',tax:'0',stock:'0',reorder:'0'});
  assert.equal((await f.owner('/api/team/import',{workspace:{}})).status,422);
  assert.equal((await f.owner('/api/workspace')).body.workspace.store.name,'Fixture Store');
  const imported=await f.owner('/api/team/import',{workspace:s});
  assert.equal(imported.status,200,JSON.stringify(imported.body));
  assert.equal(imported.body.workspace.products[0].sku,'BOLT');
  assert.equal(imported.body.workspace.store.name,'Migrated company');
  assert.equal((await f.owner('/api/team/import',{workspace:s})).status,409);
  assert.equal((await f.owner('/api/auth/logout',{})).status,200);
  assert.equal((await f.owner('/api/workspace')).status,401);
  assert.equal((await f.owner('/api/auth/login',{email:'owner@example.test',password:pass})).status,200);
  assert.equal((await f.owner('/api/team/staff')).status,200);
});

test('role templates, custom roles, inventory limits and alerts are enforced per session',async t=>{
  const f=await fixture(t);await f.setup();const {owner}=f;
  const getRoles=async()=>(await owner('/api/team/staff')).body.roles;
  assert.deepEqual(new Set((await getRoles()).map(x=>x.id)),new Set(['counter','inventory-view','stock-manager','counter-lead']));
  assert.equal((await owner('/api/team/role',{id:'counter',name:'Modified',permissions:['stock']})).status,403);
  assert.equal((await owner('/api/team/role',{name:'Invalid',permissions:['owner']})).status,400);
  assert.equal((await owner('/api/team/role',{name:'Receiving trainee',permissions:['products','lowStock']})).status,200);
  const rid=(await getRoles()).find(x=>x.name==='Receiving trainee').id;
  const member=f.browser(), lead=f.browser();
  async function joined(client,address,role) {
    const invite=await owner('/api/team/invite',{email:address,role});
    assert.equal(invite.status,200);
    const result=await client('/api/auth/join',{email:address,password:pass,code:invite.body.link.split('#join=')[1]});
    assert.equal(result.status,200);
  }
  await joined(member,'trainee@example.test',rid);
  await joined(lead,'lead@example.test','counter-lead');
  assert.equal((await member('/api/team/role',{name:'Escalate',permissions:['stock']})).status,403);
  const command=(user,type,payload,rev)=>user('/api/commands',{type,payload,rev,key:key()});
  const product={sku:'COFFEE',name:'Coffee',barcode:'1842',price:'70',tax:'0',reorder:'2',stock:'0',cost:'0'};
  assert.equal((await command(member,'product',{...product,stock:'3',cost:'30'},0)).status,403);
  const saved=await command(member,'product',product,0);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  const p=saved.body.result;
  assert.equal(saved.body.access.alerts.low[0].sku,'COFFEE');
  assert.equal(saved.body.access.alerts.cash,null);
  assert.equal((await command(member,'stock',{id:p,direction:'receive',quantity:'4',cost:'20',method:'Cash',reason:'Fixture'},1)).status,403);
  assert.equal((await owner('/api/team/role-delete',{id:rid})).status,409);
  assert.equal((await owner('/api/team/staff-role',{email:'trainee@example.test',role:'stock-manager'})).status,200);
  const received=await command(member,'stock',{id:p,direction:'receive',quantity:'4',cost:'20',method:'Bank transfer',reason:'Fixture'},1);
  assert.equal(received.status,200,JSON.stringify(received.body));
  assert.equal(received.body.workspace.products[0].value,8000);
  assert.equal(received.body.workspace.stockLog[0].quantity,4);
  assert.deepEqual(received.body.workspace.journal,[]);
  assert.equal((await owner('/api/team/role-delete',{id:rid})).status,200);
  assert.equal((await owner('/api/team/alert-settings',{maximum:'100',opening:'20'})).status,200);
  const sold=await command(lead,'sale',{cart:[{id:p,quantity:2}],method:'Cash',customer:'Walk-in'},2);
  assert.equal(sold.status,200,JSON.stringify(sold.body));
  assert.deepEqual(sold.body.access.alerts.cash,{configured:true,high:true});
  assert.equal(sold.body.access.alerts.low[0].stock,2);
  assert.equal(sold.body.workspace.products[0].value,0);
  const admin=(await owner('/api/workspace')).body;
  assert.equal(admin.access.alerts.cash.estimated,16000);
  assert.equal(admin.access.alerts.cash.maximum,10000);
  assert.equal(admin.workspace.stockLog.length,2);
  const reader=new DatabaseSync(join(f.directory,'shopx.sqlite'),{readOnly:true});
  const passwords=reader.prepare('SELECT password FROM users').all().map(row=>row.password);
  reader.close();
  assert.equal(new Set(passwords).size,3);
  for(const stored of passwords){assert.match(stored,/^scrypt-v2:[\w-]{43}:[0-9a-f]{128}$/);assert.ok(!stored.includes(pass));}
});

test('owner operations with no return value commit and retry as null',async t=>{
  const f=await fixture(t);await f.setup();
  const make={key:key(),type:'party',rev:0,payload:{name:'Test supplier',type:'Supplier'}};
  const first=await f.owner('/api/commands',make);
  assert.equal(first.status,200,JSON.stringify(first.body));
  assert.equal(first.body.result,null);
  assert.equal(first.body.workspace.parties[0].name,'Test supplier');
  const retry=await f.owner('/api/commands',make);
  assert.equal(retry.status,200);
  assert.equal(retry.body.workspace.rev,1);
  assert.equal(retry.body.workspace.parties.length,1);
});

test('two terminals cannot sell the same last unit',async t=>{
  const f=await fixture(t);await f.setup();
  const create=await f.owner('/api/commands',{key:key(),type:'product',rev:0,
    payload:{sku:'LAST',name:"O'Brien tea",price:'15',tax:'0',reorder:'0',stock:'1',cost:'2'}});
  assert.equal(create.status,200);
  const terminal=f.browser();
  assert.equal((await terminal('/api/auth/login',{email:'owner@example.test',password:pass})).status,200);
  const payload={cart:[{id:create.body.result,quantity:1}],method:'Cash'};
  const receipts=await Promise.all([f.owner,terminal].map(client=>client('/api/commands',{key:key(),type:'sale',rev:1,payload})));
  assert.deepEqual(receipts.map(x=>x.status).sort(),[200,409]);
  const end=(await f.owner('/api/workspace')).body.workspace;
  assert.equal(end.products[0].stock,0);
  assert.equal(end.invoices.length,1);
  assert.equal(end.invoices[0].total,1500);
});
