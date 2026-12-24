'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const E=require(path.join(root,'trace-wealth-201-engine.js'));
const W=require(path.join(root,'trace-wealth-201.js'));
const acct=()=>({id:'one-pea',name:'PEA de test fictif',type:'PEA',owner:'la',currency:'EUR'});
const started=()=>{
 const p=W.blank(acct());p.openingDate='2026-11-01';p.openingCashCents=20000;p.openingCashConfirmed=true;
 p.positions=[{id:'line-a',name:'Titre fictif',symbol:'TEST',assetType:'Action',
  quantityMicro:E.quantity(2),costBasisCents:10000,isin:'',marketMic:'',strategy:{}}];
 p.catalog=p.positions.map(x=>({...x}));return p;
};
test('TRACE 2.0.1 uses existing investment account identity, no import or demo positions',()=>{
 const a=acct(),p=W.blank(a);
 assert.equal(p.id,a.id);
 assert.equal(p.schema,1);
 assert.equal(p.status,'draft');
 assert.equal(p.positions.length,0);
 assert.equal(p.operations.length,0);
 assert.equal(p.openingCashConfirmed,false);
 assert.equal(W.productionSummary(p).ready,false);
 assert.doesNotThrow(()=>E.evaluate(p));
 assert.equal(W.load({...a,investments201:p}).id,a.id);
 assert.deepEqual(W.load({...a,investments201:p}).positions,[]);
});
test('a confirmed broker baseline requires real prices, opening cash, and a matching valuation',()=>{
 let p=started();
 assert.throws(()=>W.reconcile(p,{date:'2026-11-06',value:'300',source:'Courtier'}),/Cours datés manquants/);
 p=E.setQuote(p,'line-a',{priceUnits:E.price('60'),date:'2026-11-05',source:'Relevé de test',kind:'manuel'});
 assert.throws(()=>W.reconcile(p,{date:'2026-11-06',value:'300',source:'Courtier'}),/Écart/);
 const verified=W.reconcile(p,{date:'2026-11-06',value:'320',source:'Courtier fictif'});
 assert.equal(verified.status,'verified');
 assert.equal(verified.brokerVerification.statementValueCents,32000);
 assert.equal(verified.brokerVerification.source,'Courtier fictif');
 const summary=W.productionSummary(verified);
 assert.equal(summary.ready,true);
 assert.equal(summary.value,320);
 assert.equal(summary.cash,200);
 assert.equal(summary.securities,120);
 assert.equal(summary.positions.length,1);
 assert.equal(summary.positions[0].symbol,'TEST');
 assert.equal(summary.positions[0].quantity,2);
 assert.equal(summary.positions[0].value,120);
 assert.equal(verified.snapshots.length,1);
 assert.equal(verified.snapshots[0].source,'Rapprochement : Courtier fictif');
 assert.equal(p.status,'draft');
 assert.equal(p.snapshots.length,0);
});
test('unverified or mismatched account data never silently becomes live Patrimoine value',()=>{
 const a=acct(),p=started();
 assert.equal(W.productionSummary(p).ready,false);
 assert.throws(()=>W.load({...a,investments201:{...p,id:'different'}}),/non compatible/);
 assert.throws(()=>W.load({...a,investments201:{...p,currency:'CAD'}}),/non compatible/);
 const invalid={...p,status:'verified',brokerVerification:{date:'bad'}};
 assert.throws(()=>W.productionSummary(invalid),/Rapprochement incomplet/);
});
test('same journal engine can reject overselling and insufficient cash without mutating an opening snapshot',()=>{
 const p=started(),initial=JSON.stringify(p);
 const buy={id:'op1',date:'2026-11-04',type:'buy',securityId:'line-a',
  quantityMicro:E.quantity(1),unitPriceUnits:E.price('30'),feeCents:100,amountCents:0};
 const trial=E.previewOperation(p,buy);
 assert.equal(trial.cashBeforeCents,20000);
 assert.equal(trial.cashAfterCents,16900);
 const next=E.appendOperation(p,buy);
 assert.equal(E.evaluate(next).positions[0].quantityMicro,E.quantity(3));
 const tooMany={...buy,id:'op2',type:'sell',quantityMicro:E.quantity(4)};
 assert.throws(()=>E.appendOperation(next,tooMany),/Vente supérieure/);
 assert.equal(JSON.stringify(p),initial);
});
test('version, assets, consolidated wealth dashboard, live host bridge and conservative release scope',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const main=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const version=JSON.parse(fs.readFileSync(path.join(root,'trace-version.json'),'utf8'));
 assert.equal(version.build,'5.37.27');
 assert.ok(version.release.includes('2.0.2'));
 assert.ok(main.includes("window.__TRACE_BUILD__='5.37.27'"));
 assert.match(html,/id="patOverview"/);
 assert.ok(html.includes('trace-wealth-201-engine.js?v=2.0.2'));
 assert.ok(html.includes('trace-wealth-201.js?v=2.0.2'));
 assert.ok(html.includes('trace-wealth-201.css?v=2.0.2'));
 assert.match(main,/window\.Trace201Host=Object\.freeze/);
 assert.match(main,/traceStrictWriteSnapshot\(portfolio\)/);
 assert.match(main,/await saveDocument\('investment_accounts',next\)/);
 assert.match(main,/const ops=state\.investmentOperations\.filter\(o=>o\.accountId===account\.id/);
 assert.doesNotMatch(main,/if\(account\.investments201\?\.schema===1&&account\.investments201\.status==='verified'\)/);
 assert.match(main,/function portfolioLedger\(account,override=null,removeId=null,cutoff=null\)/);
 for(const id of ['wealthTotal','patUnit','patHistory','patOverview','wealthScope'])
  assert.match(html,new RegExp('id="'+id+'"'));
 for(const page of ['home','budget','activity','wealth'])
  assert.match(html,new RegExp('data-page="'+page+'"'));
 assert.match(html,/data-nav="wealth"/);
 assert.doesNotMatch(html,/src="experiments\/wealth-investments-lab/);
 const js=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 assert.doesNotMatch(js,/createClient\(|\.rpc\(|\.from\(['"]transactions|localStorage|sessionStorage|window\.fetch\(/);
 assert.match(js,/n’aura|aucune position fictive|aucun achat fictif/i);
});


test('native TRACE 2.0.1 UI uses authenticated existing accounts, respects owner and does not preload sample holdings',()=>{
 const a=acct(),partner={id:'partner-reer',name:'REER fictif',type:'REER',owner:'partner',currency:'CAD'};
 let last='',lastTitle='';
 const rootEl={querySelectorAll(){return[];},querySelector(){return null;}};
 const prior=global.document;
 global.document={querySelector(sel){if(sel==='#w201-root')return rootEl;return null;}};
 try{
  W.connect({
   context(){return{active:true,viewer:'la',scope:'couple',accounts:[a,partner],operations:[]};},
   openSheet(t,h){lastTitle=t;last=h;},
   async save(){throw Error('No persistence during UI tests');}
  });
  W.open();
  assert.match(lastTitle,/Investissements/);
  assert.match(last,/PEA de test fictif/);
  assert.match(last,/REER fictif/);
  assert.doesNotMatch(last,/Dassault Systèmes|Air Liquide/);
  W.open(a.id);
  assert.match(last,/Aucun titre détenu/);
  assert.match(last,/Position initiale/);
  W.open(partner.id);
  assert.match(last,/REER fictif/);
  assert.doesNotMatch(last,/data-w201="new-position"/);
  assert.doesNotMatch(last,/data-w201="new-operation"/);
 }finally{global.document=prior;}
});
test('portfolio edits and correction actions are structurally available but source-account writes are strictly scoped',()=>{
 const code=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 const main=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 assert.match(code,/data-w201="edit-operation"|btn\('Corriger','edit-operation'/);
 assert.match(code,/E\.appendOperation\(p,op,old\?\.id\|\|null\)/);
 assert.match(code,/E\.previewOperation\(p,op,original\?\.id\|\|null\)/);
 assert.match(main,/account\.owner!==me/);
 assert.match(main,/traceWritesBlocked/);
 assert.match(main,/traceStrictWriteSnapshot\(portfolio\)/);
 assert.match(main,/await saveDocument\('investment_accounts',next\)/);
 assert.doesNotMatch(code,/\bSupabase\b.*createClient|localStorage\.setItem/);
});


test('dated broker-reported valuations yield true chart points, never fabricated market quotes',()=>{
 let p=started();
 p.snapshots=[
  {date:'2026-11-02',valueCents:30000,source:'Relevé du 02 novembre'},
  {date:'2026-11-04',valueCents:30100,source:'Relevé du 04 novembre'}
 ];
 assert.equal(E.chartSeries(p,'all').ready,true);
 assert.equal(E.chartSeries(p,'all').points[1].valueCents,30100);
 assert.equal(E.chartSeries(p,'all').points[1].source,'Relevé du 04 novembre');
 assert.equal(E.evaluate(p).valueCents,null);
 assert.equal(W.productionSummary(p).ready,false);
 const js=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 assert.match(js,/Relevé courtier :/);
 assert.match(js,/const snapshot=E\.snapshotAt|snapshot=E\.snapshotAt/);
 assert.match(js,/lineChart\(ts\.points,p\.currency,chartMode\)/);
 assert.match(js,/Ce n’est pas un rendement TWR|pas un rendement TWR/);
});
test('TRACE 2.0.1 does not modify legacy 5.37 portfolioLedger, savingsLedger or global net logic',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const oldLedger=app.slice(app.indexOf('function portfolioLedger('),app.indexOf('const nativeMoney='));
 assert.doesNotMatch(oldLedger,/investments201/);
 const oldSavings=app.slice(app.indexOf('function savingsLedger('),app.indexOf('function portfolioLedger('));
 assert.doesNotMatch(oldSavings,/investments201/);
 const oldNet=app.slice(app.indexOf('function renderWealth('),app.indexOf('function renderAll('));
 assert.match(oldNet,/bankCAD\+investments/);
 assert.match(oldNet,/const investments=ports\.reduce/);
 assert.doesNotMatch(oldNet,/addPortfolioValue|trace201Total|snapshotTotalCents/);
 assert.match(app,/if\(account\?\.investments201\?\.schema===1/);
});

test('allocation breakdown is exact, excludes cash, and refuses missing active prices',()=>{
 let p=started();
 p.positions[0].symbol='TEST';p.positions[0].sector='Technologie';p.positions[0].geography='Europe';
 p.positions.push({id:'line-b',name:'Fonds fictif',symbol:'ETF',assetType:'ETF',
  sector:'Diversifié',geography:'Monde',quantityMicro:E.quantity(2),costBasisCents:30000});
 p.catalog=p.positions.map(x=>({...x}));
 p=E.setQuote(p,'line-a',{priceUnits:E.price('50'),date:'2026-11-05',source:'Relevé contrôlé',kind:'manuel'});
 const missing=E.allocationBreakdown(p);
 assert.equal(missing.ready,false);
 assert.equal(missing.missing,1);
 assert.match(missing.reason,/Cours manquants/);
 p=E.setQuote(p,'line-b',{priceUnits:E.price('150'),date:'2026-11-05',source:'Relevé contrôlé',kind:'manuel'});
 const a=E.allocationBreakdown(p);
 assert.equal(a.ready,true);
 assert.equal(a.currency,'EUR');
 assert.equal(a.totalCents,40000);
 assert.equal(a.positions.length,2);
 assert.equal(a.types.length,2);
 assert.equal(a.types[0].label,'ETF');
 assert.equal(a.types[0].percentage,75);
 assert.equal(a.types[1].percentage,25);
 assert.equal(a.sectors.find(x=>x.label==='Technologie').valueCents,10000);
 assert.equal(a.geographies.find(x=>x.label==='Monde').valueCents,30000);
 assert.equal(a.types.reduce((sum,x)=>sum+x.valueCents,0),a.totalCents);
 assert.equal(E.evaluate(p).cashCents,20000);
});

test('dated period performance removes external flows and is explicit about its approximation',()=>{
 let p=started();
 p.snapshots=[
  {date:'2026-11-01',valueCents:30000,source:'Courtier : ouverture'},
  {date:'2026-11-07',valueCents:33000,source:'Courtier : contrôle'}
 ];
 p.operations=[{id:'cash-1',date:'2026-11-04',type:'deposit',amountCents:2000,feeCents:0}];
 const perf=E.periodPerformance(p,'all');
 assert.equal(perf.from,'2026-11-01');
 assert.equal(perf.to,'2026-11-07');
 assert.equal(perf.gainCents,1000);
 assert.ok(Math.abs(perf.percent-(1000/31000*100))<1e-9);
 assert.match(perf.method,/Dietz modifiée/);
 assert.equal(E.chartSeries(p,'all').points.at(-1).flowAdjustedCents,31000);
 assert.equal(E.periodPerformance({...p,snapshots:p.snapshots.slice(0,1)},'all'),null);
});

test('analytics are limited to investment module and surface missing evidence rather than fake values',()=>{
 const ui=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 assert.match(ui,/periodPerformance\(p,chartPeriod\)/);
 assert.match(ui,/allocationBreakdown\(p\)/);
 assert.match(ui,/\['1','1M'\].*\['3','3M'\].*\['6','6M'\].*\['12','1A'\].*\['all','Tout'\]/);
 assert.match(ui,/aucune pondération fictive|Aucune pondération fictive/);
 assert.match(ui,/Dietz modifiée/);
 assert.match(css,/\.w201-periods/);
 assert.match(css,/\.w201-bar-track/);
 assert.doesNotMatch(css,/(^|\n)\s*(?:body|:root|\.home|\.budget|\.activity)\s*\{/m);
});

test('standalone iPhone prototype is disconnected from real financial storage',()=>{
 const preview=fs.readFileSync(path.join(root,'experiments/trace-201-analytics-demo.html'),'utf8');
 const ui=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 assert.match(preview,/E\.demo\(\)/);
 assert.match(preview,/Mode démonstration : aucune écriture ou sauvegarde autorisée/);
 assert.match(preview,/Données et cotations fictives/);
 assert.match(preview,/date:'2026-01-10',valueCents:E\.cents\('2200'\)/);
 assert.doesNotMatch(preview,/createClient\(|trace_cas_save_document|config\.js|\.from\(['"]documents/);
 assert.match(ui,/s\.unrealizedCents\/s\.costBasisCents\*100/);
 assert.match(ui,/x\.unrealizedCents\/x\.costBasisCents\*100/);
});

test('Patrimoine investment summary is scoped, broker-neutral, and leaves linked CELIs in Épargne',()=>{
 const pea={...acct(),name:'Mon PEA · courtier libre',investments201:started()};
 const reer={id:'retirement',name:'REER local',type:'REER',owner:'partner',currency:'CAD'};
 const celi={id:'savings-celi',name:'CELI épargne',type:'CELI',owner:'la',currency:'CAD',
  savingsTracking:'linked'};
 let view={active:true,viewer:'la',scope:'mine',accounts:[pea,celi],operations:[]};
 W.connect({
  context(){return view;},
  openSheet(){},
  async save(){throw Error('No writes in summary test');}
 });
 const personal=W.dashboardSummary();
 assert.equal(personal.portfolios,1);
 assert.equal(personal.positions,1);
 assert.equal(personal.initialized,1);
 assert.equal(personal.verified,0);
 assert.equal(personal.toReview,1);
 assert.equal(personal.savings,1);
 view={...view,scope:'couple',accounts:[pea,celi,reer]};
 const household=W.dashboardSummary();
 assert.equal(household.portfolios,2);
 assert.equal(household.positions,1);
 assert.equal(household.savings,1);
 assert.equal(household.verified,0);
 view={...view,operations:[{id:'old-op',accountId:pea.id,status:'confirmed'}]};
 const legacy=W.dashboardSummary();
 assert.equal(legacy.legacy,1);
 assert.equal(legacy.positions,0);
 assert.equal(legacy.toReview,2);
 assert.equal(JSON.stringify(pea.investments201),JSON.stringify(started()));
});

test('new in-place Patrimoine summary never enters bank or portfolio total calculations',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 assert.equal(html.split('id="patOverview"').length,2);
 assert.ok(css.includes('.pat-grid'));
 const net=app.slice(app.indexOf('function renderWealth('),app.indexOf('function renderAll('));
 assert.ok(net.includes('window.TraceWealth201.paint({scopeId:sId,viewer:me,ports,'));
 assert.ok(net.includes('total:netComplete?Math.round(total*100):null'));
 assert.match(net,/const investments=ports\.reduce/);
 assert.match(net,/total=bankCAD\+investments/);
 const totalCalculation=net.slice(0,net.indexOf('const savings=ports.filter('));
 const amountArithmetic=totalCalculation.slice(totalCalculation.indexOf('const investments=ports.reduce'));
 assert.ok(amountArithmetic.length>0);
 assert.doesNotMatch(amountArithmetic,/investments201|\bE\.evaluate\(/);
 // A captured broker balance may block an incomplete total; it must NEVER
 // contribute its unverified amount to the actual CAD calculation.
 assert.ok(totalCalculation.includes('x.p.netReady!==true'));
 assert.ok(app.includes('function trace202PortfolioForNet(a)'));
 assert.ok(app.includes('window.TraceWealth201?.netWorthBridge?.(a,legacyExists)'));
 for(const page of ['home','budget','activity'])assert.match(html,new RegExp('data-page="'+page+'"'));
});

test('dated FX conversion uses fixed-point cents and refuses stale, future or unsourced rates',()=>{
 const quote={cadPerUnit:1.5732,date:'2026-11-06',source:'Banque du Canada · Valet'};
 const eur=E.cadValue(32000,'EUR',quote,'2026-11-07');
 assert.equal(eur.ready,true);
 assert.equal(eur.valueCents,50342);
 assert.equal(eur.rate,'1.5732');
 assert.equal(eur.date,'2026-11-06');
 assert.equal(eur.source,quote.source);
 assert.equal(E.cadValue(32000,'CAD',null,'2026-11-07').valueCents,32000);
 assert.equal(E.cadValue(32000,'EUR',null,'2026-11-07').ready,false);
 assert.equal(E.cadValue(32000,'EUR',{...quote,source:''},'2026-11-07').ready,false);
 assert.equal(E.cadValue(32000,'EUR',{...quote,date:'2026-10-31'},'2026-11-07').ready,true);
 assert.equal(E.cadValue(32000,'EUR',{...quote,date:'2026-10-30'},'2026-11-07').ready,false);
 assert.equal(E.cadValue(32000,'EUR',{...quote,date:'2026-11-08'},'2026-11-07').ready,false);
 assert.equal(E.cadValue(32000,'EUR',{...quote,cadPerUnit:0},'2026-11-07').ready,false);
 assert.equal(E.cadValue(32000,'EUR',{...quote,cadPerUnit:Infinity},'2026-11-07').ready,false);
 assert.equal(E.cadValue(Number.MAX_SAFE_INTEGER,'EUR',{...quote,cadPerUnit:99999},'2026-11-07').ready,false);
 assert.equal(E.cadValue(1,'EUR',{...quote,cadPerUnit:'1.005'},'2026-11-07').valueCents,1);
 assert.throws(()=>E.cadValue(-1,'EUR',quote,'2026-11-07'),/invalide/);
 assert.throws(()=>E.cadValue(100,'EUR',quote,'2026-11-32'),/Date/);
});

test('multi-portfolio view requires broker validation and a dated CAD quote to show a complete total',()=>{
 const a=acct();
 let p=started();
 p=E.setQuote(p,'line-a',{priceUnits:E.price('60'),date:'2026-11-05',source:'Relevé fictif',kind:'manuel'});
 p=W.reconcile(p,{date:'2026-11-06',value:'320',source:'Courtier fictif'});
 const day=new Date().toISOString().slice(0,10);
 const account={...a,investments201:p,fxCadPerUnit:1.5732,
  fxRateDate:day,fxRateProvider:'Banque du Canada · Valet'};
 let env={active:true,viewer:'la',scope:'mine',accounts:[account],operations:[]};
 W.connect({context(){return env;},openSheet(){},async save(){throw Error('No writes');}});
 const ok=W.portfolioOverview();
 assert.equal(ok.complete,true);
 assert.equal(ok.totalCadCents,50342);
 assert.equal(ok.records[0].nativeCents,32000);
 assert.equal(ok.records[0].verified,true);
 assert.equal(ok.records[0].status,'Rapproché');
 assert.equal(ok.records[0].fx.source,'Banque du Canada · Valet');
 const without={...account,id:'another',name:'Autre PEA',investments201:undefined};
 env={...env,accounts:[account,without]};
 const incomplete=W.portfolioOverview();
 assert.equal(incomplete.complete,false);
 assert.equal(incomplete.totalCadCents,null);
 assert.equal(incomplete.missing,1);
 env={...env,accounts:[{...account,fxRateProvider:null}]};
 const noSource=W.portfolioOverview();
 assert.equal(noSource.complete,false);
 assert.equal(noSource.records[0].status,'Taux à vérifier');
 assert.equal(noSource.totalCadCents,null);
});

test('multicurrency UI preserves account-only gains and does not create a global percentage',()=>{
 const js=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 const legacy=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 assert.match(js,/portfolioOverview\(\)/);
 assert.match(js,/E\.cadValue\(value,p\.currency,p\.currency==='CAD'\?null/);
 assert.match(js,/Une performance commune en %/);
 assert.match(js,/Aucune position fictive n’est importée/);
 assert.match(js,/const legacy=isLegacy\(a\)/);
 assert.match(css,/\.w201-overview/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|createClient\(|window\.fetch\(/);
 const oldNet=legacy.slice(legacy.indexOf('function renderWealth('),legacy.indexOf('function renderAll('));
 assert.match(oldNet,/const investments=ports\.reduce/);
 assert.match(oldNet,/total=bankCAD\+investments/);
});


test('TRACE 2.0.2 opens uninitialized portfolios directly but protects legacy journals and savings',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const entry=app.slice(app.indexOf('function openInvestmentAccount(account)'),app.indexOf('function editInvestmentRate('));
 assert.ok(entry.includes('!state.investmentOperations.some(o=>o.accountId===account.id)'));
 assert.ok(entry.includes("!['CELI','Épargne','Livret','Savings'].includes(account.type)"));
 assert.ok(entry.includes('window.TraceWealth201.open(account.id);return;'));
 assert.ok(!entry.includes('window.TraceWealth201.save('));
});

test('TRACE 2.0.2 displays a read-only Patrimoine gateway without inventing missing holdings',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const wealth=app.slice(app.indexOf('function renderWealth(){'),app.indexOf('window.Trace201Host=Object.freeze('));
 for(const needle of [
  'const needsSetup=!isSavings&&!a.investments201&&',
  "needsSetup?'À initialiser'",
  'Renseigner les positions et les espèces',
  'window.TraceWealth201?.dashboardSummary?.()',
  'window.TraceWealth201?.portfolioOverview?.()',
  'valuation?.complete===true&&valuation.totalCadCents!==null',
  'trace204-invest-overview',
  'trace204-invest-state',
  'quickCount(\'wealthQuickInvestments\',placements.length)',
  'quickCount(\'wealthQuickSavings\',savings.length)',
  'quickCount(\'wealthQuickCash\',banks.length)',
  'const investments=ports.reduce',
  'total=bankCAD+investments'
 ])assert.ok(wealth.includes(needle),'Missing read-only Patrimoine guard: '+needle);
 assert.ok(app.includes("button.matches('#trace201Entry,#trace202Explore')"));
 assert.ok(app.includes('trace202BindWealthActions();'));
 assert.ok(index.includes('id="patOverview"'));
 assert.ok(css.includes('.trace202-wealth-panel'));
 assert.ok(css.includes('@media(max-width:370px)'));
 for(const forbidden of ['saveDocument(','removeDocument(','createClient(']){
  assert.ok(!wealth.includes(forbidden),'Unexpected mutation in overview: '+forbidden);
 }
});

test('TRACE 2.0.2 release stamp, runtime and investment assets remain aligned',()=>{
 const version=JSON.parse(fs.readFileSync(path.join(root,'trace-version.json'),'utf8'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const ui=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 assert.equal(version.build,'5.37.27');
 assert.ok(version.release.startsWith('TRACE 2.0.2'));
 assert.ok(app.includes("window.__TRACE_BUILD__='5.37.27';window.__TRACE_PUBLIC_RELEASE__='2.0.2';"));
 assert.ok(html.includes('<meta name="trace-build" content="5.37.27">'));
 for(const asset of ['trace-wealth-201.css','trace-wealth-201-engine.js','trace-wealth-201.js']){
  assert.ok(html.includes(asset+'?v='+(asset==='trace-wealth-201.js'?'2.0.2.9':asset==='trace-wealth-201.css'?'2.0.2.14':'2.0.2.2')),'Missing cache-bust: '+asset);
 }
 assert.ok(html.includes('v5-app-5.37.0.js?v=5.37.27'));
 assert.ok(ui.includes("host.openSheet('Investissements · TRACE 2.0.2'"));
});


test('TRACE 2.0.2 iPhone hotfix delegates dynamic investment clicks safely without financial writes',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const from=app.indexOf('function trace202OpenTracking(');
 const to=app.lastIndexOf('\n})();');
 assert.ok(from>0&&to>from,'Actual delegated click functions must exist');
 const source=app.slice(from,to);
 const attached={},opened=[],errors=[],notices=[];
 const page={dataset:{},contains(){return true;},addEventListener(name,fn){
  assert.equal(name,'click');
  assert.equal(attached.click,undefined,'one listener, not one listener per redraw');
  attached.click=fn;
 }};
 const state={investmentAccounts:[
  {id:'pea',name:'PEA courtier indépendant',type:'PEA',owner:'la'},
  {id:'celi',name:'CELI épargne',type:'CELI',savingsTracking:'linked',owner:'la'},
  {id:'historical',name:'PEA historique',type:'PEA',owner:'la'}
 ],investmentOperations:[{accountId:'historical',id:'old-op'}]};
 const window={TraceWealth201:{open:id=>opened.push(['tracking',id])},alert:msg=>notices.push(msg)};
 const context={
  document:{querySelector:selector=>selector==='.page[data-page="wealth"]'?page:null},
  window,state,
  openSheet:(title)=>opened.push(['sheet',title]),
  openInvestmentAccountAdd:()=>opened.push(['add']),
  openAccountSettings:()=>opened.push(['settings']),
  openInvestmentAccount:account=>opened.push(['legacy',account.id]),
  console:{error:(...args)=>errors.push(args.map(String).join(' '))}
 };
 const api=new Function(...Object.keys(context),source+
  '\nreturn {trace202OpenTracking,trace202BindWealthActions};')(...Object.values(context));
 api.trace202BindWealthActions();
 api.trace202BindWealthActions();
 assert.equal(typeof attached.click,'function');
 const tap=(selector,dataset={})=>{
  const button={dataset,matches:list=>list.split(',').includes(selector)};
  attached.click({target:{closest:()=>button}});
 };
 tap('#trace201Entry');
 tap('#trace202Explore');
 tap('[data-inv-account]',{invAccount:'pea'});
 tap('[data-inv-account]',{invAccount:'celi'});
 tap('[data-inv-account]',{invAccount:'historical'});
 tap('#wealthAddCard');
 tap('#wealthLiquidityCard');
 tap('[data-foreign-bank]');
 assert.deepEqual(opened,[
  ['tracking',''],['tracking',''],['tracking','pea'],
  ['legacy','celi'],['legacy','historical'],['add'],['settings'],['settings']
 ]);
 // Replacement button nodes still route through the same page listener.
 tap('[data-inv-account]',{invAccount:'pea'});
 assert.deepEqual(opened.at(-1),['tracking','pea']);
 // Invalid tracking module reports failure rather than a no-op.
 window.TraceWealth201.open=()=>{throw Error('Open failed');};
 tap('#trace202Explore');
 assert.equal(opened.at(-1)[0],'sheet');
 assert.ok(notices.length===0);
 assert.ok(errors.some(x=>x.includes('Open failed')));
 assert.ok(!source.includes('saveDocument('));
 assert.ok(!source.includes('removeDocument('));
});


test('CSP-safe production bridge connects real investment module without inline execution',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const js=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 assert.match(html,/Content-Security-Policy/);
 assert.match(html,/script-src 'self' https:\/\/cdn\.jsdelivr\.net/);
 assert.doesNotMatch(html,/script-src[^;"]*'unsafe-inline'/);
 assert.ok(html.includes('trace-wealth-201.js?v=2.0.2.9'));
 assert.ok(!html.includes('window.TraceWealth201?.connect(window.Trace201Host)'));
 assert.ok(js.includes('if(root.Trace201Host)api.connect(root.Trace201Host);'));
 assert.ok(app.includes('window.Trace201Host=Object.freeze({'));
 assert.ok(html.indexOf('src="v5-app-5.37.0.js?v=5.37.27"')<
   html.indexOf('src="trace-wealth-201.js?v=2.0.2.9"'));
 assert.ok(!js.includes('createClient('));
 assert.ok(!js.includes('localStorage'));
});

test('Patrimoine 2.0.2 premium reorganisation preserves counts, grouping and trusted totals',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 const ui=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 const total=html.indexOf('id="wealthTotal"');
 assert.ok(total>0&&html.indexOf('id="patOverview"')>total);
 for(const id of ['traceWealthInvestments','traceWealthSavings','traceWealthCash','wealthSavingsGrid','wealthInvestmentsGrid','assetGrid','wealthTrend','wealthChart','patOther','trace201Entry','trace201WealthSummary']){
  assert.ok(!html.includes('id="'+id+'"'),'Duplicate widget found: '+id);
 }
 assert.ok(!html.includes('trace203-wealth-nav'));
 for(const action of ['manual','capture','add','history','balance','goals','project'])
  assert.equal(ui.split('data-action="'+action+'"').length,2);
 assert.ok(ui.includes('chooseRows(d,g.items,g.label)'));
 assert.ok(ui.includes('d.openBank(row.a)'));
 assert.ok(ui.includes('if(manual)enterRow(d,row)'));
 assert.ok(ui.includes('items.filter(x=>x.a.owner===d.viewer)'));
 assert.ok(ui.includes("if(action==='capture')return importCapture(a.id)"));
 assert.ok(ui.includes('amountInput(captured)'));
 const wealth=app.slice(app.indexOf('function renderWealth(){'),app.indexOf('window.Trace201Host=Object.freeze('));
 assert.ok(wealth.includes('const investments=ports.reduce'));
 assert.ok(wealth.includes('total=bankCAD+investments'));
 assert.ok(wealth.includes('valuation?.complete===true&&valuation.totalCadCents!==null'));
 assert.ok(wealth.includes("'À vérifier'"));
 assert.ok(!wealth.includes('id="trace202Explore"'),'Repeated full width button should not be presented');
 assert.ok(!wealth.includes('trace203-wealth-compact'),'Repeated summary panel should not be rendered');
 assert.ok(html.includes('id="wealthNetState"'));
 assert.ok(html.includes('id="wealthReviewAction"'));
 assert.ok(wealth.includes('reviewAction.hidden=netComplete'));
 assert.ok(wealth.includes("$('#wealthTotal').textContent=netComplete?money(total):'—'"));
 assert.ok(css.includes('.pat-entry'));
 assert.ok(wealth.includes("review.hidden=netComplete"));
 assert.ok(wealth.includes("openBank:a=>openTraceAccountDetail(a.id"));
 assert.ok(wealth.includes('updateSegments();return;'));
 for(const dangerous of ['saveDocument(','removeDocument(','createClient(']){
  assert.ok(!wealth.includes(dangerous),'Read-only overview should not write finance data');
 }
});


test('TRACE 2.0.2 Patrimoine never shows an invented zero for imported broker holdings',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const wealth=app.slice(app.indexOf('function renderWealth('),app.indexOf('function renderAll('));
 assert.ok(app.includes('function trace202PortfolioForNet(a)'),
  'detailed unintegrated positions must block the legacy zero from net worth');
 const start=wealth.indexOf(' const tile=({a,p})=>{');
 const end=wealth.indexOf('\n };',start);
 assert.ok(start>=0&&end>start,'expected an isolated portfolio card renderer');
 const expression=wealth.slice(start+' const tile='.length,end+3).trim();
 const state={investmentOperations:[]};
 const nativeMoney=(n,c)=>c+':'+Number(n).toFixed(2);
 const money=n=>'CAD:'+Number(n).toFixed(2);
 const window={TraceWealth201:{productionSummary:()=>({ready:true,value:3819.25})}};
 const tile=Function('state','window','nativeMoney','money','esc','me','wealthScope',
  'return ('+expression+');')(state,window,nativeMoney,money,x=>String(x),'la','mine');
 const a={id:'pea',name:'PEA TEST',type:'PEA',currency:'EUR',investments201:{
  status:'draft',positions:[{id:'air'},{id:'cda'},{id:'sp'},{id:'dsy'}],
  brokerCapture:{date:'2026-11-08',currency:'EUR',
   securitiesCents:368096,cashCents:13829,totalCents:null,partial:true}
 }};
 const ledger={value:0,hasFx:true,netReady:false,fx:1.5732,fxDate:'2026-11-06'};
 const html=tile({a,p:ledger});
 assert.match(html,/EUR:3819\.25/,'sum of read-only broker securities and cash is visible');
 assert.match(html,/CAD:6008\./,'EUR/CAD reference is not a fabricated 0');
 assert.match(html,/Titres \+ espèces de la capture/);
 assert.match(html,/non rapprochée/);
 assert.doesNotMatch(html,/EUR:0\.00|CAD:0\.00/);
 const noCapture={...a,investments201:{...a.investments201,brokerCapture:null}};
 assert.match(tile({a:noCapture,p:ledger}),/À rapprocher/);
 assert.doesNotMatch(tile({a:noCapture,p:ledger}),/EUR:0\.00/);
 const verified={...a,investments201:{...a.investments201,status:'verified'}};
 assert.match(tile({a:verified,p:{...ledger,netReady:true}}),/EUR:3819\.25/);
 const withoutTracking={...a,investments201:null};
 assert.match(tile({a:withoutTracking,p:ledger}),/À initialiser/);
 assert.match(wealth,/portefeuille.*rapproché/);
});

test('verified new investment ledger contributes exactly once, while draft, FX and legacy conflicts fail closed',()=>{
 let p=started();
 p=E.setQuote(p,'line-a',{priceUnits:E.price('60'),date:'2026-11-05',
  source:'Relevé courtier fictif',kind:'manuel'});
 const verified=W.reconcile(p,{date:'2026-11-06',value:'320',source:'Relevé complet fictif'});
 const a={...acct(),investments201:verified,fxCadPerUnit:1.5732,
  fxRateDate:'2026-11-06',fxRateProvider:'Banque du Canada · Valet'};
 const net=W.netWorthBridge(a,false,'2026-11-08');
 assert.equal(net.ready,true);
 assert.equal(net.mode,'detailed');
 assert.equal(net.nativeCents,32000);
 assert.equal(net.cadCents,50342);
 assert.equal(net.fx,'1.5732');
 assert.equal(net.fxDate,'2026-11-06');
 assert.equal(W.netWorthBridge(a,true,'2026-11-08').ready,false,
  'new and legacy journals for the same account cannot be added twice');
 assert.equal(W.netWorthBridge({...a,investments201:null},false,'2026-11-08').mode,'legacy');
 const copy=JSON.stringify(a);
 const pending={...verified,status:'draft',brokerCapture:{totalCents:123456789,partial:true}};
 assert.equal(W.netWorthBridge({...a,investments201:pending},false,'2026-11-08').ready,false,
  'captured totals are evidence only, not net-worth values');
 assert.equal(W.netWorthBridge({...a,fxRateProvider:''},false,'2026-11-08').ready,false,
  'an unsourced FX rate must not be silently accepted');
 assert.equal(W.netWorthBridge({...a,fxRateDate:'2026-10-31'},false,'2026-11-08').ready,false,
  'a stale FX rate must block current net worth');
 assert.equal(W.netWorthBridge({...a,fxRateDate:'2026-11-09'},false,'2026-11-08').ready,false,
  'a future FX rate must block current net worth');
 const tampered={...verified,openingCashCents:verified.openingCashCents+100};
 assert.equal(W.netWorthBridge({...a,investments201:tampered},false,'2026-11-08').ready,false,
  'a stale verified flag must not survive a changed broker baseline');
 assert.equal(JSON.stringify(a),copy,'the net bridge must never mutate account data');
 // For a live dashboard, the market FX must be current on the test date.
 // Keep the fixed 2026-11-08 cases above to test historical/future rates.
 const currentFxAccount={...a,fxRateDate:new Date().toISOString().slice(0,10)};
 W.connect({context(){return{active:true,viewer:'la',scope:'mine',accounts:[currentFxAccount],operations:[]};},
  openSheet(){},async save(){throw Error('Read-only test');}});
 const overview=W.portfolioOverview();
 assert.equal(overview.verified,1);
 assert.equal(overview.totalCadCents,50342);
 assert.equal(overview.complete,true);
});

test('net-worth renderer and financial analysis use the same one-ledger bridge',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const bridge=app.slice(app.indexOf('function trace202PortfolioForNet('),
  app.indexOf('function trace20TrackAux('));
 const view=app.slice(app.indexOf('function renderWealth('),
  app.indexOf('window.Trace201Host=Object.freeze('));
 const analysis=app.slice(app.indexOf('function openPortfolioAnalysis('),
  app.indexOf('function renderWealth('));
 assert.match(bridge,/const legacyExists=state\.investmentOperations\.some/);
 assert.match(bridge,/window\.TraceWealth201\?\.netWorthBridge\?\.\(a,legacyExists\)/);
 assert.match(bridge,/if\(!bridge\.ready\)return/);
 assert.match(bridge,/netReady:false/);
 assert.match(bridge,/netReady:true,detailedNet:true/);
 assert.match(view,/const ports=accounts\.map\(a=>\(\{a,p:trace202PortfolioForNet\(a\)\}\)\)/);
 assert.match(view,/const investments=ports\.reduce\(\(sum,x\)=>sum\+\(x\.p\.netReady\?x\.p\.cad:0\),0\)/);
 assert.match(analysis,/trace202PortfolioForNet\(a\)/);
 assert.match(app,/cad:p\.netReady\?p\.cad:null/);
 assert.match(app,/ready:p\.netReady===true/);
 for(const forbidden of ['saveDocument(', 'removeDocument(', 'createClient('])
  assert.ok(!bridge.includes(forbidden),'wealth bridge must not write persistent financial data');
});

test('Patrimoine account management is owner-only and safe for empty accounts',()=>{
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const source=app.slice(app.indexOf('function traceInvestmentDeleteEligibility('),
   app.indexOf('function openInvestmentAccountManage('));
 assert.ok(source.startsWith('function traceInvestmentDeleteEligibility('));
 const a={id:'test-av',name:'Assurance-vie fictive',owner:'la',type:'Assurance-vie',
  currency:'EUR',openingBalance:null,currentValueCad:0,valueCad:0};
 const state={investmentAccounts:[a],transactions:[],investmentOperations:[],smartImports:[],
   reconciliations:[]};
 const testDelete=Function('state','me','window',source+';return traceInvestmentDeleteEligibility;')(
   state,'la',{TraceInternational:{exactMoney:x=>{const n=Number(x);return Number.isFinite(n)?n:null;}}});
 assert.equal(testDelete(a).allowed,true,'unused insurance account can be deleted');
 assert.equal(testDelete({...a,owner:'partner'}).allowed,false,'partner account is read-only');
 assert.equal(testDelete({...a,openingBalance:2800}).allowed,false,'funded savings are protected');
 assert.equal(testDelete({...a,valueCad:400}).allowed,false,'valued investments are protected');
 assert.equal(testDelete({...a,investments201:{
  status:'draft',positions:[],catalog:[],operations:[],quotes:{},quoteHistory:{},
  snapshots:[],openingCashConfirmed:false,openingCashCents:0}}).allowed,true,
  'an opened but still blank detailed ledger may be removed');
 assert.equal(testDelete({...a,investments201:{
  status:'draft',positions:[{id:'etf'}],operations:[]}}).allowed,false);
 assert.equal(testDelete({...a,investments201:{
  status:'draft',positions:[],brokerCapture:{partial:true}}}).allowed,false);
 const refs=[
  ['transactions',{investmentAccountId:a.id}],
  ['investmentOperations',{accountId:a.id}],
  ['smartImports',{investmentAccountId:a.id}],
  ['reconciliations',{accountId:a.id}]
 ];
 for(const [field,entry] of refs){
  state[field].push(entry);
  assert.equal(testDelete(a).allowed,false,field+' references block deletion');
  state[field]=[];
 }
 assert.equal(state.investmentAccounts.length,1,'checking eligibility never changes state');
 assert.ok(app.includes("await traceDeleteEmptyInvestmentAccount(account)"));
 assert.ok(app.includes("client.rpc('trace_delete_empty_investment_account'"));
 assert.ok(!app.includes("await removeDocument('investment_accounts',account.id)"));
 assert.ok(app.includes("state.investmentAccounts=state.investmentAccounts.filter(a=>a.id!==account.id)"));
 assert.ok(app.includes('id="traceInvDeleteConfirm"'),'confirmation checkbox required');
 assert.ok(app.includes("account?.owner===me)openInvestmentAccountManage(account)"));
 assert.ok(app.includes("button.matches('[data-manage-investment]')"));
 assert.ok(app.includes('<option value="Assurance-vie">Assurance-vie</option>'));
 assert.ok(app.includes("['CELI','Épargne','Livret'].includes(type)"),
  'insurance contracts must not become linked savings/bank accounts');
 const css=fs.readFileSync(path.join(root,'trace-wealth-201.css'),'utf8');
 assert.ok(css.includes('.trace-wealth-account-manage'));
 assert.ok(css.includes('.trace-wealth-account-shell'));
});


test('Assurance-vie: two source-backed monetary supports, no invented stock positions',()=>{
 const a={id:'av-sample',owner:'la',name:'Contrat fictif',type:'Assurance-vie',
  currency:'EUR',fxCadPerUnit:'1.57000000',fxRateDate:new Date().toISOString().slice(0,10),
  fxRateProvider:'Banque du Canada (test)'};
 const p=W.blank(a),date=new Date().toISOString().slice(0,10);
 p.openingDate=date;
 p.insurance={schema:1,status:'confirmed',date,source:'BNP Paribas (test)',
  euroCents:27301,unitsCents:27740,totalCents:55041,unitsDetail:''};
 p.snapshots=[{date,valueCents:55041,source:'Assurance-vie : BNP Paribas (test)',estimated:false}];
 assert.equal(W.insuranceSummary(p).ready,true);
 assert.equal(W.insuranceSummary(p).totalCents,55041);
 assert.equal(E.evaluate(p).positions.length,0,'no synthetic stocks/shares');
 const account={...a,investments201:p};
 const bridge=W.netWorthBridge(account,false,date);
 assert.equal(bridge.mode,'insurance');
 assert.equal(bridge.ready,true);
 assert.equal(bridge.nativeCents,55041);
 assert.equal(bridge.cadCents,E.cadValue(55041,'EUR',{
  cadPerUnit:a.fxCadPerUnit,date:a.fxRateDate,source:a.fxRateProvider},date).valueCents);
 assert.equal(W.netWorthBridge(account,true,date).ready,false,'legacy journals cannot be double-counted');
 assert.equal(W.netWorthBridge({...account,fxRateDate:'2026-10-01'},false,date).ready,false,
  'stale exchange rates must never count as live net worth');
 assert.equal(W.insuranceSummary({...p,insurance:{...p.insurance,totalCents:55042}}).ready,false);
 assert.equal(W.insuranceSummary({...p,snapshots:[]}).ready,false);
 assert.equal(W.insuranceSummary({...p,positions:[{
  id:'legacy',name:'Legacy unit',quantityMicro:E.quantity(1),costBasisCents:100,
  symbol:'LEGACY',isin:'',marketMic:'',assetType:'Fonds'
 }]}).ready,false,'legacy positions and insurance supports are conflicting');
 assert.equal(W.insuranceSummary({...p,insurance:{...p.insurance,
  status:'draft'}}).ready,false,'unconfirmed valuations cannot count');
 assert.equal(W.insuranceSummary({...p,insurance:{...p.insurance,
  euroCents:0,unitsCents:0,totalCents:0}}).ready,false,'empty valuation not verified');
 const app=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const source=fs.readFileSync(path.join(root,'trace-wealth-201.js'),'utf8');
 assert.match(source,/Fonds en euros/);
 assert.match(source,/Unités de compte/);
 assert.match(source,/Précision sur les fonds UC \(facultatif\)/);
 assert.match(source,/if\(fd\.get\('approved'\)!=='on'\)/);
 assert.match(source,/await save\(a,next\)/);
 assert.match(app,/p\.brokerCapture\|\|p\.insurance/);
 assert.match(app,/hasInsurance&&p\.netReady/);
});

function fictionalJournal(){
 const p={...W.blank(acct()),openingDate:'2023-01-01',openingCashConfirmed:true,
  catalog:[{id:'s',name:'Titre A',assetType:'ETF',strategy:{dividendMonths:[3,8]}}],
  operations:[
   {type:'deposit',date:'2023-01-01',amountCents:100000},
   {type:'buy',date:'2023-01-02',securityId:'s',quantityMicro:E.quantity(10),unitPriceUnits:E.price(10),feeCents:100},
   {type:'buy',date:'2023-02-01',securityId:'s',quantityMicro:E.quantity(10),unitPriceUnits:E.price(20),feeCents:100},
   {type:'sell',date:'2023-02-02',securityId:'s',quantityMicro:E.quantity(5),unitPriceUnits:E.price(17),feeCents:50},
   {type:'dividend',date:'2023-03-01',securityId:'s',amountCents:300},
   {type:'fee',date:'2023-05-01',amountCents:125},
   {type:'withdrawal',date:'2023-06-01',amountCents:5000},
   {type:'sell',date:'2024-01-12',securityId:'s',quantityMicro:E.quantity(15),unitPriceUnits:E.price(13)},
   {type:'dividend',date:'2024-04-01',amountCents:75}
  ].map((o,i)=>({...o,id:String(i)}))};
 return E.setQuote(p,'s',{date:'2023-12-31',priceUnits:E.price(16),source:'Test'});
}
test('Annual journal separates contributions, cost, partial sales, cash income and standalone fees',()=>{
 const p=fictionalJournal(),r=E.report(p,'2023-12-31'),x=r.end.lines[0];
 assert.equal(r.annualDeposits,100000);assert.equal(r.net,95000);
 assert.equal(r.months[2].dividends,300);assert.equal(r.months[2].payments[0].name,'Titre A');
 assert.deepEqual(r.months[7].expected,['Titre A']);assert.equal(r.months[7].dividends,0);
 assert.equal(x.buyUnits,E.price('15.1'));assert.equal(x.sellUnits,E.price('16.9'));
 assert.equal(x.soldMicro,5000000);assert.equal(x.heldMicro,15000000);
 assert.equal(x.realizedCents,900);assert.equal(x.unrealizedCents,1350);
 assert.equal(x.incomePct,1200/30200*100);assert.equal(x.profitCents,2550);
 assert.equal(r.annualGain,2425);assert.equal(r.value,97425);assert.equal(r.gain,r.end.profitCents);
 assert.equal(r.annualPct,2.425);assert.equal(r.roi,2425/95000*100);
 assert.equal(E.report(p,'2023-11-30').value,null,'no forward quote');
});
test('Closed securities survive, annual gain removes previous latent gain, new cycle resets cost',()=>{
 const p=fictionalJournal(),r=E.report(p,'2024-12-31');
 assert.equal(r.end.positions.length,0);assert.equal(r.end.lines[0].heldMicro,0);
 assert.equal(r.changeInLatent,-1350);assert.equal(r.annualRealized,-3150);assert.equal(r.annualGain,-4425);
 assert.equal(r.annualDividends,75);assert.equal(r.end.lines[0].dividendsCents,300);
 assert.equal(r.months[3].payments[0].name,'Non attribué');
 assert.equal(r.gain,-2000);assert.equal(r.gain,r.end.profitCents);
 const next=E.appendOperation(p,{id:'reopen',date:'2025-02-03',type:'buy',securityId:'s',quantityMicro:E.quantity(2),unitPriceUnits:E.price(25)});
 assert.equal(E.evaluate(next).valueCents,null,'do not apply a quote from a previous cycle');
 assert.equal(E.evaluate(next).lines[0].averageCostUnits,E.price(25));
 assert.equal(E.evaluate(next).lines[0].realizedCents,-2250);
});
test('A journal starting with a deposit can reconcile with no invented opening positions',()=>{
 const p=fictionalJournal();p.operations=p.operations.slice(0,7);
 const checked=W.reconcile(p,{date:'2023-12-31',value:'974.25',source:'Test'});
 assert.equal(W.productionSummary(checked).value,974.25);
 assert.equal(checked.positions.length,0);
 assert.equal(W.netWorthBridge({...acct(),investments201:checked,fxCadPerUnit:1.5,fxRateDate:'2023-12-31',fxRateProvider:'Test'},false,'2023-12-31').cadCents,146138);
});
test('No assumed deposits for existing holdings, unknown cost, or zero denominator',()=>{
 const p=E.setQuote(started(),'line-a',{date:'2026-11-01',priceUnits:E.price(70),source:'Test'});
 const r=E.report(p,'2026-12-31');
 assert.equal(r.net,null);assert.equal(r.gain,null);assert.equal(r.annualGain,null);
 assert.equal(E.report({...p,openingNetCents:30000},'2026-12-31').gain,4000);
 assert.equal(E.report({...p,openingNetCents:0},'2026-12-31').roi,null);
});
test('Statement-only accounts use only the latest confirmed observation in range',()=>{
 const a={...acct(),type:'Placement sur relevé',currency:'CAD'};
 a.investments201={...W.blank(a),openingDate:'2023-01-01',snapshots:[
  {date:'2023-01-01',valueCents:1200,netCents:1000,confirmed:true,source:'A'},
  {date:'2024-02-01',valueCents:1850,netCents:1800,confirmed:true,source:'B'}]};
 assert.equal(W.netWorthBridge(a,false,'2023-12-31').cadCents,1200);
 assert.equal(W.netWorthBridge(a,false,'2024-12-31').cadCents,1850);
 assert.equal(W.netWorthBridge(a,true,'2024-12-31').ready,false);
 a.investments201.snapshots[0].confirmed=false;
 assert.equal(W.netWorthBridge(a,false,'2024-12-31').ready,false);
});
test('Couple balance consolidates each envelope once and never adds currencies',()=>{
 const fixture=(owner,currency,value)=>{const a={id:owner+currency,owner,currency,name:'Account '+owner+currency,type:'Placement sur relevé'};
  a.investments201={...W.blank(a),openingDate:'2022-01-01',snapshots:[
   {date:'2022-01-01',valueCents:value,netCents:10000,confirmed:true,source:'Test'}]};
  return a;};
 const accounts=[fixture('la','EUR',11500),fixture('partner','EUR',8000),fixture('la','CAD',14000)];
 const saved=global.document;
 let sheet='',scope='couple';
 global.document={querySelector(){return {querySelectorAll(){return [];},querySelector(){return null;}};}};
 try{
  W.connect({context:()=>({active:true,viewer:'la',scope,accounts:scope==='couple'?accounts:accounts.filter(a=>a.owner==='la'),operations:[]}),
   openSheet(_title,html){sheet=html;},async save(){throw Error('No write during reporting');}});
  W.openBalance();
  assert.match(sheet,/195,00/);assert.match(sheet,/140,00/);assert.doesNotMatch(sheet,/335,00/);
  assert.match(sheet,/Account partnerEUR/);assert.match(sheet,/-2,50/);
  scope='mine';W.openBalance();
  assert.doesNotMatch(sheet,/Account partnerEUR|195,00/);
  assert.match(sheet,/115,00/);
 }finally{global.document=saved;}
});

test('A draft before opening has no balance impact, requires a match and preserves later operations',()=>{
 const p=started();
 p.operations=[{id:'later',date:'2026-11-04',type:'deposit',amountCents:7000}];
 p.past={operations:[{id:'first',date:'2021-05-03',type:'deposit',amountCents:30000}]};
 assert.equal(E.evaluate(p).cashCents,27000);
 assert.throws(()=>E.backfill(p),/Écarts/);
 p.past.operations.push({id:'buy',date:'2021-06-04',type:'buy',securityId:'line-a',
  quantityMicro:2e6,unitPriceUnits:E.price('50')});
 const next=E.backfill(p);
 assert.equal(next.openingDate,'2021-05-03');
 assert.equal(next.positions.length,0);assert.equal(next.past,undefined);
 assert.equal(E.evaluate(next).cashCents,27000);
 assert.equal(E.evaluate(next).positions[0].costBasisCents,10000);
 assert.equal(E.evaluate(next).netFlowCents,37000);
 assert.equal(p.positions.length,1);
 assert.throws(()=>E.backfill({...p,openingNetCents:31000}),/Versements nets/);
 p.past.operations[1].date=p.openingDate;
 assert.throws(()=>E.backfill(p),/précéder/);
});
test('Quotes require an exact listing, currency and ISIN, a recent date and no existing manual quote that day',()=>{
 const s={strategy:{listing:'TEST.PA'},isin:'TEST'},now='2026-01-14';
 const hit={Code:'TEST',Exchange:'PA',ISIN:'TEST',Currency:'EUR',previousClose:24.55,previousCloseDate:'2026-01-13'};
 assert.equal(E.closing([hit],s,'EUR',now).priceUnits,245500);
 for(const changes of [{Currency:'USD'},{Exchange:'US'},{Code:'ELSE'},{ISIN:'wrong'},{previousClose:-1},
  {previousCloseDate:'2026-01-15'},{previousCloseDate:'2025-11-01'}]){
  assert.equal(E.closing([{...hit,...changes}],s,'EUR',now),null);
 }
 assert.equal(E.closing([hit,hit],s,'EUR',now),null);
 assert.equal(E.closing([hit],{...s,quote:{date:'2026-01-13'}},'EUR',now),null);
});
test('Property is gross, outstanding debt is subtracted once, pending cards and missing FX remain unknown',()=>{
 const a={...acct(),type:'Placement sur relevé',productKind:'debt',currency:'CAD'};
 a.investments201={...W.blank(a),openingDate:'2022-03-01',snapshots:[
  {date:'2022-03-01',confirmed:true,valueCents:52000,netCents:0,source:'Test'}]};
 assert.equal(W.netWorthBridge(a,false).cadCents,-52000);
 assert.equal(W.netWorthBridge({...a,productKind:'property'},false).nativeCents,52000);
 const d={ports:[{a,p:{cad:-520,netReady:true}},{a:acct(),p:{cad:10000,netReady:false}}],
  banks:[{a:{},ready:false,cad:600,card:true}],day:'2023-01-10'};
 assert.deepEqual(W.boardRows(d).map(x=>x.value),[-52000,null,null]);
 d.fx={currency:'EUR',cadPerUnit:1.41,date:'2023-01-09',source:'Test'};
 assert.equal(W.boardFx(d),1.41);
 d.day='2023-01-18';assert.equal(W.boardFx(d),null);
});
test('Projection uses effective annual rate with deposits at month end and honours loss scenarios',()=>{
 assert.equal(E.project(10000,100,0,10),22000);
 assert.equal(E.project(10000,0,5,5),12763);
 assert.equal(E.project(10000,0,-5,5),7738);
 assert.throws(()=>E.project(10000,10,5,100));
});

test('Account sheets use real balances and distinguish debt, assets, missing prices and read-only access',()=>{
 const prior=global.document;
 let html;
 const a=acct(),b={...a,id:'loan',currency:'CAD',type:'Placement sur relevé',productKind:'debt',name:'Test <b>'};
 a.investments201=started();
 b.investments201=W.blank(b);
 b.investments201.snapshots=['2025-01-01','2025-03-01'].map((date,i)=>({date,confirmed:true,netCents:0,valueCents:100000-i*10000,source:'Test'}));
 const partner={...b,id:'house',owner:'partner',productKind:'property',investments201:{...b.investments201,id:'house',owner:'partner'}};
 global.document={querySelector(){return {querySelectorAll(){return [];},querySelector(){return null;}};}};
 try{
  W.connect({context:()=>({active:true,viewer:'la',accounts:[a,b,partner],operations:[]}),
   openSheet(t,h){html=h;},save(){throw Error('Unexpected write');}});
  W.open(a.id);
  assert.match(html,/cours à compléter/);
  assert.match(html,/Gain inconnu/);
  assert.doesNotMatch(html,/data-w201="reconcile"/);
  a.investments201=E.setQuote(a.investments201,'line-a',{date:'2026-11-05',priceUnits:E.price('55'),source:'Test'});
  W.open(a.id);
  assert.match(html,/310,00/);assert.match(html,/Titres 110,00/);assert.match(html,/Espèces 200,00/);
  assert.match(html,/\+10,00/);
  assert.match(html,/data-w201="reconcile"/);
  W.open(b.id);
  assert.match(html,/Capital restant dû/);
  assert.match(html,/Inclus dans le patrimoine · -900,00/);
  assert.match(html,/wd-up">-100,00/);
  assert.doesNotMatch(html,/Test <b>|Versements nets/);
  W.open(partner.id);
  assert.match(html,/Valeur estimée du bien/);
  assert.match(html,/wd-down">-100,00/);
  assert.doesNotMatch(html,/data-w201="statement"|data-w201="manage"/);
 }finally{global.document=prior;}
});

function transferFixture(){
 const source=fs.readFileSync(path.join(root,'v5-app-5.37.0.js'),'utf8');
 const fragment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const window={};
 Function('window',fs.readFileSync(path.join(root,'trace-international-1.0.0.js'),'utf8'))(window);
 const state={household:{transferPlans:[],accountOpeningBalances:{a:400,b:130},referenceDate:'2024-01-01'},
  investmentOperations:[],reconciliations:[],transactions:[],accounts:['a','b'].map(id=>({id,owner:'la',currency:'CAD',type:'checking'}))};
 const code=fragment('const tracePlanLabels=','function renderTransferReminder()')+
  fragment('function openingBoundary(','function afterBoundary(')+fragment('function afterBoundary(','\n')+
  fragment('function accountEstimate(','function bank(s)')+
  fragment('function isReadySavingsAccount(','function savingsLedger(')+fragment('function savingsLedger(','\n}');
 const api=Function('state','window','me','accountType','traceCardRepaymentMismatch','smartStrictDate',code+
  '\n}\nreturn {tracePlanDate,traceTransferList,traceTransferLegs,traceTransferMatch,accountEstimate,savingsLedger}')(state,window,'la',a=>a.type,()=>false,window.TraceInternational.calendarDate);
 return {state,...api};
}
test('échéances mensuelles ancrées, échéances passées, confirmation unique et séparation des utilisateurs',()=>{
 const {state,tracePlanDate,traceTransferList}=transferFixture();
 const p={owner:'la',start:'2024-01-31',id:'fixture',frequency:'month'};
 state.household.transferPlans=[p,{...p,owner:'partner',id:'other'}];
 assert.equal(tracePlanDate(p,1),'2024-02-29');
 assert.equal(tracePlanDate(p,2),'2024-03-31');
 assert.equal(tracePlanDate({...p,start:'2025-01-31'},1),'2025-02-28');
 assert.equal(tracePlanDate({...p,frequency:'week'},1),'2024-02-07');
 assert.equal(tracePlanDate({...p,frequency:'fortnight'},1),'2024-02-14');
 assert.equal(traceTransferList().length,1);
 state.transactions.push({id:traceTransferList()[0].id});
 assert.equal(traceTransferList()[0].date,'2024-02-29');
 p.cursor=2;assert.equal(traceTransferList()[0].date,'2024-03-31');
 p.cursor=0;p.frequency='once';assert.deepEqual(traceTransferList(),[]);
});
test('un seul virement met à jour deux soldes, détecte un import et respecte chaque devise',()=>{
 const {state,traceTransferLegs,traceTransferMatch,accountEstimate,savingsLedger}=transferFixture();
 const [a,b]=state.accounts.map(a=>({a,key:'b:'+a.id,currency:'CAD',savings:false}));
 const date='2024-02-16',save=(from,to,debit,credit)=>state.transactions.push({
  ...traceTransferLegs(from,to,debit,credit),status:'confirmed',date,bankCurrency:'CAD',bankAmount:from.savings?credit:debit,amountCAD:from.savings?credit:debit});
 save(a,b,15.75,15.75);
 assert.equal(state.transactions.length,1);
 assert.equal(accountEstimate(a.a),384.25);assert.equal(accountEstimate(b.a),145.75);
 assert.ok(traceTransferMatch(state.transactions,a,b,date,15.75,15.75));
 assert.equal(traceTransferMatch(state.transactions,b,a,date,15.75,15.75),undefined);
 assert.ok(traceTransferMatch([{type:'income',date,status:'confirmed',accountId:'b',bankCurrency:'CAD',bankAmount:15.75}],a,b,date,15.75,15.75));
 const sav={a:{id:'s',owner:'la',savingsTracking:'linked',currency:'EUR',openingDate:'2024-01-31',openingBalance:80},savings:true,key:'s:s',currency:'EUR'};
 save(a,sav,30,20);save(sav,b,8,12);
 assert.equal(accountEstimate(a.a),354.25);assert.equal(accountEstimate(b.a),157.75);
 assert.equal(savingsLedger(sav.a).value,92);
 assert.throws(()=>traceTransferLegs(a,a,1,1));
 assert.throws(()=>traceTransferLegs(sav,{...sav,key:'s:x'},1,1));
});

test('le libellé STOXX 600 tronqué est corrigé sans modifier la source ni écraser un choix manuel',()=>{
 const a=acct(),p=started();a.investments201=p;
 for(const row of [p.positions[0],p.catalog[0]])row.name='STOXX EUROPE 600';
 const c=W.load(a);
 assert.equal(p.positions[0].assetType,'Action');
 assert.equal(E.evaluate(c).positions[0].assetType,'ETF');
 assert.equal(c.catalog[0].assetType,'ETF');
 assert.equal(W.capturedType('STX EUR 600'),'ETF');
 assert.equal(W.capturedType('STOCK 600'),'ETF');
 assert.equal(W.capturedType('EXEMPLE SA'),'Action');
 p.positions[0].typeConfirmed=true;
 assert.equal(W.load(a).positions[0].assetType,'Action');
});
test('les supports expliquent le solde UC y compris une ventilation partielle',()=>{
 const funds=[{name:'Monde',geography:'Europe',valueCents:2500},{name:'Diversifié',geography:'EUROPE',valueCents:3500}];
 const groups=W.ucBreakdown(funds,10000,'geography');
 assert.deepEqual(groups.map(x=>[x.label,x.percentage]),[['Europe',60],['Reste à détailler',40]]);
 assert.equal(W.ucBreakdown(funds,6000,'sector')[0].percentage,100);
 assert.throws(()=>W.ucBreakdown(funds,5999,'sector'),/dépasse/);
 assert.throws(()=>W.ucBreakdown([{name:'',valueCents:20}],20,'name'),/nom/);
});
