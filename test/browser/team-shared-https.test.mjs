/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createTeam} from '../../team/server.mjs';

const password='ShopX browser fixture only';
const fixtureEmail=name=>name+'@example.test';
const heading=(page,name)=>page.getByRole('heading',{name,exact:true}).waitFor();
const input=(page,name,value)=>page.getByLabel(name,{exact:true}).fill(value);
const button=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const link=(page,name)=>page.getByRole('link',{name,exact:true}).click();

async function browserTrust(root){
  // Use one short-lived CA in a disposable Chromium home, never the system trust store.
  const home=join(root,'browser-home'), nss=join(home,'.pki','nssdb');
  await mkdir(nss,{recursive:true,mode:0o700});
  const caKey=join(root,'ca.key'), ca=join(root,'ca.pem'), key=join(root,'server.key'),
    csr=join(root,'server.csr'), cert=join(root,'server.pem');
  const run=(name,args,options={})=>execFileSync(name,args,{cwd:root,stdio:'pipe',...options});
  run('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=ShopX CI local root',
    '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout',caKey,'-out',ca]);
  run('openssl',['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-keyout',key,'-out',csr]);
  const extension=join(root,'leaf.cnf');
  await writeFile(extension,'subjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n');
  run('openssl',['x509','-req','-in',csr,'-CA',ca,'-CAkey',caKey,'-CAcreateserial','-days','1',
    '-out',cert,'-extfile',extension]);
  run('certutil',['-N','--empty-password','-d','sql:'+nss]);
  run('certutil',['-A','-d','sql:'+nss,'-t','C,,','-n','ShopX CI local root','-i',ca]);
  // Keep browser profiles and any certificate support files isolated as well.
  return {tls:{key:await readFile(key),cert:await readFile(cert),minVersion:'TLSv1.2'},
    env:{...process.env,HOME:home,XDG_CONFIG_HOME:join(home,'.config'),XDG_DATA_HOME:join(home,'.local','share')}};
}

test('two independent mobile contexts share one trusted HTTPS company across server restart',
  {timeout:80000,skip:process.platform!=='linux'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shopx-shared-https-'));
  let app,browser;
  const stop=async()=>{if(app?.server.listening)await new Promise(resolve=>app.server.close(resolve));};
  t.after(async()=>{await browser?.close();await stop();await rm(dir,{recursive:true,force:true});});
  const {tls,env}=await browserTrust(dir);
  const pick=createServer().listen(0,'127.0.0.1');
  await once(pick,'listening');
  const port=pick.address().port;
  await new Promise(resolve=>pick.close(resolve));
  const origin='https://127.0.0.1:'+port;
  async function start(){
    app=createTeam({directory:join(dir,'data'),origin,tls});
    app.server.listen(port,'127.0.0.1');
    await once(app.server,'listening');
  }
  await start();
  browser=await chromium.launch({headless:true,env,
    ...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const owner=await browser.newContext({viewport:{width:1280,height:844}});
  const mobile={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const first=await browser.newContext(mobile),second=await browser.newContext(mobile);
  const [office,phoneA,phoneB]=await Promise.all([owner.newPage(),first.newPage(),second.newPage()]);
  const errors=[];
  for(const p of [office,phoneA,phoneB]){
    p.setDefaultTimeout(9000);
    p.on('pageerror',e=>errors.push(e.message));
  }

  await office.goto(origin);
  await heading(office,'Set up your company');
  await input(office,'Company name','Shared HTTPS Fixture');
  await input(office,'Setup code',app.setupCode);
  await input(office,'Email',fixtureEmail('owner'));
  await input(office,'Password',password);
  await button(office,'Set up your company');
  await heading(office,'Working desk');
  await link(office,'Inventory');
  await button(office,'Add product');
  const edit=office.getByRole('dialog');
  await input(edit,'Product name','Shared tea');
  await input(edit,'SKU','HTTPS-TEA');
  await input(edit,'Unit price (₹)','19.95');
  await input(edit,'Opening stock','2');
  await input(edit,'Opening unit cost (₹)','7.50');
  await button(edit,'Add product');
  await office.getByText('Shared tea',{exact:true}).waitFor();
  await link(office,'Settings');

  async function joinStaff(page,name){
    await page.goto(origin);
    await heading(page,'Sign in to ShopX');
    assert.equal(await page.getByRole('button',{name:'Set up your company',exact:true}).count(),0);
    await button(office,'Manage staff');
    const staff=office.getByRole('dialog');
    await input(staff,'Staff email',fixtureEmail(name));
    await button(staff,'Create invite');
    const url=await staff.getByLabel('Invitation link',{exact:true}).inputValue();
    assert.equal(new URL(url).origin,origin);
    await button(staff,'Close dialog');
    await page.goto(url);
    await heading(page,'Join your ShopX team');
    assert.equal(new URL(page.url()).hash,'');
    await input(page,'Email',fixtureEmail(name));
    await input(page,'Password',password);
    await button(page,'Join your ShopX team');
    await heading(page,'Point of sale');
    assert.equal(await page.getByRole('link',{name:'Reports',exact:true}).count(),0);
  }

  await joinStaff(phoneA,'cashier-a');
  await joinStaff(phoneB,'cashier-b');
  const cookies=await Promise.all([owner,first,second].map(async context=>
    (await context.cookies(origin)).find(cookie=>cookie.name==='__Host-shopx')));
  for(const cookie of cookies)assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Strict'&&cookie.path==='/');
  assert.equal(new Set(cookies.map(cookie=>cookie.value)).size,3,'The three clients need separate sessions');

  async function sell(page,number){
    await page.getByRole('button',{name:/Shared tea/}).click();
    await button(page,'Issue receipt');
    await heading(page,'Receipt '+number);
    assert.match(await page.getByRole('dialog').innerText(),/₹19\.95/);
    await button(page,'Close dialog');
  }
  await sell(phoneA,'SX-00001');
  await phoneB.reload();
  await heading(phoneB,'Point of sale');
  await sell(phoneB,'SX-00002');

  await stop();
  await start();
  await office.goto(origin+'/#overview');
  await office.reload();
  await heading(office,'Working desk');
  assert.match(await office.locator('#content').innerText(),/₹39\.90/);
  const shared=await office.evaluate(async()=>await (await fetch('/api/workspace')).json());
  assert.equal(shared.workspace.products.find(p=>p.sku==='HTTPS-TEA')?.stock,0);
  assert.equal(shared.workspace.invoices.length,2);

  // New connection still gets staff sign-in, never a new company.
  const later=await browser.newContext(mobile), fresh=await later.newPage();
  await fresh.goto(origin);
  await heading(fresh,'Sign in to ShopX');
  await input(fresh,'Email',fixtureEmail('cashier-b'));
  await input(fresh,'Password',password);
  await button(fresh,'Sign in to ShopX');
  await heading(fresh,'Point of sale');
  await link(office,'Settings');
  await button(office,'Manage staff');
  const manage=office.getByRole('dialog');
  const cashierRecord=manage.getByRole('row').filter({hasText:fixtureEmail('cashier-b')});
  await button(cashierRecord,'Revoke');
  await button(manage,'Confirm revoke');
  await fresh.reload();
  await heading(fresh,'Sign in to ShopX');
  await phoneA.reload();
  await heading(phoneA,'Point of sale');
  assert.deepEqual(errors,[]);
});
