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

test('mobile split checkout recovers a lost acknowledgement and collects a customer balance', {timeout:45000}, async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shopx-split-browser-'));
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
    const post=async(path,data)=>{
      const response=await page.request.post(origin+path,{headers:{Origin:origin},data});
      assert.equal(response.status(),200);
      return response.json();
    };
    await post('/api/auth/setup',{email:'owner@example.test',company:'Split Fixture',password:'browser fixture password',code:app.setupCode});
    await post('/api/team/upi-profile',{vpa:'fixture@bank'});
    await post('/api/commands',{key:'a'.repeat(24),rev:0,type:'product',payload:{sku:'TEA',name:'Split tea',price:'100.01',tax:'5',stock:'3',cost:'40',reorder:'1'}});
    const saved=await post('/api/commands',{key:'b'.repeat(24),rev:1,type:'party',payload:{type:'Customer',name:'Buyer',creditLimit:'8.01'}});
    const attempts=[];
    await page.route('**/api/commands',async route=>{
      attempts.push(route.request().postData());
      if(attempts.length===1){
        const accepted=await route.fetch();
        assert.equal(accepted.status(),200);
        return route.abort('failed');
      }
      return route.continue();
    });
    await page.goto(origin+'/#pos');
    const tea=page.getByRole('button',{name:/Split tea/});
    await tea.click();
    const checkout=page.locator('form[data-form=bill]');
    const method=checkout.getByLabel('Payment method');
    await method.selectOption('UPI');
    await checkout.getByRole('button',{name:'Show UPI QR'}).waitFor();
    await method.selectOption('Split');
    await checkout.getByLabel('Cash (₹)').fill('20');
    await checkout.getByLabel('Card (₹)').fill('85.02');
    assert.match(await checkout.locator('[data-split-summary]').textContent(),/Over by ₹0[.]01/);
    await checkout.getByRole('button',{name:'Issue receipt'}).click();
    await checkout.getByText(/Split payments must equal/).waitFor();
    assert.equal(attempts.length,0);
    await checkout.getByLabel('Card (₹)').fill('85.01');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await checkout.getByRole('button',{name:'Issue receipt'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('heading',{name:'Receipt SX-00001'}).waitFor();
    await dialog.getByRole('cell',{name:'Card',exact:true}).waitFor();
    assert.equal(attempts.length,2);
    assert.equal(attempts[0],attempts[1]);
    await dialog.getByRole('button',{name:'Close dialog'}).click();
    await tea.click();
    await method.selectOption('Split with balance');
    await checkout.getByLabel('Saved customer').selectOption(saved.workspace.parties[0].id);
    await checkout.getByLabel('Cash (₹)').fill('97');
    assert.match(await checkout.locator('[data-split-summary]').textContent(),/Customer balance ₹8[.]01/);
    await checkout.getByRole('button',{name:'Issue receipt'}).click();
    await dialog.getByRole('heading',{name:'Receipt SX-00002'}).waitFor();
    await dialog.getByRole('button',{name:'Record payment'}).click();
    assert.equal(await dialog.getByLabel('Amount (₹)').inputValue(),'8.01');
    await dialog.getByRole('button',{name:'Record payment'}).click();
    await dialog.locator('dl.details-list').getByText('Paid',{exact:true}).waitFor();
    const {workspace}=await (await page.request.get(origin+'/api/workspace')).json();
    assert.equal(workspace.products[0].stock,1);
    assert.equal(workspace.invoices.length,2);
    assert.equal(workspace.invoices.every(b=>b.payments.length===2),true);
    assert.deepEqual(errors,[]);
  } catch(error) {
    const ui=(await page.locator('h1,h2,[role=alert]').allTextContents()).slice(0,10);
    throw new Error(JSON.stringify({ui,errors}),{cause:error});
  }
});
