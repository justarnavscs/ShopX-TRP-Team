import {paperReceipt} from './paper-receipt.mjs';
/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {METHODS,SPLIT_METHODS,salePayments,PERMISSIONS,accountKeys,money,today,id,initializeMoneyCore,moneyEngine,requireThat,blank,priced,outstanding,billStatus,stockState,balances,dateOffset,validateBackup,validDate,toCount,toCents,cashMovement} from './core.mjs';
import {localRequest,pickCompany,newCompany,importCompany} from './local.mjs';
import {shared,teamRequest,teamAuth} from './team-client.mjs';
import {TEAM_PERMISSION_LABELS,teamWrites} from './team-roles.mjs';
import {upiQrData} from './upi.mjs';
import {counterView} from './counter-ui.mjs';
import {matchCode,validProductPhoto,productThumbnail} from './counter.mjs';
import {amountDue,aging,report,migrate} from './erp.mjs';
import {valid as validateWorkspace} from './operations.mjs';
import {LegacyIdentityError} from './core.mjs';
import {folderVersions,drive,loadIdentity,connectDrive,disconnectDrive,driveConnected,driveClientIdKey,validClientId,verifiedBackup,unsealBackup,encryptedBackupFormat,encryptedBackupFileLimit,plainBackupFileLimit} from './drive.mjs';
import {ledgerIndex,ledgerName,centreName} from './books.mjs';
import {customerKhata,khataDraft,khataMoney,khataStatus} from './khata.mjs';
import {booksUi} from './books-ui.mjs';
await initializeMoneyCore();
const ICONS = {
  overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pos:'<path d="M4 8h16l1 10H3l1-10ZM7 8V4h10v4M7 14h4m5 0h1M3 21h18"/>',
  inventory:'<path d="m3 7 9-4 9 4v10l-9 4-9-4ZM3 7l9 4 9-4m-9 4v10M7 5l9 4"/>',
  orders:'<path d="M9 5H5v16h14V5h-4M9 3h6v4H9zm0 9h6m-6 4h6"/>',
  accounts:'<path d="M5 4h14v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm1 0v16m4-11h5m-5 4h5"/>',
  bank:'<path d="M3 9h18l-9-6-9 6Zm2 2v7m5-7v7m4-7v7m5-7v7M3 21h18"/>',
  check:'<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10zM9 12l2 2 4-4"/>',
  chat:'<path d="M20 11a8 8 0 0 1-8 8 9 9 0 0 1-4-.9L4 20l1.2-3.8A8 8 0 1 1 20 11ZM8 11h.01M12 11h.01M16 11h.01"/>',
  settings:'<path d="M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-7 2v4"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  refresh:'<path d="M20 11a8 8 0 1 0-2 6m2-11v5h-5"/>',
  trend:'<path d="m3 17 6-6 4 4 7-8m-6 0h6v6"/>',
  alert:'<path d="M10.3 4.4 2.9 18a1.6 1.6 0 0 0 1.4 2.4h15.4a1.6 1.6 0 0 0 1.4-2.4L13.6 4.4a1.9 1.9 0 0 0-3.3 0ZM12 9v4m0 4h.01"/>',
  print:'<path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7zm10-3h1"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>'
};
const icon = key => '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + ICONS[key] + '</svg>';
const links = [
  ['Books',[['overview','Overview','overview'],['vouchers','Vouchers','orders'],['chart','Chart of accounts','accounts'],['ledger','Ledger explorer','accounts'],['reports','Reports','trend']]],
  ['Trade',[['pos','Point of sale','pos'],['orders','Orders','orders'],['purchases','Purchases','inventory'],['inventory','Inventory','inventory'],['parties','Parties','accounts']]],
  ['Controls',[...(shared?[['inventory-books','Inventory accounting','inventory']]:[]),['accounting','Accounting','accounts'],['bank','Bank feed','bank'],['planning','Planning','trend'],['close','Close review','check']]],
  ['Workspace',[...(shared?[['alerts','Alerts','alert']]:[]),['verify','Verification','check'],['whatsapp','WhatsApp','chat'],['settings','Settings','settings']]]
];
const names = Object.fromEntries(links.flatMap(([,rows])=>rows.map(([key,name])=>[key,name])).concat([['privacy','Privacy policy'],['about','About ShopX']]));
const key = 'shopx-trp-v1';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatted = value => new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(value+'T12:00:00Z'));
const pretty = new Intl.NumberFormat('en-IN',{notation:'compact',maximumFractionDigits:1});
const qty = number => number.toLocaleString('en-IN');
const sum = (rows,fn) => rows.reduce((total,row)=>total+fn(row),0);
const opt = (label,value=label,isSelected=false) => '<option value="'+esc(value)+'"'+(isSelected?' selected':'')+'>'+esc(label)+'</option>';
const pill = (value,kind='') => '<span class="pill '+kind+'">'+esc(value)+'</span>';
const statusPill = value => pill(value,['Paid','In stock','Fulfilled','Matched','Received','Returned'].includes(value)?'':['Voided','Out of stock','Cancelled','Overdue'].includes(value)?'bad':['Open','Unpaid','Part paid','Low stock','Unmatched'].includes(value)?'warn':'neutral');
const numeric = v => '<td class="numeric">'+v+'</td>';
const cell = v => '<td>'+v+'</td>';
const button = (label,act,opts={}) => '<button type="'+(opts.type||'button')+'" class="button '+(opts.kind||'')+'"'+(act?' data-action="'+act+'"':'')+(opts.id?' data-id="'+esc(opts.id)+'"':'')+(opts.disabled?' disabled':'')+'>'+(opts.icon?icon(opts.icon):'')+esc(label)+'</button>';
const link = (label,hash,kind='',symbol='') => '<a class="button '+kind+'" href="#'+hash+'">'+(symbol?icon(symbol):'')+esc(label)+'</a>';
const title = (heading,description,actions='') => '<section class="page-heading"><div><h1>'+heading+'</h1><p>'+description+'</p></div>'+actions+'</section>';
const panelHead = (label,description='',action='') => '<div class="panel-head"><div><h2>'+label+'</h2>'+(description?'<p>'+description+'</p>':'')+'</div>'+action+'</div>';
const empty = label => '<p class="empty">'+label+'</p>';
const notice = label => '<p class="notice">'+label+'</p>';
const errorBox = '<p class="notice error" data-error role="alert"></p>';
const panel = content => '<section class="panel">'+content+'</section>';
const toolbar = content => '<div class="toolbar">'+content+'</div>';
const select = (name,options) => '<select name="'+name+'">'+options+'</select>';
const field = (label,content,hint='') => '<label class="field"><span>'+label+'</span>'+content+(hint?'<small>'+hint+'</small>':'')+'</label>';
function input(name,{value='',type='text',required=false,max=90,placeholder='',extra=''}={}) {
  return '<input name="'+name+'" type="'+type+'" maxlength="'+max+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'" '+(required?'required ':'')+extra+'>';
}
const decimal = (name,value='0',required=true) => input(name,{value,required,extra:'inputmode="decimal" pattern="[0-9]{1,7}([.][0-9]{1,2})?"'});
const quantity = (name,value='0') => input(name,{value,required:true,extra:'inputmode="numeric" pattern="[0-9]{1,7}"'});
const asRupees = value => (value/100).toFixed(2);
const form = (name,fields,submit,id='') => '<form data-form="'+name+'"'+(id?' data-id="'+esc(id)+'"':'')+'>'+fields+errorBox+'<div class="actions">'+button(submit,'',{kind:'primary',type:'submit'})+'</div></form>';
const table = (columns,rows,message='No records yet.') => rows.length ? '<div class="table-wrap" tabindex="0" role="region" aria-label="Scrollable data table"><table><thead><tr>'+columns.map(c=>'<th scope="col"'+(c.startsWith('~')?' class="numeric"':'')+'>'+esc(c.replace(/^~/,''))+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row+'</tr>').join('')+'</tbody></table></div>' : empty(message);
const totalRow = (name,value,grand=false) => '<div class="total-row'+(grand?' grand':'')+'"><span>'+name+'</span><strong>'+money(value)+'</strong></div>';
const panelGrid = fields => '<div class="form-grid">'+fields.join('')+'</div>';
const actions = items => '<div class="actions">'+items.join('')+'</div>';
const getFields = element => Object.fromEntries(new FormData(element));
const dataList = page => ({inventory:'products',orders:'orders',accounting:'receipts',bank:'bank',settings:'workspace'}[page]);
const filters = {products:'',orders:'',receipts:'',bank:''};
const views = {products:'',orders:'',receipts:'',bank:''};
let rangeDays=7, reportPeriod={from:'',through:''}, pendingStatement='';
const displayKey='shopx-appearance';
function applyAppearance(mode) {
  document.documentElement.dataset.appearance=mode==='solid'?'solid':'glass';
}
try { applyAppearance(localStorage.getItem(displayKey)); } catch { applyAppearance('glass'); }
const optionsForMethod = (allowAccount=false,selected='') => [...METHODS,...(allowAccount?['On account']:[])].map(m=>opt(m,m,m===selected)).join('');
let state, storageError = '', role = '', cart = new Map(), posSearch = '', receiptMode = 'sale', orderToBill = '', queryPage = '', noticeTimer;
let checkoutDraft = {}, pendingUpi = null;
const dialog = $('dialog');
let categoryFilter='', pendingCounterCode='';
const counterScanner=counterView({
  showDialog:openDialog, closeDialog, getProducts:()=>state.products, canEdit:canAddProduct,
  changeQuantity:(id,quantity)=>{changeCart(id,quantity);render();},
  addProduct:barcode=>productDialog(null,barcode),
  basket:()=>cartRows().map(r=>{
    const p=state.products.find(x=>x.id===r.id);
    return {id:r.id,name:p?.name||'Unavailable product',count:r.quantity,unit:p?.price||0};
  }).reverse(),
  describeBasket:()=>{
    try{return basketCount()+' · '+money(basketPrice().total);}
    catch{return basketCount();}
  },
  escape:esc,money,onClose:()=>document.querySelector('[data-action="counter-scan"]')?.focus()
});
let access = null, pendingWrite = null, working = false, teamLoginNeeded = false;
let company={id:'',sample:false}, companyList=[];
state = {...blank(),members:[]};
function allowed(route,workspace=state) {
  if (['privacy','about','role-exit'].includes(route)) return true;
  if (!access) return false;
  if (route==='inventory-books') return shared&&!role&&(access.owner===true||access.flags?.includes('financeRead'));
  if (!role) return access.owner || access.permissions.includes(names[route]);
  return route !== 'settings' && workspace.roles.find(r=>r.id===role)?.permissions.includes(names[route]);
}
const matchingRole = () => state.roles.find(r=>r.id===role);
const teamCan=flag=>!shared||!!(access?.owner||access?.flags?.includes(flag));
const readOnlyBooks=()=>shared&&!access?.owner&&!!access?.flags?.includes('financeRead');
let teamRoles=[], pendingCatalogue=null;
const permitted = route => requireThat(allowed(route),'This action is unavailable for your role.');
const request=shared?teamRequest:localRequest;
const openTeamAuth=shared?teamAuth($,esc,refresh,()=>!!access):null;
async function refresh() {
  try {
    const response=await request('./api/workspace');
    if(shared&&!response.access.owner)stopFolder();
    if(shared&&access&&JSON.stringify(access.flags)!==JSON.stringify(response.access.flags)) {
      recentScreens.length=0;
      closeDialog(); clearCart(); pendingWrite=null; pendingBackup=null; pendingCatalogue=null; expert.reset();
    }
    state=response.workspace; access=response.access; company=response.company; companyList=response.companies; storageError=''; teamLoginNeeded=false;
    if (role&&!matchingRole()) role='';
    if (!allowed(route())) {
      const first=links.flatMap(([,items])=>items).find(([path])=>allowed(path));
      if (first) location.hash=readOnlyBooks()?'reports':first[0];
    }
    render();
  } catch (error) {
    if([401,403].includes(error.status))recentScreens.length=0;
    if(shared&&[401,403].includes(error.status))stopFolder();
    if (shared&&error.status===401) {
      access=null; state={...blank(),members:[]}; clearCart(); pendingWrite=null; pendingBackup=null; pendingCatalogue=null; closeDialog();
      $('content').replaceChildren();
      teamLoginNeeded=true; storageError='';
      render();
      await openTeamAuth();
      return;
    }
    if ([401,403].includes(error.status)) {
      access=null;
      state={...blank(),members:[]};
      if (dialog.open) closeDialog();
    }
    storageError=error.status?error.message:shared?'Check that the ShopX server is running, then try again.':'Unable to open this browser’s data. Try refreshing.';
    render();
  }
}
async function update(route,type,payload) {
  permitted(route);
  requireThat(!readOnlyBooks(),'This role is read only.');
  requireThat(!working,'Wait for the previous change to finish.');
  const signature=JSON.stringify({type,payload});
  const envelope=pendingWrite?.signature===signature?
    pendingWrite.envelope:JSON.stringify({key:id(),type,payload,rev:state.rev});
  requireThat(!pendingWrite||pendingWrite.signature===signature,'Retry the pending action or refresh and review the workspace first.');
  pendingWrite={signature,envelope};
  working=true;
  try {
    let response;
    try { response=await request('./api/commands',envelope); }
    catch (error) {
      if (error.status&&error.status<500) throw error;
      response=await request('./api/commands',envelope);
    }
    state=response.workspace; access=response.access; storageError=''; pendingWrite=null;
    return response.result;
  } catch (error) {
    if (error.status&&error.status<500) pendingWrite=null;
    if(shared&&error.status===401) await refresh();
    if (!error.status||error.status>=500) throw new Error('The result is uncertain. Retry the same action to check before entering it again.');
    throw error;
  } finally { working=false; }
}
async function query(data) { return (await request('./api/query',JSON.stringify(data))).result; }
function toast(message) {
  clearTimeout(noticeTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  noticeTimer = setTimeout(()=>{$('toast').hidden=true;},4200);
}
function openDialog(label,html) {
  counterScanner.dismiss();
  delete document.body.dataset.shopxRoll;
  $('dialog-body').innerHTML = '<header class="dialog-head"><h2 id="dialog-title">'+esc(label)+'</h2><button type="button" class="icon-button no-print" data-action="close" aria-label="Close dialog">'+icon('close')+'</button></header>'+html;
  if (!dialog.open) dialog.showModal();
}
function closeDialog() { if (dialog.open) dialog.close(); }
dialog.addEventListener('close',()=>{ if (!dialog.open) {pendingEncryptedBackup=null;pendingBackup=null;counterScanner.closed();delete document.body.dataset.shopxRoll;$('dialog-body').replaceChildren();} });
function resetPrintFormat(){
  delete document.body.dataset.shopxRoll;
  delete document.body.dataset.shopxPaper;
}
window.addEventListener('afterprint',resetPrintFormat);
dialog.addEventListener('close',resetPrintFormat);
function route() {
  const request = location.hash.slice(1).split('/')[0] || 'overview';
  return Object.hasOwn(names,request)?request:'overview';
}
const compactLayout=matchMedia('(max-width: 760px)');
function showNav(open) {
  $('sidebar').classList.toggle('open',open);
  $('scrim').hidden=!open;
  $('menu').setAttribute('aria-expanded',String(open));
  document.querySelector('.workspace').inert=open;
  document.querySelector('.skip').inert=open;
  if (open) {
    $('sidebar').setAttribute('role','dialog');
    $('sidebar').setAttribute('aria-modal','true');
    // Visibility is immediate; the slide animation must not delay keyboard focus.
    $('close-menu').focus({preventScroll:true});
  } else {
    $('sidebar').removeAttribute('role');
    $('sidebar').removeAttribute('aria-modal');
  }
}
$('menu').innerHTML=icon('menu');
$('close-menu').innerHTML=icon('close');
$('close-menu').addEventListener('click',()=>{showNav(false);$('menu').focus();});
compactLayout.addEventListener('change',e=>{ if (!e.matches) showNav(false); });
$('sidebar').addEventListener('click',e=>{
  const link=e.target.closest('a[href]');
  if(link&&compactLayout.matches&&$('sidebar').classList.contains('open')&&link.hash===location.hash){
    showNav(false);
    $('content').focus({preventScroll:true});
  }
});
$('quick-find-icon').innerHTML=icon('search');
$('quick-find').addEventListener('click',openQuickFind);
$('menu').addEventListener('click',()=>showNav(!$('sidebar').classList.contains('open')));
$('scrim').addEventListener('click',()=>{showNav(false);$('menu').focus();});
const recentScreens=[];
function rememberScreen(page) {
  if (!access || !allowed(page) || !links.some(([,items])=>items.some(([path])=>path===page))) return;
  const existing=recentScreens.indexOf(page);
  if(existing>=0)recentScreens.splice(existing,1);
  recentScreens.unshift(page);
  recentScreens.splice(5);
}
function paintNavigation(page) {
  $('navigation').innerHTML = links.map(([group,items])=>{
    const visible=items.filter(([route])=>allowed(route));
    return visible.length?'<div class="nav-group"><p class="nav-label">'+group+'</p>'+visible.map(([path,name,symbol])=>
      '<a class="nav-item" href="#'+path+'"'+(path===page?' aria-current="page"':'')+'>'+icon(symbol)+name+'</a>').join('')+'</div>':'';
  }).join('');
  $('store-name').textContent=state.store.name;
  $('store-initials').textContent=state.store.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
  $('store-context').textContent=shared?(access?.name||'Team server'):(matchingRole()?.name||'On this device');
  $('company-picker').hidden=shared||!access;
  $('company-picker').disabled=!!role;
  const connected=!!access&&!storageError;
  $('environment').textContent=shared?(connected?'Team server':'Team Edition'):(connected?'Device storage':'Loading storage');
  $('team-signout').hidden=!shared||!access;
  $('team-refresh').hidden=!shared||!access;
  $('environment').dataset.connected=String(connected);
  $('quick-sale').hidden=!allowed('pos');
  $('quick-sale').innerHTML=icon('plus')+'New sale';
  $('crumb').textContent=names[page];
}
function metric(label,value,detail,symbol,tone='') {
  return '<div class="metric"><div class="metric-label">'+label+'<span class="metric-icon '+tone+'">'+icon(symbol)+'</span></div><strong>'+value+'</strong><small>'+detail+'</small></div>';
}
function chart() {
  const now=today(), span=rangeDays/7;
  const byDate=new Map();
  for (const j of state.journal) {
    const contribution=sum(j.lines.filter(l=>l[0]==='Sales'),l=>l[2]-l[1]);
    byDate.set(j.date,(byDate.get(j.date)||0)+contribution);
  }
  const rows=Array.from({length:7},(_,i)=>{
    const date=dateOffset(now,(i-6)*span);
    const start=dateOffset(date,1-span);
    const value=sum(Array.from({length:span},(_,day)=>dateOffset(start,day)),day=>byDate.get(day)||0);
    const label=new Intl.DateTimeFormat('en-IN',span===1?{weekday:'short',timeZone:'Asia/Kolkata'}:
      {day:'numeric',month:'short',timeZone:'Asia/Kolkata'}).format(new Date((span===1?date:start)+'T12:00:00Z'));
    return {label,value,description:span===1?formatted(date):formatted(start)+' to '+formatted(date)};
  });
  const max=Math.max(100,...rows.map(row=>Math.abs(row.value)));
  const hasLoss=rows.some(row=>row.value<0);
  const scale=hasLoss?50:100;
  const axis=hasLoss?['₹'+pretty.format(max/100),'₹0','−₹'+pretty.format(max/100)]:
    ['₹'+pretty.format(max/100),'₹'+pretty.format(max/200),'₹0'];
  const plot=rows.map((row,index)=>{
    const height=row.value?Math.max(1,Math.round(Math.abs(row.value)*scale/max)):0.7;
    const y=row.value<0?scale:scale-height;
    return '<div class="chart-day" title="'+esc(row.description)+' · '+money(row.value)+'"><div class="chart-bar"><svg width="100%" height="100%" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="'+y+'" width="40" height="'+height+'" rx="3" fill="'+(row.value<0?'#ab5153':index===6?'#08614e':'#65aa94')+'"/></svg></div><span>'+esc(row.label)+'</span></div>';
  }).join('');
  return '<div class="chart-summary"><strong>'+money(sum(rows,r=>r.value))+'</strong><span>Net sales</span></div>'+
    '<div class="chart" role="img" aria-label="'+esc(rows.map(r=>r.description+' '+money(r.value)).join(', '))+'"><div class="chart-axis">'+axis.map(a=>'<span>'+a+'</span>').join('')+'</div><div class="chart-plot"><div class="chart-lines"><i></i><i></i><i></i></div>'+plot+'</div></div>';
}
function chartRange() {
  return '<div class="range-control" role="group" aria-label="Sales chart period">'+[7,28].map(days=>
    '<button type="button" class="button flat" data-action="chart-range" data-id="'+days+'" aria-pressed="'+(rangeDays===days)+'">'+days+' days</button>').join('')+'</div>';
}
function billRows(rows) {
  return rows.map(bill=>cell(button(bill.id,'bill',{id:bill.id,kind:'flat'}))+cell(esc(bill.customer))+cell(formatted(bill.date))+cell(statusPill(billStatus(bill)))+numeric(money(bill.total)));
}
function overview() {
  const journal=balances(state);
  const todayEntries=state.journal.filter(j=>j.date===today());
  const sold=sum(todayEntries,j=>sum(j.lines.filter(l=>l[0]==='Sales'),l=>l[2]-l[1]));
  const low=state.products.filter(p=>!p.archived&&p.stock<=p.reorder).length;
  const open=state.orders.filter(o=>o.status==='Open').length;
  const late=state.orders.filter(o=>o.status==='Open'&&o.due&&o.due<today()).length;
  const due=journal['Accounts receivable'].debit-journal['Accounts receivable'].credit;
  const tasks=[
    ['orders','open','orders','Orders to fulfil','Review the order backlog',open,open?'warn':'neutral'],
    ['inventory','low','alert','Stock to reorder','Products at or below threshold',low,low?'warn':'neutral'],
    ['accounting','due','accounts','Receipts with balance','Review unpaid and part-paid sales',state.invoices.filter(b=>!b.voided&&outstanding(b)>0).length,'neutral']
  ].filter(([path])=>allowed(path));
  const canSeeSales=allowed('accounting');
  const newBooks=!state.products.length&&!state.journal.length&&!state.orders.length;
  const heroActions=actions([
    ...(allowed('vouchers')?[button('Record a voucher','compose-voucher',{kind:'primary',icon:'plus'})]:[]),
    ...(allowed('chart')?[link('Chart of accounts','chart')]:[]),
    ...(allowed('pos')?[link('Point of sale','pos')]:[])
  ]);
  const payable=journal['Accounts payable'].credit-journal['Accounts payable'].debit;
  const workflow=[
    ['ledger','accounts','Ledger explorer','Follow opening balances down to their journals.'],
    ['reports','trend','Financial statements','Review profit and loss, balance sheet, and ageing.'],
    ['planning','date','Budgets and scenarios','Compare actuals with a plan before posting.'],
    ['close','check','Close review','Reconcile control balances before locking a period.']
  ].filter(([path])=>allowed(path));
  const recent=allowed('accounting')||allowed('pos')?panel(panelHead('Recent receipts','Latest issued receipts',allowed('accounting')?link('All receipts','accounting','flat'):'')+
    table(['Receipt','Customer','Date','Status','~Total'],billRows(state.invoices.slice(0,5)),'Your first receipt will appear here.')):'';
  return title('Working desk','Accounting, trade and period controls.',actions(['<div class="date-label">'+icon('date')+formatted(today())+'</div>',button('Refresh','refresh',{kind:'flat',icon:'refresh'})]))+
    '<section class="hero"><div><h2>'+esc(state.store.name)+'</h2><p>'+
    (newBooks?'Start with a voucher, open the chart, or make a sale.':'Use today’s books, trade registers and control checks.')+'</p></div>'+
    '<div class="hero-actions">'+heroActions+'</div></section>'+
    (workflow.length?'<div class="workflow-grid">'+workflow.map(([path,symbol,name,description])=>
      '<a class="workflow-link" href="#'+path+'"><span class="queue-icon">'+icon(symbol)+'</span><div><strong>'+name+'</strong><small>'+description+'</small></div></a>').join('')+'</div>':'')+
    '<div class="metric-grid">'+(canSeeSales?metric('Sales today',money(sold),'Net of tax and reversals','trend')+
    metric('Receivables',money(due),'Outstanding customer payments','accounts')+metric('Payables',money(payable),'Outstanding supplier payments','accounts'):'')+
    (allowed('orders')?metric('Open orders',qty(open),late?qty(late)+' overdue':'Awaiting fulfilment','orders'):'')+
    '</div>'+
    '<div class="grid">'+(canSeeSales?panel(panelHead('Sales activity',rangeDays===7?'Daily totals':'Totals in four-day groups',chartRange())+chart()):'')+
    panel(panelHead('Work queue','Items needing attention')+'<div class="queue-list">'+(tasks.length?tasks.map(([path,filter,symbol,label,description,value,tone])=>
      '<a class="queue-item" href="#'+path+'/'+filter+'"><span class="queue-icon">'+icon(symbol)+'</span><span><strong>'+label+'</strong><small>'+description+'</small></span>'+pill(qty(value),tone)+'</a>').join(''):empty('Your role has no work queues.'))+'</div>')+'</div>'+
    '<div class="layout-gap">'+recent+'</div>';
}
function cartRows() { return [...cart].map(([id,quantity])=>({id,quantity})); }
function productCategories() {
  return [...new Set(state.products.filter(p=>!p.archived&&p.category).map(p=>p.category))].sort((a,b)=>a.localeCompare(b));
}
function productButtons() {
  const query=posSearch.trim().toLowerCase();
  const items=state.products.filter(p=>!p.archived&&(!categoryFilter||p.category===categoryFilter)&&[p.name,p.sku,p.barcode,p.category||''].some(v=>v.toLowerCase().includes(query)));
  return items.length?items.map(p=>'<button class="product counter-product" type="button" data-action="add-cart" data-id="'+esc(p.id)+'"'+(receiptMode==='sale'&&(!p.stock||orderToBill)?' disabled':'')+'>'+
    (validProductPhoto(p.photo)?'<img class="counter-photo" alt="" width="96" height="96" loading="lazy" src="'+esc(p.photo)+'">':'')+
    '<b>'+esc(p.name)+'</b><small>'+esc(p.sku)+' · '+qty(p.stock)+' in stock</small><span class="product-price">'+money(p.price)+'</span></button>').join(''):
    '<div class="catalogue-empty">'+empty(state.products.length?'No matching products.':'No active products yet.'+(allowed('inventory')?' Open Inventory to add one.':''))+'</div>';
}
function basketSubtotals(breakdown) {
  return (breakdown.discount?totalRow('Items before discount',breakdown.net+breakdown.discount)+totalRow('Discount',-breakdown.discount):'')+
    totalRow('Taxable subtotal',breakdown.net)+totalRow(esc(state.store.taxLabel),breakdown.tax)+totalRow('Total',breakdown.total,true);
}
function basketPrice() {
  return priced(state,cartRows(),receiptMode==='order',checkoutDraft);
}
function syncBasketPrice(updated) {
  for(const line of updated.rows){
    const value=document.querySelector('[data-line-total="'+line.id+'"]');
    if(value)value.textContent=money(line.net+line.tax);
  }
  const box=$('basket-totals');
  if(box)box.innerHTML=basketSubtotals(updated);
}
function basketCount() {
  const units=sum(cartRows(),r=>r.quantity);
  return units ? qty(units)+(units===1?' unit in basket':' units in basket') : 'Empty basket';
}
function splitRows(data) {
  return SPLIT_METHODS.map((method,i)=>({method,amount:data['tender'+i]})).filter(r=>r.amount);
}
function splitSummary(total) {
  try {
    const paid=splitRows(checkoutDraft).reduce((sum,r)=>sum+toCents(r.amount),0);
    const left=total-paid;
    const label=left<0?'Over by':checkoutDraft.method==='Split with balance'?'Customer balance':'Remaining';
    return 'Paid '+money(paid)+' · '+label+' '+money(Math.abs(left));
  } catch(error) {return error.message;}
}
function splitFields(total) {
  const credit=checkoutDraft.method==='Split with balance';
  if(!credit&&checkoutDraft.method!=='Split')return '';
  return notice((credit?'Select a saved customer. The rest will be due from them.':'Enter two or three payments that cover the total.')+
    ' Only record payments already received. Leave unused fields blank. UPI is separate.')+
    panelGrid(SPLIT_METHODS.map((method,i)=>field(method+' (₹)',decimal('tender'+i,checkoutDraft['tender'+i]||'',false))))+
    '<p data-split-summary role="status">'+esc(splitSummary(total))+'</p>';
}
function checkoutTotal() {
  return (state.orders.find(o=>o.id===orderToBill)||basketPrice()).total;
}
function basket() {
  const order=state.orders.find(o=>o.id===orderToBill);
  if (!cart.size) return empty('Add a product or scan its barcode to begin.');
  let breakdown;
  try {breakdown=order||basketPrice();}
  catch(error) {
    if(order)return notice(esc(error.message));
    try {breakdown=priced(state,cartRows(),receiptMode==='order');} catch{return notice(esc(error.message));}
  }
  const lines=breakdown.rows.map(r=>'<div class="cart-line"><div><strong>'+esc(r.name)+'</strong><br><small>'+money(r.price)+' each</small></div><div class="quantity">'+(order?qty(r.qty):
    '<button type="button" class="icon-button" data-action="less" data-id="'+r.id+'" aria-label="Remove one '+esc(r.name)+'">−</button><input type="text" inputmode="numeric" value="'+r.qty+'" data-quantity="'+r.id+'" aria-label="Quantity for '+esc(r.name)+'"><button type="button" class="icon-button" data-action="more" data-id="'+r.id+'" aria-label="Add one '+esc(r.name)+'">+</button>')+'</div><strong data-line-total="'+r.id+'">'+money(r.net+r.tax)+'</strong></div>').join('');
  const type=receiptMode==='order'?'order':'bill';
  const canCredit=!shared||!!access?.owner;
  const savedCustomers=!order&&state.parties?.some(p=>!p.archived&&p.type!=='Supplier');
  const methods=optionsForMethod(canCredit,checkoutDraft.method)+
    opt('Split payment','Split',checkoutDraft.method==='Split')+
    (canCredit&&savedCustomers?opt('Split with balance','Split with balance',checkoutDraft.method==='Split with balance'):'');
  const formFields = receiptMode==='order' ?
    panelGrid([field('Customer',input('customer',{required:true,value:checkoutDraft.customer})),field('Due date',input('due',{type:'date',value:checkoutDraft.due}))])+
    field('Order note',input('note',{max:240,value:checkoutDraft.note})) :
    panelGrid([field('Customer',input('customer',{value:order?.customer||checkoutDraft.customer||'',placeholder:'Walk-in customer',extra:order?'readonly':''})),
      field('Payment method',select('method',methods)),
      ...(savedCustomers?[field('Saved customer',select('partyId',partyOptions('Customer',checkoutDraft.partyId,true)))]:[]),
      ...(!shared||access?.owner?[field('Payment due date',input('due',{type:'date',value:checkoutDraft.due}))]:[]),
      ...(state.costCentres?.length?[field('Cost centre',select('centre',opt('Unallocated','')+state.costCentres.map(c=>opt(c.name,c.id,c.id===checkoutDraft.centre)).join('')))]:[])]);
  const split=type==='bill'?'<div data-split>'+splitFields(breakdown.total)+'</div>':'';
  const discounts=order||shared&&!access?.owner?'':panelGrid([
    field('Percentage discount',decimal('discountPercent',checkoutDraft.discountPercent||'',false)),
    field('Additional fixed discount (₹)',decimal('discountAmount',checkoutDraft.discountAmount||'',false))
  ]);
  return '<div>'+lines+'</div><div class="layout-gap" id="basket-totals">'+basketSubtotals(breakdown)+'</div>'+
    '<div class="layout-gap">'+form(type,formFields+discounts+split,type==='order'?'Save open order':state.teamUpiEnabled&&checkoutDraft.method==='UPI'?'Show UPI QR':'Issue receipt')+'</div>';
}
function pos() {
  const labels={sale:'Current sale',order:'Order details'};
  const info=(access?.alerts?.cash?.high?'<p class="notice error" role="status">High cash: follow your company’s drawer policy.</p>':'')+(orderToBill?notice('Fulfilling '+esc(orderToBill)+' at its original quoted price.'):'');
  return title('Point of sale','Find products, scan a barcode and issue a receipt.',
    actions([button('Scan items','counter-scan',{kind:'primary',disabled:!!orderToBill}),button(receiptMode==='sale'?'Build an order':'Back to sale','toggle-mode',{disabled:!allowed('orders')}),button('Clear basket','clear-cart',{disabled:!cart.size})]))+
    '<div class="grid">'+panel(panelHead('Product catalogue','Prices exclude per-item tax.')+
      toolbar('<input id="pos-search" type="search" aria-label="Search products or scan a barcode" placeholder="Search product, SKU or scan barcode" value="'+esc(posSearch)+'">')+
      (productCategories().length?'<div class="counter-category-strip" aria-label="Catalogue categories" role="group">'+[['','All'],...productCategories().map(c=>[c,c])].map(([key,label])=>
        '<button type="button" class="button flat counter-category" data-action="counter-category" data-id="'+esc(key)+'" aria-pressed="'+String(categoryFilter===key)+'">'+esc(label)+'</button>').join('')+'</div>':'')+
      '<div id="catalogue" class="product-grid">'+productButtons()+'</div>')+
      panel(panelHead(labels[receiptMode],'<span id="basket-count">'+basketCount()+'</span>')+info+basket())+'</div>';
}
function searchable(rows,fields,query) {
  const needle=query.trim().toLowerCase();
  return rows.filter(r=>fields.some(key=>String(r[key]??'').toLowerCase().includes(needle)));
}
function searchBox(key,placeholder) {
  return '<input type="search" data-filter="'+key+'" aria-label="'+placeholder+'" placeholder="'+placeholder+'" value="'+esc(filters[key])+'">';
}
function inventoryRows() {
  const showValue=teamCan('stock');
  const rows=searchable(state.products,['name','sku','barcode','category'],filters.products).filter(p=>
    !views.products || (views.products==='low' ? !p.archived&&p.stock<=p.reorder : stockState(p)===views.products));
  return table(['Product','SKU','~Stock','~Unit price',...(showValue?['~Stock value']:[]),'Status','Actions'],
    rows.map(p=>cell('<strong>'+esc(p.name)+'</strong>'+(p.barcode?'<div class="subtle">'+esc(p.barcode)+'</div>':''))+
    cell('<code>'+esc(p.sku)+'</code>')+numeric(qty(p.stock))+numeric(money(p.price))+(showValue?numeric(money(p.value)):'')+
    cell(statusPill(stockState(p)))+cell(actions([
      ...(teamCan('products')?[button('Edit','edit-product',{id:p.id,kind:'flat'})]:[]),
      ...(teamCan('stock')?[button('Stock','stock',{id:p.id,kind:'flat',disabled:p.archived})]:[]),
      ...(shared&&access?.owner&&!role&&!p.archived?[button('Count','physical-count',{id:p.id,kind:'flat'})]:[])
    ]))),'No products match. Check the search or ask the owner to add products.');
}
function inventory() {
  const active=state.products.filter(p=>!p.archived);
  const showValue=teamCan('stock');
  return title('Inventory','Track products, quantities and reorder points.',teamCan('products')?actions([button('Add product','new-product',{kind:'primary',icon:'plus'}),
      ...(shared?[button('Import new products','catalogue-import')]:[])]):'')+
    '<div class="metric-grid">'+metric('Active products',qty(active.length),'Unique SKUs','inventory')+metric('Units in stock',qty(sum(active,p=>p.stock)),'Available for sale','pos')+
    (showValue?metric('Stock value',money(sum(state.products,p=>p.value)),'Moving weighted-average cost','accounts'):'')+
    metric('At reorder point',qty(active.filter(p=>p.stock<=p.reorder).length),'Includes out-of-stock items','alert','gold')+'</div>'+
    panel(panelHead('Products','',showValue?button('Export CSV','csv-inventory',{kind:'flat',icon:'download'}):'')+toolbar(searchBox('products','Search products or SKU')+viewSelect('products','Stock status',[['All stock',''],['At reorder point','low'],['In stock','In stock'],['Out of stock','Out of stock'],['Archived','Archived']]))+'<div id="filtered">'+inventoryRows()+'</div>')+
    (showValue?panel(panelHead('Stock movements','Most recent 25 movements',allowed('inventory-books')?link('Review valuation','inventory-books'):'')+table(['Date','SKU','Movement','Reference','~Units','~Cost change'],
      state.stockLog.slice(0,25).map(x=>cell(formatted(x.date))+cell(esc(x.sku))+cell(esc(x.type))+cell(esc(x.ref))+numeric(qty(x.quantity))+numeric(money(x.value))))):'');
}
function alerts() {
  const low=access?.alerts?.low, cash=access?.alerts?.cash;
  return title('Team alerts','Check stock levels and whether recorded cash exceeds the drawer limit.')+
    (cash?panel(panelHead('Cash drawer')+
      (cash.high?'<p class="notice error" role="status">High cash: review the drawer and follow your company’s cash handling policy.</p>':
      notice(cash.configured?'Recorded cash is within the configured limit.':'Your owner has not set a cash limit.'))+
      (access.owner&&cash.configured?notice('Estimated drawer cash: '+money(cash.estimated)+' · Limit: '+money(cash.maximum)+'. Not a physical count.') :'')):'')+
    (low?panel(panelHead('Low stock',low.length+' at or below the product reorder level.')+table(['Product','SKU','~On hand','~Reorder at'],low.map(p=>
      cell(esc(p.name))+cell(esc(p.sku))+numeric(qty(p.stock))+numeric(qty(p.reorder))),'No products are below their reorder levels.')):'');
}
function orderRows() {
  const rows=searchable(state.orders,['id','customer','status','note'],filters.orders).filter(o=>
    !views.orders || (views.orders==='overdue'?o.status==='Open'&&o.due&&o.due<today():o.status.toLowerCase()===views.orders));
  return table(['Order','Customer','Due date','Status','~Quoted total'],
    rows.map(o=>cell(button(o.id,'order-detail',{id:o.id,kind:'flat'}))+cell(esc(o.customer))+cell(o.due?formatted(o.due):'—')+
    cell(statusPill(o.status==='Open'&&o.due&&o.due<today()?'Overdue':o.status))+numeric(money(o.total))),'No matching orders.');
}
function orders() {
  return title('Orders','Follow customer orders from backlog to receipt.',allowed('pos')?button('New order','new-order',{kind:'primary',icon:'plus'}):'')+
    panel(panelHead('Order backlog','Open orders hold quoted prices. Stock moves when you fulfil them.')+toolbar(searchBox('orders','Search orders or customer')+viewSelect('orders','Order status',[['All orders',''],['Open','open'],['Overdue','overdue'],['Fulfilled','fulfilled'],['Cancelled','cancelled']]))+'<div id="filtered">'+orderRows()+'</div>');
}
function viewSelect(key,label,options) {
  return '<select data-view="'+key+'" aria-label="'+label+'">'+options.map(([text,value])=>opt(text,value,value===views[key])).join('')+'</select>';
}
function inReport(date) {
  return (!reportPeriod.from||date>=reportPeriod.from)&&(!reportPeriod.through||date<=reportPeriod.through);
}
function receiptsForReport() {
  return searchable(state.invoices,['id','customer','code'],filters.receipts).filter(b=>
    inReport(b.date)&&(!views.receipts||(views.receipts==='due'?!b.voided&&outstanding(b)>0:billStatus(b)===views.receipts)));
}
function receiptRows() {
  return table(['Receipt','Customer','Date','Status','~Total'],billRows(receiptsForReport()),'No matching receipts.');
}
function cashCounts() {
  const rows=state.audit.filter(a=>a.cashCount&&inReport(a.cashCount.date)).slice(0,15).map(a=>a.cashCount);
  return table(['Cash date','~Opening float','~Expected cash','~Counted cash','~Variance'],rows.map(r=>
    cell(formatted(r.date))+numeric(money(r.opening))+numeric(money(r.expected))+numeric(money(r.counted))+numeric(money(r.variance))),
    'No cash counts for this period.');
}
function periodFilters() {
  const dateField=(label,name,value)=>field(label,input(name,{type:'date',value}));
  return '<form data-form="report-period"><div class="report-filters">'+
    dateField('From','from',reportPeriod.from)+dateField('Through','through',reportPeriod.through)+
    button('Apply dates','',{type:'submit',kind:'primary'})+button('Clear dates','clear-period',{kind:'flat'})+'</div>'+errorBox+'</form>';
}
function accounting() {
  const journal=state.journal.filter(j=>inReport(j.date)).sort((a,b)=>b.date.localeCompare(a.date));
  const period=balances({journal,ledgerAccounts:state.ledgerAccounts}), runningBalance=balances(state,reportPeriod.through||'9999-12-31');
  const net=(books,key)=>books[key].debit-books[key].credit;
  const sales=-net(period,'Sales'), cogs=net(period,'Cost of goods sold');
  const running=accountKeys(state).map(a=>({a,b:net(runningBalance,a)}));
  const periodLabel=reportPeriod.from||reportPeriod.through ?
    (reportPeriod.from?formatted(reportPeriod.from):'All earlier dates')+' to '+(reportPeriod.through?formatted(reportPeriod.through):'latest'):'All recorded dates';
  return title('Accounting','Review the ledger, reconcile cash and export reports.',actions([button('Count cash','count-cash'),button('Record expense','expense',{icon:'plus'}),button('Export journal','csv-journal',{kind:'primary',icon:'download'})]))+
    panel(panelHead('Reporting period',periodLabel)+periodFilters())+'<div class="layout-gap metric-grid">'+metric('Net sales',money(sales),'Selected period · excludes tax','trend')+metric('Gross profit',money(sales-cogs),'Selected period · excludes expenses','accounts')+
    metric('Operating result',money(report(state,reportPeriod.from,reportPeriod.through||today()).profit),'Selected period · after recorded expenses','pos')+
    metric('Receivables',money(net(runningBalance,'Accounts receivable')),'Balance through the selected end date','accounts','gold')+'</div>'+
    panel(panelHead('Receipts','Status reflects the latest payment activity.',actions([shared&&access?.owner&&!role?button('Sales transfer','sales-open'):'',button('Export receipts','csv-receipts',{kind:'flat',icon:'download'})]))+
      toolbar(searchBox('receipts','Search receipt, customer or code')+viewSelect('receipts','Receipt status',[['All receipts',''],['Balance due','due'],['Paid','Paid'],['Unpaid','Unpaid'],['Part paid','Part paid'],['Voided','Voided']]))+
      '<div id="filtered">'+receiptRows()+'</div>')+
    panel(panelHead('Cash counts','Variance between the drawer count and the expected amount.')+cashCounts())+
    panel(panelHead('Trial balance',reportPeriod.through?'Through '+formatted(reportPeriod.through):'All recorded dates')+table(['Account','~Debit balance','~Credit balance'],running.map(({a,b})=>cell(allowed('ledger')?button(ledgerName(state,a),'ledger-open',{id:a,kind:'flat'}):esc(ledgerName(state,a)))+numeric(b>0?money(b):'—')+numeric(b<0?money(-b):'—')).concat(
      [cell('<strong>Total</strong>')+numeric('<strong>'+money(sum(running,r=>Math.max(0,r.b)))+'</strong>')+numeric('<strong>'+money(sum(running,r=>Math.max(0,-r.b)))+'</strong>')])))+
    panel(panelHead('General journal','Most recent 25 entries in the selected period')+table(['Date','Reference','Account','~Debit','~Credit'],
      journal.slice(0,25).flatMap(j=>j.lines.map((l,index)=>cell(index?'':formatted(j.date))+cell(index?'':button(j.type+' · '+j.ref,'source-entry',{id:j.id,kind:'flat'}))+cell(esc(ledgerName(state,l[0])))+numeric(l[1]?money(l[1]):'—')+numeric(l[2]?money(l[2]):'—')))));
}
function bankTable() {
  const rows=searchable(state.bank,['date','description','reference','match'],filters.bank).filter(r=>
    !views.bank || (views.bank==='matched'?!!r.match:!r.match));
  return table(['Date','Description','Reference','~Amount','Status','Action'],rows.map(r=>
    cell(formatted(r.date))+cell(esc(r.description))+cell(esc(r.reference||'—'))+numeric(money(r.amount))+
    cell(r.match?pill('Matched · '+r.match):statusPill('Unmatched'))+cell(button(r.match?'Edit match':'Match','bank-match',{id:r.id,kind:'flat'}))),'No matching bank rows.');
}
function bank() {
  return title('Bank feed','Import a statement and match deposits to recorded payments.')+
    panel(panelHead('Statement import','Review statements before saving them to this company.')+
      notice('Bank access is view-only through CSV import. Matching a row records a reference without posting another payment.')+
      '<div class="layout-gap">'+form('bank-import',field('Statement CSV',input('statement',{type:'file',required:true,extra:'accept=".csv,text/csv"'}),
        'Use date,description,amount,reference. Enter dates as YYYY-MM-DD and withdrawals as negative values.'),'Review statement')+
      button('Download CSV template','csv-bank-template',{kind:'flat',icon:'download'})+'</div>')+
    panel(panelHead('Statement activity')+toolbar(searchBox('bank','Search bank activity')+viewSelect('bank','Reconciliation status',[['All rows',''],['Matched','matched'],['Unmatched','unmatched']]))+'<div id="filtered">'+bankTable()+'</div>');
}
function verification() {
  return title('Receipt verification','Check the code and phrase printed on a ShopX receipt.')+
    panel(panelHead('Find a receipt','Validates against the records stored in this workspace.')+form('verify',
      panelGrid([field('Verification code',input('code',{required:true,max:14,placeholder:'Example: 7T6WQK'})),field('Verification phrase',input('phrase',{required:true,max:70,placeholder:'Example: AMBER-CEDAR-KITE'}))]),'Check receipt')+
      '<div id="verify-result" class="layout-gap" aria-live="polite"></div>');
}
function whatsapp() {
  return title('WhatsApp desk','Preview order and receipt replies and open a message draft.')+
    panel(panelHead('Reply preview','Try a command before sharing a reply.')+
      form('whatsapp',field('Command',input('command',{required:true,max:100,placeholder:'ORDER ORD-00001'}),'Supported commands are HELP, ORDER followed by an order ID, and VERIFY followed by a code and phrase.'),'Preview reply')+
      '<div id="whatsapp-result" class="layout-gap" aria-live="polite"></div>')+
    panel(panelHead('How sharing works')+notice('ShopX prepares text for your review. Opening a draft hands the reply to WhatsApp, where you choose a recipient and confirm sending. Automated replies require a separate WhatsApp Business connection.'));
}

const folderInterval=15*60*1000;
let folderSession=null,folderStatus='';
function folderPanel(){
  if(!access?.owner||role||company.sample||typeof window.showDirectoryPicker!=='function')return '';
  return panel(panelHead('Automatic folder backups')+
    notice('Save an encrypted copy now and every 15 minutes when records change. Keep this tab open. Browser sleep can delay checks; overdue checks run when the tab resumes. Each version uses a new file. Monitor free space and keep a separate off-device copy.')+
    '<p id="folder-status" role="status">'+esc(folderStatus||'Off for this session.')+'</p>'+
    (folderSession?actions([button('Check now','folder-check'),button('Stop backups','folder-stop')]):
     button('Set up folder backups','folder-open')));
}
function stopFolder(message=''){
  if(folderSession){
    clearInterval(folderSession.timer);
    folderSession.writer.stop();
    folderSession=null;
  }
  folderStatus=message;
}
window.addEventListener('pagehide',()=>stopFolder());
function resumeFolder(){
  const session=folderSession;
  if(!session||document.visibilityState!=='visible')return;
  const elapsed=Date.now()-session.lastCheck;
  if(elapsed<0||elapsed>=folderInterval)void folderTick(session);
}
window.addEventListener('focus',resumeFolder);
window.addEventListener('online',resumeFolder);
document.addEventListener('visibilitychange',resumeFolder);
window.addEventListener('pageshow',event=>{
  if(event.persisted&&$('folder-status'))render();
});
function folderAllowed(){
  permitted('settings');
  requireThat(access?.owner&&!role&&!company.sample&&!storageError&&!working&&!pendingWrite,
    'Finish pending changes and open a live company as owner.');
}
async function folderTick(session){
  if(!session||session!==folderSession||working||pendingWrite||session.checking)return;
  session.checking=true;
  session.lastCheck=Date.now();
  try{
    const result=await session.writer.save(async()=>{
      folderAllowed();
      const response=await folderSnapshot();
      folderAllowed();
      requireThat(session.company===company.id,'Company changed.');
      return response;
    });
    if(session!==folderSession||!result)return;
    folderStatus='Verified '+result.name+' · revision '+result.rev+'.';
    const status=$('folder-status');
    if(status)status.textContent=folderStatus;
  }catch{
    if(session!==folderSession)return;
    const last=folderStatus.startsWith('Verified ')?' Last success: '+folderStatus:'';
    stopFolder('Backups stopped. The latest copy is unverified. Keep earlier files, check access and disk space, then set up again.'+last);
    toast(folderStatus);
    const status=$('folder-status');
    if(status)render();
  }finally{session.checking=false;}
}
function folderDialog(){
  folderAllowed();
  openDialog('Automatic folder backups',
    notice('Choose a private folder. ShopX keeps your passphrase in memory until you stop, reload, switch companies or close this page. Keep it separately to restore. Files are never automatically deleted.')+
    form('folder-start',panelGrid([
      field('Backup passphrase',input('pass',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'})),
      field('Confirm passphrase',input('confirm',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'}))
    ]),'Choose folder and start'));
}
async function beginFolder(data,element){
  folderAllowed();
  requireThat(data.pass===data.confirm&&data.pass.length>=12&&data.pass.length<=256,'Use matching passphrases of 12 to 256 characters.');
  const selected=company.id;
  const directory=await window.showDirectoryPicker({mode:'readwrite'});
  if(!element.isConnected||!dialog.open||selected!==company.id)return;
  folderAllowed();
  stopFolder();
  const session={company:selected,writer:folderVersions(directory,data.pass,validateWorkspace),lastCheck:0,checking:false};
  folderSession=session;
  folderStatus='Checking first backup…';
  closeDialog();
  render();
  session.timer=setInterval(()=>void folderTick(session),folderInterval);
  await folderTick(session);
}
async function folderSnapshot(){
  if(shared)return teamRequest('./api/team/backup-version');
  const {workspace,company:source}=await localRequest('./api/workspace');
  requireThat(source.id===company.id,'Company changed.');
  return {workspace,scope:source.id};
}
function settings() {
  const roleRows=state.roles.map(r=>cell(esc(r.name))+cell(esc(r.permissions.join(', ')))+
    cell(actions([button('Edit','edit-role',{id:r.id,kind:'flat'}),button('Preview','preview-role',{id:r.id,kind:'flat'})])));
  const legacy=legacyBackup();
  return title('Settings',shared?'Manage your shared company, staff and backups.':'Manage companies, backups and module roles.',shared?button('Manage staff','team-staff',{kind:'primary'}):button('Companies','companies',{kind:'primary'}))+
    folderPanel()+
    panel(panelHead('Store profile','Receipt headers are saved with each issued receipt.')+
      form('store',panelGrid([field('Store name',input('name',{value:state.store.name,required:true})),
        field('Tax registration ID',input('taxId',{value:state.store.taxId,max:40})),field('Address',input('address',{value:state.store.address,max:300})),
        field('Tax label',input('taxLabel',{value:state.store.taxLabel,required:true,max:24}))]),'Save store profile'))+
    (shared?panel(panelHead('UPI at the counter','Create an amount-specific QR at checkout. ShopX never receives UPI PINs and does not automatically verify incoming payments.',button('Merchant UPI ID','team-upi-profile',{kind:'flat'}))):'')+
    (shared&&access?.owner?panel(panelHead('Customer directory','Add customers in bulk without changing existing parties or balances.',button('Import new customers','customer-import'))):'')+
    panel(panelHead('Backups and migration')+
      (shared?
        notice('Keep an encrypted company backup on another device or manually upload it to Google Drive. ShopX Team does not sign in to Google or sync records.')+
        '<div class="layout-gap">'+actions([button('Encrypted backup','team-encrypted-backup',{kind:'primary',icon:'download'}),button('Google Drive option','team-backup-drive')])+'</div>'+
        '<div class="layout-gap"><details><summary>Plain JSON export</summary>'+notice('This file is not encrypted. Keep it in protected local storage and do not upload it to Drive.')+
        button('Download backup','backup',{icon:'download'})+'</details></div>'+
        '<div class="layout-gap">'+panelHead('Import backup','Restore a plain or encrypted ShopX company backup.')+
        (state.rev===0?form('restore',field('ShopX backup file',input('backup',{type:'file',required:true,extra:'accept=".json,application/json"'}),
          'You can restore only to an empty shared company. An encrypted file needs its passphrase.'),'Review backup'):
          notice('This company already has saved changes. To restore without overwriting it, run a new ShopX server with a separate data folder and import there.'))+'</div>'
        :
      notice('Download a local copy or encrypt a backup before sending it to Google Drive.')+
      '<div class="layout-gap">'+actions([button('Download backup','backup',{icon:'download'}),button('Google Drive backups','drive-open'),
      ...(legacy?[button('Download old browser records','legacy-backup',{icon:'download'})]:[])])+'</div>'+
      '<div class="layout-gap">'+form('restore',field('Import as a new company',input('backup',{type:'file',required:true,extra:'accept=".json,application/json"'}),
        'Choose a ShopX backup. A restore adds a separate company.'),'Review backup')+'</div>'))+
    (shared?'':panel(panelHead('Local role previews','Choose which modules a role can open.',button('Add role','new-role',{kind:'primary',icon:'plus'}))+
      notice('Role previews are workflow layouts. People who share this browser profile can leave a preview.')+
      '<div class="layout-gap">'+table(['Role','Visible modules','Actions'],roleRows)+'</div>'))+
    (shared?panel(panelHead('Team alerts','Set the recommended opening float and a maximum for the recorded drawer. A limit of ₹0 disables the cash warning.')+
      form('team-alert-settings',panelGrid([
        field('Cash warning above (₹)',decimal('maximum',asRupees(access?.alerts?.cash?.maximum||0))),
        field('Opening float (₹)',decimal('opening',asRupees(access?.alerts?.cash?.opening||0)))
      ]),'Save warning settings')):'')+
    panel(panelHead('Close an accounting period',state.booksClosed?'Locked through '+formatted(state.booksClosed):'No prior period is locked.')+
      form('lock',field('Lock through date',input('date',{type:'date',required:true,extra:'max="'+dateOffset(today(),-1)+'"'}),
        'New dated postings must be later than the closing date.'),'Close period'))+
    panel(panelHead('Activity log','Most recent 50 events')+table(['Time (IST)','Action','Reference','Details','Actor'],state.audit.slice(0,50).map(a=>
      cell(esc(new Date(a.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})))+cell(esc(a.action))+cell(esc(a.ref))+cell(esc(a.detail))+cell(esc(a.actor||'Imported backup')))));
}
function privacy() {
  if(shared)return title('Privacy policy','How ShopX Team Edition uses company information.')+
    panel('<div class="prose"><h2>Server storage</h2><p>Company records are stored in SQLite on the machine running ShopX. Email and hashed passwords are kept on that server. The owner can export company records and manage staff access.</p><h2>Barcode camera</h2><p>Camera use starts only on request. Video and barcode decoding stay on this device; only saved business data is sent to the ShopX server.</p><h2>Access</h2><p>Cashiers can make paid sales and view their own receipts. The owner controls invitations and can revoke active sessions. Team data is not available offline. Do not share the server folder or private keys.</p><h2>Exports</h2><p>Downloads can contain personal financial information. Save an encrypted backup before making a copy outside the host, and keep its passphrase separate. The owner can manually put the encrypted file in Google Drive. Team Edition does not connect to Google, sync company records, or send automated WhatsApp messages.</p></div>');
  return title('Privacy policy','How ShopX uses information on this device.')+panel('<div class="prose">'+
    '<h2>Storage</h2><p>ShopX keeps company details, parties, stock, orders, ledgers, receipts, bank statements and audit history in this browser’s IndexedDB. The hosted app serves the application files. It does not receive your accounting records.</p>'+
    '<h2>Access</h2><p>There is no account sign-in. Profiles on the same device keep separate browser databases. Anyone who can open this browser profile can use the records. Role previews are intended for configuring the interface.</p>'+
    '<h2>Barcode camera</h2><p>Camera use starts only on request. ShopX does not upload video frames.</p><h2>Exports and sharing</h2><p>Backup and CSV files, downloaded receipts and printed reports can contain personal information. Choosing Google Drive loads Google authorization and stores your encrypted backup in your Google account. ShopX keeps the Drive access token in memory. Opening a WhatsApp draft passes its previewed message to WhatsApp.</p>'+
    '<h2>Retention</h2><p>Data stays with this browser profile until you clear its site data. Export backups regularly and store them securely. Clearing browser data does not remove copies that you downloaded or shared.</p></div>');
}
function about() {
  return title('About ShopX','Trade Referencing Prototype')+panel('<div class="prose">'+
    '<h2>Retail operations</h2><p>ShopX covers billing, purchases, stock, vouchers, returns and double-entry reporting.'+(shared?' This company is shared with your invited team.':' Separate companies are kept on this browser.')+' Amounts use INR and dates use India Standard Time. The browser calculation engine is '+moneyEngine()+'.</p>'+
    '<h2>Receipt and tax scope</h2><p>Receipts include configurable line tax and an optional store tax ID. Statutory GST invoices, e-invoicing and filing require additional workflows. Payment methods record payments received elsewhere.</p>'+
    '<h2>Licensing</h2><p>ShopX source is offered under your choice of <a href="./MIT.txt">MIT</a> or <a href="./Apache-2.0.txt">Apache License 2.0</a>.</p>'+
    '<h2>Appearance</h2><p>Change how surfaces look on this browser.</p>'+button(document.documentElement.dataset.appearance==='solid'?'Use liquid glass':'Reduce transparency','appearance')+
    '<h2>Keyboard and barcode support</h2><p>Press <kbd>/</kbd> to find a screen. Use Tab to move between controls and Escape to close a dialog. In Point of sale, choose Scan items to use your camera or type a barcode. A handheld scanner can also type into the POS search box. Receipt print sizes use your system print dialog.</p></div>')+featureGuide();
}
function sourceButton(ref) {
  if(allowed('vouchers')&&state.vouchers.some(v=>v.id===ref))return button('Open voucher','view-voucher',{id:ref});
  if((allowed('accounting')||allowed('pos'))&&state.invoices.some(v=>v.id===ref))return button('Open receipt','bill',{id:ref});
  if(allowed('purchases')&&state.purchases.some(v=>v.id===ref))return button('Open purchase','purchase-view',{id:ref});
  if((allowed('purchases')&&state.debitNotes.some(n=>n.id===ref))||
    (allowed('accounting')&&state.creditNotes.some(n=>n.id===ref)))return button('Open return note','note-view',{id:ref});
  return '';
}
const expert=booksUi({readOnlyBooks,state:()=>state,period:()=>reportPeriod,allowed,permit:permitted,title,panel,heading:panelHead,actions,
  button,link,pill,table,cell,numeric,moneyRow:totalRow,field,input,select,opt,decimal,form,fields:panelGrid,
  notice,errorBox,formatted,escape:esc,dialog:openDialog,update,render,csv,openSource:sourceButton,notify:toast});
const pages={overview,pos,inventory,orders,accounting,bank,purchases:purchasesPage,parties:partiesPage,
  ...expert.pages,reports:reportsPage,verify:verification,whatsapp,settings,privacy,about,alerts};
function render() {
  const page=route();
  paintNavigation(page);
  rememberScreen(page);
  const roleBar=matchingRole()?'<div class="notice layout-gap">'+esc(matchingRole().name)+' role preview '+button('Exit preview','exit-role',{kind:'flat'})+'</div>':'';
  const warning=storageError?'<div class="notice error layout-gap" role="alert">'+esc(storageError)+'</div>':'';
  const needsAccess=!access&&!['privacy','about'].includes(page);
  const retry=button(access?'Refresh workspace':'Try again','refresh',{kind:'flat'});
  if(shared&&teamLoginNeeded&&!access){
    document.title='Team sign-in · ShopX TRP';
    if (!$('content').querySelector('[data-team-auth]')) openTeamAuth();
    return;
  }
  const readOnly=readOnlyBooks()?notice('Read-only books · Posted entries and stock values. Journal references are private report numbers, not original bills.'):'';
  $('content').innerHTML=roleBar+warning+readOnly+(needsAccess?
    title('ShopX workspace',storageError?(shared?'Check the ShopX server to continue.':'Open browser storage to continue.'):'Opening your workspace…',retry):
    allowed(page)?pages[page]():title('Module restricted','This module is unavailable for your role.'))+
    (access&&storageError?retry:'');
  document.title=names[page]+' · ShopX TRP';
  queryPage=dataList(page)||'';
}
document.querySelector('.skip').addEventListener('click', e=>{e.preventDefault();$('content').focus();});
function applyRouteFilter() {
  const filter=location.hash.slice(1).split('/')[1];
  const key=dataList(route());
  if (['products','orders','receipts','bank'].includes(key)) {
    views[key]=['low','open','due'].includes(filter)?filter:'';
    if (filter) filters[key]='';
    if (filter==='due') reportPeriod={from:'',through:''};
  }
}
window.addEventListener('hashchange',()=>{closeDialog();showNav(false);applyRouteFilter();render();$('content').focus({preventScroll:true});window.scrollTo(0,0);});
function quickLinks(term='') {
  const needle=term.trim().toLowerCase();
  const matches=v=>String(v).toLowerCase().includes(needle);
  const screens=[...links.flatMap(([,items])=>items),['privacy','Privacy policy','check'],['about','About ShopX','settings']]
    .filter(([path,name])=>allowed(path)&&matches(name))
    .map(([path,name,symbol])=>'<a class="button flat" href="#'+path+'">'+icon(symbol)+esc(name)+'</a>');
  if(!needle){
    const recent=recentScreens.filter(path=>allowed(path))
      .map(path=>links.flatMap(([,items])=>items).find(([key])=>key===path))
      .filter(Boolean).map(([path,name,symbol])=>'<a class="button flat" href="#'+path+'">'+icon(symbol)+esc(name)+'</a>');
    return (recent.length?'<p class="command-heading">Recently opened</p>'+recent.join('')+'<p class="command-heading">All screens</p>':'')+
      (screens.join('')||empty('No matching screens.'));
  }
  const records=[
    ...((allowed('ledger')?ledgerIndex(state):[]).filter(a=>matches(a.name)).map(a=>['ledger-open',a.id,'Ledger · '+a.name])),
    ...((allowed('vouchers')?state.vouchers:[]).filter(a=>matches(a.id)||matches(a.note)).map(a=>['view-voucher',a.id,'Voucher · '+a.id+' · '+a.note])),
    ...(((allowed('accounting')||allowed('pos'))?state.invoices:[]).filter(a=>matches(a.id)||matches(a.customer)).map(a=>['bill',a.id,'Receipt · '+a.id+' · '+a.customer])),
    ...((allowed('parties')?state.parties:[]).filter(a=>matches(a.id)||matches(a.name)).map(a=>['edit-party',a.id,'Party · '+a.name])),
    ...((allowed('inventory')&&teamCan('products')?state.products:[]).filter(a=>matches(a.sku)||matches(a.name)).map(a=>['edit-product',a.id,'Product · '+a.name]))
  ].slice(0,14).map(([act,id,name])=>button(name,act,{id,kind:'flat'}));
  return [...screens,...records].join('')||empty('No matching screens or records.');
}
function openQuickFind() {
  openDialog('Find in ShopX','<label class="field dialog-search"><span>Screen or record</span>'+
    '<input type="search" id="command-search" placeholder="Search ledgers, vouchers, receipts…" aria-describedby="command-help"></label>'+
    '<p id="command-help" class="command-help">Use the arrow keys to move through results, Enter to open, or Esc to close.</p>'+
    '<nav id="command-results" class="command-list" aria-label="Search results">'+quickLinks()+'</nav>');
  $('command-search').focus();
}
dialog.addEventListener('click',e=>{
  if (e.target.closest('.command-list a')) closeDialog();
  if (e.target.closest('.command-list [data-action="ledger-open"]')) closeDialog();
});

const customerReviews=new WeakMap();
function requireCustomerOwner(){
  requireThat(shared&&access?.owner&&!role,'Only the Team owner can import customers.');
}
function customerUploadDialog(){
  requireCustomerOwner();
  requireThat(!working&&!pendingWrite,'Finish the pending change before importing.');
  openDialog('Import new customers',
    notice('Enter a name for each customer. Phone (7–15 digits), GSTIN and address are optional. Keep all four columns. Duplicate names, phone numbers or GSTINs block the whole file.')+
    '<div class="layout-gap"><a class="button" href="./api/team/customers/template" download="shopx-new-customers-template.csv">Download CSV template</a></div>'+
    '<div class="layout-gap">'+form('customer-preview',field('New customers CSV',input('customerFile',{type:'file',required:true,extra:'accept=".csv,text/csv"'}),
      'UTF-8 CSV. Up to 300 customers and 200,000 bytes. No balances, credit terms or messages.'),'Preview CSV')+'</div>');
}
async function previewCustomers({customerFile},element){
  requireCustomerOwner();
  requireThat(customerFile?.size>0&&customerFile.size<=200_000,'Choose a nonempty UTF-8 CSV up to 200,000 bytes.');
  let csv;
  try{csv=new TextDecoder('utf-8',{fatal:true}).decode(await customerFile.arrayBuffer());}
  catch{throw new Error('Save the spreadsheet as a UTF-8 CSV and try again.');}
  if(!element.isConnected||!dialog.open)return;
  const {rows,errors,errorCount,signature,expires}=await teamRequest('./api/team/customers/preview',JSON.stringify({csv,rev:state.rev}));
  if(!element.isConnected||!dialog.open)return;
  if(errorCount){
    openDialog('Fix the customer CSV',
      notice('No customers were added. Showing '+qty(errors.length)+' of '+qty(errorCount)+' issues. Fix the file and preview again.')+
      table(['CSV line','What to fix'],errors.map(e=>cell(esc(e.line))+cell(esc(e.reason))))+
      '<div class="layout-gap">'+button('Choose corrected CSV','customer-import',{kind:'primary'})+'</div>');
    return;
  }
  openDialog('Review new customers',
    notice('Nothing has been saved yet. These customers start at ₹0 owed with a ₹0 credit limit. You can change limits later in Parties. Review expires in 10 minutes.')+
    table(['CSV line','Customer','Phone','GSTIN','Address'],rows.map(({line,customer:p})=>
      cell(esc(line))+cell(esc(p.name))+cell(esc(p.phone||'—'))+cell(esc(p.gstin||'—'))+cell(esc(p.address||'—'))))+
    form('customer-confirm','<label class="checkbox"><input type="checkbox" name="confirmed" required> I checked all '+qty(rows.length)+' new customer records.</label>','Confirm import')+
    button('Choose a different CSV','customer-import',{kind:'flat'}));
  customerReviews.set(dialog.querySelector('[data-form="customer-confirm"]'),{csv,expires,signature});
}
async function confirmCustomers({confirmed},element){
  requireCustomerOwner();
  const review=customerReviews.get(element);
  requireThat(review&&confirmed==='on','Review and confirm the customer list.');
  const {added}=await update('settings','customer-import',{...review,confirmed:true});
  return qty(added)+' new '+(added===1?'customer imported.':'customers imported.');
}

function catalogueUploadDialog() {
  permitted('inventory');
  requireThat(shared&&teamCan('products'),'Product importing is restricted for this role.');
  pendingCatalogue=null;
  openDialog('Import new products',
    notice('Use the CSV template and replace its example row. Importing only adds new products with zero stock; it never edits existing products.')+
    '<div class="layout-gap"><a class="button" href="./api/team/catalogue/template" download="shopx-new-products-template.csv">Download CSV template</a></div>'+
    '<div class="layout-gap">'+form('catalogue-preview',field('New products CSV',
      input('productFile',{type:'file',required:true,extra:'accept=".csv,text/csv"'}),'UTF-8 CSV. Up to 300 products and 200 KB.'),'Preview CSV')+'</div>');
}
function canAddProduct(){
  return shared?teamCan('products')&&(allowed('pos')||allowed('inventory')):allowed('inventory');
}
function productDialog(p,prefill='') {
  if(!p&&prefill)requireThat(canAddProduct(),'Adding products is restricted for your role.');
  pendingCounterCode=prefill;
  const fields=panelGrid([
    field('Product name',input('name',{value:p?.name,required:true})),
    field('SKU',input('sku',{value:p?.sku||(/^[A-Za-z0-9._-]{1,32}$/.test(prefill)?prefill.toUpperCase():''),required:true,max:32})),
    field('Barcode',input('barcode',{value:p?.barcode||prefill,max:48}),'Optional scanner code'),
    field('Category',input('category',{value:p?.category,max:40}),'Optional catalogue filter.'),
    field('Product photo',input('photoFile',{type:'file',extra:'accept="image/jpeg,image/png,image/webp"'}),'Optional. Saved as a small JPEG thumbnail.'),
    ...(validProductPhoto(p?.photo)?[field('Remove existing photo','<input type="checkbox" name="removePhoto">')]:[]),
    field('Unit price (₹)',decimal('price',asRupees(p?.price||0))),
    field('Tax rate (%)',decimal('tax',asRupees(p?.tax||0))),
    field('Reorder at (units)',quantity('reorder',p?.reorder??'5')),
    ...(p||!teamCan('stock')?[]:[field('Opening stock',quantity('stock')),field('Opening unit cost (₹)',decimal('cost'))])
  ]);
  openDialog(p?'Edit product':'Add product',(prefill?notice('The barcode is prefilled. Your current bill stays open.'):'')+form('product',fields,p?'Save changes':'Add product',p?.id)+
    (prefill?'<div class="layout-gap">'+button('Back to scanner','counter-scan',{id:prefill})+'</div>':'')+
    (p?'<div class="layout-gap">'+button(p.archived?'Restore product':'Archive product','archive',{id:p.id,kind:p.archived?'':'danger',disabled:!p.archived&&p.stock>0})+
      (!p.archived&&p.stock>0?'<p class="subtle">Products with stock can be archived after their quantity reaches zero.</p>':'')+'</div>':''));
}
const countReviews=new WeakMap();
function physicalCountDialog(id) {
  permitted('inventory');
  requireThat(shared&&access?.owner&&!role,'Only the Team owner can reconcile physical counts.');
  requireThat(!pendingWrite&&!working,'Finish the pending save before counting.');
  const p=state.products.find(p=>p.id===id&&!p.archived);
  requireThat(p,'Choose an active product.');
  openDialog('Physical count · '+p.sku,
    notice(esc(p.name)+' · '+qty(p.stock)+' on hand · '+money(p.value)+' in stock · revision '+state.rev)+
    form('count-preview',field('Units counted',quantity('counted',''),'Enter the total you counted, not the difference.')+
      (!p.stock?field('Unit cost (₹)',decimal('cost','',false),'Required only if you found stock. Use the cost, not the selling price.'):'')+
      field('Reason or count reference',input('reason',{required:true,max:100})),'Review count',id));
}
function reviewCount(preview) {
  const c=preview.count;
  const posting=c.amount>0?'Debit Inventory · Credit Stock adjustments':
    c.amount<0?'Debit Stock adjustments · Credit Inventory':
    c.delta?'Stock quantity changes only. No journal entry.':'Exact match. Only the activity log changes.';
  openDialog('Review count · '+c.sku,
    '<div class="stack">'+notice(esc(c.name)+' · '+formatted(c.date)+' (IST) · revision '+c.rev)+
    '<div class="total-row grand"><span>Units on hand → counted</span><strong>'+qty(c.stock)+' → '+qty(c.counted)+'</strong></div>'+
    '<div class="total-row"><span>Unit variance</span><strong>'+(c.delta>0?'+':'')+qty(c.delta)+'</strong></div>'+
    totalRow('Current stock value',c.value)+totalRow('Value change',c.amount)+totalRow('New stock value',c.closing,true)+
    notice((c.cost?'Unit cost: ₹'+esc(c.cost)+'. ':c.stock?'Moving weighted-average cost. ':'')+posting)+
    notice('Reason: '+esc(c.reason))+
    form('count-confirm','<label class="checkbox"><input type="checkbox" name="confirmed" required> I checked the count and the difference.</label>',
      c.delta?'Post stock adjustment':'Record matching count')+'</div>');
  const review=$('dialog-body').querySelector('form[data-form="count-confirm"]');
  countReviews.set(review,preview);
  const heading=$('dialog-title');
  heading.tabIndex=-1;
  heading.focus();
  $('dialog-body').scrollTop=dialog.scrollTop=0;
}
function stockDialog(p) {
  openDialog('Stock movement · '+p.sku,notice(esc(p.name)+' · '+qty(p.stock)+' units on hand')+'<div class="layout-gap">'+
    form('stock',panelGrid([field('Movement',select('direction',opt('Receive stock','receive')+opt('Remove stock','remove'))),
      field('Quantity',quantity('quantity','1')),field('Purchase unit cost (₹)',decimal('cost'),'Used for receiving stock.'),
      field('Paid by',select('method',optionsForMethod()),'Used for receiving stock.')])+
      field('Reason or supplier reference',input('reason',{required:true,max:100})),'Save stock movement',p.id)+'</div>');
}
function lineTable(rows,taxLabel) {
  return table(['Product','~Qty','~Unit','~'+taxLabel,'~Amount'],rows.map(r=>cell(esc(r.name)+'<div class="subtle">'+esc(r.sku)+'</div>')+
    numeric(qty(r.qty))+numeric(money(r.price))+numeric(money(r.tax))+numeric(money(r.net+r.tax))));
}
function receiptDetails(bill) {
  const view=allowed('pos')||allowed('accounting');
  requireThat(view,'Receipt details are unavailable in this role preview.');
  const manage=allowed('accounting');
  const details='<dl class="details-list"><div><dt>Receipt date</dt><dd>'+formatted(bill.date)+'</dd></div><div><dt>Customer</dt><dd>'+esc(bill.customer)+'</dd></div>'+
    (bill.saleTransferRef?'<div><dt>Original sale reference</dt><dd>'+esc(bill.saleTransferRef)+'</dd></div>':'')+
    (bill.orderId?'<div><dt>Order</dt><dd>'+esc(bill.orderId)+'</dd></div>':'')+
    (bill.due?'<div><dt>Payment due</dt><dd>'+formatted(bill.due)+'</dd></div>':'')+
    (bill.party?.gstin?'<div><dt>Customer GSTIN</dt><dd>'+esc(bill.party.gstin)+'</dd></div>':'')+
    (bill.party?.address?'<div><dt>Customer address</dt><dd>'+esc(bill.party.address)+'</dd></div>':'')+
    '<div><dt>Status</dt><dd>'+statusPill(billStatus(bill))+'</dd></div></dl>';
  const controls=[button('Print A4','print-paper',{id:'a4',icon:'print'}),button('Print A5','print-paper',{id:'a5'}),button('Print 58 mm','print-roll',{id:'58'}),button('Print 80 mm','print-roll',{id:'80'}),button('Download text','bill-text',{id:bill.id,icon:'download'})];
  if (!bill.demo&&!bill.voided&&allowed('whatsapp')) controls.push(button('Prepare WhatsApp draft','bill-draft',{id:bill.id}));
  if (manage&&!bill.voided) {
    if (outstanding(bill)>0) controls.push(button('Record payment','payment',{id:bill.id,kind:'primary'}));
    if (remainingReturn(bill,state.creditNotes).length) controls.push(button('Record sales return','sale-return',{id:bill.id}));
    if (!state.creditNotes.some(n=>n.billId===bill.id)) controls.push(button('Void receipt','void',{id:bill.id,kind:'danger'}));
  }
  openDialog('Receipt '+bill.id,
    '<div class="stack"><div><strong>'+esc(bill.store.name)+'</strong>'+(bill.store.address?'<p>'+esc(bill.store.address)+'</p>':'')+
    (bill.store.taxId?'<p>Tax ID '+esc(bill.store.taxId)+'</p>':'')+(bill.demo?'<p class="subtle">Sample receipt</p>':'')+'</div>'+
    details+(bill.voided?notice('Voided '+formatted(bill.voided.date)+' · '+esc(bill.voided.reason)):'')+
    lineTable(bill.rows,bill.store.taxLabel)+
    '<div>'+basketSubtotals(bill)+
      (bill.credit?totalRow('Credits issued',bill.credit):'')+(bill.refunded?totalRow('Refund recorded',bill.refunded):'')+
      (!bill.voided?totalRow('Balance due',outstanding(bill)):'')+'</div>'+
    (manage?noteTable(state.creditNotes.filter(n=>n.billId===bill.id),true):'')+
    (bill.payments.length?table(['Payment date','Method','~Amount'],bill.payments.map(p=>cell(formatted(p.date))+cell(esc(p.method)+(p.upiReference?'<br><small>UPI ref: '+esc(p.upiReference)+'</small>':''))+numeric(money(p.amount)))):'')+
    '<div class="notice">Verification code <strong>'+esc(bill.code)+'</strong><br>Verification phrase <strong>'+esc(bill.phrase)+'</strong></div>'+
    '<div class="no-print">'+actions(controls)+'</div></div>'+
    '<article class="counter-roll" aria-hidden="true">'+receiptText(bill).split('\n').map(line=>'<p>'+esc(line)+'</p>').join('')+'</article>'+paperReceipt(bill));
}
function receiptText(bill) {
  return [
    bill.demo?'SAMPLE RECEIPT':'SHOP RECEIPT',bill.store.name,bill.store.address,bill.store.taxId?'Tax ID '+bill.store.taxId:'',
    bill.id+' · '+formatted(bill.date),bill.customer,billStatus(bill),
    ...bill.rows.map(r=>r.name+' × '+r.qty+' — '+money(r.net+r.tax)),
    ...(bill.discount?['Discount '+money(bill.discount)]:[]),'Subtotal '+money(bill.net),bill.store.taxLabel+' '+money(bill.tax),'Total '+money(bill.total),
    ...(bill.voided?['Voided '+formatted(bill.voided.date),'Reason '+bill.voided.reason]:['Balance due '+money(outstanding(bill))]),
    ...bill.payments.filter(p=>p.upiReference).map(p=>'UPI reference '+p.upiReference),
    ...(!bill.voided?bill.payments.map(p=>'Recorded '+p.method+' '+money(p.amount)):[]),
    'Verification code '+bill.code,'Verification phrase '+bill.phrase
  ].filter(Boolean).join('\n');
}
function orderDialog(order) {
  permitted('orders');
  const open=order.status==='Open';
  const blocked=open&&order.rows.some(r=>{
    const p=state.products.find(item=>item.id===r.id);
    return !p||p.archived||p.stock<r.qty;
  });
  const details='<dl class="details-list"><div><dt>Customer</dt><dd>'+esc(order.customer)+'</dd></div><div><dt>Due date</dt><dd>'+
    (order.due?formatted(order.due):'—')+'</dd></div><div><dt>Status</dt><dd>'+statusPill(order.status)+'</dd></div>'+
    (order.note?'<div><dt>Note</dt><dd>'+esc(order.note)+'</dd></div>':'')+'</dl>';
  const controls=open?[button('Fulfil order','fulfil',{id:order.id,kind:'primary',disabled:blocked||!allowed('pos')}),
    button('Cancel order','cancel-order',{id:order.id,kind:'danger'})]:
    order.bill&&(allowed('pos')||allowed('accounting'))?[button('View '+order.bill,'bill',{id:order.bill})]:[];
  openDialog('Order '+order.id,'<div class="stack">'+details+lineTable(order.rows,state.store.taxLabel)+totalRow('Quoted total',order.total,true)+
    (blocked?notice('This order is in the backlog until enough stock is available.'):'')+actions(controls)+'</div>');
}
function changeCart(productId, step) {
  permitted('pos');
  requireThat(!orderToBill,'The contents of a quoted order are fixed.');
  const p=state.products.find(row=>row.id===productId&&!row.archived);
  requireThat(p,'This product is unavailable.');
  const next=(cart.get(productId)||0)+step;
  requireThat(next<=(receiptMode==='order'?1_000_000:p.stock),'You reached the available quantity for '+p.name+'.');
  if (next<=0) cart.delete(productId);
  else cart.set(productId,next);
}
function focusAfterRender(action, target) {
  [...document.querySelectorAll('[data-action="'+action+'"]')].find(b=>b.dataset.id===target)?.focus();
}
function clearCart() { cart.clear(); pendingUpi=null; checkoutDraft={}; orderToBill=''; posSearch=''; categoryFilter=''; pendingCounterCode=''; receiptMode='sale'; }
function paymentDialog(bill) {
  permitted('accounting');
  openDialog('Record payment · '+bill.id,notice('Balance due '+money(outstanding(bill)))+'<div class="layout-gap">'+form('payment',
    panelGrid([field('Amount (₹)',decimal('amount',asRupees(outstanding(bill)))),field('Payment method',select('method',optionsForMethod()))]),'Record payment',bill.id)+'</div>');
}
function voidDialog(bill) {
  permitted('accounting');
  openDialog('Void '+bill.id,notice('Voiding keeps the receipt in the activity record, restores its stock and reverses its ledger entries. Refund external payments before recording the void.')+
    '<div class="layout-gap">'+form('void',field('Reason',input('reason',{required:true,max:100})),'Confirm void',bill.id)+'</div>');
}
function countCashDialog() {
  permitted('accounting');
  const date=today();
  openDialog('Count drawer cash',form('cash-count',panelGrid([
    field('Cash date',input('date',{type:'date',required:true,value:date,extra:'max="'+date+'"'})),
    field('Opening float (₹)',decimal('opening')),
    field('Counted cash (₹)',decimal('counted','')),
    field('Note',input('note',{max:160}))
  ])+'<div id="cash-summary">'+cashDetails(date)+'</div>','Save cash count'));
}
function cashDetails(date) {
  const amounts=cashMovement(state.journal,date);
  return '<div class="dense-details"><div>Recorded cash in<strong>'+money(amounts.inTotal)+'</strong></div>'+
    '<div>Recorded cash out<strong>'+money(amounts.outTotal)+'</strong></div></div>';
}
function expenseDialog() {
  permitted('accounting');
  openDialog('Record operating expense',form('expense',field('Description',input('description',{required:true,max:90}))+
    panelGrid([field('Amount (₹)',decimal('amount','')),field('Paid by',select('method',optionsForMethod()))]),'Save expense'));
}
async function bankDialog(row) {
  permitted('bank');
  const candidates=await query({query:'bank-candidates',id:row.id});
  openDialog('Match bank row',notice(esc(row.description)+' · '+money(row.amount))+
    '<div class="layout-gap">'+form('match',field('Receipt with matching non-cash payment',select('match',
      opt('Leave unmatched','')+candidates.map(p=>opt(p.receipt+' · '+p.method+' · '+formatted(p.date),p.id,p.id===row.payment)).join(''))),'Save match',row.id)+'</div>');
}
function roleDialog(r) {
  permitted('settings');
  const checks=PERMISSIONS.map(permission=>'<label class="checkbox"><input type="checkbox" name="permissions" value="'+
    esc(permission)+'"'+((r?.permissions||PERMISSIONS.slice(0,1)).includes(permission)?' checked':'')+'>'+esc(permission)+'</label>').join('');
  openDialog(r?'Edit role':'Add role',form('role',field('Role name',input('name',{value:r?.name,required:true,max:60}))+panelGrid([checks]),'Save role',r?.id));
}
function legacyBackup() {
  try {
    const raw=localStorage.getItem(key);
    const saved=raw?validateBackup(JSON.parse(raw)):null;
    return saved&&!saved.demo?saved:null;
  } catch { return null; }
}
function download(filename,contents,type) {
  const url=URL.createObjectURL(new Blob([contents],{type}));
  const a=document.createElement('a');
  a.href=url; a.download=filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function protectCsv(value) {
  let text=String(value??'');
  if (typeof value!=='number'&&/^\s*[=+\-@\t\r]/.test(text)) text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
function csv(filename,rows) {
  download(filename,rows.map(row=>row.map(protectCsv).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function verifiedResult(bill) {
  if (!bill) return '<p class="notice error">No receipt matched both fields in this workspace.</p>';
  return notice('<strong>'+esc(bill.id)+' · '+esc(bill.status)+'</strong><br>'+
    formatted(bill.date)+' · '+money(bill.total)+(bill.demo?' · Sample receipt':''));
}
function shareDraft(reply) {
  return '<div class="notice"><p>'+esc(reply)+'</p></div><div class="layout-gap"><a class="button" rel="noopener noreferrer" target="_blank" href="https://wa.me/?text='+encodeURIComponent(reply)+'">Open WhatsApp draft</a></div>';
}
async function showUpiQr(payload){
  permitted('pos');
  const quote=await teamRequest('./api/team/upi-quote',JSON.stringify({rev:state.rev,sale:payload}));
  pendingUpi={payload,quote};
  if(!quote.uri.startsWith('upi://pay?'))throw new Error('Invalid UPI request.');
  openDialog('UPI payment request',
    '<div class="stack">'+
    '<strong class="upi-amount">'+money(quote.paise)+'</strong>'+
    '<p>Pay to <strong>'+esc(quote.vpa)+'</strong>. Ask the customer to check the payee in their UPI app.</p>'+
    '<img class="upi-qr" src="'+esc(upiQrData(quote.uri))+'" width="236" height="236" alt="Scan for a UPI request of '+esc(money(quote.paise))+'">'+
    '<div class="no-print"><a class="button" href="'+esc(quote.uri)+'">Open UPI app on this device</a></div>'+
    '<p class="subtle">ShopX request: '+esc(quote.id)+' · valid for 15 minutes. Do not reuse or share it after this sale.</p>'+
    notice('Scanning is not proof of payment. Check the amount and reference in your merchant UPI or bank account. Never use the customer’s screenshot to confirm payment.')+
    form('upi-confirm',field('Bank UPI transaction reference',input('upiReference',{max:35,required:true}))+
      '<label class="checkbox"><input name="upiConfirmed" type="checkbox" required> I verified the exact payment in the merchant account.</label>','Confirm and issue receipt')+
    '</div>');
}
// Transfer records live only for the lifetime of the corresponding dialog/form.
const saleFiles=new WeakMap(),saleReviews=new WeakMap();
function requireSaleOwner(){
  requireThat(shared&&access?.owner&&!role,'Only the Team owner can transfer sales.');
  requireThat(!working&&!pendingWrite,'Finish the pending change before transferring sales.');
}
async function transferDialog(){
  requireSaleOwner();
  const {files,skipped,date,template}=await teamRequest('./api/team/sales-transfer');
  requireSaleOwner();
  const count=files.reduce((n,file)=>n+file.bills,0);
  openDialog('Sales transfer','<div class="stack" data-sale-files>'+
    notice('Only '+esc(date)+' (India), regardless of the report filter. Transfer fully paid walk-in sales by Cash, Card or Bank transfer. No UPI, discounts, orders, credit, returns or voids.')+
    panelHead('Export item lines',count+' eligible receipts · '+skipped+' excluded today. This file is not a backup.')+
    actions(files.map((file,i)=>button('Download sales '+(i+1)+' · '+file.bills+' bills','sales-download',{id:String(i),icon:'download'})))+
    panelHead('Import paid sales','Use your source’s unique bill reference on each item row. Repeat the full tax-inclusive bill total for that reference. Use current unit prices before tax.')+
    button('Download blank template','sales-download',{id:'template',kind:'flat'})+
    form('sales-preview',field('Sales transfer CSV',input('transfer',{type:'file',required:true,extra:'accept=".csv,text/csv"'}),
      'Up to 50 bills, 250 lines, 64 KiB. Not the receipts report. A preview changes nothing.'),'Preview sales')+'</div>');
  saleFiles.set(dialog.querySelector('[data-sale-files]'),{files,date,template});
}
async function previewSales({transfer},element){
  requireSaleOwner();
  requireThat(transfer?.size&&transfer.size<=65536,'Choose a nonempty CSV up to 64 KiB.');
  const csv=await transfer.text();
  const result=await teamRequest('./api/team/sales-transfer/preview',JSON.stringify({csv}));
  if(!element.isConnected||!dialog.open)return;
  const {date,added,existing,total,proof,rev,expires}=result;
  const rows=added.flatMap(b=>b.items.map(i=>cell(esc(b.ref))+cell(esc(b.method))+cell(esc(i.sku))+numeric(i.quantity)+numeric(money(i.price))+numeric((i.tax/100)+'%')+numeric(money(b.total))));
  openDialog('Review sales transfer','<div class="stack">'+notice(esc(date)+' · '+added.length+(added.length===1?' new bill':' new bills')+' · '+existing.length+' already recorded. Nothing has been posted yet.')+
    (existing.length?'<details><summary>Already recorded</summary>'+table(['Reference','Receipt'],existing.map(b=>cell(esc(b.ref))+cell(esc(b.id))))+'</details>':'')+
    (added.length?table(['Reference','Method','SKU','~Units','~Price','~Tax','~Bill total'],rows)+totalRow('New sales including tax',total,true)+
      notice('Posting reduces stock and records sales and payments in the books. ShopX does not send, collect or verify money. Review expires in 10 minutes.')+
      form('sales-confirm','<label class="checkbox"><input type="checkbox" name="paid" required> I verified these payments were received and the new sales are not already in ShopX.</label>','Post paid sales'):
      button('Done','close'))+'</div>');
  if(added.length)saleReviews.set(dialog.querySelector('[data-form="sales-confirm"]'),{csv,rev,proof,expires});
}
async function confirmSales({paid},element){
  requireSaleOwner();
  const review=saleReviews.get(element);
  requireThat(review&&paid==='on','Preview the file and verify receipt of payment.');
  working=true;
  try{
    const result=await teamRequest('./api/team/sales-transfer/confirm',JSON.stringify({...review,paid:true}));
    await refresh();
    return result.added.length+(result.added.length===1?' bill':' bills')+' posted · '+result.existing.length+' already recorded.';
  }catch(error){
    if(error.status===401)await refresh();
    if(!error.status||error.status>=500)throw new Error('Result uncertain. Preview the same file again with unchanged references before retrying.');
    throw error;
  }finally{working=false;}
}
const formHandlers = {
  'folder-start':beginFolder,
  'sales-preview':previewSales,
  'sales-confirm':confirmSales,
  ...expert.forms,
  async 'team-invite'(data) {
    const result=await teamRequest('./api/team/invite',JSON.stringify({email:data.email,role:data.role}));
    openDialog('Staff invitation',notice('Share this one-time link privately with '+esc(data.email)+'. It expires in 24 hours.')+
      '<div class="layout-gap"><label class="field"><span>Invitation link</span><input id="team-invite-link" value="'+esc(result.link)+'" readonly></label>'+
      actions([button('Copy link','team-copy-invite'),button('Back to staff','team-staff',{kind:'flat'})])+'</div>');
    $('team-invite-link').select();
  },
  async 'team-alert-settings'(data){
    permitted('settings');
    await teamRequest('./api/team/alert-settings',JSON.stringify(data));
    await refresh();
    return 'Alert settings saved.';
  },
  async 'team-role'(data,element){
    permitted('settings');
    const permissions=new FormData(element).getAll('permissions');
    await teamRequest('./api/team/role',JSON.stringify({name:data.name,id:element.dataset.id,permissions}));
    await uiActions['team-staff']();
    toast('Role saved.');
  },
  async 'team-assign'(data,element){
    permitted('settings');
    await teamRequest('./api/team/staff-role',JSON.stringify({role:data.role,email:element.dataset.id}));
    await uiActions['team-staff']();
    toast('Staff permissions updated.');
  },
  async product({photoFile,removePhoto,...data},element) {
    if(photoFile?.size) data.photo=await productThumbnail(photoFile);
    else if(removePhoto==='on')data.photo='';
    const code=pendingCounterCode;
    await update('inventory','product',{...data,id:element.dataset.id});
    if(code&&route()==='pos'){
      pendingCounterCode='';
      render();counterScanner.open(code);
      toast('Product saved. Scan or type the code to add it to the bill.');
      return;
    }
    return 'Product saved.';
  },
  async 'count-preview'(data,element) {
    const preview=await teamRequest('./api/team/physical-count/preview',
      JSON.stringify({...data,id:element.dataset.id,rev:state.rev}));
    if(dialog.open&&element.isConnected)reviewCount(preview);
  },
  async 'count-confirm'(data,element) {
    const preview=countReviews.get(element);
    requireThat(preview&&data.confirmed==='on','Review and confirm the count first.');
    const ref=await update('inventory','physical-count',{...preview,confirmed:true});
    return 'Count recorded · '+ref;
  },
  async stock(data,element) {
    await update('inventory','stock',{...data,id:element.dataset.id});
    return 'Stock movement recorded.';
  },
  async bill(data) {
    if(data.method==='Split'||data.method==='Split with balance'){
      data.tenders=splitRows(data);
      SPLIT_METHODS.forEach((_,i)=>delete data['tender'+i]);
      salePayments(data,checkoutTotal());
    }
    const payload={...data,cart:cartRows(),orderId:orderToBill};
    if(shared&&state.teamUpiEnabled&&payload.method==='UPI')return showUpiQr(payload);
    const billId=await update('pos','sale',payload);
    clearCart(); render(); receiptDetails(state.invoices.find(b=>b.id===billId));
  },
  async 'upi-confirm'(data) {
    if(!pendingUpi||data.upiConfirmed!=='on')throw new Error('Confirm the payment in the merchant account first.');
    const {quote,payload}=pendingUpi;
    const billId=await update('pos','sale',{...payload,upiQuote:quote.id,upiReference:data.upiReference,upiConfirmed:true});
    clearCart(); render(); receiptDetails(state.invoices.find(b=>b.id===billId));
  },
  async 'team-upi-profile'(data) {
    permitted('settings');
    await teamRequest('./api/team/upi-profile',JSON.stringify({vpa:data.vpa}));
    await refresh();
    return data.vpa.trim()?'Merchant UPI ID saved.':'ShopX UPI QR disabled.';
  },
  async order(data) {
    permitted('pos');
    const orderId=await update('orders','order',{...data,cart:cartRows()});
    clearCart(); render(); orderDialog(state.orders.find(o=>o.id===orderId));
  },
  async payment(data,element) {
    await update('accounting','payment',{...data,id:element.dataset.id});
    render(); receiptDetails(state.invoices.find(b=>b.id===element.dataset.id));
  },
  async void(data,element) {
    await update('accounting','void',{...data,id:element.dataset.id});
    render(); receiptDetails(state.invoices.find(b=>b.id===element.dataset.id));
  },
  async expense(data) {
    await update('accounting','expense',data);
    return 'Expense recorded.';
  },
  'report-period'(data) {
    permitted(route()==='reports'?'reports':'accounting');
    requireThat((!data.from||validDate(data.from))&&(!data.through||validDate(data.through))&&
      (!data.from||!data.through||data.from<=data.through),'Choose a valid reporting period.');
    reportPeriod={from:data.from,through:data.through};
    render();
    $('content').focus({preventScroll:true});
  },
  async 'company-create'(data) { requireThat(!role&&!working,'Exit the role preview before changing companies.'); await newCompany(data.name); await activateCompany(); },
  async party(data,element) { await update('parties','party',{...data,id:element.dataset.id}); return 'Party saved.'; },
  async purchase(data,element) {
    const orderId=element.dataset.id;
    const items=purchaseInput(element);
    const id=await update('purchases','purchase',{...data,items,orderId});
    render(); purchaseDetail(id,false);
  },
  async 'purchase-order'(data,element) {
    const id=await update('purchases','purchase-order',{...data,items:purchaseInput(element)});
    render(); purchaseDetail(id,true);
  },
  async 'supplier-payment'(data,element) {
    await update('purchases','supplier-payment',{...data,id:element.dataset.id});
    render(); purchaseDetail(element.dataset.id,false);
  },
  async 'purchase-return'(data,element) { return processReturn(data,element,true); },
  async 'sale-return'(data,element) { return processReturn(data,element,false); },
  async lock(data) {
    pendingClose=data.date;
    openDialog('Confirm period close',notice('Future postings must use dates after '+formatted(data.date)+'.')+errorBox+
      button('Confirm period close','lock-confirm',{kind:'primary'}));
  },
  async 'cash-count'(data) {
    const result=await update('accounting','cash-count',data);
    return 'Cash count saved. Variance '+money(result.variance)+'.';
  },
  'customer-preview':previewCustomers,
  'customer-confirm':confirmCustomers,
  async 'catalogue-preview'({productFile},element){
    permitted('inventory');
    requireThat(shared&&teamCan('products'),'Product importing is restricted for this role.');
    requireThat(productFile?.size>0&&productFile.size<=200_000,'Choose a nonempty UTF-8 CSV file under 200 KB.');
    let csv;
    try{csv=new TextDecoder('utf-8',{fatal:true}).decode(await productFile.arrayBuffer());}
    catch{throw new Error('Save the spreadsheet as a UTF-8 CSV and try again.');}
    const review=await teamRequest('./api/team/catalogue/preview',JSON.stringify({csv}));
    if(!element.isConnected)return;
    if(review.errorCount){
      openDialog('Fix the CSV',
        notice('No products were added. Fix '+qty(review.errorCount)+' '+(review.errorCount===1?'error':'errors')+' and preview again.')+
        table(['CSV line','What to fix'],review.errors.map(e=>cell(esc(e.line))+cell(esc(e.reason))))+
        '<div class="layout-gap">'+button('Choose corrected CSV','catalogue-import',{kind:'primary'})+'</div>');
      return;
    }
    pendingCatalogue={csv,revision:review.revision,confirmation:review.confirmation,key:id()};
    openDialog('Review new products',
      notice(qty(review.total)+' new '+(review.total===1?'product':'products')+' will start at zero stock. Nothing has been saved yet.')+
      (review.total>review.rows.length?'<p class="subtle">Showing the first '+qty(review.rows.length)+' validated products.</p>':'')+
      table(['CSV line','SKU','Product','Barcode','Category','~Unit price','~Tax','~Reorder'],
        review.rows.map(({line,product:p})=>cell(esc(line))+cell(esc(p.sku))+cell(esc(p.name))+
        cell(esc(p.barcode||'—'))+cell(esc(p.category||'—'))+numeric(money(toCents(p.price)))+
        numeric(esc(p.tax)+'%')+numeric(esc(p.reorder))))+
      errorBox+'<div class="layout-gap">'+actions([button('Confirm import','catalogue-import-confirm',{kind:'primary'}),
        button('Choose a different CSV','catalogue-import')])+'</div>');
  },
  async 'bank-import'(data) {
    requireThat(data.statement?.size>0&&data.statement.size<=300_000,'Choose a nonempty CSV under 300 KB.');
    const text=await data.statement.text();
    const preview=await query({query:'bank-preview',text});
    pendingStatement=text;
    openDialog('Review bank statement',notice(esc(data.statement.name)+' · '+qty(preview.added)+' new rows. Previously imported rows will be skipped.')+
      errorBox+(preview.added?button('Confirm statement import','bank-import-confirm',{kind:'primary'}):''));
  },
  async match(data,element) {
    await update('bank','bank-match',{...data,id:element.dataset.id});
    return 'Reconciliation saved.';
  },
  async verify(data) {
    permitted('verify');
    const result=await query({...data,query:'verify'});
    if ($('verify-result')) $('verify-result').innerHTML=verifiedResult(result);
  },
  async whatsapp(data) {
    permitted('whatsapp');
    const result=await query({...data,query:'whatsapp'});
    if ($('whatsapp-result')) $('whatsapp-result').innerHTML=shareDraft(result);
  },
  async store(data) {
    await update('settings','store',data);
    return 'Store profile saved.';
  },
  async role(data,element) {
    const permissions=new FormData(element).getAll('permissions');
    await update('settings','role',{name:data.name,permissions,id:element.dataset.id});
    return 'Role saved.';
  },
  async member(data) {
    await update('settings','member',data);
    return 'Staff role saved.';
  },
  async 'drive-config'(data) {
    permitted('settings');
    const client=data.clientId.trim();
    requireThat(validClientId(client),'Enter a Google OAuth web client ID ending in apps.googleusercontent.com.');
    currentDriveClient=client;
    disconnectDrive();
    try {localStorage.setItem(driveClientIdKey,client);} catch {}
    await driveDialog();
  },
  async 'drive-save'(data) {
    permitted('settings');
    requireThat(data.pass===data.confirm,'The passphrases do not match.');
    requireThat(driveConnected(),'Connect Google Drive again.');
    requireThat(!shared&&!storageError&&!working&&!pendingWrite,'Use a ready local workspace for Drive backups.');
    const snapshot=structuredClone(state);
    await verifiedBackup(snapshot,data.pass,validateWorkspace,drive);
    await driveBackups();
    toast('Drive backup verified by downloading and decrypting it.');
  },
  async 'drive-restore'(data,element) {
    permitted('settings');
    const source=selectedDriveBackup;
    requireThat(!shared&&driveConnected()&&source,'Select a backup from the Drive list.');
    const raw=await drive.downloadVersion(source);
    const snapshot=await unsealBackup(raw,data.pass);
    if(!dialog.open||!element.isConnected||selectedDriveBackup!==source)return;
    permitted('settings');
    selectedDriveBackup=null;
    reviewBackup(snapshot);
  },
  async 'team-encrypted-save'(data,element) {
    teamBackupAllowed();
    requireThat(data.pass===data.confirm,'The two passphrases do not match.');
    const {workspace}=await teamRequest('./api/team/backup');
    const sealed=await verifiedBackup(workspace,data.pass,validateWorkspace);
    if(!element.isConnected||!dialog.open)return;
    teamBackupAllowed();
    download('shopx-team-encrypted-'+today()+'.json',sealed,'application/json');
    return 'Encrypted company backup downloaded.';
  },
  async 'team-encrypted-open'(data,element) {
    teamBackupAllowed();
    const raw=pendingEncryptedBackup;
    requireThat(raw,'Choose the encrypted backup file again.');
    const imported=await unsealBackup(raw,data.pass);
    if(!dialog.open||!element.isConnected||pendingEncryptedBackup!==raw)return;
    pendingEncryptedBackup=null;
    teamBackupAllowed();
    reviewBackup(imported);
  },
  async restore(data,element) {
    permitted('settings');
    if(shared)teamBackupAllowed();
    const limit=shared?encryptedBackupFileLimit:plainBackupFileLimit;
    requireThat(data.backup?.size>0&&data.backup.size<=limit,'Choose a nonempty ShopX JSON backup within the file size limit.');
    const raw=await data.backup.text();
    if(!element.isConnected)return;
    pendingBackup=null;
    pendingEncryptedBackup=null;
    let imported;
    try {imported=JSON.parse(raw);}
    catch {throw new Error('This file is not a valid ShopX backup. The workspace was preserved.');}
    if(shared&&imported?.format===encryptedBackupFormat){
      requireThat(globalThis.crypto?.subtle,'Use a trusted HTTPS address, or open ShopX on the host using its loopback address.');
      pendingEncryptedBackup=raw;
      openDialog('Unlock company backup',notice('Unlock this file here. Your passphrase does not go to the server or Google. Review the company details before restoring.')+
        form('team-encrypted-open',field('Backup passphrase',input('pass',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="current-password"'})),'Unlock and review'));
      return;
    }
    requireThat(data.backup.size<=plainBackupFileLimit,'Choose a plain JSON backup under 20 MB.');
    reviewBackup(imported);
  }
};
let pendingBackup=null, pendingEncryptedBackup=null, pendingClose='';
function teamBackupAllowed() {
  requireThat(shared&&access?.owner&&!role&&!storageError,'Only the owner of a connected Team workspace can manage these backups.');
}
function reviewBackup(imported) {
  try {
    imported=validateBackup(imported);
    if(shared)imported=validateWorkspace(migrate(imported));
  } catch(error) {
    if(error instanceof LegacyIdentityError)throw error;
    throw new Error('This file is not a valid ShopX backup. The workspace was preserved.');
  }
  requireThat(!imported.demo,'Choose a backup from a live store.');
  openDialog(shared?'Load company backup':'Confirm workspace import',
    notice(esc(imported.store.name)+' · '+qty(imported.products.length)+' products · '+qty(imported.invoices.length)+' receipts'+
      (shared?' · '+qty(imported.journal.length)+' journal entries. Staff accounts and UPI settings aren’t part of this backup. This replaces the empty team company.':'. This opens as a new company.'))+
    errorBox+'<div class="layout-gap">'+button('Import this backup','restore-confirm',{kind:'primary'})+'</div>');
  pendingBackup=imported;
}

function purchaseInput(el) {
  return [...el.querySelectorAll('#purchase-lines fieldset')].map(line=>{
    const values=Object.fromEntries([...line.querySelectorAll('input,select')].map(el=>[el.name,el.value]));
    return {id:values.item,qty:values.units,cost:values.cost,rate:values.rate};
  });
}
function teamRoleDialog(record=null,duplicate=false) {
  permitted('settings');
  const selected=record?.permissions??['sell'];
  const checks=Object.entries(TEAM_PERMISSION_LABELS).map(([key,label])=>'<label class="checkbox"><input type="checkbox" name="permissions" value="'+
    esc(key)+'"'+(selected.includes(key)?' checked':'')+'>'+esc(label)+'</label>').join('');
  openDialog(record&&!duplicate?'Edit role':'Create custom role',
    notice('Read-only books shows financial amounts and stock costs. Selecting it clears and disables all write permissions.')+
    form('team-role',field('Role name',input('name',{value:duplicate?record.name+' copy':record?.name,required:true,max:60}))+panelGrid([checks]),'Save role',duplicate?'':record?.id));
  const finance=dialog.querySelector('input[name="permissions"][value="financeRead"]');
  const lockWrites=()=>{
    for(const flag of teamWrites){
      const input=dialog.querySelector('input[name="permissions"][value="'+flag+'"]');
      input.disabled=finance.checked;
      if(finance.checked)input.checked=false;
    }
  };
  finance.addEventListener('change',lockWrites);lockWrites();
}
function teamRoleOptions(selected){
  return select('role',teamRoles.map(r=>opt(r.name,r.id,r.id===selected)).join(''));
}
async function processReturn(data,element,purchase) {
  const items=Object.entries(data).filter(([k,val])=>k.startsWith('return-')&&Number(val)>0)
    .map(([k,qty])=>({id:k.slice(7),qty}));
  const id=await update(purchase?'purchases':'accounting',purchase?'purchase-return':'sale-return',{...data,items,id:element.dataset.id});
  render(); noteDetail(id);
}
async function runForm(e) {
  const element=e.target.closest('form[data-form]');
  if (!element) return;
  e.preventDefault();
  const submitter=e.submitter;
  if (submitter?.disabled) return;
  if (submitter) submitter.disabled=true;
  const feedback=element.querySelector('[data-error]');
  feedback.textContent='';
  try {
    const result=await formHandlers[element.dataset.form](getFields(element),element);
    if (result) { closeDialog(); render(); toast(result); }
  } catch(error) {
    const message=error instanceof Error?error.message:'Unable to save this change.';
    if (feedback.isConnected) feedback.textContent=message;
    else toast(message);
  } finally {
    if (submitter?.isConnected) submitter.disabled=false;
  }
}
document.addEventListener('submit',runForm);
const filteredViews={products:inventoryRows,orders:orderRows,receipts:receiptRows,bank:bankTable};
document.addEventListener('input',e=>{
  expert.inputs(e);
  if (e.target.id==='command-search') $('command-results').innerHTML=quickLinks(e.target.value);
  if (e.target.name==='date'&&e.target.closest('form[data-form="cash-count"]')) $('cash-summary').innerHTML=cashDetails(e.target.value);
  const checkout=e.target.closest('form[data-form="bill"],form[data-form="order"]');
  if(checkout) {
    checkoutDraft[e.target.name]=e.target.value;
    const split=checkout.querySelector('[data-split]');
    if(split){
      const status=checkout.querySelector('[data-error]');
      if(e.target.name==='method')split.innerHTML=splitFields(0);
      const summary=split.querySelector('[data-split-summary]');
      if(summary||e.target.name==='method'){
        status.textContent='';
        try {if(summary)summary.textContent=splitSummary(checkoutTotal());}
        catch(error){summary.textContent=error.message;}
      }
    }
    if(e.target.name==='method'&&state.teamUpiEnabled){
      const submit=checkout.querySelector('button[type="submit"]');
      if(submit)submit.textContent=e.target.value==='UPI'?'Show UPI QR':'Issue receipt';
    }
    if(['discountPercent','discountAmount'].includes(e.target.name)) {
      const status=checkout.querySelector('[data-error]');
      try {syncBasketPrice(basketPrice());status.textContent='';}
      catch(error){status.textContent=error.message;}
    }
  }
  if (e.target.id==='pos-search') {
    posSearch=e.target.value;
    $('catalogue').innerHTML=productButtons();
  }
  const key=e.target.dataset.filter;
  if (key&&key===queryPage&&filteredViews[key]) {
    filters[key]=e.target.value;
    $('filtered').innerHTML=filteredViews[key]();
  }
});
document.addEventListener('change',e=>{
  expert.changes(e);
  const key=e.target.dataset.view;
  if (key&&key===queryPage&&filteredViews[key]) {
    views[key]=e.target.value;
    $('filtered').innerHTML=filteredViews[key]();
  }
  if (e.target.dataset.quantity) {
    const productId=e.target.dataset.quantity;
    const old=cart.get(productId);
    try {
      const next=toCount(e.target.value);
      changeCart(productId,next-old);
      if (!next) { render(); return; }
      let updated;
      try { updated=basketPrice(); }
      catch (error) { changeCart(productId,old-next); throw error; }
      syncBasketPrice(updated);
      $('basket-count').textContent=basketCount();
      e.target.value=next;
    } catch (error) { e.target.value=old; toast(error.message); }
  }
});
document.addEventListener('keydown',e=>{
  if(!dialog.open&&$('sidebar').classList.contains('open')){
    if(e.key==='Escape'){
      e.preventDefault();showNav(false);$('menu').focus();
    }else if(e.key==='Tab'){
      const items=[...$('sidebar').querySelectorAll('a[href],button:not(:disabled)')]
        .filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
      const focused=document.activeElement;
      if(!items.includes(focused)||(e.shiftKey&&focused===items[0])||(!e.shiftKey&&focused===items.at(-1))){
        e.preventDefault();(e.shiftKey?items.at(-1):items[0])?.focus();
      }
    }
    return;
  }
  if (e.key==='/'&&access&&!e.isComposing&&!dialog.open&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.closest('input,textarea,select,[contenteditable]')) {
    e.preventDefault();
    openQuickFind();
  }
  if (dialog.open && !e.isComposing && ['ArrowDown','ArrowUp','Home','End'].includes(e.key) &&
    (e.target.id==='command-search'||e.target.closest('#command-results'))) {
    const results=[...$('command-results').querySelectorAll('a[href],button:not(:disabled)')];
    if (results.length && (e.target.id!=='command-search'||['ArrowDown','ArrowUp'].includes(e.key))) {
      e.preventDefault();
      const index=results.indexOf(document.activeElement);
      if(e.key==='ArrowDown')results[index<0?0:Math.min(index+1,results.length-1)].focus();
      else if(e.key==='ArrowUp') {
        if(index<=0)$('command-search').focus();
        else results[index-1].focus();
      } else results[e.key==='Home'?0:results.length-1].focus();
      return;
    }
  }
  if (!e.isComposing&&e.key==='Enter'&&e.target.id==='command-search') {
    e.preventDefault();
    $('command-results').querySelector('a,button')?.click();
  }
  if (e.key==='Enter'&&e.target.dataset.quantity) {
    e.preventDefault();
    e.target.blur();
    document.querySelector('[data-quantity="'+e.target.dataset.quantity+'"]')?.focus();
  }
  if (e.key==='Enter'&&e.target.id==='pos-search') {
    e.preventDefault();
    const code=posSearch.trim();
    if(!code||orderToBill) return;
    const result=matchCode(state.products,code);
    if(result.status!=='found'){
      if(result.status==='unknown'&&!state.products.some(p=>!p.archived&&p.name.toLowerCase().includes(code.toLowerCase())))counterScanner.open(result.code);
      else if(result.status==='ambiguous')toast('This code matches multiple products. Review Inventory.');
      else if(result.status==='archived')toast('This product is archived.');
      return;
    }
    try { changeCart(result.product.id,1); posSearch=''; render(); $('pos-search').focus(); }
    catch (err) { toast(err.message); }
  }
});
const uiActions = {
  'folder-open':folderDialog,
  'folder-check':()=>folderTick(folderSession),
  'folder-stop'(){stopFolder();render();},
  'sales-open':transferDialog,
  'sales-download'(index){
    requireSaleOwner();
    const {files,date,template}=saleFiles.get(dialog.querySelector('[data-sale-files]'));
    const blank=index==='template';
    download('shopx-paid-sales-'+date+'-'+(blank?'template':Number(index)+1)+'.csv',blank?template:files[index].csv,'text/csv;charset=utf-8');
  },
  ...expert.triggers,
  'customer-import':customerUploadDialog,
  'catalogue-import':catalogueUploadDialog,
  async 'catalogue-import-confirm'(){
    permitted('inventory');
    requireThat(shared&&teamCan('products')&&pendingCatalogue,'Preview the CSV again before confirming.');
    requireThat(!working&&!pendingWrite,'Finish the other pending save before importing.');
    const batch=pendingCatalogue;
    working=true;
    try {
      const result=await teamRequest('./api/team/catalogue/import',JSON.stringify(batch));
      state=result.workspace; access=result.access; storageError=''; pendingCatalogue=null;
      return qty(result.result.added)+' new '+(result.result.added===1?'product imported.':'products imported.');
    }catch(error){
      if(error.status===401)await refresh();
      if(!error.status||error.status>=500)throw new Error('The import could not be confirmed. Retry this same confirmation before choosing another file.');
      throw error;
    }finally{working=false;}
  },
  async 'team-upi-profile'(){
    permitted('settings');
    const {vpa}=await teamRequest('./api/team/upi-profile');
    openDialog('Merchant UPI ID',notice('Use the VPA supplied by your bank or UPI acquirer. Double-check the receiving account. Leave it blank to turn off ShopX payment requests.')+
      form('team-upi-profile',field('Company UPI ID',input('vpa',{value:vpa,max:128,placeholder:'shop@bank'})),'Save UPI ID'));
  },
  'counter-scan'(code){
    permitted('pos');requireThat(!orderToBill,'The contents of a quoted order are fixed.');
    pendingCounterCode='';counterScanner.open(code);
  },
  'counter-category'(key){
    permitted('pos');categoryFilter=key;
    for(const button of document.querySelectorAll('[data-action="counter-category"]'))button.setAttribute('aria-pressed',String(button.dataset.id===key));
    $('catalogue').innerHTML=productButtons();
  },
  'print-roll'(width){
    if(!['58','80'].includes(width)||!dialog.open||!dialog.querySelector('.counter-roll'))return;
    resetPrintFormat();
    document.body.dataset.shopxRoll=width;
    window.print();
  },
  'print-paper'(format){
    if(!['a4','a5'].includes(format)||!dialog.open||!dialog.querySelector('.paper-receipt'))return;
    resetPrintFormat();
    document.body.dataset.shopxPaper=format;
    window.print();
  },
  async 'team-staff'(){
    permitted('settings');
    const {staff,invites,roles}=await teamRequest('./api/team/staff');
    teamRoles=roles;
    const byId=id=>roles.find(r=>r.id===id);
    const people=[...staff.map(a=>({...a,status:a.active?'Active':'Revoked'})),...invites.map(a=>({...a,status:'Invite pending'}))];
    openDialog('Manage staff',notice('Invite staff and choose what each person can do. Only you can manage roles, settings and backups. Read-only books reveal amounts and stock costs.')+
      '<div class="layout-gap">'+form('team-invite',panelGrid([
        field('Staff email',input('email',{type:'email',required:true,max:254})),field('Role',teamRoleOptions('counter'))]),'Create invite')+'</div>'+
      '<div class="layout-gap">'+table(['Email','Status','Role','Action'],people.map(a=>cell(esc(a.email))+cell(esc(a.status))+cell(esc(byId(a.role)?.name||'Staff'))+
        cell(actions([...(a.status==='Active'?[button('Change role','team-assign',{kind:'flat',id:a.email})]:[]),
        ...(a.status!=='Revoked'?[button('Revoke','team-revoke',{kind:'flat',id:a.email})]:[])]))), 'No staff accounts or pending invitations.')+'</div>'+
      '<div class="layout-gap">'+panelHead('Role templates and custom roles','Start from a template, or select your own permissions.',button('Add custom role','team-role-new',{kind:'primary'}))+
      table(['Role','Permissions','Actions'],roles.map(r=>cell(esc(r.name)+(r.template?'<div class="subtle">Template</div>':''))+
        cell(r.permissions.map(k=>esc(TEAM_PERMISSION_LABELS[k])).join('<br>'))+cell(actions([
          button(r.template?'Copy template':'Edit','team-role-edit',{kind:'flat',id:r.id}),
          ...(!r.template?[button('Delete','team-role-delete',{kind:'flat',id:r.id})]:[])
        ]))))+'</div>');
  },
  'team-role-new':()=>teamRoleDialog(),
  'team-role-edit'(id){
    const record=teamRoles.find(r=>r.id===id);
    if(record)teamRoleDialog(record,!!record.template);
  },
  'team-role-delete'(id){
    permitted('settings');
    const record=teamRoles.find(r=>r.id===id);
    if(record)openDialog('Delete custom role',notice('Delete '+esc(record.name)+'? Reassign active staff first.')+errorBox+
      button('Confirm delete','team-role-delete-confirm',{kind:'danger',id}));
  },
  async 'team-role-delete-confirm'(id){
    await teamRequest('./api/team/role-delete',JSON.stringify({id}));
    await uiActions['team-staff']();
    toast('Role deleted.');
  },
  async 'team-assign'(email){
    permitted('settings');
    const {staff}=await teamRequest('./api/team/staff');
    const person=staff.find(a=>a.email===email&&a.active);
    requireThat(person,'Choose an active staff member.');
    openDialog('Change staff role',notice(esc(email))+form('team-assign',field('New role',teamRoleOptions(person.role)),'Save role',email));
  },
  'team-revoke'(email){
    permitted('settings');
    openDialog('Revoke access',notice(esc(email)+' will lose access immediately, including active sessions or a pending invite.')+errorBox+
      button('Confirm revoke','team-revoke-confirm',{kind:'danger',id:email}));
  },
  async 'team-revoke-confirm'(email){
    await teamRequest('./api/team/revoke',JSON.stringify({email}));
    await uiActions['team-staff']();
    toast('Staff access revoked.');
  },
  async 'team-copy-invite'(){
    const input=$('team-invite-link'); input.select();
    try{await navigator.clipboard.writeText(input.value);toast('Invite link copied.');}
    catch{toast('Copy the selected link to share it.');}
  },
  async 'team-signout'(){
    stopFolder();
    await teamRequest('./api/auth/logout','{}');
    recentScreens.length=0;
    clearCart(); pendingWrite=null; pendingBackup=null; pendingCatalogue=null; access=null; teamLoginNeeded=true;
    closeDialog(); $('content').replaceChildren();
    location.replace(location.pathname);
  },

  close:closeDialog,
  print:()=>{delete document.body.dataset.shopxRoll;window.print();},
  companies:companyDialog,
  'drive-open':driveDialog,
  async 'drive-connect'() {
    permitted('settings');
    await connectDrive(currentDriveClient);
    await driveBackups();
  },
  'drive-disconnect'() {disconnectDrive();return driveDialog();},
  'drive-select':restoreDriveDialog,
  'drive-older':()=>showDrivePage(1),
  'drive-newer':()=>showDrivePage(-1),
  async 'company-switch'(id) { requireThat(!role&&!working,'Exit the role preview before changing companies.'); await pickCompany(id); await activateCompany(); },
  'khata-review':khataReview,
  'khata-copy':khataCopy,
  'new-party':()=>partyDialog(),
  'edit-party':id=>partyDialog(state.parties.find(p=>p.id===id)),
  'new-purchase':()=>purchaseDialog('bill'),
  'new-purchase-order':()=>purchaseDialog('order'),
  'purchase-view':id=>purchaseDetail(id,false),
  'purchase-order-view':id=>purchaseDetail(id,true),
  'purchase-receive':id=>purchaseDialog('bill',state.purchaseOrders.find(o=>o.id===id&&o.status==='Open')),
  'purchase-cancel'(id) { openDialog('Cancel purchase order',notice('The record stays in the register.')+errorBox+
    button('Confirm cancellation','purchase-cancel-confirm',{kind:'danger',id})); },
  async 'purchase-cancel-confirm'(id) { await update('purchases','purchase-cancel',{id}); return 'Purchase order cancelled.'; },
  'purchase-add-line'() { if ($('purchase-lines').children.length<100) $('purchase-lines').insertAdjacentHTML('beforeend',purchaseLine()); },
  'supplier-payment':supplierPaymentDialog,
  'purchase-return':id=>returnDialog(id,true),
  'sale-return':id=>returnDialog(id,false),
  'note-view':noteDetail,
  async 'lock-confirm'() { await update('settings','lock',{date:pendingClose}); return 'Period closed.'; },
  'csv-financial'() {
    permitted('reports');
    requireThat(!readOnlyBooks(),'This role cannot export reports.');
    const through=reportPeriod.through||today(), r=report(state,reportPeriod.from,through);
    csv('shopx-financial-'+through+'.csv',[['Report','Account','Amount INR'],
      ...Object.entries(r.period).map(([a,v])=>['Period movement · debit positive',ledgerName(state,a),v/100]),
      ['Profit and loss','Operating result',r.profit/100],
      ...r.assets.map(([a,v])=>['Assets',a,v/100]),
      ...[...r.liabilities,...r.equity].map(([a,v])=>['Liabilities & equity',a,v/100])]);
  },
  'chart-range'(days) {
    rangeDays=Number(days)===28?28:7; render(); focusAfterRender('chart-range',days);
  },
  'count-cash':countCashDialog,
  'clear-period'() { reportPeriod={from:'',through:''}; render(); focusAfterRender('clear-period',undefined); },
  appearance() {
    const mode=document.documentElement.dataset.appearance==='solid'?'glass':'solid';
    applyAppearance(mode);
    try {localStorage.setItem(displayKey,mode);} catch {}
    render();
    document.querySelector('[data-action="appearance"]')?.focus();
  },
  'new-product':()=>{permitted('inventory');requireThat(teamCan('products'),'You do not have product edit access.');productDialog();},
  'edit-product':p=>{permitted('inventory');requireThat(teamCan('products'),'You do not have product edit access.');productDialog(state.products.find(r=>r.id===p));},
  'physical-count':physicalCountDialog,
  stock:p=>{permitted('inventory');requireThat(teamCan('stock'),'You do not have stock edit access.');stockDialog(state.products.find(r=>r.id===p));},
  async archive(productId) {
    await update('inventory','archive',{id:productId});
    return 'Product status updated.';
  },
  'clear-cart'() { clearCart(); render(); },
  'toggle-mode'() {
    permitted('orders');
    if (orderToBill) clearCart();
    receiptMode=receiptMode==='sale'?'order':'sale'; render();
  },
  'new-order'() {
    permitted('orders'); permitted('pos');
    clearCart(); receiptMode='order'; location.hash='pos';
  },
  'add-cart': p=>stepCart(p,1,'add-cart'),
  more:p=>stepCart(p,1,'more'),
  less:p=>stepCart(p,-1,'less'),
  bill:billId=>receiptDetails(state.invoices.find(b=>b.id===billId)),
  'bill-text':billId=>{requireThat(allowed('pos')||allowed('accounting'),'Receipt details are restricted.');download(billId+'.txt',receiptText(state.invoices.find(b=>b.id===billId)),'text/plain;charset=utf-8');},
  'bill-draft'(billId) {
    permitted('whatsapp');
    const bill=state.invoices.find(b=>b.id===billId&&!b.demo&&!b.voided);
    requireThat(bill&&(allowed('pos')||allowed('accounting')),'This receipt is unavailable for sharing.');
    const reply=bill.store.name+' · Receipt '+bill.id+' · '+money(bill.total)+' · '+billStatus(bill)+'.';
    openDialog('WhatsApp draft',shareDraft(reply));
  },
  payment:billId=>paymentDialog(state.invoices.find(b=>b.id===billId)),
  void:billId=>voidDialog(state.invoices.find(b=>b.id===billId)),
  expense:expenseDialog,
  'order-detail':orderId=>orderDialog(state.orders.find(o=>o.id===orderId)),
  fulfil(orderId) {
    permitted('orders'); permitted('pos');
    const order=state.orders.find(o=>o.id===orderId&&o.status==='Open');
    requireThat(order,'This order is unavailable.');
    const rows=order.rows.map(r=>({id:r.id,quantity:r.qty}));
    priced(state,rows);
    clearCart(); rows.forEach(r=>cart.set(r.id,r.quantity)); orderToBill=orderId; closeDialog(); location.hash='pos';
  },
  'cancel-order'(orderId) {
    permitted('orders');
    openDialog('Cancel '+orderId,notice('This will remove the order from the open backlog. Its history will remain visible.')+
      '<p class="notice error" data-error role="alert"></p><div class="layout-gap">'+button('Confirm cancellation','cancel-order-confirm',{id:orderId,kind:'danger'})+'</div>');
  },
  async 'cancel-order-confirm'(orderId) {
    await update('orders','cancel-order',{id:orderId});
    return 'Order cancelled.';
  },
  'bank-match':rowId=>bankDialog(state.bank.find(r=>r.id===rowId)),
  async 'bank-import-confirm'() {
    requireThat(pendingStatement,'Choose the statement again.');
    const added=await update('bank','bank-import',{text:pendingStatement});
    pendingStatement='';
    return added+' bank '+(added===1?'row':'rows')+' imported.';
  },
  'csv-bank-template'() { permitted('bank'); csv('shopx-bank-template.csv',[['date','description','amount','reference'],[today(),'Example settlement',125,'DEMO-001']]); },
  'csv-inventory'() {
    permitted('inventory');
    csv('shopx-inventory.csv',[['sku','product','barcode','quantity','unit price INR','inventory value INR','status'],
      ...state.products.map(p=>[p.sku,p.name,p.barcode,p.stock,p.price/100,p.value/100,stockState(p)])]);
  },
  'csv-journal'() {
    permitted('accounting');
    csv('shopx-journal.csv',[['date','type','reference','account','debit INR','credit INR'],
      ...state.journal.filter(j=>inReport(j.date)).flatMap(j=>j.lines.map(([account,debit,credit])=>[j.date,j.type,j.ref,ledgerName(state,account),debit/100,credit/100]))]);
  },
  'csv-receipts'() {
    permitted('accounting');
    csv('shopx-receipts.csv',[['receipt','date','customer','status','subtotal INR','tax INR','total INR','balance INR'],
      ...receiptsForReport().map(b=>[b.id,b.date,b.customer,billStatus(b),b.net/100,b.tax/100,b.total/100,b.voided?'':outstanding(b)/100])]);
  },
  'team-encrypted-backup'() {
    teamBackupAllowed();
    requireThat(globalThis.crypto?.subtle,'Use a trusted HTTPS address, or open ShopX on the host using its loopback address.');
    openDialog('Encrypted company backup',notice('The file is encrypted in this browser. It includes company records, not staff accounts, sessions or merchant settings. Keep the passphrase somewhere separate from the file. If you lose it, ShopX cannot unlock the backup.')+
      form('team-encrypted-save',panelGrid([
        field('Backup passphrase',input('pass',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'})),
        field('Confirm passphrase',input('confirm',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'}))
      ]),'Download encrypted backup'));
  },
  'team-backup-drive'() {
    teamBackupAllowed();
    openDialog('Store an encrypted backup in Google Drive',
      notice('Download an encrypted backup below, then open Google Drive separately and upload only the encrypted JSON file. Keep its passphrase somewhere else. To recover, download the file from Drive and open it in Settings on a new, empty Team host. This is not live synchronisation.')+
      button('Create encrypted backup','team-encrypted-backup',{kind:'primary',icon:'download'}));
  },
  async backup() {
    permitted('settings');
    requireThat(!storageError,'The current workspace cannot be read for export.');
    if(shared)teamBackupAllowed();
    const current=shared?(await teamRequest('./api/team/backup')).workspace:state;
    const snapshot={...current};
    delete snapshot.teamUpiEnabled;
    download('shopx-backup-'+today()+'.json',JSON.stringify(snapshot,null,2),'application/json');
  },
  'legacy-backup'() {
    permitted('settings');
    const saved=legacyBackup();
    requireThat(saved,'There are no live browser records to export.');
    download('shopx-browser-backup-'+today()+'.json',JSON.stringify(saved),'application/json');
  },
  async refresh() {
    requireThat(!working,'Wait for the current request to finish.');
    pendingWrite=null;
    await refresh();
  },
  revoke(email) {
    permitted('settings');
    openDialog('Revoke staff access',notice(esc(email)+' will lose access to shop records.')+
      '<p class="notice error" data-error role="alert"></p>'+button('Confirm revocation','revoke-confirm',{id:email,kind:'danger'}));
  },
  async 'revoke-confirm'(email) {
    await update('settings','revoke',{email});
    return 'Staff access revoked.';
  },
  async 'restore-confirm'() {
    requireThat(pendingBackup,'Select the backup again.');
    permitted('settings');
    if(shared){teamBackupAllowed();await teamRequest('./api/team/import',JSON.stringify({workspace:pendingBackup}));}else await importCompany(pendingBackup);
    pendingBackup=null;
    await activateCompany();
    toast(shared?'Company backup loaded.':'Backup restored as a separate company.');
  },
  'new-role':()=>roleDialog(),
  'edit-role':r=>roleDialog(state.roles.find(row=>row.id===r)),
  'preview-role'(r) {
    permitted('settings');
    stopFolder();role=r; clearCart(); closeDialog();
    const first=links.flatMap(([,items])=>items).find(([path])=>allowed(path));
    location.hash=first?.[0]||'about'; render();
  },
  'exit-role'() { role=''; clearCart(); location.hash='settings'; render(); }
};
function stepCart(productId,step,action) {
  changeCart(productId,step); render(); focusAfterRender(action,productId);
}
document.addEventListener('click',async e=>{
  const target=e.target.closest('[data-action]');
  if (!target||target.disabled) return;
  if (target.dataset.action==='voucher-line-remove') { expert.removeLine(target); return; }
  if (target.dataset.action==='purchase-remove-line') {
    const line=target.closest('fieldset');
    if (line.parentElement.children.length>1) line.remove();
    return;
  }
  const action=uiActions[target.dataset.action];
  if (!action) return;
  const guard=target.dataset.action.endsWith('confirm')||target.dataset.action==='archive'||target.dataset.action==='refresh'||target.dataset.action==='drive-connect'||target.dataset.action==='toggle-ledger'||target.dataset.action==='inline-ledger';
  if (guard) target.disabled=true;
  try {
    const result=await action(target.dataset.id);
    if (result) {closeDialog();render();toast(result);}
  } catch(error) {
    const feedback=dialog.open&&dialog.querySelector('[data-error]');
    if (feedback) feedback.textContent=error.message;
    else toast(error.message);
  } finally { if (guard&&target.isConnected) target.disabled=false; }
});
function companyDialog() {
  openDialog('Companies',panelHead('Open a workspace')+
    '<div class="company-list">'+companyList.map(c=>'<button type="button" class="button '+(c.id===company.id?'selected':'')+
      '" data-action="company-switch" data-id="'+esc(c.id)+'">'+esc(c.name)+'</button>').join('')+'</div>'+
    '<div class="layout-gap">'+panelHead('Start a separate company')+form('company-create',field('Company name',input('name',{required:true})),'Create company')+'</div>');
}
async function activateCompany() {
  stopFolder();
  recentScreens.length=0;
  pendingWrite=null; role=''; clearCart(); closeDialog(); expert.reset(); reportPeriod={from:'',through:''};
  if (route()!=='overview') location.hash='overview';
  await refresh();
}
function partyOptions(type,selected='',optional=false) {
  return opt(optional?'Walk-in or unlisted':'Choose a '+type.toLowerCase(),'')+
    state.parties.filter(p=>!p.archived&&(p.type===type||p.type==='Both')).map(p=>opt(p.name,p.id,p.id===selected)).join('');
}
const canReviewKhata=()=>access?.owner===true&&!role&&allowed('parties');
function khataPanel() {
  if(!canReviewKhata())return '';
  const {customers,unlinked,asOf}=customerKhata(state);
  const rows=customers.map(r=>cell(button(r.name,'khata-review',{id:r.id,kind:'flat'}))+
    numeric(khataMoney(r.total))+numeric(khataMoney(r.late))+numeric(khataMoney(r.now))+
    numeric(khataMoney(r.later))+numeric(khataMoney(r.undated)));
  return panel(panelHead('Customer khata · Udhaar','Open sales as of '+formatted(asOf)+' (IST). Select a customer to review receipts and prepare a reminder.')+
    table(['Customer','~Open balance','~Overdue','~Due today','~Upcoming','~No due date'],rows,
      'No open sales linked to active customers. Choose a saved customer at checkout to track credit here.')+
    (unlinked?notice('Open receipts outside this list: '+qty(unlinked)+'. Review them in Accounting. Names alone are never matched.'):''));
}
function khataReview(partyId) {
  requireThat(canReviewKhata(),'Only the owner can review the customer khata.');
  const row=customerKhata(state).customers.find(c=>c.id===partyId);
  requireThat(row,'This balance is no longer open. Refresh Parties.');
  const rows=row.bills.map(b=>cell(button(b.id,'bill',{id:b.id,kind:'flat'}))+
    cell(b.due?formatted(b.due):'—')+cell(khataStatus[b.status])+numeric(khataMoney(b.amount)));
  openDialog('Khata · '+row.name,'<div class="stack">'+
    notice('Customer '+esc(row.id)+' · '+khataMoney(row.total)+' open. Select a receipt to review or record payment.')+
    table(['Receipt','Due date','Status','~Open'],rows)+
    field('Reminder draft','<textarea readonly rows="7" id="khata-draft">'+esc(khataDraft(row))+'</textarea>',
      'Check the recipient and amounts before sharing. Copying puts the balance on your device clipboard. Nothing is sent.')+
    actions([button('Copy reminder','khata-copy',{id:row.id,kind:'primary'})])+
    '<p role="status" id="khata-status"></p>'+errorBox+'</div>');
}
async function khataCopy(partyId) {
  const draft=$('khata-draft'), status=$('khata-status');
  requireThat(canReviewKhata()&&dialog.open&&draft&&status,'Review this balance first.');
  status.textContent='';
  try {
    const snapshot=await request('./api/workspace');
    if(!dialog.open||!draft.isConnected)return;
    requireThat(canReviewKhata()&&snapshot.access.owner===true&&snapshot.company.id===company.id&&
      snapshot.workspace.rev===state.rev,'Workspace changed. Refresh and review the balance again.');
    const row=customerKhata(snapshot.workspace).customers.find(c=>c.id===partyId);
    requireThat(row&&khataDraft(row)===draft.value,'Balance changed. Refresh and review it again.');
  } catch(error) {
    if(!dialog.open||!draft.isConnected)return;
    draft.value='';
    dialog.querySelector('[data-action="khata-copy"]').disabled=true;
    throw error;
  }
  try {
    await navigator.clipboard.writeText(draft.value);
    status.textContent='Reminder copied. Nothing was sent.';
  } catch {
    draft.focus();draft.select();
    status.textContent='Automatic copying is unavailable. Copy the selected text manually.';
  }
}
function partiesPage() {
  const rows=state.parties.map(p=>cell(button(p.name,'edit-party',{id:p.id,kind:'flat'}))+cell(esc(p.id))+
    cell(statusPill(p.type))+cell(esc(p.phone||'—'))+cell(esc(p.gstin||'—'))+numeric(p.creditLimit==null?'—':money(p.creditLimit)));
  const agingRows=aging(state);
  return title('Parties','Maintain customer and supplier records.',button('New party','new-party',{kind:'primary',icon:'plus'}))+
    khataPanel()+panel(panelHead('Party register')+table(['Party','Code','Role','Phone','GSTIN','~Credit limit'],rows,'Add your first customer or supplier.'))+
    (allowed('reports')?panel(panelHead('Receivables and payables','Open balances by document')+agingTable(agingRows)):'');
}
function partyDialog(p) {
  permitted('parties');
  openDialog(p?'Edit party':'New party',form('party',panelGrid([
    field('Party name',input('name',{required:true,value:p?.name})),
    field('Party type',select('type',['Customer','Supplier','Both'].map(t=>opt(t,t,t===p?.type)).join(''))),
    field('Phone',input('phone',{value:p?.phone,max:28,type:'tel'})),
    field('GSTIN',input('gstin',{value:p?.gstin,max:15})),
    field('Customer credit limit (₹)',decimal('creditLimit',p?.creditLimit==null?'':asRupees(p.creditLimit),false),'Leave blank for no limit. Enter zero to require payment at checkout.')
  ])+field('Address',input('address',{value:p?.address,max:240})),'Save party',p?.id));
}
const purchaseStates = p => !amountDue(p)?'Paid':p.payments.length?'Part paid':'Unpaid';
function purchasesPage() {
  const open=state.purchaseOrders.filter(o=>o.status==='Open');
  const accounts=state.purchases.filter(p=>amountDue(p)>0);
  const orders=state.purchaseOrders.map(o=>cell(button(o.id,'purchase-order-view',{id:o.id,kind:'flat'}))+cell(esc(o.supplier))+
    cell(o.due?formatted(o.due):'—')+cell(statusPill(o.status))+numeric(money(o.total)));
  const bills=state.purchases.map(p=>cell(button(p.id,'purchase-view',{id:p.id,kind:'flat'}))+cell(esc(p.supplier))+
    cell(formatted(p.date))+cell(statusPill(purchaseStates(p)))+numeric(money(p.total))+numeric(money(amountDue(p))));
  return title('Purchases','Raise orders, receive stock and settle supplier bills.',actions([
    button('New purchase order','new-purchase-order'),button('Record purchase','new-purchase',{kind:'primary',icon:'plus'})]))+
    '<div class="metric-grid">'+metric('Payables',money(sum(accounts,amountDue)),'Supplier bills still due','accounts')+
    metric('Open purchase orders',qty(open.length),'Awaiting receipt','orders')+
    metric('Supplier bills',qty(state.purchases.length),'Posted purchases','inventory')+'</div>'+
    panel(panelHead('Purchase orders')+table(['Order ID','Supplier','Due','Status','~Quoted total'],orders,'No purchase orders.'))+
    panel(panelHead('Purchase register')+table(['Purchase ID','Supplier','Posting date','Status','~Total','~Balance'],bills,'No purchases recorded.'))+
    panel(panelHead('Purchase returns')+noteTable(state.debitNotes));
}
function purchaseLine() {
  const choices=opt('Choose a product','')+state.products.filter(p=>!p.archived).map(p=>opt(p.name+' · '+p.sku,p.id)).join('');
  return '<fieldset class="erp-line"><legend>Product line</legend>'+panelGrid([
    field('Product',select('item',choices)),
    field('Units',quantity('units','1')),
    field('Unit cost (₹)',decimal('cost')),
    field('Tax rate (%)',decimal('rate'))
  ])+button('Remove line','purchase-remove-line',{kind:'flat'})+'</fieldset>';
}
function purchaseDialog(mode,order) {
  permitted('purchases');
  if (!order&&(!state.products.some(p=>!p.archived)||!state.parties.some(p=>!p.archived&&p.type!=='Customer'))) {
    openDialog('Prepare a purchase',notice('Add a supplier and a product first.')+
      actions([...(allowed('parties')?[link('Open Parties','parties')]:[]),...(allowed('inventory')?[link('Open Inventory','inventory')]:[])]));
    return;
  }
  const orderMode=mode==='order';
  const fields=panelGrid([
    ...(order?[]:[field('Supplier',select('partyId',partyOptions('Supplier')))]),
    field(orderMode?'Order date':'Posting date',input('date',{type:'date',required:true,value:today(),extra:'max="'+today()+'"'})),
    field(orderMode?'Expected date':'Payment due',input('due',{type:'date',value:order?.due})),
    field('Supplier reference',input('vendorRef')),
    ...(orderMode?[]:[field('Payment method',select('method',optionsForMethod(true,'On account')))])
  ]);
  openDialog(order?'Receive '+order.id:orderMode?'New purchase order':'Record supplier purchase',
    form(orderMode?'purchase-order':'purchase',fields+(order?notice('Receive '+qty(sum(order.rows,r=>r.qty))+
      ' units at the quoted value of '+money(order.total)+'.'):'<div id="purchase-lines">'+purchaseLine()+'</div>'+
      button('Add another line','purchase-add-line',{kind:'flat',icon:'plus'})),
      order?'Receive stock':orderMode?'Save purchase order':'Post purchase',order?.id));
}
function purchaseDetail(id,orderMode) {
  permitted('purchases');
  const p=(orderMode?state.purchaseOrders:state.purchases).find(r=>r.id===id);
  requireThat(p,'This purchase record is unavailable.');
  const items=table(['Product','~Units','~Unit cost','~Tax','~Total'],p.rows.map(r=>
    cell(esc(r.name)) + numeric(qty(r.qty)) + numeric(money(r.cost)) + numeric(money(r.tax)) + numeric(money(r.net+r.tax))));
  const info=notice(esc(p.supplier)+' · '+formatted(p.date)+(p.due?' · Due '+formatted(p.due):'')+
    (p.vendorRef?' · '+esc(p.vendorRef):''));
  const payments=p.payments?.length?table(['Payment date','Method','~Amount'],p.payments.map(r=>
    cell(formatted(r.date))+cell(esc(r.method))+numeric(money(r.amount)))):'';
  const controls=orderMode?(p.status==='Open'?[button('Receive stock','purchase-receive',{id,kind:'primary'}),
    button('Cancel order','purchase-cancel',{id,kind:'danger'})]:p.purchaseId?[button('Open purchase','purchase-view',{id:p.purchaseId})]:[]):
    [button('Print / save PDF','print',{icon:'print'}),...(amountDue(p)?[button('Pay supplier','supplier-payment',{id,kind:'primary'})]:[]),
      ...(remainingReturn(p,state.debitNotes).length?[button('Record purchase return','purchase-return',{id})]:[])];
  openDialog((orderMode?'Purchase order ':'Purchase ')+p.id,'<div class="stack">'+info+items+totalRow('Document total',p.total,true)+
    (orderMode?notice(esc(p.status)):totalRow('Balance due',amountDue(p)))+payments+
    (!orderMode?noteTable(state.debitNotes.filter(n=>n.billId===id),true):'')+'<div class="no-print">'+actions(controls)+'</div></div>');
}
function supplierPaymentDialog(id) {
  permitted('purchases');
  const p=state.purchases.find(r=>r.id===id);
  openDialog('Pay supplier · '+p.id,notice(esc(p.supplier)+' · Balance '+money(amountDue(p)))+
    '<div class="layout-gap">'+form('supplier-payment',panelGrid([field('Amount (₹)',decimal('amount',asRupees(amountDue(p)))),
    field('Payment method',select('method',optionsForMethod()))]),'Record payment',id)+'</div>');
}
function remainingReturn(doc,notes) {
  return doc.rows.map(r=>({...r,remaining:r.qty-sum(notes.filter(n=>n.billId===doc.id),n=>sum(n.rows.filter(l=>l.id===r.id),l=>l.qty))})).filter(r=>r.remaining>0);
}
function returnDialog(id,purchase) {
  permitted(purchase?'purchases':'accounting');
  const doc=(purchase?state.purchases:state.invoices).find(r=>r.id===id);
  const rows=remainingReturn(doc,purchase?state.debitNotes:state.creditNotes);
  requireThat(rows.length,'All items have already been returned.');
  const fields=rows.map(r=>field(esc(r.name)+' · '+qty(r.remaining)+' returnable',quantity('return-'+r.id))).join('');
  openDialog((purchase?'Purchase return':'Sales return')+' · '+doc.id,
    notice('Enter returned quantities. ShopX applies the credit to the balance first and records any excess as an external refund.')+
    '<div class="layout-gap">'+form(purchase?'purchase-return':'sale-return',fields+panelGrid([
      field('Reason',input('reason',{required:true,max:150})),
      field('Refund method if needed',select('method',opt('No refund recorded','')+optionsForMethod()))
    ]),'Post return',id)+'</div>');
}
function noteTable(notes,hideEmpty=false) {
  if (hideEmpty&&!notes.length) return '';
  return table(['Note ID','Original','Date','~Credit','~Refund'],notes.map(n=>cell(button(n.id,'note-view',{id:n.id,kind:'flat'}))+
    cell(esc(n.billId))+cell(formatted(n.date))+numeric(money(n.total))+numeric(money(n.refund))),'No return notes.');
}
function noteDetail(id) {
  const purchase=id.startsWith('DN-');
  permitted(purchase?'purchases':'accounting');
  const note=(purchase?state.debitNotes:state.creditNotes).find(n=>n.id===id);
  openDialog((purchase?'Debit note ':'Credit note ')+id,'<div class="stack">'+
    notice(esc(note.billId)+' · '+formatted(note.date)+' · '+esc(note.reason))+
    table(['Product','~Units','~Base','~Tax'],note.rows.map(r=>cell(esc(r.name))+numeric(qty(r.qty))+numeric(money(r.net))+numeric(money(r.tax))))+
    totalRow('Credit amount',note.total,true)+totalRow('Refund recorded',note.refund)+button('Print / save PDF','print',{icon:'print'})+'</div>');
}
function agingTable(rows) {
  return table(['Type','Document','Party','Due on','Age','~Outstanding'],rows.map(r=>cell(esc(r.kind))+
    cell(esc(r.id))+cell(esc(r.party))+cell(formatted(r.due))+cell(esc(r.bucket))+numeric(money(r.amount))),'No open balances on this date.');
}
function reportsPage() {
  const through=reportPeriod.through||today();
  const data=report(state,reportPeriod.from,through);
  const finance=readOnlyBooks();
  const agingRows=finance?[]:aging(state,through);
  const profitRows=[...data.income,...data.expenses.map(([name,value,id])=>[name,-value,id]),['Operating result',data.profit]];
  const ledgerRows=state.journal.filter(j=>inReport(j.date)&&j.date<=through).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,50);
  const values=rows=>rows.map(([name,val,id])=>cell(id&&allowed('ledger')?button(name,'ledger-open',{id,kind:'flat'}):esc(name))+numeric(money(val)));
  const position=(name,rows)=>panel(panelHead(name)+table(['Account','~Balance'],values([...rows,['Total',sum(rows,r=>r[1])]])));
  const trial=()=> {
    const accounts=ledgerIndex(state).filter(a=>data.asOf[a.id]);
    const rows=accounts.map(a=>{
      const amount=data.asOf[a.id];
      return cell(button(a.name,'ledger-open',{id:a.id,kind:'flat'}))+numeric(amount>0?money(amount):'—')+numeric(amount<0?money(-amount):'—');
    });
    const debits=sum(accounts,a=>Math.max(0,data.asOf[a.id])),credits=sum(accounts,a=>Math.max(0,-data.asOf[a.id]));
    rows.push(cell('<strong>Total</strong>')+numeric(money(debits))+numeric(money(credits)));
    return panel(panelHead('Trial balance','Closing balances through '+formatted(through))+
      table(['Account','~Debit','~Credit'],rows));
  };
  return title('Reports',finance?'Review posted financial statements, trial balance and the day book.':'Review financial statements, aging and the day book.',finance?'':button('Export financial report','csv-financial',{kind:'primary',icon:'download'}))+
    panel(panelHead('Reporting period',finance?'Profit and loss uses the date range. Balance sheet and trial balance use the end date.':'Profit and loss uses the date range. Balance sheet and aging use the end date.')+periodFilters())+
    '<div class="layout-gap metric-grid">'+metric('Operating result',money(data.profit),'Selected period','trend')+
    metric('Receivables',money(data.asOf['Accounts receivable']),'Through '+formatted(through),'accounts')+
    metric('Payables',money(-data.asOf['Accounts payable']),'Through '+formatted(through),'accounts')+
    metric('Stock value',money(data.asOf.Inventory),'Through '+formatted(through),'inventory')+'</div>'+
    panel(panelHead('Profit and loss')+table(['Account','~Amount'],values(profitRows)))+
    '<div class="grid layout-gap">'+position('Balance sheet · Assets',data.assets)+position('Balance sheet · Liabilities and equity',[...data.liabilities,...data.equity])+'</div>'+
    '<div class="layout-gap">'+(finance?trial():panel(panelHead('Bill aging',formatted(through))+agingTable(agingRows)))+'</div>'+
    panel(panelHead('Day book','Most recent 50 postings in the period')+table(['Date','Voucher','Reference','~Debit'],ledgerRows.map(j=>
      cell(formatted(j.date))+cell(esc(j.type))+cell(button(j.ref,'source-entry',{id:j.id,kind:'flat'}))+numeric(money(sum(j.lines,l=>l[1]))))));
}
function featureGuide() {
  const items=[
    ['Accounting controls','Chart of accounts, ledger explorer, source vouchers, cost-centre allocations, budgets and separate scenario books.'],
    ['Storage and backups','Starts at zero per company. Browser database, backups and optional encrypted Google Drive transfers.'],
    ['Stock and inventory','SKU and barcode catalogue, weighted-average valuation, low-stock queue and transactions.'],
    ['Calculation and valuation','Rust/WebAssembly rounds proportionally in paise. Reports include inventory value, P&L and balance sheet.'],
    ['Transaction automation','Sales, purchases, payments and returns post balanced entries. Period close protects historical postings.'],
    ['Bank access','CSV statement review and view-only reconciliation against posted non-cash payments.'],
    ['POS connection','A keyboard-wedge barcode scanner or manual SKU finds an item. Quantity, order, billing and receipts work in the browser.'],
    ['Product identification','Each product has a unique SKU and optional unique barcode.'],
    ['Order backlog','Sales orders carry quoted prices. Purchase orders track open, received and cancelled status.'],
    ['Receipt and order IDs','Numbered sales receipts, purchase documents, orders, vouchers and return notes.'],
    ['Responsive UI','Liquid-glass and solid display modes, mobile navigation, keyboard search and printable records.'],
    ['WhatsApp','Command preview and operator-controlled drafts. Automatic replies need a WhatsApp Business connection and a publicly reachable backend.'],
    ['ERP workflows','Customers and suppliers, receivables and payables, purchase and sales returns, day book, vouchers, reports and multi-company books.'],
    ['Staff roles',shared?'Invite cashiers from Settings. They only see the point of sale and their own receipts.':'Configure per-module role previews. People with access to the same device profile can exit them.'],
    ['Code and phrase','Confirm a receipt against its company’s own records.'],
    ['Rust and licensing','Rust source and tests. The ShopX implementation is offered under MIT OR Apache-2.0.']
  ];
  return panel(panelHead('From your notebook')+table(['Requested capability','ShopX implementation'],items.map(([name,value])=>cell('<strong>'+esc(name)+'</strong>')+cell(esc(value)))));
}

let currentDriveClient='';
let selectedDriveBackup=null;
try {const saved=localStorage.getItem(driveClientIdKey)||'';if(validClientId(saved))currentDriveClient=saved;} catch {}
function driveSetup() {
  return panelHead('Drive connection')+
    form('drive-config',field('Google OAuth web client ID',input('clientId',{required:true,value:currentDriveClient,max:160}),
      'Use a Web application client with this origin: '+esc(location.origin)+'.')+
      '<p class="subtle">Enable the Google Drive API for its Google Cloud project. ShopX requests access to the files it creates.</p>','Save client ID')+
    '<div id="drive-connection-actions" class="actions layout-gap"></div>';
}
async function driveDialog() {
  permitted('settings');
  if (driveConnected()) {
    await driveBackups();
    return;
  }
  openDialog('Google Drive backups',notice('Backups are encrypted on this device before they are sent to Google Drive. Keep your passphrase to restore the company.')+
    '<div class="layout-gap">'+driveSetup()+'</div>');
  if (currentDriveClient) {
    const actions=$('drive-connection-actions');
    actions.innerHTML=notice('Preparing Google authorization…');
    try {
      await loadIdentity();
      if (actions.isConnected) actions.innerHTML=button('Connect Google Drive','drive-connect',{kind:'primary'});
    } catch (error) {
      if (actions.isConnected) actions.innerHTML=errorBox+button('Retry Google connection','drive-open');
      if (actions.isConnected) actions.querySelector('[data-error]').textContent=error.message;
    }
  }
}
let driveHistory;
function historyTable({files,next},index){
  const rows=files.map(file=>{
    const created=Date.parse(file.createdTime);
    const size=Number(file.size);
    return cell(esc(file.name))+
      cell(Number.isFinite(created)?esc(new Date(created).toLocaleString()):'—')+
      cell(file.size!=null&&Number.isSafeInteger(size)&&size>=0?esc(size.toLocaleString())+' B':'—')+
      cell(button('Restore','drive-select',{id:file.id,kind:'flat'}));
  });
  return table(['Backup','Created','Size','Action'],rows,next||index?'No copies on this page.':'No ShopX backups in this connection.')+
    '<div class="actions">'+(index?button('Newer backups','drive-newer',{kind:'flat'}):'')+
    '<span role="status">Page '+(index+1)+'</span>'+(next?button('Older backups','drive-older',{kind:'flat'}):'')+'</div>';
}
async function showDrivePage(direction){
  permitted('settings');
  const history=driveHistory, panel=$('drive-history');
  if(!panel||!history||history.loading)return;
  const index=history.index+direction;
  if(index<0||!history.tokens[index]&&index!==0)return;
  history.loading=true;
  panel.setAttribute('aria-busy','true');
  try {
    const page=await drive.listPage(history.tokens[index]);
    if(!panel.isConnected||history!==driveHistory||!dialog.open)return;
    if(page.next&&history.tokens.slice(0,index+1).includes(page.next))
      throw new Error('Drive repeated a page. Reopen the list to refresh it.');
    history.tokens.splice(index+1,Infinity,page.next);
    history.index=index;
    history.files=page.files;
    panel.innerHTML=historyTable(page,index);
    panel.focus();
  } finally {
    panel.removeAttribute('aria-busy');
    history.loading=false;
  }
}
async function driveBackups() {
  const page=await drive.listPage();
  driveHistory={index:0,tokens:['',page.next],loading:false,files:page.files};
  openDialog('Google Drive backups','<div class="stack">'+
    panelHead('Encrypted backups',state.store.name,button('Disconnect','drive-disconnect',{kind:'flat'}))+
    form('drive-save',panelGrid([
      field('Backup passphrase',input('pass',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'})),
      field('Confirm passphrase',input('confirm',{type:'password',required:true,max:256,extra:'minlength="12" autocomplete="new-password"'}))
    ]),'Encrypt and upload')+
    panelHead('Restore from Google Drive','Restores open as separate companies.')+
    '<div id="drive-history" tabindex="-1">'+historyTable(page,0)+'</div>'+
    '</div>');
}
function restoreDriveDialog(id) {
  const file=driveHistory?.files.find(file=>file.id===id);
  requireThat(file,'Reopen Drive history and select a backup version.');
  selectedDriveBackup=file;
  openDialog('Restore an encrypted backup',form('drive-restore',
    field('Backup passphrase',input('pass',{type:'password',required:true,max:256,extra:'autocomplete="current-password"'})),'Review encrypted backup'));
}

applyRouteFilter();
render();
await refresh();
if(shared){
  const refreshIdle=()=>{if(access&&!document.hidden&&!working&&!pendingWrite&&!cart.size&&!dialog.open&&!document.activeElement?.closest('form')) void refresh();};
  window.addEventListener('focus',refreshIdle);
  setInterval(refreshIdle,20000);
}

if (!shared && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
