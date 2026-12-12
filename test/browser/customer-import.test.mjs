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
import {CUSTOMER_TEMPLATE} from '../../team/customer-import.mjs';

test('owner reviews, fixes and confirms a new customer CSV on mobile', {timeout:45000}, async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-customer-browser-'));
  const picker=createServer().listen(0,'127.0.0.1');await once(picker,'listening');
  const port=picker.address().port;await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({origin,directory});app.server.listen(port,'127.0.0.1');await once(app.server,'listening');
  let browser;
  t.after(async()=>{await browser?.close();await new Promise(r=>app.server.close(r));await rm(directory,{recursive:true,force:true});});
  browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  const errors=[];page.setDefaultTimeout(7000);page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(origin);
    await page.getByLabel('Company name',{exact:true}).fill('Customer Fixture');
    await page.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
    await page.getByLabel('Email',{exact:true}).fill('owner@example.test');
    await page.getByLabel('Password',{exact:true}).fill('browser fixture password');
    await page.getByRole('button',{name:'Set up your company'}).click();
    await page.getByRole('heading',{name:'Working desk'}).waitFor();
    await page.goto(origin+'/#settings');
    await page.getByRole('button',{name:'Import new customers',exact:true}).click();
    const modal=page.getByRole('dialog');
    const download=page.waitForEvent('download');await modal.getByRole('link',{name:'Download CSV template',exact:true}).click();
    assert.equal((await download).suggestedFilename(),'shopx-new-customers-template.csv');
    const upload=(...rows)=>modal.getByLabel('New customers CSV').setInputFiles({
      name:'customers.csv',mimeType:'text/csv',buffer:Buffer.from(CUSTOMER_TEMPLATE+rows.join('\r\n'))
    });
    const preview=()=>modal.getByRole('button',{name:'Preview CSV',exact:true}).click();
    await upload('Sam,9123456789,,','Sara,919123456789,,');await preview();
    await modal.getByRole('heading',{name:'Fix the customer CSV',exact:true}).waitFor();
    assert.match(await modal.textContent(),/repeats line 2/);
    assert.equal(await modal.getByRole('button',{name:'Confirm import',exact:true}).count(),0);
    await modal.getByRole('button',{name:'Choose corrected CSV',exact:true}).click();
    await upload('"Sam, Sr.",0123456789,,','Sara,,,<img src=x>');await preview();
    await modal.getByRole('heading',{name:'Review new customers',exact:true}).waitFor();
    assert.match(await modal.textContent(),/Nothing has been saved yet/);
    assert.equal(await modal.locator('img').count(),0);
    const ready=await page.request.get(origin+'/api/workspace');
    assert.equal((await ready.json()).workspace.parties.length,0);
    await modal.getByRole('checkbox').check();
    await modal.getByRole('button',{name:'Confirm import',exact:true}).click();
    await page.getByText('2 new customers imported.',{exact:true}).waitFor();
    await page.goto(origin+'/#parties');
    await page.reload();
    await page.getByRole('button',{name:'Sam, Sr.',exact:true}).waitFor();
    await page.getByText('0123456789',{exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  } catch(error) {
    const ui=(await page.locator('h1,h2,[role=alert]').allTextContents()).slice(0,10);
    throw new Error(JSON.stringify({ui,errors}),{cause:error});
  }
});
