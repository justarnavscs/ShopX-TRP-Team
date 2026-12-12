/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {lstatSync, mkdirSync, readFileSync, writeFileSync, unlinkSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join, resolve, posix, win32} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {isIPv4} from 'node:net';
import {createSecureContext} from 'node:tls';
import {X509Certificate} from 'node:crypto';
import {DatabaseSync, backup} from 'node:sqlite';
import {migrate} from '../dist/erp.mjs';
import {valid} from '../dist/operations.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const info = path => lstatSync(path, {throwIfNoEntry:false});
const database = dir => join(dir,'shopx.sqlite');
const pending = dir => join(dir,'.migration-pending');

export function defaultData(platform=process.platform, env=process.env, home=homedir()) {
  if (platform==='win32') {
    const local=env.LOCALAPPDATA;
    return win32.join(local && win32.isAbsolute(local) ? local : win32.join(home,'AppData','Local'),'ShopX-TRP-Team');
  }
  if (platform==='darwin') return posix.join(home,'Library','Application Support','ShopX-TRP-Team');
  const base=env.XDG_DATA_HOME;
  return posix.join(base && posix.isAbsolute(base) ? base : posix.join(home,'.local','share'),'shopx-trp-team');
}

function inspect(dir) {
  const meta=info(dir);
  if (!meta) return false;
  if (!meta.isDirectory() || (process.platform!=='win32' && (meta.mode & 0o077)))
    throw Error('Use a private directory (not a symlink; chmod 700 on Unix): '+dir);
  if (info(pending(dir))) throw Error('Incomplete migration. Do not start here. Keep your original and use a new empty destination.');
  for (const file of ['shopx.sqlite','shopx.sqlite-shm','shopx.sqlite-wal','shopx.sqlite-journal','.host.sqlite','.host.sqlite-journal']) {
    const stat=info(join(dir,file));
    if (stat && (!stat.isFile() || stat.nlink!==1)) throw Error('Expected a private regular file, not a linked file: '+file);
  }
  const db=info(database(dir));
  if (db && !db.size) throw Error('Empty database file. Verify your backup and data path before starting.');
  return !!db;
}

function selectDirectory(env) {
  if (env.SHOPX_DATA) return resolve(env.SHOPX_DATA);
  const dir=defaultData();
  for (const root of new Set([project,process.cwd()])) {
    const old=join(root,'.shopx-team');
    if (!info(database(old))) continue;
    if (!info(database(dir))) throw Error('Existing Team data: '+old+'\nStop the old server. Set SHOPX_DATA to that folder or run node team/server.mjs --migrate-from "'+old+'".');
    console.warn('Using the profile database, not the older copy at '+old+'. Check the company before entering sales.');
  }
  return dir;
}

function privateAddress(ip) {
  if (!isIPv4(ip)) return false;
  const [a,b]=ip.split('.').map(Number);
  return a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168);
}

export function network(env) {
  const host=env.SHOPX_BIND || '127.0.0.1', port=Number(env.SHOPX_PORT || 8787);
  const local=host==='localhost'||host==='127.0.0.1';
  if (!local && !privateAddress(host)) throw Error('SHOPX_BIND must be loopback or one specific private LAN IPv4 address.');
  if (!Number.isInteger(port)||port<1024||port>65535) throw Error('SHOPX_PORT must be 1024–65535.');
  const key=env.SHOPX_TLS_KEY, cert=env.SHOPX_TLS_CERT;
  if (!!key!==!!cert) throw Error('Set both SHOPX_TLS_KEY and SHOPX_TLS_CERT.');
  if (!local && (!key||!env.SHOPX_ORIGIN)) throw Error('Wi-Fi requires trusted TLS files and an explicit SHOPX_ORIGIN.');
  const tls=key?{key:readFileSync(key),cert:readFileSync(cert),minVersion:'TLSv1.2'}:null;
  const protocol=tls?'https:':'http:';
  const origin=env.SHOPX_ORIGIN || protocol+'//'+host+':'+port;
  const url=new URL(origin);
  if (url.origin!==origin || url.protocol!==protocol || Number(url.port)!==port ||
      (local && url.hostname!==host) ||
      (!local && (url.hostname==='localhost'||url.hostname.includes(':')||(isIPv4(url.hostname)&&url.hostname!==host))))
    throw Error('Set SHOPX_ORIGIN to the exact server origin, matching the listener, protocol and port, without a trailing slash.');
  if (tls) {
    createSecureContext(tls); // Check both PEM files and that the private key matches the certificate.
    const leaf=new X509Certificate(tls.cert);
    const name=url.hostname;
    if (!(isIPv4(name)?leaf.checkIP(name):leaf.checkHost(name,{subject:'never'})))
      throw Error('The certificate does not cover the SHOPX_ORIGIN hostname or IP.');
    if (Date.now()<Date.parse(leaf.validFrom)||Date.now()>=Date.parse(leaf.validTo))
      throw Error('The server certificate is not currently valid. Check the dates and host clock.');
  }
  return {host,port,origin,tls};
}

// An exclusive transaction on an independent file disappears even after a crash.
// It does not lock the business database or depend on PID reuse / stale lockfiles.
function lock(dir) {
  const guard=new DatabaseSync(join(dir,'.host.sqlite'));
  try {guard.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE');}
  catch {guard.close();throw Error('Cannot lock this data folder. Stop any other Team instance and check permissions.');}
  return ()=>guard.close();
}

async function copyTeam(from,to) {
  if (!inspect(from)) throw Error('Source must contain the original Team shopx.sqlite file.');
  if (info(to)) throw Error('Destination already exists. Refusing to overwrite it. Set SHOPX_DATA to a new folder.');
  for (const suffix of ['-wal','-shm','-journal']) {
    if (info(database(from)+suffix)) throw Error('Close the original server cleanly before migrating. Do not remove SQLite sidecars.');
  }
  const original=new DatabaseSync(database(from),{readOnly:true});
  try {
    original.exec('PRAGMA trusted_schema=OFF');
    if (!original.prepare("SELECT 1 FROM users WHERE role='owner' AND active=1").get())
      throw Error('The original Team database needs an active owner.');
    const company=original.prepare('SELECT data FROM workspace WHERE id=1').get();
    if (!company) throw Error('No company found in the source database.');
    valid(migrate(JSON.parse(company.data)));
    mkdirSync(dirname(to),{mode:0o700,recursive:true});
    mkdirSync(to,{mode:0o700}); // Exclusive creation: an existing destination is never replaced.
    writeFileSync(pending(to),'Incomplete. Do not use this copy.\n',{flag:'wx',mode:0o600});
    await backup(original,database(to));
    const copy=new DatabaseSync(database(to));
    try {
      copy.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON');
      if (copy.prepare('PRAGMA quick_check').get().quick_check!=='ok' || copy.prepare('PRAGMA foreign_key_check').get())
        throw Error('SQLite validation failed. Keep using the original.');
      if (copy.prepare('SELECT data FROM workspace WHERE id=1').get()?.data!==company.data)
        throw Error('Source changed during migration. Stop the original and retry into a new folder.');
      copy.exec('BEGIN IMMEDIATE; DELETE FROM sessions; DELETE FROM invites; COMMIT;');
    } finally {copy.close();}
    unlinkSync(pending(to));
  } finally {original.close();}
  console.log('Verified copy: '+to+'\nOriginal retained. Sign in again and reissue any outstanding invitations.');
}

export async function launch(createTeam,args=process.argv.slice(2),env=process.env) {
  process.umask(0o077);
  if (Number(process.versions.node.split('.')[0])<24) throw Error('Install Node.js 24 LTS or later.');
  if (args.length===2 && args[0]==='--migrate-from' && args[1])
    return copyTeam(resolve(args[1]),env.SHOPX_DATA?resolve(env.SHOPX_DATA):defaultData());
  if (args.length && !(args.length===1 && args[0]==='--check'))
    throw Error('Usage: node team/server.mjs [--check | --migrate-from "old folder"]');
  const {host,port,origin,tls}=network(env);
  const directory=selectDirectory(env), exists=inspect(directory);
  console.log('Data ('+(exists?'existing':'new')+'): '+directory);
  if (args.length) {
    console.log('Configured address: '+origin+'/\nNo server started. Port availability and device trust are not tested.');
    return;
  }
  mkdirSync(directory,{recursive:true,mode:0o700});
  const unlock=lock(directory);
  let app;
  try {
    inspect(directory);
    app=createTeam({directory,origin,tls});
  } catch (error) {unlock();throw error;}
  const {server}=app;
  server.once('close',unlock);
  server.once('error',error=>{
    console.error(error.code==='EADDRINUSE'?'Port already in use. Stop the other server or choose another SHOPX_PORT.':error.message);
    process.exitCode=1;
    server.close();
  });
  server.listen(port,host,()=>{
    console.log('ShopX TRP Team Edition: '+origin+'/');
    if (!app.initialized()) console.log('One-time owner setup code (keep private): '+app.setupCode);
    console.log('Type stop and press Enter, or press Ctrl+C here to stop.');
    const input=createInterface({input:process.stdin,terminal:false});
    input.on('line',line=>{if (line.trim()==='stop') stop();});
    let stopping=false;
    const stop=()=>{
      if (stopping) return;
      stopping=true;
      input.close();
      console.log('Stopping after current requests…');
      server.close(()=>console.log('ShopX stopped.'));
    };
    process.on('SIGINT',stop);
    process.on('SIGTERM',stop);
    if (process.platform==='win32') process.on('SIGBREAK',stop);
  });
}
