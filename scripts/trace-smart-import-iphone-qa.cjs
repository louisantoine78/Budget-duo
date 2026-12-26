'use strict';
/* Isolated Safari iPhone flow. All bank data is fictional; localhost only. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {webkit}=require('playwright-core');
const root=path.join(__dirname,'..');
const allowed=new Map([
 ['/trace-smart-inbox-3.5.0.js','text/javascript'],
 ['/trace-import-calendar-5.37.0.js','text/javascript'],
 ['/trace-premium-panels-5.37.0.css','text/css'],
 ['/v5-5.31.17.css','text/css']
]);
const html=[
 '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
 '<link rel="stylesheet" href="/v5-5.31.17.css"><link rel="stylesheet" href="/trace-premium-panels-5.37.0.css">',
 '</head><body><div id="importCalendar"></div><div id="traceDayNotice"></div>',
 '<div id="traceSmartOverlay" class="hidden"></div>',
 '<input type="file" id="traceSmartFiles" accept="image/*" multiple hidden><script>',
 'window.__month="2026-11";window.__staged=[];window.__attempts={};window.__boundary="";',
 'window.TraceBankBridge={',
 'accounts(){return[{id:"card",name:"Carte fictive CAD",type:"card",currency:"CAD",opening:{date:window.__boundary,mode:"end"}}];},',
 'month(){return window.__month;},setMonth(m){window.__month=m;},',
 'smartDrafts(id,date){return window.__staged.filter(x=>x.accountId===id&&(date==null||x.date===date));},',
 'importDays(){return[];},gaps(){return[];},afterBoundaryFor(id,day){return !window.__boundary||day>window.__boundary;},',
 'importDayInfo(){return{entry:null,pending:0,unresolved:0,confirmed:0,drafts:0};},dayTransactions(){return[];},',
 'async smartStageRows(id,name,rows){rows.forEach((row,i)=>window.__staged.push({id:"draft-"+window.__staged.length,',
 'kind:"smart_draft",accountId:id,status:"pending",...row}));',
 'return{added:rows.length,matched:0,suppressed:0};},openBankSettings(){window.__openSettings=true;}',
 '};',
 'window.TraceImportGuide={genericCardPaymentLabel(){return false;},suggest(){return "expense";}};',
 'window.TraceBankDocuments={',
 'async extract(file){const n=file.name;const count=window.__attempts[n]=(window.__attempts[n]||0)+1;',
 'if(n.startsWith("fail")||(n.startsWith("retry")&&count===1))throw Error("OCR indisponible sur cette capture test");',
 'const row={date:"2026-11-12",name:"Restaurant test",amount:20.98,type:"expense",bankDirection:"out"};',
 'if(n.startsWith("unbilled"))return{text:"Autorisées non facturées",structuredCandidates:[{...row,authorizationPending:true}],quality:{}};',
 'return{text:"Novembre 2026",structuredCandidates:[row],quality:{}};',
 '},sourceAccountHints(){return{currency:"CAD",kind:"card"};},extractCandidates(){return{candidates:[]};}};',
 '</script>',
 '<script src="/trace-smart-inbox-3.5.0.js"></script><script src="/trace-import-calendar-5.37.0.js"></script>',
 '<script>window.TraceImportCalendar.render();</script></body></html>'
].join('');
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(html);return;}
 const type=allowed.get(pathname);
 if(!type){res.writeHead(404);res.end('Not found');return;}
 try{res.writeHead(200,{'Content-Type':type});res.end(fs.readFileSync(path.join(root,pathname.slice(1))));}
 catch(err){res.writeHead(500);res.end(String(err));}
});
const wait=page=>page.waitForTimeout(100);
async function upload(page,name){
 await page.tap('#quickAdd');
 assert.equal(await page.locator('[data-pick-photo]').count(),2);
 assert.equal(await page.evaluate(()=>document.querySelector('.t26-add').scrollWidth<=innerWidth+2),true);
 await page.tap('[data-pick-photo="card"]');
 await page.locator('#traceSmartFiles').setInputFiles({
  name,mimeType:'image/png',buffer:Buffer.from('fictional screenshot bytes')
 });
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await webkit.launch({headless:true});
  const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:3,isMobile:true,hasTouch:true});
  const page=await context.newPage();
  page.on('pageerror',err=>console.log('Page error',err.message));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.hostname!=='127.0.0.1')return route.abort();
   return route.continue();
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
  const menu=app.slice(app.indexOf('function openTraceAddMenu()'),app.indexOf('function traceImportAccountChoices()'));
  await page.addStyleTag({path:path.join(root,'trace-wealth-201.css')});
  await page.addScriptTag({content:`(()=>{
   const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],me='la',esc=String;
   document.body.insertAdjacentHTML('afterbegin','<button id="quickAdd">Ajouter</button><div id="test-sheet"></div>');
   const visibleBankAccounts=()=>[...TraceBankBridge.accounts(),{id:'bank',name:'Compte bancaire de test',type:'checking',currency:'EUR'}];
   const accountType=a=>a.type,shortAccountLabel=a=>a.name,traceTransferList=()=>[],localDateISO=()=>'2026-11-12';
   const openSheet=(_,html)=>$('#test-sheet').innerHTML=html,closeSheet=()=>$('#test-sheet').innerHTML='';
   window.TraceInternational={currency:a=>a.currency};
   ${menu}
   $('#quickAdd').onclick=openTraceAddMenu;
  })();`});
  await page.locator('[data-calendar-account="card"]').click();
  assert.equal(await page.locator('#smartBatchStart').count(),0);
  assert.equal(await page.locator('[data-select-day="2026-11-02"]').isDisabled(),false,
   'A card with no initial balance must not inherit Nov 10 as its cutoff');
  await page.locator('#traceCalPrev').click();
  assert.match(await page.locator('.trace-cal-month-control').innerText(),/octobre 2026/i);
  assert.equal(await page.locator('[data-select-day="2026-10-31"]').isDisabled(),false);
  await page.locator('#traceCalNext').click();
  assert.match(await page.locator('.trace-cal-legend-help').first().innerText(),/Aucun solde de référence/i);
  // A recorded Nov 9 closing balance must NOT disable historical calendar imports.
  await page.evaluate(()=>{window.__boundary='2026-11-09';window.TraceImportCalendar.render();});
  assert.equal(await page.locator('[data-select-day="2026-11-02"]').isDisabled(),false,
   'November 2 remains accessible even with a November 9 bank snapshot');
  assert.match(await page.locator('.trace-cal-legend-help').first().innerText(),/journées antérieures/i);
  await page.locator('[data-select-day="2026-11-02"]').click();
  assert.match(await page.locator('#traceDayAction').innerText(),/Journée historique avant le solde de référence/i);
  await page.locator('#dayActionClose').click();
  await page.locator('#traceCalPrev').click();
  assert.equal(await page.locator('[data-select-day="2026-10-31"]').isDisabled(),false);
  await page.locator('#traceCalNext').click();
  await page.evaluate(()=>{window.__boundary='';window.TraceImportCalendar.render();});

  await upload(page,'fail.png');
  await page.locator('.trace-smart-failures').waitFor();
  assert.match(await page.locator('.trace-smart-failures').innerText(),/OCR indisponible sur cette capture test/);
  assert.equal(await page.locator('[data-smart-retry]').count(),1);
  await page.locator('[data-smart-manual]').click();
  await page.locator('.manual-date').fill('2026-11-12');
  await page.locator('.manual-name').fill('Restaurant test');
  await page.locator('.manual-amount').fill('20,98');
  await page.locator('#manualStageRows').click();
  await page.waitForFunction(()=>window.__staged.length===1);
  assert.equal(await page.evaluate(()=>window.__staged[0].status),'pending');
  assert.match(await page.locator('#smartTitle').innerText(),/Opérations à examiner/);
  await page.locator('#smartDone').click();
  await upload(page,'retry.png');
  await page.locator('[data-smart-retry]').waitFor();
  await page.locator('[data-smart-retry]').click();
  await page.waitForFunction(()=>window.__staged.length===2);
  assert.equal(await page.evaluate(()=>window.__attempts['retry.png']),2);
  await page.locator('#smartDone').click();
  await upload(page,'unbilled.png');
  await page.waitForFunction(()=>document.querySelector('#smartTitle')?.textContent==='Opérations à examiner');
  await wait(page);
  assert.equal(await page.evaluate(()=>window.__staged.length),2,'Unbilled authorization must not be staged');
  assert.match(await page.locator('.trace-smart-intro').innerText(),/autorisation/i);
  await page.tap('#smartDone');
  for(const file of ['trace-international-1.0.0.js','trace-import-guide-1.2.1.js','trace-movement-questions-1.0.0.js']){
   await page.addScriptTag({path:path.join(root,file)});
  }
  await page.evaluate(()=>{
   document.querySelector('#traceSmartOverlay').classList.add('trace-smart-overlay');
   window.__staged=[{id:'old',accountId:'card',date:'2026-11-10',name:'Ancien brouillon',type:'expense',amount:3}];window.savedQuick=[];
   Object.assign(window.TraceBankBridge,{
    currentOwner:()=> 'la',importRecipients:()=>[{id:'la',name:'Moi'},{id:'couple',name:'Nous deux'}],
    smartDuplicateMatches:d=>d==='copy'?[{status:'recorded'}]:[],
    inspect:()=>[{status:'missing',accountingIncluded:true}],
    importCategoryOptions:()=>[{id:'food',name:'Repas'}],suggestImportCategory:()=>'food',
    async smartApproveDraft(id,v){
     window.savedQuick.push(v);window.__staged=window.__staged.filter(x=>x.id!==id);return {saved:true};
    },
    async smartIgnoreDraft(id){window.__staged=window.__staged.filter(x=>x.id!==id);}
   });
  });
  await upload(page,'quick.png');
  await page.locator('#tq-card').waitFor({timeout:4000});
  assert.equal(await page.locator('#tq-cat').isVisible(),true,await page.innerText('#tq-card'));
  assert.equal(await page.inputValue('#tq-cat'),'food');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
  assert.match(await page.innerText('#smartTitle'),/1 \/ 1/);
  await page.locator('.t26-who label').filter({hasText:'Nous deux'}).tap();
  await page.tap('#tq-yes');
  assert.deepEqual(await page.evaluate(()=>savedQuick.map(x=>[x.categoryId,x.amount,x.beneficiary])),[['food',20.98,'couple']]);
  assert.equal(await page.locator('#traceSmartOverlay').isVisible(),false);
  assert.match(await page.innerText('#traceDayNotice'),/en attente/);
  await page.evaluate(()=>{
   window.__staged=['later','copy','approve','remove'].map(id=>({id,accountId:'card',date:'2026-11-12',amount:12,name:'Repas test',bankDirection:'out',type:'expense'}));
   TraceSmartInbox.review('card');
  });
  const swipe=async dx=>page.evaluate(dx=>{
   const el=document.querySelector('.tq-swipe');
   // Synthetic pointer events do not own a native pointer capture.
   el.setPointerCapture=()=>{};
   for(const [type,delta] of [['pointerdown',0],['pointermove',dx],['pointerup',dx]])
    el.dispatchEvent(new PointerEvent(type,{isPrimary:true,button:0,pointerId:5,pointerType:'touch',clientX:160+delta,clientY:120}));
  },dx);
  await swipe(-120);
  assert.match(await page.innerText('#tq-card'),/Doublon/);
  await swipe(120);
  assert.equal(await page.evaluate(()=>savedQuick.length),1);
  await page.tap('#tq-later');await swipe(120);
  await page.waitForFunction(()=>window.savedQuick.length===2,null,{timeout:3000});
  await page.tap('#tq-ignore');
  assert.equal(await page.evaluate(()=>window.__staged.length),3);
  await page.tap('#tq-confirm');
  assert.deepEqual(await page.evaluate(()=>window.__staged.map(x=>x.id)),['later','copy']);
  assert.equal(await page.evaluate(()=>savedQuick.length),2);
  assert.equal(await page.locator('#traceSmartOverlay').isVisible(),false);
  assert.match(await page.innerText('#traceDayNotice'),/en attente/);
  await page.evaluate(()=>{
   window.__staged=[{id:'unknown',accountId:'card',date:'2026-11-12',amount:12,name:'Repas test',bankDirection:'out',type:'unknown'}];
   TraceSmartInbox.review('card');
  });
  assert.match(await page.innerText('#tq-card'),/payé ou reçu/);
  await swipe(120);assert.equal(await page.evaluate(()=>savedQuick.length),2);
  await page.evaluate(()=>{
   const accounts=TraceBankBridge.accounts();
   TraceBankBridge.accounts=()=>[...accounts,{id:'bank',name:'Compte test',type:'checking',currency:'CAD'}];
   const draft={date:'2026-11-12',type:'unknown',accountId:'bank',bankDirection:'in',amount:12};
   window.__staged=[
    {...draft,id:'claim',name:'Dépôt direct / Sun Life'},
    {...draft,id:'work',name:'Remboursement de dépenses',amount:null,suggestedAmount:71.34,
      sourcePreview:'data:image/jpeg;base64,AA==',raw:'Travail | Décimales non confirmées',needsAmountReview:true},
    {...draft,id:'cardpay',bankDirection:'out',name:'Paiement / American Express'},
    {...draft,id:'price',name:'Boutique test',type:'expense',amount:null,suggestedAmount:81.35,
      sourcePreview:'data:image/jpeg;base64,AA==',raw:'Boutique test | Décimales non confirmées',
      bankDirection:'out',needsAmountReview:true}
   ];
   TraceSmartInbox.review('bank');
  });
  assert.match(await page.innerText('#tq-card'),/À qui revient/);
  assert.ok(await page.isDisabled('#tq-yes'));
  await page.tap('input[value="pass_through_reimbursement"]');
  assert.ok(await page.isDisabled('#tq-yes'));
  await page.fill('#t27-person','Camille');
  await swipe(120);assert.equal(await page.evaluate(()=>savedQuick.length),2);
  await page.tap('#tq-yes');
  assert.equal(await page.evaluate(()=>savedQuick[2].counterparty),'Camille');
  assert.equal(await page.inputValue('#t27-price'),'71,34');
  await page.fill('#t27-price','71,38');
  await page.tap('#tq-yes');
  await page.tap('input[value="employer_reimbursement"]');
  await page.tap('#tq-yes');
  assert.equal(await page.evaluate(()=>savedQuick[3].amount),71.38);
  await page.tap('input[value="external_card_payment"]');
  await page.tap('#tq-yes');
  assert.deepEqual(await page.evaluate(()=>savedQuick.slice(2).map(x=>x.type)),['pass_through_reimbursement','employer_reimbursement','external_card_payment']);
  assert.equal(await page.inputValue('#t27-price'),'81,35');
  await page.fill('#t27-price','8,533');
  await page.tap('#tq-yes');
  assert.match(await page.innerText('#tq-feedback'),/décimales/);
  await page.fill('#t27-price','8,53');
  await page.tap('#tq-yes');
  assert.equal(await page.evaluate(()=>savedQuick.length),5);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
  await page.tap('#tq-yes');
  assert.equal(await page.evaluate(()=>savedQuick[5].amount),8.53);
  assert.equal(await page.evaluate(()=>savedQuick[5].amountChecked),true);
  console.log('PASS Guided reimbursements, payment outside TRACE and inline decimal correction');
  console.log('PASS Quick capture: review, category, sharing, postpone, swipe, duplicate lock and exclusion');
  await budgetQA(await context.newPage(),app);
  await context.close();
  console.log('PASS Safari iPhone: missing bank balance, past months, failed OCR, manual fallback, retry, unbilled exclusion');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
async function budgetQA(page,app){
 page.setDefaultTimeout(6000);
 page.on('pageerror',err=>console.log('Budget page error',err.message));
 await page.route('**/*',r=>r.abort());
 const extract=(start,end)=>{
  const a=app.indexOf(start),b=app.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,start);
  return app.slice(a,b);
 };
 const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const budget=index.slice(index.indexOf('<section class="page" data-page="budget">'),index.indexOf('<section class="page" data-page="activity">'));
 const sheet=index.slice(index.indexOf('<div id="sheetBackdrop"'),index.indexOf('<div id="traceEmailVerified"'));
 await page.setContent('<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+budget+sheet+'</body></html>');
 for(const file of ['v5-5.31.17.css','trace-premium-panels-5.37.0.css','trace-premium-system-5.37.0.css','trace-wealth-201.css']){
  await page.addStyleTag({path:path.join(root,file)});
 }
 await page.addScriptTag({path:path.join(root,'trace-premium-panels-5.37.0.js')});
 await page.addScriptTag({content:`(()=>{
  ${extract('const $=s=>document.querySelector','const initialBudgetMonth=')}
  let me='la',partner='partner',budgetMonth='2026-01',budgetScope='mine';
  const household={id:'demo'},state={household:{},transactions:[],categories:[{id:'subscriptions',name:'Abonnements',type:'expense',budgetKind:'fixed'}],budgets:[]};
  const uiIcon=()=>'',shortMemberName=id=>id==='la'?'Alex':'Sam',traceWritesBlocked=false;
  const renderHome=()=>{},updateSegments=()=>{},manageCategories=()=>{},insightYear=()=>[],insightYearTopCategory=()=>null;
  window.TraceInsights={renderCategories(){},renderAnnual(){}};
  window.testBudget={state,log:[],switchPerson(){me='partner';partner='la';},showTogether(){budgetScope='couple';renderBudget();},openBudgetAdd,openBudgetEdit,summary};
  async function saveDocument(key,item){
   if(key==='budgets'&&window.testBudget.fail){window.testBudget.fail=false;throw Error('fixture');}
   window.testBudget.log.push([key,JSON.parse(JSON.stringify(item))]);
  }
  ${extract('function cat(id)','function showGate')}
  ${extract('function openSheet(t,h)','/* Solde à l')}
  ${extract('function txs(m,s','function months6')}
  ${extract('function categoryKind(c)','function manageCategories')}
  ${extract('function setBudgetMonth(next)','/* Account defaults')}
  ${extract('function budgetCategoriesFor(kind)','async function copyPreviousBudget')}
  document.querySelector('[data-page=budget]').classList.add('active');
  renderBudget();
 })();`});
 const add=()=>page.locator('[data-budget-add="fixed"]').first().tap();
 const tap=s=>page.tap(s);
 await add();
 await page.fill('#budgetAddAmount','11,99');
 await tap('#budgetNewCategory');
 await page.fill('#budgetNewName','Musique');
 assert.equal(await page.inputValue('#budgetAddAmount'),'11,99');
 await tap('#saveBudgetAdd');
 assert.equal(await page.evaluate(()=>testBudget.state.budgets[0].month),'2026-01');
 assert.equal(await page.evaluate(()=>testBudget.state.budgets[0].scope),'la');
 await add();
 await page.selectOption('#budgetAddCategory','subscriptions');
 await tap('#budgetNewCategory');
 await page.fill('#budgetNewName','Cinéma');
 await tap('label:has(#budgetJoint) span');
 await page.fill('#budgetAddAmount','19,99');
 assert.equal(await page.inputValue('#budgetMineAmount'),'10,00');
 assert.equal(await page.inputValue('#budgetPartnerAmount'),'9,99');
 await page.fill('#budgetMineAmount','7,50');
 assert.equal(await page.inputValue('#budgetPartnerAmount'),'12,49');
 assert.ok(await page.evaluate(()=>document.querySelector('#sheetBody').scrollWidth<=innerWidth+1));
 if(process.env.CI){
  const shot=await page.screenshot({type:'jpeg',quality:60,scale:'css'});
  console.log('BUDGET_VIEW '+shot.toString('base64'));
 }
 await page.evaluate(()=>testBudget.fail=true);
 await tap('#saveBudgetAdd');
 assert.match(await page.innerText('#traceBudgetShareError'),/Catégorie créée/);
 await tap('#saveBudgetAdd');
 assert.deepEqual(await page.evaluate(()=>testBudget.log.map(x=>x[0])),['categories','budgets','categories','budgets']);
 assert.deepEqual(await page.evaluate(()=>['la','partner','couple'].map(x=>Math.round(testBudget.summary('2026-01',x).eb*100))),[1949,1249,3198]);
 await add();await tap('#budgetNewCategory');
 await page.fill('#budgetNewName','  MUSIQUE  ');await page.fill('#budgetAddAmount','99');
 await tap('#saveBudgetAdd');await tap('#saveBudgetAdd');
 assert.match(await page.innerText('#traceBudgetShareError'),/existe déjà/);
 assert.equal(await page.evaluate(()=>testBudget.log.length),4);
 await tap('#cancelBudgetAdd');
 await page.evaluate(()=>{testBudget.switchPerson();testBudget.openBudgetEdit(testBudget.state.budgets[1].id);});
 assert.equal(await page.inputValue('#budgetMineAmount'),'12,49');
 await page.fill('#budgetPartnerAmount','4,00');await tap('#saveBudgetEdit');
 assert.deepEqual(await page.evaluate(()=>testBudget.state.budgets[1].shareAmounts),{la:4,partner:15.99});
 await page.evaluate(()=>{testBudget.showTogether();testBudget.openBudgetAdd('income');});
 assert.ok(await page.isVisible('#budgetNewName'));
 await page.fill('#budgetNewName','Prime test');
 await page.fill('#budgetAddAmount','12,21');
 assert.equal(await page.inputValue('#budgetMineAmount'),'6,11');
 await tap('#saveBudgetAdd');
 assert.equal(await page.evaluate(()=>testBudget.state.categories.at(-1).type),'income');
 assert.equal(await page.evaluate(()=>testBudget.state.transactions.length),0);
 console.log('PASS Budget: January, new categories, cents, both members, duplicate guard and retry');
}
