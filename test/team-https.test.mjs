/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {request} from 'node:https';
import {execFileSync} from 'node:child_process';
import {network} from '../team/launch.mjs';
import {createTeam} from '../team/server.mjs';

test('LAN configuration rejects plain HTTP; verified HTTPS marks sessions Secure',{timeout:15000},async t=>{
  assert.throws(()=>createTeam({directory:'unused',origin:'http://192.168.0.2:8787'}),/trusted HTTPS/);
  try{execFileSync('openssl',['version'],{stdio:'ignore'});}catch{return t.skip('Needs OpenSSL for a short-lived fixture certificate');}
  const tmp=await mkdtemp(join(tmpdir(),'shopx-tls-test-'));
  let app;
  t.after(async()=>{
    if(app?.server.listening)await new Promise(r=>app.server.close(r));
    await rm(tmp,{recursive:true,force:true});
  });
  const certFile=join(tmp,'cert.pem'),keyFile=join(tmp,'key.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=ShopX Fixture','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'});
  const [key,cert]=await Promise.all([readFile(keyFile),readFile(certFile)]);
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='https://127.0.0.1:'+port;
  const env={SHOPX_TLS_KEY:keyFile,SHOPX_TLS_CERT:certFile,SHOPX_PORT:String(port),SHOPX_ORIGIN:origin};
  const {tls}=network(env);
  assert.equal(tls.minVersion,'TLSv1.2');
  assert.deepEqual(tls.key,key);
  assert.throws(()=>network({...env,SHOPX_BIND:'192.168.1.2',SHOPX_ORIGIN:'https://192.168.1.2:'+port}),/certificate does not cover/);
  app=createTeam({directory:tmp,origin,tls});
  app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  const response=await new Promise((resolve,reject)=>{
    const req=request(origin+'/api/auth/setup',{ca:cert,method:'POST',headers:{Origin:origin,'Content-Type':'application/json'}},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({headers:res.headers,status:res.statusCode,data:JSON.parse(Buffer.concat(chunks))}));
    });
    req.on('error',reject);
    req.end(JSON.stringify({email:'owner@example.test',company:'TLS fixture',password:'fixture - not a secret',code:app.setupCode}));
  });
  assert.equal(response.status,200);
  assert.equal(response.data.ok,true);
  assert.match(response.headers['set-cookie'][0],/^__Host-shopx=.*HttpOnly; SameSite=Strict; Secure$/);
  assert.match(response.headers['strict-transport-security'],/^max-age=/);
});
