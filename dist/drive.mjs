/* SPDX-License-Identifier: MIT OR Apache-2.0 */
const scope='https://www.googleapis.com/auth/drive.file';
const gis='https://accounts.google.com/gsi/client';
const api='https://www.googleapis.com';
const marker='shopx-trp-encrypted-v1';
export const encryptedBackupFormat='shopx-drive-backup-v1';
export const encryptedBackupFileLimit=27_000_000;
export const plainBackupFileLimit=20_000_000;
const format=encryptedBackupFormat;
const bytesLimit=plainBackupFileLimit;
const timeout=30_000;
const validFileId=id=>typeof id==='string'&&/^[\w-]{1,150}$/.test(id);
const validRevision=revision=>typeof revision==='string'&&revision.length>0&&revision.length<=512;
export const driveClientIdKey='shopx-drive-client-id';
export const validClientId=id=>/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(id);
let sdk, token='', expires=0, connectionGeneration=0;
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
function into64(bytes) {
  const groups=[];
  for(let i=0;i<bytes.length;i+=16000)groups.push(String.fromCharCode(...bytes.subarray(i,i+16000)));
  return btoa(groups.join(''));
}
const from64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function derive(pass,salt) {
  if (typeof pass!=='string'||pass.length<12||pass.length>256) throw new Error('Use a backup passphrase from 12 to 256 characters.');
  const base=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600_000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealBackup(workspace,pass) {
  const clear=encoder.encode(JSON.stringify(workspace));
  if (clear.length>bytesLimit) throw new Error('This company exceeds the 20 MB backup limit.');
  const salt=rnd(16), iv=rnd(12);
  const key=await derive(pass,salt);
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(format)},key,clear));
  return JSON.stringify({format,salt:into64(salt),iv:into64(iv),data:into64(encrypted)});
}
export async function unsealBackup(raw,pass) {
  let envelope;
  try { envelope=JSON.parse(raw); } catch { throw new Error('This file is not a ShopX encrypted backup.'); }
  const {format:version,salt,iv,data}=envelope??{};
  if (version!==format||typeof salt!=='string'||salt.length!==24||typeof iv!=='string'||iv.length!==16||
      typeof data!=='string'||data.length>Math.ceil((bytesLimit+16)/3)*4) throw new Error('This file is not a supported ShopX encrypted backup.');
  const key=await derive(pass,from64(salt));
  try {
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:encoder.encode(format)},key,from64(data));
    return JSON.parse(decoder.decode(clear));
  } catch { throw new Error('The passphrase is incorrect or the backup has been changed.'); }
}
export function loadIdentity() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  if (sdk) return sdk;
  const script=document.createElement('script');
  script.src=gis;
  script.async=true;
  sdk=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Google authorization did not load. Try again online.')),10000);
    script.onerror=()=>{clearTimeout(timer);reject(new Error('Google authorization could not load.'));};
    script.onload=()=>{
      clearTimeout(timer);
      if (globalThis.google?.accounts?.oauth2) resolve();
      else reject(new Error('Google authorization is unavailable.'));
    };
    document.head.append(script);
  }).catch(error=>{script.remove();sdk=undefined;throw error;});
  return sdk;
}
export const driveConnected=()=>!!token&&Date.now()<expires;
export function disconnectDrive() {token='';expires=0;connectionGeneration++;}
export function connectDrive(clientId) {
  if (!validClientId(clientId)||!globalThis.google?.accounts?.oauth2) return Promise.reject(new Error('Configure Google Drive before connecting.'));
  disconnectDrive();
  const attempt=connectionGeneration;
  return new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:clientId,scope,include_granted_scopes:false,
      callback:result=>{
        if(attempt!==connectionGeneration){reject(new Error('Google Drive connection changed. Try again.'));return;}
        if (!result.access_token||!google.accounts.oauth2.hasGrantedAllScopes(result,scope)) {
          reject(new Error('Google Drive permission was not granted.')); return;
        }
        token=result.access_token;
        expires=Date.now()+Math.max(1,Number(result.expires_in)||1)*1000-5000;
        resolve();
      },
      error_callback:()=>reject(new Error('Google authorization closed or was blocked. Open ShopX directly in your browser and try again.'))
    });
    client.requestAccessToken({prompt:'consent'});
  });
}
// Encrypted files are ASCII JSON; cap wire bytes even when no Content-Length
// is supplied, and reject malformed UTF-8 rather than silently replacing bytes.
const mediaLimit=27_000_000;
async function readMedia(response) {
  if(Number(response.headers.get('content-length'))>mediaLimit){
    await response.body?.cancel().catch(()=>{});
    throw new Error('This backup exceeds the supported size.');
  }
  if(!response.body)throw new Error('Drive returned no backup data.');
  const reader=response.body.getReader();
  const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  let length=0,raw='';
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>mediaLimit)throw new Error('This backup exceeds the supported size.');
      raw+=decode.decode(value,{stream:true});
    }
    return raw+decode.decode();
  }catch(error){
    await reader.cancel().catch(()=>{});
    throw error;
  }finally{reader.releaseLock();}
}
export function createDriveApi(getToken,fetcher=globalThis.fetch,getGeneration=()=>getToken()) {
  const selections=new WeakMap();
  function capture(){
    const access=getToken(), generation=getGeneration();
    if(!access)throw new Error('Connect Google Drive to continue.');
    return {access,check(){
      if(getToken()!==access||getGeneration()!==generation)
        throw new Error('Drive connection changed. Reopen Drive history.');
    }};
  }
  async function call(url,options={},session=capture()) {
    session.check();
    const headers=new Headers(options.headers);
    headers.set('Authorization','Bearer '+session.access);
    const response=await fetcher(url,{...options,headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(timeout)});
    try{session.check();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}
    if (response.status===401) {disconnectDrive();throw new Error('Google Drive authorization expired. Reconnect and retry.');}
    if (!response.ok) throw new Error('Google Drive could not complete this operation (HTTP '+response.status+').');
    return response;
  }
  async function json(url,options,session){
    const result=await (await call(url,options,session)).json();
    session.check();
    return result;
  }
  async function download(fileId,session=capture()) {
    if(!validFileId(fileId))throw new Error('Choose a valid backup file.');
    const response=await call(api+'/drive/v3/files/'+fileId+'?alt=media',{cache:'no-store'},session);
    const raw=await readMedia(response);
    session.check();
    return raw;
  }
  async function save(backup,session=capture()) {
    const suffix=Array.from(rnd(12),n=>n.toString(16).padStart(2,'0')).join('');
    const name='ShopX '+new Date().toISOString().slice(0,19).replaceAll(':','-')+'-'+suffix+'.json';
    const bytes=encoder.encode(backup);
    if(bytes.byteLength>mediaLimit)throw new Error('This backup exceeds the supported size.');
    const meta={name,mimeType:'application/json',appProperties:{shopx:marker}};
    const fields='id,name,createdTime,headRevisionId';
    if(bytes.length<=4_500_000){
      const boundary='shopx'+Array.from(rnd(12),n=>n.toString(16).padStart(2,'0')).join('');
      const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+
        '\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+backup+'\r\n--'+boundary+'--';
      return json(api+'/upload/drive/v3/files?uploadType=multipart&fields='+fields,{
        method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body},session);
    }
    const init=await call(api+'/upload/drive/v3/files?uploadType=resumable&fields='+fields,{
      method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/json',
        'X-Upload-Content-Length':String(bytes.length)},body:JSON.stringify(meta)},session);
    const upload=new URL(init.headers.get('Location')||'https://invalid.local');
    if(upload.origin!==api||!upload.pathname.startsWith('/upload/drive/v3/files')||upload.username||upload.password)
      throw new Error('Google Drive did not return a valid upload session.');
    return json(upload,{method:'PUT',headers:{'Content-Type':'application/json'},body:bytes},session);
  }
  async function downloadVersion(file,session=selections.get(file)||capture()) {
    if(!validFileId(file?.id)||!validRevision(file.headRevisionId))
      throw new Error('Reopen Drive history and select a backup version.');
    const url=api+'/drive/v3/files/'+file.id+'?fields=id,headRevisionId,trashed,appProperties';
    // Compare the exact, selected/created revision on both sides of the read.
    async function checkVersion(){
      const current=await json(url,{cache:'no-store'},session);
      if(current?.id!==file.id||current.trashed!==false||current.appProperties?.shopx!==marker||
        current.headRevisionId!==file.headRevisionId)
        throw new Error('This Drive backup changed. Reopen Drive history and select the copy again.');
    }
    await checkVersion();
    const raw=await download(file.id,session);
    await checkVersion();
    return raw;
  }
  return {
    async listPage(pageToken="") {
      const session=capture();
      const url=new URL(api+'/drive/v3/files');
      url.search=new URLSearchParams({q:"trashed = false and appProperties has { key='shopx' and value='"+marker+"' }",
        spaces:'drive',orderBy:'createdTime desc',pageSize:50,fields:'nextPageToken,files(id,name,createdTime,size,headRevisionId)'});
      if(pageToken)url.searchParams.set('pageToken',pageToken);
      const page=await json(url,{},session);
      if(!Array.isArray(page?.files)||page.files.some(f=>!validFileId(f?.id)||typeof f.name!=='string'||!validRevision(f.headRevisionId))||
        (page.nextPageToken!=null&&typeof page.nextPageToken!=='string'))
        throw new Error('Drive returned incomplete backup history. Reopen the list to retry.');
      for(const file of page.files)selections.set(file,session);
      return {files:page.files,next:page.nextPageToken||''};
    },
    async list() {return (await this.listPage()).files;},
    save,
    download,
    downloadVersion,
    // Capture *before* encryption and never switch account for upload/readback.
    beginBackup(){
      const session=capture();
      return async backup=>{
        session.check();
        const saved=await save(backup,session);
        return downloadVersion(saved,session);
      };
    }
  };
}
export const drive=createDriveApi(()=>driveConnected()?token:'',globalThis.fetch,()=>connectionGeneration);

// Verify the serialized snapshot without importing it into the active company.
export async function verifiedBackup(workspace,pass,validate,remote=null) {
  const expected=JSON.stringify(workspace);
  const snapshot=JSON.parse(expected);
  validate(snapshot);
  if(snapshot.demo||snapshot.invoices.some(row=>row.demo))
    throw new Error('Choose a live company for recovery backups.');
  const upload=remote?.beginBackup();
  const sealed=await sealBackup(snapshot,pass);
  let raw=sealed;
  if(upload){
    try {
      raw=await upload(sealed);
      if(raw!==sealed)throw new Error('Drive returned different contents.');
    } catch(error) {
      throw new Error('Drive upload could not be verified. Keep your previous backup and check the new file before relying on it.',{cause:error});
    }
  }
  const restored=await unsealBackup(raw,pass);
  validate(restored);
  if(JSON.stringify(restored)!==expected)throw new Error('Backup verification failed. Keep your previous backup.');
  return raw;
}

// Each session owns one directory handle and one passphrase in memory.
// The caller owns the timer and must cancel on workspace or access changes.
export function folderVersions(directory,passphrase,validate) {
  let active=true,busy=false,binding,last=-1;
  const check=()=>{if(!active)throw new Error('Backup session ended.');};
  function stop(){active=false;passphrase='';directory=null;}
  return {
    stop,
    async save(read){
      check();
      if(busy)return;
      busy=true;
      try {
        const {workspace,scope}=await read();
        check();
        if(typeof scope!=='string'||!scope||binding!==undefined&&scope!==binding)
          throw new Error('Workspace or session changed.');
        binding=scope;
        const rev=workspace.rev;
        if(!Number.isSafeInteger(rev)||rev<0||rev<last)throw new Error('Unexpected workspace revision.');
        if(last===rev)return;
        const raw=await verifiedBackup(workspace,passphrase,validate);
        check();
        const suffix=Array.from(rnd(12),n=>n.toString(16).padStart(2,'0')).join('');
        const name='ShopX-'+new Date().toISOString().replaceAll(':','-')+'-'+suffix+'.json';
        // Never intentionally replace a previous version, including on a name collision.
        try {
          await directory.getFileHandle(name);
          throw new Error('Backup name already exists.');
        }catch(error){if(error.name!=='NotFoundError')throw error;}
        check();
        const file=await directory.getFileHandle(name,{create:true});
        check();
        const stream=await file.createWritable();
        try {
          check();
          await stream.write(raw);
          check();
          await stream.close();
        }catch(error){
          try{await stream.abort();}catch{}
          throw error;
        }
        check();
        const saved=await file.getFile();
        if(saved.size!==encoder.encode(raw).byteLength||await saved.text()!==raw)
          throw new Error('The saved backup did not match the verified copy.');
        check();
        last=rev;
        return {name,rev};
      }catch(error){stop();throw error;}
      finally{busy=false;}
    }
  };
}
