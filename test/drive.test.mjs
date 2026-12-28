import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sealBackup,unsealBackup,createDriveApi,validClientId} from '../dist/drive.mjs';

test('encrypted backup round-trips and protects against changed data and wrong credentials',async()=>{
  const storage={store:{name:'Confidential retail name'},products:[{sku:'SKU-123'}]};
  const pass='A private backup passphrase';
  const first=await sealBackup(storage,pass);
  const second=await sealBackup(storage,pass);
  assert.notEqual(first,second);
  assert.equal(first.includes(storage.store.name),false);
  assert.deepEqual(await unsealBackup(first,pass),storage);
  await assert.rejects(unsealBackup(first,'This is the wrong key'),/incorrect/);
  const modified=JSON.parse(first);
  const i=15;
  modified.data=modified.data.slice(0,i)+(modified.data[i]==='A'?'B':'A')+modified.data.slice(i+1);
  await assert.rejects(unsealBackup(JSON.stringify(modified),pass),/changed/);
});
test('Google Drive saves and finds ShopX files through authenticated, scoped requests',async()=>{
  const id='drive-test-file';
  const paths=[];
  const drive=createDriveApi(()=> 'ephemeral-token',async (url,options)=>{
    const path=String(url);
    paths.push(path);
    assert.equal(options.headers.get('authorization'),'Bearer ephemeral-token');
    assert.equal(options.credentials,'omit');
    if (path.includes('uploadType=multipart')) {
      assert.match(options.body,/shopx-trp-encrypted-v1/);
      assert.match(options.body,/"encrypted":"result"/);
      return Response.json({id,name:'Demo encrypted backup',headRevisionId:'revision-1'});
    }
    if (path.includes('alt=media')) return new Response('{"encrypted":"result"}');
    assert.match(path,/appProperties/);
    return Response.json({files:[{id,name:'Demo encrypted backup',headRevisionId:'revision-1'}]});
  });
  assert.equal((await drive.save('{"encrypted":"result"}')).id,id);
  assert.equal((await drive.list())[0].id,id);
  assert.equal(await drive.download(id),'{"encrypted":"result"}');
  assert.equal(paths.length,3);
  assert.equal(validClientId('client.apps.googleusercontent.com'),true);
  assert.equal(validClientId('client.evil.net'),false);
});
test('rejects an upload-session URL on any other origin',async()=>{
  let requests=0;
  const drive=createDriveApi(()=> 'ephemeral-token',async ()=>{
    requests++;
    return new Response(null,{headers:{Location:'https://example.test/upload/drive/v3/files'}});
  });
  await assert.rejects(drive.save('x'.repeat(4_500_001)),/valid upload session/);
  assert.equal(requests,1);
});

import {verifiedBackup} from '../dist/drive.mjs';
import {blank,validateBackup} from '../dist/core.mjs';
import {migrate,validateErp} from '../dist/erp.mjs';
const check=s=>{validateBackup(s);validateErp(s);};
const phrase='fixture only backup phrase';
test('encrypted export and Drive readback preserve a live company snapshot',async()=>{
  const state=migrate(blank('परीक्षण'));
  const original=structuredClone(state);
  const local=await verifiedBackup(state,phrase,check);
  assert.deepEqual(await unsealBackup(local,phrase),original);
  let saved;
  const remote={
    async save(raw){saved=raw;state.rev++;return {id:'new-copy'};},
    async download(id){assert.equal(id,'new-copy');return saved;}
  };
  const copy=await verifiedBackup(state,phrase,check,remote);
  assert.deepEqual(await unsealBackup(copy,phrase),original);
});
test('reject missing receipt, interrupted readback, truncation and stale Drive copies',async()=>{
  const state=migrate(blank('Test'));
  const stale=await sealBackup({...state,rev:4},phrase);
  for(const mode of ['missing','offline','truncated','stale']){
    let saved;
    const remote={
      async save(raw){saved=raw;return mode==='missing'?{}:{id:'file'};},
      async download(){
        if(mode==='offline')throw new Error('offline');
        return mode==='stale'?stale:saved.slice(0,-3);
      }
    };
    await assert.rejects(verifiedBackup(state,phrase,check,remote),/could not be verified/);
  }
});
test('invalid and demo snapshots stop before upload',async()=>{
  let uploads=0;
  for(const state of [migrate(blank('Demo',true)),{...migrate(blank()),journal:null}]){
    await assert.rejects(verifiedBackup(state,phrase,check,{save(){uploads++;}}));
  }
  assert.equal(uploads,0);
});

test('Drive history uses opaque page tokens and permits retry after an interrupted page',async()=>{
  const token='opaque /+=?&';
  let fail=true;
  const drive=createDriveApi(()=> 'synthetic',async url=>{
    assert.match(url.searchParams.get('fields'),/nextPageToken/);
    assert.equal(url.searchParams.get('orderBy'),'createdTime desc');
    if(!url.searchParams.has('pageToken'))return Response.json({files:[],nextPageToken:token});
    assert.equal(url.searchParams.get('pageToken'),token);
    if(fail){fail=false;return new Response('',{status:503});}
    return Response.json({files:[{id:'old-copy',name:'Older version',size:'42',headRevisionId:'old-revision'}]});
  });
  const first=await drive.listPage();
  await assert.rejects(drive.listPage(first.next),/503/);
  const old=await drive.listPage(first.next);
  assert.equal(old.files[0].id,'old-copy');
  assert.equal(old.next,'');
});
test('incomplete Drive history is not presented as an empty archive',async()=>{
  const drive=createDriveApi(()=> 'synthetic',async()=>Response.json({files:[{name:'missing id'}]}));
  await assert.rejects(drive.listPage(),/incomplete/);
});

test('Drive restore uses the selected revision and refuses changes before or during download',async()=>{
  const chosen={id:'backup-file',headRevisionId:'listed-revision'};
  for(const scenario of ['stable','replaced-before','replaced-during','trashed','unmarked','connection-changed']){
    let access='synthetic', reads=0, metadata=0;
    const drive=createDriveApi(()=>access,async (url,options)=>{
      const request=new URL(url);
      assert.equal(options.cache,'no-store');
      assert.equal(request.pathname,'/drive/v3/files/'+chosen.id);
      assert.equal(options.headers.get('authorization'),'Bearer synthetic');
      if(request.searchParams.get('alt')==='media'){
        reads++;
        if(scenario==='connection-changed')access='new-session';
        return new Response('mock encrypted file');
      }
      metadata++;
      const replaced=scenario==='replaced-before'||(scenario==='replaced-during'&&metadata===2);
      return Response.json({
        id:chosen.id,
        headRevisionId:replaced?'new-revision':chosen.headRevisionId,
        trashed:scenario==='trashed',
        appProperties:scenario==='unmarked'?{}:{shopx:'shopx-trp-encrypted-v1'}
      });
    });
    if(scenario==='stable')assert.equal(await drive.downloadVersion(chosen),'mock encrypted file');
    else await assert.rejects(drive.downloadVersion(chosen),/changed/);
    assert.equal(reads,['stable','replaced-during','connection-changed'].includes(scenario)?1:0);
    assert.equal(metadata,['stable','replaced-during'].includes(scenario)?2:1);
  }
});
