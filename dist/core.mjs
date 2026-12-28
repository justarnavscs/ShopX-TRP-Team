/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {validProductPhoto} from './counter.mjs';
export const METHODS = ['Cash', 'UPI', 'Card', 'Bank transfer'];
export const PERMISSIONS = ['Chart of accounts', 'Ledger explorer', 'Close review', 'Planning', 'Purchases', 'Parties', 'Reports', 'Vouchers', 'Overview', 'Point of sale', 'Inventory', 'Orders', 'Accounting', 'Bank feed', 'Verification', 'WhatsApp'];
export const ACCOUNTS = ['Cash', 'Bank clearing', 'Accounts receivable', 'Inventory', 'Opening equity', 'Sales', 'Tax payable', 'Cost of goods sold', 'Stock adjustments', 'Operating expenses', 'Accounts payable', 'Input tax', 'Capital', 'Loans payable', 'Other assets', 'Other income', 'Purchase variance'];
export const accountKeys = s => [...ACCOUNTS,...(s.ledgerAccounts??[]).map(a=>a.id)];
const WORDS = ['AMBER','BANYAN','CEDAR','DELTA','EMBER','FERN','GROVE','HARBOR','INDIGO','JASMINE','KITE','LOTUS','MANGO','NEEM','OLIVE','PEARL','QUARTZ','REED','SAL','TAMARIND','UMBER','VALE','WILLOW','YARROW'];
const limit = 999_999_999_999_999;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
export const money = cents => rupee.format(cents===0?0:cents/100);
export const today = () => dayFormat.format(new Date());
export function dayFrom(iso) { return dayFormat.format(new Date(iso)); }
export const instant = () => new Date().toISOString();
export const id = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2,'0')).join('');
export const requireThat = (ok, message) => { if (!ok) throw new Error(message); };
const integer = (number, low, high) => Number.isSafeInteger(number) && number >= low && number <= high;
const nonnegative = number => integer(number, 0, limit);
const clean = (value, size) => String(value ?? '').trim().slice(0, size);
export const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
export function toCents(value) {
  const raw = String(value).trim();
  requireThat(/^\d{1,7}(\.\d{1,2})?$/.test(raw), 'Enter a rupee amount with up to two decimal places.');
  const [whole, decimal = ''] = raw.split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
}
export function postingDelta(balance,debit,credit) {
  return rustPosting?Number(rustPosting(BigInt(balance),BigInt(debit),BigInt(credit))):balance+debit-credit;
}
export function returnShare(amount,previous,count,total) {
  return rustReturn?Number(rustReturn(BigInt(amount),BigInt(previous),BigInt(count),BigInt(total))):
    roundRatio(amount,previous+count,total)-roundRatio(amount,previous,total);
}
export function toCount(value, min = 0) {
  requireThat(/^\d{1,7}$/.test(String(value)) && integer(Number(value), min, 1_000_000), 'Enter a valid whole-unit quantity.');
  return Number(value);
}
let rustRatio, rustPosting, rustReturn;
export async function initializeMoneyCore() {
  try {
    const response = await fetch(new URL('./shopx-money.wasm', import.meta.url));
    if (!response.ok) return;
    const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
    const calculate = instance.exports.shopx_round_ratio;
    if (calculate(110n,500n,10000n) === 6n) {
      rustRatio = calculate;
      rustPosting = instance.exports.shopx_posting_delta;
      rustReturn = instance.exports.shopx_return_share;
    }
  } catch {
    // Integer JavaScript arithmetic remains available on restricted clients.
  }
}
export const moneyEngine = () => rustRatio ? 'Rust / WebAssembly' : 'JavaScript';
export function roundRatio(value, part, whole) {
  const amount = BigInt(value), numerator = BigInt(part), denominator = BigInt(whole);
  return Number(rustRatio ? rustRatio(amount,numerator,denominator) :
    (amount * numerator + denominator / 2n) / denominator);
}
export function blank(name = 'My store', demo = false) {
  return { version: 1, rev: 0, demo, store: {name, address:'', taxId:'', taxLabel:'Tax'}, products: [], invoices: [], orders: [], journal: [], stockLog: [], audit: [], bank: [], roles: [{id:'counter', name:'Counter staff', permissions:['Overview','Point of sale','Inventory','Orders','Verification']},{id:'books', name:'Bookkeeper', permissions:['Overview','Accounting','Bank feed','Verification','Vouchers','Reports','Chart of accounts','Ledger explorer','Planning','Close review']}], seq: {bill:1, order:1} };
}
export function event(s, action, ref, detail = '') {
  s.audit.unshift({ at:instant(), action, ref, detail });
}
export function post(s, type, ref, lines, date) {
  const tidy = lines.filter(row => row[1] || row[2]);
  if (!tidy.length) return;
  const debit = tidy.reduce((sum, row) => sum + row[1], 0);
  const credit = tidy.reduce((sum, row) => sum + row[2], 0);
  requireThat(nonnegative(debit) && nonnegative(credit) && postingDelta(0,debit,credit)===0, 'This journal entry does not balance.');
  const known=new Set(accountKeys(s));
  requireThat(tidy.every(l=>known.has(l[0])&&nonnegative(l[1])&&nonnegative(l[2])&&!(l[1]&&l[2])),'Invalid journal line.');
  const entry={id:id(), date, type, ref, lines:tidy};
  s.journal.unshift(entry);
  return entry;
}
export function move(s, p, quantity, value, type, ref, date) {
  requireThat(integer(p.stock + quantity,0,1_000_000) && nonnegative(p.value + value), 'This stock movement exceeds the available quantity or value.');
  p.stock += quantity;
  p.value += value;
  if (p.stock && p.archived) p.archived = false;
  s.stockLog.unshift({id:id(), productId:p.id, date, sku:p.sku, name:p.name, quantity, value, type, ref});
}
export function saveProduct(s, input, productId = '', date = today()) {
  const sku = clean(input.sku, 32).toUpperCase();
  const name = clean(input.name, 90);
  const barcode = clean(input.barcode, 48);
  requireThat(/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(sku) && name, 'Enter a product name and a SKU using letters, numbers, dot, dash or underscore.');
  requireThat(!s.products.some(p => p.id !== productId &&
    [p.sku, p.barcode.toUpperCase()].filter(Boolean).some(code => code === sku || code === barcode.toUpperCase())),
    'This SKU or barcode is already in use.');
  const fields = {sku,name,barcode, price:toCents(input.price), tax:toCents(input.tax), reorder:toCount(input.reorder)};
  if (Object.hasOwn(input,'category')) fields.category=clean(input.category,40);
  if (Object.hasOwn(input,'photo')) {
    requireThat(input.photo===''||validProductPhoto(input.photo),'The product thumbnail is invalid or too large.');
    fields.photo=input.photo;
  }
  requireThat(fields.tax <= 10000, 'Tax must be between 0% and 100%.');
  const current = s.products.find(p => p.id === productId);
  // An existing installation can add a new item under a retired SKU before
  // it ever exports a backup. Bind old movements before changing ownership.
  if(current?.sku!==sku&&s.stockLog.some(m=>m.productId===undefined))
    s.stockLog=prepareRecovery(s).stockLog;
  if (current) {
    Object.assign(current, fields);
    event(s,'Updated product',sku);
    return current;
  }
  const p = {id:id(), ...fields, stock:0, value:0, archived:false};
  s.products.push(p);
  const opening = toCount(input.stock || '0');
  if (opening) {
    const value = opening * toCents(input.cost || '0');
    move(s,p,opening,value,'Opening stock',sku,date);
    post(s,'Opening stock',sku,[['Inventory',value,0],['Opening equity',0,value]],date);
  }
  event(s,'Created product',sku);
  return p;
}
export function adjustStock(s, productId, input) {
  const p = s.products.find(row => row.id === productId);
  requireThat(p && !p.archived,'Select an active product.');
  const count = toCount(input.quantity,1);
  const reason = clean(input.reason,100);
  requireThat(reason,'Describe the movement.');
  const date = today();
  if (input.direction === 'receive') {
    const value = count * toCents(input.cost);
    requireThat(METHODS.includes(input.method),'Choose a recorded payment method.');
    move(s,p,count,value,'Stock received',reason,date);
    post(s,'Stock purchase',p.sku,[['Inventory',value,0],[paymentAccount(input.method),0,value]],date);
  } else {
    requireThat(input.direction === 'remove' && count <= p.stock,'Removal exceeds available stock.');
    const value = roundRatio(p.value,count,p.stock);
    move(s,p,-count,-value,'Stock adjustment',reason,date);
    post(s,'Stock adjustment',p.sku,[['Stock adjustments',value,0],['Inventory',0,value]],date);
  }
  event(s,'Adjusted stock',p.sku,reason);
}
// Largest-remainder apportionment. Truncate exact fractional shares, then
// assign the leftover paise by remainder. Unique SKU breaks ties, not scan order.
export function apportionPaise(amount, rows) {
  if (!amount) return rows.map(()=>0);
  const whole=BigInt(rows.reduce((n,row)=>n+row.gross,0)), target=BigInt(amount);
  let left=amount;
  const shares=rows.map(({sku,gross},i)=>{
    const scaled=target*BigInt(gross), units=Number(scaled/whole);
    left-=units;
    return {sku,i,units,remainder:scaled%whole};
  });
  shares.sort((a,b)=>a.remainder===b.remainder?(a.sku<b.sku?-1:a.sku>b.sku?1:a.i-b.i):a.remainder>b.remainder?-1:1);
  for(let i=0;i<left;i++)shares[i].units++;
  const out=[];
  for(const x of shares)out[x.i]=x.units;
  return out;
}
export function priced(s, cart, allowBacklog = false, input = {}) {
  requireThat(Array.isArray(cart) && cart.length > 0 && new Set(cart.map(line => line.id)).size === cart.length,'Add at least one product.');
  const rows = cart.map(line => {
    const p = s.products.find(row => row.id === line.id && !row.archived);
    requireThat(p && integer(line.quantity,1,1_000_000),'A product in this sale is unavailable.');
    const qty = line.quantity;
    requireThat(allowBacklog || qty <= p.stock,'Insufficient stock for ' + p.name + '.');
    const gross = p.price * qty;
    return {id:p.id,sku:p.sku,name:p.name,qty,price:p.price,rate:p.tax,gross,cost:allowBacklog ? 0 : roundRatio(p.value,qty,p.stock)};
  });
  const gross=rows.reduce((n,row)=>n+row.gross,0);
  requireThat(nonnegative(gross),'This transaction exceeds supported limits.');
  const percentage=toCents(input.discountPercent||'0'), fixed=toCents(input.discountAmount||'0');
  requireThat(percentage<=10000,'Percentage discount must be between 0 and 100.');
  const discount=roundRatio(gross,percentage,10000)+fixed;
  requireThat(discount<=gross,'The discount is greater than the item subtotal.');
  const discounts=apportionPaise(discount,rows);
  return summarize(rows.map(({gross:rowGross,...row},i)=>{
    const amount=discounts[i];
    const net=rowGross-amount;
    return {...row,net,discount:amount,tax:roundRatio(net,row.rate,10000)};
  }));
}
function summarize(rows) {
  const net = rows.reduce((sum, line) => sum + line.net,0);
  const tax = rows.reduce((sum, line) => sum + line.tax,0);
  const cost = rows.reduce((sum, line) => sum + line.cost,0);
  const discount=rows.reduce((sum,line)=>sum+(line.discount||0),0);
  requireThat(nonnegative(net + tax) && nonnegative(cost),'This transaction exceeds supported limits.');
  return {rows,net,tax,cost,discount,total:net + tax};
}
export const paymentAccount = method => method === 'Cash' ? 'Cash' : 'Bank clearing';
function billKey(s) {
  const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n & 31]).join('');
  let token = code();
  while (s.invoices.some(bill => bill.code === token)) token = code();
  const phrase = Array.from(crypto.getRandomValues(new Uint8Array(3)), n => WORDS[n % WORDS.length]).join('-');
  return {code:token,phrase};
}
export const outstanding = bill => bill.total - (bill.credit || 0) + (bill.refunded || 0) - bill.payments.reduce((sum, pay) => sum + pay.amount,0);
export const billStatus = bill => bill.voided ? 'Voided' : bill.credit && bill.credit===bill.total ? 'Returned' : !outstanding(bill) ? 'Paid' : outstanding(bill) === bill.total-(bill.credit||0) ? 'Unpaid' : 'Part paid';
export function saleTotals(s, cart, input, orderId = '') {
  const order = orderId ? s.orders.find(o => o.id === orderId && o.status === 'Open') : null;
  requireThat(!orderId || order, 'This order was already processed.');
  let totals = priced(s,cart,false,order?{}:input);
  if (order) {
    // Match the entire basket, not merely a subset of the selected products.
    // Pricing/stock checks have already rejected duplicate selected identities.
    const selected = new Map(totals.rows.map(row => [row.id,row]));
    const error = 'This order does not match the selected products and quantities.';
    requireThat(selected.size === order.rows.length,error);
    const quoted = order.rows.map(row => {
      const current = selected.get(row.id);
      requireThat(current && current.qty === row.qty,error);
      selected.delete(row.id);
      return {...row,cost:current.cost};
    });
    totals = summarize(quoted);
  }
  return {order,totals};
}
// Split is a checkout instruction, not a new ledger account or payment type.
// UPI stays separate: a merchant QR covers the full invoice, never a portion.
export const SPLIT_METHODS = Object.freeze(['Cash','Card','Bank transfer']);
export function salePayments({method,tenders,partyId}, total) {
  const credit = method === 'Split with balance';
  if (method !== 'Split' && !credit) {
    requireThat(tenders === undefined,'Select split payment to enter multiple amounts.');
    requireThat(METHODS.includes(method) || method === 'On account','Choose a payment method.');
    return method === 'On account' || !total ? [] : [{method,amount:total}];
  }
  if (credit) requireThat(typeof partyId === 'string' && partyId,'Select a saved customer for the balance.');
  requireThat(Array.isArray(tenders) && tenders.length >= (credit ? 1 : 2) && tenders.length <= SPLIT_METHODS.length,
    credit ? 'Enter at least one payment.' : 'Enter at least two payments.');
  const seen = new Set(), payments = [];
  let paid = 0;
  for (const row of tenders) {
    requireThat(row && SPLIT_METHODS.includes(row.method) && !seen.has(row.method) &&
      typeof row.amount === 'string' && Object.keys(row).length === 2,
      'Use Cash, Card or Bank transfer only once each.');
    const amount = toCents(row.amount);
    requireThat(amount > 0,'Leave unused amounts blank. Each payment must be positive.');
    seen.add(row.method);
    paid += amount;
    payments.push({method:row.method,amount});
  }
  requireThat(credit ? paid < total : paid === total,
    credit ? 'Leave a positive customer balance or choose a fully paid sale.' : 'Split payments must equal the receipt total.');
  return payments;
}
export function createBill(s, cart, input, orderId = '', date = today()) {
  const {order,totals}=saleTotals(s,cart,input,orderId);
  const customer = clean(order?.customer || input.customer,90) || 'Walk-in customer';
  const payments = salePayments(input,totals.total).map(p=>({...p,id:id(),date}));
  requireThat(!order || input.method !== 'Split with balance','Fulfil orders with a fully paid split.');
  const bill = {
    id:'SX-' + String(s.seq.bill++).padStart(5,'0'), date, customer, ...totals, ...billKey(s),
    payments, voided:null, store:{...s.store}, orderId, demo:s.demo
  };
  for (const row of bill.rows) {
    const p = s.products.find(item => item.id === row.id);
    move(s,p,-row.qty,-row.cost,'Sale',bill.id,date);
  }
  post(s,'Sale',bill.id,[['Accounts receivable',bill.total,0],['Sales',0,bill.net],['Tax payable',0,bill.tax],['Cost of goods sold',bill.cost,0],['Inventory',0,bill.cost]],date);
  for (const {method,amount} of payments) {
    post(s,'Payment',bill.id,[[paymentAccount(method),amount,0],['Accounts receivable',0,amount]],date);
  }
  s.invoices.unshift(bill);
  if (order) { order.status = 'Fulfilled'; order.bill = bill.id; }
  event(s,'Issued receipt',bill.id,orderId);
  return bill;
}
export function receivePayment(s, billId, input) {
  const bill = s.invoices.find(row => row.id === billId && !row.voided);
  const amount = toCents(input.amount);
  requireThat(bill && amount > 0 && amount <= outstanding(bill),'Payment must be greater than zero and within the balance due.');
  requireThat(METHODS.includes(input.method),'Choose a payment method.');
  const date = today();
  bill.payments.push({id:id(),amount,method:input.method,date});
  post(s,'Payment',billId,[[paymentAccount(input.method),amount,0],['Accounts receivable',0,amount]],date);
  event(s,'Recorded payment',billId,money(amount));
}
export function voidBill(s,billId,input) {
  const bill = s.invoices.find(row => row.id === billId && !row.voided);
  const reason = clean(input.reason,100);
  requireThat(bill && reason,'Enter a reason for this void.');
  requireThat(!bill.credit && !s.creditNotes?.some(n=>n.billId===bill.id),'A receipt with a return must stay in the ledger.');
  const date = today();
  bill.voided = {reason,date};
  for (const row of bill.rows) {
    const p = s.products.find(item => item.id === row.id);
    move(s,p,row.qty,row.cost,'Sale reversal',bill.id,date);
  }
  const original = s.journal.filter(entry => entry.ref === bill.id && ['Sale','Payment'].includes(entry.type));
  for (const entry of original) post(s,entry.type + ' reversal',bill.id,entry.lines.map(([account, deb, cred]) => [account,cred,deb]),date);
  for (const row of s.bank) if (row.match === bill.id) {
    row.match = '';
    row.payment = '';
    event(s,'Cleared bank match',row.reference || row.date,bill.id);
  }
  const order = s.orders.find(row => row.id === bill.orderId);
  if (order) { order.status = 'Open'; order.bill = ''; }
  event(s,'Voided receipt',bill.id,reason);
}
export function createOrder(s, cart, input) {
  const customer = clean(input.customer,90);
  requireThat(customer,'Enter a customer name for the order.');
  requireThat(!input.due || validDate(input.due),'Enter a valid due date.');
  const order = {id:'ORD-' + String(s.seq.order++).padStart(5,'0'),date:today(),due:input.due || '',customer,note:clean(input.note,240),status:'Open',bill:'',...priced(s,cart,true,input)};
  s.orders.unshift(order);
  event(s,'Created order',order.id);
  return order;
}
export function stockState(p) {
  return p.archived ? 'Archived' : !p.stock ? 'Out of stock' : p.stock <= p.reorder ? 'Low stock' : 'In stock';
}
export function balances(s, through = '9999-12-31') {
  const results = Object.fromEntries(accountKeys(s).map(account => [account,{debit:0,credit:0}]));
  for (const entry of s.journal) if (entry.date <= through) {
    for (const [account,debit,credit] of entry.lines) {
      results[account].debit += debit;
      results[account].credit += credit;
    }
  }
  return results;
}
export function dateOffset(date, days) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0,10);
}
export function demo() {
  const s = blank('Corner Market', true);
  const items = [
    ['House Blend Coffee','COF-100','8901001000016','425','240','5','48','7'],
    ['Rolled Oats 500g','PAN-206','8901001000023','165','92','5','64','10'],
    ['Wildflower Honey','PAN-315','8901001000030','320','174','5','32','6'],
    ['Sea Salt Crackers','SNK-114','8901001000047','115','58','5','70','8'],
    ['Cold Pressed Oil','PAN-402','8901001000054','365','210','5','45','8'],
    ['Jaggery Bites','SNK-220','8901001000061','145','70','5','50','6'],
    ['Masala Chai Tin','TEA-026','8901001000078','290','148','5','5','5'],
    ['Canvas Market Bag','ACC-050','8901001000085','250','102','12','4','4']
  ];
  for (const [name,sku,barcode,price,cost,tax,stock,reorder] of items) {
    saveProduct(s,{name,sku,barcode,price,cost,tax,stock,reorder},'',dateOffset(today(),-6));
  }
  const names = ['Walk-in customer','Aarav Mehta','Sunrise Café','Nisha Rao','Meera Patel','Kite Coffee','Walk-in customer'];
  for (let i = 0; i < 12; i++) {
    const a = s.products[i % 6];
    const b = s.products[(i + 2) % 6];
    createBill(s,[{id:a.id,quantity:2 + (i % 4)},{id:b.id,quantity:1 + (i % 3)}],{customer:names[i % 7],method:i === 8 || i === 10 ? 'On account' : METHODS[i % 4]},'',dateOffset(today(),[-6,-5,-5,-4,-3,-3,-2,-1,-1,0,0,0][i]));
  }
  createOrder(s,[{id:s.products[6].id,quantity:8}],{customer:'Sunrise Café',due:today(),note:'Hold for pickup.'});
  createOrder(s,[{id:s.products[0].id,quantity:5}],{customer:'Kite Coffee',due:dateOffset(today(),1)});
  createOrder(s,[{id:s.products[3].id,quantity:12}],{customer:'Meera Patel',due:dateOffset(today(),2)});
  s.bank.push({id:id(),date:today(),description:'UPI settlement · sample',amount:59850,reference:'SAMPLE-01',match:''},{id:id(),date:dateOffset(today(),-1),description:'Card settlement · sample',amount:73500,reference:'SAMPLE-02',match:''});
  return s;
}
export function parseCsv(text) {
  requireThat(typeof text === 'string' && text.length <= 2_000_000,'Use a CSV file smaller than 2 MB.');
  const records = [];
  let row = [], value = '', quoted = false, closed = false;
  const field = () => { row.push(value); value = ''; closed = false; };
  const record = () => { field(); if (row.some(Boolean)) records.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else value += c;
    } else if (c === ',' || c === '\n' || c === '\r') {
      if (c === ',') field();
      else { if (c === '\r' && text[i + 1] === '\n') i++; record(); }
    } else {
      requireThat(!closed && (c !== '"' || !value),'The CSV has an invalid quoted field.');
      if (c === '"') quoted = true;
      else value += c;
    }
  }
  requireThat(!quoted,'A CSV field is missing its closing quote.');
  record();
  return records;
}
export function bankRows(s, text) {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/,''));
  requireThat(header?.map(x => x.trim().toLowerCase()).join(',') === 'date,description,amount,reference','Use the headers date,description,amount,reference in that order.');
  requireThat(rows.length > 0 && rows.length <= 5000,'Import 1 to 5,000 bank rows at a time.');
  const existing = new Set(s.bank.map(row => JSON.stringify([row.date,row.description,row.amount,row.reference])));
  let added = 0;
  for (const [index,row] of rows.entries()) {
    const [date, description, raw, reference] = row.map(v => v.trim());
    requireThat(row.length === 4 && validDate(date) && description && description.length <= 180 && reference.length <= 100,'Check the date, description or field count in row ' + (index + 2) + '.');
    const amount = raw.startsWith('-') ? -toCents(raw.slice(1)) : toCents(raw);
    const key = JSON.stringify([date,description,amount,reference]);
    if (!existing.has(key)) {
      s.bank.unshift({id:id(),date,description,amount,reference,match:''});
      existing.add(key);
      added++;
    }
  }
  event(s,'Imported bank statement','Bank feed',added + ' added, ' + (rows.length - added) + ' duplicates');
  return added;
}
export function verify(s, code, phrase) {
  const normalize = value => String(value).trim().toUpperCase().replace(/[\s-]+/g,'');
  return s.invoices.find(bill => bill.code === normalize(code) && normalize(bill.phrase) === normalize(phrase));
}
const string = (value, max = 400) => typeof value === 'string' && value.length <= max;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const list = (value, check) => Array.isArray(value) && value.length <= 100000 && value.every(check);
const unique = (rows,key) => new Set(rows.map(row => row[key])).size === rows.length;
const cashCountShape = c => object(c) && validDate(c.date) &&
  nonnegative(c.opening) && nonnegative(c.counted) &&
  Number.isSafeInteger(c.expected) && c.variance===c.counted-c.expected && Number.isSafeInteger(c.variance);
const storeShape = s => object(s) && string(s.name,90) && !!s.name && string(s.address,300) && string(s.taxId,40) && string(s.taxLabel,24) && !!s.taxLabel;
const productShape = p => object(p) && typeof p.id === 'string' && /^[a-f0-9]{24}$/.test(p.id) && /^([A-Z0-9][A-Z0-9._-]{0,31})$/.test(p.sku) && string(p.name,90) && !!p.name && string(p.barcode,48) && nonnegative(p.price) && integer(p.tax,0,10000) && integer(p.reorder,0,1000000) && integer(p.stock,0,1000000) && nonnegative(p.value) && (p.stock > 0 || !p.value) && typeof p.archived === 'boolean' &&
  (p.category===undefined||string(p.category,40)) &&
  (p.photo===undefined||p.photo===''||validProductPhoto(p.photo));
const rowShape = r => object(r) && string(r.id,32) && string(r.sku,32) && string(r.name,90) && integer(r.qty,1,1000000) && nonnegative(r.price) && integer(r.rate,0,10000) && nonnegative(r.net) && nonnegative(r.discount??0) && nonnegative(r.price * r.qty) && r.net + (r.discount??0) === r.price * r.qty && nonnegative(r.tax) && r.tax === roundRatio(r.net,r.rate,10000) && nonnegative(r.cost);
function transactionShape(t, productIds) {
  if (!object(t) || !string(t.customer,90) || !validDate(t.date) || !list(t.rows,rowShape) || !t.rows.length || !unique(t.rows,'id') || !t.rows.every(r => productIds.has(r.id))) return false;
  const total = summarize(t.rows);
  return ['net','tax','cost','total'].every(key => t[key] === total[key]) && (t.discount??0)===total.discount;
}
const paymentShape = p => object(p) && string(p.id,32) && integer(p.amount,1,limit) && METHODS.includes(p.method) && validDate(p.date) &&
  ((p.upiReference===undefined&&p.upiRequest===undefined)||(p.method==='UPI'&&typeof p.upiReference==='string'&&/^[A-Z0-9]{8,35}$/.test(p.upiReference)&&typeof p.upiRequest==='string'&&/^SX[A-F0-9]{24}$/.test(p.upiRequest)));
const journalShape = (j,keys) => object(j) && string(j.id,32) && validDate(j.date) && string(j.type,80) && string(j.ref,100) && list(j.lines,l => Array.isArray(l) && l.length === 3 && keys.has(l[0]) && nonnegative(l[1]) && nonnegative(l[2]) && !(l[1] && l[2])) && j.lines.reduce((n,l) => n + l[1],0) === j.lines.reduce((n,l) => n + l[2],0);
// Old logs carry a SKU but no product ID. Resolve once, before checking the
// books, and never rewrite the original SKU, amount, timestamp or evidence.
export class LegacyIdentityError extends Error {
  constructor(){
    super('Legacy stock identities do not reconcile. Import stopped. Keep the original file and review the SKU history in a separate copy.');
  }
}
function resolveLegacyStock(s) {
  if(!s.stockLog.some(m=>m.productId===undefined))return s;
  const owners=new Map(),created=new Set(),updates=new Set(),conflicts=new Set();
  const link=(sku,id)=>{
    if(owners.has(sku)&&owners.get(sku)!==id)conflicts.add(sku);
    else owners.set(sku,id);
  };
  for(const p of s.products)link(p.sku,p.id);
  for(const a of [...s.audit].reverse()){
    if(a.action==='Created product'){
      if(created.has(a.ref)||updates.has(a.ref))conflicts.add(a.ref);
      created.add(a.ref);
    }else if(a.action==='Updated product')updates.add(a.ref);
  }
  // Prices, names and current balances are not identifiers. Historical
  // documents retain the ID and the SKU that was used at issuance.
  for(const docs of [s.invoices,s.orders,s.purchases||[],s.purchaseOrders||[]]){
    for(const doc of docs)for(const r of doc.rows)link(r.sku,r.id);
  }
  const current=new Set(s.products.map(p=>p.sku));
  const retired=[...created].filter(sku=>!current.has(sku));
  const added=s.products.filter(p=>!created.has(p.sku));
  // With no document for opening stock, permit a single proven rename.
  // More than one unlinked rename must never be paired by array order.
  if(created.size===s.products.length&&retired.length===1&&added.length===1&&
     updates.has(added[0].sku)&&!owners.has(retired[0])&&
     (s.products.length===1||updates.size===1))link(retired[0],added[0].id);
  if(s.products.length===1)for(const sku of updates)link(sku,s.products[0].id);
  const stockLog=s.stockLog.map(m=>{
    if(m.productId!==undefined)return m;
    const productId=owners.get(m.sku);
    if(!productId||conflicts.has(m.sku))throw new LegacyIdentityError();
    return {...m,productId};
  });
  return {...s,stockLog};
}

export function prepareRecovery(s) {
  validateWorkspaceShape(s);
  const copy=resolveLegacyStock(s);
  reconcileRecovery(copy);
  return copy;
}

export function validateBackup(s) {
  prepareRecovery(s);
  return s;
}

// Existing local stores must remain readable even when a legacy SKU cannot
// be linked to its historical movements. Imports always use validateBackup.
export function validateWorkspaceShape(s) {
  const message = 'The backup format is invalid or unsupported.';
  requireThat(object(s) && s.version === 1 && integer(s.rev,0,1e12) && typeof s.demo === 'boolean' && storeShape(s.store) &&
    list(s.products,productShape) && unique(s.products,'id') && unique(s.products,'sku'), message);
  requireThat(s.ledgerAccounts===undefined||list(s.ledgerAccounts,a=>object(a)&&typeof a.id==='string'&&/^ACC-\d{5,12}$/.test(a.id)),message);
  const keys=new Set(accountKeys(s));
  const productIds = new Set(s.products.map(row => row.id));
  requireThat(list(s.invoices,b => transactionShape(b,productIds) && /^SX-\d{5,12}$/.test(b.id) && string(b.orderId,16) &&
    typeof b.demo === 'boolean' && /^[A-Z2-9]{6}$/.test(b.code) && /^[A-Z]+-[A-Z]+-[A-Z]+$/.test(b.phrase) && storeShape(b.store) &&
    list(b.payments,paymentShape) && unique(b.payments,'id') && nonnegative(b.credit ?? 0) && (b.credit ?? 0)<=b.total && nonnegative(b.refunded ?? 0) && (b.refunded ?? 0)<=(b.credit ?? 0) && outstanding(b) >= 0 &&
    (b.voided === null || (object(b.voided) && string(b.voided.reason,100) && validDate(b.voided.date)))) && unique(s.invoices,'id') && unique(s.invoices,'code'),message);
  const seenUpi=new Set();
  for(const bill of s.invoices)for(const payment of bill.payments)if(payment.upiReference!==undefined){
    requireThat(!seenUpi.has(payment.upiReference),message);seenUpi.add(payment.upiReference);
  }
  const invoiceIds = new Set(s.invoices.map(row => row.id));
  const invoiceById = new Map(s.invoices.map(row => [row.id,row]));
  requireThat(list(s.orders,o => transactionShape(o,productIds) && /^ORD-\d{5,12}$/.test(o.id) &&
    (o.due === '' || validDate(o.due)) && string(o.note,240) && ['Open','Cancelled','Fulfilled'].includes(o.status) &&
    (o.status === 'Fulfilled' ? invoiceIds.has(o.bill) : o.bill === '')) && unique(s.orders,'id') &&
    list(s.journal,j=>journalShape(j,keys)) && unique(s.journal,'id') &&
    list(s.stockLog,l => object(l) && string(l.id,32) && validDate(l.date) && string(l.sku,32) && string(l.name,90) && integer(l.quantity,-1000000,1000000) && integer(l.value,-limit,limit) && string(l.type,80) && string(l.ref,100)) &&
    list(s.audit,a => object(a) && string(a.at,40) && Number.isFinite(Date.parse(a.at)) && string(a.action,80) && string(a.ref,100) && string(a.detail) && (a.cashCount===undefined || (a.action==='Counted cash' && cashCountShape(a.cashCount)))) &&
    list(s.bank,b => object(b) && string(b.id,32) && validDate(b.date) && string(b.description,180) && integer(b.amount,-limit,limit) && string(b.reference,100) && (b.match === '' || invoiceIds.has(b.match)) &&
      (!b.payment || invoiceById.get(b.match)?.payments.some(p => p.id === b.payment && p.method !== 'Cash' && p.amount === b.amount))) &&
    unique(s.bank,'id') && unique(s.bank.filter(b => b.payment),'payment') &&
    list(s.roles,r => object(r) && string(r.id,32) && string(r.name,60) && !!r.name && list(r.permissions,p => PERMISSIONS.includes(p))) && unique(s.roles,'id') &&
    object(s.seq) && integer(s.seq.bill,1,1e12) && integer(s.seq.order,1,1e12) &&
    s.invoices.every(i => Number(i.id.slice(3)) < s.seq.bill) && s.orders.every(o => Number(o.id.slice(4)) < s.seq.order), message);
  return s;
}

// Use posting dates so a later payment or reversal appears in the period it happened.
export function cashMovement(journal, date) {
  let inTotal=0, outTotal=0;
  for (const entry of journal) {
    if (entry.date!==date) continue;
    for (const [account,debit,credit] of entry.lines) {
      if (account!=='Cash') continue;
      inTotal+=debit;
      outTotal+=credit;
    }
  }
  return {inTotal,outTotal,net:inTotal-outTotal};
}

export function countCash(workspace, input) {
  requireThat(validDate(input.date)&&input.date<=today(),'Choose today or a past date.');
  const opening=toCents(input.opening), counted=toCents(input.counted);
  const movements=cashMovement(workspace.journal,input.date);
  const expected=opening+movements.net;
  const cashCount={date:input.date,opening,counted,expected,variance:counted-expected};
  const note=clean(input.note,160);
  event(workspace,'Counted cash',input.date,'Variance '+money(cashCount.variance)+(note?' · '+note:''));
  workspace.audit[0].cashCount=cashCount;
  return cashCount;
}


// Compare complete postings as multisets. A balanced entry alone can still
// credit the wrong account, or appear twice for the same source document.
function reconcileRecovery(s) {
  const check=(ok,area)=>requireThat(ok,'Backup does not reconcile: '+area+'. No company was changed.');
  const postings=new Map(), movements=new Map();
  function count(map,tuple,step) {
    const key=JSON.stringify(tuple);
    const n=(map.get(key)||0)+step;
    if(n)map.set(key,n);else map.delete(key);
  }
  const reverse=lines=>lines.map(([a,d,c])=>[a,c,d]);
  const expected=(type,ref,date,lines)=>{
    const active=lines.filter(([,d,c])=>d||c);
    if(active.length)count(postings,[type,ref,date,active],1);
  };
  const stock=(type,doc,row,quantity,value,date=doc.date)=>
    count(movements,[type,doc.id,date,row.id,quantity,value],1);
  const control=new Set(['Inventory','Sales','Accounts receivable','Accounts payable','Cost of goods sold','Tax payable','Input tax']);
  for(const v of s.vouchers||[]){
    check(v.lines.every(([a])=>!control.has(a)),'voucher control accounts');
    expected(v.type+' voucher',v.id,v.date,v.lines);
    if(v.reversedOn)expected('Voucher reversal',v.id,v.reversedOn,reverse(v.lines));
  }
  for(const b of s.invoices){
    const sale=(type,lines,date)=>{
      expected(type,b.id,date,lines);
      if(b.voided)expected(type+' reversal',b.id,b.voided.date,reverse(lines));
    };
    sale('Sale',[['Accounts receivable',b.total,0],['Sales',0,b.net],['Tax payable',0,b.tax],
      ['Cost of goods sold',b.cost,0],['Inventory',0,b.cost]],b.date);
    for(const p of b.payments)sale('Payment',[[paymentAccount(p.method),p.amount,0],['Accounts receivable',0,p.amount]],p.date);
    for(const r of b.rows){
      stock('Sale',b,r,-r.qty,-r.cost);
      if(b.voided)stock('Sale reversal',b,r,r.qty,r.cost,b.voided.date);
    }
  }
  for(const b of s.purchases||[]){
    expected('Purchase',b.id,b.date,[['Inventory',b.net,0],['Input tax',b.tax,0],['Accounts payable',0,b.total]]);
    for(const p of b.payments)expected('Supplier payment',b.id,p.date,[['Accounts payable',p.amount,0],[paymentAccount(p.method),0,p.amount]]);
    for(const r of b.rows)stock('Purchase',b,r,r.qty,r.net);
  }
  for(const sales of [true,false]){
    const docs=new Map((sales?s.invoices:s.purchases||[]).map(b=>[b.id,{b,rows:new Map(b.rows.map(r=>[r.id,{r,used:0}])),credit:0,refund:0}]));
    const notes=(sales?s.creditNotes:s.debitNotes)||[];
    for(const n of [...notes].reverse()){
      const doc=docs.get(n.billId);
      check(doc&&!doc.b.voided&&n.date>=doc.b.date&&n.rows.length,'return source');
      doc.credit+=n.total;doc.refund+=n.refund;
      let value=0;
      for(const r of n.rows){
        const source=doc.rows.get(r.id);
        check(source&&r.qty>0&&source.used+r.qty<=source.r.qty,'return quantity');
        const part=x=>returnShare(x,source.used,r.qty,source.r.qty);
        check(r.net===part(source.r.net)&&r.tax===part(source.r.tax)&&(!sales||r.stockCost===part(source.r.cost)),'return amounts');
        source.used+=r.qty;
        value+=r.stockCost;
        stock(sales?'Sales return':'Purchase return',n,r,sales?r.qty:-r.qty,sales?r.stockCost:-r.stockCost);
      }
      const due=n.total-n.refund, variance=value-n.net,account=paymentAccount(n.method);
      if(sales)expected('Sales return',n.id,n.date,[['Sales',n.net,0],['Tax payable',n.tax,0],['Accounts receivable',0,due],
        [account,0,n.refund],['Inventory',value,0],['Cost of goods sold',0,value]]);
      else expected('Purchase return',n.id,n.date,[['Accounts payable',due,0],[account,n.refund,0],['Input tax',0,n.tax],
        ['Inventory',0,value],['Purchase variance',Math.max(0,variance),Math.max(0,-variance)]]);
    }
    for(const {b,credit,refund} of docs.values())check(credit===(b.credit??0)&&refund===(b.refunded??0),'return totals');
  }
  const inventory=new Map(s.products.map(p=>[p.id,{quantity:0,value:0}]));
  check(new Set(s.stockLog.map(m=>m.id)).size===s.stockLog.length,'duplicate movement');
  for(const m of [...s.stockLog].reverse()){
    const product=m.productId, balance=inventory.get(product);
    const {quantity:q,value:v,date,ref,type}=m;
    check(balance&&q!==0&&Math.sign(q)*v>=0,'stock identity or direction');
    if(q<0){
      check(balance.quantity>=-q&&-v===roundRatio(balance.value,-q,balance.quantity),'outgoing stock cost');
    }
    if(type==='Opening stock'){
      check(q>0&&ref===m.sku,'opening stock');
      expected(type,ref,date,[['Inventory',v,0],['Opening equity',0,v]]);
    }else if(type==='Stock received'){
      check(q>0,'stock receipt');
      expected('Stock purchase',m.sku,date,[['Inventory',v,0],['Paid from',0,v]]);
    }else if(type==='Stock adjustment'){
      check(q<0,'stock adjustment');
      expected(type,m.sku,date,[['Stock adjustments',-v,0],['Inventory',0,-v]]);
    }else if(type==='Physical count'){
      const gain=Math.max(0,v),loss=Math.max(0,-v);
      expected(type,ref,date,[['Inventory',gain,loss],['Stock adjustments',loss,gain]]);
    }else count(movements,[type,ref,date,product,q,v],-1);
    balance.quantity+=q;balance.value+=v;
    check(integer(balance.quantity,0,1000000)&&nonnegative(balance.value),'running inventory');
  }
  for(const p of s.products){
    const balance=inventory.get(p.id);
    check(balance.quantity===p.stock&&balance.value===p.value,'closing inventory');
  }
  check(!movements.size,'source stock movements');
  const audit=new Map();
  const actions=new Set(['Issued receipt','Imported paid sale','Voided receipt','Recorded purchase','Issued credit note','Issued debit note']);
  for(const row of s.audit)if(actions.has(row.action))count(audit,[row.action==='Imported paid sale'?'Issued receipt':row.action,row.ref],1);
  for(const b of s.invoices){
    count(audit,['Issued receipt',b.id],-1);
    if(b.voided)count(audit,['Voided receipt',b.id],-1);
  }
  for(const b of s.purchases||[])count(audit,['Recorded purchase',b.id],-1);
  for(const n of s.creditNotes||[])count(audit,['Issued credit note',n.id],-1);
  for(const n of s.debitNotes||[])count(audit,['Issued debit note',n.id],-1);
  check(!audit.size,'document audit references');
  const totals=new Map(),expenses=new Map();
  for(const a of s.audit)if(a.action==='Recorded expense')count(expenses,a.ref,1);
  for(const j of s.journal){
    for(const [account,debit,credit] of j.lines)
      totals.set(account,(totals.get(account)??0n)+BigInt(debit)-BigInt(credit));
    let lines=j.lines;
    if(j.type==='Stock purchase'||j.type==='Expense'){
      // Legacy stock receipts do not record a separate payment method.
      check(lines.length===2&&['Cash','Bank clearing'].includes(lines[1][0])&&lines[1][2]>0,'payment account');
      if(j.type==='Expense'){
        count(expenses,j.ref,-1);
        check(lines[0][0]==='Operating expenses'&&lines[0][1]===lines[1][2]&&j.ref,'expense');
        continue;
      }
      lines=[lines[0],['Paid from',0,lines[1][2]]];
    }
    count(postings,[j.type,j.ref,j.date,lines],-1);
  }
  check(!postings.size&&!expenses.size,'journal source records');
  const due=docs=>docs.reduce((n,b)=>n+(b.voided?0n:BigInt(outstanding(b))),0n);
  check((totals.get('Accounts receivable')??0n)===due(s.invoices),'receivables');
  check((totals.get('Accounts payable')??0n)===-due(s.purchases||[]),'payables');
  check((totals.get('Inventory')??0n)===s.products.reduce((n,p)=>n+BigInt(p.value),0n),'inventory control');

}
