'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','trace-smart-inbox-3.5.0.js'),'utf8');

function fixture(mode='failure'){
 let fileChange;
 const overlay={innerHTML:'',classList:{add(){},remove(){},contains(){return false}},
  querySelector(){return{onclick:null}},querySelectorAll(){return[]}};
 const nodes=new Map();
 const input={value:'',click(){},addEventListener(event,fn){if(event==='change')fileChange=fn;}};
 const field=s=>{
  if(s==='#traceSmartOverlay')return overlay;
  if(s==='#traceSmartFiles')return input;
  if(!nodes.has(s))nodes.set(s,{textContent:'',innerHTML:'',onclick:null,
   value:'',disabled:false,addEventListener(){}});
  return nodes.get(s);
 };
 const document={querySelector:field,addEventListener(){}};
 const file={name:'novembre.png',size:12000};
 let stages=0;
 const accounts=[{id:'card',name:'Carte CAD',type:'card',currency:'CAD'}];
 const bridge={accounts:()=>accounts,month:()=> '2026-11',smartDrafts:()=>[],
  async smartStageRows(account,name,rows){stages++;return{added:rows.length,matched:0,suppressed:0};}};
 const win={TraceBankBridge:bridge,TraceImportCalendar:{render(){},closeDayAction(){}},
  TraceImportGuide:{genericCardPaymentLabel:()=>false,suggest:()=> 'expense'},
  TraceBankDocuments:{
   async extract(){
    if(mode==='failure')throw Error('Échec OCR simulé : impossible de charger le module.');
    const row={date:'2026-11-11',name:'Restaurant test',
      amount:20.98,bankDirection:'out'};
    if(mode==='unbilled')return{text:'Autorisées non facturées',structuredCandidates:[
     {...row,authorizationPending:true}],quality:{}};
    return{text:'Novembre 2026',structuredCandidates:[row],quality:{}};
   },
   sourceAccountHints(){return{currency:'CAD',kind:'card'};},
   extractCandidates(){return{candidates:[]};}
  }};
 vm.runInNewContext(source,{
  window:win,document,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},
  console,Date,Intl,setTimeout,clearTimeout
 },{filename:'trace-smart-inbox-3.5.0.js'});
 return{window:win,overlay,file,stages:()=>stages,field,
  change(){assert.ok(fileChange);fileChange({target:{files:[file],value:'x'}});}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('OCR error keeps filename and exact reason with retry and manual actions',async()=>{
 const f=fixture('failure');
 f.window.TraceSmartInbox.start('card');f.change();
 await flush();await flush();
 assert.match(f.overlay.innerHTML,/novembre.png/);
 assert.match(f.overlay.innerHTML,/Échec OCR simulé/);
 assert.match(f.overlay.innerHTML,/data-smart-retry="0"/);
 assert.match(f.overlay.innerHTML,/data-smart-manual="0"/);
 assert.match(f.overlay.innerHTML,/Aucune ligne enregistrée/);
 assert.equal(f.stages(),0);
});
test('successful extraction stages for review without automatically posting',async()=>{
 const f=fixture('success');
 f.window.TraceSmartInbox.start('card');f.change();
 await flush();await flush();
 assert.match(f.overlay.innerHTML,/1 nouvelle\(s\) opération\(s\)/);
 assert.doesNotMatch(f.overlay.innerHTML,/capture\(s\) à reprendre/);
 assert.equal(f.stages(),1);
});
test('unbilled authorizations are not staged as paid charges',async()=>{
 const f=fixture('unbilled');
 f.window.TraceSmartInbox.start('card');f.change();
 await flush();await flush();
 assert.match(f.overlay.innerHTML,/autorisation\(s\) non facturée\(s\)/);
 assert.equal(f.stages(),0);
});
test('no-balance calendar can navigate to prior months and offers setup',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','v5-app-5.37.0.js'),'utf8');
 const calendar=fs.readFileSync(path.join(__dirname,'..','trace-import-calendar-5.37.0.js'),'utf8');
 assert.match(app,/function bankBalanceBoundary\(accountId\)/);
 assert.match(app,/const configured=amount!=null&&amount!==''&&Number.isFinite\(numeric\)/);
 assert.match(calendar,/id="traceBankBalanceSetup"/);
 assert.match(calendar,/id="traceCalPrev"/);
 assert.match(calendar,/bridge\.setMonth\(value\)/);
});


test('two identical refunds from one screenshot stay as two distinct drafts, and reimport reuses both',async()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','v5-app-5.37.0.js'),'utf8');
 const start=app.indexOf('async function smartStageRows(');
 const end=app.indexOf('\nasync function smartSaveDraft(',start);
 assert.ok(start>=0&&end>start,'Real bank import function must exist');
 const state={smartImports:[]},me='la';let serial=0;
 const fakeWindow={TraceImportCalendar:{render(){}}};
 const stage=new Function('state','visibleBankAccounts','me','smartStrictDate','smartExactBankAmount',
  'normalizedMerchant','txDocId','saveDocument','recordDayImport','window',
  'return ('+app.slice(start,end)+');')(
  state,()=>[{id:'card',owner:'la'}],me,
  value=>/^\d{4}-\d\d-\d\d$/.test(value),
  value=>value===null||value===''||value===undefined?null:Number(value),
  value=>String(value).toLowerCase().trim(),
  ()=>String(++serial),async()=>{},async()=>{},fakeWindow
 );
 const row={date:'2026-11-03',name:'Cardicare Health',amount:28.70,
  suggestedAmount:28.70,bankDirection:'in',type:'unknown'};
 const first=await stage('card','IMG_3795.png',[{...row},{...row}]);
 assert.equal(first.added,2,'two visible refunds are two distinct transactions');
 assert.equal(state.smartImports.length,2);
 assert.equal(new Set(state.smartImports.map(x=>x.id)).size,2);
 const repeated=await stage('card','IMG_3795.png',[{...row},{...row}]);
 assert.equal(repeated.added,0);
 assert.equal(repeated.matched,2,'reimport matches each prior draft once');
 assert.equal(state.smartImports.length,2);
 state.smartImports[0].status='done';
 const third=await stage('card','IMG_3795.png',[{...row},{...row}]);
 assert.equal(third.added,0);
 assert.equal(third.matched,1);
 assert.equal(third.suppressed,1,'one completed line cannot consume both identical rows');
});

test('Ajouter ouvre les photos du compte sans menus en cascade et le suivi reste visible',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','v5-app-5.37.0.js'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const home=html.slice(html.indexOf('data-page="home"'),html.indexOf('data-page="budget"'));
 assert.doesNotMatch(home,/<details|homeImportCalendar|data-tq-photo/);
 assert.match(home,/id="homeTrendCard"/);assert.match(home,/id="shareCard"/);
 assert.doesNotMatch(html,/id="traceImport"|id="traceEntry"/);
 assert.doesNotMatch(app,/data-tq-photo|id="traceAddDaily"|traceCapturePicker/);
 assert.equal(app.split('window.TraceSmartInbox.start(').length,2);
});
test('la suggestion de partage tient compte du compte, du payeur et des achats confirmés',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','v5-app-5.37.0.js'),'utf8');
 const code=app.slice(app.indexOf('suggestedRecipient:'),app.indexOf('importRecipients:',app.indexOf('suggestedRecipient:')));
 const sample={name:'Test',type:'expense',accountId:'checking',date:'2026-03-01',payerId:'la',status:'confirmed',beneficiary:'couple'};
 const state={transactions:[sample],household:{workspaceMembers:[{},{}]}};
 const suggest=Function('state','me','visibleBankAccounts','normalizedMerchant','return ({'+code+'}).suggestedRecipient')(state,'la',()=>[{id:'checking'}],s=>s);
 for(const partial of [{accountId:'card'},{payerId:'partner'},{status:'pending'},{type:'income'},{name:'Autre'}]){
  state.transactions=[sample,{...sample,...partial}];assert.equal(suggest('checking','Test'),'la');
 }
 state.transactions=[sample,{...sample,date:'2026-04-02'}];
 assert.equal(suggest('checking','Test'),'couple');
 state.transactions.push({...sample,date:'2026-05-01',beneficiary:'la'});
 assert.equal(suggest('checking','Test'),'la');
});

test('Les corrections de commerçant restent limitées au compte et aux dépenses confirmées',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','v5-app-5.37.0.js'),'utf8');
 const code=app.slice(app.indexOf('function suggestImportCategory('),app.indexOf('function openImportBatchReview('));
 const state={categories:['cat1','cat2'].map(id=>({id,type:'expense'})),transactions:[],smartImports:[]};
 const suggest=Function('state','normalizedMerchant',code+';return suggestImportCategory')(state,s=>s.toLowerCase());
 const row={type:'expense',accountId:'a',name:'Achat Cafe f1ctif'};
 const tx={id:'a1',type:'expense',accountId:'a',status:'confirmed',categoryId:'cat1',name:'Café fictif'};
 state.transactions.push(tx);
 state.smartImports.push({kind:'smart_draft',status:'done',transactionId:tx.id,accountId:'a',raw:'Cafe f1ctif | 2026-10-10'});
 assert.equal(suggest(row).categoryId,'cat1');
 assert.equal(suggest({...row,accountId:'b'}).categoryId,'');
 state.transactions.push({...tx,id:'a2',name:row.name,categoryId:'cat2',status:'pending'});
 assert.equal(suggest(row).categoryId,'cat1');
 state.transactions[1].status='confirmed';
 assert.equal(suggest(row).categoryId,'');
});
