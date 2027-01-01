/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {once} from 'node:events';
import {appendFileSync} from 'node:fs';
import {request} from 'node:https';
import {randomBytes} from 'node:crypto';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

const [repo,certDir,portArg,markerArg,auditArg]=process.argv.slice(2);
if(!repo||!certDir||!/^[0-9]{4,5}$/.test(portArg||'')||Number(portArg)<1024||Number(portArg)>65535||!markerArg)
  throw Error('Usage: node team-fixture.mjs <Team Git checkout> <fresh TLS dir> <port> <ready file>');
const {createTeam}=await import(pathToFileURL(resolve(repo,'team','server.mjs')).href);
const [key,cert,ca]=await Promise.all(['fixture-server.key','fixture-server.pem','fixture-root.pem']
  .map(f=>readFile(join(certDir,f))));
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

function account(){
  let cookie='';
  return (path,data)=>new Promise((ok,fail)=>{
    const payload=data===undefined?null:JSON.stringify(data);
    const headers={Host:new URL(origin).host,Connection:'close',
      ...(payload===null?{}:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}),
      ...(cookie?{Cookie:cookie}:{})};
    const req=request({hostname:'127.0.0.1',port,path,method:payload===null?'GET':'POST',ca,headers},res=>{
      if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));
      res.on('end',()=>{
        if(res.statusCode!==200){fail(Error('fixture request '+path+' failed: '+res.statusCode));return;}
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
  await once(team.server,'listening');
  const owner=account();
  await owner('/api/auth/setup',{company:'Android Synthetic Team',email:'owner@example.test',
    password:ownerPassword,code:team.setupCode});
  const {link}=await owner('/api/team/invite',{email});
  await account()('/api/auth/join',{email,password:staffPassword,code:new URL(link).hash.slice('#join='.length)});
  await owner('/api/commands',{key:randomBytes(12).toString('hex'),type:'product',rev:0,payload:{
    sku,name:productName,tax:'0',price:'10.25',stock:'2',cost:'5',reorder:'0'
  }});
  const ready={schema:'shopx-android-fixture-v1',origin,email,staffPassword,ownerPassword,
    productName,sku,startingStock:2,totalPaise:1025,caPath:resolve(certDir,'fixture-root.pem')};
  await writeFile(marker,JSON.stringify(ready),{flag:'wx',mode:0o600});
  createdMarker=true;
  console.log('ShopX synthetic HTTPS fixture ready.');
} catch (error) {
  await stop();
  console.error(error.message);
  process.exitCode=1;
}
