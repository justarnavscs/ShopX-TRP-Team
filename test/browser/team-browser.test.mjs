/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {chromium} from 'playwright';
import {createTeam} from '../../team/server.mjs';

const password='browser fixture password';
test('owner invites a mobile cashier; checkout updates the same inventory and revocation removes access', {timeout:45000}, async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'shopx-browser-test-'));
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({origin,directory:tmp});
  app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  let browser;
  t.after(async()=>{await browser?.close();await new Promise(r=>app.server.close(r));await rm(tmp,{recursive:true,force:true});});
  browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const owner=await browser.newContext({viewport:{width:1280,height:840}});
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const desktopPage=await owner.newPage(), mobilePage=await phone.newPage(), errors=[];
  await mobilePage.addInitScript(()=>{window.print=()=>{window.__shopxPrintPaper=document.body.dataset.shopxPaper;};});
  for(const p of [desktopPage,mobilePage]){
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>errors.push(e.message));
  }
  try {
  await desktopPage.goto(origin);
  for (const [width,height] of [[320,640],[768,1024],[1280,840]]) {
    await desktopPage.setViewportSize({width,height});
    await desktopPage.getByRole('button',{name:'Set up your company'}).waitFor();
    assert.ok(await desktopPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Setup overflow at '+width);
  }
  await desktopPage.getByLabel('Company name',{exact:true}).fill('Browser Fixture');
  await desktopPage.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
  await desktopPage.getByLabel('Email',{exact:true}).fill('owner@example.test');
  await desktopPage.getByLabel('Password',{exact:true}).fill(password);
  await desktopPage.getByRole('button',{name:'Set up your company'}).click();
  await desktopPage.getByRole('heading',{name:'Working desk'}).waitFor();
  await desktopPage.getByRole('link',{name:'Inventory',exact:true}).click();
  await desktopPage.locator('#navigation a[href="#overview"]').click();
  await desktopPage.getByRole('heading',{name:'Working desk'}).waitFor();
  await desktopPage.keyboard.press('/');
  const finder=desktopPage.getByRole('dialog');
  await finder.getByText('Recently opened',{exact:true}).waitFor();
  await finder.getByLabel('Screen or record').fill('Inventory');
  await desktopPage.keyboard.press('ArrowDown');
  assert.equal(await finder.getByRole('link',{name:'Inventory',exact:true}).evaluate(el=>el===document.activeElement),true);
  await desktopPage.keyboard.press('ArrowUp');
  assert.equal(await finder.getByLabel('Screen or record').evaluate(el=>el===document.activeElement),true);
  await desktopPage.keyboard.press('Enter');
  await desktopPage.waitForURL('**/#inventory');
  await desktopPage.getByRole('button',{name:'Add product',exact:true}).click();
  const edit=desktopPage.getByRole('dialog');
  await edit.getByLabel('Product name').fill('Test tea');
  await edit.getByLabel('SKU',{exact:true}).fill('TEA');
  await edit.getByLabel('Unit price (₹)',{exact:true}).fill('100');
  await edit.getByLabel('Opening stock',{exact:true}).fill('4');
  await edit.getByLabel('Opening unit cost (₹)',{exact:true}).fill('35.25');
  await edit.getByRole('button',{name:'Add product',exact:true}).click();
  await desktopPage.getByText('Test tea',{exact:true}).waitFor();
  await desktopPage.getByRole('link',{name:'Review valuation',exact:true}).click();
  await desktopPage.getByRole('heading',{name:'Stock reconciliation'}).waitFor();
  assert.match(await desktopPage.locator('.ledger-summary').innerText(),/₹141\.00 Dr/);
  await desktopPage.getByRole('button',{name:'TEA',exact:true}).click();
  await desktopPage.getByRole('heading',{name:'Posting · TEA'}).waitFor();
  await desktopPage.getByRole('button',{name:'Close dialog',exact:true}).click();
  await desktopPage.setViewportSize({width:390,height:844});
  assert.ok(await desktopPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await desktopPage.getByRole('button',{name:'Open Inventory ledger'}).click();
  await desktopPage.getByRole('heading',{name:'Ledger explorer'}).waitFor();
  assert.equal(await desktopPage.locator('form[data-form=ledger-filter] select[name=id]').inputValue(),'Inventory');
  await desktopPage.setViewportSize({width:1280,height:840});
  await desktopPage.getByRole('link',{name:'Settings',exact:true}).click();
  await desktopPage.getByRole('button',{name:'Merchant UPI ID',exact:true}).click();
  await desktopPage.getByLabel('Company UPI ID').fill('shopx-fixture@bank');
  await desktopPage.getByRole('button',{name:'Save UPI ID',exact:true}).click();
  await desktopPage.getByRole('dialog').waitFor({state:'hidden'});
  await desktopPage.getByRole('button',{name:'Manage staff',exact:true}).click();
  const invite=desktopPage.getByRole('dialog');
  await invite.getByLabel('Staff email',{exact:true}).fill('cashier@example.test');
  await invite.getByRole('button',{name:'Create invite'}).click();
  const link=await invite.getByLabel('Invitation link').inputValue();
  await mobilePage.goto(link);
  await mobilePage.getByLabel('Email',{exact:true}).fill('cashier@example.test');
  await mobilePage.getByLabel('Password',{exact:true}).fill(password);
  await mobilePage.getByRole('button',{name:'Join your ShopX team'}).click();
  await mobilePage.getByRole('heading',{name:'Point of sale'}).waitFor();
  assert.equal(await mobilePage.locator('a[href="#inventory-books"]').count(),0);
  await mobilePage.getByRole('button',{name:'Find a screen'}).click();
  const cashierFinder=mobilePage.getByRole('dialog');
  await cashierFinder.getByText('Recently opened',{exact:true}).waitFor();
  assert.equal(await cashierFinder.locator('a[href="#inventory-books"],a[href="#settings"]').count(),0);
  await cashierFinder.getByRole('button',{name:'Close dialog'}).click();
  await mobilePage.goto(origin+'/#inventory-books');
  await mobilePage.getByRole('heading',{name:'Module restricted'}).waitFor();
  assert.equal(await mobilePage.locator('.ledger-summary').count(),0);
  await mobilePage.goto(origin+'/#pos');
  await mobilePage.getByRole('heading',{name:'Point of sale'}).waitFor();
  // A mobile drawer is modal: Tab wraps, Escape returns focus, and
  // selecting the already active route closes it without a hashchange.
  const menu=mobilePage.getByRole('button',{name:'Toggle navigation'});
  await menu.click();
  assert.equal(await mobilePage.locator('#sidebar').getAttribute('aria-modal'),'true');
  assert.equal(await mobilePage.locator('#close-menu').evaluate(el=>el===document.activeElement),true,'Opening drawer must immediately move focus');
  assert.equal(await mobilePage.locator('.skip').evaluate(el=>el.inert),true);
  assert.equal(await mobilePage.locator('.workspace').evaluate(el=>el.inert),true);
  const focusables=()=>mobilePage.locator('#sidebar').evaluate(el=>[...el.querySelectorAll('a[href],button:not(:disabled)')].filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility==='visible').map(x=>x===document.activeElement));
  await mobilePage.locator('#sidebar a').first().focus();
  assert.equal((await focusables())[0],true,'First drawer item must accept focus during slide');
  await mobilePage.keyboard.press('Shift+Tab');
  assert.equal((await focusables()).at(-1),true);
  await mobilePage.keyboard.press('Tab');
  assert.equal((await focusables())[0],true);
  await mobilePage.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
  await menu.click();
  await mobilePage.locator('#navigation a[aria-current="page"]').click();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.equal(await mobilePage.locator('#content').evaluate(el=>el===document.activeElement),true);
  await mobilePage.getByRole('button',{name:/Test tea/}).click();
  for(const width of [320,390]){
    await mobilePage.setViewportSize({width,height:844});
    assert.ok(await mobilePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'POS overflow at '+width);
    const sizes=await mobilePage.locator('.quantity :is(button,input)').evaluateAll(els=>els.map(el=>[el.getBoundingClientRect().width,el.getBoundingClientRect().height]));
    assert.equal(sizes.length,3);
    assert.ok(sizes.every(([w,h])=>w>=44&&h>=44),'Quantity targets below 44px at '+width);
  }
  await mobilePage.getByRole('button',{name:'Issue receipt'}).click();
  await mobilePage.getByRole('heading',{name:'Receipt SX-00001',exact:true}).waitFor({timeout:7000});
  for(const paper of ['A4','A5']){
    await mobilePage.getByRole('button',{name:'Print '+paper,exact:true}).click();
    assert.equal(await mobilePage.evaluate(()=>window.__shopxPrintPaper),paper.toLowerCase());
    await mobilePage.emulateMedia({media:'print'});
    assert.equal(await mobilePage.locator('.paper-receipt').isVisible(),true);
    assert.match(await mobilePage.locator('.paper-receipt').innerText(),/Test tea[\s\S]*₹100\.00/);
    if (true) {
      const pdf=await mobilePage.pdf({preferCSSPageSize:true});
      const box=pdf.toString('latin1').match(/\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]/);
      const [w,h]=paper==='A4'?[595,842]:[420,595];
      assert.ok(box&&Math.abs(Number(box[1])-w)<2&&Math.abs(Number(box[2])-h)<2,'Wrong PDF paper size for '+paper);
    }
    await mobilePage.emulateMedia({media:'screen'});
  }
  await mobilePage.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert.equal(await mobilePage.evaluate(()=>document.body.dataset.shopxPaper),undefined);
  await mobilePage.getByRole('button',{name:'Close dialog',exact:true}).click();
  await mobilePage.getByRole('button',{name:/Test tea/}).click();
  await mobilePage.locator('form[data-form=bill] select[name=method]').selectOption('UPI');
  await mobilePage.getByRole('button',{name:'Show UPI QR',exact:true}).click();
  await mobilePage.getByRole('img',{name:/Scan for a UPI request/}).waitFor({timeout:7000});
  const before=await owner.request.get(origin+'/api/workspace');
  assert.equal((await before.json()).workspace.products[0].stock,3);
  await mobilePage.getByLabel('Bank UPI transaction reference').fill('123456789012');
  await mobilePage.getByLabel('I verified the exact payment in the merchant account.').check();
  await mobilePage.getByRole('button',{name:'Confirm and issue receipt'}).click();
  await mobilePage.getByRole('heading',{name:'Receipt SX-00002',exact:true}).waitFor({timeout:7000});
  assert.equal(await mobilePage.getByRole('link',{name:'Reports',exact:true}).count(),0);
  assert.ok(await mobilePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const data=await owner.request.get(origin+'/api/workspace');
  assert.equal((await data.json()).workspace.products[0].stock,2);
  await invite.getByRole('button',{name:'Back to staff'}).click();
  await invite.getByRole('button',{name:'Revoke',exact:true}).click();
  await invite.getByRole('button',{name:'Confirm revoke',exact:true}).click();
  await invite.getByText('Revoked',{exact:true}).waitFor();
  await mobilePage.reload();
  await mobilePage.getByRole('heading',{name:'Sign in to ShopX'}).waitFor();
  await desktopPage.getByRole('button',{name:'Close dialog',exact:true}).click();
  await desktopPage.getByRole('link',{name:'Accounting',exact:true}).click();
  const sale=desktopPage.getByRole('dialog');
  const transfer=desktopPage.getByRole('button',{name:'Sales transfer',exact:true});
  await transfer.click();
  const {template,date}=await (await owner.request.get(origin+'/api/team/sales-transfer')).json();
  await sale.locator('input[type=file]').setInputFiles({name:'walk-ins.csv',mimeType:'text/csv',
    buffer:Buffer.from(template+'COUNTER-B-1,'+date+',Cash,TEA,1,100,0,100')});
  await sale.getByRole('button',{name:'Preview sales'}).click();
  await sale.getByText(/1 new bill/).waitFor();
  assert.equal((await (await owner.request.get(origin+'/api/workspace')).json()).workspace.products[0].stock,2);
  await sale.getByRole('checkbox').check();
  await sale.getByRole('button',{name:'Post paid sales'}).click();
  await sale.waitFor({state:'hidden'});
  assert.equal((await (await owner.request.get(origin+'/api/workspace')).json()).workspace.products[0].stock,1);
  await transfer.click();
  const download=desktopPage.waitForEvent('download');
  await sale.getByRole('button',{name:/Download sales 1/}).click();
  await sale.locator('input[type=file]').setInputFiles(await (await download).path());
  await sale.getByRole('button',{name:'Preview sales'}).click();
  await sale.getByText(/0 new bills .*2 already recorded/).waitFor();
  assert.equal(await sale.getByRole('button',{name:'Post paid sales'}).count(),0);
  assert.deepEqual(errors,[]);
  }catch(error){
    // This run uses synthetic fixtures only. Keep failure summaries short.
    const headings=await Promise.all([desktopPage,mobilePage].map(async p=>(await p.locator('h1,h2,[role=alert]').allTextContents()).slice(0,8)));
    throw new Error(JSON.stringify({ui:headings,errors}),{cause:error});
  }
});

test('owner can recover an encrypted backup into an empty Team host; wrong passphrase does not change it',{timeout:45000},async t=>{
  const roots=[],servers=[];
  const browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  t.after(async()=>{
    await browser.close();
    await Promise.all(servers.map(server=>new Promise(r=>server.close(r))));
    await Promise.all(roots.map(dir=>rm(dir,{recursive:true,force:true})));
  });
  async function setup(name,email){
    const dir=await mkdtemp(join(tmpdir(),'shopx-backup-browser-'));roots.push(dir);
    const picker=createServer().listen(0,'127.0.0.1');await once(picker,'listening');
    const port=picker.address().port;await new Promise(r=>picker.close(r));
    const origin='http://127.0.0.1:'+port;
    const app=createTeam({origin,directory:dir});
    app.server.listen(port,'127.0.0.1');await once(app.server,'listening');servers.push(app.server);
    const c=await browser.newContext({acceptDownloads:true});const p=await c.newPage();
    p.setDefaultTimeout(6500);
    await p.goto(origin);
    await p.getByLabel('Company name',{exact:true}).fill(name);
    await p.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
    await p.getByLabel('Email',{exact:true}).fill(email);
    await p.getByLabel('Password',{exact:true}).fill('backup browser fixture');
    await p.getByRole('button',{name:'Set up your company'}).click();
    await p.getByRole('link',{name:'Settings',exact:true}).waitFor();
    assert.equal((await c.request.get(origin+'/api/workspace')).status(),200);
    return {origin,c,p};
  }
  const old=await setup('Source Fixture','source@example.test');
  const response=await old.c.request.post(old.origin+'/api/commands',{
    headers:{Origin:old.origin},
    data:{key:'d'.repeat(24),type:'product',rev:0,payload:{sku:'BACKUP',name:'Backup product',price:'10',tax:'0',stock:'8',cost:'5',reorder:'1'}}});
  assert.equal(response.status(),200,await response.text());
  await old.p.getByRole('link',{name:'Settings',exact:true}).click();
  // The Drive option is instructions only; encryption and download are local.
  const backupPass='backup passphrase fixture only';
  const transmitted=[];
  old.p.on('request',r=>transmitted.push([r.url(),r.postData()||'']));
  await old.p.getByRole('button',{name:'Google Drive option',exact:true}).click();
  await old.p.getByText(/upload only the encrypted JSON file/).waitFor();
  await old.p.getByRole('button',{name:'Create encrypted backup',exact:true}).click();
  await old.p.getByLabel('Backup passphrase',{exact:true}).fill(backupPass);
  await old.p.getByLabel('Confirm passphrase',{exact:true}).fill(backupPass);
  const [download]=await Promise.all([old.p.waitForEvent('download'),old.p.getByRole('button',{name:'Download encrypted backup',exact:true}).click()]);
  assert.match(download.suggestedFilename(),/^shopx-team-encrypted-.*[.]json$/);
  const sealed=await readFile(await download.path(),'utf8');
  assert.equal(JSON.parse(sealed).format,'shopx-drive-backup-v1');
  assert.doesNotMatch(sealed,/Source Fixture|Backup product|source@example/);
  assert.ok(!transmitted.some(([url,body])=>!url.startsWith(old.origin)||body.includes(backupPass)));
  const destination=await setup('Recovery Fixture','recovery@example.test');
  const restoreRequests=[];
  destination.p.on('request',r=>restoreRequests.push([r.url(),r.postData()||'']));
  await destination.p.getByRole('link',{name:'Settings',exact:true}).click();
  await destination.p.locator('input[type=file][name=backup]').setInputFiles(await download.path());
  await destination.p.getByRole('button',{name:'Review backup',exact:true}).click();
  await destination.p.getByRole('heading',{name:'Unlock company backup'}).waitFor();
  await destination.p.getByLabel('Backup passphrase',{exact:true}).fill('wrong password fixture');
  await destination.p.getByRole('button',{name:'Unlock and review'}).click();
  await destination.p.getByText('The passphrase is incorrect or the backup has been changed.',{exact:true}).waitFor();
  assert.ok(!restoreRequests.some(([url])=>url.includes('/api/team/import')));
  const beforeUnlock=(await (await destination.c.request.get(destination.origin+'/api/workspace')).json()).workspace;
  assert.equal(beforeUnlock.rev,0);
  assert.equal(beforeUnlock.store.name,'Recovery Fixture');
  await destination.p.getByLabel('Backup passphrase',{exact:true}).fill(backupPass);
  await destination.p.getByRole('button',{name:'Unlock and review'}).click();
  await destination.p.getByRole('heading',{name:'Load company backup',exact:true}).waitFor({timeout:6000}).catch(async error=>{throw Error(await destination.p.locator('[data-error]').allTextContents(),{cause:error});});
  assert.match(await destination.p.getByRole('dialog').innerText(),/Source Fixture · 1 products · 0 receipts · 1 journal entries/);
  const preview=(await (await destination.c.request.get(destination.origin+'/api/workspace')).json()).workspace;
  assert.equal(preview.store.name,'Recovery Fixture');
  assert.equal(preview.products.length,0);
  await destination.p.getByRole('button',{name:'Import this backup',exact:true}).click();
  await destination.p.getByText('Company backup loaded.',{exact:true}).waitFor();
  const restored=(await (await destination.c.request.get(destination.origin+'/api/workspace')).json()).workspace;
  assert.equal(restored.store.name,'Source Fixture');
  assert.equal(restored.products[0].stock,8);
  assert.equal(restored.journal.length,1);
  assert.equal((await destination.c.request.get(destination.origin+'/api/team/staff')).status(),200);
  assert.ok(!restoreRequests.some(([url,body])=>!url.startsWith(destination.origin)||body.includes(backupPass)||body.includes('wrong password fixture')));
  await destination.p.getByRole('link',{name:'Settings',exact:true}).click();
  assert.equal(await destination.p.getByRole('button',{name:'Review backup',exact:true}).count(),0);
  await old.p.getByText('Plain JSON export',{exact:true}).click();
  const [plain]=await Promise.all([old.p.waitForEvent('download'),old.p.getByRole('button',{name:'Download backup',exact:true}).click()]);
  assert.equal(JSON.parse(await readFile(await plain.path(),'utf8')).products[0].name,'Backup product');
});

test('owner can invite an Accountant; a phone can inspect trial balance, stock and ledger without edits',{timeout:45000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shopx-read-books-'));
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({origin,directory:dir});
  app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  let browser;
  t.after(async()=>{await browser?.close();await new Promise(r=>app.server.close(r));await rm(dir,{recursive:true,force:true});});
  browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const owner=await browser.newPage(), phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  for(const p of [owner,phone]){p.setDefaultTimeout(5500);p.on('pageerror',e=>errors.push(e.message));}
  const post=async(path,data)=>{
    const result=await owner.request.post(origin+path,{headers:{Origin:origin},data});
    assert.equal(result.status(),200,await result.text());
  };
  await post('/api/auth/setup',{code:app.setupCode,email:'owner@example.test',company:'Finance fixture',password});
  await post('/api/commands',{type:'product',key:'a'.repeat(24),rev:0,payload:{
    name:'Test tea',sku:'TEA',price:'100',tax:'0',reorder:'2',stock:'4',cost:'35.25'
  }});
  await post('/api/commands',{type:'save-ledger',key:'b'.repeat(24),rev:1,payload:{name:'Consulting',group:'Other income sources'}});
  await owner.goto(origin+'/#settings');
  await owner.getByRole('button',{name:'Manage staff'}).click();
  const dialog=owner.getByRole('dialog');
  await dialog.getByRole('button',{name:'Add custom role'}).click();
  await dialog.getByLabel('Role name').fill('Finance viewer');
  await dialog.getByLabel(/Read-only books:/).check();
  for(const k of ['sell','stock','products']){
    const check=dialog.locator('input[value="'+k+'"]');
    assert.equal(await check.isChecked(),false);
    assert.equal(await check.isDisabled(),true);
  }
  await dialog.getByRole('button',{name:'Save role'}).click();
  await dialog.getByText('Finance viewer',{exact:true}).last().waitFor();
  await dialog.getByLabel('Staff email',{exact:true}).fill('review@example.test');
  await dialog.locator('select[name=role]').selectOption({label:'Accountant'});
  await dialog.getByRole('button',{name:'Create invite'}).click();
  const link=await dialog.getByLabel('Invitation link').inputValue();
  await phone.goto(link);
  await phone.getByLabel('Email',{exact:true}).fill('review@example.test');
  await phone.getByLabel('Password',{exact:true}).fill(password);
  await phone.getByRole('button',{name:'Join your ShopX team'}).click();
  await phone.getByRole('heading',{name:'Trial balance'}).waitFor();
  assert.match(await phone.locator('#content').innerText(),/₹141\.00/);
  assert.equal(await phone.locator('a[href="#settings"],a[href="#pos"]:not([hidden]),a[href="#accounting"],[data-action="csv-financial"]').count(),0);
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await phone.goto(origin+'/#inventory-books');
  await phone.getByRole('heading',{name:'Stock reconciliation'}).waitFor();
  assert.equal(await phone.locator('#content a[href="#inventory"]').count(),0);
  await phone.getByRole('button',{name:'J-000001'}).click();
  await phone.getByRole('heading',{name:'Posting · J-000001'}).waitFor();
  await phone.getByRole('button',{name:'Close dialog'}).click();
  await phone.getByRole('button',{name:'Open Inventory ledger'}).click();
  await phone.getByRole('heading',{name:'Ledger explorer'}).waitFor();
  assert.match(await phone.locator('.ledger-summary').innerText(),/₹141\.00 Dr/);
  assert.equal(await phone.locator('[data-action="csv-ledger"]').count(),0);
  await phone.goto(origin+'/#chart');
  await phone.getByRole('button',{name:'Consulting',exact:true}).waitFor();
  assert.equal(await phone.locator('[data-action="new-group"],[data-action="edit-ledger"],[data-action="toggle-ledger"],[data-action="new-centre"],[data-action="new-ledger"]').count(),0);
  await phone.goto(origin+'/#settings');
  await phone.getByRole('heading',{name:'Module restricted'}).waitFor();
  assert.deepEqual(errors,[]);
});

test('owner folder backup checks overdue revisions when a visible tab resumes', {timeout:45000},async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-resume-test-'));
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({origin,directory});
  app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  let browser;
  t.after(async()=>{await browser?.close();await new Promise(r=>app.server.close(r));await rm(directory,{recursive:true,force:true});});
  browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const page=await browser.newPage();
  await page.addInitScript(()=>{
    const now=Date.now.bind(Date);
    let offset=0;
    Date.now=()=>now()+offset;
    window.advanceBackupClock=()=>{offset+=16*60*1000;};
    window.copies=[];
    window.showDirectoryPicker=async()=>({
      async getFileHandle(name,options){
        if(!options?.create)throw new DOMException('Missing','NotFoundError');
        let bytes;
        return {
          async createWritable(){return {async write(data){bytes=data;},async close(){window.copies.push(bytes);}};},
          async getFile(){return new Blob([bytes]);}
        };
      }
    });
  });
  await page.goto(origin);
  await page.getByLabel('Company name',{exact:true}).fill('Resume fixture');
  await page.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
  await page.getByLabel('Email',{exact:true}).fill('owner@example.test');
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Set up your company'}).click();
  await page.getByRole('heading',{name:'Working desk'}).waitFor();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Set up folder backups'}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Backup passphrase').fill('synthetic folder pass');
  await dialog.getByLabel('Confirm passphrase').fill('synthetic folder pass');
  await dialog.getByRole('button',{name:'Choose folder and start'}).click();
  await page.getByText(/Verified .*revision 0/).waitFor();
  await page.getByRole('link',{name:'Inventory',exact:true}).click();
  await page.getByRole('button',{name:'Add product',exact:true}).click();
  await dialog.getByLabel('Product name').fill('Resume cup');
  await dialog.getByLabel('SKU',{exact:true}).fill('CUP');
  await dialog.getByLabel('Unit price (₹)',{exact:true}).fill('25');
  await dialog.getByRole('button',{name:'Add product',exact:true}).click();
  await page.getByText('Resume cup',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.copies.length),1);
  await page.evaluate(()=>{window.advanceBackupClock();window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  await page.getByText(/Verified .*revision 1/).waitFor();
  assert.equal(await page.evaluate(()=>window.copies.length),2);
  await page.getByRole('button',{name:'Stop backups'}).click();
  await page.evaluate(()=>{window.advanceBackupClock();window.dispatchEvent(new Event('focus'));});
  assert.equal(await page.evaluate(()=>window.copies.length),2);
});

 test('keyboard-only journal creation and persisted register',{timeout:45000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'shopx-keyboard-voucher-'));
 const picker=createServer().listen(0,'127.0.0.1');await once(picker,'listening');const port=picker.address().port;await new Promise(r=>picker.close(r));
 const origin='http://127.0.0.1:'+port;const app=createTeam({origin,directory:dir});app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
 const browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});t.after(async()=>{await browser.close();await new Promise(r=>app.server.close(r));await rm(dir,{recursive:true,force:true});});
 const page=await browser.newPage({viewport:{width:1366,height:844}});page.setDefaultTimeout(10000);
 const setup=await page.request.post(origin+'/api/auth/setup',{headers:{Origin:origin},data:{code:app.setupCode,email:'keyboard@example.test',company:'Keyboard fixture',password}});assert.equal(setup.status(),200);
 await page.goto(origin);await page.getByRole('heading',{name:'Working desk'}).waitFor();

  const tabTo=async locator=>{
    await locator.waitFor();
    for(let i=0;i<90;i++){
      if(await locator.evaluate(e=>e===document.activeElement))return;
      await page.keyboard.press('Tab');
    }
    assert.fail('Cannot reach '+locator+' by keyboard');
  };
  const activate=async locator=>{await tabTo(locator);await page.keyboard.press('Enter');};
  const choose=async(locator,label)=>{
    await tabTo(locator);
    await page.keyboard.press('Home');
    for(let i=0;i<100;i++){
      if(await locator.evaluate((e,t)=>e.selectedOptions[0]?.text.trim()===t,label))return;
      await page.keyboard.press('ArrowDown');
    }
    assert.fail('Cannot reach ledger '+label+' by keyboard');
  };
  await activate(page.getByRole('link',{name:'Vouchers',exact:true}));
  await activate(page.getByRole('button',{name:'New voucher',exact:true}));
  const dialog=page.getByRole('dialog');
  const narration=dialog.getByLabel('Narration',{exact:true});
  await tabTo(narration);
  await page.keyboard.type('Keyboard funding fixture');
  const rows=dialog.locator('[data-voucher-line]');
  await choose(rows.nth(0).getByLabel('Ledger',{exact:true}),'Cash');
  await tabTo(rows.nth(0).getByLabel('Amount (₹)',{exact:true}));
  await page.keyboard.type('125.50');
  await choose(rows.nth(1).getByLabel('Ledger',{exact:true}),'Capital');
  await tabTo(rows.nth(1).getByLabel('Amount (₹)',{exact:true}));
  await page.keyboard.type('125.50');
  assert.match(await dialog.locator('#posting-check').innerText(),/125[.]50/);
  await activate(dialog.getByRole('button',{name:'Save voucher',exact:true}));
  await dialog.getByText(/Keyboard funding fixture/).waitFor();
  assert.match(await dialog.innerText(),/Cash[\s\S]*125[.]50[\s\S]*Capital[\s\S]*125[.]50/);
  await page.addInitScript(()=>{});
  await page.evaluate(()=>{window.print=()=>{window.__voucherPrint=true;};});
  await activate(dialog.getByRole('button',{name:'Print / save PDF',exact:true}));
  assert.equal(await page.evaluate(()=>window.__voucherPrint),true);
  await page.emulateMedia({media:'print'});
  assert.equal(await dialog.isVisible(),true);
  assert.match(await dialog.innerText(),/Keyboard funding fixture/);
  await page.emulateMedia({media:'screen'});
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByText('Keyboard funding fixture',{exact:true}).waitFor();

});
