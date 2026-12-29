// Read-only release clearance check. This file cannot publish a release.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const TAG = /^v\d+\.\d+\.\d+$/;
const categories = ['accounting-integrity','security-and-isolation','backup-and-clean-restoration','offline-and-failure-recovery','migration','desktop-ux-accessibility-print','windows-install-and-signing','macos-install-and-signing','linux-install','android-install-and-signing','update-and-rollback','release-notes-and-recovery-guide'];
const MAX_ASSET_BYTES=1024**3, MAX_TOTAL_BYTES=2*1024**3, MAX_MANIFEST_BYTES=64*1024;
const suffixes = ['.exe','.dmg','.deb','.AppImage','.apk'];
const must = (x,m) => { if (!x) throw new Error(m); };
const id = x => Number.isSafeInteger(x) && x > 0;
const hash = x => createHash('sha256').update(x).digest('hex');
function showReceiptHash(raw, emit=console.log) {
  const digest=hash(raw);
  emit('Receipt SHA-256: '+digest);
  return digest;
}
const gateIssue = repo => repo.endsWith('-Team') ? 4 : 8;
const expectedJobs = repo => repo.endsWith('-Team') ? ['team-host (windows-latest)','team-host (macos-latest)','team-host (ubuntu-latest)','verify'] : ['verify','browser (chromium)','browser (webkit)','browser (firefox)'];


const nativeKinds = {
  windows: {suffix:'.exe',job:'production-windows-x64',checks:['authenticode-trusted','timestamp-valid','installer-digest-stable','installed-runtime','checkout-restart','encrypted-restore','upgrade']},
  android: {suffix:'.apk',job:'production-android',checks:['apksigner-verified','production-package','production-key-pinned','installer-digest-stable','installed-runtime','checkout-restart','encrypted-restore','upgrade']}
};
const nativePath='.github/workflows/qualify-native-release.yml';
const nativeStep='Emit signed native qualification proof';
const fp=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
export function validateNativeReceipt(r) {
  must(Array.isArray(r.native_qualification) && r.native_qualification.length===2,'Missing native production qualification');
  for(const [platform,kind] of Object.entries(nativeKinds)) {
    const matches=r.native_qualification.filter(n=>n.platform===platform);
    const assets=r.assets.filter(a=>a.name.endsWith(kind.suffix));
    must(matches.length===1 && assets.length===1,'Exactly one qualified '+platform+' installer required');
    const n=matches[0],a=assets[0];
    must(id(n.run_id) && id(n.job_id) && n.asset===a.name && n.digest===a.digest && fp(n.signer_sha256),'Invalid '+platform+' native receipt binding');
  }
}
export function validateNativeRemote(r, repo, n, run, jobs, log) {
  const kind=nativeKinds[n.platform];
  must(kind && run.id===n.run_id && run.head_sha===r.candidate_sha && run.head_branch==='main' && run.event==='workflow_dispatch' && run.status==='completed' && run.conclusion==='success' && run.path===nativePath && run.repository?.full_name===repo,'Wrong native production workflow');
  must(jobs.total_count===jobs.jobs?.length && jobs.jobs.every(j=>j.status==='completed'&&j.conclusion==='success'),'Incomplete or failing native workflow jobs');
  const matching=jobs.jobs.filter(j=>j.name===kind.job && j.id===n.job_id && j.head_sha===r.candidate_sha && j.run_id===n.run_id);
  must(matching.length===1 && matching[0].steps?.filter(s=>s.name===nativeStep && s.status==='completed' && s.conclusion==='success').length===1,'Missing successful native production proof step');
  // Only a bare, timestamped output line counts, not echoed shell commands.
  const lines=String(log).split(/\r?\n/).filter(l=>/^\S+Z SHOPX_NATIVE_RELEASE_PROOF /.test(l));
  must(lines.length===1,'Missing or duplicate native production proof');
  const proof=JSON.parse(lines[0].replace(/^\S+Z SHOPX_NATIVE_RELEASE_PROOF /,''));
  must(proof.schema===1 && proof.repository===repo && proof.platform===n.platform && proof.candidate_sha===r.candidate_sha && proof.run_id===n.run_id && proof.job_id===n.job_id && proof.asset===n.asset && proof.digest===n.digest && proof.signer_sha256===n.signer_sha256 && proof.signing==='production' && proof.qa_key===false,'Native proof does not bind signed release bytes');
  must(Array.isArray(proof.checks) && proof.checks.length===kind.checks.length && kind.checks.every(c=>proof.checks.filter(s=>s===c).length===1),'Incomplete native production checks');
}
function nativeRemote(r,repo) {
  for(const n of r.native_qualification) {
    const run=api(repo,'actions/runs/'+n.run_id);
    const jobs=api(repo,'actions/runs/'+n.run_id+'/jobs?per_page=100&filter=latest');
    const log=execFileSync('gh',['api','--method','GET','repos/'+repo+'/actions/jobs/'+n.job_id+'/logs'],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:60000});
    validateNativeRemote(r,repo,n,run,jobs,log);
  }
}

export function validateReceipt(r, repo) {
  must(['justarnavscs/ShopX-TRP','justarnavscs/ShopX-TRP-Team'].includes(repo),'Unexpected repository');
  must(r?.schema === 1 && r.repository === repo && r.release_date === '2027-01-19' && r.status === 'approved','Receipt not approved for target');
  must(SHA.test(r.candidate_sha) && SHA.test(r.other_edition_sha) && TAG.test(r.tag),'Invalid exact candidates or stable tag');
  must(id(r.release_id) && id(r.verify_run_id) && id(r.approval_comment_id),'Missing verified IDs');
  must(Array.isArray(r.evidence) && r.evidence.length === categories.length,'Incomplete independent gate evidence');
  for (const category of categories) {
    const matches = r.evidence.filter(e=>e.category===category);
    must(matches.length===1 && matches[0].status==='pass' && typeof matches[0].reference==='string' && /^https:\/\/github\.com\/justarnavscs\/ShopX-TRP(?:-Team)?\/(?:actions\/runs\/\d+|issues\/\d+#issuecomment-\d+|pull\/\d+#(?:issuecomment-|pullrequestreview-)\d+)$/.test(matches[0].reference),'Missing evidence: '+category);
  }
  must(Array.isArray(r.assets) && r.assets.length>=suffixes.length+1 && r.assets.length<=100,'Incomplete assets');
  must(r.assets.every(a=>Number.isSafeInteger(a.size) && a.size<=MAX_ASSET_BYTES) && r.assets.reduce((n,a)=>n+a.size,0)<=MAX_TOTAL_BYTES,'Asset download size limit exceeded');
  must(r.assets.find(a=>a.name==='SHA256SUMS.txt')?.size<=MAX_MANIFEST_BYTES,'Manifest size limit exceeded');
  const edition = repo.endsWith('-Team') ? 'Team' : 'Solo';
  const names = new Set();
  for (const asset of r.assets) {
    must(typeof asset.name==='string' && /^[A-Za-z0-9_.-]{1,180}$/.test(asset.name) && !names.has(asset.name) && id(asset.size) && DIGEST.test(asset.digest),'Malformed or duplicate asset');
    must(asset.name==='SHA256SUMS.txt' || (asset.name.includes(edition) && asset.name.includes(r.tag)),'Wrong edition or version asset');
    names.add(asset.name);
  }
  for (const s of suffixes) must(r.assets.some(a=>a.name.endsWith(s)),'Missing required installer '+s);
  must(names.has('SHA256SUMS.txt'),'Missing checksum file');
  validateNativeReceipt(r);
}

export function validateRemote(r, repo, receiptHash, release, assets, tag, ancestry, run, jobs, comment) {
  must(release.id===r.release_id && release.tag_name===r.tag && release.draft===true && release.prerelease===false && release.target_commitish===r.candidate_sha,'Not the exact stable draft');
  must(tag.sha===r.candidate_sha && ancestry.merge_base_commit?.sha===r.candidate_sha && ['ahead','identical'].includes(ancestry.status),'Candidate tag moved or not on main');
  must(Array.isArray(assets) && assets.length===r.assets.length,'Draft asset set changed');
  for (const a of r.assets) {
    const matches=assets.filter(x=>x.name===a.name);
    must(matches.length===1 && matches[0].state==='uploaded' && matches[0].digest===a.digest && matches[0].size===a.size,'Asset digest or size mismatch: '+a.name);
  }
  must(run.id===r.verify_run_id && run.head_sha===r.candidate_sha && run.head_branch==='main' && run.event==='push' && run.status==='completed' && run.conclusion==='success' && run.path==='.github/workflows/verify.yml','Wrong or nonpassing CI run');
  must(jobs.total_count===jobs.jobs?.length && jobs.jobs.length>0 && jobs.jobs.every(j=>j.status==='completed'&&j.conclusion==='success'),'Incomplete or nonpassing CI jobs');
  for (const name of expectedJobs(repo)) must(jobs.jobs.some(j=>j.name===name),'Missing CI job '+name);
  must(comment.id===r.approval_comment_id && comment.user?.login==='justarnavscs' && comment.author_association==='OWNER' && comment.issue_url==='https://api.github.com/repos/'+repo+'/issues/'+gateIssue(repo),'Owner approval missing from acceptance ledger');
  // Bind the approval to the SHA-256 of the complete receipt (including assets and evidence).
  must(comment.body?.trim()=== 'APPROVE SHOPX RELEASE '+repo+' '+receiptHash,'Owner approval does not match this exact receipt');
}

export async function verifyBytes(body, asset, collect=false) {
  must(body && asset.size<=MAX_ASSET_BYTES && (!collect || asset.size<=MAX_MANIFEST_BYTES),'Missing stream or excessive size');
  const h=createHash('sha256'), chunks=[]; let size=0;
  for await(const chunk of body) {
    size+=chunk.byteLength; must(size<=asset.size,'Downloaded asset larger than approved size');
    h.update(chunk); if(collect) chunks.push(Buffer.from(chunk));
  }
  must(size===asset.size && 'sha256:'+h.digest('hex')===asset.digest,'Downloaded asset checksum or size mismatch: '+asset.name);
  return collect ? Buffer.concat(chunks).toString('utf8') : undefined;
}
export function verifyManifest(raw, assets) {
  const expected=new Map(assets.filter(a=>a.name!=='SHA256SUMS.txt').map(a=>[a.name,a.digest]));
  const seen=new Set();
  for(const line of raw.split(/\r?\n/)) {
    if(!line) continue;
    const m=/^([a-f0-9]{64}) [ *]([A-Za-z0-9_.-]{1,180})$/.exec(line);
    must(m && expected.has(m[2]) && !seen.has(m[2]) && expected.get(m[2])==='sha256:'+m[1],'Malformed, duplicate, unknown or mismatching manifest entry');
    seen.add(m[2]);
  }
  must(seen.size===expected.size,'Incomplete SHA256SUMS.txt');
}
async function downloadAsset(repo, remote, approved, fetcher=fetch) {
  must(id(remote.id) && process.env.GH_TOKEN,'Missing asset ID or read token');
  const signal=AbortSignal.timeout(90000);
  let res=await fetcher('https://api.github.com/repos/'+repo+'/releases/assets/'+remote.id,{headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/octet-stream'},redirect:'manual',signal});
  if([301,302,303,307,308].includes(res.status)) {
    const target=new URL(res.headers.get('location'));
    must(target.protocol==='https:' && !target.username && !target.password && !target.port && ['release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(target.hostname),'Untrusted asset redirect');
    await res.body?.cancel();
    res=await fetcher(target,{redirect:'error',signal}); // never forward GitHub token
  }
  must(res.status===200 && !res.headers.get('content-type')?.includes('json'),'Asset binary download unavailable');
  return verifyBytes(res.body,approved,approved.name==='SHA256SUMS.txt');
}
function api(repo,path) {
  return JSON.parse(execFileSync('gh',['api','--method','GET','repos/'+repo+'/'+path],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:60000}));
}
async function selfTest() {
  const repo='justarnavscs/ShopX-TRP', candidate='a'.repeat(40), digest='sha256:'+'b'.repeat(64);
  const r={schema:1,repository:repo,release_date:'2027-01-19',status:'approved',candidate_sha:candidate,other_edition_sha:'c'.repeat(40),tag:'v1.0.0',release_id:12,verify_run_id:34,approval_comment_id:56,evidence:categories.map(category=>({category,status:'pass',reference:'https://github.com/justarnavscs/ShopX-TRP/actions/runs/1'})),assets:[...suffixes.map(s=>({name:'ShopX-Solo-v1.0.0'+s,size:10,digest})),{name:'SHA256SUMS.txt',size:10,digest}]};
  r.native_qualification=Object.entries(nativeKinds).map(([platform,kind],i)=>({platform,run_id:100+i,job_id:200+i,asset:r.assets.find(a=>a.name.endsWith(kind.suffix)).name,digest,signer_sha256:'d'.repeat(64)}));
  for(const n of r.native_qualification) {
    const run={id:n.run_id,head_sha:candidate,head_branch:'main',event:'workflow_dispatch',status:'completed',conclusion:'success',path:nativePath,repository:{full_name:repo}};
    const jobs={total_count:1,jobs:[{id:n.job_id,name:nativeKinds[n.platform].job,head_sha:candidate,run_id:n.run_id,status:'completed',conclusion:'success',steps:[{name:nativeStep,status:'completed',conclusion:'success'}]}]};
    const proof={schema:1,repository:repo,platform:n.platform,candidate_sha:candidate,run_id:n.run_id,job_id:n.job_id,asset:n.asset,digest:n.digest,signer_sha256:n.signer_sha256,signing:'production',qa_key:false,checks:nativeKinds[n.platform].checks};
    const log=p=>'2027-01-04T01:00:00.000Z SHOPX_NATIVE_RELEASE_PROOF '+JSON.stringify(p);
    validateNativeRemote(r,repo,n,run,jobs,log(proof));
    for(const bad of [{...run,head_sha:'e'.repeat(40)},{...run,path:'.github/workflows/verify-android-candidate.yml'},{...run,event:'pull_request'},{...run,conclusion:'failure'}]) assert.throws(()=>validateNativeRemote(r,repo,n,bad,jobs,log(proof)));
    for(const bad of [{...proof,qa_key:true},{...proof,signing:'qa'},{...proof,digest:'sha256:'+'e'.repeat(64)},{...proof,signer_sha256:'e'.repeat(64)},{...proof,checks:[]}]) assert.throws(()=>validateNativeRemote(r,repo,n,run,jobs,log(bad)));
    assert.throws(()=>validateNativeRemote(r,repo,n,run,jobs,''));
    assert.throws(()=>validateNativeRemote(r,repo,n,run,jobs,log(proof)+'\n'+log(proof)));
    assert.throws(()=>validateNativeRemote(r,repo,n,run,{...jobs,jobs:[{...jobs.jobs[0],steps:[]}]},log(proof)));
  }
  assert.throws(()=>validateReceipt({...r,native_qualification:[]},repo));
  assert.throws(()=>validateReceipt({...r,native_qualification:r.native_qualification.map(n=>({...n,digest:'sha256:'+'e'.repeat(64)}))},repo));
  const release={id:12,tag_name:r.tag,draft:true,prerelease:false,target_commitish:candidate};
  const assets=r.assets.map(a=>({...a,state:'uploaded'}));
  const tag={sha:candidate}, ancestry={status:'ahead',merge_base_commit:{sha:candidate}};
  const run={id:34,head_sha:candidate,head_branch:'main',event:'push',status:'completed',conclusion:'success',path:'.github/workflows/verify.yml'};
  const jobs={total_count:4,jobs:expectedJobs(repo).map(name=>({name,status:'completed',conclusion:'success'}))};
  const h=hash(JSON.stringify(r)), comment={id:56,user:{login:'justarnavscs'},author_association:'OWNER',issue_url:'https://api.github.com/repos/'+repo+'/issues/8',body:'APPROVE SHOPX RELEASE '+repo+' '+h};
  const messages=[];
  assert.equal(showReceiptHash(Buffer.from('abc'),x=>messages.push(x)),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.deepEqual(messages,['Receipt SHA-256: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad']);
  assert.notEqual(showReceiptHash(Buffer.from('abc\n'),()=>{}),messages[0].slice(17));
  validateReceipt(r,repo);validateRemote(r,repo,h,release,assets,tag,ancestry,run,jobs,comment);
  assert.throws(()=>validateRemote(r,repo,h,release,assets,tag,ancestry,run,jobs,{...comment,body:''}),/Owner approval does not match/);
  for (const bad of [{...r,status:'pending'},{...r,tag:'v1.0.0-preview.1'},{...r,assets:r.assets.slice(1)},{...r,evidence:r.evidence.slice(1)},{...r,other_edition_sha:''}]) assert.throws(()=>validateReceipt(bad,repo));
  const remote=[release,assets,tag,ancestry,run,jobs,comment];
  const negatives=[[0,{...release,draft:false}],[1,assets.slice(1)],[1,[{...assets[0],digest:'sha256:'+'d'.repeat(64)},...assets.slice(1)]],[2,{sha:'d'.repeat(40)}],[3,{status:'diverged'}],[4,{...run,head_sha:'d'.repeat(40)}],[5,{...jobs,jobs:jobs.jobs.map((j,i)=>i?j:{...j,conclusion:'skipped'})}],[6,{...comment,body:'wrong'}]];
  for(const [i,value] of negatives){const x=remote.slice();x[i]=value;assert.throws(()=>validateRemote(r,repo,h,...x));}
  const data=Buffer.from('synthetic binary'), a={name:'ShopX-Solo-v1.0.0.exe',size:data.length,digest:'sha256:'+hash(data)};
  const manifest=a.digest.slice(7)+'  '+a.name+'\n';
  const bytes=(...chunks)=> (async function*(){for(const c of chunks)yield Buffer.from(c);})();
  await verifyBytes(bytes(data.subarray(0,5),data.subarray(5)),a);
  await assert.rejects(verifyBytes(bytes(Buffer.alloc(data.length)),a));
  await assert.rejects(verifyBytes(bytes(data.subarray(1)),a));
  await assert.rejects(verifyBytes(bytes(data,Buffer.from('x')),a));
  verifyManifest(manifest,[a]);
  for(const bad of [manifest+manifest,manifest.replace(a.name,'../'+a.name),manifest.replace(a.name,'unknown.exe'),manifest.replace(a.digest.slice(7),'0'.repeat(64)),'']) assert.throws(()=>verifyManifest(bad,[a]));
  const prior=process.env.GH_TOKEN; process.env.GH_TOKEN='synthetic-test-token';
  try {
    let attempts=0;
    await downloadAsset(repo,{id:123},a,async (url,opts)=>{
      if(++attempts===1) {
        assert.equal(opts.headers.Authorization,'Bearer synthetic-test-token');
        return new Response(null,{status:302,headers:{location:'https://release-assets.githubusercontent.com/synthetic'}});
      }
      assert.equal(opts.headers,undefined);
      assert.equal(opts.redirect,'error');
      return new Response(data);
    });
    assert.equal(attempts,2);
    await assert.rejects(downloadAsset(repo,{id:123},a,async()=>new Response(null,{status:302,headers:{location:'https://example.invalid/synthetic'}})));
    await assert.rejects(downloadAsset(repo,{id:123},a,async()=>new Response('{}',{headers:{'content-type':'application/json'}})));
  } finally { if(prior===undefined)delete process.env.GH_TOKEN;else process.env.GH_TOKEN=prior; }
  console.log('PASS: receipt/remote, streamed hash, manifest and authenticated redirect self-tests');
}
if(process.argv.includes('--self-test')) await selfTest();
else {
  try {
    const repo=process.env.GITHUB_REPOSITORY;
    must(process.env.GITHUB_REF==='refs/heads/main','Clearance must run on trusted main');
    const now = new Date(); const india = new Date(now.getTime()+330*60000).toISOString().slice(0,10);
    if(process.env.GITHUB_EVENT_NAME==='schedule') must(india==='2027-01-19','Scheduled clearance is valid on release date only');
    const raw=readFileSync('docs/release-gate-receipt.json');
    const r=JSON.parse(raw.toString('utf8'));validateReceipt(r,repo);
    // Print only the digest for phone users, even if the required approval is missing.
    // The actual gate still checks the owner comment and fails closed.
    const receiptHash=showReceiptHash(raw);
    const remote=()=>[
      api(repo,'releases/'+r.release_id),
      api(repo,'releases/'+r.release_id+'/assets?per_page=100'),
      api(repo,'commits/'+encodeURIComponent(r.tag)),
      api(repo,'compare/'+r.candidate_sha+'...main'),
      api(repo,'actions/runs/'+r.verify_run_id),
      api(repo,'actions/runs/'+r.verify_run_id+'/jobs?per_page=100'),
      api(repo,'issues/comments/'+r.approval_comment_id)
    ];
    const initial=remote();
    validateRemote(r,repo,receiptHash,...initial);
    nativeRemote(r,repo);
    const assets=initial[1];
    let manifest;
    for(const a of r.assets) {
      const value=await downloadAsset(repo,assets.find(x=>x.name===a.name),a);
      if(a.name==='SHA256SUMS.txt')manifest=value;
    }
    verifyManifest(manifest,r.assets);
    nativeRemote(r,repo);
    const final=remote();
    validateRemote(r,repo,receiptHash,...final);
    for(const a of assets) must(final[1].some(x=>x.id===a.id && x.name===a.name),'Asset identity changed during verification');
    console.log('Verified draft clearance for '+ repo+' '+r.candidate_sha+' '+r.tag+'. No release published. Recheck both editions before manual promotion.');
  } catch(e) { console.error('BLOCKED: release clearance failed. '+e.message);process.exitCode=1; }
}
