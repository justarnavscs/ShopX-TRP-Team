/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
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
  for(const p of [desktopPage,mobilePage]){
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>errors.push(e.message));
  }
  try {
  await desktopPage.goto(origin);
  await desktopPage.getByLabel('Company name',{exact:true}).fill('Browser Fixture');
  await desktopPage.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
  await desktopPage.getByLabel('Email',{exact:true}).fill('owner@example.test');
  await desktopPage.getByLabel('Password',{exact:true}).fill(password);
  await desktopPage.getByRole('button',{name:'Set up your company'}).click();
  await desktopPage.getByRole('heading',{name:'Working desk'}).waitFor();
  await desktopPage.getByRole('link',{name:'Inventory',exact:true}).click();
  await desktopPage.getByRole('button',{name:'Add product',exact:true}).click();
  const edit=desktopPage.getByRole('dialog');
  await edit.getByLabel('Product name').fill('Test tea');
  await edit.getByLabel('SKU',{exact:true}).fill('TEA');
  await edit.getByLabel('Unit price (₹)',{exact:true}).fill('100');
  await edit.getByLabel('Opening stock',{exact:true}).fill('4');
  await edit.getByRole('button',{name:'Add product',exact:true}).click();
  await desktopPage.getByText('Test tea',{exact:true}).waitFor();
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
  await mobilePage.getByRole('button',{name:/Test tea/}).click();
  await mobilePage.getByRole('button',{name:'Issue receipt'}).click();
  await mobilePage.getByRole('heading',{name:'Receipt SX-00001',exact:true}).waitFor({timeout:7000});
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
  assert.deepEqual(errors,[]);
  }catch(error){
    // This run uses synthetic fixtures only. Keep failure summaries short.
    const headings=await Promise.all([desktopPage,mobilePage].map(async p=>(await p.locator('h1,h2,[role=alert]').allTextContents()).slice(0,8)));
    throw new Error(JSON.stringify({ui:headings,errors}),{cause:error});
  }
});
