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
import {CATALOGUE_COLUMNS} from '../../team/catalogue-import.mjs';

test('owner reviews, fixes and confirms a new product CSV on mobile', {timeout:45000}, async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-catalogue-browser-'));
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
    await page.getByLabel('Company name',{exact:true}).fill('Catalogue Fixture');
    await page.getByLabel('Setup code',{exact:true}).fill(app.setupCode);
    await page.getByLabel('Email',{exact:true}).fill('owner@example.test');
    await page.getByLabel('Password',{exact:true}).fill('browser fixture password');
    await page.getByRole('button',{name:'Set up your company'}).click();
    await page.getByRole('heading',{name:'Working desk'}).waitFor();
    await page.goto(origin+'/#inventory');
    await page.getByRole('button',{name:'Import new products',exact:true}).click();
    const modal=page.getByRole('dialog');
    const download=page.waitForEvent('download');await modal.getByRole('link',{name:'Download CSV template',exact:true}).click();
    assert.equal((await download).suggestedFilename(),'shopx-new-products-template.csv');
    const upload=(...rows)=>modal.getByLabel('New products CSV').setInputFiles({
      name:'products.csv',mimeType:'text/csv',buffer:Buffer.from([CATALOGUE_COLUMNS.join(','),...rows].join('\r\n'))
    });
    const preview=()=>modal.getByRole('button',{name:'Preview CSV',exact:true}).click();
    await upload('TEA,Tea,001234,Pantry,29.95,5,2','CUP,Cup,001234,Kitchen,25,0,0');await preview();
    await modal.getByRole('heading',{name:'Fix the CSV',exact:true}).waitFor();
    assert.match(await modal.textContent(),/repeats a product on line 2/);
    assert.equal(await modal.getByRole('button',{name:'Confirm import',exact:true}).count(),0);
    await modal.getByRole('button',{name:'Choose corrected CSV',exact:true}).click();
    await upload('TEA,"Tea, Gold",001234,Pantry,29.95,5,2','CUP,Cup,001235,Kitchen,25,0,0');await preview();
    await modal.getByRole('heading',{name:'Review new products',exact:true}).waitFor();
    assert.match(await modal.textContent(),/Nothing has been saved yet/);
    const ready=await page.request.get(origin+'/api/workspace');
    assert.equal((await ready.json()).workspace.products.length,0);
    await modal.getByRole('button',{name:'Confirm import',exact:true}).click();
    await page.getByText('2 new products imported.',{exact:true}).waitFor();
    const rows=page.locator('#filtered tbody');
    assert.match(await rows.textContent(),/Tea, Gold/);
    assert.match(await rows.textContent(),/001234/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  } catch(error) {
    const ui=(await page.locator('h1,h2,[role=alert]').allTextContents()).slice(0,10);
    throw new Error(JSON.stringify({ui,errors}),{cause:error});
  }
});
