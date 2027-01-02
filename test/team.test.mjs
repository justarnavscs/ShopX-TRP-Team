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
import {bookReport,inventoryAccounting,ledgerReport} from '../dist/books.mjs';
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
  assert.equal((html.body.match(/href="\.\/team-glass\.css"/g)||[]).length,1);
  const glass=await outsider('/team-glass.css');
  assert.equal(glass.status,200);
  assert.match(glass.headers.get('content-type'),/text\/css/);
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
  assert.deepEqual(new Set((await getRoles()).map(x=>x.id)),new Set(['counter','inventory-view','stock-manager','counter-lead','accountant']));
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

test('owner stock counts: read-only preview, forced rollback, retry, stale snapshot and exact reconciliation',async t=>{
  const f=await fixture(t), {owner}=f;
  await f.setup();
  const api='/api/commands', review='/api/team/physical-count/preview';
  const state=async()=>(await owner('/api/workspace')).body.workspace;
  const created=await owner(api,{type:'product',key:key(),rev:0,
    payload:{sku:'TEA',name:'Tea',price:'10',tax:'0',reorder:'1',stock:'2',cost:'0.01'}});
  const id=created.body.result;
  // Three units worth 4 paise. Rounding unit cost before multiplying would lose a paisa.
  assert.equal((await owner(api,{type:'stock',key:key(),rev:1,
    payload:{id,direction:'receive',quantity:'1',cost:'0.02',method:'Cash',reason:'Shipment'}})).status,200);
  const initial=await state();
  const draft={id,rev:2,counted:'1',reason:'Shelf check'};
  const cmd=(preview,rev=preview.count.rev)=>({key:key(),type:'physical-count',rev,payload:{...preview,confirmed:true}});
  const preview=await owner(review,draft);
  assert.equal(preview.status,200);
  const c=preview.body.count;
  assert.deepEqual([c.stock,c.counted,c.delta,c.amount,c.closing],[3,1,-2,-3,1]);
  const request=cmd(preview.body);
  const staff=f.browser(),email='stock@example.test';
  const code=(await owner('/api/team/invite',{email,role:'stock-manager'})).body.link.split('#join=')[1];
  assert.equal((await staff('/api/auth/join',{email,password:pass,code})).status,200);
  assert.equal((await staff(review,draft)).status,403);
  assert.equal((await staff(api,request)).status,403);
  assert.equal((await owner(api,{...request,payload:preview.body})).status,422);
  assert.equal((await owner(api,cmd({...preview.body,count:{...c,reason:'Different reason'}}))).status,409);
  assert.equal((await owner(api,cmd({...preview.body,count:{...c,amount:-2}}))).status,409);
  assert.equal((await owner(api,cmd({...preview.body,expires:0}))).status,409);
  for(const fields of [{counted:-1},{counted:1.5},{counted:[1]},{counted:1000001},{reason:' '},{cost:'1'}])
    assert.equal((await owner(review,{...draft,...fields})).status,422);
  assert.deepEqual(await state(),initial);
  // Abort after the company UPDATE, while storing the retry receipt. Neither can persist alone.
  const db=new DatabaseSync(join(f.directory,'shopx.sqlite'));
  try{
    db.exec("CREATE TRIGGER count_failure BEFORE INSERT ON retries BEGIN SELECT RAISE(ABORT,'fixture'); END");
    assert.equal((await owner(api,request)).status,500);
    assert.deepEqual(await state(),initial);
    assert.equal(db.prepare('SELECT count(*) AS n FROM retries WHERE key=?').get(request.key).n,0);
    db.exec('DROP TRIGGER count_failure');
  }finally{db.close();}
  const recorded=await owner(api,request);
  assert.equal(recorded.status,200);
  const {workspace:w,result:ref}=recorded.body;
  assert.match(ref,/^PC-[0-9a-f]{24}$/);
  assert.deepEqual([w.rev,w.products[0].stock,w.products[0].value],[3,1,1]);
  assert.deepEqual(w.journal[0].lines,[['Inventory',0,3],['Stock adjustments',3,0]]);
  assert.deepEqual([w.stockLog[0].quantity,w.stockLog[0].value],[-2,-3]);
  assert.ok([w.audit[0],w.journal[0],w.stockLog[0]].every(r=>r.ref===ref));
  assert.equal(w.stockLog[0].date,c.date);
  assert.equal(w.journal[0].date,c.date);
  assert.equal(w.audit[0].actor,initial.audit[0].actor);
  assert.match(w.audit[0].detail,/3 → 1 .*Shelf check/);
  assert.equal((await owner(api,cmd(preview.body))).status,409);
  assert.equal((await owner(api,cmd(preview.body,w.rev))).status,409);
  assert.equal((await owner(review,draft)).status,409);
  const match=(await owner(review,{...draft,rev:w.rev})).body;
  await f.restart();
  assert.equal((await owner(api,request)).body.result,ref);
  assert.equal((await owner(api,cmd(match))).status,409);
  assert.deepEqual(await state(),w);
  const fresh=(await owner(review,{...draft,rev:w.rev})).body;
  const same=(await owner(api,cmd(fresh))).body.workspace;
  assert.deepEqual(same.journal,w.journal);
  assert.deepEqual(same.stockLog,w.stockLog);
  assert.equal(same.audit.length,w.audit.length+1);
  const empty=(await owner(review,{...draft,rev:same.rev,counted:'0'})).body;
  const zero=(await owner(api,cmd(empty))).body.workspace;
  assert.deepEqual([zero.products[0].value,zero.products[0].stock],[0,0]);
  for(const cost of [undefined,'','0','-1','2.001'])assert.equal((await owner(review,{...draft,rev:zero.rev,cost})).status,422);
  const found=(await owner(review,{...draft,rev:zero.rev,counted:'4',cost:'1.75'})).body;
  const surplus=(await owner(api,cmd(found))).body.workspace;
  assert.deepEqual(surplus.journal[0].lines,[['Inventory',700,0],['Stock adjustments',0,700]]);
  assert.deepEqual([surplus.products[0].stock,surplus.products[0].value],[4,700]);
  const added=(await owner(review,{...draft,rev:surplus.rev,counted:'6'})).body;
  assert.equal(added.count.amount,350);
  const final=(await owner(api,cmd(added))).body.workspace;
  const inventory=final.journal.flatMap(j=>j.lines).reduce((sum,[a,d,c])=>a==='Inventory'?sum+d-c:sum,0);
  assert.equal(inventory,1050);
  assert.equal(final.products[0].value,inventory);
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

test('paid sales transfers: owner review, exact prices, atomic posting, overlap, replays and round-trip',async t=>{
  const {today}=await import('../dist/core.mjs');
  const f=await fixture(t), {owner}=f;
  await f.setup();
  const endpoint='/api/team/sales-transfer',date=today();
  const staff=f.browser(),email='sales@example.test';
  assert.equal((await staff('/api/auth/join',{email,password:pass,code:await f.invite(email)})).status,200);
  const state=async()=> (await owner('/api/workspace')).body.workspace;
  const command=async(type,payload)=>owner('/api/commands',{type,key:key(),rev:(await state()).rev,payload});
  const product=async sku=>(await command('product',{sku,name:sku,price:'20.50',tax:'5',reorder:'1',stock:'5',cost:'10'})).body.result;
  const tea=await product('TEA');await product('ICE');
  const {template}= (await owner(endpoint)).body;
  const a='SHOP1-A,'+date+',Cash,TEA,2,20.50,5,64.58\r\nSHOP1-A,'+date+',Cash,ICE,1,20.50,5,64.58\r\n';
  const b='SHOP1-B,'+date+',Card,ICE,1,20.50,5,21.53\r\n';
  const preview=csv=>owner(endpoint+'/preview',{csv});
  const confirm=input=>owner(endpoint+'/confirm',input);
  async function reviewed(csv){
    const {body,status}=await preview(csv);
    assert.equal(status,200,JSON.stringify(body));
    const {proof,rev,expires}=body;
    return {paid:true,proof,rev,expires,csv};
  }
  const before=await state();
  assert.equal((await f.outsider(endpoint)).status,401);
  assert.equal((await staff(endpoint)).status,403);
  assert.equal((await staff(endpoint+'/preview',{csv:template+a})).status,403);
  for(const csv of ['receipt,date,customer,status,total INR\nSX-00001,2026-01-01,Name,Paid,10',template,template+a+a,
      template+a.replace('TEA','MISSING'),template+a.replace(date,'2020-01-01'),template+a.replace('5,','6,'),
      template+a.replace('Cash','UPI'),template+a.replace('20.50','20.00'),template+a.replace('2,20','-1,20'),
      template+a.replaceAll('64.58','64.57'),template+a+b.replace('1,20','5,20').replace('21.53','107.63'),
      template+b.replace('SHOP1-B','=A1'),template+b.repeat(251),template+'a'.repeat(65536),
      template+Array.from({length:51},(_,i)=>b.replace('SHOP1-B','B'+i)).join('')]){
    assert.equal((await preview(csv)).status,422,csv.slice(0,160));
  }
  const first=await reviewed(template+a), stale=await reviewed(template+a+b);
  assert.deepEqual(await state(),before);
  assert.equal((await staff(endpoint+'/confirm',first)).status,403);
  assert.equal((await confirm({...first,paid:false})).status,409);
  assert.equal((await confirm({...first,csv:template+b})).status,409);
  assert.equal((await confirm({...first,expires:0})).status,409);
  assert.deepEqual(await state(),before);
  // Synthetic storage interruption on the second receipt, after the workspace was saved.
  const database=new DatabaseSync(join(f.directory,'shopx.sqlite'));
  try{
    database.exec("CREATE TRIGGER fail_second BEFORE INSERT ON receipts WHEN NEW.id='SX-00002' BEGIN SELECT RAISE(ABORT,'fixture interrupted'); END");
    assert.equal((await confirm(stale)).status,500);
    assert.equal(database.prepare('SELECT COUNT(*) AS n FROM receipts').get().n,0);
    assert.deepEqual(await state(),before);
    database.exec('DROP TRIGGER fail_second');
  }finally{database.close();}
  const results=await Promise.all([confirm(first),confirm(first)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  assert.deepEqual(results.map(r=>r.body.added.length).sort(),[0,1]);
  const one=await state();
  assert.equal(one.rev,before.rev+1);
  assert.equal(one.invoices[0].saleTransferRef,'SHOP1-A');
  assert.equal(one.invoices[0].total,6458);
  assert.equal(one.products.find(p=>p.id===tea).stock,3);
  assert.equal(one.journal.length,before.journal.length+2);
  assert.equal(one.audit[0].action,'Imported paid sale');
  assert.equal((await confirm(stale)).status,409);
  assert.equal((await preview(template+a.replaceAll('Cash','Card'))).status,409);
  assert.deepEqual(await state(),one);
  const overlap=await reviewed(template+a+b);
  const committed=await confirm(overlap);
  assert.equal(committed.body.existing.length,1);
  assert.equal(committed.body.added.length,1);
  assert.equal(committed.body.total,2153);
  assert.equal((await command('sale',{cart:[{id:tea,quantity:1}],method:'Cash'})).status,200);
  assert.equal((await command('sale',{cart:[{id:tea,quantity:1}],method:'On account'})).status,200);
  await f.restart();
  const after=await state();
  const {files,skipped}= (await owner(endpoint)).body;
  assert.equal(skipped,1);
  assert.equal(files[0].bills,3);
  assert.match(files[0].csv,/SXT-[A-F0-9]{32}/);
  const replay=await confirm(await reviewed(files[0].csv));
  assert.equal(replay.body.existing.length,3);
  assert.equal(replay.body.added.length,0);
  assert.deepEqual(await state(),after);
  const second=await fixture(t);await second.setup();
  const restored=await second.owner('/api/team/import',{workspace:before});
  assert.equal(restored.status,200);
  const transfer=await second.owner(endpoint+'/preview',{csv:files[0].csv});
  assert.equal(transfer.status,200);
  const {proof,expires,rev}=transfer.body;
  const posted=await second.owner(endpoint+'/confirm',{csv:files[0].csv,paid:true,proof,expires,rev});
  assert.equal(posted.status,200);
  assert.equal(posted.body.total,6458+2153+2153);
  assert.equal((await second.owner('/api/workspace')).body.workspace.invoices.length,3);
  const imported=after.invoices.find(i=>i.saleTransferRef==='SHOP1-A');
  assert.equal((await command('void',{id:imported.id,reason:'Returned external sale'})).status,200);
  assert.equal((await preview(template+a)).status,409);
  const third=await fixture(t);await third.setup();
  const duplicate=structuredClone(after);
  duplicate.invoices[0].saleTransferRef='SHOP1-A';
  assert.equal((await third.owner('/api/team/import',{workspace:duplicate})).status,409);
  assert.equal((await third.owner('/api/team/import',{workspace:after})).status,200);
  assert.equal((await third.owner(endpoint+'/preview',{csv:template+a})).body.existing.length,1);
});

test('Accountant receives matching posted balances, not raw documents, edits, settings or staff details',async t=>{
  const f=await fixture(t);await f.setup();
  const {owner}=f,reviewer=f.browser(),email='review@example.test';
  let rev=0;
  async function record(type,payload){
    const r=await owner('/api/commands',{type,payload,rev,key:key()});
    assert.equal(r.status,200,JSON.stringify(r.body.error));
    rev=r.body.workspace.rev;
    return r.body.result;
  }
  await record('store',{name:'Fixture shop',taxLabel:'Tax',taxId:'PRIVATE-TAX',address:'PRIVATE-ADDRESS'});
  const id=await record('product',{sku:'TEA',name:'Tea',barcode:'56189990',price:'100',tax:'0',reorder:'3',stock:'5',cost:'50'});
  await record('sale',{cart:[{id,quantity:2}],method:'Cash',customer:'PRIVATE-CUSTOMER'});
  await record('expense',{description:'PRIVATE-NARRATION',amount:'19',method:'Cash'});
  await record('save-ledger',{name:'Consulting',group:'Other income sources'});
  await record('create-centre',{name:'East'});
  const invite=await owner('/api/team/invite',{email,role:'accountant'});
  assert.equal(invite.status,200);
  assert.equal((await reviewer('/api/auth/join',{email,password:pass,code:invite.body.link.split('#join=')[1]})).status,200);
  const full=(await owner('/api/workspace')).body.workspace;
  const read=(await reviewer('/api/workspace')).body,visible=read.workspace;
  assert.equal(read.access.owner,false);
  assert.deepEqual(read.access.flags,['financeRead']);
  assert.deepEqual(new Set(read.access.permissions),new Set(['Reports','Chart of accounts','Ledger explorer','Inventory accounting']));
  assert.deepEqual(bookReport(visible),bookReport(full));
  assert.equal(bookReport(visible).profit,8100);
  assert.equal(ledgerReport(visible,'Cash').closing,18100);
  assert.equal(inventoryAccounting(visible).register,15000);
  assert.equal(inventoryAccounting(visible).variance,0);
  assert.equal(visible.costCentres[0].name,'East');
  assert.equal(visible.ledgerAccounts[0].name,'Consulting');
  assert.doesNotMatch(JSON.stringify(read),/PRIVATE-|56189990|@example\.test/);
  assert.ok(visible.journal.every(j=>/^J-\d+$/.test(j.ref)));
  assert.ok(full.journal.some(j=>j.ref==='PRIVATE-NARRATION'));
  for(const field of ['invoices','purchases','creditNotes','debitNotes','vouchers','bank','members','roles','audit','parties','plans','orders','stockLog'])
    assert.deepEqual(visible[field],[],field);
  for(const path of ['staff','upi-profile','sales-transfer','catalogue/template'])
    assert.equal((await reviewer('/api/team/'+path)).status,403,path);
  for(const path of ['import','invite','revoke','role','staff-role','alert-settings','upi-quote','upi-profile','sales-transfer/preview','catalogue/preview'])
    assert.equal((await reviewer('/api/team/'+path,{})).status,403,path);
  for(const type of ['sale','stock','archive','product','expense','voucher','create-centre','create-group','save-ledger','toggle-ledger','store','restore','bank-import'])
    assert.equal((await reviewer('/api/commands',{type,payload:{},key:key(),rev})).status,403,type);
  assert.deepEqual((await owner('/api/workspace')).body.workspace,full);
  for(const blocked of ['sell','products','stock']) {
    assert.equal((await owner('/api/team/role',{name:'Invalid '+blocked,permissions:['financeRead',blocked]})).status,400);
  }
  assert.equal((await owner('/api/team/role',{name:'Finance alerts',permissions:['financeRead','lowStock']})).status,200);
  const custom=(await owner('/api/team/staff')).body.roles.find(r=>r.name==='Finance alerts');
  assert.equal((await owner('/api/team/staff-role',{email,role:custom.id})).status,200);
  assert.equal((await reviewer('/api/workspace')).body.access.alerts.low[0].sku,'TEA');
  await f.restart();
  assert.equal((await reviewer('/api/workspace')).body.access.name,'Finance alerts');
  assert.equal((await owner('/api/team/staff-role',{email,role:'inventory-view'})).status,200);
  const changed=(await reviewer('/api/workspace')).body;
  assert.deepEqual(changed.workspace.journal,[]);
  assert.equal(changed.workspace.products[0].value,0);
  assert.ok(!changed.access.permissions.includes('Reports'));
  assert.equal((await owner('/api/team/revoke',{email})).status,200);
  assert.equal((await reviewer('/api/workspace')).status,401);
});

test('shared split: cashier retries post once, UPI stays separate, only owners can leave capped balances',async t=>{
  const f=await fixture(t), {owner}=f;
  await f.setup();
  const staff=f.browser(),email='split@example.test';
  assert.equal((await staff('/api/auth/join',{email,password:pass,code:await f.invite(email)})).status,200);
  assert.equal((await owner('/api/team/upi-profile',{vpa:'example@bank'})).status,200);
  const command=(client,type,payload,rev,k=key())=>client('/api/commands',{type,payload,rev,key:k});
  const product=await command(owner,'product',{sku:'TEA',name:'Tea',price:'100.01',tax:'5',reorder:'1',stock:'5',cost:'50'},0);
  assert.equal(product.status,200);
  const id=product.body.result;
  const cash={method:'Cash',amount:'100'},card={method:'Card',amount:'5.01'};
  const sale={cart:[{id,quantity:1}],method:'Split',tenders:[cash,card]};
  for(const changed of [{tenders:[cash,{...card,method:'UPI'}]},{upiQuote:'invalid'},{tenders:[cash,{...card,amount:'5'}]}]){
    assert.equal((await command(staff,'sale',{...sale,...changed},1)).status,422);
  }
  const k=key();
  const [first,retry]=await Promise.all([command(staff,'sale',sale,1,k),command(staff,'sale',sale,1,k)]);
  assert.equal(first.status,200);
  assert.equal(retry.body.result,first.body.result);
  assert.equal(first.body.workspace.journal.length,0);
  assert.deepEqual(first.body.workspace.invoices[0].payments.map(p=>p.amount),[10000,501]);
  assert.equal((await command(staff,'sale',{...sale,tenders:[card,cash]},1,k)).status,409);
  assert.equal((await command(staff,'sale',sale,1)).status,409);
  const saved=await command(owner,'party',{type:'Customer',name:'Credit customer',creditLimit:'5.01'},2);
  assert.equal(saved.status,200);
  const partial={...sale,method:'Split with balance',partyId:saved.body.workspace.parties[0].id,tenders:[cash]};
  assert.equal((await command(staff,'sale',partial,3)).status,403);
  assert.equal((await command(owner,'sale',partial,3)).status,200);
  assert.equal((await command(owner,'sale',partial,4)).status,422);
  await f.restart();
  const snapshot=(await owner('/api/workspace')).body.workspace;
  assert.equal(snapshot.rev,4);
  assert.equal(snapshot.invoices.length,2);
  assert.equal(snapshot.products[0].stock,3);
  assert.equal(snapshot.journal.filter(j=>j.type==='Payment').length,3);
  const bill=snapshot.invoices[0];
  assert.equal(bill.partyId,partial.partyId);
  assert.equal(bill.total-bill.payments[0].amount,501);
  assert.equal((await command(owner,'payment',{id:bill.id,...card},4)).status,200);
});


test('only the owner can export a data-only Team backup, without credentials or merchant configuration',async t=>{
  const f=await fixture(t);await f.setup();
  const {owner,outsider}=f,staff=f.browser(),email='backup-staff@example.test';
  assert.equal((await outsider('/api/team/backup')).status,401);
  const code=await f.invite(email);
  assert.equal((await staff('/api/auth/join',{email,password:pass,code})).status,200);
  assert.equal((await staff('/api/team/backup')).status,403);
  assert.equal((await owner('/api/team/upi-profile',{vpa:'test-team@bank'})).status,200);
  const response=await owner('/api/team/backup');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(Object.keys(response.body.workspace).sort(),Object.keys(migrate(blank())).sort());
  assert.deepEqual(Object.keys(response.body),['workspace']);
  assert.equal(response.body.workspace.store.name,'Fixture Store');
  assert.doesNotMatch(JSON.stringify(response.body),/test-team@bank|owner@example[.]test|backup-staff@example[.]test|scrypt-v2/);
});

import {verifiedBackup,unsealBackup} from '../dist/drive.mjs';
import {valid} from '../dist/operations.mjs';
test('encrypted recovery into a fresh Team database preserves sales and stock across restart',async t=>{
  const source=await fixture(t),target=await fixture(t);
  await source.setup();
  await target.setup();
  const command=(type,payload,rev)=>source.owner('/api/commands',{type,payload,rev,key:key()});
  const item=await command('product',{sku:'TEA',name:'Tea',barcode:'4520',price:'100',tax:'5',reorder:'1',stock:'5',cost:'50'},0);
  assert.equal(item.status,200);
  const sale=await command('sale',{cart:[{id:item.body.result,quantity:2}],method:'Cash',customer:'Fixture'},1);
  assert.equal(sale.status,200);
  const original=(await source.owner('/api/team/backup')).body.workspace;
  const sealed=await verifiedBackup(original,pass,valid);
  const workspace=await unsealBackup(sealed,pass);
  const restore=w=>target.owner('/api/team/import',{workspace:w});
  assert.equal((await restore({...workspace,journal:null})).status,422);
  const before=(await target.owner('/api/workspace')).body.workspace;
  for(const change of [
    s=>s.journal=[],
    s=>s.products[0].stock++,
    s=>s.journal.find(j=>j.type==='Sale').lines[1][0]='Other income',
    s=>s.invoices[0].payments[0].amount--,
    s=>s.stockLog.shift()
  ]){
    const bad=structuredClone(workspace);
    change(bad);
    assert.equal((await restore(bad)).status,422);
    assert.deepEqual((await target.owner('/api/workspace')).body.workspace,before);
  }
  await target.restart();
  assert.deepEqual((await target.owner('/api/workspace')).body.workspace,before);
  const alternate=structuredClone(workspace);
  alternate.store.name='Competing synthetic snapshot';
  const candidates=[workspace,alternate];
  const outcomes=await Promise.all(candidates.map(restore));
  assert.deepEqual(outcomes.map(result=>result.status).sort(),[200,409]);
  const winner=candidates[outcomes.findIndex(result=>result.status===200)];
  await target.restart();
  assert.equal((await restore(workspace)).status,409);
  const recovered=(await target.owner('/api/team/backup')).body.workspace;
  assert.equal(recovered.products[0].stock,3);
  assert.equal(recovered.invoices[0].total,21000);
  assert.ok(recovered.journal.length);
  assert.deepEqual(recovered,{...winner,rev:1});
});

import {readFile} from 'node:fs/promises';
test('previous main encrypted catalog rename restores on clean SQLite host after ambiguous import refused',async t=>{
  const target=await fixture(t);
  await target.setup();
  const raw=await readFile(new URL('./fixtures/legacy-rename.json',import.meta.url),'utf8');
  const original=await unsealBackup(raw,'synthetic legacy fixture');
  const load=async()=> (await target.owner('/api/team/backup')).body.workspace;
  const restore=workspace=>target.owner('/api/team/import',{workspace});
  const before=await load();
  const ambiguous=structuredClone(original);
  saveProduct(ambiguous,{sku:'TEA',name:'Another tea',stock:'0',price:'10',cost:'5',tax:'0',reorder:'0'});
  for(const m of ambiguous.stockLog)delete m.productId;
  const rejected=await restore(ambiguous);
  assert.equal(rejected.status,422);
  assert.match(rejected.body.error,/Legacy stock identities/);
  await target.restart();
  assert.deepEqual(await load(),before);
  assert.equal((await restore(original)).status,200);
  await target.restart();
  assert.deepEqual(await load(),{...original,rev:1,stockLog:original.stockLog.map(m=>({...m,productId:original.products[0].id}))});
  assert.equal((await restore(original)).status,409);
});

test('automatic backup snapshots are owner-only, data-only and bound to one login',async t=>{
  const f=await fixture(t);await f.setup();
  const path='/api/team/backup-version',email='folder-staff@example.test';
  assert.equal((await f.outsider(path)).status,401);
  const staff=f.browser(),code=await f.invite(email);
  assert.equal((await staff('/api/auth/join',{email,password:pass,code})).status,200);
  assert.equal((await staff(path)).status,403);
  const a=await f.owner(path);
  assert.equal(a.status,200);
  assert.equal(a.headers.get('cache-control'),'no-store');
  assert.deepEqual(a.body.workspace,(await f.owner('/api/team/backup')).body.workspace);
  assert.match(a.body.scope,/^[a-f0-9]{64}$/);
  assert.equal((await f.owner(path)).body.scope,a.body.scope);
  assert.equal((await f.owner('/api/auth/logout',{})).status,200);
  assert.equal((await f.owner(path)).status,401);
  assert.equal((await f.owner('/api/auth/login',{email:'owner@example.test',password:pass})).status,200);
  assert.notEqual((await f.owner(path)).body.scope,a.body.scope);
});

test('quoted checkout API rejects every basket mismatch without durable mutation',async t=>{
  const f=await fixture(t), {owner}=f;
  await f.setup();
  const state=async()=> (await owner('/api/workspace')).body.workspace;
  const command=async(type,payload)=>owner('/api/commands',{type,key:key(),rev:(await state()).rev,payload});
  const product=async sku=>{
    const res=await command('product',{sku,name:sku,price:'12.34',tax:'5',reorder:'0',stock:'6',cost:'2'});
    assert.equal(res.status,200,JSON.stringify(res.body));
    return res.body.result;
  };
  const a=await product('A'),b=await product('B'),c=await product('C');
  const cart=[{id:a,quantity:2},{id:b,quantity:1}];
  const quote=await command('order',{cart,customer:'Synthetic customer',discountAmount:'1.00'});
  assert.equal(quote.status,200,JSON.stringify(quote.body));
  const orderId=quote.body.result,before=await state();
  for(const mismatch of [[...cart,{id:c,quantity:1}],[cart[0]],[cart[0],{id:c,quantity:1}],[{...cart[0],quantity:1},cart[1]],[...cart,cart[0]]]){
    assert.equal((await command('sale',{orderId,cart:mismatch,method:'Cash'})).status,422);
    assert.deepEqual(await state(),before);
  }
  await f.restart();
  assert.deepEqual(await state(),before);
  const envelope={type:'sale',key:key(),rev:before.rev,payload:{orderId,cart:[...cart].reverse(),method:'Cash'}};
  const sale=await owner('/api/commands',envelope);
  assert.equal(sale.status,200,JSON.stringify(sale.body));
  const after=await state(), bill=after.invoices[0];
  assert.equal(after.rev,before.rev+1);
  assert.equal(bill.id,sale.body.result);
  assert.equal(bill.total,before.orders[0].total);
  assert.equal(after.orders[0].bill,bill.id);
  assert.equal(after.orders[0].status,'Fulfilled');
  assert.deepEqual([a,b,c].map(id=>after.products.find(p=>p.id===id).stock),[4,5,6]);
  await f.restart();
  const replay=await owner('/api/commands',envelope);
  assert.equal(replay.status,200);
  assert.equal(replay.body.result,bill.id);
  assert.deepEqual(await state(),after);
});


test('clean encrypted Team recovery excludes stale merchant destinations, staff, invites and sessions',async t=>{
  const source=await fixture(t),target=await fixture(t);
  await source.setup();
  await target.setup();
  const oldVpa='synthetic-old@bank',newVpa='synthetic-new@bank';
  const oldEmail='old-cashier@example.test',pendingEmail='old-invite@example.test',newEmail='new-cashier@example.test';
  const oldStaff=source.browser(),newStaff=target.browser();
  const pending=await source.invite(pendingEmail);
  const joined=await oldStaff('/api/auth/join',{email:oldEmail,password:pass,code:await source.invite(oldEmail)});
  assert.equal(joined.status,200);
  const oldCookie=joined.headers.get('set-cookie').split(';')[0];
  assert.equal((await source.owner('/api/team/upi-profile',{vpa:oldVpa})).status,200);
  const product=await source.owner('/api/commands',{type:'product',payload:{sku:'SAFE',name:'Synthetic tea',price:'25',tax:'0',reorder:'0',stock:'4',cost:'10'},rev:0,key:key()});
  assert.equal(product.status,200);
  const cart=[{id:product.body.result,quantity:1}];
  const sale=await oldStaff('/api/commands',{type:'sale',payload:{cart,method:'Cash'},rev:1,key:key()});
  assert.equal(sale.status,200);
  const quote=await oldStaff('/api/team/upi-quote',{rev:2,sale:{cart,method:'UPI'}});
  assert.equal(quote.status,200);
  assert.equal(new URL(quote.body.uri).searchParams.get('pa'),oldVpa);
  const backup=await source.owner('/api/team/backup');
  assert.equal(backup.status,200);
  const original=backup.body.workspace;
  assert.deepEqual(Object.keys(original).sort(),Object.keys(migrate(blank())).sort());
  const text=JSON.stringify(backup.body);
  for(const excluded of [oldVpa,oldEmail,pendingEmail,pending,oldCookie,quote.body.id]){
    assert.ok(!text.includes(excluded),'Unexpected host-only metadata in business export');
  }
  const sealed=await verifiedBackup(original,pass,valid);
  const restored=await unsealBackup(sealed,pass);
  assert.deepEqual(restored,original);
  assert.equal((await target.owner('/api/team/upi-profile')).body.vpa,'');
  assert.equal((await target.owner('/api/team/import',{workspace:restored})).status,200);
  const expected={...original,rev:1};
  assert.deepEqual((await target.owner('/api/team/backup')).body.workspace,expected);
  assert.equal((await target.owner('/api/team/upi-profile')).body.vpa,'');
  assert.deepEqual((await target.owner('/api/team/staff')).body.staff,[]);
  assert.deepEqual((await target.owner('/api/team/staff')).body.invites,[]);
  assert.equal((await target.outsider('/api/workspace',undefined,{Cookie:oldCookie})).status,401);
  assert.equal((await target.outsider('/api/auth/login',{email:oldEmail,password:pass})).status,401);
  assert.equal((await target.outsider('/api/auth/join',{email:pendingEmail,password:pass,code:pending})).status,403);
  const invite=await target.invite(newEmail);
  assert.equal((await newStaff('/api/auth/join',{email:newEmail,password:pass,code:invite})).status,200);
  assert.deepEqual((await newStaff('/api/workspace')).body.access.permissions,['Point of sale']);
  assert.equal((await newStaff('/api/team/upi-quote',{rev:1,sale:{cart,method:'UPI'}})).status,409);
  assert.equal((await newStaff('/api/team/upi-profile',{vpa:oldVpa})).status,403);
  assert.equal((await target.owner('/api/team/upi-profile',{vpa:newVpa})).status,200);
  assert.equal((await newStaff('/api/team/upi-profile',{vpa:oldVpa})).status,403);
  assert.equal((await newStaff('/api/team/upi-profile')).status,403);
  const fresh=await newStaff('/api/team/upi-quote',{rev:1,sale:{cart,method:'UPI'}});
  assert.equal(fresh.status,200);
  assert.equal(fresh.body.vpa,newVpa);
  assert.equal(new URL(fresh.body.uri).searchParams.get('pa'),newVpa);
  // No payment is sent or claimed. A cash sale verifies reopening the till.
  assert.equal((await newStaff('/api/commands',{type:'sale',payload:{cart,method:'Cash'},rev:1,key:key()})).status,200);
  const after=(await target.owner('/api/team/backup')).body.workspace;
  assert.equal(after.products[0].stock,2);
  assert.equal(after.invoices.length,2);
  await target.restart();
  assert.deepEqual((await target.owner('/api/team/backup')).body.workspace,after);
  assert.equal((await target.owner('/api/team/upi-profile')).body.vpa,newVpa);
  const staff=(await target.owner('/api/team/staff')).body.staff;
  assert.deepEqual(staff.map(({email,active,role})=>({email,active:Boolean(active),role})),[{email:newEmail,active:true,role:'counter'}]);
  assert.equal((await target.outsider('/api/workspace',undefined,{Cookie:oldCookie})).status,401);
  assert.equal((await source.owner('/api/team/upi-profile')).body.vpa,oldVpa);
  assert.deepEqual((await source.owner('/api/team/backup')).body.workspace,original);
});
