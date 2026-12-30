/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createServer as http} from 'node:http';
import {createServer as https} from 'node:https';
import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {readFileSync,mkdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
import {LegacyIdentityError,blank,PERMISSIONS,cashMovement,today,toCents} from '../dist/core.mjs';
import {TEAM_TEMPLATES,cleanTeamPermissions,teamModules} from '../dist/team-roles.mjs';
import {migrate} from '../dist/erp.mjs';
import {valid,apply} from '../dist/operations.mjs';
import {AppError,candidates,commandReply,publicCheck} from '../dist/domain.mjs';
import {createSalesTransfer,exportSales,saleReferences} from './sales-transfer.mjs';
import {financeProjection} from './accountant.mjs';
import {setupUpi} from './upi.mjs';
import {createPhysicalCount} from './physical-count.mjs';
import {createCustomerImport,CUSTOMER_TEMPLATE} from './customer-import.mjs';
import {setupCatalogueImport} from './catalogue-import.mjs';

const assets=fileURLToPath(new URL('../dist/',import.meta.url));
const loopback=host=>host==='127.0.0.1'||host==='localhost';
const token=()=>randomBytes(32).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('hex');
const tokenValid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const emailOf=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())?value.trim().toLowerCase():'';
const match=(a,b)=>timingSafeEqual(Buffer.from(hash(a),'hex'),Buffer.from(hash(b),'hex'));
const backPassword=promisify(scrypt);
const bad=(status,message)=>{throw new AppError(status,message)};
const day=86_400_000;
const empty=name=>migrate({...blank(name),members:[]});
const contentTypes={mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png',wasm:'application/wasm',txt:'text/plain; charset=utf-8'};
const ownerAccess={owner:true,name:'Owner',permissions:PERMISSIONS};


export function createTeam({directory,origin,tls,setupCode=token()}) {
  const url=new URL(origin);
  if (url.origin!==origin || url.protocol!==(tls?'https:':'http:') || (!tls&&!loopback(url.hostname))) throw new Error('Use the exact local HTTP or trusted HTTPS origin, with no trailing slash.');
  if (!tokenValid(setupCode)) throw new Error('Invalid owner setup code.');
  mkdirSync(directory,{mode:0o700,recursive:true});
  if(process.platform!=='win32'&&(statSync(directory).mode&0o077)) throw new Error('The data directory must be private to the operating-system account (chmod 700).');
  const db=new DatabaseSync(join(directory,'shopx.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','cashier')), active INTEGER NOT NULL DEFAULT 1);
    CREATE UNIQUE INDEX IF NOT EXISTS only_owner ON users(role) WHERE role='owner';
    CREATE TABLE IF NOT EXISTS invites (digest TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS retries (user TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(user,key));
    CREATE TABLE IF NOT EXISTS team_roles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, permissions TEXT NOT NULL, template INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS staff_roles (user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL REFERENCES team_roles(id));
    CREATE TABLE IF NOT EXISTS invite_roles (email TEXT PRIMARY KEY REFERENCES invites(email) ON DELETE CASCADE, role TEXT NOT NULL REFERENCES team_roles(id));
    CREATE TABLE IF NOT EXISTS team_alert_settings (id INTEGER PRIMARY KEY CHECK(id=1), maximum INTEGER NOT NULL, opening INTEGER NOT NULL);`);
  const get=(sql,...p)=>db.prepare(sql).get(...p);
  const all=(sql,...p)=>db.prepare(sql).all(...p);
  const run=(sql,...p)=>db.prepare(sql).run(...p);
  for(const r of TEAM_TEMPLATES) {
    if(get('SELECT 1 FROM team_roles WHERE id=?',r.id))continue;
    // Preserve pre-existing custom roles, including an older role named Accountant.
    let name=r.name,n=1;
    while(get('SELECT 1 FROM team_roles WHERE name=?',name))name=r.name+' (template '+(n++)+')';
    run('INSERT INTO team_roles VALUES (?,?,?,1)',r.id,name,JSON.stringify(r.permissions));
  }
  const roles=()=>all('SELECT * FROM team_roles ORDER BY template DESC,name COLLATE NOCASE').map(r=>({...r,permissions:JSON.parse(r.permissions)}));
  const roleRow=role=>get('SELECT * FROM team_roles WHERE id=?',typeof role==='string'?role:'');
  const assignRole=(id,role)=>run('INSERT INTO staff_roles VALUES (?,?) ON CONFLICT(user) DO UPDATE SET role=excluded.role',id,role);
  const selectedRole=(id)=>get('SELECT role FROM staff_roles WHERE user=?',id)?.role||'counter';
  const physicalCount=createPhysicalCount();
  const salesTransfer=createSalesTransfer();
  const upi=setupUpi(db,{get,run});
  const inTx=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
  const initialized=()=>!!get("SELECT 1 FROM users WHERE role='owner'");
  const read=()=>migrate(JSON.parse(get('SELECT data FROM workspace WHERE id=1').data));
  const save=s=>{
    const bytes=s.products.reduce((n,p)=>n+(p.photo?.length||0),0);
    if(bytes>3_000_000)bad(422,'Company thumbnails exceed 3 MB. Remove some photos before saving.');
    run('UPDATE workspace SET data=? WHERE id=1',JSON.stringify(s));
  };
  const cookieName=tls?'__Host-shopx':'shopx_session';
  const cookie=(raw,expire=12*60*60)=>cookieName+'='+raw+'; Max-Age='+expire+'; Path=/; HttpOnly; SameSite=Strict'+(tls?'; Secure':'');
  const getCookie=req=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
  const userOf=req=>{
    const raw=getCookie(req);
    if(!tokenValid(raw)) return null;
    return get('SELECT u.id,u.email,u.role FROM users u JOIN sessions s ON s.user=u.id WHERE s.digest=? AND s.expires>? AND u.active=1',hash(raw),Date.now())||null;
  };
  const session=(user,res,req)=>{
    const raw=token(), old=getCookie(req);
    if(tokenValid(old)) run('DELETE FROM sessions WHERE digest=?',hash(old));
    run('DELETE FROM sessions WHERE expires<=?',Date.now());
    run('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions WHERE user=? ORDER BY expires DESC LIMIT -1 OFFSET 7)',user);
    run('INSERT INTO sessions VALUES (?,?,?)',hash(raw),user,Date.now()+day/2);
    res.setHeader('Set-Cookie',cookie(raw));
  };
  const saltDummy=token();
  // OWASP scrypt profile; bound simultaneous hashes below to limit RAM use.
  const scryptOptions={N:32768,r:8,p:3,maxmem:64*1024*1024};
  async function passwordHash(password,salt=token(),legacy=false){
    const key=await backPassword(password,salt,64,legacy?{N:16384,r:8,p:1,maxmem:32*1024*1024}:scryptOptions);
    return (legacy?'':'scrypt-v2:')+salt+':'+key.toString('hex');
  }
  const passwordOk=p=>typeof p==='string'&&p.length>=12&&Buffer.byteLength(p)<=256;
  const authTries=new Map();
  const traffic=new Map();
  function throttleTraffic(ip,res){
    const now=Date.now(),old=traffic.get(ip);
    if(old&&old.until>now){
      if(++old.count>240){res.setHeader('Retry-After',String(Math.ceil((old.until-now)/1000)));bad(429,'Too many requests. Try again shortly.');}
    }else{
      if(traffic.size>=2048)for(const [key,value] of traffic)if(value.until<=now)traffic.delete(key);
      if(traffic.size>=2048&&!old)bad(429,'Too many requests. Try again shortly.');
      traffic.set(ip,{count:1,until:now+60_000});
    }
  }
  let hashing=0;
  function throttle(ip,address='') {
    const now=Date.now();
    if(authTries.size>=2048) for(const [key,value] of authTries) if(value.until<now) authTries.delete(key);
    const keys=['peer:'+ip,...(address?['address:'+hash(address)]:[])];
    for(const k of keys){
      const old=authTries.get(k);
      if(!old||old.until<=now){
        if(authTries.size>=2048&&!old) bad(429,'Too many attempts. Try again later.');
        authTries.set(k,{count:1,until:now+300_000});
      } else if(++old.count>(k.startsWith('peer:')?18:8)) bad(429,'Too many attempts. Try again in five minutes.');
    }
  }
  async function derive(...args){
    if(hashing>=4) bad(503,'Server busy. Try again shortly.');
    hashing++;
    try{return await passwordHash(...args);}finally{hashing--;}
  }
  const alertSettings=()=>get('SELECT maximum,opening FROM team_alert_settings WHERE id=1')||{maximum:0,opening:0};
  function accessOf(user) {
    if(user.role==='owner')return {...ownerAccess,permissions:[...ownerAccess.permissions,'Alerts'],flags:['sell','catalogue','products','stock','lowStock','cashWatch']};
    const r=roleRow(selectedRole(user.id));
    const flags=r?cleanTeamPermissions(JSON.parse(r.permissions)):[];
    return {owner:false,name:r?.name||'Staff',flags,permissions:teamModules(flags)};
  }
  function alertsFor(s,a){
    const settings=alertSettings();
    const movement=a.flags.includes('cashWatch')?cashMovement(s.journal,today()):null;
    const counter=movement?{configured:settings.maximum>0,high:settings.maximum>0&&settings.opening+movement.inTotal-movement.outTotal>settings.maximum,
      ...(a.owner?{maximum:settings.maximum,opening:settings.opening,estimated:settings.opening+movement.inTotal-movement.outTotal}:{} )}:null;
    return {cash:counter,low:a.flags.includes('lowStock')?s.products.filter(p=>!p.archived&&p.stock<=p.reorder).map(({id,name,sku,stock,reorder})=>({id,name,sku,stock,reorder})):null};
  }
  function dataFor(s,user,a) {
    if(a.owner)return s;
    if(a.flags.includes('financeRead')) return {...empty(s.store.name),rev:s.rev,roles:[],...financeProjection(s,a)};
    const ids=new Set(a.flags.includes('sell')?all('SELECT id FROM receipts WHERE user=?',user.id).map(x=>x.id):[]);
    return {...empty(s.store.name), rev:s.rev, store:s.store, roles:[],
      products:a.flags.some(x=>['sell','catalogue','products','stock'].includes(x))?s.products.filter(p=>!p.archived||a.flags.includes('products')).map(
        ({id,name,sku,barcode,price,tax,stock,reorder,archived,value,category,photo})=>({id,name,sku,barcode,price,tax,stock,reorder,archived,category,photo,value:a.flags.includes('stock')?value:0})):[],
      stockLog:a.flags.includes('stock')?s.stockLog.slice(0,100):[],
      invoices:s.invoices.filter(b=>ids.has(b.id)).map(b=>({...b,cost:0,rows:b.rows.map(r=>({...r,cost:0}))}))};
  }
  function snapshot(s,u){
    const access=accessOf(u);
    return {workspace:{...dataFor(s,u,access),teamUpiEnabled:upi.enabled(access)},access:{...access,alerts:alertsFor(s,access)},company:{id:'team',sample:false},companies:[{id:'team',name:s.store.name}]};
  }
  const mustOwner=u=>{if(!u||u.role!=='owner') bad(403,'Only the owner can do this.');};
  const businessKeys=Object.keys(migrate(blank()));
  // Snapshot only the business workspace: never include authentication, invitations,
  // merchant configuration, session state, or the host database itself.
  const dataBackup=s=>Object.fromEntries(businessKeys.map(key=>[key,s[key]]));
  const allow=(u,type,payload)=>{
    if(u.role==='owner')return;
    const a=accessOf(u), permission={sale:'sell',product:'products',archive:'products',stock:'stock'}[type];
    if(!permission||!a.flags.includes(permission))bad(403,'This action is unavailable for your role.');
    if(type==='product'&&!a.flags.includes('stock')&&!payload.id&&Number(payload.stock||0)!==0)bad(403,'Only staff with stock access can enter opening stock.');
  };
  const customers=createCustomerImport();
  const catalogue=setupCatalogueImport({allow,accessOf,read,save,valid,inTx,get,run,snapshot});
  const headers={
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow',
    'Permissions-Policy':'camera=(self), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    ...(tls?{'Strict-Transport-Security':'max-age=86400'}:{})
  };
  const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));};
  async function body(req,max){
    if((req.headers['content-type']||'').split(';')[0]!=='application/json') bad(415,'Expected a JSON request.');
    if(Number(req.headers['content-length'])>max){req.resume();bad(413,'Request is too large.');}
    const chunks=[]; let bytes=0;
    // Do not destroy the socket on size failure; that can hide the error from the client.
    for await(const c of req.iterator({destroyOnReturn:false})){bytes+=c.length;if(bytes>max){req.resume();bad(413,'Request is too large.');}chunks.push(c);}
    try{const raw=Buffer.concat(chunks).toString(),v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v)) throw Error();return [v,raw];}catch{bad(400,'Invalid request body.');}
  }
  async function handle(req,res) {
    for(const [k,v] of Object.entries(headers)) res.setHeader(k,v);
    try{
      if(req.headers.host!==url.host || !req.url?.startsWith('/') || req.url.startsWith('//')) bad(421,'Open ShopX using its configured address.');
      const p=new URL(req.url,origin).pathname, method=req.method, ip=req.socket.remoteAddress||'local';
      throttleTraffic(ip,res);
      if(method!=='GET'&&method!=='POST') bad(405,'Method not supported.');
      if(method==='POST'&&req.headers.origin!==origin) bad(403,'Open ShopX directly to submit changes.');
      if(method==='GET'&&p==='/') {
        const html=readFileSync(join(assets,'index.html'),'utf8').replace('<head>','<head><meta name="shopx-mode" content="team">').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'');
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html); return;
      }
      if(method==='GET'&&/^\/[a-zA-Z0-9-]+\.(mjs|css|png|wasm|webmanifest|txt)$/.test(p)){
        let file;try{file=readFileSync(join(assets,p.slice(1)));}catch{bad(404,'Not found.');}
        res.writeHead(200,{'Content-Type':contentTypes[p.split('.').at(-1)]}).end(file);return;
      }
      if(p==='/api/auth/status'&&method==='GET') return json(res,200,{initialized:initialized(),signedIn:!!userOf(req)});
      if(method==='POST'&&['/api/auth/setup','/api/auth/join','/api/auth/login'].includes(p)){
        const [v]=await body(req,8192), address=emailOf(v.email);
        throttle(ip,address);
        if(!address||!passwordOk(v.password)) bad(400,'Enter a valid email and a password of 12–256 bytes.');
        if(p==='/api/auth/login'){
          const user=get('SELECT * FROM users WHERE email=? AND active=1',address);
          const legacy=!!user&&!user.password.startsWith('scrypt-v2:');
          const salt=user?.password.split(':')[legacy?0:1]||saltDummy;
          const candidate=await derive(v.password,salt,legacy);
          if(!user||!match(candidate,user.password)) bad(401,'Email or password is incorrect.');
          const replacement=legacy?await derive(v.password):null;
          inTx(()=>{
            const current=get('SELECT password FROM users WHERE id=? AND active=1',user.id);
            if(!current||!match(current.password,user.password))bad(401,'Email or password is incorrect.');
            if(replacement)run('UPDATE users SET password=? WHERE id=?',replacement,user.id);
            session(user.id,res,req);
          });
          authTries.delete('address:'+hash(address));
          return json(res,200,{ok:true});
        }
        if(!tokenValid(v.code)) bad(400,'Enter the complete setup or invitation code.');
        const setup=p==='/api/auth/setup';
        if(setup&&(initialized()||!match(v.code,setupCode))) bad(403,'Setup is not available with that code.');
        const invite=()=>get('SELECT email FROM invites WHERE digest=? AND expires>?',hash(v.code),Date.now())?.email;
        if(!setup&&invite()!==address) bad(403,'This invite is invalid, expired, or for a different email.');
        const name=text(v.company,90);
        if(setup&&!name) bad(400,'Enter the company name.');
        const password=await derive(v.password);
        const user=inTx(()=>{
          if(setup){
            if(initialized()) bad(409,'An owner already set up this server.');
            run('INSERT INTO workspace VALUES (1,?)',JSON.stringify(empty(name)));
            const id=randomUUID();run("INSERT INTO users(id,email,password,role) VALUES (?,?,?,'owner')",id,address,password);return id;
          }
          if(invite()!==address) bad(403,'This invite is invalid, expired, or already used.');
          const existing=get('SELECT id,active FROM users WHERE email=?',address);
          if(existing?.active) bad(409,'This user has already joined. Sign in instead.');
          const role=get('SELECT role FROM invite_roles WHERE email=?',address)?.role||'counter';
          run('DELETE FROM invites WHERE digest=?',hash(v.code));
          if(existing){
            run('DELETE FROM sessions WHERE user=?',existing.id);
            run('UPDATE users SET password=?,active=1 WHERE id=?',password,existing.id);assignRole(existing.id,role);return existing.id;
          }
          const id=randomUUID();run("INSERT INTO users(id,email,password,role) VALUES (?,?,?,'cashier')",id,address,password);assignRole(id,role);return id;
        });
        session(user,res,req);return json(res,200,{ok:true});
      }
      if(method==='POST'&&p==='/api/auth/logout'){
        await body(req,1024);const old=getCookie(req);if(tokenValid(old))run('DELETE FROM sessions WHERE digest=?',hash(old));
        res.setHeader('Set-Cookie',cookie('',0));return json(res,200,{ok:true});
      }
      const user=userOf(req);
      if(!user) bad(401,'Sign in to your ShopX team.');
      if(method==='GET'&&p==='/api/workspace') return json(res,200,snapshot(read(),user));
      if(method==='GET'&&p==='/api/team/backup-version'){
        mustOwner(user);
        // Bind an open folder to this login. The marker is not a credential
        // and is never included in the encrypted business snapshot.
        return json(res,200,{workspace:dataBackup(read()),scope:hash('folder-v1:'+getCookie(req))});
      }
      if(method==='GET'&&p==='/api/team/backup'){mustOwner(user);return json(res,200,{workspace:dataBackup(read())});}
      if(method==='GET'&&p==='/api/team/customers/template'){
        mustOwner(user);
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="shopx-new-customers-template.csv"'}).end(CUSTOMER_TEMPLATE);
        return;
      }
      if(method==='GET'&&p==='/api/team/catalogue/template') {
        const csv=catalogue.template(user);
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="shopx-new-products-template.csv"'}).end(csv);
        return;
      }
      if(method==='GET'&&p==='/api/team/sales-transfer'){mustOwner(user);return json(res,200,exportSales(read()));}
      if(method==='GET'&&p==='/api/team/upi-profile'){mustOwner(user);return json(res,200,upi.profile());}
      if(method==='GET'&&p==='/api/team/staff'){
        mustOwner(user); const now=Date.now();
        return json(res,200,{roles:roles(),
          staff:all("SELECT u.id,u.email,u.active,COALESCE(r.role,'counter') AS role FROM users u LEFT JOIN staff_roles r ON r.user=u.id WHERE u.role='cashier' ORDER BY u.email"),
          invites:all("SELECT i.email,i.expires,COALESCE(r.role,'counter') AS role FROM invites i LEFT JOIN invite_roles r ON r.email=i.email WHERE i.expires>? ORDER BY i.email",now)});
      }
      if(method!=='POST') bad(404,'Not found.');
      if(p==='/api/team/import'||p.startsWith('/api/team/sales-transfer/'))mustOwner(user);
      const [v,raw]=await body(req,p==='/api/team/import'?20_100_000:1_000_000);
      if(!userOf(req)) bad(401,'Sign in to your ShopX team.');
      if(p==='/api/team/sales-transfer/preview'){
        return json(res,200,salesTransfer(read(),user,accessOf(user),v,false));
      }
      if(p==='/api/team/sales-transfer/confirm'){
        const result=inTx(()=>{
          const s=read(),out=salesTransfer(s,user,accessOf(user),v,true);
          if(out.added.length){
            s.rev++;valid(s);save(s);
            for(const bill of out.added)run('INSERT INTO receipts VALUES (?,?)',bill.id,user.id);
          }
          return out;
        });
        return json(res,200,result);
      }
      if(p==='/api/team/alert-settings'){
        mustOwner(user);
        let maximum,opening;try{maximum=toCents(v.maximum);opening=toCents(v.opening);}catch{bad(400,'Enter nonnegative rupee amounts with up to two decimal places.');}
        run('INSERT INTO team_alert_settings VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET maximum=excluded.maximum,opening=excluded.opening',maximum,opening);
        return json(res,200,{ok:true});
      }
      if(p==='/api/team/role'){
        mustOwner(user);
        const name=text(v.name,60),permissions=cleanTeamPermissions(v.permissions),existing=roleRow(v.id);
        if(Array.isArray(v.permissions)&&v.permissions.includes('financeRead')&&!permissions.length)
          bad(400,'Read-only books cannot include point of sale, product editing or stock movements.');
        if(!name||!permissions.length)bad(400,'Enter a role name and select at least one permission.');
        if(v.id&&(!existing||existing.template))bad(403,'Create a custom role instead of changing a template.');
        if(get('SELECT 1 FROM team_roles WHERE name=? AND id<>?',name,v.id||''))bad(409,'A role already uses that name.');
        if(existing)run('UPDATE team_roles SET name=?,permissions=? WHERE id=?',name,JSON.stringify(permissions),existing.id);
        else run('INSERT INTO team_roles VALUES (?,?,?,0)',randomUUID(),name,JSON.stringify(permissions));
        return json(res,200,{ok:true});
      }
      if(p==='/api/team/role-delete'){
        mustOwner(user);
        const r=roleRow(v.id);
        if(!r||r.template)bad(403,'Default templates cannot be deleted.');
        const active=get('SELECT 1 FROM staff_roles r JOIN users u ON u.id=r.user WHERE r.role=? AND u.active=1',r.id);
        const invited=get('SELECT 1 FROM invite_roles r JOIN invites i ON i.email=r.email WHERE r.role=? AND i.expires>?',r.id,Date.now());
        if(active||invited)bad(409,'Reassign active staff and revoke pending invitations before deleting this role.');
        inTx(()=>{
          run('DELETE FROM staff_roles WHERE role=?',r.id);
          run('DELETE FROM invites WHERE email IN (SELECT email FROM invite_roles WHERE role=?)',r.id);
          run('DELETE FROM team_roles WHERE id=?',r.id);
        });
        return json(res,200,{ok:true});
      }
      if(p==='/api/team/staff-role'){
        mustOwner(user);
        const r=roleRow(v.role),staff=get("SELECT id FROM users WHERE email=? AND role='cashier' AND active=1",emailOf(v.email));
        if(!r||!staff)bad(404,'Choose an active staff member and a valid role.');
        assignRole(staff.id,r.id);return json(res,200,{ok:true});
      }
      if(p==='/api/team/upi-profile'){mustOwner(user);return json(res,200,inTx(()=>upi.setProfile(v)));}
      if(p==='/api/team/upi-quote')return json(res,200,inTx(()=>upi.quote(read(),user,accessOf(user),v)));
      if(p==='/api/team/invite'){
        mustOwner(user);
        const address=emailOf(v.email);if(!address) bad(400,'Enter a valid staff email.');
        if(get('SELECT 1 FROM users WHERE email=? AND active=1',address)) bad(409,'That email already has access.');
        const role=roleRow(v.role??'counter');if(!role)bad(400,'Choose a valid staff role.');
        const raw=token(); const expires=Date.now()+day;
        run('DELETE FROM invites WHERE expires<=?',Date.now());
        if(!get('SELECT 1 FROM invites WHERE email=?',address)&&get('SELECT count(*) AS n FROM invites').n>=100) bad(409,'Revoke a pending invite before adding another.');
        inTx(()=>{
          run('INSERT INTO invites VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET digest=excluded.digest,expires=excluded.expires',hash(raw),address,expires);
          run('INSERT INTO invite_roles VALUES (?,?) ON CONFLICT(email) DO UPDATE SET role=excluded.role',address,role.id);
        });
        return json(res,200,{link:origin+'/#join='+raw,expires});
      }
      if(p==='/api/team/revoke'){
        mustOwner(user);const address=emailOf(v.email);
        if(!address||address===user.email) bad(400,'Select a staff email.');
        inTx(()=>{
          run('DELETE FROM invites WHERE email=?',address);
          const staff=get("SELECT id FROM users WHERE email=? AND role='cashier'",address);
          if(staff){run('UPDATE users SET active=0 WHERE id=?',staff.id);run('DELETE FROM sessions WHERE user=?',staff.id);}
        });
        return json(res,200,{ok:true});
      }
      if(p==='/api/team/import'){
        mustOwner(user);
        const restored=inTx(()=>{
          const current=read();
          if(current.rev!==0||get('SELECT 1 FROM receipts LIMIT 1'))
            bad(409,'Restore a backup only before entering any shared-company records.');
          const next=dataBackup(valid(migrate(structuredClone(v.workspace))));
          if(next.demo||next.invoices.some(b=>b.demo)) bad(422,'Choose a backup from a real company.');
          saleReferences(next);
          next.rev=current.rev+1;
          next.members=[];
          save(next);
          return snapshot(next,user);
        });
        return json(res,200,restored);
      }
      if(p==='/api/query'){
        mustOwner(user);const s=read(),access=accessOf(user);
        if(v.query==='verify')return json(res,200,{result:publicCheck(s,v)});
        if(v.query==='bank-candidates')return json(res,200,{result:candidates(s,access,v.id)});
        if(v.query==='bank-preview')return json(res,200,{result:{added:apply(s,'bank-import',{text:v.text},access,user).result}});
        if(v.query==='whatsapp')return json(res,200,{result:commandReply(s,access,v.command)});
        bad(404,'Unknown workspace query.');
      }
      if(p==='/api/team/physical-count/preview'){
        mustOwner(user);
        return json(res,200,physicalCount.preview(read(),user,v));
      }
      if(p==='/api/team/customers/preview'){
        mustOwner(user);
        return json(res,200,customers.preview(read(),user,v));
      }
      if(p==='/api/team/catalogue/preview')return json(res,200,catalogue.preview(user,v));
      if(p==='/api/team/catalogue/import')return json(res,200,catalogue.commit(user,v));
      if(p==='/api/commands'){
        if(typeof v.type!=='string'||!v.payload||typeof v.payload!=='object'||Array.isArray(v.payload)||!Number.isSafeInteger(v.rev)||v.rev<0||typeof v.key!=='string'||!/^[a-f0-9]{24}$/.test(v.key)) bad(400,'Invalid command.');
        allow(user,v.type,v.payload);
        if(['role','member','revoke','restore'].includes(v.type)) bad(403,'Manage invitations and backups in Team settings.');
        if(user.role==='cashier'&&(v.payload.discountAmount||v.payload.discountPercent||v.payload.partyId||v.payload.orderId||v.payload.centre||v.payload.method==='On account')) bad(403,'Cashier sales must be paid, with no discounts or linked accounts.');
        const answer=inTx(()=>{
          const s=read(), known=get('SELECT * FROM retries WHERE user=? AND key=?',user.id,v.key);
          const fingerprint=hash(raw);
          if(known){if(known.fingerprint!==fingerprint) bad(409,'This action reference has already been used.');return {...snapshot(s,user),result:JSON.parse(known.result)};}
          const charge=v.type==='sale'?upi.validateSale(s,user,v.payload):null;
          if(!charge&&s.rev!==v.rev) bad(409,'The company changed on another device. Refresh, then review before retrying.');
          const {next,result=null}=v.type==='physical-count'
            ?physicalCount.commit(s,user,v.payload)
            :v.type==='customer-import'?customers.commit(s,user,v.payload)
            :apply(s,v.type,v.payload,accessOf(user),user);
          upi.recordSale(next,result,charge);
          next.rev=s.rev+1;valid(next);save(next);
          if(v.type==='sale')run('INSERT INTO receipts VALUES (?,?)',result,user.id);
          run('DELETE FROM retries WHERE created<?',Date.now()-7*day);
          run('INSERT INTO retries VALUES (?,?,?,?,?)',user.id,v.key,fingerprint,JSON.stringify(result),Date.now());
          return {...snapshot(next,user),result};
        });
        return json(res,200,answer);
      }
      bad(404,'Not found.');
    }catch(error) {
      if(res.headersSent){res.destroy();return;}
      if(error instanceof LegacyIdentityError)return json(res,422,{error:error.message});
      const status=error instanceof AppError?error.status:error?.code?.startsWith?.('ERR_SQLITE')?500:422;
      const message=status===500?'ShopX could not access its database.':status===422&&!(error instanceof AppError)?'ShopX rejected the data. Verify that values and backup format are valid.':error.message;
      json(res,status,{error:message});
    }
  }
  const server=tls?https(tls,handle):http(handle);
  server.requestTimeout=30_000;server.headersTimeout=10_000;server.maxHeadersCount=48;
  server.on('close',()=>db.close());
  return {server, initialized,setupCode};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    const {launch}=await import('./launch.mjs');
    await launch(createTeam);
  } catch(error) {
    console.error('ShopX Team: '+error.message);
    process.exitCode=1;
  }
}
