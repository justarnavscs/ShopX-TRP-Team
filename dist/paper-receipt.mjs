/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {billStatus,money,outstanding} from './core.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const qty=new Intl.NumberFormat('en-IN',{maximumFractionDigits:3});
const price=value=>esc(money(value));
const line=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+price(value)+'</dd></div>';

// Render the recorded receipt, never re-price current products or assert statutory tax status.
export function paperReceipt(bill) {
  const store=bill.store, paid=bill.payments.reduce((total,p)=>total+p.amount,0);
  const heading=bill.voided?'Voided receipt':bill.demo?'Sample receipt':'Sales receipt';
  const payments=bill.payments.length?'<section class="paper-payments"><h3>Recorded payments</h3><ul>'+
    bill.payments.map(p=>'<li><span>'+esc(p.date)+' · '+esc(p.method)+(p.upiReference?' · Ref '+esc(p.upiReference):'')+'</span> <strong>'+price(p.amount)+'</strong></li>').join('')+'</ul></section>':'';
  return '<article class="paper-receipt" aria-label="Printable sales receipt" aria-hidden="true">'+
    '<header class="paper-heading"><div><p class="paper-kicker">'+heading+'</p><h2>'+esc(store.name)+'</h2>'+
    (store.address?'<p>'+esc(store.address)+'</p>':'')+(store.taxId?'<p>Tax ID: '+esc(store.taxId)+'</p>':'')+
    '</div><dl class="paper-meta"><div><dt>Receipt</dt><dd>'+esc(bill.id)+'</dd></div>'+
    '<div><dt>Issued</dt><dd>'+esc(bill.date)+'</dd></div><div><dt>Status</dt><dd>'+esc(billStatus(bill))+'</dd></div></dl></header>'+
    '<section class="paper-customer"><h3>Customer</h3><p>'+esc(bill.customer)+'</p>'+
    (bill.party?.address?'<p>'+esc(bill.party.address)+'</p>':'')+
    (bill.party?.gstin?'<p>Customer GSTIN: '+esc(bill.party.gstin)+'</p>':'')+
    (bill.orderId?'<p>Order: '+esc(bill.orderId)+'</p>':'')+
    (bill.saleTransferRef?'<p>Original sale reference: '+esc(bill.saleTransferRef)+'</p>':'')+
    (bill.due&&!bill.voided?'<p>Payment due: '+esc(bill.due)+'</p>':'')+'</section>'+
    (bill.voided?'<p class="paper-void"><strong>VOID · '+esc(bill.voided.date)+'</strong> '+esc(bill.voided.reason)+'</p>':'')+
    '<table class="paper-items"><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Unit price</th>'+
    '<th scope="col">'+esc(store.taxLabel||'Tax')+'</th><th scope="col">Amount</th></tr></thead><tbody>'+
    bill.rows.map(row=>'<tr><th scope="row">'+esc(row.name)+(row.sku?'<small>'+esc(row.sku)+'</small>':'')+
      '</th><td>'+esc(qty.format(row.qty))+'</td><td>'+price(row.price)+'</td><td>'+price(row.tax)+'</td><td>'+price(row.net+row.tax)+'</td></tr>').join('')+
    '</tbody></table><dl class="paper-totals">'+
    (bill.discount?line('Discount already applied',bill.discount):'')+line('Taxable subtotal',bill.net)+line(store.taxLabel||'Tax',bill.tax)+line('Receipt total',bill.total)+
    (bill.credit?line('Credits issued',bill.credit):'')+(bill.refunded?line('Refund recorded',bill.refunded):'')+
    (!bill.voided?(paid?line('Payments recorded',paid):'')+line('Balance due',outstanding(bill)):'')+'</dl>'+
    (!bill.voided?payments:'')+
    '<footer class="paper-foot">Verification code: <strong>'+esc(bill.code)+'</strong><br>Verification phrase: <strong>'+esc(bill.phrase)+'</strong></footer></article>';
}
