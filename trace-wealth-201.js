/* TRACE 2.0.1 — Native investment tracking inside existing Patrimoine.
 * Uses only the original investment_accounts JSON document, with optimistic CAS
 * through TRACE's existing authenticated saveDocument workflow.
 * Never imports sample holdings or changes bank transactions automatically. */
(function(root,factory){
 const api=factory(
  typeof module==='object'&&module.exports?require('./trace-wealth-201-engine.js'):root.TraceWealth201Engine,
  root
 );
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{
  root.TraceWealth201=api;
  // The production Content-Security-Policy forbids inline bootstraps.
  // The authenticated app/host is loaded before this same-origin module.
  // Connect in this external script: never weaken script-src for a UI fix.
  if(root.Trace201Host)api.connect(root.Trace201Host);
 }
})(typeof globalThis!=='undefined'?globalThis:this,function(E,root){
 'use strict';
 const key='investments201',today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
 const fmt=(c,cur)=>c===null||c===undefined?'—':new Intl.NumberFormat('fr-FR',{style:'currency',currency:cur||'EUR'}).format(c/100);
 const qstr=q=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:6}).format(q/1e6);
 const pxstr=x=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4}).format(x/1e4);
 const validText=(s,n=100)=>String(s||'').trim().slice(0,n);
 const within=(d,opened)=>E.dateValid(d)&&d>=opened&&d<=today();
 const labelType={buy:'Achat',sell:'Vente',deposit:'Versement',withdrawal:'Retrait',dividend:'Dividende',fee:'Frais'};
 const mkid=()=>('w201_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9));
 function blank(account){
  return{id:account.id,name:account.name||account.type||'Placement',
   owner:account.owner,type:account.type,currency:account.currency||'CAD',
   openingDate:today(),openingCashCents:0,openingCashConfirmed:false,
   positions:[],catalog:[],operations:[],quotes:{},quoteHistory:{},snapshots:[],
   status:'draft',schema:1};
 }
 // OCR may truncate the fund label before "UCITS ETF". Never override a user correction.
 function capturedType(name){
  const text=String(name||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ');
  return /\bETF\b|\b(?:STOXX?|STOX|STOCK|STX) *(?:EUROPE|EUR|EU)? *600\b|\bEUROPE *600\b/.test(text)?'ETF':'Action';
 }
 function load(account){
  if(!account?.id)throw Error('Compte de placement introuvable');
  const stored=account[key];
  if(!stored)return blank(account);
  if(stored.schema!==1||stored.id!==account.id||stored.owner!==account.owner||
   stored.currency!==account.currency)throw Error('Compte non compatible avec TRACE 2.0.2 : aucune modification autorisée');
  const p=JSON.parse(JSON.stringify(stored));
  for(const row of [...p.positions,...(p.catalog||[])]){
   if(!row.typeConfirmed&&row.assetType==='Action'&&capturedType(row.name)==='ETF')row.assetType='ETF';
  }
  E.evaluate(p);
  return p;
 }

 // An assurance-vie is valued from two actual contract balances rather than
 // fictional shares, ISINs, purchase prices, or a cash journal.
 function insuranceSummary(p){
  const i=p?.insurance;
  if(!i)return Object.freeze({ready:false,reason:'Valorizations assurance-vie à renseigner'});
  if(p.positions?.length||p.operations?.length||p.catalog?.length||
     p.brokerCapture||p.brokerVerification||Object.keys(p.quotes||{}).length||
     Object.keys(p.quoteHistory||{}).length||p.openingCashCents!==0||p.openingCashConfirmed)
   return Object.freeze({ready:false,reason:'Anciennes positions et assurance-vie à rapprocher séparément'});
  if(i.schema!==1||i.status!=='confirmed'||!E.dateValid(i.date)||i.date>today()||
   typeof i.source!=='string'||!i.source.trim()||i.source.length>100||
   !Number.isSafeInteger(i.euroCents)||i.euroCents<0||
   !Number.isSafeInteger(i.unitsCents)||i.unitsCents<0||
   !Number.isSafeInteger(i.totalCents)||i.totalCents<=0||
   i.totalCents!==i.euroCents+i.unitsCents||
   typeof(i.unitsDetail||'')!=='string'||String(i.unitsDetail||'').length>180)
   return Object.freeze({ready:false,reason:'Montants, date ou source du relevé incohérents'});
  const sameDate=p.snapshots?.find(x=>x.date===i.date&&x.source==='Assurance-vie : '+i.source);
  if(!sameDate||sameDate.valueCents!==i.totalCents)
   return Object.freeze({ready:false,reason:'La valorisation saisie ne correspond plus au relevé'});
  return Object.freeze({ready:true,euroCents:i.euroCents,unitsCents:i.unitsCents,
   totalCents:i.totalCents,date:i.date,source:i.source,unitsDetail:i.unitsDetail||''});
 }
 const frDate=s=>E.dateValid(s)?s.split('-').reverse().join('/'):'—';
 const tone=n=>n>0?'wd-up':n<0?'wd-down':'';
 function metric(label,value,sign=0,sub=''){
  return '<div><small>'+e(label)+'</small><strong class="'+tone(sign)+'">'+e(value)+'</strong>'+
   (sub?'<small class="w201-return">'+e(sub)+'</small>':'')+'</div>';
 }
 const numbers=(...parts)=>'<div class="w201-metrics wd-numbers">'+parts.join('')+'</div>';
 const fold=(name,body,expanded=false)=>'<details class="wd-fold"'+(expanded?' open':'')+'><summary>'+e(name)+'</summary>'+body+'</details>';
 const actions=(...buttons)=>'<div class="wd-actions">'+buttons.join('')+'</div>';
 function banner(a,icon,name,label,amount,note,inside=''){
  return '<div class="wd-name"><i>'+patIcon(icon)+'</i><div><div class="w201-kicker">'+
   e(a.productLabel||a.type)+' · '+e(a.currency)+' · '+(own(a)?'Moi':'Partenaire · lecture seule')+
   '</div><h2 class="w201-headline">'+e(name)+'</h2></div></div>'+
   '<div class="wd-banner"><small>'+e(label)+'</small><strong>'+e(amount)+'</strong><span>'+e(note)+'</span>'+inside+'</div>';
 }
 function integration(a){
  const x=netWorthBridge(a,isLegacy(a));
  if(!x.ready)return '<p class="wd-note">'+e(x.reason||'À vérifier')+' · hors total pour le moment</p>';
  return '<p class="wd-note wd-included">Inclus dans le patrimoine · '+e(fmt(x.cadCents,'CAD'))+
   (a.currency!=='CAD'?' · taux du '+frDate(x.fxDate):'')+'</p>';
 }
 function splitBar(first,total,left,right){
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(total)||total<=0||first<0||first>total)return '';
  return '<div class="wd-split"><div><i style="width:'+100*first/total+'%"></i></div><span>'+e(left)+'</span><span>'+e(right)+'</span></div>';
 }
 function records(a,dates,edit){
  if(!dates.length)return '';
  const last=dates.at(-1),first=dates[0],prev=dates.at(-2),cur=a.currency,debt=a.productKind==='debt';
  const change=prev?last.valueCents-prev.valueCents:null;
  const flow=prev&&!nonFinancial(a)&&Number.isSafeInteger(last.netCents)&&Number.isSafeInteger(prev.netCents)?last.netCents-prev.netCents:null;
  const lines=dates.slice().reverse().map(r=>'<div class="wd-record"><span><b>'+frDate(r.date)+'</b><small>'+
   e(r.source.replace(/^Assurance-vie : /,''))+'</small></span><span><b>'+e(fmt(r.valueCents,cur))+'</b>'+
   (!nonFinancial(a)&&Number.isSafeInteger(r.netCents)?'<small>Net versé '+e(fmt(r.netCents,cur))+'</small>':'')+'</span>'+
   (edit?btn('Corriger','statement',r.date,'link'):'')+'</div>').join('');
  const graph=prev?'<div class="wd-chart"><b>'+(debt?'Capital restant dû':'Évolution de la valeur')+'</b>'+
   '<p class="'+tone(debt?-change:change)+'">'+e(signedMoney(change,cur))+' depuis le '+frDate(prev.date)+'</p>'+
   curve(dates.map(r=>({a:r.valueCents,date:r.date})),cur)+
   (debt?'<small>Variation de la dette depuis le premier relevé · '+e(signedMoney(last.valueCents-first.valueCents,cur))+'</small>':
    flow===null?'<small>Variation brute entre relevés, versements et retraits inclus.</small>':
    pair('Versements moins retraits',signedMoney(flow,cur))+pair('Variation hors apports',signedMoney(change-flow,cur)))+'</div>':'';
  return graph+fold('Relevés · '+dates.length,lines,!prev);
 }
 // Insurance holdings explain the reported UC subtotal. They are never added
 // to the account a second time and never create brokerage transactions.
 const mandates={free:'Gestion libre',managed:'Gestion pilotée'};
 function ucBreakdown(rows,total,by){
  const grouped=new Map();
  let sum=0;
  for(const row of rows){
   if(!row.name?.trim()||!Number.isSafeInteger(row.valueCents)||row.valueCents<=0)throw Error('Indique un nom et un montant positif pour chaque support.');
   sum+=row.valueCents;
   if(!Number.isSafeInteger(sum)||sum>total)throw Error('Le détail dépasse le total des unités de compte. Vérifie les montants.');
   const label=row[by]?.trim()||'Non renseigné',key=label.toLocaleLowerCase('fr');
   const point=grouped.get(key)||{label,valueCents:0};
   point.valueCents+=row.valueCents;
   grouped.set(key,point);
  }
  const values=[...grouped.values()];
  if(total>sum)values.push({label:'Reste à détailler',valueCents:total-sum});
  return values.map(x=>({...x,percentage:100*x.valueCents/total})).sort((a,b)=>b.valueCents-a.valueCents);
 }
 function ucView(i,cur){
  const rows=i.supports||[];
  const mode=mandates[i.management]||'Gestion à préciser';
  let html='<div class="wd-card">'+pair('Mode du contrat',mode)+
   (i.management==='managed'&&i.profile?pair('Profil du mandat',i.profile):'')+'</div>';
  if(!i.unitsCents)return html;
  html+='<div class="wd-heading"><b>Mes unités de compte</b><span>'+percentText(100*i.unitsCents/i.totalCents)+' du contrat</span></div>';
  if(!rows.length)return html+'<p class="wd-info">Dans « Actualiser le contrat », ajoute les supports de ton relevé pour visualiser leur répartition.</p>';
  const labels={name:'Supports',geography:'Zones',sector:'Secteurs',kind:'Actifs'};
  const parts=Object.keys(labels);
  html+='<p class="wd-info">Poids dans les unités de compte, hors fonds en euros. Les zones et secteurs sont ceux que tu as renseignés.</p>'+
   '<div class="tq-tabs" role="group" aria-label="Répartition des unités de compte">'+parts.map((k,n)=>
    '<button type="button" data-uc-tab="'+k+'" aria-pressed="'+(n===0)+'">'+labels[k]+'</button>').join('')+'</div>';
  for(const k of parts){
   const list=ucBreakdown(rows,i.unitsCents,k);
   html+='<div data-uc-chart="'+k+'" '+(k==='name'?'':'hidden')+'>'+renderAllocation(labels[k],list,cur,true)+'</div>';
  }
  return html+fold('Détail des supports · '+rows.length,rows.map(r=>'<div class="wd-record"><span><b>'+e(r.name)+
   '</b><small>'+e([r.kind,r.geography,r.sector].filter(Boolean).join(' · ')||'Répartition à compléter')+'</small></span><b>'+e(fmt(r.valueCents,cur))+'</b></div>').join(''));
 }
 function ucRow(row={},cur){
  return '<fieldset class="tq-uc"><legend>Support en unités de compte</legend>'+
   fld('Nom du fonds ou de l’ETF','ucName',row.name||'','text','required maxlength="100"')+
   fld('Valeur sur le relevé ('+cur+')','ucAmount',amountInput(row.valueCents),'text','required inputmode="decimal"')+
   fld('Classe d’actifs','ucKind',row.kind||'','text','maxlength="60" placeholder="Actions, obligations, immobilier…"')+
   fld('Zone géographique','ucGeo',row.geography||'','text','maxlength="60" placeholder="Monde, Europe, Asie…"')+
   fld('Secteur','ucSector',row.sector||'','text','maxlength="60" placeholder="Diversifié, santé, technologie…"')+
   '<button type="button" class="w201-btn link" data-uc-remove>Retirer cette ligne</button></fieldset>';
 }
 function ucEditor(i,cur){
  return '<div class="wd-card"><b>Où sont investies mes unités de compte ?</b>'+
   '<p class="wd-info">Recopie la valeur de chaque support. Pour un fonds diversifié, tu peux saisir plusieurs lignes par zone ou secteur en répartissant son montant une seule fois.</p>'+
   '<div id="uc-rows">'+(i?.supports||[]).map(r=>ucRow(r,cur)).join('')+'</div>'+
   '<button type="button" class="w201-btn soft" id="uc-more">＋ Ajouter un support</button>'+
   '<p id="uc-status" role="status"></p><button id="uc-total" type="button" class="w201-btn link" hidden>Utiliser la somme comme total UC</button></div>';
 }
 function readSupports(fd){
  const column=key=>fd.getAll(key).map(v=>String(v).trim());
  const amounts=column('ucAmount'),kinds=column('ucKind'),zones=column('ucGeo'),sectors=column('ucSector');
  return column('ucName').map((name,n)=>({name,valueCents:E.cents(amounts[n]),kind:kinds[n],geography:zones[n],sector:sectors[n]}));
 }
 function renderInsuranceAccount(){
  const a=pick(),p=load(a),data=insuranceSummary(p),ready=data.ready,edit=own(a)&&!isLegacy(a)&&!saving;
  const money=n=>fmt(n,p.currency),net=p.insurance?.netCents;
  const mix=ready?splitBar(data.euroCents,data.totalCents,'Fonds € '+percentText(100*data.euroCents/data.totalCents),
   'UC '+percentText(100*data.unitsCents/data.totalCents)):'';
  let html=banner(a,'safe',a.name||'Assurance-vie','Valeur du contrat',ready?money(data.totalCents):'À compléter',
   ready?'Relevé du '+frDate(data.date)+' · '+data.source:'Recopie les deux montants de ton relevé.',mix);
  if(ready)html+=integration(a);
  else if(p.insurance)html+='<p class="w201-warning">'+e(data.reason)+'</p>';
  if(edit)html+=actions(btn(ready?'Actualiser le contrat':'Renseigner mes supports','insurance','','primary'));
  html+=numbers(metric('Fonds en euros',ready?money(data.euroCents):'—'),metric('Unités de compte',ready?money(data.unitsCents):'—'));
  if(ready){
   html+=ucView(p.insurance,p.currency);
   if(data.unitsDetail)html+='<p class="wd-info">'+e(data.unitsDetail)+'</p>';
   html+=Number.isSafeInteger(net)?numbers(metric('Versements nets',money(net)),metric('Écart avec le net versé',signedMoney(data.totalCents-net,p.currency),data.totalCents-net)):
    '<p class="wd-info">Renseigne les versements nets pour mesurer l’écart avec le contrat.</p>';
   html+=records(a,p.snapshots.filter(r=>E.dateValid(r.date)&&r.date<=data.date&&String(r.source).startsWith('Assurance-vie : ')&&Number.isSafeInteger(r.valueCents)).sort((x,y)=>x.date.localeCompare(y.date)),false);
  }
  return html+accountFooter(a);
 }
 function renderInsuranceForm(){
  const a=pick(),p=load(a),i=p.insurance;
  if(a.type!=='Assurance-vie'||!own(a)||isLegacy(a))
   return '<p class="w201-warning">Modification de l’assurance-vie indisponible.</p>'+btn('Retour','account');
  const amount=c=>Number.isSafeInteger(c)?(c/100).toFixed(2):'';
  return '<div class="w201-kicker">ASSURANCE-VIE · '+e(a.currency)+'</div>'+
   '<h2 class="w201-headline">Mes deux types de supports</h2>'+
   '<p class="w201-muted">'+(i?'Montants du '+frDate(i.date)+' préremplis. Vérifie la date et les valeurs du nouveau relevé.':'Recopie les deux valeurs. Indique 0 pour un support absent.')+'</p>'+
   '<form id="w201-form" data-kind="insurance">'+
   '<label class="w201-field">Mode de gestion<select name="management"><option value="">À préciser</option>'+
   Object.entries(mandates).map(([v,t])=>'<option value="'+v+'" '+(i?.management===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
   '<div id="uc-profile" hidden>'+fld('Profil du mandat','profile',i?.profile||'','text','maxlength="80" placeholder="Libellé de ton contrat"')+'</div>'+
   '<div class="w201-insurance-entry"><b>Fonds en euros</b><small>Montant indiqué par ton assureur</small>'+
    fld('Valorisation ('+a.currency+')','euro',amount(i?.euroCents),'text','required inputmode="decimal"')+'</div>'+
   '<div class="w201-insurance-entry"><b>Unités de compte</b><small>Valeur totale de toutes tes unités de compte</small>'+
    fld('Valorisation ('+a.currency+')','units',amount(i?.unitsCents),'text','required inputmode="decimal"')+
    fld('Précision sur les fonds UC (facultatif)','unitsDetail',i?.unitsDetail||'','text','maxlength="180"')+'</div>'+
   ucEditor(i,a.currency)+
   '<div class="wd-card" role="status" id="wd-sum"></div>'+
   (Number.isSafeInteger(i?.netCents)?'<label class="w201-field">Depuis le dernier relevé<select name="netMode">'+
    '<option value="manual">Vérifier le cumul</option><option value="in">Ajouter un versement net</option><option value="out">Déduire un retrait</option></select></label>'+
    '<div id="wd-flow" hidden>'+fld('Montant du mouvement ('+a.currency+')','flow','','text','inputmode="decimal"')+
    '<small>Le mouvement ajuste le cumul versé. Les valeurs des supports doivent déjà inclure ce mouvement.</small></div>':'')+
   fld('Versements nets cumulés (facultatif, '+a.currency+')','net',amountInput(i?.netCents),'text','inputmode="decimal"')+
   fld('Date du relevé','date',i&&i.date!==today()?'':today(),'date','required')+
   fld('Source du relevé','source',i?.source||'','text','required maxlength="100"')+
   '<label class="w201-confirm"><input type="checkbox" name="approved" required> Je confirme que les deux montants correspondent au relevé du contrat, et qu’il ne s’agit pas de mouvements bancaires.</label>'+
   '<p class="w201-fine">Le total sera calculé automatiquement. L’équivalent CAD ne sera intégré au patrimoine net que si un taux de change daté et valide est disponible.</p>'+
   '<p id="w201-error" class="w201-error" role="alert"></p>'+
   '<div class="w201-actionbar"><button type="submit" class="w201-btn primary" id="w201-save">Enregistrer les deux supports</button>'+
    btn('Annuler','cancel','','soft')+'</div></form>';
 }
 function reconcile(p,record){
  if(!p.openingCashConfirmed||(!p.positions.length&&!p.operations.length))
   throw Error('Renseigne les espèces et au moins une position ou opération avant de rapprocher le portefeuille.');
  const date=validText(record?.date,10),source=validText(record?.source,100);
  if(!within(date,p.openingDate)||!source)throw Error('Date et référence de relevé valides obligatoires.');
  if(p.operations.some(o=>o.date>date))throw Error('Le relevé doit couvrir la dernière opération enregistrée.');
  const snap=E.snapshotAt(p,date);
  const brokerCents=E.cents(record.value);
  if(snap.valueCents!==brokerCents)
   throw Error('Écart entre le relevé et TRACE : '+fmt(snap.valueCents,p.currency)+' contre '+fmt(brokerCents,p.currency)+'.');
  return{...p,status:'verified',brokerVerification:{
   date,source,statementValueCents:brokerCents,verifiedAt:today()
  },snapshots:[...p.snapshots.filter(s=>s.date!==date),{
   ...snap,source:'Rapprochement : '+source
  }].sort((a,b)=>a.date.localeCompare(b.date))};
 }
 function invalidate(p){
  const copy={...p,status:'draft'};
  delete copy.brokerVerification;
  return copy;
 }
 function evaluateStrict(p){
  const out=E.evaluate(p);
  if(p.status==='verified'){
   const v=p.brokerVerification;
   if(!v||!E.dateValid(v.date)||!Number.isSafeInteger(v.statementValueCents))
    throw Error('Rapprochement incomplet : retour en brouillon nécessaire');
  }
  return out;
 }
 function productionSummary(p){
  if(p.status!=='verified')return{ready:false,reason:'Brouillon à rapprocher'};
  const val=evaluateStrict(p);
  if(!val.priced||!val.performanceComplete)
   return{ready:false,reason:'Cours ou prix de revient non vérifiés'};
  return{ready:true,cash:val.cashCents/100,securities:val.securitiesCents/100,
   value:val.valueCents/100,contributions:val.netFlowCents/100,
   realized:val.realizedCents/100,dividends:val.dividendsCents/100,
   fees:val.directFeesCents/100,performance:val.profitCents/100,
   positions:val.positions.map(s=>({
    symbol:s.symbol||s.name,quantity:s.quantityMicro/1e6,
    price:s.quote.priceUnits/1e4,value:s.marketValueCents/100,
    unrealized:s.unrealizedCents/100
   }))};
 }
 // host is injected from authenticated original TRACE runtime.
 let host=null,accountId='',screen='home',selected='',error='',saving=false,filter='all',chartMode='value',chartPeriod='all';
 function context(){if(!host)throw Error('TRACE indisponible');const c=host.context();if(!c||!c.active)throw Error('Connecte-toi à TRACE pour accéder au Patrimoine');return c;}
 function accounts(){const c=context();return c.accounts.filter(a=>
  !a.archived&&a.savingsTracking!=='linked'&&!['CELI','Épargne','Livret','Savings'].includes(a.type));}
 function savingsAccounts(){return context().accounts.filter(a=>!a.archived&&
  (a.savingsTracking==='linked'||['CELI','Épargne','Livret','Savings'].includes(a.type)));}
 function pick(){const a=accounts().find(x=>x.id===accountId);if(!a)throw Error('Compte indisponible dans ce périmètre');return a;}
 function ledgerRows(a){return context().operations.filter(o=>o.accountId===a.id&&(!o.status||o.status==='confirmed'));}
 function isLegacy(a){return ledgerRows(a).length>0;}
 function own(a){return a.owner===context().viewer;}
 function btn(label,act,value='',cls=''){return '<button type="button" class="w201-btn '+cls+'" data-w201="'+e(act)+'" data-id="'+e(value)+'">'+e(label)+'</button>';}
 function positionLabel(s){return e(s.name||s.symbol||'Titre');}
 // Metadata only. Never add quote-based tracking values to Patrimoine's existing ledger.
 function dashboardSummary(){
  const data=accounts().filter(a=>!nonFinancial(a));
  let positions=0,initialized=0,verified=0,legacy=0,invalid=0;
  for(const account of data){
   if(isLegacy(account)){legacy++;continue;}
   try{
    const p=load(account),evaluation=E.evaluate(p);
    positions+=evaluation.positions.length;
    if(p.positions.length||p.operations.length||p.insurance||p.snapshots?.length)initialized++;
    if(netWorthBridge(account,false).ready)verified++;
   }catch{invalid++;}
  }
  return Object.freeze({portfolios:data.length,positions,initialized,verified,legacy,invalid,
   toReview:Math.max(0,data.length-verified),savings:savingsAccounts().length});
 }
 // Snapshot-only comparison of existing investment accounts. Cross-currency
 // transaction cost bases are NOT converted or recomputed in this display.
 function portfolioOverview(){
  const list=accounts(),asOf=today(),records=[];
  for(const a of list){
   if(nonFinancial(a))continue;
   const record={id:a.id,name:a.name||a.type||'Placement',type:a.type,
    currency:a.currency||'CAD',owner:a.owner,status:'À initialiser',
    nativeCents:null,cadCents:null,fx:null,performance:null,verified:false};
   const legacy=isLegacy(a),bridge=netWorthBridge(a,legacy,asOf);
   if(!a[key]&&!legacy){record.status='À initialiser';}else if(bridge.mode==='legacy'){
    record.status='Historique protégé';
   }else if(bridge.mode==='conflict'){
    record.status='Journaux à rapprocher';
   }else if(bridge.ready){
    record.nativeCents=bridge.nativeCents;
    record.cadCents=bridge.cadCents;
    record.fx={ready:true,rate:bridge.fx,date:bridge.fxDate,source:bridge.fxSource};
    record.verified=true;record.status='Rapproché';
    try{
     const p=load(a),measured=a.type==='Assurance-vie'||isStatement(a)?null:E.periodPerformance(p,'all');
     if(measured&&Number.isFinite(measured.percent))record.performance=measured;
    }catch{}
   }else record.status=/taux|conversion/i.test(bridge.reason)?'Taux à vérifier':
    (a.investments201?.positions?.length||a.investments201?.operations?.length||a.investments201?.insurance)?'À rapprocher':'À initialiser';
   records.push(record);
  }
  const verified=records.filter(x=>x.verified).length;
  const complete=records.length>0&&records.every(x=>x.verified&&x.cadCents!==null);
  const rawTotal=complete?records.reduce((n,x)=>n+BigInt(x.cadCents),0n):null;
  const safeTotal=rawTotal!==null&&rawTotal<=BigInt(Number.MAX_SAFE_INTEGER);
  return Object.freeze({records,asOf,verified,complete:complete&&safeTotal,
   totalCadCents:safeTotal?Number(rawTotal):null,
   missing:records.length-records.filter(x=>x.verified&&x.cadCents!==null).length});
 }
 // Audited read-only bridge from the new detailed investment ledger to
 // the existing Patrimoine net in CAD. The caller picks ONE ledger per account.
 // Unverified OCR/capture data and unsupported FX never become financial assets.
 function netWorthBridge(account,hasLegacyJournal=false,asOf=today()){
  const blocked=(reason,mode='detailed')=>Object.freeze({mode,ready:false,reason,
   nativeCents:null,cadCents:null,fx:null,fxDate:null});
  if(!account?.investments201)return Object.freeze({mode:'legacy',ready:false,reason:'Journal TRACE historique'});
  if(hasLegacyJournal)return blocked('Ancien journal et nouveau suivi présents : rapprochement nécessaire','conflict');
  if(isStatement(account)){
   try{
    const p=load(account),r=statementAt(p,asOf);
    if(!r)return blocked('Relevé à compléter');
    const fx=E.cadValue(r.valueCents,p.currency,{cadPerUnit:account.fxCadPerUnit,
     date:account.fxRateDate,source:account.fxRateProvider},asOf);
    if(!fx.ready)return blocked(fx.reason);
    const sign=account.productKind==='debt'?-1:1;
    return Object.freeze({mode:'statement',ready:true,nativeCents:sign*r.valueCents,
     cadCents:sign*fx.valueCents,fx:fx.rate,fxDate:fx.date,fxSource:fx.source});
   }catch{return blocked('Relevé à vérifier');}
  }
  if(account.type==='Assurance-vie'&&account.investments201.insurance){
   try{
    const p=load(account),i=insuranceSummary(p);
    if(!i.ready)return blocked(i.reason,'insurance');
    const fx=E.cadValue(i.totalCents,p.currency,p.currency==='CAD'?null:{
     cadPerUnit:account.fxCadPerUnit,date:account.fxRateDate,source:account.fxRateProvider
    },asOf);
    if(!fx.ready)return blocked(fx.reason||'Conversion CAD indisponible','insurance');
    return Object.freeze({mode:'insurance',ready:true,reason:'',nativeCents:i.totalCents,
     cadCents:fx.valueCents,fx:fx.rate,fxDate:fx.date,fxSource:fx.source});
   }catch(error){return blocked('Assurance-vie à vérifier : '+String(error?.message||error),'insurance');}
  }
  try{
   const p=load(account);
   if((!p.positions.length&&!p.operations.length)||!p.openingCashConfirmed)return blocked('Positions ou espèces non confirmées');
   if(p.status!=='verified')return blocked('Portefeuille à rapprocher');
   const b=p.brokerVerification;
   if(!b||!E.dateValid(b.date)||b.date>asOf||b.date<p.openingDate||
      !Number.isSafeInteger(b.statementValueCents)||b.statementValueCents<0||
      !String(b.source||'').trim())return blocked('Référence courtier absente ou incohérente');
   // Protect against a stale "verified" flag surviving edits to the baseline.
   if(E.snapshotAt(p,b.date).valueCents!==b.statementValueCents)
    return blocked('Écart entre le relevé contrôlé et le suivi des titres');
   if(!productionSummary(p).ready)return blocked('Cotations ou coûts incomplets');
   const value=E.evaluate(p).valueCents;
   if(!Number.isSafeInteger(value)||value<0)return blocked('Valeur du portefeuille invalide');
   const fx=E.cadValue(value,p.currency,p.currency==='CAD'?null:{
    cadPerUnit:account.fxCadPerUnit,date:account.fxRateDate,source:account.fxRateProvider
   },asOf);
   if(!fx.ready)return blocked(fx.reason||'Conversion CAD à vérifier');
   return Object.freeze({mode:'detailed',ready:true,reason:'',
    nativeCents:value,cadCents:fx.valueCents,fx:fx.rate,fxDate:fx.date,
    fxSource:fx.source});
  }catch(error){return blocked('Données à vérifier : '+String(error?.message||error));}
 }
 const monthLabels=['Janv.','Févr.','Mars','Avr.','Mai','Juin','Juil.','Août','Sept.','Oct.','Nov.','Déc.'];
 const thisYear=()=>Number(today().slice(0,4));
 let year=thisYear();
 const cutOff=()=>year===thisYear()?today():year+'-12-31';
 const pct=x=>Number.isFinite(x)?x.toFixed(2).replace('.',',')+' %':'—';
 const amountInput=c=>Number.isSafeInteger(c)?(c/100).toFixed(2):'';
 const pair=(key,value)=>'<div class="wr-pair"><span>'+e(key)+'</span><b>'+e(value)+'</b></div>';
 const statementTypes=['Épargne salariale','Dépôt de garantie','Placement sur relevé'];
 const isStatement=a=>statementTypes.includes(a.type);
 const nonFinancial=a=>['debt','property'].includes(a.productKind);
 function yearPicker(start){
  const low=Math.min(thisYear(),Number(start.slice(0,4)));
  return '<label class="wr-year">Année du bilan<select id="wr-year">'+
   Array.from({length:thisYear()-low+1},(_,i)=>thisYear()-i).map(y=>
    '<option '+(year===y?'selected':'')+'>'+y+'</option>').join('')+'</select></label>';
 }
 function statementAt(p,day){
  if(p.positions.length||p.operations.length||p.openingCashConfirmed||p.catalog.length||
     p.insurance||p.brokerCapture||p.brokerVerification||p.openingCashCents)
   throw Error('Deux modes de suivi sur ce compte.');
  const seen=new Set();
  for(const r of p.snapshots){
   if(!E.dateValid(r.date)||r.date>today()||!r.confirmed||!String(r.source||'').trim()||
      seen.has(r.date)||![r.valueCents,r.netCents].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw Error('Relevé incomplet ou en double.');
   seen.add(r.date);
  }
  return p.snapshots.filter(r=>r.date<=day).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 }
 function statementView(){
  const a=pick(),p=load(a),r=statementAt(p,today()),edit=own(a)&&!isLegacy(a),cur=p.currency;
  const debt=a.productKind==='debt',property=a.productKind==='property',dates=p.snapshots.slice().sort((x,y)=>x.date.localeCompare(y.date));
  const title=debt?'Capital restant dû':property?'Valeur estimée du bien':'Valeur du placement';
  const hint=debt?'Saisis le solde du prêt en positif. Il sera déduit du patrimoine.':property?
   'Indique la valeur de ta part avant emprunt. Suis le prêt à part.':'Indique le montant net versé et la valeur actuelle.';
  let html=banner(a,debt?'debt':property?'house':'stocks',a.name,title,r?fmt(r.valueCents,cur):'À compléter',
   r?'Au '+frDate(r.date)+' · '+r.source:hint);
  if(r)html+=integration(a);
  if(edit)html+=actions(btn(debt?'Actualiser la dette':property?'Estimer le bien':'Ajouter un relevé','statement','','primary'));
  if(r&&!nonFinancial(a))html+=numbers(metric('Versements nets',fmt(r.netCents,cur)),metric('Écart avec le net versé',signedMoney(r.valueCents-r.netCents,cur),r.valueCents-r.netCents));
  if(r&&dates.length===1)html+='<p class="wd-info">Le prochain relevé permettra de comparer les deux dates.</p>';
  return html+records(a,dates,edit)+accountFooter(a);
 }
 function statementForm(p){
  const a=pick(),r=p.snapshots.find(x=>x.date===selected),last=statementAt(p,today());
  return formHead(r?'Corriger le relevé':a.productKind==='debt'?'Actualiser la dette':a.productKind==='property'?'Estimer le bien':'Nouveau relevé',
   a.productKind==='debt'?'Inscris le capital restant dû, hors intérêts futurs.':a.productKind==='property'?'Saisis la valeur de ta part avant déduction du prêt.':'Utilise le total versé, retraits déduits, à la date du relevé.')+
   (!r&&last?'<div class="wd-card">'+pair('Au '+frDate(last.date),fmt(last.valueCents,p.currency))+'</div>':'')+
   fld('Date du relevé','date',r?.date||(last?.date===today()?'':today()),'date','required')+
   (nonFinancial(a)?'':fld('Total versé depuis le début, retraits déduits ('+p.currency+')','net',amountInput(r?.netCents),'text','required inputmode="decimal"'))+
   fld((a.productKind==='debt'?'Capital restant dû, positif (':'Valeur à cette date (')+p.currency+')','value',amountInput(r?.valueCents),'text','required inputmode="decimal"')+
   fld('Source du montant','source',r?.source||last?.source||'','text','required maxlength="100"')+
   '<label class="w201-confirm"><input type="checkbox" name="approved" required> Je confirme le relevé et l’absence de doublon avec un autre compte.</label>';
 }
 function monthly(months,cur){
  const peak=Math.max(1,...months.map(m=>m.deposits));
  return '<div class="wr-months"><div><b>Mois</b><b>Versé</b><b>Retiré</b><b>Dividendes</b></div>'+
   months.map((m,i)=>{
    const details=m.payments.map(x=>e(x.name)+' · '+fmt(x.cents,cur)).join(' / ');
    return '<div><b>'+monthLabels[i]+'</b><span>'+fmt(m.deposits,cur)+'</span><span>'+fmt(m.withdrawals,cur)+
     '</span><span>'+fmt(m.dividends,cur)+'</span>'+
     (m.deposits?'<meter aria-label="Versements de '+monthLabels[i]+'" min="0" max="'+peak+'" value="'+m.deposits+'"></meter>':'')+
     (details?'<small>Reçu · '+details+'</small>':'')+
     (m.expected.length?'<small>Prévu · '+e(m.expected.join(', '))+'</small>':'')+'</div>';
   }).join('')+'</div>';
 }
 function highlights(r,cur){
  const notes=[],v=r.end,net=r.annualDeposits-r.annualWithdrawals;
  if(r.annualGain!==null&&(net||r.annualGain)){
   notes.push('Sur l’année, la valeur a varié de '+signedMoney(net+r.annualGain,cur)+
    '. Les apports nets représentent '+signedMoney(net,cur)+' et le résultat des placements '+signedMoney(r.annualGain,cur)+'.');
  }
  const largest=v.positions.filter(x=>x.weight>0).sort((a,b)=>b.weight-a.weight)[0];
  if(largest)notes.push((largest.name||largest.symbol)+' représente '+pct(largest.weight*100)+' des titres détenus, hors espèces.');
  const paid=r.months.filter(m=>m.dividends>0);
  if(paid.length){
   const peak=paid.sort((a,b)=>b.dividends-a.dividends)[0];
   notes.push('Dividendes reçus sur '+paid.length+' mois. Le montant mensuel le plus élevé atteint '+fmt(peak.dividends,cur)+
    ' ('+monthLabels[r.months.indexOf(peak)].toLowerCase()+').');
  }
  return notes.length?'<div class="wr-insight"><b>À retenir</b>'+notes.map(n=>'<p>'+e(n)+'</p>').join('')+'</div>':'';
 }
 function accountReport(p){
  if(year<Number(p.openingDate.slice(0,4)))year=thisYear();
  const r=E.report(p,cutOff()),v=r.end,money=c=>fmt(c,p.currency);
  const unassigned=v.dividendsCents-v.lines.reduce((n,x)=>n+x.dividendsCents,0);
  const dates=v.positions.map(x=>x.quote?.date).filter(Boolean).sort();
  const price=x=>x===null?'—':pxstr(x)+' '+p.currency;
  const lines=v.lines.map(x=>'<details class="wr-line"><summary>'+e(x.name)+' · '+(x.heldMicro?qstr(x.heldMicro)+' en portefeuille':'Clôturé')+
   '<strong>'+money(x.profitCents)+'</strong></summary>'+
   pair('Quantité à la reprise',qstr(x.openingMicro))+
   pair('Achats · '+qstr(x.boughtMicro),money(x.buysCents))+pair('Achat moyen',price(x.buyUnits))+
   pair('Ventes · '+qstr(x.soldMicro),money(x.salesCents))+pair('Vente moyenne',price(x.sellUnits))+
   pair('Coût moyen restant',price(x.averageCostUnits))+pair('Frais inclus',money(x.tradeFeesCents))+
   pair('Résultat réalisé',money(x.realizedCents))+pair('Dividendes',money(x.dividendsCents))+
   pair('ROI encaissé',pct(x.incomePct))+pair('Résultat latent',money(x.unrealizedCents))+'</details>').join('');
  return '<section class="wr-report">'+yearPicker(p.openingDate)+
   '<div class="wr-block"><h3>Bilan au '+e(cutOff().split('-').reverse().join('/'))+'</h3>'+
   pair('Versements nets cumulés',money(r.net))+pair('Valeur avec espèces',money(r.value))+
   pair('Gain cumulé',money(r.gain))+pair('ROI sur versements nets',pct(r.roi))+
   (r.net===null?'<p>Complète les espèces et les versements de départ pour comparer.</p>':'')+
   (v.missingQuote.length?'<p>Cours manquants pour '+v.missingQuote.length+' ligne(s).</p>':'')+
   (dates.length?'<p>Derniers cours saisis, du '+e(dates[0])+' au '+e(dates.at(-1))+'.</p>':'')+
   '</div>'+highlights(r,p.currency)+'<div class="wr-block"><h3>Sur l’année '+year+'</h3>'+
   pair('Versements',money(r.annualDeposits))+pair('Retraits',money(r.annualWithdrawals))+
   pair('Dividendes',money(r.annualDividends))+pair('Ventes · gain ou perte',money(r.annualRealized))+
   pair('Variation du latent',money(r.changeInLatent))+
   pair('Frais hors ordres',money(r.annualFees))+pair('Gain hors apports',money(r.annualGain))+
   pair('Rendement simple',pct(r.annualPct))+
   '<p>Variation de valeur moins les apports nets, divisée par la valeur de départ et les versements bruts. Les dividendes restent dans les espèces. Ils sont déjà inclus.</p>'+
   (r.annualGain===null?'<p>Il manque une valeur de départ ou de fin. Pour une reprise en cours d’année, le gain annuel reste indisponible.</p>':'')+
   '<details><summary>Versements et dividendes par mois</summary>'+monthly(r.months,p.currency)+
   '<p>Les mois prévus dans la fiche Stratégie sont indicatifs. Seuls les paiements reçus alimentent le solde.</p></details></div>'+
   fold('Graphiques et dividendes',accountCharts(p,r,cutOff()))+
   (lines?fold('Résultat par titre',lines+
    (unassigned?pair('Dividendes sans titre',money(unassigned)):'')+
    '<p>Le total par ligne comprend les gains réalisés, les dividendes et le latent. Le ROI encaissé exclut le latent et utilise le coût initial plus les achats, frais inclus.</p>'):'')+
   '<p>Les pourcentages sont simples, sans annualisation. Un tiret indique une donnée manquante ou une base non positive.</p></section>';
 }
 // Use account IDs and owner slots, never symbols, to consolidate different envelopes.
 function balanceRow(a,day){
  const out={a,net:null,value:null,note:'À renseigner'};
  try{
   if(a.savingsTracking==='linked'||isLegacy(a)){
    const data=host.balanceAt?.(a.id,day);
    if(!data)return {...out,note:'Historique indisponible'};
    return {...out,...data,note:a.savingsTracking==='linked'?(data.net===null?'Solde suivi · versements initiaux inconnus':'Solde suivi'):'Journal historique'};
   }
   if(!a[key])return out;
   const p=load(a);
   if(isStatement(a)||a.type==='Assurance-vie'){
    const r=isStatement(a)?statementAt(p,day):insuranceSummary(p).ready?
     p.snapshots.filter(x=>x.date<=day&&x.source?.startsWith('Assurance-vie : ')).sort((x,y)=>x.date.localeCompare(y.date)).at(-1):null;
    return r?{...out,net:r.netCents??null,value:r.valueCents,note:'Relevé du '+r.date}:out;
   }
   if(p.openingDate>day)return {...out,note:'Avant la reprise'};
   const r=E.report(p,day);
   return {...out,net:r.net,value:r.value,report:r,note:r.value===null?'Cours ou espèces à compléter':
    ((p.status==='verified'?'Derniers cours connus':'Indicatif · à rapprocher')+
     (r.end.positions.length?' · cours le plus ancien du '+r.end.positions.map(x=>x.quote.date).sort()[0]:''))};
  }catch{return {...out,note:'Données à vérifier'};}
 }
 function renderBalance(){
  const c=context(),list=c.accounts.filter(a=>!a.archived&&!nonFinancial(a));
  const oldest=list.flatMap(a=>[a[key]?.openingDate,a.openingDate,...(a[key]?.snapshots||[]).map(x=>x.date)])
   .concat(c.operations.map(o=>o.date),today()).filter(E.dateValid).sort()[0];
  const rows=list.map(a=>balanceRow(a,cutOff()));
  const sum=(group,key)=>{
   if(!group.every(r=>Number.isSafeInteger(r[key])))return null;
   const n=group.reduce((acc,r)=>acc+BigInt(r[key]),0n);
   return Number.isSafeInteger(Number(n))?Number(n):null;
  };
  let html='<div class="w201-kicker">PATRIMOINE · '+(c.scope==='couple'?'COUPLE':'MOI')+'</div>'+
   '<h2 class="w201-headline">Bilan des placements</h2><section class="wr-report">'+yearPicker(oldest)+
   '<p>Au '+e(cutOff().split('-').reverse().join('/'))+' · épargne comprise, hors biens, comptes courants et dettes. Les valeurs en préparation restent indicatives. Le patrimoine net conserve ses contrôles.</p>';
  if(host.analysis)html+=btn('Analyse du patrimoine en CAD','analysis-cad','','link');
  if(!rows.length)html+='<div class="w201-empty">Ajoute un compte dans Patrimoine pour commencer.</div>';
  for(const cur of new Set(rows.map(x=>x.a.currency))){
   const group=rows.filter(x=>x.a.currency===cur),money=n=>fmt(n,cur);
   const totals=g=>{
    const net=sum(g,'net'),value=sum(g,'value');
    return pair('Versements nets',money(net))+pair('Valeur',money(value))+
     (net!==null&&value!==null?pair('Écart',money(value-net))+
      pair('ROI sur versements nets',pct(net>0?(value-net)/net*100:null)):'<p>Totaux incomplets · données manquantes.</p>');
   };
   html+='<div class="wr-block"><h3>'+e(cur)+' · '+(c.scope==='couple'?'Couple':'Mes comptes')+'</h3>'+totals(group);
   for(const owner of [c.viewer,c.viewer==='la'?'partner':'la']){
    const ownRows=group.filter(x=>x.a.owner===owner);
    if(!ownRows.length)continue;
    if(c.scope==='couple')html+='<h4>'+(owner===c.viewer?'Moi':'Partenaire')+'</h4>'+totals(ownRows);
    for(const row of ownRows){
     const a=row.a;
     html+='<details class="wr-line"><summary>'+e(a.name)+'<strong>'+money(row.value)+'</strong></summary>'+
      '<p>'+e(a.type)+' · '+e(row.note)+'</p>'+pair('Versements nets',money(row.net))+
      (row.net!==null&&row.value!==null?pair('Écart',money(row.value-row.net)):'')+
      (row.report?pair('Résultat latent',money(row.report.end.unrealizedCents))+pair('Dividendes en '+year,money(row.report.annualDividends))+pair('Gain sur l’année',money(row.report.annualGain)):'')+
      (accounts().some(x=>x.id===a.id)&&!isLegacy(a)?btn('Ouvrir le compte','account',a.id,'link'):'')+'</details>';
    }
    const reports=ownRows.filter(x=>x.report).map(x=>x.report);
    if(reports.length){
     const months=monthLabels.map((_,i)=>reports.reduce((m,x)=>{
      const y=x.months[i];
      for(const k of ['deposits','withdrawals','dividends'])m[k]+=y[k];
      m.payments.push(...y.payments);m.expected.push(...y.expected);return m;
     },{deposits:0,withdrawals:0,dividends:0,payments:[],expected:[]}));
     html+='<details class="wr-line"><summary>Calendrier des portefeuilles de titres</summary>'+
      pair('Versements en '+year,money(sum(reports,'annualDeposits')))+pair('Dividendes',money(sum(reports,'annualDividends')))+
      pair('Résultat réalisé',money(sum(reports,'annualRealized')))+pair('Gain sur l’année',money(sum(reports,'annualGain')))+
      monthly(months,cur)+'</details>';
    }
   }
   html+='</div>';
  }
  return html+'<p>Les devises restent séparées. Un solde d’épargne seul ne permet pas de déduire les versements historiques.</p></section>'+(host.close?btn('‹ Patrimoine','back-board','','link'):btn('‹ Mes portefeuilles','home','','link'));
 }
 function renderHome(){
  const overview=portfolioOverview(),data=overview.records;
  let html='<div class="w201-kicker">PATRIMOINE · INVESTISSEMENTS</div>'+
   '<h2 class="w201-headline">Mes investissements</h2>'+
   '<p class="w201-muted">La même expérience TRACE, pour tes PEA, comptes-titres, REER et autres placements.</p>';
  html+=btn('Bilan par personne et par année','balance','','primary');
  if(data.length){
   html+='<section class="w201-overview" aria-label="Synthèse des placements">'+
    '<small>Portefeuilles en suivi · contre-valeur CAD</small>'+
    '<strong>'+(overview.complete?e(fmt(overview.totalCadCents,'CAD')):'Total à compléter')+'</strong>'+
    '<span>'+overview.verified+'/'+data.length+' portefeuille(s) rapproché(s) · '+
      overview.missing+' sans valorisation CAD vérifiée</span>'+
    '<p>Conversion indicative des portefeuilles, avec taux datés et sourcés. '+
    'Seuls les comptes détaillés complètement rapprochés contribuent au patrimoine net.</p></section>';
  }
  html+=!data.length?
   '<div class="w201-empty">Aucun portefeuille de titres dans cet espace. Ajoute un PEA, un compte-titres ou un REER depuis Patrimoine pour commencer.</div>':
   '<div class="w201-accounts">'+data.map(a=>{
    const owner=a.owner===context().viewer?'Moi':'Partenaire';
    const caption=a.nativeCents!==null?fmt(a.nativeCents,a.currency):
      'Valorisation à compléter';
    const cad=a.cadCents!==null?' · ≈ '+fmt(a.cadCents,'CAD'):
      a.verified?' · conversion CAD indisponible':'';
    const rate=a.fx?.ready&&a.fx.date?
      ' · taux '+a.fx.date+' · '+a.fx.source+(a.fx.stale?' (à actualiser)':''):'';
    const perf=a.performance?' · Dietz estimée '+percentText(a.performance.percent):'';
    return '<button type="button" class="w201-account" data-w201="account" data-id="'+e(a.id)+'">'+
     '<span class="w201-account-icon" aria-hidden="true">◇</span>'+
     '<span class="w201-account-name"><strong>'+e(a.name)+'</strong><small>'+
     e(a.type)+' · '+e(a.currency)+' · '+owner+
     '</small><small class="w201-account-valuation">'+e(caption+cad+rate+perf)+'</small></span>'+
     '<span class="w201-account-status">'+e(a.status)+' ›</span></button>';
   }).join('')+'</div>';
  if(savingsAccounts().length)html+='<p class="w201-fine">'+savingsAccounts().length+
    ' compte(s) d’épargne (dont les CELI éventuels) restent suivis dans Épargne. Leurs soldes ne sont pas dupliqués dans les titres.</p>';
  html+='<p class="w201-fine">Une performance commune en % entre différentes devises exigerait des taux historiques aux dates des flux. Aucune performance mondiale artificielle n’est affichée.</p>'+
   '<p class="w201-fine">Aucune position fictive n’est importée dans les comptes réels.</p>';
  return html;
 }
 function lineChart(rows,cur,mode){
  const pts=rows.map(x=>({date:x.date,value:mode==='flows'?x.flowAdjustedCents:x.valueCents,source:x.source}));
  const first=Date.parse(pts[0].date),last=Date.parse(pts.at(-1).date),span=Math.max(1,last-first);
  const min=Math.min(...pts.map(x=>x.value)),max=Math.max(...pts.map(x=>x.value)),range=Math.max(1,max-min);
  const xy=pts.map(x=>({x:18+Math.round((Date.parse(x.date)-first)/span*282),
   y:116-Math.round((x.value-min)/range*88),...x}));
  const points=xy.map(x=>x.x+','+x.y).join(' ');
  const elements=xy.map(x=>'<circle cx="'+x.x+'" cy="'+x.y+'" r="3.5" fill="#2c7954" stroke="#fff" stroke-width="1.4">'+
   '<title>'+e(x.date)+' · '+e(fmt(x.value,cur))+' · '+e(x.source)+'</title></circle>').join('');
  return '<svg class="w201-chart" viewBox="0 0 320 145" role="img" aria-label="Évolution datée '+e(mode==='flows'?'hors apports':'de la valeur')+'">'+
   '<path d="M18 129H300" stroke="#dae7dd" stroke-width="1" />'+
   '<polyline points="'+points+'" fill="none" stroke="#276f4c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'+
   elements+'<text x="18" y="142" font-size="9" fill="#789380">'+e(pts[0].date)+'</text>'+
   '<text x="300" y="142" font-size="9" text-anchor="end" fill="#789380">'+e(pts.at(-1).date)+'</text></svg>';
 }
 function renderAllocation(title,rows,cur,all=false){
  if(!rows.length)return '';
  const rest=all?0:rows.slice(5).reduce((sum,x)=>sum+x.valueCents,0);
  const visible=all?rows:rows.slice(0,5);
  if(rest)visible.push({label:'Autres',valueCents:rest,
   percentage:rest/rows.reduce((sum,x)=>sum+x.valueCents,0)*100});
  return '<section class="w201-card w201-allocation"><b>'+e(title)+'</b>'+
   '<div class="w201-bars">'+visible.map(x=>{
    const pct=Math.max(0,Math.min(100,x.percentage));
    return '<div class="w201-bar-row"><div class="w201-bar-label"><span>'+e(x.label)+'</span>'+
     '<strong>'+pct.toFixed(1).replace('.',',')+' %</strong></div>'+
     '<div class="w201-bar-track" aria-hidden="true"><span style="width:'+pct.toFixed(2)+'%"></span></div>'+
     '<small>'+e(fmt(x.valueCents,cur))+'</small></div>';
   }).join('')+'</div></section>';
 }
 const percentText=n=>Number.isFinite(n)?n.toFixed(1).replace('.',',')+'\u00a0%':'—';
 const signedMoney=(c,cur)=>c>0?'+'+fmt(c,cur):fmt(c,cur);
 function operationLabel(o,cur){
  const trade=o.type==='buy'||o.type==='sell';
  const units=trade||o.type==='dividend'&&o.quantityMicro;
  const gross=trade?E.tradeCents(o.quantityMicro,o.unitPriceUnits):o.amountCents;
  const sign=['buy','withdrawal','fee'].includes(o.type)?-1:1;
  return (units?qstr(o.quantityMicro)+' × '+pxstr(o.unitPriceUnits)+'<br>':'')+
   fmt(sign*gross-(o.feeCents||0),cur);
 }
 function renderAccount(){
  if(isStatement(pick()))return statementView();
  if(pick().type==='Assurance-vie')return renderInsuranceAccount();
  const a=pick(),p=load(a),v=E.evaluate(p),legacy=isLegacy(a),owned=own(a);
  const edit=owned&&!legacy&&!saving,cur=p.currency,started=p.openingCashConfirmed;
  const money=n=>fmt(n,cur),quotes=v.positions.map(x=>x.quote?.date).filter(Boolean).sort();
  const mix=started&&screen==='positions'?splitBar(v.securitiesCents,v.valueCents,'Titres '+money(v.securitiesCents),'Espèces '+money(v.cashCents)):'';
  const dateLabel=quotes.length?'Cours du '+frDate(quotes[0])+(quotes[0]!==quotes.at(-1)?' au '+frDate(quotes.at(-1)):''):'';
  const note=!started?'Commence avec un relevé ou depuis zéro.':v.missingQuote.length?
   v.missingQuote.length+' cours à compléter · espèces '+money(v.cashCents):dateLabel||'Espèces disponibles';
  let html=banner(a,a.type==='Crypto'?'crypto':'stocks',a.name||p.name,'Valeur du portefeuille',
   !started||v.valueCents===null?'À compléter':money(v.valueCents),note,mix);
  if(legacy)html+='<p class="w201-warning">Journal historique · consultation seule</p>';
  else if(started)html+=integration(a);
  html+='<div class="w201-tabs" role="group" aria-label="Détails des investissements">'+
   [['positions','Positions'],['operations','Journal'],['analysis','Analyses']].map(([id,name])=>
    '<button type="button" data-w201="tab" data-id="'+id+'" aria-pressed="'+(screen===id)+'">'+name+'</button>').join('')+'</div>';
  if(edit&&!started&&screen!=='analysis'){
   html+=actions(btn('Importer une capture','capture','','primary'),btn('Saisir le départ','cash','','soft'))+
    '<p class="wd-info">Pour reprendre un relevé, indique la date, les espèces et les titres détenus. Pour tout reconstruire, pars de zéro avant le premier versement.</p>';
  }
  if(screen==='positions'){
   if(edit&&started)html+=actions(btn('+ Opération','new-operation','','primary'),btn('Importer une capture','capture','','soft'));
   if(started&&(p.operations.length||p.positions.length)){
    html+=numbers(metric('Gain latent',v.unrealizedCents===null?'—':signedMoney(v.unrealizedCents,cur),v.unrealizedCents),
      metric('Dividendes reçus',money(v.dividendsCents)));
    if(edit){
     const missing=v.positions.find(x=>!x.quote||x.costBasisCents===null);
     if(missing)html+='<div class="wd-attention"><span>'+positionLabel(missing)+' · '+(!missing.quote?'cours manquant':'coût à compléter')+'</span>'+
      btn('Compléter','position',missing.id,'soft')+'</div>';
     else if(p.status!=='verified')html+='<div class="wd-attention"><span>Vérifie le total avec ton relevé.</span>'+btn('Rapprocher','reconcile','','soft')+'</div>';
    }
   }
   const cap=p.brokerCapture;
   if(cap)html+=fold('Capture du '+frDate(cap.date)+(cap.partial?' · partielle':''),
    pair('Total du courtier',money(cap.totalCents))+pair('Espèces lues',money(cap.cashCents))+pair('Lignes conservées',String(cap.rows?.length||0)));
  }
  if(screen==='operations'){
   if(edit&&started)html+='<div class="wd-actions tr-journal">'+btn('Achat','new-buy','','primary')+
    btn('Vente','new-sell','','soft')+btn('Dividende','new-dividend','','soft')+btn('+ Opération','new-operation','','soft')+'</div>';
   if(started)html+=numbers(metric('Espèces',money(v.cashCents)),metric('Flux nets depuis la reprise',signedMoney(v.netFlowCents,cur)),
    metric('Gains réalisés',signedMoney(v.realizedCents,cur),v.realizedCents),metric('Dividendes reçus',money(v.dividendsCents)));
   if(p.operations.length&&p.catalog.length)html+='<label class="w201-field">Titre<select id="wd-security"><option value="">Tous les titres et espèces</option>'+
    p.catalog.map(s=>'<option value="'+e(s.id)+'">'+positionLabel(s)+'</option>').join('')+'</select></label>';
   if(p.operations.length>3)html+='<label class="w201-field">Filtrer les opérations<select id="wd-filter"><option value="">Toutes les opérations</option>'+
    [...new Set(p.operations.map(x=>x.type))].map(type=>'<option value="'+e(type)+'">'+e(labelType[type])+'</option>').join('')+'</select></label>';
   html+=p.operations.length?'<div class="w201-list">'+v.operations.slice().reverse().map(o=>
    '<div class="w201-listrow" data-kind="'+e(o.type)+'" data-title="'+e(o.securityId||'')+'"><span><b>'+e(labelType[o.type]||o.type)+'</b>'+
    '<small>'+e(o.date)+(o.securityId?' · '+e(p.catalog.find(s=>s.id===o.securityId)?.name||o.securityId):'')+
     (o.feeCents?' · frais '+fmt(o.feeCents,p.currency):'')+'</small></span>'+
    '<strong>'+operationLabel(o,p.currency)+'</strong>'+
    (edit?btn('Corriger','edit-operation',o.id,'link'):'')+'</div>').join('')+'</div>':
    '<div class="w201-empty">Aucun mouvement. Tu peux enregistrer les futurs achats, ventes, dividendes et versements.</div>';
   if(p.operations.length)html+='<p hidden id="wd-none" class="wd-info">Aucune opération pour cette sélection.</p>';
   if(edit&&p.openingCashConfirmed)html+='<div class="w201-actionbar">'+btn('Corriger le point de départ','cash','','soft')+
    btn(p.past?'Continuer la reprise':'Remonter avant la reprise','past','','soft')+'</div>';
  }else if(screen==='analysis'){
   if(!legacy){
    if(edit&&started&&(p.operations.length||p.positions.length))html+='<div class="w201-actionbar">'+btn('Rapprocher au relevé courtier','reconcile','','primary')+'</div>';
    html+=accountReport(p)+'<h3>Situation actuelle</h3>';
   }
   const count=v.positions.filter(x=>x.quantityMicro>0).length,
    active=v.positions.filter(x=>x.quantityMicro>0),
    prices=active.filter(x=>x.quote).length,
    costs=active.filter(x=>x.costBasisCents!==null).length;
   const ts=E.chartSeries(p,chartPeriod),performance=E.periodPerformance(p,chartPeriod);
   const allocation=E.allocationBreakdown(p);
   html+='<div class="w201-metrics"><div><small>Liquidités disponibles</small><strong>'+
    (p.openingCashConfirmed?fmt(v.cashCents,p.currency):'À confirmer')+'</strong></div>'+
    '<div><small>Apports nets depuis la reprise</small><strong>'+fmt(v.netFlowCents,p.currency)+'</strong></div>'+
    '<div><small>Gains réalisés</small><strong>'+fmt(v.realizedCents,p.currency)+'</strong></div>'+
    '<div><small>Gains latents</small><strong>'+(v.unrealizedCents===null?'Inconnus':fmt(v.unrealizedCents,p.currency))+
    '</strong></div></div>'+
    '<div class="w201-card"><b>Qualité des données</b><p>Cours : '+prices+'/'+count+
    ' · Prix de revient : '+costs+'/'+count+'.</p></div>';
   html+='<section class="w201-card"><b>Performance et évolution</b>'+
    '<div class="w201-periods" role="group" aria-label="Période des analyses">'+
    [['1','1M'],['3','3M'],['6','6M'],['12','1A'],['all','Tout']].map(([id,label])=>
      btn(label,'period',id,chartPeriod===id?'selected':'')).join('')+'</div>'+
    (performance?
      '<div class="w201-perf"><div><small>Gain hors versements et retraits</small><strong>'+
       e(signedMoney(performance.gainCents,p.currency))+'</strong></div>'+
       '<div><small>Performance estimée</small><strong>'+e(percentText(performance.percent))+
       '</strong></div></div>'+
       '<p class="w201-fine">Dietz modifiée : rendement approximatif calculé sur les relevés existants du '+
       e(performance.from)+' au '+e(performance.to)+'. Aucun cours historique fictif.</p>':
       '<p class="w201-fine">Performance en % indisponible : au moins deux relevés datés distincts sont nécessaires pour cette période.</p>')+
    (ts.ready?'<div class="w201-chart-controls">'+
     btn('Valeur totale','metric','value',chartMode==='value'?'selected':'')+
     btn('Hors apports','metric','flows',chartMode==='flows'?'selected':'')+'</div>'+
     lineChart(ts.points,p.currency,chartMode)+
     '<div class="w201-history">'+ts.points.map(x=>'<div><span>'+e(x.date)+'</span><strong>'+
      fmt(chartMode==='flows'?x.flowAdjustedCents:x.valueCents,p.currency)+'</strong><small>'+e(x.source)+'</small></div>').join('')+'</div>'+
     '<p class="w201-fine">La courbe « Hors apports » n’est pas un rendement TWR. Les dates sont celles des relevés.</p>':
     '<p class="w201-fine">Aucune courbe inventée : deux valorisations datées sont nécessaires dans cette période.</p>')+
     '</section>';
   html+=allocation.ready?fold('Répartition des titres',
     '<p>Poids des lignes hors espèces</p>'+
      renderAllocation('Par position',allocation.positions,p.currency)+
      renderAllocation('Actions, ETF et fonds',allocation.types,p.currency)+
      renderAllocation('Par secteur',allocation.sectors,p.currency)+
      renderAllocation('Par zone géographique',allocation.geographies,p.currency)):
     '<div class="w201-note">Répartitions non calculables : '+
      e(allocation.reason)+'. Aucune pondération fictive n’est affichée.</div>';
   if(edit&&started)html+='<div class="w201-actionbar">'+btn('Enregistrer une valorisation','snapshot','','soft')+'</div>';
  }else{
   if(legacy){
    html+='<div class="w201-empty">Ouvre le journal historique pour consulter ces opérations.</div>';
   }else{
    const rows=v.positions.filter(x=>filter==='all'||x.assetType===filter);
    html+='<div class="wd-heading"><b>Titres détenus · '+v.positions.length+'</b>'+
     (edit&&v.positions.length?btn('Cours automatiques','prices','','link'):'')+'</div>';
    if(v.positions.length)html+='<div class="w201-filters">'+[['all','Tous'],...Array.from(new Set(v.positions.map(x=>x.assetType).filter(Boolean)),id=>[id,id])].map(([id,t])=>
     btn(t,'filter',id,filter===id?'selected':'')).join('')+'</div>';
    html+=rows.length?'<div class="w201-list">'+rows.map(x=>
     '<button type="button" class="w201-position wd-stock" data-w201="position" data-id="'+e(x.id)+'">'+
     '<span><b>'+positionLabel(x)+'</b><small>'+e(x.assetType||'Autre')+' · '+qstr(x.quantityMicro)+(x.quote?' × '+pxstr(x.quote.priceUnits)+' '+e(cur):' · cours à saisir')+
     (x.averageCostUnits===null?'':'<br>PRU '+pxstr(x.averageCostUnits)+' '+e(cur))+
     '</small></span><span class="w201-posvalue">'+money(x.marketValueCents)+
     '<small class="'+tone(x.unrealizedCents)+'">'+(x.unrealizedCents===null?'Gain inconnu':signedMoney(x.unrealizedCents,cur)+
      (x.costBasisCents>0?' · '+percentText(x.unrealizedCents/x.costBasisCents*100):''))+'</small></span>'+
     (x.weight===null?'':'<span class="wd-weight" aria-label="Part des titres '+percentText(x.weight*100)+'"><i style="width:'+100*x.weight+'%"></i></span>')+'</button>').join('')+'</div>':
     '<div class="w201-empty">Aucun titre détenu. Ajoute une position existante ou enregistre un achat.</div>';
    if(edit)html+=btn('+ Position initiale','new-position','','soft');
   }
  }
  html+=accountFooter(a);
  return html;
 }
 function renderPosition(){
  const a=pick(),p=load(a),v=E.evaluate(p),s=v.positions.find(x=>x.id===selected);
  if(!s)return renderAccount();
  const editable=own(a)&&!isLegacy(a)&&!saving,cur=p.currency;
  const line=v.lines.find(x=>x.id===s.id),money=c=>fmt(c,cur);
  const history=v.operations.filter(o=>o.securityId===s.id).reverse();
  const quotes=(p.quoteHistory?.[s.id]||(s.quote?[s.quote]:[])).slice().sort((x,y)=>x.date.localeCompare(y.date));
  let html=btn('‹ '+(a.name||'Positions'),'tab','positions','link')+
   banner(a,'stocks',s.name||s.symbol,'Valeur de la ligne',money(s.marketValueCents),
    s.quote?qstr(s.quantityMicro)+' × '+pxstr(s.quote.priceUnits)+' '+cur+' · '+frDate(s.quote.date):'Cours à renseigner');
  if(editable)html+=actions(btn('Achat','new-buy',s.id,'primary'),btn('Vente','new-sell',s.id,'soft'),btn('Dividende','new-dividend',s.id,'soft'));
  html+=numbers(metric('Cours unitaire',s.quote?pxstr(s.quote.priceUnits)+' '+cur:'—'),
   metric('Prix de revient unitaire',s.averageCostUnits===null?'—':pxstr(s.averageCostUnits)+' '+cur),
   metric('Gain latent',signedMoney(s.unrealizedCents,cur),s.unrealizedCents,
    s.unrealizedCents!==null&&s.costBasisCents>0?percentText(s.unrealizedCents/s.costBasisCents*100):''),
   metric('Part des titres',s.weight===null?'—':percentText(s.weight*100)));
  if(editable)html+=actions(btn('Saisir un cours','quote',s.id,'soft'),
   p.positions.some(x=>x.id===s.id)?btn('Modifier la fiche','edit-position',s.id,'soft'):'');
  html+='<div class="wd-card">'+pair('Quantité',qstr(s.quantityMicro))+pair('Coût des titres détenus',money(s.costBasisCents))+
   (line.boughtMicro?pair('Achat moyen, frais inclus',pxstr(line.buyUnits)+' '+cur):'')+
   (line.soldMicro?pair('Vente moyenne, frais déduits',pxstr(line.sellUnits)+' '+cur):'')+
   pair('Frais sur les ordres',money(line.tradeFeesCents))+
   pair('Gains réalisés',money(line.realizedCents))+pair('Dividendes reçus',money(line.dividendsCents))+
   pair('Résultat cumulé',money(line.profitCents))+'<small>Depuis la reprise, hors frais non attribués au titre.</small></div>';
  if(quotes.length)html+=fold('Cours enregistrés · '+quotes.length,
    (quotes.length>1?'<div class="wd-chart">'+curve(quotes.map(q=>({date:q.date,a:q.priceUnits/100})),cur)+'</div>':'')+
    quotes.reverse().map(q=>pair(frDate(q.date)+' · '+q.source,pxstr(q.priceUnits)+' '+cur)).join(''));
  if(history.length)html+=fold('Opérations du titre · '+history.length,history.map(o=>
    '<div class="wd-record"><span>'+e(labelType[o.type])+'<small>'+frDate(o.date)+'</small></span><b>'+operationLabel(o,cur)+'</b></div>').join(''));
  const plan=s.strategy||{},months=(plan.dividendMonths||[]).map(m=>monthLabels[m-1]).filter(Boolean);
  html+=fold('Classification et stratégie',pair('Type de titre',s.assetType||'Autre')+pair('Symbole',s.symbol||'—')+pair('ISIN',s.isin||'—')+pair('Marché',s.marketMic||'—')+
   pair('Secteur',s.sector||'—')+pair('Zone',s.geography||'—')+pair('Horizon',s.strategy?.horizon||'—')+
   (plan.listing?pair('Code EODHD',plan.listing):'')+
   (months.length?pair('Dividendes attendus',months.join(', ')):'')+
   (plan.priceBelow?pair('Seuil bas',plan.priceBelow+' '+cur):'')+
   (plan.priceAbove?pair('Seuil haut',plan.priceAbove+' '+cur):'')+
   (Number(plan.maxWeight)>0?pair('Poids maximal',plan.maxWeight+' %'):'')+
   (plan.thesis?'<p>'+e(plan.thesis)+'</p>':'')+
   (editable?btn('Modifier le type et la stratégie','strategy',s.id,'soft'):''));

  return html;
 }
 const formHead=(name,desc)=>'<h2 class="w201-headline">'+e(name)+'</h2><p class="w201-muted">'+e(desc)+'</p>';
 const fld=(label,name,value='',type='text',other='')=>'<label class="w201-field">'+e(label)+
  '<input name="'+e(name)+'" type="'+type+'" value="'+e(value)+'" '+other+'></label>';
 function pastView(){
  const a=pick(),p=load(a),draft=E.pastLedger(p),v=E.evaluate(draft),money=x=>fmt(x,p.currency);
  if(!own(a)||isLegacy(a))return btn('Retour','account');
  let ready=false,reason='';
  try{E.backfill(p);ready=true;}catch(ex){reason=ex.message;}
  const list=v.operations.slice().reverse().map(o=>'<div class="w201-listrow"><span><b>'+e(labelType[o.type])+
   '</b><small>'+e(o.date)+' · '+e(draft.catalog.find(x=>x.id===o.securityId)?.name||'')+'</small></span><strong>'+
   operationLabel(o,p.currency)+'</strong>'+btn('Corriger','past-edit',o.id,'link')+'</div>').join('');
  return '<h2 class="w201-headline">Avant le '+e(p.openingDate)+'</h2>'+
   '<p>Repars de zéro et saisis les mouvements du plus ancien au plus récent. Ce brouillon reste séparé du patrimoine. Sélectionne les titres déjà connus pour les retrouver.</p>'+
   btn('+ Opération antérieure','past-add','','primary')+
   '<div class="wr-block"><h3>Comparaison avec la reprise</h3>'+
   pair('Espèces reconstituées / attendues',money(v.cashCents)+' / '+money(p.openingCashCents))+
   pair('Versements nets',money(v.netFlowCents)+' / '+money(p.openingNetCents))+
   p.positions.map(s=>{const row=v.positions.find(x=>x.id===s.id);return pair(s.name,qstr(row?.quantityMicro||0)+' / '+qstr(s.quantityMicro))+
    pair('Coût total',money(row?.costBasisCents)+' / '+money(s.costBasisCents));}).join('')+
   (ready?'<p>Les soldes concordent. Les mouvements antérieurs remplaceront les positions et espèces initiales. Les opérations ultérieures restent en place.</p>'+
    btn('Vérifier et intégrer','past-check','','primary'):'<p>'+e(reason)+'</p>')+'</div>'+list+btn('‹ Journal','tab','operations','link');
 }
 function renderForm(){
  const a=pick(),base=load(a),id=selected,k=screen.replace('form-',''),p=k==='past'?E.pastLedger(base):base,
   s=(k==='strategy'?p.catalog:p.positions).find(x=>x.id===id),date=today();
  if(!own(a)||isLegacy(a))return '<p class="w201-warning">Modifications non autorisées dans ce compte.</p>'+btn('Retour','account');
  let content='';
  if(k==='integrate')content=formHead('Intégrer l’historique','Le brouillon remplacera le point de départ, sans ajouter une seconde fois tes positions.')+
    '<label class="w201-confirm"><input name="approved" required type="checkbox"> J’ai vérifié les quantités, les prix de revient et les espèces.</label>';
  else if(k==='statement')content=statementForm(p);
  else if(k==='cash')content=formHead('Espèces de départ','Montant réellement disponible à la date de reprise.')+
    fld('Date de départ','date',p.openingDate,'date','required')+
    fld('Espèces initiales ('+p.currency+')','cash',p.openingCashConfirmed?(p.openingCashCents/100).toFixed(2):'','text','required inputmode="decimal"')+
    fld('Versements nets avant la reprise ('+p.currency+', facultatif)','openingNet',amountInput(p.openingNetCents),'text','inputmode="decimal"')+
    '<p class="w201-muted">Tous les versements antérieurs moins les retraits, y compris la part déjà investie. Ce montant sert uniquement au bilan. Laisse vide si inconnu.</p>';
  else if(k==='new-position'||k==='edit-position'){
   content=formHead(k==='new-position'?'Nouvelle position initiale':'Modifier la fiche','Les titres initialement détenus ne créent pas un achat fictif.')+
    fld('Nom du titre','name',s?.name||'','text','required maxlength="100"')+
    fld('Symbole (identifiant de la ligne)','symbol',s?.symbol||'','text','required maxlength="16"')+
    '<label class="w201-field">Type<select name="assetType">'+['Action','ETF','Fonds','Obligation','Crypto','Autre'].map(t=>'<option '+(s?.assetType===t?'selected ':'')+'value="'+t+'">'+t+'</option>').join('')+'</select></label>'+
    fld('Quantité initiale','quantity',s?String(s.quantityMicro/1e6):'','text','required inputmode="decimal"')+
    fld('Prix de revient unitaire ('+p.currency+')','cost',s?.costBasisCents===null?'':s?String(Math.round(s.costBasisCents*1e8/s.quantityMicro)/1e4):'','text','inputmode="decimal"')+
    fold('Identifiants et classement facultatifs',fld('ISIN (facultatif)','isin',s?.isin||'','text','maxlength="12"')+
    fld('Place MIC (facultatif)','mic',s?.marketMic||'','text','maxlength="4"')+
    fld('Secteur','sector',s?.sector||'','text','maxlength="60"')+
    fld('Géographie','geography',s?.geography||'','text','maxlength="60"'));
  }else if(k==='quote'){
   const holding=p.catalog.find(x=>x.id===selected),quote=p.quotes?.[selected];
   content=formHead('Cours manuel',holding?.name||'Saisis un cours daté et sa source.')+
    (quote?'<div class="wd-card">'+pair('Dernier cours · '+frDate(quote.date),pxstr(quote.priceUnits)+' '+p.currency)+'</div>':'')+
    fld('Date du cours','date',date,'date','required')+
    fld('Prix unitaire ('+p.currency+')','price','','text','required inputmode="decimal"')+
    fld('Source / relevé','source','','text','required maxlength="100"')+
    '<label class="w201-field">Nature du cours<select name="kind"><option value="manuel">Manuel</option><option value="clôture">Clôture</option><option value="différé">Différé</option></select></label>';
  }else if(k==='strategy'){
   content=formHead('Ma stratégie',(s?.name||'Titre')+' · Ces repères ne déclenchent ni alerte ni ordre.')+
    '<label class="w201-field">Type de titre<select name="classification">'+['Action','ETF','Fonds','Obligation','Crypto','Autre'].map(t=>'<option '+(s?.assetType===t?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
    fld('Code EODHD, place incluse (facultatif)','listing',s?.strategy?.listing||'','text','placeholder="Ex. ABC.PA" maxlength="31"')+
    fld('Secteur','sector',s?.sector||'','text','maxlength="60"')+
    fld('Géographie','geography',s?.geography||'','text','maxlength="60"')+
    fld('Thèse d’investissement','thesis',s?.strategy?.thesis||'','text','maxlength="250"')+
    fld('Horizon','horizon',s?.strategy?.horizon||'','text','maxlength="80"')+
    fld('Seuil bas (cours)','priceBelow',s?.strategy?.priceBelow||'','text','inputmode="decimal"')+
    fld('Seuil haut (cours)','priceAbove',s?.strategy?.priceAbove||'','text','inputmode="decimal"')+
    fld('Poids maximal (%)','maxWeight',s?.strategy?.maxWeight||'','text','inputmode="decimal"')+
    '<fieldset class="wr-plan"><legend>Dividendes attendus chaque année</legend>'+monthLabels.map((m,i)=>
     '<label><input type="checkbox" name="months" value="'+(i+1)+'" '+(s?.strategy?.dividendMonths?.includes(i+1)?'checked':'')+'>'+m+'</label>').join('')+'</fieldset>';
  }else if(k==='operation'||k==='past'){
   const original=selected.startsWith('edit:')?p.operations.find(o=>o.id===selected.slice(5)):null;
   const def=original?.type||(selected.startsWith('sell:')?'sell':selected.startsWith('buy:')?'buy':selected.startsWith('dividend:')?'dividend':'deposit');
   content=formHead(original?'Corriger l’opération':'Nouvelle opération','Enregistre une opération déjà effectuée. TRACE recalcule les soldes sans envoyer d’ordre ni de virement.')+
    '<label class="w201-field">Nature<select name="type" id="w201-type">'+Object.entries(labelType).map(([v,t])=>
     '<option value="'+v+'" '+(def===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
    fld('Date','date',original?.date||(k==='past'?(E.evaluate(p).operations.at(-1)?.date||''):date),'date','required')+
    '<div class="wr-security"><label class="w201-field">Titre<select name="securityId">'+
     '<option value="">'+(original?.type==='dividend'?'Non attribué':'Sélectionner')+'</option><option value="new">＋ Nouveau titre</option>'+p.catalog.map(s=>
      '<option value="'+e(s.id)+'" '+((original?.securityId||selected.split(':')[1])===s.id?'selected':'')+'>'+positionLabel(s)+'</option>').join('')+'</select></label>'+
    '<div class="wr-create">'+fld('Nom du titre','newName','','text','maxlength="100"')+
    fld('Symbole','newSymbol','','text','maxlength="16"')+
    '<label class="w201-field">Catégorie<select name="newType">'+['Action','ETF','Fonds','Obligation','Crypto','Autre'].map(t=>'<option>'+t+'</option>').join('')+'</select></label></div></div>'+
    '<div class="w201-trade-fields">'+
    fld('Quantité','quantity',original?.quantityMicro?String(original.quantityMicro/1e6):'','text','inputmode="decimal"')+
    fld('Prix unitaire ('+p.currency+')','unitPrice',original?.unitPriceUnits?String(original.unitPriceUnits/1e4):'','text','inputmode="decimal"')+
    fld('Frais ('+p.currency+')','fee',original?String(original.feeCents/100):'0','text','inputmode="decimal"')+'</div>'+
    '<div class="wr-dividend"><p class="w201-muted">Choisis le titre ou laisse le dividende non attribué. Saisis le total net reçu ou calcule-le ci-dessous.</p>'+
    fld('Quantité éligible','units',original?.type==='dividend'&&original.quantityMicro?String(original.quantityMicro/1e6):'','text','inputmode="decimal"')+
    fld('Dividende net par part','perUnit',original?.type==='dividend'&&original.unitPriceUnits?String(original.unitPriceUnits/1e4):'','text','inputmode="decimal"')+'</div>'+
    '<div class="w201-cash-fields">'+fld('Montant ('+p.currency+')','amount',original?.amountCents?String(original.amountCents/100):'','text','inputmode="decimal"')+'</div>'+
    '<div class="w201-impact" id="w201-impact" role="status" aria-live="polite">Saisis les montants pour voir leur effet sur les espèces.</div>';
  }else if(k==='snapshot'){
   content=formHead('Valorisation datée','Enregistre un relevé réel ou calcule depuis les cours datés disponibles.')+
    '<label class="w201-field">Origine de la valeur<select name="mode">'+
    '<option value="broker">Valeur totale du relevé courtier</option>'+
    '<option value="calculated">Calcul à partir des cours enregistrés</option></select></label>'+
    fld('Date de l’instantané','date',date,'date','required')+
    fld('Valeur totale du relevé ('+p.currency+')','value','','text','inputmode="decimal"')+
    fld('Source / référence du relevé','source','','text','maxlength="100"');
  }else if(k==='reconcile'){
   const cap=p.brokerCapture,ref=p.status!=='verified'&&cap&&cap.currency===p.currency&&within(cap.date,p.openingDate)&&
    !p.operations.some(o=>o.date>cap.date)?cap:null;
   const captured=ref?.totalCents??(Number.isSafeInteger(ref?.cashCents)&&Number.isSafeInteger(ref?.securitiesCents)?ref.cashCents+ref.securitiesCents:null);
   content=formHead('Rapprocher au relevé','Cette étape contrôle la valeur totale du portefeuille. Les informations doivent venir du courtier.')+
    (ref?'<p>Informations reprises de la capture'+(ref.partial?' partielle':'')+'. Vérifie-les avant de confirmer.</p>':'')+
    fld('Date du relevé','date',ref?.date||date,'date','required')+
    fld('Valeur totale du relevé ('+p.currency+')','value',amountInput(captured),'text','required inputmode="decimal"')+
    fld('Référence du relevé','source',ref?'Capture du '+ref.date:'','text','required maxlength="100"')+
    '<label class="w201-confirm"><input name="approved" type="checkbox" required> J’ai comparé les espèces, les positions et les cours avec mon relevé courtier.</label>'+
    '<p class="w201-fine">Si un écart existe ou si un cours manque, l’activation reste bloquée.</p>';
  }
  return '<form id="w201-form" data-kind="'+e(k)+'">'+content+
   '<p id="w201-error" class="w201-error" role="alert"></p>'+
   '<div class="w201-actionbar"><button type="submit" class="w201-btn primary" id="w201-save">Enregistrer</button>'+
   btn('Annuler','cancel','','soft')+'</div></form>';
 }
 function html(){
  if(screen==='past')return pastView();
  if(screen==='balance')return renderBalance();
  if(screen==='home')return renderHome();
  if(screen==='position')return renderPosition();
  if(screen==='form-insurance')return renderInsuranceForm();
  if(screen.startsWith('form-'))return renderForm();
  return renderAccount();
 }
 function draw(){
  if(!host)return;
  host.openSheet('Investissements · TRACE 2.0.2','<div class="w201" id="w201-root">'+
   (screen.startsWith('form-')?'<div class="wd-context">'+e(pick().name)+' · '+e(pick().currency)+'</div>':'')+
   (error?'<p class="w201-error" role="alert">'+e(error)+'</p>':'')+html()+'</div>');
  const rootNode=document.querySelector('#w201-root');
  rootNode.querySelectorAll('[data-w201]').forEach(button=>button.addEventListener('click',()=>handle(button.dataset.w201,button.dataset.id||'')));
  rootNode.querySelector('#wr-year')?.addEventListener('change',event=>{year=Number(event.target.value);draw();});
  rootNode.querySelectorAll('#wd-filter,#wd-security').forEach(el=>el.addEventListener('change',()=>{
   const kind=rootNode.querySelector('#wd-filter')?.value,title=rootNode.querySelector('#wd-security')?.value;
   let count=0;
   rootNode.querySelectorAll('.w201-listrow[data-kind]').forEach(row=>{
    row.hidden=Boolean(kind&&row.dataset.kind!==kind||title&&row.dataset.title!==title);
    if(!row.hidden)count++;
   });
   rootNode.querySelector('#wd-none').hidden=count>0;
  }));
  const form=rootNode.querySelector('#w201-form');
  if(form)form.addEventListener('submit',event=>{event.preventDefault();submit(form).catch(ex=>showError(ex));});
  rootNode.querySelectorAll('[data-uc-tab]').forEach(t=>t.onclick=()=>{
   rootNode.querySelectorAll('[data-uc-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===t)));
   rootNode.querySelectorAll('[data-uc-chart]').forEach(c=>c.hidden=c.dataset.ucChart!==t.dataset.ucTab);
  });
  const live=form?.querySelector('#wd-sum');
  if(live){
   const fields=form.elements,prior=load(pick()).insurance?.netCents;
   const rows=form.querySelector('#uc-rows'),status=form.querySelector('#uc-status'),use=form.querySelector('#uc-total');
   const recalc=()=>{
    form.querySelector('#uc-profile').hidden=fields.management.value!=='managed';
    use.hidden=true;status.textContent='';
    if(rows.childElementCount){
     try{
      const sum=[...rows.querySelectorAll('[name="ucAmount"]')].reduce((n,x)=>n+E.cents(x.value),0);
      if(!Number.isSafeInteger(sum))throw Error();
      const total=fields.units.value?E.cents(fields.units.value):null;
      status.textContent='Supports · '+fmt(sum,pick().currency)+(total===null?'':sum===total?' · Total vérifié':
       (sum>total?' · Dépassement de ':' · Reste à détailler ')+fmt(Math.abs(total-sum),pick().currency));
      use.hidden=sum===total||sum<=0;
      use.onclick=()=>{fields.units.value=amountInput(sum);recalc();};
     }catch{status.textContent='Complète les montants des supports.';}
    }
    if(fields.netMode){
     const mode=fields.netMode.value;
     fields.net.readOnly=mode!=='manual';
     fields.flow.required=mode!=='manual';
     form.querySelector('#wd-flow').hidden=mode==='manual';
     if(mode!=='manual'){
      try{
       const delta=E.cents(fields.flow.value),net=prior+(mode==='out'?-delta:delta);
       fields.net.value=delta>0&&net>=0?amountInput(net):'';
      }catch{fields.net.value='';}
     }
    }
    try{
     const sum=E.cents(form.elements.euro.value)+E.cents(form.elements.units.value);
     live.textContent='Valeur du contrat · '+fmt(sum,pick().currency);
    }catch{live.textContent='Complète les deux montants pour voir le total.';}
   };
   form.querySelector('#uc-more').onclick=()=>{
    rows.insertAdjacentHTML('beforeend',ucRow({},pick().currency));recalc();
    rows.lastElementChild.querySelector('input').focus();
   };
   rows.onclick=ev=>{if(ev.target.matches('[data-uc-remove]')){ev.target.closest('fieldset').remove();recalc();}};
   fields.management.onchange=recalc;
   fields.netMode?.addEventListener('change',()=>{fields.net.value=amountInput(prior);recalc();});
   form.addEventListener('input',recalc);recalc();
  }
  const type=form?.querySelector('#w201-type');
  if(type){
   const sync=()=>{const trade=['buy','sell'].includes(type.value);
    const dividend=type.value==='dividend',security=form.elements.securityId;
    form.querySelector('.wr-security').hidden=!trade&&!dividend;
    security.querySelector('[value="new"]').disabled=type.value!=='buy';
    if(type.value!=='buy'&&security.value==='new')security.value='';
    form.querySelector('.wr-create').hidden=security.value!=='new';
    form.querySelector('.wr-dividend').hidden=!dividend;
    form.querySelector('.w201-trade-fields').hidden=!trade;
    form.elements.amount.readOnly=dividend&&Boolean(form.elements.units.value||form.elements.perUnit.value);
    if(form.elements.amount.readOnly){
     try{form.elements.amount.value=amountInput(E.tradeCents(E.quantity(form.elements.units.value),E.price(form.elements.perUnit.value)));}
     catch{form.elements.amount.value='';}
    }
    form.querySelector('.w201-cash-fields').hidden=trade;
    preview(form);
   };
   type.addEventListener('change',sync);
   form.addEventListener('input',sync);
   form.elements.securityId.addEventListener('change',sync);
   sync();
  }
 }
 function showError(ex){const n=document.querySelector('#w201-error');if(n)n.textContent=String(ex.message||ex);else{error=String(ex.message||ex);draw();}}
 function preview(form){
  if(!form||!form.querySelector('#w201-impact'))return;
  const out=form.querySelector('#w201-impact');
  try{
   const fd=new FormData(form),base=load(pick()),p=form.dataset.kind==='past'?E.pastLedger(base):base,
    op=operationFrom(fd,p,true),
    original=selected.startsWith('edit:')?p.operations.find(x=>x.id===selected.slice(5)):null;
   if(original){op.id=original.id;if(original.date===op.date)op.order=original.order||original.id;}
   const estimate=E.previewOperation(p,op,original?.id||null);
   const held=['buy','sell'].includes(op.type)?E.evaluate(estimate.candidate).positions.find(x=>x.id===op.securityId):null;
   out.textContent='Espèces après : '+fmt(estimate.cashAfterCents,p.currency)+
    ' · variation : '+fmt(estimate.deltaCashCents,p.currency)+
    (op.type==='sell'?' · variation des gains réalisés '+fmt(estimate.deltaRealizedCents,p.currency):'')+
    (held?' · quantité après saisie '+qstr(held.quantityMicro)+' · PRU '+(held.averageCostUnits===null?'inconnu':pxstr(held.averageCostUnits)+' '+p.currency):
     op.type==='sell'?' · position soldée':'');
  }catch(err){out.textContent=err.message;}
 }
 function operationFrom(fd,p,previewOnly=false){
  const get=k=>String(fd.get(k)||'').trim(),type=get('type'),date=get('date');
  if(!within(date,p.openingDate))throw Error('Date postérieure à la reprise et non future obligatoire.');
  const op={id:previewOnly?'w201-preflight':mkid(),type,date,
   amountCents:0,feeCents:0,quantityMicro:0,unitPriceUnits:0};
  // New entries come after all existing same-day entries, including older random IDs.
  const last=E.evaluate(p).operations.filter(x=>x.date===date).at(-1);
  op.order=last?String(last.order||last.id)+'z':'1';
  if(type==='buy'||type==='sell'){
   op.securityId=get('securityId');
   if(type==='buy'&&op.securityId==='new'){
    const symbol=get('newSymbol').toUpperCase(),name=get('newName');
    if(!/^[A-Z0-9._-]{1,16}$/.test(symbol)||!name||name.length>100)throw Error('Indique un nom et un symbole.');
    if(p.catalog.some(x=>x.symbol===symbol))throw Error('Choisis le titre existant pour ce symbole.');
    op.securityId=mkid();
    p.catalog.push({id:op.securityId,name,symbol,assetType:get('newType'),strategy:{}});
   }
   if(!p.catalog.some(s=>s.id===op.securityId))throw Error('Sélectionne un titre existant.');
   op.quantityMicro=E.quantity(get('quantity'));
   op.unitPriceUnits=E.price(get('unitPrice'));
   op.feeCents=E.cents(get('fee')||'0');
  }else if(type==='dividend'){
   if(get('securityId'))op.securityId=get('securityId');
   if(get('units')||get('perUnit')){
    op.quantityMicro=E.quantity(get('units'));op.unitPriceUnits=E.price(get('perUnit'));
    op.amountCents=E.tradeCents(op.quantityMicro,op.unitPriceUnits);
   }else op.amountCents=E.cents(get('amount'));
  }else if(['deposit','withdrawal','fee'].includes(type))
   op.amountCents=E.cents(get('amount'));
  else throw Error('Type d’opération invalide');
  return op;
 }
 async function save(account,portfolio){
  if(saving)throw Error('Un enregistrement est déjà en cours.');
  const c=context();
  if(account.owner!==c.viewer)throw Error('Compte du partenaire : consultation seule.');
  if(isLegacy(account))throw Error('Journal TRACE historique présent : reprise sans doublons requise.');
  E.evaluate(portfolio);
  saving=true;
  const submit=document.querySelector('#w201-save');if(submit)submit.disabled=true;
  try{
   await host.save(account.id,portfolio);
   error='';
   return true;
  }finally{
   saving=false;
   // A failed CAS save must not strand iPhone users with a disabled submit button.
   // A successful save redraws the form, so only restore a button still in the DOM.
   if(submit&&submit.isConnected)submit.disabled=false;
  }
 }
 async function submit(form){
  const a=pick(),p=load(a),fd=new FormData(form),get=k=>String(fd.get(k)||'').trim(),kind=form.dataset.kind;
  let next=p;
  if(kind==='statement'){
   const date=get('date'),source=get('source');
   if(!isStatement(a)||!E.dateValid(date)||date>today()||!source||fd.get('approved')!=='on')
    throw Error('Vérifie le relevé, sa date et sa source.');
   const snapshots=p.snapshots.filter(r=>r.date!==selected);
   if(snapshots.some(r=>r.date===date))throw Error('Un relevé existe déjà à cette date.');
   snapshots.push({date,source,confirmed:true,netCents:nonFinancial(a)?0:E.cents(get('net')),valueCents:E.cents(get('value'))});
   snapshots.sort((x,y)=>x.date.localeCompare(y.date));
   next={...p,snapshots,openingDate:snapshots[0].date};
   statementAt(next,today());
  }else if(kind==='insurance'){
   if(a.type!=='Assurance-vie'||isLegacy(a))throw Error('Ce compte n’est pas une assurance-vie modifiable.');
   if(p.positions.length||p.operations.length||p.catalog.length||p.brokerCapture||
      p.brokerVerification||Object.keys(p.quotes||{}).length||
      Object.keys(p.quoteHistory||{}).length||p.openingCashConfirmed||
      p.openingCashCents!==0)
    throw Error('Ce compte contient déjà un ancien portefeuille : impossible de mélanger les valorisations.');
   const date=get('date'),source=get('source'),unitsDetail=get('unitsDetail');
   if(!E.dateValid(date)||date>today())throw Error('Date du relevé invalide.');
   if(!source||source.length>100||unitsDetail.length>180)
    throw Error('Source du relevé obligatoire et précisions limitées à 180 caractères.');
   if(fd.get('approved')!=='on')throw Error('Confirme la comparaison avec ton relevé.');
   const euroCents=E.cents(get('euro')),unitsCents=E.cents(get('units'));
   const totalCents=euroCents+unitsCents;
   if(!Number.isSafeInteger(totalCents)||totalCents<=0)throw Error('Indique au moins un support avec un montant positif.');
   if(p.insurance&&date<p.insurance.date)throw Error('Le relevé doit être au moins aussi récent que le dernier enregistré.');
   let netCents=get('net')?E.cents(get('net')):null;
   if(['in','out'].includes(get('netMode'))){
    const movement=E.cents(get('flow'));
    if(!movement||!Number.isSafeInteger(p.insurance?.netCents)||date<=p.insurance.date)
     throw Error('Indique un mouvement positif et un nouveau relevé après le précédent.');
    netCents=p.insurance.netCents+(get('netMode')==='out'?-movement:movement);
    if(!Number.isSafeInteger(netCents)||netCents<0)throw Error('Vérifie le cumul net sur ton relevé.');
   }
   const supports=readSupports(fd),management=get('management'),profile=management==='managed'?get('profile'):'';
   ucBreakdown(supports,unitsCents,'name');
   const insurance={management,profile,supports,netCents,schema:1,status:'confirmed',date,source,unitsDetail,euroCents,unitsCents,totalCents};
   const snapshots=(p.snapshots||[]).filter(x=>!String(x.source||'').startsWith('Assurance-vie : ')||x.date!==date);
   snapshots.push({date,netCents,management,profile,supports,euroCents,unitsCents,valueCents:totalCents,source:'Assurance-vie : '+source,estimated:false});
   next={...p,openingDate:p.insurance?p.openingDate:date,insurance,
    snapshots:snapshots.sort((a,b)=>a.date.localeCompare(b.date)),status:'draft'};
   const check=insuranceSummary(next);
   if(!check.ready)throw Error(check.reason);
  }else if(kind==='cash'){
   const date=get('date'),cash=E.cents(get('cash'));
   if(!E.dateValid(date)||date>today())throw Error('Date du relevé invalide.');
   if(p.operations.some(o=>o.date<date))throw Error('Le solde initial ne peut pas être déplacé après les opérations.');
   next={...p,openingDate:date,openingCashCents:cash,openingCashConfirmed:true,
    openingNetCents:get('openingNet')?E.cents(get('openingNet')):null};
  }else if(kind==='new-position'||kind==='edit-position'){
   const symbol=get('symbol').toUpperCase(),name=get('name');
   if(!/^[A-Z0-9._-]{1,16}$/.test(symbol)||!name||name.length>100)throw Error('Nom et symbole obligatoires.');
   const quantity=E.quantity(get('quantity'));
   if(quantity===0)throw Error('Quantité positive obligatoire.');
   const cost=get('cost')?E.tradeCents(quantity,E.price(get('cost'))):null;
   const isin=get('isin').toUpperCase(),marketMic=get('mic').toUpperCase();
   if(isin&&!E.isinValid(isin))throw Error('ISIN invalide.');
   if(marketMic&&!E.micValid(marketMic))throw Error('MIC invalide.');
   const fields={name,symbol,assetType:get('assetType'),typeConfirmed:true,isin,marketMic,
    sector:get('sector'),geography:get('geography'),quantityMicro:quantity,costBasisCents:cost};
   if(kind==='new-position'){
    if(p.catalog.some(s=>s.symbol===symbol))throw Error('Symbole déjà suivi dans ce portefeuille.');
    const item={id:mkid(),...fields,strategy:{}};
    next={...p,positions:[...p.positions,item],catalog:[...p.catalog,item]};
   }else{
    const start=p.positions.find(s=>s.id===selected);
    if(p.operations.some(o=>o.securityId===selected&&['buy','sell'].includes(o.type))&&
      (quantity!==start.quantityMicro||symbol!==start.symbol||
       (start.costBasisCents!==null&&cost!==start.costBasisCents)))
     throw Error('Corrige les opérations avant de changer les quantités, le symbole ou le prix initial déjà connu.');
    if(p.catalog.some(s=>s.id!==selected&&s.symbol===symbol))throw Error('Symbole déjà utilisé.');
    next={...p,positions:p.positions.map(s=>s.id===selected?{...s,...fields}:s),
     catalog:p.catalog.map(s=>s.id===selected?{...s,...fields}:s)};
   }
  }else if(kind==='quote'){
   const date=get('date');
   if(!within(date,p.openingDate))throw Error('Date du cours invalide.');
   next=E.setQuote(p,selected,{priceUnits:E.price(get('price')),date,
    source:get('source'),kind:get('kind')});
  }else if(kind==='strategy'){
   for(const key of ['priceBelow','priceAbove'])if(get(key))E.price(get(key));
   const max=get('maxWeight').replace(',','.');
   if(max&&(!(Number(max)>0)||Number(max)>100))throw Error('Concentration maximale entre 0 et 100 %.');
   const item=p.catalog.find(x=>x.id===selected);
   if(!item)throw Error('Position introuvable');
   const listing=get('listing').toUpperCase();
   if(listing&&!/^[A-Z0-9_-]{1,20}\.[A-Z0-9]{2,10}$/.test(listing))throw Error('Code attendu sous la forme SYMBOLE.PLACE');
   const strategy={listing,dividendMonths:fd.getAll('months').map(Number),thesis:get('thesis'),horizon:get('horizon'),
    priceBelow:get('priceBelow'),priceAbove:get('priceAbove'),maxWeight:max};
   const update=s=>s.id===selected?{...s,strategy,typeConfirmed:true,assetType:get('classification'),sector:get('sector'),geography:get('geography')}:s;
   next={...p,positions:p.positions.map(update),catalog:p.catalog.map(update)};
  }else if(kind==='integrate'){
   if(fd.get('approved')!=='on')throw Error('Vérifie les soldes avant de confirmer.');
   next=E.backfill(p);
  }else if(kind==='past'){
   if(get('date')>=p.openingDate)throw Error('Date requise avant le '+p.openingDate);
   const d=E.pastLedger(p),op=operationFrom(fd,d),old=d.operations.find(o=>selected==='edit:'+o.id);
   if(old){op.id=old.id;if(old.date===op.date)op.order=old.order||old.id;}
   const result=E.appendOperation(d,op,old?.id||null);
   next={...p,past:{operations:result.operations,extra:d.catalog.slice(p.catalog.length)}};
  }else if(kind==='operation'){
   const old=selected.startsWith('edit:')?p.operations.find(x=>x.id===selected.slice(5)):null;
   if(selected.startsWith('edit:')&&!old)throw Error('Opération à corriger introuvable.');
   const op=operationFrom(fd,p,false);
   if(old){op.id=old.id;if(old.date===op.date)op.order=old.order||old.id;}
   next=E.appendOperation(p,op,old?.id||null);
  }else if(kind==='snapshot'){
   const date=get('date');
   if(!within(date,p.openingDate)||p.snapshots.some(x=>x.date===date))throw Error('Date unique obligatoire.');
   let snapshot;
   if(get('mode')==='broker'){
    const source=get('source');
    if(!source)throw Error('La source du relevé est obligatoire.');
    snapshot={date,valueCents:E.cents(get('value')),source:'Relevé courtier : '+source,estimated:false};
   }else if(get('mode')==='calculated')snapshot=E.snapshotAt(p,date);
   else throw Error('Type de valorisation invalide.');
   next={...p,snapshots:[...p.snapshots,snapshot].sort((a,b)=>a.date.localeCompare(b.date))};
  }else if(kind==='reconcile'){
   if(fd.get('approved')!=='on')throw Error('Confirme la comparaison du relevé.');
   next=reconcile(p,{date:get('date'),value:get('value'),source:get('source')});
  }else throw Error('Action inconnue.');
  // Keep the historical broker baseline on later, sourced operations/quotes.
  // A retroactive change affecting that baseline requires new reconciliation.
  if(['cash','new-position','edit-position'].includes(kind)||
    kind==='operation'&&p.brokerVerification&&(get('date')<=p.brokerVerification.date||
     p.operations.some(o=>selected==='edit:'+o.id&&o.date<=p.brokerVerification.date))||
    kind==='quote'&&p.brokerVerification&&get('date')<=p.brokerVerification.date)
   next=invalidate(next);
  if(next.status==='verified'&&!E.evaluate(next).performanceComplete)next=invalidate(next);
  E.evaluate(next);
  await save(a,next);
  screen=kind==='quote'||kind==='strategy'||kind==='edit-position'?'position':'positions';
  if(kind==='operation'||kind==='integrate')screen='operations';
  if(kind==='past')screen='past';
  if(kind==='insurance')screen='positions';
  if(kind==='snapshot'||kind==='reconcile')screen='analysis';
  draw();
 }
 function handle(action,id){
  error='';
  if(action==='balance'){screen='balance';year=thisYear();draw();return;}
  if(action==='back-board'){host.close?.();return;}
  if(action==='analysis-cad'){host.analysis?.();return;}
  if(action==='manage'){if(own(pick()))host.manage?.(accountId);return;}
  if(action==='home'){screen='home';accountId='';selected='';draw();return;}
  if(action==='account'){filter='all';accountId=id||accountId;screen='positions';selected='';draw();return;}
  if(action==='tab'){screen=id;selected='';filter='all';draw();return;}
  if(action==='filter'){filter=id;draw();return;}
  if(action==='metric'){chartMode=id==='flows'?'flows':'value';draw();return;}
  if(action==='period'){if(!['1','3','6','12','all'].includes(id))return;chartPeriod=id;draw();return;}
  if(action==='position'){selected=id;screen='position';draw();return;}
  if(action==='cancel'&&screen==='form-operation'&&/^(buy|sell|dividend):./.test(selected)){
   selected=selected.slice(selected.indexOf(':')+1);screen='position';draw();return;
  }
  if(action==='cancel'){screen=['form-past','form-integrate'].includes(screen)?'past':screen==='form-operation'?'operations':selected&&screen!=='form-statement'?'position':'positions';draw();return;}
  const p=load(pick()),a=pick();
  if(!own(a)||isLegacy(a))return showError(Error('Compte en consultation seule.'));
  if(action==='capture')return importCapture(a.id);
  if(action==='prices')return priceDialog();
  if(['past','past-add','past-edit','past-check'].includes(action)){
   selected=action==='past-edit'?'edit:'+id:'';
   screen=action==='past'?'past':action==='past-check'?'form-integrate':'form-past';draw();return;
  }
  if(action==='statement'&&isStatement(a)){screen='form-statement';selected=id;draw();return;}
  if(action==='insurance'){
   if(a.type!=='Assurance-vie')return showError(Error('Type de compte incompatible.'));
   screen='form-insurance';selected='';draw();return;
  }
  if(['cash','new-position','edit-position','quote','strategy','snapshot','reconcile'].includes(action)){
   if(['quote','strategy','edit-position'].includes(action))selected=id||selected;
   screen='form-'+action;draw();return;
  }
  if(['new-operation','new-buy','new-sell','new-dividend','edit-operation'].includes(action)){
   selected=action==='new-dividend'?'dividend:'+id:action==='new-buy'?'buy:'+id:action==='new-sell'?'sell:'+id:
    action==='edit-operation'?'edit:'+id:'';
   screen='form-operation';draw();return;
  }
 }
 function open(id='',entry=''){
  year=thisYear();
  const list=accounts();
  if(id&&list.some(a=>a.id===id)){accountId=id;screen='positions';}
  else{accountId='';screen='home';}
  selected='';error='';filter='all';chartPeriod='all';
  if(accountId&&['cash','new-operation','statement','insurance','reconcile'].includes(entry)&&own(pick())&&!isLegacy(pick())){
   handle(entry,'');return;
  }
  draw();
 }
 function connect(h){if(!h||typeof h.context!=='function'||typeof h.save!=='function'||typeof h.openSheet!=='function')throw Error('Hôte TRACE 2.0.2 incomplet');host=h;return true;}
 // All inputs are scoped by the host. Display currency never changes ledger units.
 let unit='CAD',range='all',showPartner=false;
 const patColors=['#217963','#cb8546','#5074ac','#8874b3','#b55863','#568b99'];
 const shapes={
  capture:'M3 5h18v15H3zM6 17l4-5 3 3 3-4 5 6M8 9h1v1H8z',
  pen:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M13 20h8',
  bank:'M3 9h18L12 3 3 9Zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18',
  stocks:'M3 18l6-7 4 3 8-10m-6 0h6v6M3 21h18',
  debt:'M4 6l6 6 4-3 7 9m0-6v6h-6',
  house:'M3 11l9-8 9 8M5 10v11h14V10m-9 11v-7h4v7',
  savings:'M4 7h15v14H4zM4 7V5l13-3v5m3 5h-6v5h6z',
  safe:'M12 2 4 5v7q0 6 8 10 8-4 8-10V5Zm-4 9 3 3 5-5',
  crypto:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M9 8h5a2 2 0 0 1 0 4H9h6a2 2 0 0 1 0 4H9M10 7v10'
 };
 const patIcon=type=>'<svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+shapes[type]+'"/></svg>';
 const short=(c,code)=>!Number.isSafeInteger(c)?'—':new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(c/100)+(code==='CAD'?' $':' €');
 function boardFx(d){
  const check=d.fx?.currency==='EUR'&&E.cadValue(100,'EUR',d.fx,d.day);
  return check?.ready?Number(check.rate):null;
 }
 function convert(c,code,rate){
  if(!Number.isSafeInteger(c))return null;
  return code==='CAD'?c:rate?Math.round(c/rate):null;
 }
 function boardRows(d){
  const rows=d.ports.map(({a,p})=>({
   a,legacy:d.legacyIds?.has(a.id)===true,label:a.productLabel||a.type||'Placement',value:p.netReady&&Number.isFinite(p.cad)?Math.round(p.cad*100):null,
   icon:a.productKind==='debt'?'debt':a.productKind==='property'?'house':a.savingsTracking==='linked'?'savings':
    a.type==='Crypto'?'crypto':a.type==='Assurance-vie'?'safe':'stocks'
  }));
  return rows.concat(d.banks.map(({a,card,ready,cad})=>({a,bank:true,icon:card?'debt':'bank',
   label:card?'Cartes de crédit':'Comptes courants',value:ready&&Number.isFinite(cad)?Math.round(cad*100):null})));
 }
 const sumRows=rows=>rows.every(x=>Number.isSafeInteger(x.value))?rows.reduce((s,x)=>s+x.value,0):null;
 function dailyPoint(d,rows){
  const owner=id=>sumRows(rows.filter(x=>x.a.owner===id));
  return {date:d.day,cad:d.total,rate:boardFx(d),la:owner('la'),partner:owner('partner')};
 }
 function curve(series,code,compare=false){
  if(series.length<2)return '';
  const values=series.flatMap(x=>compare?[x.a,x.b]:[x.a]);
  const lo=Math.min(...values),hi=Math.max(...values);
  const first=Date.parse(series[0].date),span=Date.parse(series.at(-1).date)-first;
  const xy=(p,k)=>[5+310*(Date.parse(p.date)-first)/(span||1),85-75*(p[k]-lo)/(hi-lo||1)];
  const drawLine=(k,color)=>{
   const coords=series.map(p=>xy(p,k));
   return '<polyline stroke="'+color+'" stroke-width="2.7" stroke-linejoin="round" fill="none" points="'+coords.map(a=>a.join(',')).join(' ')+'"/>'+
    coords.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"><title>'+e(series[i].date+' · '+fmt(series[i][k],code))+'</title></circle>').join('');
  };
  return '<svg class="pat-curve" viewBox="0 0 320 96" role="img" aria-label="Évolution entre les relevés"><path d="M5 10H315 M5 48H315 M5 85H315" fill="none" stroke="currentColor" opacity=".14"/>'+
   drawLine('a',compare?'#32af8c':'#91e6bd')+(compare?drawLine('b','#dca051'):'')+'</svg>'+
   '<div class="pat-between"><small>'+e(series[0].date)+'</small><small>'+e(series.at(-1).date)+'</small></div>';
 }
 function plotHistory(d,rows){
  const key=d.viewer,other=key==='la'?'partner':'la';
  const all=(d.board.points||[]).filter(x=>E.dateValid(x.date)&&x.date<d.day);
  if(d.total!==null&&rows.length)all.push(dailyPoint(d,rows));
  const compare=showPartner&&d.scopeId==='couple',cutoff=range==='all'?0:Date.parse(d.day)-Number(range)*86400000;
  const series=all.filter(x=>Date.parse(x.date)>=cutoff).map(x=>({date:x.date,
   a:convert(compare?x[key]:x.cad,unit,x.rate),b:convert(x[other],unit,x.rate)}))
   .filter(x=>x.a!==null&&(!compare||x.b!==null));
  let html=series.length>1?curve(series,unit,compare):'<p class="pat-invite">'+
    (!rows.length?'Ajoute ton premier compte pour démarrer.':d.total===null?'Complète les comptes signalés pour suivre le total.':
     'Deux dates sont nécessaires pour tracer l’évolution.')+'</p>';
  if(all.length>=2)html+='<div class="pat-choices">'+[['30','1 mois'],['90','3 mois'],['365','1 an'],['all','Tout']].map(([val,label])=>
   '<button type="button" data-range="'+val+'" aria-pressed="'+(range===val)+'">'+label+'</button>').join('')+'</div>';
  if(d.scopeId==='couple'){
   const point=dailyPoint(d,rows);
   html+='<button type="button" id="patCompare" aria-pressed="'+compare+'">'+
    (compare?'Afficher le total':'Comparer nos évolutions')+' ›</button>';
   if(compare)html+='<div class="pat-between"><span>● Moi '+short(convert(point[key],unit,point.rate),unit)+
    '</span><span>● Partenaire '+short(convert(point[other],unit,point.rate),unit)+'</span></div>';
  }
  return html;
 }
 function allocation(groups,total){
  if(!(total>0))return '';
  let offset=0;
  return '<div class="pat-bar" aria-hidden="true">'+groups.map((g,i)=>{
   const width=Math.max(0,g.sum||0)*100/total;offset+=width;
   return '<i style="width:'+width+'%;background:'+patColors[i%patColors.length]+'"></i>';
  }).join('')+'</div>';
 }
 function patDialog(title,body){
  host.openSheet(title,'<div class="w201 pat-dialog">'+body+'<p id="patError" role="alert" class="w201-error"></p></div>');
 }
 function goalMetric(d,rows,goal){
  const rate=boardFx(d);
  if(goal.kind==='net')return convert(d.total,goal.code,rate);
  if(goal.kind==='reserve')return convert(sumRows(rows.filter(x=>x.icon==='savings')),goal.code,rate);
  const entries=d.ports.filter(({a})=>!nonFinancial(a)&&a.currency===goal.code&&a.investments201&&!isStatement(a)&&a.type!=='Assurance-vie'&&!isLegacy(a));
  let n=0;
  for(const {a} of entries){
   let r;
   try{r=E.report(load(a),d.day);}catch{return null;}
   n+=goal.kind==='dividends'?r.annualDividends:r.annualDeposits;
  }
  return n;
 }
 const goalNames={net:'Patrimoine net',reserve:'Épargne de précaution',deposits:'Versements de l’année',dividends:'Dividendes de l’année'};
 function goalsView(d,rows){
  return Object.entries(goalNames).map(([kind,title])=>{
   const goal=d.board.goals?.[kind];
   if(!goal||!(goal.target>0))return '';
   const n=goalMetric(d,rows,{kind,code:goal.code});
   return '<div class="pat-goal"><div class="pat-between"><b>'+title+'</b><span>'+pct(n===null?null:100*n/goal.target)+'</span></div>'+
    (n===null?'':'<progress max="'+goal.target+'" value="'+Math.max(0,n)+'"></progress>')+
    '<small>'+short(n,goal.code)+' sur '+short(goal.target,goal.code)+' '+goal.code+'</small></div>';
  }).join('');
 }
 function commitBoard(d,button,fn){
  button.disabled=true;
  const status=document.querySelector('#patError');
  d.save(fn).then(()=>{if(button.isConnected)patDialog('Patrimoine','<p>Enregistrement effectué.</p>');})
   .catch(ex=>{status.textContent=ex.message;button.disabled=false;});
 }
 function goalDialog(d){
  patDialog('Mes objectifs','<p>Objectifs de la vue '+(d.scopeId==='couple'?'Couple':'Moi')+'. Les versements et dividendes sont ceux du journal de titres dans la devise choisie. La réserve correspond aux comptes d’épargne liés.</p>'+
   '<form id="patGoals">'+Object.entries(goalNames).map(([kind,name])=>{
    const g=d.board.goals?.[kind];
    return '<div class="pat-fields">'+fld(name,kind,amountInput(g?.target),'text','inputmode="decimal" placeholder="Non défini"')+
     '<select name="'+kind+'Code" aria-label="Devise · '+e(name)+'">'+['CAD','EUR'].map(c=>'<option '+(c===(g?.code||unit)?'selected':'')+'>'+c+'</option>').join('')+'</select></div>';
   }).join('')+'<p>Vide un montant pour retirer cet objectif. Les objectifs et les points enregistrés sont visibles dans l’espace du ménage.</p><button class="w201-btn primary">Enregistrer</button></form>');
  document.querySelector('#patGoals').onsubmit=event=>{
   event.preventDefault();
   try{
    const f=new FormData(event.target),goals={};
    for(const k of Object.keys(goalNames))if(f.get(k)){
     const target=E.cents(f.get(k));if(!target)throw Error('Montant positif requis.');
     goals[k]={target,code:f.get(k+'Code')};
    }
    commitBoard(d,event.target.querySelector('button'),old=>({...old,goals}));
   }catch(ex){document.querySelector('#patError').textContent=ex.message;}
  };
 }
 function projectDialog(d,rows){
  const invest=rows.filter(x=>!x.bank&&!nonFinancial(x.a));
  const base=invest.length?convert(sumRows(invest),unit,boardFx(d)):null;
  patDialog('Simuler mon épargne','<p>Placements et épargne, hors biens, dettes et comptes courants. Tu peux modifier le capital de départ pour cette simulation.</p>'+
   '<form id="patProjection">'+fld('Capital de départ ('+unit+')','capital',amountInput(base),'text','inputmode="decimal"')+
   fld('Versement en fin de mois ('+unit+')','monthly','0','text','inputmode="decimal"')+
   fld('Rendement annuel supposé (%)','yield','0','number','min="-99" max="100" step="0.1"')+
   '<div id="patResult" aria-live="polite"></div></form><p>Hypothèses constantes, capitalisation mensuelle, hors fiscalité et inflation. Ces scénarios ne constituent pas une prévision.</p>');
  const form=document.querySelector('#patProjection'),out=document.querySelector('#patResult');
  form.onsubmit=ev=>ev.preventDefault();
  form.oninput=()=>{
   try{
    const data=new FormData(form),start=E.cents(data.get('capital')),monthly=E.cents(data.get('monthly'));
    const rate=parseFloat(data.get('yield')),years=[5,10,20],values=years.map(y=>E.project(start,monthly,rate,y));
    out.innerHTML=years.map((y,i)=>pair('Dans '+y+' ans',fmt(values[i],unit))+
     '<progress max="'+Math.max(1,...values)+'" value="'+values[i]+'"></progress>'+
     '<small>Dont résultat simulé '+fmt(values[i]-start-12*y*monthly,unit)+'</small>').join('');
   }catch{out.textContent='Renseigne les trois hypothèses.';}
  };form.oninput();
 }
 function historyDialog(d,rows){
  const point=dailyPoint(d,rows),dates=d.board.points||[];
  patDialog('Historique du patrimoine','<p>Chaque point conserve le total net et le taux EUR/CAD du jour dans la vue choisie. Les points du couple conservent aussi les deux parts. Aucun montant passé n’est extrapolé.</p>'+
   (d.total!==null&&rows.length?'<button type="button" id="patSavePoint" class="w201-btn primary">'+
   (dates.some(x=>x.date===d.day)?'Actualiser':'Enregistrer')+' le '+e(d.day)+' · '+fmt(d.total,'CAD')+'</button>':'<p>Un patrimoine complet est nécessaire pour ajouter un point.</p>')+
   dates.slice().reverse().map(x=>pair(x.date,fmt(convert(x.cad,unit,x.rate),unit))).join(''));
  const button=document.querySelector('#patSavePoint');
  if(button)button.onclick=()=>commitBoard(d,button,old=>({...old,points:[...(old.points||[]).filter(x=>x.date!==d.day),point].sort((x,y)=>x.date.localeCompare(y.date))}));
 }
 // All entry points address the same account. Only the existing editors write data.
 function entryKind(row){
  const a=row.a;
  if(row.bank)return ['bank',row.icon==='debt'?'Rapprocher la carte':'Rapprocher le solde'];
  if(a.savingsTracking==='linked')return ['savings','Solde de référence'];
  if(row.legacy||['CELI','Épargne','Livret','Savings'].includes(a.type))return ['legacy','Ajouter une opération'];
  if(isStatement(a))return ['statement',a.productKind==='debt'?'Capital restant dû':a.productKind==='property'?'Estimer le bien':'Actualiser le relevé'];
  if(a.type==='Assurance-vie')return ['insurance','Fonds en euros et unités de compte'];
  return a.investments201?.openingCashConfirmed?['new-operation','Achat, vente, versement, dividende…']:['cash','Date de départ et espèces'];
 }
 function enterRow(d,row){
  const a=row.a;
  if(!a||a.owner!==d.viewer||a.archived)return;
  const [kind]=entryKind(row);
  if(kind==='bank')return d.enterBank(a);
  if(kind==='savings')return d.enterSavings(a);
  if(kind==='legacy')return d.enterLegacy(a);
  open(a.id,kind);
 }
 function chooseRows(d,items,title,manual=false){
  const list=manual?items.filter(x=>x.a.owner===d.viewer):items;
  const empty=manual?'Ajoute un compte à ton nom pour commencer.':'Vérifie le solde des cartes dans tes comptes bancaires.';
  const grouped=!manual&&list.length>1&&title!=='Comptes à vérifier';
  const total=grouped?convert(sumRows(list),unit,boardFx(d)):null;
  const groupHeader=grouped?'<div class="wd-banner"><small>'+list.length+' comptes · '+e(unit)+'</small><strong>'+
   (total===null?'À vérifier':e(fmt(total,unit)))+'</strong><span>Choisis un compte pour ouvrir sa fiche.</span></div>':'';
  const lines=list.map((row,i)=>{
   const a=row.a,amount=convert(row.value,unit,boardFx(d));
   const subtitle=manual?entryKind(row)[1]:(a.owner===d.viewer?'Moi':'Partenaire')+' · '+row.label;
   return '<button type="button" class="pat-choice" data-open-row="'+i+'"><i>'+patIcon(row.icon)+'</i>'+
    '<span><b>'+e(a.name||row.label)+'</b><small>'+e(subtitle)+' · '+e(a.currency||'CAD')+'</small></span>'+
    (manual?'':'<strong>'+(row.value===null?'À vérifier':fmt(amount,unit))+'</strong>')+'<em aria-hidden="true">›</em></button>';
  }).join('');
  patDialog(title,groupHeader+(lines||'<p>'+empty+'</p>')+(manual?'<button type="button" id="patNew" class="w201-btn soft">+ Ajouter un compte</button>':''));
  document.querySelectorAll('[data-open-row]').forEach(el=>el.onclick=()=>{
   const row=list[Number(el.dataset.openRow)];
   if(manual)enterRow(d,row);else if(row.bank)d.openBank(row.a);else d.openAccount(row.a);
  });
  const add=document.getElementById('patNew');if(add)add.onclick=d.add;
 }
 function importCapture(id=''){
  try{
   if(!root.TracePortfolioCapture?.open)throw Error('Indisponible');
   root.TracePortfolioCapture.open(id);
  }catch{patDialog('Capture indisponible','<p>Actualise TRACE et vérifie que le portefeuille est toujours disponible.</p>');}
 }
 function accountFooter(a){
  return '<div class="w201-footer">'+(host.close?btn('‹ Patrimoine','back-board','','link'):btn('‹ Mes portefeuilles','home','','link'))+
   (own(a)&&host.manage?btn('Gérer le compte','manage','','link'):'')+'</div>';
 }
 function paint(d){
  const find=id=>document.getElementById(id),box=find('patOverview');
  if(!box)return;
  const rows=boardRows(d),rate=boardFx(d),cash=n=>short(convert(n,unit,rate),unit);
  const groups=[...new Set(rows.map(x=>x.label))].map(label=>{
   const items=rows.filter(x=>x.label===label);
   return {label,items,icon:items[0].icon,sum:sumRows(items)};
  }).sort((a,b)=>(b.sum??-Infinity)-(a.sum??-Infinity));
  const gross=groups.reduce((n,g)=>n+Math.max(0,g.sum||0),0);
  const full=d.total!==null&&rows.length>0,valid=unit==='CAD'||rate!==null;
  find('wealthTotal').textContent=full&&valid?cash(d.total):'—';
  find('wealthNetState').textContent=!valid?'Taux indisponible':!rows.length?'À démarrer':full?'Estimation '+unit:'À vérifier';
  find('wealthSub').textContent=!valid?'Conversion EUR suspendue. Les montants natifs restent disponibles.':
   !rows.length?'Vue '+(d.scopeId==='couple'?'du couple':'personnelle'):
   full?(rate?'1 € ≈ '+rate.toLocaleString('fr-FR',{maximumFractionDigits:5})+' $ CA · '+e(d.fx.date):'Montants en dollars canadiens'):
    'Total en attente de vérification';
  const picker=find('patUnit');
  picker.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(unit===b.dataset.unit)));
  picker.onclick=ev=>{if(ev.target.dataset.unit){unit=ev.target.dataset.unit;paint(d);}};
  const hist=find('patHistory');hist.innerHTML=plotHistory(d,rows);
  hist.onclick=ev=>{if(ev.target.dataset.range){range=ev.target.dataset.range;paint(d);}
   else if(ev.target.id==='patCompare'){showPartner=!showPartner;paint(d);}};
  const review=find('wealthReviewAction');
  if(review)review.onclick=()=>chooseRows(d,rows.filter(x=>x.value===null),'Comptes à vérifier');
  const goals=goalsView(d,rows);
  box.innerHTML='<div class="pat-entry" role="group" aria-label="Mettre à jour mon patrimoine">'+
   '<button type="button" data-action="capture">'+patIcon('capture')+'Importer une capture</button>'+
   '<button type="button" data-action="manual">'+patIcon('pen')+'Saisir</button></div>'+
   '<div class="pat-between pat-title"><h2>'+(d.scopeId==='couple'?'Nos comptes':'Mes comptes')+'</h2><button data-action="add">+ Compte</button></div>'+
   (!rows.length?'<p class="pat-invite-empty">Commence par ajouter un placement, un livret, un bien ou un emprunt.</p>':'')+
   (full&&valid?allocation(groups,gross):'')+
   '<div class="pat-grid">'+groups.map((g,i)=>{
    const percent=full&&gross>0&&g.sum>0?Math.round(100*g.sum/gross):null;
    return '<button type="button" data-group="'+i+'" style="--accent:'+patColors[i%patColors.length]+'">'+
     '<span class="pat-between"><i>'+patIcon(g.icon)+'</i><small>'+(percent!==null?percent+' %':'')+' ›</small></span>'+
     '<span>'+e(g.label)+'</span><strong>'+(g.sum===null?'À vérifier':cash(g.sum))+'</strong>'+
     '<small>'+g.items.length+(g.items.length>1?' comptes':' compte')+'</small></button>';
   }).join('')+'</div>'+
   (full&&gross>0?'<small>Poids des catégories positives, hors dettes.</small>':'')+
   '<div class="pat-tools"><button data-action="balance">Bilan annuel</button><button data-action="history">Historique</button>'+
   '<button data-action="goals">Objectifs</button><button data-action="project">Projection</button></div>'+goals;
  box.onclick=ev=>{
   const b=ev.target.closest('button');if(!b)return;
   const action=b.dataset.action;
   if(action==='add')return d.add();
   if(action==='history')return historyDialog(d,rows);
   if(action==='goals')return goalDialog(d);
   if(action==='project')return projectDialog(d,rows);
   if(action==='balance')return openBalance();
   if(action==='capture')return importCapture();
   if(action==='manual')return chooseRows(d,rows,'Saisir des données',true);
   const g=groups[Number(b.dataset.group)];if(!g)return;
   if(g.items.length===1){
    const row=g.items[0];return row.bank?d.openBank(row.a):d.openAccount(row.a);
   }
   chooseRows(d,g.items,g.label);
  };
 }
 // Key lives only in this page. No broker tokens, balances or quantities leave TRACE.
 let priceSession=null,priceTimer=null;
 function stopPrices(){
  if(priceTimer)clearInterval(priceTimer);
  priceTimer=null;
  priceSession?.controller.abort();
  priceSession=null;
 }
 function eligibleTitles(){
  const list=[];
  for(const a of accounts().filter(a=>own(a)&&!isLegacy(a)&&!isStatement(a)&&a.type!=='Assurance-vie')){
   const p=load(a);
   for(const s of E.evaluate(p).positions)if(s.strategy?.listing)list.push({a,s});
  }
  return list;
 }
 async function runPrices(){
  const session=priceSession;
  if(!session||session.busy||document.hidden)return;
  const active=()=>priceSession===session&&host.context().active&&host.context().identity===session.identity;
  if(!active()){stopPrices();return;}
  if(session.date===today())return;
  session.busy=true;session.date=today();
  let n=0,count=0;
  try{
   const cache=new Map(),entries=eligibleTitles();
   for(const {a,s} of entries){
    if(!active())break;
    const listing=s.strategy.listing;
    if(!/^[A-Z0-9_-]{1,20}\.[A-Z0-9]{2,10}$/.test(listing)||cache.has(listing))continue;
    if(cache.size>=20)break;
    cache.set(listing,[]);
    const [ticker,exchange]=listing.split('.');
    try{
     const args=new URLSearchParams({exchange,fmt:'json',api_token:session.token});
     const res=await root.fetch('https://eodhd.com/api/search/'+encodeURIComponent(ticker)+'?'+args,
      {cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:session.controller.signal});
     if([401,403,429].includes(res.status))throw Error('Clé, accès ou quota à vérifier.');
     if(res.ok)cache.set(listing,await res.json());
    }catch(ex){if(ex.message==='Clé, accès ou quota à vérifier.')throw ex;}
   }
   for(const id of new Set(entries.map(x=>x.a.id))){
    if(!active())break;
    const a=accounts().find(x=>x.id===id);
    if(!a||!own(a)||isLegacy(a))continue;
    let p=load(a),changed=0;
    for(const s of E.evaluate(p).positions){
     const q=E.closing(cache.get(s.strategy?.listing),s,p.currency,today());
     if(!q||q.date<p.openingDate||q.date<=(p.brokerVerification?.date||''))continue;
     p=E.setQuote(p,s.id,q);changed++;
    }
    if(changed&&active()){await save(a,p);n+=changed;}
   }
   count=entries.length;
   session.status=n+' cours mis à jour sur '+count+'. Les autres cours sont déjà à jour, indisponibles ou à vérifier.';
  }catch(ex){session.status=ex.message==='Clé, accès ou quota à vérifier.'?ex.message:'Actualisation interrompue. Vérifie la synchronisation et les codes.';}
  finally{
   session.busy=false;
   const message=document.getElementById('patPriceStatus');
   if(message&&active())message.textContent=session.status;
  }
 }
 function priceDialog(){
  const entries=eligibleTitles(),session=priceSession;
  patDialog('Cours de clôture','<p>Dans la fiche de chaque titre, ouvre « Classification et stratégie », puis « Modifier la stratégie et les cours ». Indique le code EODHD exact avec sa place. Vérifie la devise et l’ISIN si disponible.</p>'+
   entries.map(({a,s})=>pair(s.name,s.strategy.listing+' · '+a.currency)).join('')+
   (!entries.length?'<p>Aucun de tes titres n’a encore de code.</p>':'')+
   '<p>Une actualisation par jour tant que cette page reste ouverte, dans la limite de 20 codes. Seuls les codes et ta clé personnelle sont transmis à EODHD. La clé est oubliée au rechargement. Les cours plus récents sont enregistrés dans tes comptes et restent modifiables.</p>'+
   '<p id="patPriceStatus" role="status">'+e(session?.busy?'Actualisation…':session?.status||'')+'</p>'+
   (session?'<button type="button" id="patStop" class="w201-btn">Désactiver et oublier la clé</button>':
    entries.length?fld('Clé personnelle EODHD','patKey','','password','autocomplete="off" autocapitalize="none" maxlength="120"')+
    '<button type="button" id="patStart" class="w201-btn primary">Activer pour cette session</button>':''));
  const start=document.getElementById('patStart'),stop=document.getElementById('patStop');
  if(stop)stop.onclick=()=>{stopPrices();priceDialog();};
  if(start)start.onclick=()=>{
   const node=document.querySelector('[name="patKey"]'),token=node.value.trim(),identity=context().identity;
   if(!token||!identity){document.getElementById('patError').textContent='Clé et session active requises.';return;}
   node.value='';
   priceSession={identity,token,controller:new AbortController()};
   priceTimer=setInterval(runPrices,60000);runPrices();priceDialog();
  };
 }
 function accountCharts(p,r,asOf){
  const cur=p.currency,points=new Map();
  for(const snap of p.snapshots||[]){
   if(snap.date>asOf||snap.date<p.openingDate||!Number.isSafeInteger(snap.valueCents))continue;
   const past=E.report(p,snap.date);
   if(past.net!==null)points.set(snap.date,{date:snap.date,a:snap.valueCents,b:past.net});
  }
  if(r.net!==null&&r.value!==null&&!points.has(asOf))points.set(asOf,{date:asOf,a:r.value,b:r.net});
  const series=[...points.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const peak=Math.max(1,...r.months.map(x=>x.dividends));
  const lines=r.end.lines.filter(x=>x.profitCents!==null).sort((a,b)=>b.profitCents-a.profitCents);
  const max=lines.reduce((m,l)=>Math.max(m,Math.abs(l.profitCents)),1);
  return '<div class="wr-block"><h3>Valeur et versements nets</h3><div class="pat-key">● Valeur <span>● Cumul versé</span></div>'+
   (series.length>1?curve(series,cur,true):'<p>Ajoute deux relevés datés et renseigne les apports initiaux pour comparer les courbes.</p>')+
   '<h4>Dividendes reçus · '+e(asOf.slice(0,4))+'</h4><div class="pat-months">'+
   r.months.map((m,i)=>'<span title="'+e(monthLabels[i]+' '+fmt(m.dividends,cur))+'"><i style="height:'+(65*m.dividends/peak)+'px"></i>'+monthLabels[i][0]+'</span>').join('')+'</div>'+
   pair('Total annuel',fmt(r.annualDividends,cur))+
   (lines.length?'<h4>Gains cumulés par titre</h4>'+lines.map(l=>pair(l.name,fmt(l.profitCents,cur))+
    '<div class="pat-signed"><i style="width:'+(50*Math.abs(l.profitCents)/max)+'%;'+(l.profitCents<0?'right:50%;background:#ad5253':'left:50%')+'"></i></div>').join(''):'')+'</div>';
 }
 function openBalance(){accountId='';selected='';error='';handle('balance','');}
 return Object.freeze({connect,open,openBalance,paint,boardRows,boardFx,stopPrices,blank,load,capturedType,ucBreakdown,reconcile,insuranceSummary,productionSummary,evaluateStrict,dashboardSummary,portfolioOverview,netWorthBridge});
});
