/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {appendFileSync} from 'node:fs';
import {request} from 'node:https';
import {randomBytes} from 'node:crypto';
import {readFile,mkdtemp,writeFile,rm,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

const phase=name=>console.log('QA fixture phase: '+name);
phase('entry');
const [repo,certDir,portArg,markerArg,auditArg,recoverySource]=process.argv.slice(2);
if(!repo||!certDir||!/^[0-9]{4,5}$/.test(portArg||'')||Number(portArg)<1024||Number(portArg)>65535||!markerArg)
  throw Error('Usage: node team-fixture.mjs <Team Git checkout> <fresh TLS dir> <port> <ready file>');
phase('server-import');
const {createTeam}=await import(pathToFileURL(resolve(repo,'team','server.mjs')).href);
phase('tls-read');
const [key,cert,ca]=await Promise.all(['fixture-server.key','fixture-server.pem','fixture-root.pem']
  .map(f=>readFile(join(certDir,f))));
phase('temp-directory');
const directory=await mkdtemp(join(tmpdir(),'shopx-android-fixture-books-'));
const port=Number(portArg);
const origin='https://10.0.2.2:'+port;
const marker=resolve(markerArg);
const connectionAudit=marker+'.connection-events';
const email='cashier@example.test';
const productName='Fixture Tea';
const sku='ANDROIDFIXTURE';
const password=()=>randomBytes(16).toString('hex');
const ownerPassword=password(), staffPassword=password();
let team, createdMarker=false, createdAudit=false, stopping=false;

function account(targetOrigin=origin,targetPort=port){
  let cookie='';
  return (path,data,expected=200)=>new Promise((ok,fail)=>{
    const payload=data===undefined?null:JSON.stringify(data);
    const headers={Host:new URL(targetOrigin).host,Connection:'close',
      ...(payload===null?{}:{Origin:targetOrigin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}),
      ...(cookie?{Cookie:cookie}:{})};
    const req=request({hostname:'127.0.0.1',port:targetPort,path,method:payload===null?'GET':'POST',ca,headers},res=>{
      if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));
      res.on('end',()=>{
        if(res.statusCode!==expected){fail(Error('fixture request '+path+' failed: '+res.statusCode));return;}
        try{ok(JSON.parse(Buffer.concat(chunks)));}catch(e){fail(e);}
      });
      res.on('error',fail);
    });
    req.on('error',fail);
    req.setTimeout(5000,()=>req.destroy(Error('fixture request timed out')));
    req.end(payload||undefined);
  });
}
async function stop(){
  if(stopping)return;
  stopping=true;
  if(team?.server.listening)await new Promise(r=>team.server.close(r));
  if(createdMarker)await rm(marker,{force:true});
  if(createdAudit)await rm(connectionAudit,{force:true});
  await rm(directory,{recursive:true,force:true});
}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void stop();});
try {
phase('create-server');
  team=createTeam({origin,directory,tls:{key,cert,minVersion:'TLSv1.2'}});
  // Optional QA-only audit records whether a cookie was sent, never its value.
  // Ignore fixture setup requests, and record only until the caller checks it.
  if(auditArg)team.server.prependListener('request',req=>{
    if(createdMarker)appendFileSync(auditArg,(req.headers.cookie?'cookie':'none')+'\n',{mode:0o600});
  });
  // Record counts only: no paths, headers, addresses, bodies or TLS error text.
  await writeFile(connectionAudit,'',{flag:'wx',mode:0o600});
  createdAudit=true;
  const observe=event=>{if(createdMarker)appendFileSync(connectionAudit,event+'\n');};
  team.server.on('secureConnection',()=>observe('tls-ok'));
  team.server.on('tlsClientError',()=>observe('tls-error'));
  team.server.prependListener('request',(_req,res)=>{
    observe('http-request');
    res.once('finish',()=>observe(res.statusCode<400?'http-ok':'http-error'));
  });
  team.server.listen(port,'127.0.0.1');
phase('listen');
  await once(team.server,'listening');
phase('owner-setup');
  const owner=account();
  await owner('/api/auth/setup',{company:'Android Synthetic Team',email:'owner@example.test',
    password:ownerPassword,code:team.setupCode});
phase('invite');
  const {link}=await owner('/api/team/invite',{email});
phase('join');
  await account()('/api/auth/join',{email,password:staffPassword,code:new URL(link).hash.slice('#join='.length)});
  if(recoverySource){
    // Source is the independently populated, loopback-only QA fixture; no customer data.
phase('source-marker');
    assert.equal((await stat(recoverySource)).mode&0o777,0o600,'Synthetic source marker must be private.');
    const source=JSON.parse(await readFile(recoverySource,'utf8'));
    const sourceURL=new URL(source.origin);
    assert.ok(source.schema==='shopx-android-fixture-v1'&&sourceURL.protocol==='https:'&&
      sourceURL.hostname==='10.0.2.2'&&sourceURL.port&&sourceURL.port!==String(port)&&
      !sourceURL.username&&!sourceURL.password&&sourceURL.pathname==='/'&&!sourceURL.search&&!sourceURL.hash&&
      /^[a-f0-9]{32}$/.test(source.ownerPassword)&&source.caPath===resolve(certDir,'fixture-root.pem'),
      'Recovery source must be a distinct synthetic fixture with identical QA CA.');
phase('source-login');
    const originalOwner=account(source.origin,Number(sourceURL.port));
    await originalOwner('/api/auth/login',{email:'owner@example.test',password:source.ownerPassword});
phase('source-read');
    const original=(await originalOwner('/api/team/backup')).workspace;
    assert.ok(original.invoices.length===1&&original.invoices[0].total===1025&&
      original.products.find(p=>p.sku===sku)?.stock===1&&original.journal.length>0,
      'Source must contain a real seeded cashier checkout.');
phase('backup-import');
    const {verifiedBackup,unsealBackup}=await import(pathToFileURL(resolve(repo,'dist','drive.mjs')).href);
    const {valid}=await import(pathToFileURL(resolve(repo,'dist','operations.mjs')).href);
    const pass=password(), backupFile=join(directory,'encrypted-fixture.json');
phase('backup-seal');
    const raw=await verifiedBackup(original,pass,valid);
phase('backup-write');
    await writeFile(backupFile,raw,{flag:'wx',mode:0o600});
    const sealed=await readFile(backupFile,'utf8');
phase('target-read');
    const empty=(await owner('/api/team/backup')).workspace;
    assert.equal(empty.rev,0);
phase('wrong-passphrase');
    await assert.rejects(unsealBackup(sealed,password()));
    assert.deepEqual((await owner('/api/team/backup')).workspace,empty);
phase('backup-unseal');
    const restored=await unsealBackup(sealed,pass);
    assert.deepEqual(restored,original);
phase('restore');
    await owner('/api/team/import',{workspace:restored});
    // Backup uses the server's businessKeys projection, derived from migrate(blank()).
    // The internal empty members array is intentionally omitted from that API.
    // Preserve strict equality for every business field, with only the documented revision change.
    assert.ok(!Object.hasOwn(original,'members'),'Source backup must omit membership state.');
    const expected={...original,rev:1};
phase('restored-read');
    const recovered=(await owner('/api/team/backup')).workspace;
    assert.ok(!Object.hasOwn(recovered,'members'),'Recovered backup must omit membership state.');
    assert.deepEqual(recovered,expected);
phase('overwrite-denial');
    await owner('/api/team/import',{workspace:restored},409);
    assert.deepEqual((await owner('/api/team/backup')).workspace,recovered);
    assert.deepEqual((await originalOwner('/api/team/backup')).workspace,original);
phase('backup-cleanup');
    await rm(backupFile);
  }else{
  await owner('/api/commands',{key:randomBytes(12).toString('hex'),type:'product',rev:0,payload:{
    sku,name:productName,tax:'0',price:'10.25',stock:'2',cost:'5',reorder:'0'
  }});
  }
  const ready={schema:'shopx-android-fixture-v1',origin,email,staffPassword,ownerPassword,
    productName,sku,startingStock:2,recovered:!!recoverySource,totalPaise:1025,caPath:resolve(certDir,'fixture-root.pem')};
phase('ready-write');
  await writeFile(marker,JSON.stringify(ready),{flag:'wx',mode:0o600});
  createdMarker=true;
  console.log('ShopX synthetic HTTPS fixture ready.');
} catch (error) {
  await stop();
  console.error('Synthetic Team fixture failed ('+error.name+').');
  process.exitCode=1;
}
