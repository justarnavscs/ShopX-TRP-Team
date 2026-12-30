/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createTeam} from '../team/server.mjs';
import {sealBackup,unsealBackup} from '../dist/drive.mjs';
import {bookReport,inventoryAccounting} from '../dist/books.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const pass='synthetic-only QA passphrase', key=()=>randomBytes(12).toString('hex');
async function host(t, name) {
 const directory=await mkdtemp(join(tmpdir(),'shopx-isolated-qa-'));
 const picker=createServer().listen(0,'127.0.0.1'); await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
 const origin='http://127.0.0.1:'+port, app=createTeam({directory,origin});
 app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
 t.after(async()=>{await new Promise(r=>app.server.close(r));await rm(directory,{recursive:true,force:true});});
 let cookie='';
 const call=async(path,body,override={})=>{const response=await fetch(origin+path,{headers:{Connection:'close',...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin}:{}),...override},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const set=response.headers.get('set-cookie'); if(set)cookie=set.split(';')[0];return {status:response.status,data:await response.json()};};
 assert.equal((await call('/api/auth/setup',{email:'owner@example.test',company:name,password:pass,code:app.setupCode})).status,200);
 return {call,cookie:()=>cookie,cmd:(type,payload,rev)=>call('/api/commands',{type,payload,rev,key:key()})};
}
test('Separate synthetic company hosts reject foreign sessions and restore encrypted accounting records',async t=>{
 const a=await host(t,'Synthetic A'), b=await host(t,'Synthetic B');
 const p=await a.cmd('product',{sku:'ONLY-A',name:'Test item',price:'100',tax:'5',stock:'5',cost:'50',reorder:'1'},0);assert.equal(p.status,200,JSON.stringify(p.data));
 const receipt=await a.cmd('sale',{cart:[{id:p.data.result,quantity:2}],method:'Cash',customer:'Synthetic customer'},1);assert.equal(receipt.status,200,JSON.stringify(receipt.data));
 const aSnapshot=(await a.call('/api/workspace')).data.workspace, bSnapshot=(await b.call('/api/workspace')).data.workspace;
 assert.equal(bSnapshot.store.name,'Synthetic B');assert.equal(bSnapshot.products.length,0);
 assert.equal((await b.call('/api/workspace',undefined,{Cookie:a.cookie()})).status,401);
 const backup=(await a.call('/api/team/backup')).data.workspace;
 const sealed=await sealBackup(backup,pass);
 await assert.rejects(unsealBackup(sealed,pass+' wrong'));
 const corrupt=JSON.parse(sealed);corrupt.data=(corrupt.data[0]==='A'?'B':'A')+corrupt.data.slice(1);await assert.rejects(unsealBackup(JSON.stringify(corrupt),pass));
 assert.deepEqual((await b.call('/api/workspace')).data.workspace,bSnapshot);
 const restored=await b.call('/api/team/import',{workspace:await unsealBackup(sealed,pass)});
 assert.equal(restored.status,200,JSON.stringify(restored.data));
 const bRestored=(await b.call('/api/workspace')).data.workspace;
 for(const field of ['products','invoices','journal','stockLog'])assert.deepEqual(bRestored[field],aSnapshot[field],field);
 assert.deepEqual(bookReport(bRestored),bookReport(aSnapshot));assert.deepEqual(inventoryAccounting(bRestored),inventoryAccounting(aSnapshot));
 assert.equal((await b.call('/api/team/import',{workspace:backup})).status,409);
 assert.deepEqual((await b.call('/api/workspace')).data.workspace,bRestored);
 assert.deepEqual((await a.call('/api/workspace')).data.workspace,aSnapshot);
});
