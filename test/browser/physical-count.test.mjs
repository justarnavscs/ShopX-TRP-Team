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
test('phone owner reviews, cancels, then posts a physical count without losing paise',{timeout:45000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shopx-count-browser-'));
  const picker=createServer().listen(0,'127.0.0.1');
  await once(picker,'listening');
  const port=picker.address().port;
  await new Promise(r=>picker.close(r));
  const origin='http://127.0.0.1:'+port;
  const app=createTeam({directory:dir,origin});
  app.server.listen(port,'127.0.0.1');
  await once(app.server,'listening');
  let browser;
  t.after(async()=>{
    await browser?.close();
    await new Promise(r=>app.server.close(r));
    await rm(dir,{recursive:true,force:true});
  });
  browser=await chromium.launch({headless:true,...(process.env.SHOPX_TEST_CHROMIUM?{executablePath:process.env.SHOPX_TEST_CHROMIUM}:{})});
  const phone=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
  const page=await phone.newPage(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(6500);
  const post=(path,data)=>phone.request.post(origin+path,{data,headers:{Origin:origin}});
  const state=async()=>(await (await phone.request.get(origin+'/api/workspace')).json()).workspace;
  assert.equal((await post('/api/auth/setup',{email:'owner@example.test',company:'Count Fixture',password,code:app.setupCode})).status(),200);
  assert.equal((await post('/api/commands',{key:'b'.repeat(24),type:'product',rev:0,
    payload:{sku:'LEAF',name:'Loose leaf',tax:'0',price:'20',cost:'1.25',stock:'3',reorder:'1'}})).status(),200);
  await page.goto(origin+'/#inventory');
  const dialog=page.getByRole('dialog');
  const review=async()=>{
    await page.getByRole('button',{name:'Count',exact:true}).click();
    await dialog.getByLabel('Units counted').fill('1');
    await dialog.getByLabel('Reason or count reference').fill('Shelf <2> & back room');
    await dialog.getByRole('button',{name:'Review count'}).click();
    await dialog.getByRole('heading',{name:'Review count · LEAF'}).waitFor();
    const text=await dialog.innerText();
    assert.match(text,/3 → 1/);
    assert.match(text,/Shelf <2> & back room/);
    assert.match(text,/Debit Stock adjustments · Credit Inventory/);
    assert.match(text,/-₹2\.50/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  };
  await review();
  await dialog.getByRole('button',{name:'Close dialog'}).click();
  assert.equal((await state()).rev,1);
  await review();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button',{name:'Post stock adjustment'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.reload();
  await page.getByText('Physical count',{exact:true}).waitFor();
  const saved=await state();
  assert.deepEqual([saved.rev,saved.products[0].stock,saved.products[0].value],[2,1,125]);
  assert.deepEqual(errors,[]);
});
