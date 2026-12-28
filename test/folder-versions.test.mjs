/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {folderVersions,unsealBackup} from '../dist/drive.mjs';
import {blank,validateBackup} from '../dist/core.mjs';
import {migrate,validateErp} from '../dist/erp.mjs';
const pass='folder synthetic fixture';
function fixture(){
  const files=new Map(),workspace=migrate(blank('Private synthetic company'));
  const folder={
    async getFileHandle(name,options){
      if(!options?.create){
        if(files.has(name))return {};
        throw new DOMException('Missing','NotFoundError');
      }
      assert.ok(!files.has(name));
      let pending;
      return {
        async createWritable(){return {
          async write(data){
            pending=data;
            if(folder.fail==='write')throw new Error('storage full');
          },
          async abort(){folder.aborted=true;},
          async close(){files.set(name,pending);}
        };},
        async getFile(){
          const data=files.get(name);
          return new Blob([folder.fail==='read'?'!'+data.slice(1):data]);
        }
      };
    }
  };
  const writer=folderVersions(folder,pass,s=>validateErp(validateBackup(s)));
  return {files,folder,writer,workspace,read:async()=>({workspace,scope:'one'})};
}
test('folder writes distinct restorable versions only for changed revisions, scoped to one session',async()=>{
  const {writer,workspace,files,read}=fixture();
  const old=structuredClone(workspace);
  const a=await writer.save(read);
  assert.equal(await writer.save(read),undefined);
  workspace.rev++;workspace.store.name='Revised name';
  const b=await writer.save(read);
  assert.notEqual(a.name,b.name);
  assert.equal(files.size,2);
  assert.deepEqual(await unsealBackup(files.get(a.name),pass),old);
  assert.deepEqual(await unsealBackup(files.get(b.name),pass),workspace);
  await assert.rejects(writer.save(async()=>({scope:'two',workspace})),/changed/);
  await assert.rejects(writer.save(read),/ended/);
  assert.equal(files.size,2);
});
for(const fail of ['write','read'])test('folder '+fail+' failure stops session and keeps last verified copy',async()=>{
  const {writer,workspace,files,read,folder}=fixture();
  const a=await writer.save(read);
  folder.fail=fail;
  workspace.rev++;
  await assert.rejects(writer.save(read),fail==='write'?/storage full/:/did not match/);
  if(fail==='write')assert.equal(folder.aborted,true);
  assert.equal((await unsealBackup(files.get(a.name),pass)).rev,0);
  await assert.rejects(writer.save(read),/ended/);
});
test('pending read cannot create a file after stop and concurrent triggers do not overlap',async()=>{
  const {writer,read,files}=fixture();
  let release;
  const pending=writer.save(()=>new Promise(resolve=>{release=resolve;}));
  assert.equal(await writer.save(read),undefined);
  writer.stop();
  release(await read());
  await assert.rejects(pending,/ended/);
  assert.equal(files.size,0);
});
