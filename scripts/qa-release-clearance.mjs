// Read-only release clearance check. This file cannot publish a release.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const TAG = /^v\d+\.\d+\.\d+$/;
const categories = ['accounting-integrity','security-and-isolation','backup-and-clean-restoration','offline-and-failure-recovery','migration','desktop-ux-accessibility-print','windows-install-and-signing','macos-install-and-signing','linux-install','android-install-and-signing','update-and-rollback','release-notes-and-recovery-guide'];
const suffixes = ['.exe','.dmg','.deb','.AppImage','.apk'];
const must = (x,m) => { if (!x) throw new Error(m); };
const id = x => Number.isSafeInteger(x) && x > 0;
const hash = x => createHash('sha256').update(x).digest('hex');
const gateIssue = repo => repo.endsWith('-Team') ? 4 : 8;
const expectedJobs = repo => repo.endsWith('-Team') ? ['team-host (windows-latest)','team-host (macos-latest)','team-host (ubuntu-latest)','verify'] : ['verify','browser (chromium)','browser (webkit)','browser (firefox)'];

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
  const edition = repo.endsWith('-Team') ? 'Team' : 'Solo';
  const names = new Set();
  for (const asset of r.assets) {
    must(typeof asset.name==='string' && /^[A-Za-z0-9_.-]{1,180}$/.test(asset.name) && !names.has(asset.name) && id(asset.size) && DIGEST.test(asset.digest),'Malformed or duplicate asset');
    must(asset.name==='SHA256SUMS.txt' || (asset.name.includes(edition) && asset.name.includes(r.tag)),'Wrong edition or version asset');
    names.add(asset.name);
  }
  for (const s of suffixes) must(r.assets.some(a=>a.name.endsWith(s)),'Missing required installer '+s);
  must(names.has('SHA256SUMS.txt'),'Missing checksum file');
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

function api(repo,path) {
  return JSON.parse(execFileSync('gh',['api','--method','GET','repos/'+repo+'/'+path],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:60000}));
}
function selfTest() {
  const repo='justarnavscs/ShopX-TRP', candidate='a'.repeat(40), digest='sha256:'+'b'.repeat(64);
  const r={schema:1,repository:repo,release_date:'2027-01-19',status:'approved',candidate_sha:candidate,other_edition_sha:'c'.repeat(40),tag:'v1.0.0',release_id:12,verify_run_id:34,approval_comment_id:56,evidence:categories.map(category=>({category,status:'pass',reference:'https://github.com/justarnavscs/ShopX-TRP/actions/runs/1'})),assets:[...suffixes.map(s=>({name:'ShopX-Solo-v1.0.0'+s,size:10,digest})),{name:'SHA256SUMS.txt',size:10,digest}]};
  const release={id:12,tag_name:r.tag,draft:true,prerelease:false,target_commitish:candidate};
  const assets=r.assets.map(a=>({...a,state:'uploaded'}));
  const tag={sha:candidate}, ancestry={status:'ahead',merge_base_commit:{sha:candidate}};
  const run={id:34,head_sha:candidate,head_branch:'main',event:'push',status:'completed',conclusion:'success',path:'.github/workflows/verify.yml'};
  const jobs={total_count:4,jobs:expectedJobs(repo).map(name=>({name,status:'completed',conclusion:'success'}))};
  const h=hash(JSON.stringify(r)), comment={id:56,user:{login:'justarnavscs'},author_association:'OWNER',issue_url:'https://api.github.com/repos/'+repo+'/issues/8',body:'APPROVE SHOPX RELEASE '+repo+' '+h};
  validateReceipt(r,repo);validateRemote(r,repo,h,release,assets,tag,ancestry,run,jobs,comment);
  for (const bad of [{...r,status:'pending'},{...r,tag:'v1.0.0-preview.1'},{...r,assets:r.assets.slice(1)},{...r,evidence:r.evidence.slice(1)},{...r,other_edition_sha:''}]) assert.throws(()=>validateReceipt(bad,repo));
  const remote=[release,assets,tag,ancestry,run,jobs,comment];
  const negatives=[[0,{...release,draft:false}],[1,assets.slice(1)],[1,[{...assets[0],digest:'sha256:'+'d'.repeat(64)},...assets.slice(1)]],[2,{sha:'d'.repeat(40)}],[3,{status:'diverged'}],[4,{...run,head_sha:'d'.repeat(40)}],[5,{...jobs,jobs:jobs.jobs.map((j,i)=>i?j:{...j,conclusion:'skipped'})}],[6,{...comment,body:'wrong'}]];
  for(const [i,value] of negatives){const x=remote.slice();x[i]=value;assert.throws(()=>validateRemote(r,repo,h,...x));}
  console.log('PASS: one positive and 13 negative receipt/remote cases');
}
if(process.argv.includes('--self-test')) selfTest();
else {
  try {
    const repo=process.env.GITHUB_REPOSITORY;
    must(process.env.GITHUB_REF==='refs/heads/main','Clearance must run on trusted main');
    const now = new Date(); const india = new Date(now.getTime()+330*60000).toISOString().slice(0,10);
    if(process.env.GITHUB_EVENT_NAME==='schedule') must(india==='2027-01-19','Scheduled clearance is valid on release date only');
    const raw=readFileSync('docs/release-gate-receipt.json','utf8');
    const r=JSON.parse(raw);validateReceipt(r,repo);
    const receiptHash=hash(raw);
    const release=api(repo,'releases/'+r.release_id);
    const assets=api(repo,'releases/'+r.release_id+'/assets?per_page=100');
    const tag=api(repo,'commits/'+encodeURIComponent(r.tag));
    const ancestry=api(repo,'compare/'+r.candidate_sha+'...main');
    const run=api(repo,'actions/runs/'+r.verify_run_id);
    const jobs=api(repo,'actions/runs/'+r.verify_run_id+'/jobs?per_page=100');
    const comment=api(repo,'issues/comments/'+r.approval_comment_id);
    validateRemote(r,repo,receiptHash,release,assets,tag,ancestry,run,jobs,comment);
    console.log('Verified draft clearance for '+ repo+' '+r.candidate_sha+' '+r.tag+'. No release published. Recheck both editions before manual promotion.');
  } catch(e) { console.error('BLOCKED: release clearance failed. '+e.message);process.exitCode=1; }
}
