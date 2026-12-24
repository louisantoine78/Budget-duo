'use strict';
// TRACE 2.0.2 / Patrimoine — WebKit-based iPhone viewport QA, localhost only.
// No production credential, Supabase, real portfolio, or network access.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const {webkit}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const allow=new Map([
 ['/experiments/trace-201-analytics-demo.html','text/html; charset=utf-8'],
 ['/v5-5.31.17.css','text/css; charset=utf-8'],
 ['/trace-international-1.0.0.css','text/css; charset=utf-8'],
 ['/trace-premium-system-5.37.0.css','text/css; charset=utf-8'],
 ['/trace-wealth-201.css','text/css; charset=utf-8'],
 ['/trace-wealth-201.js','text/javascript; charset=utf-8'],
 ['/trace-wealth-201-engine.js','text/javascript; charset=utf-8'],
 ['/trace-portfolio-capture-parser-1.0.0.js','text/javascript; charset=utf-8'],
 ['/trace-portfolio-capture-1.0.0.js','text/javascript; charset=utf-8']
]);
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/__trace204_capture_import.html'){
   const html=`<!doctype html><html lang="fr"><head>
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <link rel="stylesheet" href="/v5-5.31.17.css"><link rel="stylesheet" href="/trace-wealth-201.css">
    <style>body{margin:0;padding:15px;background:#f7f8f5}#lab-stage{max-width:640px;margin:auto}</style></head>
    <body><div id="lab-stage"><div id="sheetBody"></div></div>
    <script src="/trace-wealth-201-engine.js"></script>
    <script src="/trace-portfolio-capture-parser-1.0.0.js"></script>
    <script>
     window.__SAVED_CAPTURE__=null;
     const account={id:'pea',owner:'la',name:'PEA de test',type:'PEA',currency:'EUR'};
     window.Trace201Host={
      context(){return{active:true,viewer:'la',accounts:[{...account,id:'other',name:'Autre PEA'},account],operations:[]};},
      openSheet(_title,html){document.querySelector('#sheetBody').innerHTML=html;},
      async save(id,portfolio){if(id!=='pea')throw Error('Unrelated account');
       window.TraceWealth201Engine.evaluate(portfolio);account.investments201=portfolio;
       window.__SAVED_CAPTURE__=portfolio;return true;}
     };
     window.TraceWealth201={
      load(a){return a.investments201||{id:a.id,name:a.name,owner:a.owner,type:a.type,currency:a.currency,
       openingDate:'2026-11-01',openingCashCents:0,openingCashConfirmed:false,positions:[],catalog:[],
       operations:[],quotes:{},quoteHistory:{},snapshots:[],status:'draft',schema:1};},
      open(id){document.body.dataset.opened=id;}
     };
    </script>
    <script src="/trace-portfolio-capture-1.0.0.js"></script>
    <script>window.TracePortfolioCapture.open('pea');</script>
    </body></html>`;
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(html);return;
  }
  if(url.pathname==='/__trace203_wealth_layout.html'){
   const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
   const start=source.indexOf('    <section class="page" data-page="wealth">');
   const end=source.indexOf('  </main>',start);
   if(start<0||end<=start)throw Error('Real Patrimoine markup missing');
   const content=source.slice(start,end).replace('class="page" data-page="wealth"',
    'class="page active" data-page="wealth"');
   const html=`<!doctype html><html lang="fr"><head>
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <link rel="stylesheet" href="/v5-5.31.17.css">
    <link rel="stylesheet" href="/trace-international-1.0.0.css">
    <link rel="stylesheet" href="/trace-premium-system-5.37.0.css">
    <link rel="stylesheet" href="/trace-wealth-201.css">
    <style>.page[data-page=wealth]{display:block!important}body{margin:0}
     .app{min-height:0} .topbar{display:none}</style></head>
    <body><main class="app">${content}</main>
    <div id="accountDialog"></div>
    <script src="/trace-wealth-201-engine.js"></script>
    <script src="/trace-wealth-201.js"></script>
    <script src="/__trace203_wealth_host.js"></script></body></html>`;
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(html);return;
  }
  if(url.pathname==='/__trace203_wealth_host.js'){
   const source=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
   const renderStart=source.indexOf('function renderWealth(){');
   const renderEnd=source.indexOf('// TRACE 2.0.1: scoped, additive bridge',renderStart);
   const routerStart=source.indexOf('function trace202OpenTracking(');
   const routerEnd=source.lastIndexOf('\n})();');
   if(renderStart<0||renderEnd<=renderStart||routerStart<0||routerEnd<=routerStart)
    throw Error('Real Patrimoine rendering or router missing');
   const render=source.slice(renderStart,renderEnd),router=source.slice(routerStart,routerEnd);
   const code=`'use strict';
    const me='la',wealthScope='mine';
    const state={household:{},investmentAccounts:[
     {id:'pea',owner:'la',type:'PEA',name:'PEA de démonstration',currency:'EUR'},
     {id:'celi1',owner:'la',type:'CELI',name:'CELI ET1',currency:'CAD',savingsTracking:'linked'},
     {id:'celi2',owner:'la',type:'CELI',name:'CELI ET2',currency:'CAD',savingsTracking:'linked'}
    ],investmentOperations:[],accounts:[{id:'bank',owner:'la',type:'checking',currency:'CAD'}]};
    const $=selector=>document.querySelector(selector);
    const scope=x=>x==='mine'?me:'couple';
    const bank=()=>({needsCardReview:false});
    const accountType=a=>a.type;
    const accountEstimate=a=>a.type==='checking'?1117:null;
    const internationalQuotes={};
    const money=x=>new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'}).format(x);
    const nativeMoney=(x,c)=>new Intl.NumberFormat('fr-CA',{style:'currency',currency:c||'CAD'}).format(x);
    const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
    const shortAccountLabel=a=>a.name;
    const requestInternationalRates=()=>{};
    const portfolioLedger=a=>a.id==='pea'?{value:0,cad:null,hasFx:false,configured:false,reviewRequired:false}:
     a.id==='celi2'?{value:0,cad:null,hasFx:false,configured:false,reviewRequired:true}:
      {value:5000,cad:5000,hasFx:true,configured:true,reviewRequired:false};
    const trace202PortfolioForNet=a=>({...portfolioLedger(a),netReady:a.id==='celi1'});
    const insightWealthData=()=>({});
    const updateSegments=()=>{};
    const windowOriginal=window;
    window.TraceInternational={currency:a=>a.currency,fxValue:(value)=>value,
      money:(value,currency)=>nativeMoney(value,currency)};
    window.TraceInsights={renderWealth:()=>{}};
    const localDateISO=()=>'2026-11-08',internationalPreviewMode=()=>false;
    function openSheet(title,h){document.querySelector('#accountDialog').innerHTML=h;}
    function closeSheet(){openSheet('','');}
    function openInvestmentAccountAdd(){document.body.dataset.opened='add';}
    function openTraceAccountDetail(id){document.body.dataset.opened='bank-'+id;}
    function editSavingsReference(a){document.body.dataset.opened='edit-'+a.id;}
    function openInvestmentAccount(account){document.body.dataset.opened=account.id;
      if(account.type==='PEA')window.TraceWealth201.open(account.id);}
    window.TracePortfolioCapture={open:id=>{document.body.dataset.opened='capture-'+id;}};
    window.TraceWealth201.connect({context:()=>({viewer:me,active:true,accounts:state.investmentAccounts,operations:[]}),
      openSheet,close:closeSheet,save(){throw Error('Unexpected save');}});
    ${render}
    ${router}
    renderWealth();
    trace202BindWealthActions();
   `;
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end(code);return;
  }
  if(url.pathname==='/__trace202_csp_bridge.html'){
   const html=`<!doctype html><html lang="fr"><head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'">
    <title>TRACE CSP investment bridge</title></head><body>
    <h1 id="fixtureTitle">Investissements CSP</h1><div id="fixtureBody"></div>
    <script src="/__trace202_csp_host.js"></script>
    <script src="/trace-wealth-201-engine.js"></script>
    <script src="/trace-wealth-201.js?v=2.0.2.3"></script>
    </body></html>`;
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(html);return;
  }
  if(url.pathname==='/__trace202_csp_host.js'){
   const js=[
    "window.__CSP_TEST_OPEN_COUNT__=0;",
    "window.Trace201Host={",
    " context(){return {active:true,viewer:'la',scope:'mine',accounts:[{id:'pea-fictif',owner:'la',name:'PEA de test',type:'PEA',currency:'EUR'},{id:'av-fictif',owner:'la',name:'Assurance-vie fictive',type:'Assurance-vie',currency:'EUR'}],operations:[]};},",
    " async save(){throw Error('Fixture locale : aucun enregistrement');},",
    " openSheet(title,html){window.__CSP_TEST_OPEN_COUNT__++;document.querySelector('#fixtureTitle').textContent=title;document.querySelector('#fixtureBody').innerHTML=html;}",
    "};"
   ].join('\n');
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end(js);return;
  }
  if(url.pathname==='/__trace202_patrimoine_taps.html'){
   const source=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
   const from=source.indexOf('function trace202OpenTracking('),to=source.lastIndexOf('\n})();');
   if(from<0||to<from)throw Error('Patrimoine delegated router absent');
   const methods=source.slice(from,to);
   const page=`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{font:16px system-ui;padding:20px;background:#f6f5ef}
    button{display:block;min-height:48px;margin:10px 0;padding:12px;border-radius:12px;border:1px solid #c6daca;background:#fff;color:#12402f}
    #result{padding:15px;min-height:28px;background:#eaf5ec}</style>
    <body><div class="page" data-page="wealth">
    <button type="button" id="trace201Entry">Suivi des titres</button>
    <button type="button" id="trace202Explore">Voir mes positions et analyses</button>
    <div id="wealthInvestmentsGrid">
      <button type="button" data-inv-account="pea">PEA courtier de test</button>
      <button type="button" id="wealthAddCard">Ajouter un placement</button>
    </div>
    <button type="button" id="wealthLiquidityCard">Comptes bancaires</button>
    <div id="result" role="status"></div></div>
    <script>
      const state={household:{},investmentAccounts:[{id:'pea',name:'PEA de test',type:'PEA',owner:'la'}],investmentOperations:[]};
      function report(kind,id=''){document.querySelector('#result').textContent=kind+':'+id;}
      window.TraceWealth201={open:id=>report('tracking',id)};
      function openSheet(title){report('sheet',title);}
      function openInvestmentAccountAdd(){report('add');}
      function openAccountSettings(){report('settings');}
      function openInvestmentAccount(a){report('legacy',a.id);}
      ${methods}
      trace202BindWealthActions();
    </script></body></html>`;
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(page);return;
  }
  if(!allow.has(url.pathname)){res.writeHead(404).end('Not in fictional test');return;}
  const file=path.join(root,url.pathname.slice(1));
  const data=fs.readFileSync(file);
  res.writeHead(200,{'Content-Type':allow.get(url.pathname),'Cache-Control':'no-store',
   'X-Content-Type-Options':'nosniff'}).end(data);
 }catch{res.writeHead(404).end('No data');}
});
const viewports=[
 {label:'iPhone-SE-375',width:375,height:667},
 {label:'iPhone-13-390',width:390,height:844},
 {label:'iPhone-Pro-Max-430',width:430,height:932}
];
const screenshots=process.env.TRACE_MOBILE_SCREENSHOTS==='1';
const screenshotRows=[];
async function assertLayout(page,label,step){
 const metrics=await page.evaluate(()=>{
  const root=document.documentElement;
  const body=document.body;
  const stage=document.querySelector('#lab-stage')||document.querySelector('#w201-root');
  const cards=[...document.querySelectorAll('.w201-account, .w201-position, .w201-card')];
  const fields=[...document.querySelectorAll('.w201-field input, .w201-field select')];
  return{
   width:innerWidth,scrollWidth:root.scrollWidth,bodyScroll:body.scrollWidth,
   stageWidth:stage?.getBoundingClientRect().width,
   stageLeft:stage?.getBoundingClientRect().left,
   cards:cards.length,
   badFields:fields.filter(el=>{const r=el.getBoundingClientRect();
    return r.right>innerWidth+1||r.left<0}).map(x=>x.name),
   strayHorizontalScroll:root.scrollWidth>innerWidth+2
  };
 });
 console.log('METRICS '+JSON.stringify({label,step,...metrics}));
 assert.equal(metrics.strayHorizontalScroll,false,label+'/'+step+' horizontal overflow');
 assert.equal(metrics.badFields.length,0,label+'/'+step+' form fields beyond viewport');
 assert.ok(metrics.stageLeft>=0&&metrics.stageWidth<=metrics.width,label+'/'+step+' stage fit');
}
async function saveImage(page,label,step){
 if(!screenshots||label!=='iPhone-13-390')return;
 const buf=await page.screenshot({type:'png',fullPage:true,animations:'disabled'});
 const name=step.replace(/[^a-z0-9-]/gi,'-');
 screenshotRows.push({label,step,name,bytes:buf.length});
 // Photos are fake data, and chunks stay comfortably under job log line limits.
 const b64=buf.toString('base64');
 const count=Math.ceil(b64.length/7000);
 console.log('QA_IMAGE_START '+JSON.stringify({label,step,parts:count,bytes:buf.length}));
 for(let i=0;i<count;i++)console.log('QA_IMAGE_PART '+name+' '+i+' '+b64.slice(i*7000,(i+1)*7000));
 console.log('QA_IMAGE_END '+name);
}
async function transfersQA(page,label){
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 await page.addStyleTag({path:path.join(root,'v5-5.31.17.css')});
 await page.addStyleTag({path:path.join(root,'trace-wealth-201.css')});
 await page.addScriptTag({path:path.join(root,'trace-international-1.0.0.js')});
 const code=app.slice(app.indexOf('const tracePlanLabels='),app.indexOf('// Keep the board'));
 await page.addScriptTag({content:`(()=>{
 const state={household:{},transactions:[]},me='la',$=s=>document.querySelector(s),esc=String;
 const localDateISO=()=>'2026-01-31',txDocId=()=>'test',shortAccountLabel=a=>a.name,nativeMoney=(v,c)=>v+' '+c;
 const visibleBankAccounts=()=>[{id:'a',name:'Compte courant A',currency:'CAD'},{id:'b',name:'Compte courant B',currency:'CAD'}];
 const trackedSavingsAccounts=()=>[{id:'s',name:'Épargne',savingsTracking:'linked',currency:'CAD',openingDate:'2025-01-01'}];
 const accountType=()=>'checking',isReadySavingsAccount=()=>true,accountEstimate=()=>300,savingsLedger=()=>({value:40});
 const bankBalanceBoundary=()=>({}),afterBoundary=()=>true,trace20BalanceTransactions=()=>state.transactions;
 const traceSplit=()=>({}),saveDocument=async()=>{},saveHouseholdSettings=async()=>{},renderAll=()=>renderTransferReminder();
 document.body.innerHTML='<main id="lab-stage"><button id="traceDue"></button><div id="sheetBody"></div></main>';
 const openSheet=(_,html)=>$('#sheetBody').innerHTML=html,closeSheet=()=>$('#sheetBody').innerHTML='';
 ${code}
 const events=[];
 for(const kind of ['touchstart','focusout','click','submit','invalid'])document.addEventListener(kind,e=>events.push(kind+'-'+e.target.id),true);
 window.trQA={state,openTraceTransfers,traceTransferList,events};
 openTraceTransfers('s:s');
 })();`});
 assert.equal(await page.inputValue('[name="dest"]'),'s:s');
 await page.fill('[name="debit"]','12,50');
 assert.match(await page.innerText('#tr-preview'),/287.5/);
 await page.selectOption('[name="frequency"]','month');
 await assertLayout(page,label,'planned-transfer');
 await page.tap('#tr-save');
 await page.waitForSelector('[data-book]',{timeout:4000}).catch(async e=>{
  console.log('TRANSFER_STATUS',await page.evaluate(()=>JSON.stringify({html:document.body.innerText.slice(-650),state:trQA.state,events:trQA.events,invalid:[...document.querySelectorAll('input:invalid')].map(e=>[e.name,e.value])})));
  throw e;
 });
 assert.equal(await page.evaluate(()=>trQA.state.transactions.length),0);
 await page.tap('[data-book]');await page.tap('#tr-save');
 await page.waitForSelector('#tr-entry',{state:'detached',timeout:3000});
 assert.deepEqual(await page.evaluate(()=>[trQA.state.transactions.length,trQA.state.transactions[0].investmentAmount,trQA.traceTransferList()[0].date]),[1,12.5,'2026-02-28']);
 await page.evaluate(()=>trQA.openTraceTransfers('s:s'));
 await page.fill('[name="debit"]','12.50');await page.tap('#tr-save');
 assert.match(await page.innerText('#tr-error'),/déjà présent/);
 await page.tap('#tr-swap');
 assert.equal(await page.inputValue('[name="src"]'),'s:s');
 await page.tap('#tr-save');
 assert.equal(await page.evaluate(()=>trQA.state.transactions[1].transferPurpose),'savings_withdrawal');
}
async function journalQA(page,label){
 await page.evaluate(()=>{
  const accounts=['PEA','Dépôt de garantie','REER','Assurance-vie'].map((type,i)=>({
   type,name:type+' fictif',owner:i===2?'partner':'la',id:'a'+i,currency:i?'CAD':'EUR'}));
  window.journalFixture=accounts;
  window.TraceWealth201.connect({
   context(){return {active:true,scope:'couple',viewer:'la',accounts,operations:[]};},
   openSheet(t,h){document.body.innerHTML='<main id="lab-stage">'+h+'</main>';},
   async save(id,p){
    if(id==='a2')throw Error('Read only');
    window.TraceWealth201Engine.evaluate(p);
    accounts.find(x=>x.id===id).investments201=structuredClone(p);
   }
  });
  window.TraceWealth201.open('a0');
 });
 const act=(name,id)=>page.locator('[data-w201="'+name+'"]'+(id?'[data-id="'+id+'"]':'')).first().tap();
 const fill=async fields=>{
  for(const [name,value] of Object.entries(fields)){
   const loc=page.locator('[name="'+name+'"]');
   if(['type','securityId','newType'].includes(name))await loc.selectOption(value);
   else await loc.fill(value);
  }
 };
 const save=async()=>{
  await page.locator('#w201-save').tap();
  await page.waitForFunction(()=>!document.querySelector('#w201-form')||document.querySelector('#w201-error')?.textContent);
  assert.equal(await page.locator('#w201-error').count(),0,await page.locator('#w201-error').allTextContents()+'');
 };
 await act('cash');await fill({date:'2024-01-01',cash:'0'});await save();
 await act('new-operation');await fill({type:'deposit',date:'2024-01-02',amount:'500'});await save();
 await act('new-buy');assert.equal(await page.inputValue('#w201-type'),'buy');await fill({date:'2024-01-02',securityId:'new',newName:'Atlas',newSymbol:'ATL',newType:'ETF',quantity:'10',unitPrice:'20',fee:'1'});
 assert.match(await page.innerText('#w201-impact'),/PRU 20,1/);
 await assertLayout(page,label,'first-buy');await save();
 const id=await page.evaluate(()=>journalFixture[0].investments201.catalog[0].id);
 await act('new-operation');await fill({type:'dividend',date:'2024-03-23',securityId:id,units:'10',perUnit:'0,75'});await save();
 await act('new-operation');await fill({type:'sell',date:'2024-03-24',securityId:id,quantity:'4',unitPrice:'23'});await save();
 await assertLayout(page,label,'investment-ledger');
 await page.selectOption('#wd-security',id);
 assert.equal(await page.locator('.w201-listrow:visible').count(),3);
 await page.selectOption('#wd-filter','dividend');
 assert.equal(await page.locator('.w201-listrow:visible').count(),1);
 await act('tab','positions');await act('position');
 await act('new-dividend');
 assert.equal(await page.locator('#w201-type').inputValue(),'dividend');
 assert.equal(await page.locator('[name="securityId"]').inputValue(),id);
 await act('cancel');await act('quote');
 await fill({date:'2024-11-02',price:'25',source:'Test'});await save();
 assert.match(await page.locator('.wd-card').first().innerText(),/7,50/);
 await page.locator('.wd-fold summary').filter({hasText:'Classification et stratégie'}).tap();
 await act('strategy');await page.locator('[name="months"]').first().check();await save();
 await act('tab','positions');await act('tab','analysis');await page.selectOption('#wr-year','2024');
 await page.locator('summary').first().tap();
 assert.match(await page.locator('.wr-months').innerText(),/7,50/);
 await assertLayout(page,label,'annual-report');
 await act('reconcile');await fill({date:'2024-11-02',value:'548.50',source:'Test'});
 await page.check('[name="approved"]');await save();
 assert.equal(await page.evaluate(()=>journalFixture[0].investments201.status),'verified');
 await act('tab','operations');await act('past');await act('past-add');
 await fill({date:'2023-01-02',type:'deposit',amount:'5'});await save();
 assert.equal(await page.locator('[data-w201="past-check"]').count(),0);
 await act('past-add');await fill({date:'2023-01-03',type:'withdrawal',amount:'5'});await save();
 await act('past-check');await page.check('[name="approved"]');await save();
 assert.equal(await page.evaluate(()=>journalFixture[0].investments201.openingDate),'2023-01-02');
 await page.evaluate(()=>TraceWealth201.open('a1'));await act('statement');
 await fill({net:'135',value:'125',source:'Test'});await page.check('[name="approved"]');await save();
 assert.equal(await page.evaluate(()=>TraceWealth201.netWorthBridge(journalFixture[1]).nativeCents),12500);
 await page.locator('[data-w201="statement"][data-id=""]').tap();
 await fill({date:'2021-01-01',net:'90',value:'95',source:'Test'});await page.check('[name="approved"]');await save();
 assert.equal(await page.locator('.wd-chart circle').count(),2);
 await assertLayout(page,label,'statement-history');
 await page.evaluate(()=>TraceWealth201.openBalance());
 await assertLayout(page,label,'couple-balance');
 assert.match(await page.locator('#w201-root').innerText(),/Partenaire/);
 await page.evaluate(()=>TraceWealth201.open('a3'));
 await act('insurance');await fill({date:'2024-01-02',euro:'80',units:'20',net:'100',source:'Test'});
 await page.check('[name="approved"]');await save();
 await act('insurance');await page.selectOption('[name="netMode"]','in');
 await fill({date:'2024-02-02',units:'35',flow:'10'});
 await page.selectOption('[name="management"]','managed');await fill({profile:'Équilibré'});
 await page.tap('#uc-more');await fill({ucName:'Fonds test',ucGeo:'Asie',ucSector:'Santé',ucAmount:'30',ucKind:'Actions'});
 await assertLayout(page,label,'insurance-supports');
 assert.match(await page.innerText('#uc-status'),/Reste à détailler/);
 await page.check('[name="approved"]');await save();
 assert.equal(await page.evaluate(()=>journalFixture[3].investments201.insurance.netCents),11000);
 assert.match(await page.innerText('.wd-chart'),/Variation hors apports/);
 await page.tap('[data-uc-tab="geography"]');
 assert.match(await page.innerText('[data-uc-chart="geography"]'),/Asie/);
 assert.equal(await page.evaluate(()=>journalFixture[3].investments201.insurance.totalCents),11500);
 await assertLayout(page,label,'insurance-allocation');
 await page.evaluate(()=>TraceWealth201.open('a2'));
 assert.equal(await page.locator('[data-w201="new-position"]').count(),0);
}
async function boardQA(page,label){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const markup=html.slice(html.indexOf('<section class="page" data-page="wealth"'),html.indexOf('</main>'));
 await page.goto(new URL('/experiments/trace-201-analytics-demo.html',page.url()).href,{waitUntil:'load'});
 await page.addStyleTag({path:path.join(root,'v5-5.31.17.css')});
 await page.addStyleTag({path:path.join(root,'trace-premium-system-5.37.0.css')});
 await page.addStyleTag({path:path.join(root,'trace-wealth-201.css')});
 await page.evaluate(markup=>{
  document.body.innerHTML='<main id="lab-stage" style="padding:15px">'+markup+'</main><div id="controls"></div>';
  document.querySelector('.page').classList.add('active');

  document.querySelector('#wealthReviewAction').hidden=true;
  document.querySelectorAll('#wealthScope button').forEach(el=>el.classList.toggle('active',el.dataset.scope==='couple'));
  document.querySelector('#wealthNetState').textContent='À jour';
  const ports=['PEA','PEA','REER','Assurance-vie','Prêt immobilier','Résidence principale'].map((type,i)=>({
   a:{name:'Compte '+i,id:String(i),productLabel:type,type:i>=4?'Placement sur relevé':type,productKind:i===4?'debt':i===5?'property':null,owner:i%2?'partner':'la',currency:'CAD'},
   p:{netReady:true,cad:[8000,4000,9500,12000,-63000,84000][i]}}));
  const settings={points:[{date:'2023-02-01',cad:2700000,la:1800000,partner:900000,rate:1.48},
    {date:'2023-07-01',cad:3300000,la:2000000,partner:1300000,rate:1.46},
    {date:'2023-10-01',cad:3100000,la:1700000,partner:1400000,rate:1.45}]};
  const app=window.TraceWealth201;
  const board={banks:[{a:{id:'b',owner:'la'},ready:true,cad:3000}],ports,viewer:'la',scopeId:'couple',day:'2024-01-05',
   fx:{currency:'EUR',cadPerUnit:1.5,date:'2024-01-04',source:'Test'},total:5750000,board:settings,
   save:async fn=>{board.board=fn(board.board);app.paint(board);}};
  app.connect({context:()=>({active:true,viewer:'la',accounts:ports.map(x=>x.a),operations:[]}),
   openSheet(t,h){document.querySelector('#controls').innerHTML=h;},save(){throw Error('Unexpected write');}});
  app.paint(board);
 },markup);
 await assertLayout(page,label,'dashboard');
 assert.equal(await page.locator('.pat-grid button').count(),6);
 assert.equal((await page.locator('#wealthTotal').innerText()).replace(/\s/g,''),'57500$');
 await page.locator('[data-unit="EUR"]').tap();
 assert.equal((await page.locator('#wealthTotal').innerText()).replace(/\s/g,''),'38333€');
 await page.locator('#patCompare').tap();
 assert.equal(await page.locator('#patHistory polyline').count(),2);
 await page.locator('#patCompare').tap();
 await page.waitForTimeout(350);
 if(label==='iPhone-SE-375'){
  const shot=await page.screenshot({type:'jpeg',quality:80,scale:'css'});
  for(const part of shot.toString('base64').match(/.{1,6000}/g))console.log('BOARD_VIEW '+part);
 }
 await page.locator('[data-action="project"]').tap();
 await page.fill('[name="monthly"]','100');
 assert.match(await page.locator('#patResult').innerText(),/20 ans/);
 await page.locator('[data-action="goals"]').tap();
 await page.fill('[name="net"]','100000');
 await page.locator('#patGoals button').tap();
 await page.locator('.pat-goal progress').waitFor();
 await page.locator('[data-action="history"]').tap();
 await page.locator('#patSavePoint').tap();
 await assertLayout(page,label,'dashboard-targets');
 await page.locator('[data-action="manual"]').tap();
 assert.equal(await page.locator('[data-open-row]').count(),4,'include my bank and three holdings, never partner accounts');
 await page.locator('[data-open-row]').filter({hasText:'Compte 4'}).tap();
 assert.ok(await page.locator('#w201-form[data-kind="statement"]').isVisible());
 assert.equal(await page.locator('input[name="net"]').count(),0);
 await page.locator('[data-action="balance"]').tap();
 assert.match(await page.locator('#w201-root').innerText(),/Bilan des placements/);
}
async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await webkit.launch({headless:true});
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  for(const {label,width,height} of viewports){
   const context=await browser.newContext({
    viewport:{width,height},deviceScaleFactor:3,isMobile:true,hasTouch:true,
    locale:'fr-FR',colorScheme:'light',reducedMotion:'reduce'
   });
   const page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',err=>errors.push(err.message));
   page.on('requestfailed',req=>errors.push('request failed '+req.url()));
   await page.route('**/*',route=>{
    if(!route.request().url().startsWith(origin+'/')){
     external.push(route.request().url());return route.abort();
    }
    return route.continue();
   });
   try{
    await page.goto(origin+'/experiments/trace-201-analytics-demo.html',{waitUntil:'load'});
    await page.locator('#w201-root').waitFor();
    assert.match(await page.locator('#w201-root').innerText(),/Portefeuille fictif/);
    await assertLayout(page,label,'positions');
    await saveImage(page,label,'positions');
    await page.locator('[data-w201="tab"][data-id="analysis"]').click();
    await page.getByText('Performance et évolution').waitFor();
    assert.match(await page.locator('#w201-root').innerText(),/Répartition des titres/);
    await assertLayout(page,label,'analysis-all');
    await saveImage(page,label,'analysis-all');
    for(const period of ['1','3','6','12','all']){
     await page.locator('[data-w201="period"][data-id="'+period+'"]').click();
     const selectedClass=await page.locator('[data-w201="period"][data-id="'+period+'"]').getAttribute('class');
     assert.equal(selectedClass?.includes('selected'),true);
     await assertLayout(page,label,'analysis-'+period);
    }
    await page.locator('#lab-home').click();
    assert.match(await page.locator('#w201-root').innerText(),/Mes investissements/);
    await assertLayout(page,label,'home');
    await saveImage(page,label,'home');
    await page.locator('#lab-pea').click();
    assert.match(await page.locator('#w201-root').innerText(),/PEA/);
    await assertLayout(page,label,'pea');
    await page.locator('#lab-sample').click();
    await page.locator('[data-w201="position"]').first().click();
    await page.getByText('Classification et stratégie').waitFor();
    const gainReturn=page.locator('.w201-metrics .w201-return');
    await gainReturn.waitFor();
    const gainRect=await gainReturn.boundingBox();
    const gainParentRect=await gainReturn.locator('..').boundingBox();
    console.log('GAIN_RETURN_BOX '+JSON.stringify({label,gainRect,gainParentRect,text:await gainReturn.innerText()}));
    assert.ok(gainRect&&gainParentRect&&gainRect.x+gainRect.width<=gainParentRect.x+gainParentRect.width+1,
     label+' position return must fit its financial card');
    assert.ok(gainRect.height<=22,label+' percent return must stay on a single line');
    await assertLayout(page,label,'position-detail');
    await saveImage(page,label,'position-detail');
    await page.locator('[data-w201="new-buy"]').click();
    await page.locator('#w201-form').waitFor();
    await assertLayout(page,label,'buy-form');
    await saveImage(page,label,'buy-form');
    // Submit valid fictional data: the preview must reject every save, without
    // freezing the action button or losing the form, on each iPhone viewport.
    await page.locator('#w201-form input[name="date"]').fill('2026-11-05');
    await page.locator('#w201-form input[name="quantity"]').fill('1');
    await page.locator('#w201-form input[name="unitPrice"]').fill('10');
    await page.locator('#w201-save').click();
    await page.waitForFunction(()=>document.querySelector('#w201-error')?.textContent.includes('Mode démonstration'));
    assert.match(await page.locator('#w201-error').innerText(),/aucune écriture ou sauvegarde/);
    assert.equal(await page.locator('#w201-save').isEnabled(),true,label+' save must be retryable after rejection');
    assert.equal(await page.locator('#w201-form input[name="quantity"]').inputValue(),'1');
    await assertLayout(page,label,'buy-rejected');
    // A second attempt must also fail safely, without any external traffic.
    await page.locator('#w201-save').click();
    assert.equal(await page.locator('#w201-save').isEnabled(),true,label+' retry must remain enabled');
    assert.ok(await page.locator('#w201-form').count()===1);
    // Real WebKit touch events on replaceable Patrimoine buttons.
    // Uses the exact delegated handler extracted from the live application,
    // a completely local fixture and no finance database or network requests.
    await page.goto(origin+'/__trace202_patrimoine_taps.html',{waitUntil:'load'});
    await page.locator('#trace202Explore').tap();
    assert.equal(await page.locator('#result').innerText(),'tracking:');
    await page.locator('[data-inv-account="pea"]').tap();
    assert.equal(await page.locator('#result').innerText(),'tracking:pea');
    await page.evaluate(()=>{
     document.querySelector('#wealthInvestmentsGrid').innerHTML=
      '<button type="button" data-inv-account="pea">PEA remplacé après recalcul FX</button>'+
      '<button type="button" id="wealthAddCard">Ajouter un placement</button>';
    });
    await page.locator('[data-inv-account="pea"]').tap();
    assert.equal(await page.locator('#result').innerText(),'tracking:pea');
    await page.locator('#wealthAddCard').tap();
    assert.equal(await page.locator('#result').innerText(),'add:');
    await page.locator('#wealthLiquidityCard').tap();
    assert.equal(await page.locator('#result').innerText(),'settings:');
    await page.evaluate(()=>{window.TraceWealth201.open=()=>{throw Error('Simulated follow-up failure');};});
    await page.locator('#trace201Entry').tap();
    assert.match(await page.locator('#result').innerText(),/sheet:Investissements indisponibles/);
    // Live CSP blocks the former inline connect() call. Check the actual
    // external module connects to an authenticated fixture under strict CSP.
    await page.goto(origin+'/__trace202_csp_bridge.html',{waitUntil:'load'});
    assert.equal(await page.evaluate(()=>typeof window.TraceWealth201?.open),'function');
    assert.equal(await page.evaluate(()=>window.TraceWealth201.dashboardSummary().portfolios),2);
    await page.evaluate(()=>window.TraceWealth201.open());
    await page.locator('#fixtureBody .w201-account').first().waitFor();
    assert.match(await page.locator('#fixtureTitle').innerText(),/Investissements/);
    await page.locator('#fixtureBody .w201-account').first().tap();
    assert.match(await page.locator('#fixtureTitle').innerText(),/TRACE 2.0.2/);
    assert.match(await page.locator('#fixtureBody').innerText(),/PEA de test/);
    assert.ok(await page.evaluate(()=>window.__CSP_TEST_OPEN_COUNT__>=2));
    // Insurance-only iPhone workflow: two fund balances, optional unit-linked details,
    // and an explicitly refused fake save. No bank connection or actual Supabase writes.
    await page.evaluate(()=>window.TraceWealth201.open('av-fictif'));
    await page.getByText('Fonds en euros').waitFor();
    await page.getByText('Unités de compte').waitFor();
    await assertLayout(page,label,'insurance-summary');
    await page.locator('[data-w201="insurance"]').tap();
    await page.locator('#w201-form input[name="euro"]').fill('273,01');
    await page.locator('#w201-form input[name="units"]').fill('277,40');
    assert.match(await page.locator('#wd-sum').innerText(),/550,41/);
    await page.locator('#w201-form input[name="date"]').fill('2026-11-04');
    await page.locator('#w201-form input[name="source"]').fill('BNP fictif');
    await page.locator('#w201-form input[name="approved"]').check();
    await assertLayout(page,label,'insurance-form');
    await page.locator('#w201-save').tap();
    await page.waitForFunction(()=>document.querySelector('#w201-error')?.textContent.includes('Fixture locale'));
    assert.equal(await page.locator('#w201-save').isEnabled(),true);
    assert.equal(await page.locator('#w201-form input[name="euro"]').inputValue(),'273,01');
    await saveImage(page,label,'insurance-review');
    // Real Patrimoine HTML, stylesheet and renderWealth(), with fictional
    // accounts and real delegated touch routing — no Supabase or bank access.
    await page.goto(origin+'/__trace203_wealth_layout.html',{waitUntil:'load'});
    const tile=name=>page.locator('.pat-grid button').filter({hasText:name});
    const action=name=>page.locator('[data-action="'+name+'"]');
    const opened=()=>page.evaluate(()=>document.body.dataset.opened);
    assert.equal(await page.locator('.pat-grid button').count(),3);
    assert.equal(await page.locator('.trace203-wealth-nav,#assetGrid,#wealthInvestmentsGrid,#wealthChart').count(),0);
    assert.match(await tile('CELI').innerText(),/2 comptes/);
    assert.equal(await page.locator('#wealthTotal').innerText(),'—');
    assert.equal(await page.locator('#wealthNetState').innerText(),'À vérifier');
    assert.ok(await page.locator('#wealthReviewAction').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await saveImage(page,label,'patrimoine-redesign');
    await page.locator('#wealthReviewAction').tap();
    assert.equal(await page.locator('[data-open-row]').count(),2);
    await tile('CELI').tap();
    await page.locator('[data-open-row]').filter({hasText:'CELI ET2'}).tap();
    assert.equal(await opened(),'celi2');
    await tile('Comptes courants').tap();
    assert.equal(await opened(),'bank-bank');
    await action('manual').tap();
    await page.locator('[data-open-row]').filter({hasText:'CELI ET1'}).tap();
    assert.equal(await opened(),'edit-celi1');
    await action('manual').tap();
    await page.locator('[data-open-row]').filter({hasText:'PEA'}).tap();
    assert.ok(await page.locator('#w201-form[data-kind="cash"]').isVisible());
    await action('capture').tap();
    assert.equal(await opened(),'capture-');
    await tile('PEA').tap();
    assert.equal(await opened(),'pea');
    await page.locator('[data-w201="capture"]').tap();
    assert.equal(await opened(),'capture-pea');
    await action('add').tap();
    assert.equal(await opened(),'add');
    // Screenshot capture: offline review with fictional image and account (no OCR CDN).
    await page.goto(origin+'/__trace204_capture_import.html',{waitUntil:'load'});
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8//8/AwMDEwMDAwMDAwAkBgMB/DXemwAAAABJRU5ErkJggg==','base64');
    assert.equal(await page.locator('#wcapAccount').inputValue(),'pea');
    await page.locator('#wcapFile').setInputFiles({name:'fictional-pea.png',mimeType:'image/png',buffer:png});
    await page.locator('#wcapDate').fill('2026-11-08');
    await page.locator('#wcapText').fill(
     'PEA\n3 819,25 €\nÉvaluation Titres 3 680,96 €\nEspèces 138,29 €\n'+
     'AIR LIQUIDE\n187,78 EUR 06/11 -1,02 %\n3 PRU 159,123 563,34 €');
    await page.locator('#wcapAnalyze').tap();
    assert.equal(await page.locator('[data-capture-row]').count(),1);
    assert.equal(await page.locator('#wcapQuantity0').inputValue(),'3');
    assert.equal(await page.locator('#wcapQuoteDate0').inputValue(),'2026-11-06');
    await assertLayout(page,label,'capture-import-review');
    await saveImage(page,label,'capture-import-review');
    await page.locator('#wcapApprove').check();
    await page.locator('#wcapSave').tap();
    await page.waitForFunction(()=>!!window.__SAVED_CAPTURE__);
    const savedCapture=await page.evaluate(()=>window.__SAVED_CAPTURE__);
    assert.equal(savedCapture.brokerCapture.totalCents,381925);
    assert.equal(savedCapture.brokerCapture.securitiesCents,368096);
    assert.equal(savedCapture.openingCashCents,13829);
    assert.equal(savedCapture.positions.length,1);
    assert.equal(savedCapture.positions[0].quantityMicro,3000000);
    assert.equal(savedCapture.operations.length,0);
    assert.equal(savedCapture.status,'draft');
    assert.ok(savedCapture.brokerCapture.partial);
    await page.goto(origin+'/experiments/trace-201-analytics-demo.html',{waitUntil:'load'});
    await page.locator('#w201-root').waitFor();
    await journalQA(page,label);
    await boardQA(page,label);
    await page.goto(origin+'/experiments/trace-201-analytics-demo.html',{waitUntil:'load'});
    await transfersQA(page,label);
    assert.deepEqual(external.filter(url=>!url.startsWith('blob:')),[],label+' attempted external network request');
    assert.deepEqual(errors.filter(error=>!error.startsWith('request failed blob:')),[],label+' page error');
    console.log('QA_MOBILE_PASS '+label);
   }finally{await context.close();}
  }
  console.log('QA_COMPLETE '+JSON.stringify({viewports:viewports.map(x=>x.label),engine:'WebKit',
   realIphone:false,productionUntouched:true,images:screenshotRows}));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
run().catch(e=>{console.error('QA_MOBILE_FAIL',e.stack||String(e));process.exitCode=1;server.close();});
