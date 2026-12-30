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
  const remote={beginBackup(){return async raw=>{saved=raw;state.rev++;return saved;};}};
  const copy=await verifiedBackup(state,phrase,check,remote);
  assert.deepEqual(await unsealBackup(copy,phrase),original);
});
test('reject missing receipt, interrupted readback, truncation and stale Drive copies',async()=>{
  const state=migrate(blank('Test'));
  const stale=await sealBackup({...state,rev:4},phrase);
  for(const mode of ['missing','offline','truncated','stale']){
    let saved;
    const remote={beginBackup(){return async raw=>{
      saved=raw;
      if(mode==='missing'||mode==='offline')throw new Error(mode);
      return mode==='stale'?stale:saved.slice(0,-3);
    };}};
    await assert.rejects(verifiedBackup(state,phrase,check,remote),/could not be verified/);
  }
});
test('invalid and demo snapshots stop before upload',async()=>{
  let uploads=0;
  for(const state of [migrate(blank('Demo',true)),{...migrate(blank()),journal:null}]){
    await assert.rejects(verifiedBackup(state,phrase,check,{beginBackup(){uploads++;}}));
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


test('upload readback is bound to its created revision and authorization session',async()=>{
  for(const mode of ['stable','no-revision','changed-before','changed-after','switch-upload','switch-body','same-token-reconnect','truncated']){
    let token='synthetic',generation=1,uploads=0,metadata=0,media=0,raw;
    const chosen={id:'created-file',headRevisionId:'new-revision'};
    const drive=createDriveApi(()=>token,async(url,options)=>{
      const request=new URL(url);
      assert.equal(options.headers.get('authorization'),'Bearer synthetic');
      if(request.searchParams.get('uploadType')==='multipart'){
        uploads++;
        assert.match(request.searchParams.get('fields'),/headRevisionId/);
        const start=options.body.indexOf('{"format":');
        raw=options.body.slice(start,options.body.indexOf('\r\n--',start));
        if(mode==='switch-upload')token='other-account';
        return Response.json(mode==='no-revision'?{id:chosen.id}:chosen);
      }
      if(request.searchParams.get('alt')==='media'){
        media++;
        if(mode==='switch-body'||mode==='same-token-reconnect'){
          return new Response(new ReadableStream({start(controller){
            if(mode==='switch-body')token='other-account';else generation++;
            controller.enqueue(new TextEncoder().encode(raw));controller.close();
          }}));
        }
        return new Response(mode==='truncated'?raw.slice(0,-2):raw);
      }
      metadata++;
      return Response.json({...chosen,headRevisionId:mode==='changed-before'||(mode==='changed-after'&&metadata===2)?'other-revision':chosen.headRevisionId,
        trashed:false,appProperties:{shopx:'shopx-trp-encrypted-v1'}});
    },()=>generation);
    const workspace=migrate(blank('Synthetic'));
    if(mode==='stable')assert.deepEqual(await unsealBackup(await verifiedBackup(workspace,phrase,check,drive),phrase),workspace);
    else await assert.rejects(verifiedBackup(workspace,phrase,check,drive),/could not be verified/);
    assert.equal(uploads,1);
    assert.equal(media,['stable','changed-after','switch-body','same-token-reconnect','truncated'].includes(mode)?1:0);
    assert.equal(metadata,['stable','changed-after','truncated'].includes(mode)?2:['changed-before','switch-body','same-token-reconnect'].includes(mode)?1:0);
  }
});

test('connection captured before encryption cannot be reused after reconnect or during resumable upload',async()=>{
  let generation=1,calls=0;
  const drive=createDriveApi(()=> 'synthetic',async()=>{
    calls++;
    generation++;
    return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture'}});
  },()=>generation);
  const pending=verifiedBackup(migrate(blank('Synthetic')),phrase,check,drive);
  generation++;
  await assert.rejects(pending,/could not be verified/);
  assert.equal(calls,0);
  await assert.rejects(drive.save('x'.repeat(4_500_001)),/connection changed/);
  assert.equal(calls,1);
});

test('a history selection cannot cross a same-token reconnect',async()=>{
  let generation=1,calls=0;
  const drive=createDriveApi(()=> 'synthetic',async()=>{
    calls++;
    return Response.json({files:[{id:'selected-file',name:'Synthetic',headRevisionId:'revision'}]});
  },()=>generation);
  const [file]=await drive.list();
  generation++;
  await assert.rejects(drive.downloadVersion(file),/connection changed/);
  assert.equal(calls,1);
});

test('Drive media reads enforce streamed byte limit and strict UTF-8',async()=>{
  let chunks=0,cancelled=false;
  const large=new ReadableStream({
    pull(controller){
      chunks++;
      // Each 1MB chunk is valid UTF-8 but far fewer JS characters than bytes.
      controller.enqueue(new TextEncoder().encode('é'.repeat(500_000)));
    },
    cancel(){cancelled=true;}
  });
  const drive=createDriveApi(()=> 'synthetic',async()=>new Response(large));
  await assert.rejects(drive.download('file'),/exceeds/);
  assert.equal(cancelled,true);
  assert.ok(chunks<=29);
  const invalid=createDriveApi(()=> 'synthetic',async()=>new Response(Uint8Array.of(255)));
  await assert.rejects(invalid.download('file'));
  const split=createDriveApi(()=> 'synthetic',async()=>new Response(new ReadableStream({start(controller){
    controller.enqueue(Uint8Array.of(0xc3));controller.enqueue(Uint8Array.of(0xa9));controller.close();
  }})));
  assert.equal(await split.download('file'),'é');
  const bom=createDriveApi(()=> 'synthetic',async()=>new Response(Uint8Array.of(0xef,0xbb,0xbf,0x78)));
  assert.equal(await bom.download('file'),'\ufeffx');
});

test('large upload uses one connection for resumable create, media and readback',async()=>{
  const raw='{"data":"'+ 'x'.repeat(4_500_001)+'"}';
  const chosen={id:'large-copy',headRevisionId:'fresh'};
  const calls=[];
  const drive=createDriveApi(()=> 'synthetic',async(url,options)=>{
    const request=new URL(url);
    calls.push(request.searchParams.get('uploadType')||options.method||request.searchParams.get('alt')||'metadata');
    assert.equal(options.headers.get('authorization'),'Bearer synthetic');
    if(request.searchParams.get('uploadType')==='resumable'){
      assert.equal(options.headers.get('x-upload-content-length'),String(raw.length));
      return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture'}});
    }
    if(options.method==='PUT'){
      assert.equal(new TextDecoder().decode(options.body),raw);
      return Response.json(chosen);
    }
    if(request.searchParams.get('alt')==='media')return new Response(raw);
    return Response.json({...chosen,trashed:false,appProperties:{shopx:'shopx-trp-encrypted-v1'}});
  });
  assert.equal(await drive.beginBackup()(raw),raw);
  assert.deepEqual(calls,['resumable','PUT','metadata','media','metadata']);
});

test('late OAuth success after disconnect or a newer connection cannot reconnect Drive',async t=>{
  const {connectDrive,disconnectDrive,driveConnected}=await import('../dist/drive.mjs');
  const previous=globalThis.google;
  const callbacks=[];
  globalThis.google={accounts:{oauth2:{
    initTokenClient(options){callbacks.push(options.callback);return {requestAccessToken(){}};},
    hasGrantedAllScopes(){return true;}
  }}};
  t.after(()=>{disconnectDrive();if(previous===undefined)delete globalThis.google;else globalThis.google=previous;});
  const client='synthetic.apps.googleusercontent.com';
  const first=connectDrive(client);
  const firstReject=assert.rejects(first,/connection changed/);
  disconnectDrive();
  callbacks[0]({access_token:'old-test-token',expires_in:3600});
  await firstReject;
  assert.equal(driveConnected(),false);
  const older=connectDrive(client);
  const olderReject=assert.rejects(older,/connection changed/);
  const newer=connectDrive(client);
  callbacks[2]({access_token:'new-test-token',expires_in:3600});
  await newer;
  callbacks[1]({access_token:'old-test-token',expires_in:3600});
  await olderReject;
  assert.equal(driveConnected(),true);
});
