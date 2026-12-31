// Read-only acquisition of two owner-approved, draft-only exact release assets.
// This script never installs, signs, uploads or publishes anything.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWriteStream,readFileSync} from 'node:fs';
import {mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Transform,Readable} from 'node:stream';
const must=(v,m)=>{if(!v)throw Error(m)};
const SHA=/^[a-f0-9]{40}$/, DIGEST=/^sha256:[a-f0-9]{64}$/;
const ID=x=>Number.isSafeInteger(x)&&x>0;
const max=1024**3;
const hosts=new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com']);
export function validate(spec,platform,sha) {
  must(spec&&['windows','android'].includes(platform)&&SHA.test(sha),'Invalid platform or source');
  must(/^[a-f0-9]{64}$/.test(spec.signer_sha256),'Missing pinned public signer fingerprint');
  if(platform==='android')must(typeof spec.package_id==='string'&&/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(spec.package_id)&&!/(^|\.)(preview|test|debug)($|\.)/i.test(spec.package_id),'Production application ID required');
  for (const [label,x] of Object.entries({candidate:spec.candidate,previous:spec.previous})) {
    must(x&&ID(x.release_id)&&ID(x.asset_id)&&SHA.test(x.source_sha)&&DIGEST.test(x.digest)&&ID(x.size)&&x.size<=max,label+' metadata invalid');
    must(typeof x.name==='string'&&/^[A-Za-z0-9_.-]{1,180}$/.test(x.name)&&x.name.endsWith(platform==='windows'?'.exe':'.apk'),label+' asset name invalid');
  }
  must(spec.candidate.source_sha===sha,'Candidate must target exact dispatched main SHA');
  must(spec.candidate.asset_id!==spec.previous.asset_id&&spec.candidate.digest!==spec.previous.digest,'Distinct earlier candidate required');
}
export function checkMetadata(x,r,a) {
  must(r.id===x.release_id&&r.draft===true&&r.target_commitish===x.source_sha,'Expected exact private draft release');
  must(a.id===x.asset_id&&a.name===x.name&&a.state==='uploaded'&&a.size===x.size&&a.digest===x.digest,'Asset metadata differs from approved bytes');
  must(r.assets.some(b=>b.id===a.id),'Asset not part of approved draft');
}
async function download(repo,x,token,dest,fetcher=fetch) {
  const api='https://api.github.com/repos/'+repo;
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json'};
  const get=async(path)=>{const r=await fetcher(api+path,{headers,redirect:'error',signal:AbortSignal.timeout(30000)});must(r.status===200,'GitHub metadata unavailable');return r.json()};
  const path='/releases/assets/'+x.asset_id;
  const r=await get('/releases/'+x.release_id), a=await get(path);
  checkMetadata(x,r,a);
  let response=await fetcher(api+path,{headers:{...headers,Accept:'application/octet-stream'},redirect:'manual',signal:AbortSignal.timeout(180000)});
  if([301,302,303,307,308].includes(response.status)){
    const target=new URL(response.headers.get('location'));
    must(target.protocol==='https:'&&!target.username&&!target.password&&!target.port&&hosts.has(target.hostname),'Untrusted download redirect');
    await response.body?.cancel();
    response=await fetcher(target,{redirect:'error',signal:AbortSignal.timeout(180000)});
  }
  must(response.status===200&&response.body&&!response.headers.get('content-type')?.includes('json'),'Asset unavailable');
  let size=0;const hash=createHash('sha256');
  try{
    await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,_enc,cb){size+=chunk.length;if(size>x.size)return cb(Error('Oversize asset'));hash.update(chunk);cb(null,chunk)}}),createWriteStream(dest,{flags:'wx',mode:0o600}));
    must(size===x.size&&'sha256:'+hash.digest('hex')===x.digest,'Asset integrity mismatch');
    checkMetadata(x,await get('/releases/'+x.release_id),await get(path));
  }catch(e){await rm(dest,{force:true});throw e}
}
function selfTest(){
  const sha='a'.repeat(40),digest='sha256:'+'b'.repeat(64);
  const spec={signer_sha256:'c'.repeat(64),package_id:'in.arnx.shopx',candidate:{release_id:1,asset_id:2,source_sha:sha,digest,size:10,name:'ShopX.apk'},previous:{release_id:3,asset_id:4,source_sha:'d'.repeat(40),digest:'sha256:'+'e'.repeat(64),size:11,name:'ShopX-old.apk'}};
  validate(spec,'android',sha);
  for(const s of [{...spec,signer_sha256:''},{...spec,package_id:'in.arnx.preview'},{...spec,candidate:{...spec.candidate,source_sha:'f'.repeat(40)}},{...spec,candidate:{...spec.candidate,name:'../bad.apk'}},{...spec,previous:{...spec.previous,digest}},{...spec,candidate:{...spec.candidate,size:max+1}}])assert.throws(()=>validate(s,'android',sha));
  const x=spec.candidate,r={id:1,draft:true,target_commitish:sha,assets:[{id:2}]},a={id:2,name:x.name,state:'uploaded',size:10,digest};
  checkMetadata(x,r,a);
  for(const b of [{...r,draft:false},{...r,target_commitish:'main'},{...r,assets:[]}])assert.throws(()=>checkMetadata(x,b,a));
  for(const b of [{...a,digest:'null'},{...a,size:9},{...a,id:4},{...a,name:'bad.apk'}])assert.throws(()=>checkMetadata(x,r,b));
  console.log('PASS: draft-only exact asset acquisition validation');
}
if(process.argv.includes('--self-test'))selfTest();
else {
  const [platform,dir]=process.argv.slice(2),repo=process.env.GITHUB_REPOSITORY,sha=process.env.GITHUB_SHA;
  must(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch','Trusted main manual dispatch only');
  must(['justarnavscs/ShopX-TRP','justarnavscs/ShopX-TRP-Team'].includes(repo)&&process.env.GH_TOKEN,'Approved repository and read token required');
  const spec=JSON.parse(process.env.SHOPX_NATIVE_INPUT);
  validate(spec,platform,sha);
  await mkdir(dir,{mode:0o700});
  const ext=platform==='windows'?'.exe':'.apk';
  try {
    for (const k of ['candidate','previous'])await download(repo,spec[k],process.env.GH_TOKEN,join(dir,k+ext));
  }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
  console.log('Exact private draft bytes authenticated by SHA-256; signature and runtime checks still required.');
}
