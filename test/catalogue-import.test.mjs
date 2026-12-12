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
import {reviewCatalogue,CATALOGUE_TEMPLATE,CATALOGUE_COLUMNS} from '../team/catalogue-import.mjs';

const header=CATALOGUE_COLUMNS.join(',');
const csv=(...rows)=>[header,...rows].join('\n');
const requestKey=()=>randomBytes(12).toString('hex');
const password='synthetic fixture password';
test('catalogue parser accepts names with comma and escaped quotes, BOM/CRLF, and leading-zero barcode',()=>{
  const good=reviewCatalogue('\uFEFF'+header+'\r\nTEA,"Tea, ""Gold""",001234,Pantry,10.05,5.25,10\r\n',[]);
  assert.equal(good.errorCount,0);
  assert.deepEqual(good.rows[0],{line:2,product:{sku:'TEA',name:'Tea, "Gold"',barcode:'001234',category:'Pantry',price:'10.05',tax:'5.25',reorder:'10',stock:'0',cost:'0'}});
  assert.equal(reviewCatalogue(CATALOGUE_TEMPLATE,[]).total,1);
});
test('catalogue parser rejects invalid syntax, untrusted numeric cells, duplicate and existing IDs, and oversize batches',()=>{
  const errors=reviewCatalogue(csv(
    'TEA,Tea,001234,Pantry,10,5,5',
    'BISCUIT,Biscuit,tea,Pantry,100,1,5',
    'SOAP,Soap,archived,Personal,1,1,1',
    'PIE,=untrusted,991,,1,1,1',
    'JAM,Jam,992,,50,101,1',
    'GUM,"bad quote"trail,993,,1,1,1',
    'WAX,Wax,994,,1.001,5,-1',
    'RAS,Control\u0000characters,995,,1,1,1',
    'PEN,Pen,996,,1,1,1,extra'
  ),[{sku:'ARCHIVED',barcode:'',archived:true}]);
  assert.equal(errors.errorCount,8);
  assert.deepEqual(errors.errors.map(e=>e.line),[3,4,5,6,7,8,9,10]);
  assert.match(errors.errors[0].reason,/repeats.*line 2/);
  assert.match(errors.errors[1].reason,/existing product, including archived/);
  assert.equal(reviewCatalogue('wrong\nX',[]).errors[0].line,1);
  assert.throws(()=>reviewCatalogue('X'.repeat(200_001),[]),/under 200 KB/);
  assert.throws(()=>reviewCatalogue(csv(...Array(301).fill('SKU,Name,,,1,1,1')),[]),/at most 300/);
});
test('catalogue team API enforces product role, no-write preview, signed revision, atomicity and retries',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-catalogue-test-'));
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
  const owner=client(), viewer=client(), maintainer=client();
  const base='/api/team/catalogue/';
  assert.equal((await viewer(base+'template')).status,401);
  assert.equal((await owner('/api/auth/setup',{email:'owner@example.test',company:'Team fixture',password,code:app.setupCode})).status,200);
  for(const [person,email,role] of [[viewer,'viewer@example.test','inventory-view'],[maintainer,'editor@example.test','stock-manager']]){
    const invite=await owner('/api/team/invite',{email,role});
    assert.equal(invite.status,200);
    assert.equal((await person('/api/auth/join',{email,password,code:invite.body.link.split('#join=')[1]})).status,200);
  }
  assert.equal((await viewer(base+'template')).status,403);
  assert.equal((await viewer(base+'preview',{csv:CATALOGUE_TEMPLATE})).status,403);
  assert.equal((await viewer(base+'import',{csv:CATALOGUE_TEMPLATE})).status,403);
  const provision=await maintainer(base+'template');
  assert.equal(provision.status,200);
  assert.match(provision.headers.get('content-disposition'),/attachment.*shopx-new-products-template\.csv/);
  assert.equal(provision.body,CATALOGUE_TEMPLATE);
  const valid=csv('TEA,"Tea, Gold",001234,Pantry,10.05,5.25,10','JAM,Jam,00456,Pantry,25,0,0');
  const broken=await maintainer(base+'preview',{csv:csv('TEA,Tea,001234,,10,0,3','JAM,Jam,001234,,25,0,0')});
  assert.equal(broken.status,200);
  assert.equal(broken.body.errorCount,1);
  assert.equal(broken.body.confirmation,null);
  assert.equal((await owner('/api/workspace')).body.workspace.products.length,0);
  const preview=await maintainer(base+'preview',{csv:valid});
  assert.equal(preview.body.total,2);
  assert.equal(preview.body.revision,0);
  assert.ok(preview.body.confirmation);
  assert.equal((await owner('/api/workspace')).body.workspace.rev,0);
  const batch={csv:valid,revision:preview.body.revision,confirmation:preview.body.confirmation,key:requestKey()};
  assert.equal((await owner(base+'import',{...batch,key:requestKey()})).status,409,'a second authorized user cannot reuse somebody else’s preview');
  assert.equal((await maintainer(base+'import',{...batch,csv:valid.replace('Jam','Changed Jam')})).status,409,'preview binds exact data');
  const other=await owner('/api/commands',{type:'product',payload:{sku:'OTHER',name:'Other',barcode:'999',price:'5',tax:'0',reorder:'0',stock:'0'},rev:0,key:requestKey()});
  assert.equal(other.status,200);
  assert.equal((await maintainer(base+'import',batch)).status,409,'preview binds workspace revision');
  assert.equal((await owner('/api/workspace')).body.workspace.products.length,1);
  const redo=await maintainer(base+'preview',{csv:valid});
  const same={csv:valid,revision:redo.body.revision,confirmation:redo.body.confirmation,key:requestKey()};
  const imported=await maintainer(base+'import',same);
  assert.equal(imported.status,200,JSON.stringify(imported.body));
  assert.equal(imported.body.result.added,2);
  assert.equal(imported.body.workspace.rev,2);
  const unchanged=await maintainer(base+'import',same);
  assert.equal(unchanged.status,200);
  assert.equal(unchanged.body.workspace.rev,2);
  assert.equal((await maintainer(base+'import',{...same,csv:valid.replace('Jam','Changed Jam')})).status,409);
  const state=(await owner('/api/workspace')).body.workspace;
  assert.equal(state.products.length,3);
  const tea=state.products.find(p=>p.sku==='TEA');
  assert.deepEqual([tea.barcode,tea.price,tea.tax,tea.stock,tea.value],['001234',1005,525,0,0]);
  assert.equal(state.journal.length,0);
  assert.equal(state.stockLog.length,0);
  assert.equal(state.audit[0].action,'Imported new products');
  const duplicate=await maintainer(base+'preview',{csv:valid});
  assert.equal(duplicate.body.errorCount,2);
  assert.equal(duplicate.body.confirmation,null);
});
