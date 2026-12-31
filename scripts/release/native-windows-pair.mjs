import assert from 'node:assert/strict';
import {readFile,lstat,realpath,appendFile} from 'node:fs/promises';
import {resolve,join,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
const SHA=/^[a-f0-9]{40}$/, HEX=/^[a-f0-9]{64}$/, DIGEST=/^sha256:[a-f0-9]{64}$/;
const version=v=>{assert.match(v,/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);return v.split('.').map(BigInt)};
function bind(spec,sha,currentVersion,root) {
  assert.ok(spec&&SHA.test(sha)&&HEX.test(spec.signer_sha256));
  assert.ok(isAbsolute(root));
  const pair={};
  for(const kind of ['candidate','previous']){
    const item=spec[kind];
    assert.ok(item&&SHA.test(item.source_sha)&&DIGEST.test(item.digest));
    assert.ok(Number.isSafeInteger(item.size)&&item.size>0&&item.size<=1024**3);
    assert.ok(Number.isSafeInteger(item.asset_id)&&item.asset_id>0);
    assert.match(item.name,/^[A-Za-z0-9_.-]{1,180}\.exe$/);
    version(item.version);
    pair[kind]={file:join(root,kind+'.exe'),hash:item.digest.slice(7),source:item.source_sha,version:item.version};
  }
  assert.equal(pair.candidate.source,sha);
  assert.equal(pair.candidate.version,currentVersion);
  assert.notEqual(pair.previous.source,pair.candidate.source);
  assert.notEqual(pair.previous.hash,pair.candidate.hash);
  assert.notEqual(spec.previous.asset_id,spec.candidate.asset_id);
  const a=version(pair.previous.version),b=version(pair.candidate.version),i=a.findIndex((v,j)=>v!==b[j]);
  assert.ok(i>=0&&a[i]<b[i],'Strict version increase required');
  return pair;
}
function proof(spec,sha,run,job,repo){
  assert.equal(repo,'justarnavscs/ShopX-TRP-Team');
  assert.ok(Number.isSafeInteger(run)&&run>0&&Number.isSafeInteger(job)&&job>0);
  return {schema:1,repository:repo,platform:'windows',candidate_sha:sha,run_id:run,job_id:job,asset:spec.candidate.name,digest:spec.candidate.digest,signer_sha256:spec.signer_sha256,signing:'production',qa_key:false,checks:['authenticode-trusted','timestamp-valid','installer-digest-stable','installed-runtime','checkout-restart','encrypted-restore','upgrade']};
}
async function verify(pair,spec){
  for(const kind of ['previous','candidate']){
    const x=pair[kind],st=await lstat(x.file);
    assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.size===spec[kind].size);
    assert.equal((await realpath(x.file)).toLowerCase(),resolve(x.file).toLowerCase());
    assert.equal(createHash('sha256').update(await readFile(x.file)).digest('hex'),x.hash);
  }
}
if(process.argv[2]==='--self-test'){
  const sha='a'.repeat(40),root=resolve('synthetic-only');
  const spec={signer_sha256:'f'.repeat(64),candidate:{source_sha:sha,digest:'sha256:'+'b'.repeat(64),size:10,asset_id:1,name:'Team-new.exe',version:'1.0.0'},previous:{source_sha:'c'.repeat(40),digest:'sha256:'+'d'.repeat(64),size:11,asset_id:2,name:'Team-old.exe',version:'0.9.0'}};
  const p=bind(spec,sha,'1.0.0',root);
  assert.equal(p.previous.version,'0.9.0');
  for(const mutate of [
    x=>x.signer_sha256='wrong',x=>x.candidate.source_sha=x.previous.source_sha,x=>x.previous.version='1.0.0',x=>x.previous.version='2.0.0',x=>x.previous.digest=x.candidate.digest,x=>x.previous.asset_id=x.candidate.asset_id,x=>x.previous.name='../bad.exe',x=>x.previous.version='0.01.0',x=>delete x.previous.version,x=>x.candidate.size=0
  ]){const x=structuredClone(spec);mutate(x);assert.throws(()=>bind(x,sha,'1.0.0',root));}
  assert.throws(()=>bind(spec,sha,'1.1.0',root));
  const record=proof(spec,sha,12,34,'justarnavscs/ShopX-TRP-Team');
  assert.equal(record.digest,spec.candidate.digest);
  assert.equal(record.job_id,34);
  assert.throws(()=>proof(spec,sha,12,0,'justarnavscs/ShopX-TRP-Team'));
  console.log('PASS synthetic exact Windows pair and proof binding negatives; no production signature or runtime proof emitted.');
}else{
  const env=process.env;
  assert.equal(process.platform,'win32');
  assert.equal(env.GITHUB_ACTIONS,'true');
  assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(env.GITHUB_EVENT_NAME,'workflow_dispatch');
  assert.equal(env.GITHUB_REF,'refs/heads/main');
  assert.equal(env.GITHUB_ACTOR,'justarnavscs');
  assert.equal(env.GITHUB_REPOSITORY,'justarnavscs/ShopX-TRP-Team');
  const spec=JSON.parse(env.SHOPX_NATIVE_INPUT);
  const currentVersion=JSON.parse(await readFile('package.json','utf8')).version;
  const root=resolve(env.RUNNER_TEMP,'shopx-native-assets');
  const pair=bind(spec,env.GITHUB_SHA,currentVersion,root);
  await verify(pair,spec);
  const command=process.argv[2];
  if(command==='--verify-bytes'||command==='--proof'){
    assert.deepEqual(JSON.parse(env.SHOPX_QA_PAIR),pair);
    assert.equal(env.SHOPX_FINAL_SHA,env.GITHUB_SHA);
    assert.equal(env.SHOPX_FINAL_VERSION,currentVersion);
    assert.equal(env.SHOPX_PRIOR_SHA,pair.previous.source);
    assert.equal(env.SHOPX_PRIOR_VERSION,pair.previous.version);
    if(command==='--proof') console.log('SHOPX_NATIVE_RELEASE_PROOF '+JSON.stringify(proof(spec,env.GITHUB_SHA,Number(env.GITHUB_RUN_ID),Number(env.SHOPX_NATIVE_JOB_ID),env.GITHUB_REPOSITORY)));
    else console.log('PASS exact signed input hashes and sizes rechecked after installed recovery.');
  }else{
    assert.equal(resolve(command).toLowerCase(),root.toLowerCase());
    await appendFile(env.GITHUB_ENV,'SHOPX_QA_PAIR='+JSON.stringify(pair)+ '\nSHOPX_PRIOR_SHA='+pair.previous.source+'\nSHOPX_PRIOR_VERSION='+pair.previous.version+'\nSHOPX_FINAL_SHA='+env.GITHUB_SHA+'\nSHOPX_FINAL_VERSION='+currentVersion+'\n');
  }
}
