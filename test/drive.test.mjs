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
      return Response.json({id,name:'Demo encrypted backup'});
    }
    if (path.includes('alt=media')) return new Response('{"encrypted":"result"}');
    assert.match(path,/appProperties/);
    return Response.json({files:[{id,name:'Demo encrypted backup'}]});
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
