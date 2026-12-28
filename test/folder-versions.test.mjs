/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import {mkdtemp,readdir,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {folderVersions,unsealBackup} from '../dist/drive.mjs';
import {balances,blank,createBill,validateBackup} from '../dist/core.mjs';
import {migrate,validateErp} from '../dist/erp.mjs';
import {valid as validateRecovery} from '../dist/operations.mjs';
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

test('disk recovery drill restores both encrypted sales versions and refuses a truncated copy',async t=>{
  const path=await mkdtemp(join(tmpdir(),'shopx-folder-drill-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  const original=await unsealBackup(await readFile(new URL('./fixtures/legacy-rename.json',import.meta.url),'utf8'),'synthetic legacy fixture');
  const workspace=validateRecovery(original);
  const directory={
    async getFileHandle(name,{create=false}={}){
      const file=join(path,name);
      if(!create){
        try{await stat(file);}
        catch(error){
          if(error.code==='ENOENT')throw new DOMException('File not found','NotFoundError');
          throw error;
        }
      }
      return {
        async getFile(){return new Blob([await readFile(file)]);},
        async createWritable(){
          let pending;
          return {
            async write(raw){pending=raw;},
            async close(){await writeFile(file,pending,{flag:'wx',mode:0o600});},
            async abort(){pending=undefined;}
          };
        }
      };
    }
  };
  const writer=folderVersions(directory,pass,validateRecovery);
  const save=()=>writer.save(async()=>({scope:'synthetic shop',workspace}));
  const expectedFirst=structuredClone(workspace);
  const first=await save();
  const product=workspace.products[0];
  createBill(workspace,[{id:product.id,quantity:1}],{method:'Cash'});
  workspace.rev++;
  const second=await save();
  assert.equal(await save(),undefined);
  writer.stop();
  assert.deepEqual((await readdir(path)).sort(),[first.name,second.name].sort());
  for(const [version,expected] of [[first,expectedFirst],[second,workspace]]){
    const raw=await readFile(join(path,version.name),'utf8');
    assert.ok(!raw.includes(expected.store.name));
    const recovered=validateRecovery(await unsealBackup(raw,pass));
    assert.deepEqual(recovered,expected);
    assert.deepEqual(balances(recovered),balances(expected));
  }
  const newest=await readFile(join(path,second.name),'utf8');
  await writeFile(join(path,second.name),newest.slice(0,-100));
  await assert.rejects(unsealBackup(await readFile(join(path,second.name),'utf8'),pass));
  const earlier=await readFile(join(path,first.name),'utf8');
  assert.deepEqual(validateRecovery(await unsealBackup(earlier,pass)),expectedFirst);
});
