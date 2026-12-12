/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {existsSync,mkdtempSync,rmSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {defaultData,network} from '../team/launch.mjs';

const entry=fileURLToPath(new URL('../team/server.mjs',import.meta.url));
const repo=fileURLToPath(new URL('../',import.meta.url));
const pass='local test fixture only';
function fixture(t) {
  const cwd=mkdtempSync(join(tmpdir(),'ShopX Team '));
  const env={...process.env};
  for (const name in env) if (name.startsWith('SHOPX_')) delete env[name];
  env.LOCALAPPDATA=env.XDG_DATA_HOME=env.HOME=env.USERPROFILE=cwd;
  const children=[];
  t.after(async()=>{
    for(const child of children) if (child.exitCode===null && !child.signalCode) {
      const closed=once(child,'close');
      child.kill('SIGKILL');await closed;
    }
    rmSync(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  });
  const run=(options,...args)=>spawnSync(process.execPath,[entry,...args],{
    cwd,env:{...env,...options},encoding:'utf8',timeout:6000
  });
  async function start(dir,port,cmd=process.execPath,args=[entry]) {
    const child=spawn(cmd,args,{cwd:process.platform==='win32' && cmd!==process.execPath?repo:cwd,env:{...env,SHOPX_DATA:dir,SHOPX_PORT:String(port)},stdio:'pipe'});
    children.push(child);
    const done=once(child,'close');
    let log='',errors='';
    child.stderr.on('data',data=>errors+=data);
    await new Promise((res,rej)=>{
      const timer=setTimeout(()=>rej(Error('Launch timed out: '+errors)),7000);
      child.stdout.on('data',data=>{
        log+=data;if (log.includes('Press Ctrl+C')||log.includes('press Ctrl+C')) {clearTimeout(timer);res();}
      });
      child.once('close',()=>{clearTimeout(timer);rej(Error('Exited before startup: '+errors));});
    });
    const origin='http://127.0.0.1:'+port;
    assert.ok(log.includes(origin+'/'));
    return {
      code:log.match(/private\): (\S+)/)?.[1],
      request:(path,body,cookie='')=>fetch(origin+path,{method:body?'POST':'GET',
        headers:{'Content-Type':'application/json',Origin:origin,Connection:'close',Cookie:cookie},
        ...(body?{body:JSON.stringify(body)}:{})}),
      async stop(signal=false) {
        if (signal) child.kill('SIGTERM'); else child.stdin.end('stop\n');
        assert.equal((await done)[0],0,errors);
        assert.match(log,/ShopX stopped/);
      }
    };
  }
  return {cwd,run,start};
}
async function freePort() {
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');
  const port=picker.address().port;
  await new Promise(r=>picker.close(r));
  return port;
}

test('stable profile data across installations; check never starts or initializes a company',t=>{
  assert.equal(defaultData('win32',{LOCALAPPDATA:'D:\\Profile'},'C:\\Home'),'D:\\Profile\\ShopX-TRP-Team');
  assert.equal(defaultData('darwin',{},'/Users/owner'),'/Users/owner/Library/Application Support/ShopX-TRP-Team');
  assert.equal(defaultData('linux',{XDG_DATA_HOME:'relative'},'/home/owner'),'/home/owner/.local/share/shopx-trp-team');
  assert.equal(defaultData('linux',{XDG_DATA_HOME:'/store'},'/home/owner'),'/store/shopx-trp-team');
  const {cwd,run}=fixture(t);
  const dir=join(cwd,'new data');
  const check=run({SHOPX_DATA:dir},'--check');
  assert.equal(check.status,0,check.stderr);
  assert.ok(check.stdout.includes(dir));
  assert.doesNotMatch(check.stdout,/setup code/i);
  assert.equal(existsSync(dir),false);
  const old=join(cwd,'.shopx-team');
  mkdirSync(old,{mode:0o700});writeFileSync(join(old,'shopx.sqlite'),'dummy');
  const legacy=run({},'--check');
  assert.equal(legacy.status,1,legacy.stderr);assert.match(legacy.stderr,/Existing Team data/);
  assert.equal(run({SHOPX_DATA:dir},'--typo').status,1);
  assert.equal(existsSync(dir),false);
  mkdirSync(dir,{mode:0o700});writeFileSync(join(dir,'.migration-pending'),'');
  assert.match(run({SHOPX_DATA:dir},'--check').stderr,/Incomplete migration/);
});

test('LAN host must be private, explicit, and HTTPS; insecure or mismatched addresses fail closed',()=>{
  assert.equal(network({}).origin,'http://127.0.0.1:8787');
  assert.equal(network({SHOPX_BIND:'localhost'}).origin,'http://localhost:8787');
  for (const host of ['0.0.0.0','::','172.32.0.1','8.8.8.8','example.com'])
    assert.throws(()=>network({SHOPX_BIND:host}),/private LAN/);
  for (const host of ['192.168.1.5','172.16.1.2','10.1.2.3'])
    assert.throws(()=>network({SHOPX_BIND:host}),/trusted TLS/);
  assert.throws(()=>network({SHOPX_ORIGIN:'http://localhost:8787'}),/exact server/);
  assert.throws(()=>network({SHOPX_PORT:'80'}),/PORT/);
  assert.throws(()=>network({SHOPX_TLS_KEY:'missing'}),/Set both/);
});

test('actual host launcher: clean stop, exclusive data lock, restart and verified migration with revoked sessions',{timeout:30000},async t=>{
  const {cwd,start,run}=fixture(t);
  const src=join(cwd,'.shopx-team'), dest=join(cwd,'New store'), port=await freePort();
  const windows=process.platform==='win32';
  const launch=windows?[process.env.ComSpec||'cmd.exe',['/d','/c','start-team.cmd']]:
    ['/bin/sh',[join(repo,process.platform==='darwin'?'start-team.command':'start-team.sh')]];
  const first=await start(src,port,...launch);
  assert.ok(first.code);
  const owner={email:'owner@example.test',password:pass};
  const setup=await first.request('/api/auth/setup',{...owner,company:'Cross platform shop',code:first.code});
  assert.equal(setup.status,200);
  const cookie=setup.headers.get('set-cookie').split(';')[0];
  await setup.text();
  assert.equal((await first.request('/api/team/invite',{email:'staff@example.test'},cookie)).status,200);
  const duplicate=run({SHOPX_DATA:src,SHOPX_PORT:String(await freePort())});
  assert.equal(duplicate.status,1,duplicate.stderr);assert.match(duplicate.stderr,/lock this data folder/);
  assert.equal(run({SHOPX_DATA:dest},'--migrate-from',src).status,1);
  assert.equal(existsSync(dest),false);
  await first.stop();
  const original=readFileSync(join(src,'shopx.sqlite'));
  const copied=run({SHOPX_DATA:dest},'--migrate-from',src);
  assert.equal(copied.status,0,copied.stderr);
  assert.match(copied.stdout,/Verified copy/);
  assert.deepEqual(readFileSync(join(src,'shopx.sqlite')),original);
  assert.match(run({SHOPX_DATA:dest},'--migrate-from',src).stderr,/Refusing to overwrite/);
  const db=new DatabaseSync(join(dest,'shopx.sqlite'),{readOnly:true});
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM invites').get().n,0);
    assert.match(db.prepare('SELECT data FROM workspace').get().data,/Cross platform shop/);
  } finally {db.close();}
  const second=await start(dest,port);
  assert.equal(second.code,undefined);
  assert.equal((await second.request('/api/workspace',undefined,cookie)).status,401);
  assert.equal((await second.request('/api/auth/login',owner)).status,200);
  await second.stop(!windows);
  const again=await start(dest,port);
  assert.equal(again.code,undefined);
  assert.equal((await again.request('/api/auth/login',owner)).status,200);
  await again.stop();
});
