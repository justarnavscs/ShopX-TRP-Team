/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import assert from 'node:assert/strict';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,stat,lstat,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';

const [runtime,version]=process.argv.slice(2);
const exe=join(runtime,'node.exe'), server=join(runtime,'team','server.mjs');
assert.match(version,/^\d+\.\d+\.\d+$/);
assert.equal(process.platform,'win32');
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
assert.equal(process.env.SHOPX_DISPOSABLE_WINDOWS_RUNNER,'1');
assert.equal(execFileSync(exe,['--version'],{encoding:'utf8'}).trim(),'v24.24.0');
assert.equal(JSON.parse(await readFile(join(runtime,'package.json'),'utf8')).version,version);
const {verifiedBackup,unsealBackup}=await import(pathToFileURL(join(runtime,'dist','drive.mjs')));
const {valid}=await import(pathToFileURL(join(runtime,'dist','operations.mjs')));
// Test the actual default data path of a fresh hosted Windows runner. Never
// create or remove a real profile: the guards above and absence below are mandatory.
assert.ok(process.env.LOCALAPPDATA && process.env.RUNNER_TEMP);
assert.equal(resolve(runtime).toLowerCase(),resolve(process.env.LOCALAPPDATA,'Programs','ShopX TRP Team Host').toLowerCase());
const profile=join(process.env.LOCALAPPDATA,'ShopX-TRP-Team');
const profileDb=join(profile,'shopx.sqlite');
await assert.rejects(lstat(profile),{code:'ENOENT'});
const candidate=join(process.env.RUNNER_TEMP,'shopx-windows-candidate','ShopX-TRP-Team-Host-Windows-x64-Candidate.exe');
const digest=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const installerDigest=await digest(candidate);
const manifest=await readFile(join(process.env.RUNNER_TEMP,'shopx-windows-candidate','SHA256SUMS.txt'),'utf8');
assert.equal(manifest.trim(),installerDigest+' *ShopX-TRP-Team-Host-Windows-x64-Candidate.exe');
const scratch=await mkdtemp(join(tmpdir(),'shopx-team-installed-'));
function runInstaller(file,install){
  // Start-Process -Wait also waits for Inno's temporary child uninstaller.
  const flags=install ? "'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER'" :
    "'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'";
  const command="$ErrorActionPreference='Stop'; $p=Start-Process -FilePath $env:SHOPX_QA_INSTALL_EXE -ArgumentList "+flags+" -Wait -PassThru; exit $p.ExitCode";
  const p=spawnSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',command],{
      env:{...process.env,SHOPX_QA_INSTALL_EXE:file},encoding:'utf8',timeout:120000});
  assert.equal(p.error,undefined);assert.equal(p.status,0,p.stderr);
}
const children=new Set();
const pass='synthetic local installed recovery';
const owner={email:'owner@example.test',password:pass};
const key=()=>randomBytes(12).toString('hex');
const env={SystemRoot:process.env.SystemRoot,PATH:join(process.env.SystemRoot,'System32'),USERPROFILE:scratch,LOCALAPPDATA:scratch,TEMP:scratch,TMP:scratch};
async function freePort(){
  const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');const p=server.address().port;
  await new Promise(r=>server.close(r));return p;
}
async function launch(directory){
  const port=await freePort(),origin='http://127.0.0.1:'+port;
  const child=spawn(exe,[server],{cwd:scratch,env:{...env,...(directory?{SHOPX_DATA:directory}:{LOCALAPPDATA:process.env.LOCALAPPDATA}),SHOPX_PORT:String(port)},stdio:'pipe'});
  children.add(child);
  const done=once(child,'close');
  let log='',err='';
  child.stderr.on('data',chunk=>err+=chunk);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Installed host did not start: '+err)),12000);
    child.stdout.on('data',chunk=>{log+=chunk;if(log.includes('press Ctrl+C')){clearTimeout(timer);resolve();}});
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('close',()=>{clearTimeout(timer);reject(Error('Installed host exited: '+err));});
  });
  assert.ok(log.includes(origin+'/'));
  let cookie='';
  async function request(path,data){
    const res=await fetch(origin+path,{headers:{Connection:'close',...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{Origin:origin,'Content-Type':'application/json'}:{})},
      ...(data!==undefined?{method:'POST',body:JSON.stringify(data)}:{})});
    const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
    return {status:res.status,body:res.headers.get('content-type')?.startsWith('application/json')?await res.json():await res.text()};
  }
  return {request,code:log.match(/private\): (\S+)/)?.[1],async stop(){
    child.stdin.end('stop\n');assert.equal((await done)[0],0,err);children.delete(child);
  }};
}
async function checked(host,path,body,status=200){
  const result=await host.request(path,body);assert.equal(result.status,status,JSON.stringify(result.body));return result.body;
}
try{
  const sourcePath=join(scratch,'source'),targetPath=join(scratch,'target');
  const check=spawnSync(exe,[server,'--check'],{cwd:scratch,env:{...env,SHOPX_DATA:sourcePath},encoding:'utf8',timeout:8000});
  assert.equal(check.status,0,check.stderr);
  await assert.rejects(stat(sourcePath),{code:'ENOENT'});
  let source=await launch();
  assert.ok(source.code);
  assert.match(await checked(source,'/'),/content="team"/);
  await checked(source,'/api/workspace',undefined,401);
  await checked(source,'/api/auth/setup',{...owner,company:'Installed Team synthetic',code:source.code});
  const created=await checked(source,'/api/commands',{type:'product',payload:{sku:'TEA',name:'Tea',price:'25',tax:'0',reorder:'1',stock:'3',cost:'10'},rev:0,key:key()});
  const sale={type:'sale',payload:{cart:[{id:created.result,quantity:1}],method:'Cash',customer:'Synthetic'},rev:1,key:key()};
  const receipt=await checked(source,'/api/commands',sale);
  assert.equal((await checked(source,'/api/commands',sale)).result,receipt.result);
  const original=(await checked(source,'/api/team/backup')).workspace;
  assert.equal(original.products[0].stock,2);assert.equal(original.invoices[0].total,2500);
  const sealed=await verifiedBackup(original,pass,valid);
  const path=join(scratch,'encrypted.json');
  await writeFile(path,sealed,{flag:'wx',mode:0o600});
  assert.ok(!sealed.includes('Installed Team synthetic'));
  await source.stop();
  source=await launch();
  assert.equal(source.code,undefined);
  await checked(source,'/api/auth/login',owner);
  assert.deepEqual((await checked(source,'/api/team/backup')).workspace,original);
  await source.stop();
  assert.ok((await stat(profileDb)).size>0);
  // Reinstall the exact same version while the existing installation is present.
  // This tests maintenance/reinstallation, NOT a cross-version upgrade.
  assert.equal(await digest(candidate),installerDigest);
  const provenance=await readFile(join(runtime,'build-info.txt'),'utf8');
  let beforeInstaller=await digest(profileDb);
  runInstaller(candidate,true);
  assert.equal(await digest(profileDb),beforeInstaller,'In-place reinstall modified the company database');
  assert.equal(await readFile(join(runtime,'build-info.txt'),'utf8'),provenance);
  source=await launch();
  assert.equal(source.code,undefined);
  await checked(source,'/api/auth/login',owner);
  assert.deepEqual((await checked(source,'/api/team/backup')).workspace,original);
  assert.equal((await checked(source,'/api/commands',sale)).result,receipt.result);
  assert.deepEqual((await checked(source,'/api/team/backup')).workspace,original);
  await source.stop();

  // Uninstall the actual installed files, prove the default profile database
  // survives byte-for-byte, then relaunch a fresh installation against it.
  beforeInstaller=await digest(profileDb);
  runInstaller(join(runtime,'unins000.exe'),false);
  await assert.rejects(stat(exe),{code:'ENOENT'});
  assert.equal(await digest(profileDb),beforeInstaller,'Uninstall erased or changed the company database');
  assert.equal(await digest(candidate),installerDigest);
  runInstaller(candidate,true);
  assert.equal(await digest(profileDb),beforeInstaller,'Reinstall erased or changed the company database');
  assert.equal(await readFile(join(runtime,'build-info.txt'),'utf8'),provenance);
  source=await launch();
  assert.equal(source.code,undefined);
  await checked(source,'/api/auth/login',owner);
  assert.deepEqual((await checked(source,'/api/team/backup')).workspace,original);
  assert.equal((await checked(source,'/api/commands',sale)).result,receipt.result);
  assert.deepEqual((await checked(source,'/api/team/backup')).workspace,original);
  await source.stop();
  console.log('PASS actual same-version in-place reinstall and uninstall/reinstall: exact default profile persisted, owner login, accounting and stock unchanged, receipt retry idempotent.');

  let target=await launch(targetPath);
  assert.ok(target.code);
  await checked(target,'/api/auth/setup',{...owner,company:'Clean installed destination',code:target.code});
  const before=(await checked(target,'/api/team/backup')).workspace;
  const raw=await readFile(path,'utf8');
  await assert.rejects(unsealBackup(raw,'incorrect synthetic key'),/incorrect/);
  assert.deepEqual((await checked(target,'/api/team/backup')).workspace,before);
  const workspace=await unsealBackup(raw,pass);
  const corrupted=structuredClone(workspace);corrupted.products[0].stock++;
  await checked(target,'/api/team/import',{workspace:corrupted},422);
  assert.deepEqual((await checked(target,'/api/team/backup')).workspace,before);
  await checked(target,'/api/team/import',{workspace});
  const expected={...original,rev:1};
  assert.deepEqual((await checked(target,'/api/team/backup')).workspace,expected);
  await target.stop();
  target=await launch(targetPath);
  await checked(target,'/api/auth/login',owner);
  await checked(target,'/api/team/import',{workspace},409);
  assert.deepEqual((await checked(target,'/api/team/backup')).workspace,expected);
  await target.stop();
  console.log('Installed Team host: bundled Node, isolated synthetic setup, idempotent ₹25 checkout, exact durable recovery, invalid/overwrite refusal PASS.');
}finally{
  for(const child of children){
    if(child.exitCode===null&&child.signalCode===null){const closed=once(child,'close');child.kill('SIGKILL');await closed;}
  }
  // The profile was proven absent before the test; remove only this synthetic profile.
  const profileInfo=await lstat(profile).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(profileInfo){assert.ok(profileInfo.isDirectory()&&!profileInfo.isSymbolicLink());await rm(profile,{force:true,recursive:true});}
  await rm(scratch,{force:true,recursive:true});
}
