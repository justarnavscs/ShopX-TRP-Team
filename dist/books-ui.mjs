/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {today,money,toCents,validDate,requireThat} from './core.mjs';
import {groups,ledgerIndex,ledgerName,groupPath,centreName,bookReport,budgetResults,ledgerReport,inventoryAccounting,cashFlow,
  verifyBooks,voucherTypeOptions,voucherAccounts,VOUCHER_TYPES} from './books.mjs';

export function booksUi(ui) {
  const {readOnlyBooks=()=>false,state:S,period,allowed,permit,title,panel,heading,actions,button,link,pill,table,cell,numeric,
    moneyRow,field,input,select,opt,decimal,form,fields,notice,errorBox,formatted,escape,
    dialog,update,render,csv,openSource,notify} = ui;
  let ledgerSelection={id:'Cash',centre:'',from:'',through:''};
  let scenario='';
  let forecastThrough=today();
  const qty=n=>n.toLocaleString('en-IN');
  const sum=(rows,read)=>rows.reduce((n,r)=>n+read(r),0);
  const value=(n)=>money(n);
  const balance=n=>value(Math.abs(n))+(n===0?'':n>0?' Dr':' Cr');
  const listOptions=(rows,get=v=>v.id,caption=v=>v.name,selected)=>rows.map(row=>opt(caption(row),get(row),get(row)===selected)).join('');
  const groupOpts=selected=>listOptions(groups(S()),g=>g.id,g=>groupPath(S(),g.id),selected);
  const ledgerOpts=(selected,keys)=>listOptions(ledgerIndex(S()).filter(a=>!keys||keys.has(a.id)),a=>a.id,a=>a.name,selected);
  const centreOpts=selected=>opt('Unallocated / all','',!selected)+listOptions(S().costCentres,c=>c.id,c=>c.name,selected);
  const planOpts=selected=>opt('Post to books','',!selected)+listOptions(S().scenarios,r=>r.id,r=>'Plan · '+r.name,selected);
  const reg=(label, rows, heads, desc='')=>panel(heading(label,desc)+table(heads,rows));
  const jumpAccount=(text,id)=>allowed('ledger')?button(text,'ledger-open',{id,kind:'flat'}):escape(text);
  const toolbarContent=children=>'<div class="erp-actions">'+children+'</div>';
  function chartPage() {
    const view=readOnlyBooks();
    const s=S(), groupsBy=groups(s), ledger=ledgerIndex(s);
    const search=toolbarContent('<input type="search" id="master-search" aria-label="Filter chart" placeholder="Filter ledgers or groups">');
    const rows=ledger.map(a=>cell(jumpAccount(a.name,a.id))+cell(escape(groupPath(s,a.group)))+cell(escape(a.kind))+
      cell(pill(a.control?'Control account':a.active?'Active':'Archived',a.active?'neutral':'warn'))+
      (view?'':cell(!a.builtin?actions([button('Edit','edit-ledger',{id:a.id,kind:'flat'}),
        button(a.active?'Archive':'Activate','toggle-ledger',{id:a.id,kind:'flat'})]):'')));
    return title('Chart of accounts',view?'Select a ledger to inspect its postings.':'Organize ledgers into groups and link balances to source entries.',view?'':actions([
      button('New group','new-group'),button('New ledger','new-ledger',{kind:'primary',icon:'plus'})]))+
      panel(heading('Ledgers',qty(ledger.length)+' accounts')+search+
        '<div id="master-register">'+table(['Ledger','Group path','Account class','Use',...(view?[]:['Actions'])],rows)+'</div>')+
      reg('Account groups',groupsBy.map(g=>cell(escape(g.name))+cell(escape(g.parent?groupPath(s,g.parent):'Root'))+cell(escape(g.kind))),['Group','Parent','Class'])+
      panel(heading('Cost centres',view?'Review cost-centre names and references.':'Tag voucher lines and track actual amounts by centre.',view?'':button('New cost centre','new-centre'))+
        table(['Name','Reference'],s.costCentres.map(c=>cell(escape(c.name))+cell(escape(c.id))),view?'No cost centres.':'Create a centre to track a team, branch, or project.'));
  }
  function inventoryAccountingPage() {
    permit('inventory-books');
    const header=title('Inventory accounting','Current stock at cost compared with all posted Inventory entries.',
      allowed('inventory')?link(readOnlyBooks()?'View inventory':'Manage inventory','inventory'):'');
    let report;
    try { report=inventoryAccounting(S()); }
    catch { return header+panel(notice('Cannot compare stock and ledger values safely. Check costs and posted amounts in the source records.')); }
    const {items,register,closing,variance,low,lastDate,recent}=report;
    const products=items.map(p=>cell('<strong>'+escape(p.name)+'</strong><div class="subtle">'+escape(p.sku)+'</div>')+
      numeric(qty(p.stock))+numeric(qty(p.reorder))+cell(pill(p.status,p.low?'warn':'neutral'))+
      numeric(p.average===null?'—':value(p.average))+numeric(value(p.value)));
    const rows=recent.map(r=>cell(formatted(r.date))+cell(button(r.ref||r.type,'source-entry',{id:r.id,kind:'flat'}))+
      cell(escape(r.type))+numeric(r.debit?value(r.debit):'—')+numeric(r.credit?value(r.credit):'—')+numeric(balance(r.balance)));
    const summary=(label,amount)=>'<div>'+label+'<strong>'+amount+'</strong></div>';
    return header+panel(heading('Stock reconciliation',lastDate?'Latest Inventory posting: '+formatted(lastDate):'No Inventory postings yet.',
      button('Open Inventory ledger','inventory-ledger'))+
      '<div class="ledger-summary">'+summary('Stock at cost',value(register))+summary('Inventory ledger',balance(closing))+
      summary('Ledger minus stock',(variance>0?'+':'')+value(variance))+summary('At reorder point',qty(low))+'</div>'+
      (variance?'<p class="notice error">The ledger is '+(variance>0?'above':'below')+' stock by '+value(Math.abs(variance))+'. Review the source postings before making corrections.</p>':
        notice('The recorded totals agree. This does not verify physical quantities or individual costs.')))+
      panel(heading('Valuation by SKU','Active items at or below their reorder point appear first. Unit costs are rounded for display. Totals use the recorded moving-average stock value.',
        allowed('inventory')?link('Review low stock','inventory/low'):'')+
        table(['Product / SKU','~On hand','~Reorder at','Status','~Avg. cost','~Stock value'],products,'No products in the register.'))+
      panel(heading('Inventory postings','Latest 25 by posting date. Choose a reference to see its journal entry. Report filters do not apply here.')+
        table(['Date','Reference','Posting','~Debit','~Credit','~Balance'],rows,'No posted changes to Inventory.'));
  }
  function ledgerPage() {
    const s=S(), id=ledgerIndex(s).some(a=>a.id===ledgerSelection.id)?ledgerSelection.id:'Cash';
    const filter={...ledgerSelection,id};
    const book=ledgerReport(s,id,filter);
    const rows=book.rows.map(j=>cell(formatted(j.date))+cell(button(j.ref,'source-entry',{id:j.id,kind:'flat'}))+
      cell(escape(j.type))+numeric(j.debit?value(j.debit):'—')+numeric(j.credit?value(j.credit):'—')+numeric(balance(j.balance)));
    return title('Ledger explorer','Follow opening balance, postings and closing balance by account.',readOnlyBooks()?'':button('Export ledger','csv-ledger',{kind:'primary',icon:'download'}))+
      panel(heading('Ledger selection')+form('ledger-filter',fields([
        field('Ledger',select('id',ledgerOpts(id))),field('Cost centre',select('centre',centreOpts(filter.centre))),
        field('From',input('from',{type:'date',value:filter.from})),field('Through',input('through',{type:'date',value:filter.through}))
      ]),'Apply filters'))+
      panel(heading(book.info.name,groupPath(s,book.info.group))+
        '<div class="ledger-summary"><div>Opening balance<strong>'+balance(book.opening)+'</strong></div>'+
        '<div>Debits<strong>'+value(sum(book.rows,r=>r.debit))+'</strong></div><div>Credits<strong>'+value(sum(book.rows,r=>r.credit))+'</strong></div>'+
        '<div>Closing balance<strong>'+balance(book.closing)+'</strong></div></div>'+
        table(['Date','Reference','Posting','~Debit','~Credit','~Running balance'],rows,'No postings match these ledger filters.'));
  }
  function planningPage() {
    const s=S(), budgets=budgetResults(s), active=s.scenarios.some(p=>p.id===scenario)?scenario:'';
    const plans=s.plans.filter(p=>!active||p.scenario===active);
    const forecast=bookReport(s,period().from,forecastThrough,active);
    const live=bookReport(s,period().from,forecastThrough);
    const rows=budgets.map(b=>cell(escape(b.name))+cell(escape(b.scope))+cell(escape(b.centre?centreName(s,b.centre):'All centres'))+
      cell(formatted(b.from)+' – '+formatted(b.through))+numeric(value(b.amount))+numeric(value(b.actual))+
      numeric(pill(value(b.favorable),b.favorable<0?'bad':'good')));
    const planRows=plans.map(p=>cell(button(p.id,'view-plan',{id:p.id,kind:'flat'}))+cell(escape(p.note))+
      cell(escape(s.scenarios.find(sc=>sc.id===p.scenario)?.name||''))+cell(formatted(p.date))+cell(pill(p.status,'neutral'))+
      numeric(value(sum(p.lines,l=>l[1]))));
    return title('Planning','Compare budgets with actuals and test future vouchers in separate scenarios.',actions([
      button('New scenario','new-scenario'),button('New budget','new-budget',{kind:'primary',icon:'plus'})]))+
      panel(heading('Budget variance','Income above plan and expenses below plan are favorable.')+
        table(['Budget','Ledger or group','Cost centre','Period','~Budget','~Actual','~Favorable variance'],rows,'No budgets yet. Create an income or expense budget.'))+
      panel(heading('Scenario comparison','Forecast entries stay out of posted reports.',allowed('vouchers')?button('New planning voucher','new-plan'):'' )+
        form('scenario-filter',fields([field('Scenario',select('scenario',opt('Actual books only','',!active)+listOptions(s.scenarios,r=>r.id,r=>r.name,active))),
          field('Forecast through',input('through',{type:'date',value:forecastThrough,required:true}))]),'Compare')+
        '<div class="ledger-summary"><div>Posted result<strong>'+value(live.profit)+'</strong></div><div>Scenario result<strong>'+
        value(forecast.profit)+'</strong></div><div>Change in result<strong>'+value(forecast.profit-live.profit)+'</strong></div></div>'+
        table(['Voucher','Narration','Scenario','Date','Status','~Amount'],planRows,'No planning vouchers for this view.'));
  }
  function closePage() {
    const s=S(), checks=verifyBooks(s), pass=checks.filter(x=>!x.variance).length;
    const openBank=s.bank.filter(l=>!l.match).length;
    const plans=s.plans.filter(l=>l.status==='Open').length;
    const date=period().through||today();
    const flow=cashFlow(s,{from:period().from,through:date});
    const varianceRows=checks.map(x=>cell(escape(x.name))+numeric(value(x.register))+numeric(value(x.ledger))+
      numeric(value(x.variance))+cell(pill(x.variance?'Review':'Passed',x.variance?'bad':'good')));
    const cashRows=flow.movements.map(r=>cell(escape(r.category))+numeric(value(r.inflow))+numeric(value(r.outflow))+numeric(value(r.inflow-r.outflow)));
    return title('Close review','Check control balances and resolve open items before locking a period.',
      allowed('settings')?link('Period settings','settings'): '')+
      panel(heading('Book-to-register reconciliation',pass+' of '+checks.length+' checks passed · current books',
        button('Export checks','csv-close',{icon:'download'}))+
        table(['Check','~Register / expected','~Ledger','~Difference','Result'],varianceRows))+
      panel(heading('Open items')+
        '<div class="ledger-summary">'+(allowed('bank')?'<div>Unmatched bank rows<strong>'+qty(openBank)+'</strong>'+link('Open bank feed','bank','flat')+'</div>':'')+
        (allowed('planning')?'<div>Open planning vouchers<strong>'+qty(plans)+'</strong>'+link('Open planning','planning','flat')+'</div>':'')+
        '<div>Accounting periods<strong>'+(s.booksClosed?'Through '+formatted(s.booksClosed):'Open')+'</strong></div></div>')+
      panel(heading('Cash movement by posting type','Net movement across cash and bank ledgers through '+formatted(date))+
        '<div class="ledger-summary"><div>Opening liquidity<strong>'+value(flow.opening)+'</strong></div><div>Closing liquidity<strong>'+value(flow.closing)+'</strong></div></div>'+
        table(['Posting type','~Cash in','~Cash out','~Net'],cashRows,'No cash movements in this period.'));
  }
  function voucherPage() {
    const s=S();
    const rows=s.vouchers.map(v=>cell(button(v.id,'view-voucher',{id:v.id,kind:'flat'}))+cell(formatted(v.date))+
      cell(escape(v.typeName||v.type))+cell(escape(v.note))+cell(pill(v.reversedOn?'Reversed':'Posted',v.reversedOn?'neutral':'good'))+
      numeric(value(sum(v.lines,l=>l[1]))));
    return title('Vouchers','Post balanced journals, cash movements and planning entries.',actions([
      button('New voucher type','new-voucher-type'),button('New voucher','compose-voucher',{kind:'primary',icon:'plus'})]))+
      panel(heading('Voucher register',qty(s.vouchers.length)+' vouchers')+table(['Voucher','Date','Type','Narration','Status','~Amount'],rows,'No vouchers posted.'))+
      panel(heading('Voucher types','Each custom type uses the controls of its base voucher type.')+
        table(['Type','Base'],voucherTypeOptions(s).map(t=>cell(escape(t.name))+cell(escape(t.base)))));
  }
  function permitChartEdit(){
    permit('chart');requireThat(!readOnlyBooks(),'This role cannot edit the chart.');
  }
  function newLedger(id) {
    permitChartEdit();
    const current=S().ledgerAccounts.find(a=>a.id===id);
    dialog(current?'Edit ledger':'New ledger',form('save-ledger',fields([
      field('Ledger name',input('name',{required:true,value:current?.name})),
      field('Account group',select('group',groupOpts(current?.group))),
      field('Treat as cash or bank',select('liquid',opt('No','no',!current?.liquid)+opt('Yes','yes',!!current?.liquid)))
    ]),'Save ledger',current?.id));
  }
  function namedDialog(action,titleText,extra='') {
    dialog(titleText,form(action,field('Name',input('name',{required:true}))+extra,'Save'));
  }
  function voucherRow(side='debit',centre='') {
    return '<div class="posting-line" data-voucher-line>'+
      field('Debit / credit',select('side',opt('Debit','debit',side==='debit')+opt('Credit','credit',side==='credit')))+
      field('Ledger',select('account',''))+
      field('Cost centre',select('centre',centreOpts(centre)))+
      field('Amount (₹)',decimal('amount',''))+
      button('Remove','voucher-line-remove',{kind:'flat'})+'</div>';
  }
  function voucherEntry(onlyPlan=false) {
    permit('vouchers');
    if(onlyPlan&&!S().scenarios.length){
      dialog('New planning voucher',notice('Create a scenario before entering a planning voucher.')+
        (allowed('planning')?button('New scenario','new-scenario',{kind:'primary'}):''));
      return;
    }
    const inline=allowed('chart')?'<details class="inline-master"><summary>Add a ledger without leaving this voucher</summary>'+
      fields([field('New ledger name',input('inlineName')),field('Account group',select('inlineGroup',groupOpts()))])+
      button('Create ledger','inline-ledger')+'</details>':'';
    const types=voucherTypeOptions(S());
    const active=onlyPlan?(scenario||S().scenarios[0]?.id):'';
    dialog(onlyPlan?'New planning voucher':'New voucher',form('book-voucher',fields([
      field('Voucher type',select('type',listOptions(types,x=>x.id,x=>x.name,'Journal'))),
      field('Posting date',input('date',{type:'date',value:today(),required:true})),
      field('Where to record',select('scenario',planOpts(active))),
      field('Narration',input('note',{required:true,max:150}))
    ])+'<div id="posting-lines">'+voucherRow()+voucherRow('credit')+'</div>'+
      toolbarContent(button('Add a line','voucher-line-add',{kind:'flat',icon:'plus'}))+
      '<div id="posting-check" class="ledger-summary" aria-live="polite"></div>'+inline,'Save voucher'));
    syncLines();
  }
  function syncLines(wanted='') {
    const box=document.getElementById('posting-lines');if(!box)return;
    const edit=box.closest('form');
    const type=edit.elements.namedItem('type').value;
    let used=false;
    for(const row of box.children){
      const account=row.querySelector('[name="account"]');
      const side=row.querySelector('[name="side"]').value;
      const current=account.value;
      const keys=new Set(voucherAccounts(type,side,S()));
      const selection=!current&&!used&&keys.has(wanted)?wanted:current;
      if(wanted&&selection===wanted) used=true;
      account.innerHTML=opt('Choose ledger','')+ledgerOpts(selection,keys);
    }
    showPostingTotals();
  }
  function postingLines() {
    return [...document.querySelectorAll('[data-voucher-line]')].map(row=>Object.fromEntries(
      [...row.querySelectorAll('select,input')].map(el=>[el.name,el.value])));
  }
  function showPostingTotals() {
    const box=document.getElementById('posting-check');if(!box)return;
    let debit=0,credit=0;
    for(const row of postingLines()){
      if(!row.amount)continue;
      try{const n=toCents(row.amount);if(row.side==='debit')debit+=n;else credit+=n;}catch{}
    }
    box.innerHTML='<div>Debits<strong>'+value(debit)+'</strong></div><div>Credits<strong>'+value(credit)+'</strong></div>'+
      '<div>Difference<strong>'+value(debit-credit)+'</strong></div>';
  }
  function voucherDetails(record,plan=false) {
    requireThat(record,'That voucher is unavailable.');
    const s=S();
    const rows=record.lines.map(([account,d,c],i)=>cell(escape(ledgerName(s,account)))+
      cell(escape(centreName(s,record.centres?.[i])))+numeric(d?value(d):'—')+numeric(c?value(c):'—'));
    const heading=plan?'Planning voucher':'Voucher';
    const controls=plan?(record.status==='Open'?[button('Post to live books','prepare-release',{id:record.id,kind:'primary'}),
      button('Discard projection','prepare-discard',{id:record.id,kind:'danger'})]:[]):record.reversedOn?[]:[
      button('Reverse voucher','prepare-reversal',{id:record.id,kind:'danger'})];
    dialog(heading+' '+record.id,'<div class="stack">'+notice(escape(record.typeName||record.type)+' · '+formatted(record.date)+' · '+escape(record.note))+
      (record.reversedOn?notice('Reversed '+formatted(record.reversedOn)+' · '+escape(record.reversalReason)):'')+
      table(['Ledger','Cost centre','~Debit','~Credit'],rows)+moneyRow('Voucher total',sum(record.lines,l=>l[1]),true)+
      '<div class="no-print">'+actions([button('Print / save PDF','print',{icon:'print'}),...controls])+'</div></div>');
  }
  function sourceEntry(id) {
    permit(allowed('ledger')?'ledger':allowed('reports')?'reports':'accounting');
    const s=S(), e=s.journal.find(j=>j.id===id);
    requireThat(e,'This posting is unavailable.');
    const rows=e.lines.map(([a,d,c],i)=>cell(escape(ledgerName(s,a)))+cell(escape(centreName(s,e.centres?.[i])))+
      numeric(d?value(d):'—')+numeric(c?value(c):'—'));
    const original=openSource(e.ref);
    dialog('Posting · '+e.ref,'<div class="stack">'+notice(formatted(e.date)+' · '+escape(e.type))+
      table(['Ledger','Cost centre','~Debit','~Credit'],rows)+moneyRow('Balanced total',sum(e.lines,l=>l[1]),true)+
      (original?'<div class="no-print">'+original+'</div>':'')+'</div>');
  }
  const forms={
    async 'create-group'(data){await update('chart','create-group',data);return 'Account group added.';},
    async 'save-ledger'(data,el){await update('chart','save-ledger',{...data,id:el.dataset.id});return 'Ledger saved.';},
    async 'create-centre'(data){await update('chart','create-centre',data);return 'Cost centre added.';},
    async 'create-budget'(data){await update('planning','create-budget',data);return 'Budget saved.';},
    async 'create-scenario'(data){scenario=await update('planning','create-scenario',data);return 'Planning scenario added.';},
    async 'create-voucher-type'(data){await update('vouchers','create-voucher-type',data);return 'Voucher type added.';},
    async 'book-voucher'(data){
      const id=await update('vouchers','voucher',{...data,lines:postingLines()});
      render();
      voucherDetails((data.scenario?S().plans:S().vouchers).find(v=>v.id===id),!!data.scenario);
    },
    async 'release-plan'(data,el){
      const ref=await update('vouchers','release-plan',{...data,id:el.dataset.id});
      render();voucherDetails(S().vouchers.find(v=>v.id===ref));
    },
    async 'reverse-voucher'(data,el){
      await update('vouchers','reverse-voucher',{...data,id:el.dataset.id});
      render();voucherDetails(S().vouchers.find(v=>v.id===el.dataset.id));
    },
    'ledger-filter'(data){
      permit('ledger');
      requireThat(!data.from||!data.through||data.from<=data.through,'Choose a valid report period.');
      ledgerSelection=data;render();
    },
    'scenario-filter'(data){permit('planning');requireThat(validDate(data.through),'Choose a valid forecast date.');scenario=data.scenario;forecastThrough=data.through;render();}
  };
  const triggers={
    'new-group'(){permitChartEdit();namedDialog('create-group','New account group',field('Parent group',select('parent',groupOpts())));},
    'new-ledger':()=>newLedger(),
    'edit-ledger':newLedger,
    async 'toggle-ledger'(id){await update('chart','toggle-ledger',{id});return 'Ledger availability updated.';},
    'new-centre'(){permitChartEdit();namedDialog('create-centre','New cost centre');},
    'new-scenario'(){permit('planning');namedDialog('create-scenario','New planning scenario');},
    'new-budget'(){
      permit('planning');
      const candidates=[...groups(S()),...ledgerIndex(S())].filter(a=>['Income','Expenses'].includes(a.kind));
      dialog('New budget',form('create-budget',fields([
        field('Budget name',input('name',{required:true})),field('Ledger or group',select('target',listOptions(candidates,a=>a.id,
          a=>a.group?a.name+' · ledger':groupPath(S(),a.id)+' · group'))),
        field('From',input('from',{type:'date',required:true})),field('Through',input('through',{type:'date',required:true})),
        field('Cost centre',select('centre',centreOpts())),field('Budget amount (₹)',decimal('amount',''))
      ]),'Save budget'));
    },
    'new-voucher-type'(){permit('vouchers');namedDialog('create-voucher-type','New voucher type',field('Base type',select('base',VOUCHER_TYPES.map(v=>opt(v)).join(''))));},
    'compose-voucher':()=>voucherEntry(false),
    'new-plan':()=>voucherEntry(true),
    'voucher-line-add'(){const box=document.getElementById('posting-lines');if(box&&box.childElementCount<24){box.insertAdjacentHTML('beforeend',voucherRow());syncLines();box.lastElementChild.querySelector('select').focus();}},
    async 'inline-ledger'(){
      const entry=document.getElementById('posting-lines')?.closest('form');
      requireThat(entry,'Open a voucher first.');
      const name=entry.elements.namedItem('inlineName').value,group=entry.elements.namedItem('inlineGroup').value;
      const id=await update('chart','save-ledger',{name,group});
      entry.elements.namedItem('inlineName').value='';
      syncLines(id);notify('Ledger created. Continue entering the voucher.');
    },
    'view-voucher'(id){permit('vouchers');voucherDetails(S().vouchers.find(v=>v.id===id));},
    'view-plan'(id){permit('planning');voucherDetails(S().plans.find(v=>v.id===id),true);},
    'prepare-release'(id){permit('vouchers');dialog('Post planning voucher',notice('This writes the voucher to the live books and removes it from the forecast.')+
      form('release-plan',field('Posting date',input('date',{type:'date',required:true,value:today()})),'Post to live books',id));},
    'prepare-reversal'(id){permit('vouchers');dialog('Reverse '+id,notice('The original stays visible. An equal and opposite posting is added.')+
      form('reverse-voucher',fields([field('Reversal date',input('date',{type:'date',required:true,value:today()})),
        field('Reason',input('reason',{required:true,max:150}))]),'Post reversal',id));},
    'prepare-discard'(id){permit('vouchers');dialog('Discard forecast voucher',notice('The forecast stops including this voucher. Its record remains in history.')+
      errorBox+button('Confirm discard','discard-plan-confirm',{id,kind:'danger'}));},
    async 'discard-plan-confirm'(id){await update('vouchers','discard-plan',{id});return 'Planning voucher discarded.';},
    'inventory-ledger'(){
      permit('inventory-books');permit('ledger');
      const through=inventoryAccounting(S()).lastDate;
      ledgerSelection={id:'Inventory',centre:'',from:'',through:through>today()?through:''};
      location.hash='ledger';
    },
    'ledger-open'(id){
      permit('ledger');ledgerSelection={id,centre:'',...period()};
      if(location.hash==='#ledger')render();else location.hash='ledger';
    },
    'source-entry':sourceEntry,
    'csv-ledger'(){
      permit('ledger');requireThat(!readOnlyBooks(),'This role cannot export ledgers.');
      const data=ledgerReport(S(),ledgerSelection.id,ledgerSelection);
      csv('shopx-ledger.csv',[['date','reference','posting','debit INR','credit INR','signed balance INR'],
        ['',data.info.name,'Opening','','',data.opening/100],...data.rows.map(e=>[e.date,e.ref,e.type,e.debit/100,e.credit/100,e.balance/100]),
        ['','','Closing','','',data.closing/100]]);
    },
    'csv-close'(){
      permit('close');csv('shopx-close-review.csv',[['check','register INR','ledger INR','difference INR'],
        ...verifyBooks(S()).map(c=>[c.name,c.register/100,c.ledger/100,c.variance/100])]);
    }
  };
  function inputs(e) {
    if(e.target.id==='master-search'){
      const q=e.target.value.trim().toLowerCase();
      for(const row of document.querySelectorAll('#master-register tbody tr'))row.hidden=!row.textContent.toLowerCase().includes(q);
    }
    if(e.target.closest('[data-voucher-line]')) showPostingTotals();
  }
  function changes(e) {
    if(e.target.closest('form[data-form="book-voucher"]')&&['side','type'].includes(e.target.name)) syncLines();
  }
  function removeLine(el) {
    const box=document.getElementById('posting-lines');
    if(box?.childElementCount>2){el.closest('[data-voucher-line]').remove();showPostingTotals();}
  }
  function reset() {
    ledgerSelection={id:'Cash',centre:'',from:'',through:''};
    scenario=''; forecastThrough=today();
  }
  return {reset,pages:{'inventory-books':inventoryAccountingPage,chart:chartPage,ledger:ledgerPage,planning:planningPage,close:closePage,vouchers:voucherPage},forms,triggers,inputs,changes,removeLine};
}
