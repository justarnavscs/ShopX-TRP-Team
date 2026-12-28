/* SPDX-License-Identifier: MIT OR Apache-2.0 */
const prefix='shopx-desk-';
const key=prefix+'16';
const files=['./','./app.mjs','./core.mjs','./paper-receipt.mjs','./local.mjs','./operations.mjs','./team-client.mjs','./team-roles.mjs','./upi.mjs','./vendor-qrcodegen.mjs','./counter.mjs','./counter-ui.mjs','./scan-camera.mjs','./scan-decoder.mjs','./zxing-counter.mjs','./zxing-counter-LICENSE.txt','./domain.mjs','./erp.mjs','./drive.mjs','./khata.mjs','./books.mjs','./books-ui.mjs','./styles.css','./team-glass.css',
  './shopx-money.wasm','./manifest.webmanifest','./icon-192.png','./icon-512.png','./MIT.txt','./Apache-2.0.txt'];
const allowed=new Set(files.map(path=>new URL(path,self.location.href).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(cache=>cache.addAll(files))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(name=>name.startsWith(prefix)&&name!==key).map(name=>caches.delete(name))
))));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!allowed.has(e.request.url)) return;
  e.respondWith(fetch(e.request).catch(async ()=>await caches.match(e.request)||Response.error()));
});
