/* TRACE 5.20 — multi-day capture inbox. Drafts never affect balances until approved. */
(()=>{'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const money=n=>new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'}).format(Number(n||0));
const dayLabel=s=>new Intl.DateTimeFormat('fr-CA',{day:'numeric',month:'long',year:'numeric'}).format(new Date(s+'T12:00:00'));
let account='',busy=false,failedCaptures=[],manualImageUrl='';
const bridge=()=>window.TraceBankBridge;
function node(){return $('#traceSmartOverlay');}
function show(title,content){
 const root=node();if(!root)return;
 root.classList.remove('hidden');root.innerHTML='<div class="trace-smart-scrim" data-smart-close></div>'+
 '<section class="trace-smart-sheet" role="dialog" aria-modal="true" aria-labelledby="smartTitle">'+
 '<div class="trace-smart-bar"></div><div class="trace-smart-top"><div><span class="trace-kicker">TRACE · CAPTURES</span><h2 id="smartTitle">'+esc(title)+'</h2></div>'+
 '<button class="trace-smart-close" id="smartClose" type="button" aria-label="Fermer">×</button></div>'+
 '<div class="trace-smart-content" id="smartContent">'+content+'</div></section>';
 $('#smartClose').onclick=()=>{if(!busy)close();};
 root.querySelector('[data-smart-close]').onclick=()=>{if(!busy)close();};
}
function releaseManualImage(){
 if(manualImageUrl){try{URL.revokeObjectURL(manualImageUrl);}catch(_){}manualImageUrl='';}
}
function close(){window.TraceHomeReview?.refresh?.();releaseManualImage();node()?.classList.add('hidden');node().innerHTML='';window.TraceImportCalendar?.render?.();}
function proposedType(row,accountId=account){
 const a=bridge().accounts().find(z=>z.id===accountId);
 const name=String(row.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(a?.type==='card'){
  if(row.bankDirection==='out'&&window.TraceImportGuide.genericCardPaymentLabel(name))return'expense';
  return window.TraceImportGuide.suggest('card',row.type,name)||'unknown';
 }
 if(a?.type==='checking'&&window.TraceImportGuide.scenario?.(name))return 'unknown';
 if(a?.type==='checking'&&/paiement.{0,100}(?:mastercard|visa|carte de credit|odyssee|world elite)|(?:mastercard|visa).{0,80}paiement/.test(name))return'transfer';
 if(/virement|interac|transfert|remboursement|versement/.test(name))return'unknown';
 if(/salaire|payroll|paie\s|depot direct/.test(name))return'income';
 return window.TraceImportGuide.suggest(a?.type||'checking',row.type,name)||'unknown';
}
function pending(){return bridge()?.smartDrafts?.(account)||[];}
function dateBuckets(){
 const result={};
 for(const d of pending()){const key=d.date||'';(result[key]??=[]).push(d);}
 return result;
}
function outcome(summary){
 releaseManualImage();
 const buckets=dateBuckets(),keys=Object.keys(buckets).sort((a,b)=>a.localeCompare(b)),unknown=buckets['']?.length||0;
 const failed=failedCaptures.map((v,i)=>({...v,index:i})).filter(x=>x.accountId===account);
 show('Opérations à examiner',
  '<div class="trace-smart-intro"><span class="trace-kicker">COMPTE SÉLECTIONNÉ</span><b>'+
   esc(bridge().accounts().find(x=>x.id===account)?.name||'Compte bancaire')+'</b>'+
   '<p>'+esc(summary)+'</p></div>'+
  (failed.length?'<section class="trace-smart-failures" role="alert" aria-label="Captures non analysées">'+
   '<h3>'+failed.length+' capture(s) à reprendre</h3><p>Les images sont encore disponibles ici, sans avoir été effacées. Aucune dépense n’a été confirmée automatiquement.</p>'+
   failed.map(item=>'<article class="trace-smart-failure" style="margin:12px 0;padding:14px;border:1px solid #b6c9c1;border-radius:14px">'+
    '<strong>'+esc(item.file.name||'Capture')+'</strong><p style="overflow-wrap:anywhere">'+esc(item.message)+'</p>'+
    '<button type="button" class="secondary" data-smart-retry="'+item.index+'">Réessayer la lecture</button> '+
    '<button type="button" class="secondary" data-smart-manual="'+item.index+'">Saisir depuis cette image</button>'+
    '</article>').join('')+'</section>':'')+
  '<div class="trace-smart-buckets">'+keys.map(key=>
   '<button type="button" class="trace-smart-bucket" data-smart-day="'+esc(key)+'">'+
    '<span><strong>'+esc(key?dayLabel(key):'Date à identifier')+'</strong><small>'+
      buckets[key].length+' opération(s) à vérifier</small></span><span class="trace-smart-bucket-arrow">›</span></button>').join('')+
  (keys.length?'':'<p class="trace-smart-empty">'+(failed.length?'Aucune ligne enregistrée par les captures échouées. Consulte les erreurs et réessaie ci-dessus.':'Aucune opération en attente pour ce compte.')+'</p>')+'</div>'+
  (unknown?'<div class="trace-smart-alert">'+unknown+' ligne(s) sans date à attribuer avant confirmation.</div>':'')+
  (keys.length?'<button type="button" class="primary full" id="tq-start">Revoir les cartes</button>':'')+
  '<button type="button" class="secondary full" id="smartDone">Fermer</button>');
 if(keys.length&&$('#tq-start'))$('#tq-start').onclick=()=>review(account);
 $('#smartDone').onclick=close;
 node().querySelectorAll('[data-smart-day]').forEach(b=>b.onclick=()=>openDay(account,b.dataset.smartDay));
 node().querySelectorAll('[data-smart-retry]').forEach(b=>b.onclick=()=>{
  const index=Number(b.dataset.smartRetry),item=failedCaptures[index];
  if(!item||busy)return;
  failedCaptures.splice(index,1);
  void loadFiles([item.file]);
 });
 node().querySelectorAll('[data-smart-manual]').forEach(b=>b.onclick=()=>openManualCapture(Number(b.dataset.smartManual)));
}
function openManualCapture(index){
 if(busy)return;
 const item=failedCaptures[index];
 if(!item||item.accountId!==account)return;
 releaseManualImage();
 try{manualImageUrl=URL.createObjectURL(item.file);}catch(_){}
 const row=()=>'<div class="trace-manual-row" style="padding:12px 0;border-bottom:1px solid #d4dfd8">'+
  '<label class="label2">Date de l’opération<input class="input manual-date" type="date"></label>'+
  '<label class="label2">Commerçant ou libellé<input class="input manual-name" type="text" maxlength="85" placeholder="Ex. Restaurant" autocomplete="off"></label>'+
  '<label class="label2">Montant de la transaction<input class="input manual-amount" inputmode="decimal" type="text" placeholder="20,98"></label>'+
  '<label class="label2">Sens sur le relevé<select class="input manual-direction"><option value="out">Dépense / argent sorti</option><option value="in">Crédit / argent reçu</option></select></label></div>';
 show('Saisie depuis la capture',
  '<div class="trace-smart-intro"><b>'+esc(item.file.name||'Capture')+'</b><p>La lecture automatique a échoué : '+esc(item.message)+
  '. Vérifie chaque date et chaque montant à partir de la photo. Les opérations seront enregistrées <strong>en attente de validation</strong>, jamais directement dans ton solde.</p></div>'+
  (manualImageUrl?'<details open><summary>Voir la capture originale</summary><img alt="Capture bancaire locale à recopier" src="'+esc(manualImageUrl)+'" style="width:100%;height:auto;max-height:400px;object-fit:contain"></details>':'')+
  '<p class="trace-smart-alert">Ne saisis pas les achats « Autorisées non facturées » : ils ne sont pas encore comptabilisés. Importe-les lorsqu’ils apparaissent dans la liste facturée.</p>'+
  '<div id="manualCaptureRows">'+row()+'</div>'+
  '<button type="button" class="secondary full" id="manualAddRow">+ Ajouter une autre ligne</button>'+
  '<button type="button" class="primary full" id="manualStageRows">Enregistrer les lignes à vérifier</button>'+
  '<button type="button" class="secondary full" id="manualCancel">Retour aux captures</button>'+
  '<p id="manualCaptureError" role="alert"></p>');
 $('#manualAddRow').onclick=()=>$('#manualCaptureRows').insertAdjacentHTML('beforeend',row());
 $('#manualCancel').onclick=()=>outcome('Captures à vérifier');
 $('#manualStageRows').onclick=async()=>{
  if(busy)return;
  const rows=[];
  for(const el of node().querySelectorAll('.trace-manual-row')){
   const date=el.querySelector('.manual-date').value,name=el.querySelector('.manual-name').value.trim();
   const raw=el.querySelector('.manual-amount').value.trim().replace(',','.');
   const direction=el.querySelector('.manual-direction').value;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||name.length<2||
      !/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)||!(Number(raw)>0)){
    $('#manualCaptureError').textContent='Vérifie pour chaque ligne : date, nom et montant positif exact (2 décimales au maximum).';
    return;
   }
   rows.push({date,name,amount:Number(raw),suggestedAmount:Number(raw),bankDirection:direction,
    type:proposedType({name,bankDirection:direction},account),needsReview:false,needsDateReview:false,
    raw:'Saisie contrôlée depuis la capture'});
  }
  const btn=$('#manualStageRows');busy=true;btn.disabled=true;
  try{
   const saved=await bridge().smartStageRows(account,item.file.name,rows);
   busy=false;failedCaptures.splice(index,1);
   outcome(saved.added+' ligne(s) saisie(s), à vérifier et confirmer. '+(saved.matched||0)+' ligne(s) déjà présentes.');
  }catch(error){
   busy=false;btn.disabled=false;
   $('#manualCaptureError').textContent=String(error?.message||'Enregistrement impossible. Les champs restent disponibles.');
  }
 };
}
async function loadFiles(files){
 if(busy)return;
 const beforeIds=new Set(pending().map(x=>x.id)),batchIds=new Set();
 const batchAccount=account,bank=bridge().accounts().find(a=>a.id===batchAccount);
 if(!bank)return;
 busy=true;
 show('Lecture des captures','<div class="trace-smart-intro"><span class="trace-kicker">COMPTE CHOISI</span><b>'+esc(bank.name)+'</b><p>Chaque capture est traitée séparément. Aucune ligne n’est confirmée sans ton accord.</p></div>'+
 '<div class="trace-smart-progress" id="smartProgress">Préparation…</div><div id="smartLog" role="status"></div>');
 let added=0,recovered=0,matched=0,suppressed=0,failed=0,unbilled=0;
 for(let i=0;i<files.length;i++){
  const file=files[i],progress=$('#smartProgress'),log=$('#smartLog');
  progress.textContent='Capture '+(i+1)+' sur '+files.length+' · '+file.name;
  try{
   const data=await window.TraceBankDocuments.extract(file,msg=>{
    if($('#smartProgress'))$('#smartProgress').textContent='Capture '+(i+1)+'/'+files.length+' · '+msg;
   },{hintDate:bridge().month()+'-01'});
   const evidence=window.TraceBankDocuments?.sourceAccountHints?.(data.text||'')||{currency:'',kind:''};
   if(evidence.currency&&evidence.currency!==bank.currency)
    throw Error('Capture en '+evidence.currency+' : le compte choisi est en '+bank.currency+'.');
   if(evidence.kind&&evidence.kind!==bank.type)
    throw Error('Capture provenant apparemment '+(evidence.kind==='card'?'d’une carte de crédit':'d’un compte courant')+' : vérifie le compte choisi.');
   const parsed=Array.isArray(data.structuredCandidates)&&data.structuredCandidates.length?
    data.structuredCandidates:window.TraceBankDocuments.extractCandidates(data.text||'').candidates;
   const plain=String(data.text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
   const pendingHeading=/AUTORISEES?\s+NON\s+FACTUREES?\b/.test(plain);
   const postedHeading=/\bFACTUREES?\s+EN\s+(?:JANVIER|FEVRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AOUT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE)\b/.test(plain);
   const onlyPending=pendingHeading&&!postedHeading;
   const authorized=parsed.filter(row=>row.authorizationPending||onlyPending);
   const candidates=parsed.filter(row=>!row.authorizationPending&&!onlyPending);
   unbilled+=authorized.length;
   if(!candidates.length&&authorized.length){
    log.innerHTML+='<p class="trace-smart-log-ok">'+esc(file.name)+' : '+authorized.length+' autorisation(s) non facturée(s), non ajoutée(s) au solde. Réimporte les achats après facturation.</p>';
    continue;
   }
   const records=candidates.map(row=>({
    date:row.date||'',name:row.name||'',
    amount:row.needsReview?null:row.amount,
    suggestedAmount:Number(row.amount)>0?Number(row.amount):null,
    sourcePreview:row.sourcePreview||'',needsReview:Boolean(row.needsReview||row.ambiguous||data.quality?.reviewRequired||
     (pendingHeading&&postedHeading&&!data.structuredCandidates?.length)),
    needsDateReview:Boolean(row.needsDateReview),
    type:proposedType(row,batchAccount),
    bankDirection:['in','out'].includes(row.bankDirection)?row.bankDirection:'',
    raw:row.raw||''
   }));
   if(!records.length)throw Error('Aucune opération facturée identifiée. Le texte OCR est insuffisant.');
   const result=await bridge().smartStageRows(batchAccount,file.name,records);
   for(const id of result.draftIds||[])batchIds.add(id);
   added+=result.added;recovered+=Number(result.recovered)||0;matched+=Number(result.matched)||0;suppressed+=Number(result.suppressed)||0;
   failedCaptures=failedCaptures.filter(x=>!(x.accountId===batchAccount&&x.file===file));
   log.innerHTML+='<p class="trace-smart-log-ok">✓ '+esc(file.name)+' : '+result.added+' nouvelle(s), '+(result.matched||0)+' déjà préparée(s), '+(result.suppressed||0)+' exclue(s) conservée(s)</p>'+
    (data.quality?.reviewRequired?'<p class="trace-smart-log-error">Lecture à contrôler : '+esc(data.quality.warning||'les lignes textuelles et les montants OCR ne concordent pas toujours. Aucune confirmation automatique.')+'</p>':'');
  }catch(error){
   failed++;
   const message=String(error?.message||'Lecture impossible');
   failedCaptures.push({file,accountId:batchAccount,message});
   if(failedCaptures.length>20)failedCaptures.shift();
   log.innerHTML+='<p class="trace-smart-log-error">'+esc(file.name)+' : '+esc(message)+'</p>';
  }
 }
 busy=false;account=batchAccount;
 window.TraceHomeReview?.refresh?.();
 if(!failed&&!failedCaptures.some(x=>x.accountId===account)&&(added||matched||recovered)&&pending().length&&bridge().smartApproveDraft){
  const live=pending();
  const ids=live.filter(x=>batchIds.has(x.id)||!beforeIds.has(x.id)).map(x=>x.id);
  if(ids.length)return review(account,ids,unbilled?unbilled+' non facturée(s) exclue(s)':'');
 }
 outcome(added+' nouvelle(s) opération(s) pour '+bank.name+' · '+matched+' déjà reconnue(s)'+
  (suppressed?' · '+suppressed+' exclusion(s) respectée(s)':'')+
  (unbilled?' · '+unbilled+' autorisation(s) non facturée(s) exclue(s) du solde':'')+
  (failed?' · '+failed+' capture(s) à reprendre (détails ci-dessous)':'')+'.');
}
function start(id){
 if(busy)return;
 account=id;
 if(!bridge()?.accounts().some(a=>a.id===account))return;
 window.TraceImportCalendar?.closeDayAction?.();
 const input=$('#traceSmartFiles');if(!input)return;
 input.value='';input.click();
}
function options(items,value,placeholder){
 return (placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+
 items.map(i=>'<option value="'+esc(i.id)+'"'+(i.id===value?' selected':'')+'>'+esc(i.name)+'</option>').join('');
}
function typeName(t){
 return {expense:'Dépense',income:'Revenu',refund:'Retour de commerçant',card_payment:'Paiement de carte · hors budget',transfer:'Transfert · hors budget',
 savings_transfer:'Épargne / CELI',external_transfer:'Virement hors budget',external_refund:'Entrée hors budget',friend_reimbursement:'Remboursement de frais avancés',friend_payment_expense:'Frais avancés par un proche',friend_advance:'Argent prêté',friend_advance_return:'Argent rendu'}[t]||'À qualifier';
}
function rowForm(d,bank,accounts,known,expanded=false){
 const nativeCurrency=String(bank?.currency||'CAD').toUpperCase();
 const nativeMoney=value=>nativeCurrency==='CAD'?money(value):
  window.TraceInternational?.money?.(value,nativeCurrency)||String(value)+' '+nativeCurrency;
 const title=esc(d.name),
  amount=d.amount===null?(d.suggestedAmount?'À vérifier · '+nativeMoney(d.suggestedAmount):'À vérifier'):nativeMoney(d.amount),
  flag=d.needsAmountReview?'Montant incertain':known?'À confirmer':'Date à préciser';
 if(!known){
  return '<article class="trace-smart-draft trace-smart-undated" data-smart-id="'+esc(d.id)+'">'+
   '<div class="trace-smart-item-top"><span class="trace-kicker">'+flag+'</span><strong>'+esc(amount)+'</strong></div>'+
   '<strong class="trace-smart-item-name">'+title+'</strong>'+
   '<div class="trace-smart-assign"><label>Jour de cette opération<input class="input smart-date" type="date" value=""></label>'+
   '<button class="primary smart-approve" type="button">Attribuer la date</button></div>'+
   '<button class="trace-smart-ignore-link smart-ignore" type="button">Écarter cette ligne</button>'+
   '<div class="trace-smart-feedback" role="status"></div></article>';
 }
 const duplicates=bridge().smartDuplicateMatches?.(d.id)||[];
 const rawType=d.type||'unknown';
 const normalizedName=String(d.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const cardRepayment=bank.type==='checking'&&rawType==='transfer'&&
  /paiement.{0,100}(?:mastercard|visa|carte de credit|odyssee|world elite)|(?:mastercard|visa).{0,80}paiement/.test(normalizedName);
 const guided=window.TraceImportGuide,
  t=cardRepayment?'card_payment':
   bank.type==='card'&&d.bankDirection==='out'&&guided.genericCardPaymentLabel(d.name)?'expense':
   guided.suggest(bank.type,rawType,d.name),
  direction=d.bankDirection||(guided.scenario?.(d.name)?'':guided.direction(t||rawType,bank.type,d.name)),
  supported=guided.all(bank.type,direction),
  paymentEvidence=bank.type==='card'&&(t==='card_payment_received'||guided.cardStatementSettlementLabel(d.name));
 const suggestion=['expense','income','refund'].includes(t)?bridge().suggestImportCategory({
  accountId:bank.id,name:d.name,type:t,amountCAD:d.amount,categoryId:d.categoryId||''
 }):'';
 const suggestionCat=suggestion?bridge().importCategoryOptions(t).find(c=>c.id===suggestion):null;
 const M=window.TraceMovement,initialFamily=M.family(t),types=M.choices(initialFamily)
  .filter(k=>supported.includes(k.id)).map(k=>[k.id,k.label]);
 const recipients=bridge().importRecipients(),dest=accounts.filter(a=>a.id!==account),
  preferred=dest.find(a=>a.type==='card')||dest[0];
 const inspect=d.date&&d.amount?bridge().inspect([{date:d.date,name:d.name,amount:d.amount,type:t}],account)[0]:null;
 const match=inspect?.status==='already'?'Opération identique déjà présente':
  inspect?.status==='possible'?'Opération ressemblante déjà présente':null;
 const initialRisk=duplicates.length||['already','possible'].includes(inspect?.status);
 return '<article class="trace-smart-draft trace-smart-fold'+(expanded?' is-expanded':'')+(initialRisk?' is-duplicate':'')+'" data-bank-direction="'+esc(d.bankDirection||'')+'" data-smart-id="'+esc(d.id)+'">'+
  '<button class="trace-smart-toggle" type="button" aria-expanded="'+String(expanded)+'">'+
  '<span class="trace-smart-title-col"><span class="trace-kicker trace-review-state">'+(initialRisk?'DOUBLON À EXAMINER':esc(flag))+'</span>'+
  '<strong class="trace-smart-item-name">'+title+'</strong><small>'+esc(bank.name)+' · '+
   esc(paymentEvidence?'Paiement de carte à rapprocher':t?M.get(t)?.label||typeName(t):'Nature à identifier')+
   (suggestionCat?' · '+esc(suggestionCat.name)+' suggérée':'')+'</small></span>'+
  '<span class="trace-smart-title-right"><strong>'+esc(amount)+'</strong><i class="trace-smart-chevron">'+(expanded?'−':'+')+'</i></span></button>'+
  (duplicates.filter(x=>x.status==='pending').length?
   '<div class="trace-smart-dedup"><div class="trace-smart-dedup-lead"><strong>Présente sur plusieurs captures ?</strong>'+
   '<small>Vérifie qu’il s’agit bien du même mouvement. Même commerçant et montant ne prouvent pas toujours un doublon.</small></div>'+
   '<button type="button" class="trace-smart-keep-one">Garder cette ligne · Écarter '+
    duplicates.filter(x=>x.status==='pending').length+' copie(s)</button>'+
   '<div class="trace-smart-dedup-confirm" hidden><p>Les copies seront écartées, mais cette ligne restera à vérifier et à valider. Aucune dépense ne sera enregistrée maintenant.</p>'+
    '<label><input type="checkbox" class="trace-smart-dedup-checked"> J’ai comparé les captures : il s’agit bien du même mouvement bancaire.</label>'+
    '<div class="trace-smart-dedup-buttons"><button type="button" class="primary trace-smart-dedup-apply" disabled>Conserver une seule ligne</button>'+
    '<button type="button" class="secondary trace-smart-dedup-cancel">Annuler</button></div></div>'+
    '<div class="trace-smart-dedup-feedback" role="status"></div></div>':'')+
  '<div class="trace-smart-editor"'+(expanded?'':' hidden')+'>'+
  '<div class="trace-smart-risk-slot" aria-live="polite"></div>'+
  '<div class="trace-review-section-title"><span>01</span><div><strong>Vérifie la ligne</strong><small>Compare la ligne originale avec les informations reconnues.</small></div></div>'+
  (d.evidenceSource==='provided_bank_screenshot'?
    '<div class="trace-smart-bank-evidence"><strong>Montant repéré sur ton relevé fourni</strong>'+
    '<p>'+esc(d.suggestedAmount?nativeMoney(d.suggestedAmount):'À vérifier')+
    ' · Proposition non comptabilisée tant que tu ne confirmes pas.</p></div>':'')+
  (d.needsAmountReview&&d.sourcePreviewVersion!==2?
    '<div class="trace-smart-legacy-note"><strong>Ancien extrait incomplet</strong>'+
    '<p>Le montant n’avait pas été conservé. Réimporte la capture pour remplacer l’extrait et retrouver le prix, sans confirmer automatiquement le paiement.</p>'+
    '<button type="button" class="secondary trace-smart-retry-photo">Relire la capture</button></div>':'')+
  (d.sourcePreview&&d.sourcePreview.startsWith('data:image/jpeg;base64,')&&d.sourcePreview.length<105000?
   '<div class="trace-smart-proof"><span class="trace-kicker">'+
    (d.sourcePreviewVersion===2?'CAPTURE BANCAIRE · LIGNE D’ORIGINE':'EXTRAIT ANCIEN · PARTIEL')+'</span>'+
    '<button type="button" class="trace-smart-preview-btn" aria-label="Agrandir ou réduire l’extrait de la banque"><img loading="lazy" src="'+esc(d.sourcePreview)+'" alt="Extrait de la capture bancaire"></button>'+
    '<small>Touche l’extrait pour l’agrandir. Vérifie la date, le montant et le commerçant sans quitter TRACE.</small></div>':
   d.needsAmountReview?'<div class="trace-smart-proof-note">Réimporte la même capture pour retrouver son extrait ici, sans créer de nouvelle opération.</div>':'')+
  '<details class="trace-smart-origin-box"><summary>Compte source · '+esc(bank.name)+' <span>Modifier</span></summary>'+
   '<label class="trace-smart-field">Réattribuer à un autre compte<select class="input smart-origin">'+
   options(accounts,account)+'</select></label>'+
   '<button type="button" class="secondary smart-reassign" disabled>Déplacer vers ce compte</button>'+
   '<small>Cette correction déplace uniquement le brouillon, sans affecter tes soldes ni ton budget.</small></details>'+
  '<div class="trace-smart-grid"><label>Date<input class="input smart-date" type="date" value="'+esc(d.date)+'"></label>'+
  '<label>Montant sur le relevé ('+esc(bank.currency||'CAD')+')<input class="input smart-amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="'+esc(d.amount??d.suggestedAmount??'')+'"></label></div>'+
  '<div class="trace-intl-import"><div class="trace-smart-grid"><label>Devise d’achat<select class="input smart-purchase-currency">'+
   window.TraceInternational.currencies().map(c=>'<option value="'+c+'"'+(c===(d.purchaseCurrency||bank.currency||'CAD')?' selected':'')+'>'+c+'</option>').join('')+'</select></label>'+
   '<label>Montant de l’achat d’origine (optionnel)<input class="input smart-purchase-amount" type="number" step=".01" min=".01" value="'+esc(d.purchaseAmount||'')+'"></label></div>'+
   '<label class="trace-smart-field smart-fx-rate-wrap"'+((bank.currency||'CAD')==='CAD'?' hidden':'')+'>Taux · 1 '+esc(bank.currency||'CAD')+' en CAD (optionnel)'+
    '<input class="input smart-fx-rate" type="number" step="any" min=".000001" placeholder="Taux indicatif du jour"></label>'+
   '<p class="trace-intl-help">Le relevé est lu dans la devise du compte. À la validation, TRACE conserve le montant bancaire et le taux CAD historique, daté.</p></div>'+
  '<label class="trace-smart-field">Description<input class="input smart-name" maxlength="85" value="'+title+'"></label>'+
  '<div class="trace-review-section-title"><span>02</span><div><strong>Comprendre ce mouvement</strong>'+
  '<small>TRACE propose uniquement les choix compatibles avec ce compte.</small></div></div>'+
  '<div class="trace-smart-context"><strong>'+esc(bank.type==='card'?'Carte de crédit':'Compte courant')+
  '</strong><small>Source : '+esc(bank.name)+'</small></div>'+
  '<label class="trace-smart-field">L’argent entre ou sort ?<select class="input smart-direction">'+
  '<option value=""'+(!direction?' selected':'')+'>À préciser sur le relevé</option>'+
  '<option value="out"'+(direction==='out'?' selected':'')+'>'+esc(bank.type==='card'?'Achat / débit de carte':'Argent sorti · débit')+'</option>'+
  '<option value="in"'+(direction==='in'?' selected':'')+'>'+esc(bank.type==='card'?'Crédit / remboursement sur carte':'Argent reçu · crédit')+'</option></select></label>'+ 
  '<label class="trace-smart-field">Famille du mouvement<select class="input smart-family"><option value="">Choisir une famille</option>'+M.families.filter(f=>M.choices(f.id).some(k=>supported.includes(k.id))).map(f=>'<option value="'+f.id+'"'+(f.id===initialFamily?' selected':'')+'>'+esc(f.label)+'</option>').join('')+'</select></label>'+ 
  '<div class="trace-plain-guide smart-nature-guide"></div>'+
  '<details class="trace-nature-precise smart-nature-precise"><summary>Autre cas ? Choisir une nature précise</summary>'+
  '<label class="trace-smart-field">Nature précise<select class="input smart-type">'+window.TraceOperationUI.options(window.TraceOperationUI.kindsFor(bank.type,direction),t)+'</select></label></details>'+ 
  '<div class="trace-smart-nature-explain" role="status" aria-live="polite"></div>'+
  '<label class="trace-smart-field smart-pass-through-wrap hidden">Pour quelle personne ?<input class="input smart-pass-through-person" maxlength="45" value="'+esc(d.counterparty||'')+'" placeholder="Ex. Élise"></label>'+
  '<div class="smart-budget-fields"><div class="trace-smart-category-label"><span>Catégorie budgétaire</span>'+
  '<button type="button" class="trace-smart-add-category">+ Créer</button></div>'+
  '<select class="input smart-category" aria-label="Catégorie de l’opération"></select>'+
  '<label class="trace-smart-field">Pour qui ?<select class="input smart-who">'+options(recipients,recipients[0]?.id)+'</select></label>'+
  '<div class="trace-smart-grid smart-custom hidden"><label>Part amis ($)<input type="number" class="input smart-friends" min="0" step=".01" value="0"></label>'+
  '<label>Part partenaire ($)<input type="number" class="input smart-partner" min="0" step=".01" value="0"></label></div></div>'+
  '<div class="smart-transfer-fields hidden"><label class="trace-smart-field">Compte destinataire<select class="input smart-target">'+options(dest,preferred?.id||'','Choisir le compte')+'</select></label>'+
  '<label class="trace-smart-field smart-dest-foreign" hidden>Montant reçu sur le compte destinataire (devise du compte)'+
   '<input class="input smart-dest-bank-amount" type="number" step=".01" min=".01" inputmode="decimal"></label>'+
   '<p class="trace-card-payment-explainer hidden">Ton compte courant baisse et ta dette de carte diminue : ce n’est pas une nouvelle dépense dans ton budget.</p></div>'+
  '<div class="smart-savings-fields hidden"><label class="trace-smart-field">Vers quel CELI ?<select class="input smart-savings-target"><option value="">Choisir le CELI</option>'+
   (bridge().savingsAccounts?.()||[]).map(a=>'<option value="'+esc(a.id)+'"'+(d.investmentAccountId===a.id?' selected':'')+'>'+
   esc(a.name)+(a.ready?'':' · à configurer')+'</option>').join('')+'</select></label>'+
  '<div class="trace-smart-celi-impact" aria-live="polite">'+
 '<strong>Effet de ce virement après validation</strong>'+
 '<div class="trace-smart-celi-impact-line"><span>Compte courant · disponible</span><b class="trace-smart-celi-out" data-celi-out>À vérifier</b></div>'+
 '<div class="trace-smart-celi-impact-line"><span data-celi-target>CELI à sélectionner</span><b class="trace-smart-celi-in" data-celi-in>À vérifier</b></div>'+
 '<div class="trace-smart-celi-impact-line"><span>Dépenses du budget</span><b>0 $</b></div>'+
 '<div class="trace-smart-celi-impact-line"><span>Patrimoine net</span><b>0 $</b></div>'+
 '<p class="trace-smart-savings-explain">Ce mouvement ne crée aucune dépense ni aucun revenu de budget. Vérifie les comptes avant de confirmer.</p></div>'+
 '<small class="trace-smart-saving-note">Le CELI doit avoir un solde initial daté dans Patrimoine.</small></div>'+
   '<p class="empty-note trace-smart-friend-note hidden">Remboursement d’un proche : le solde bancaire augmente, pas les revenus ni les dépenses. Vérifie la part avancée aux amis sur l’achat initial.</p>'+ 
  '<div class="trace-smart-link-wrap hidden"><label class="trace-smart-field">Dépense avancée liée · facultatif<select class="input smart-related-expense"><option value="">Aucune dépense liée</option></select></label><small>Le lien aide au suivi des remboursements. Il ne déduit jamais une seconde fois la part de l’ami.</small></div>'+ 
  '<div class="trace-smart-card-match hidden"><strong>Rapprocher ce paiement de carte</strong>'+
   '<p>Si tu as déjà enregistré le débit sur ton compte courant, relie cette ligne au paiement existant : aucun nouveau débit, aucun nouveau revenu et aucune nouvelle dépense.</p>'+
   '<select class="input smart-card-match-target"><option value="">Choisir le paiement du compte courant</option></select>'+
   '<label class="trace-smart-confirm trace-smart-credit-check" hidden><input type="checkbox" class="smart-credit-confirm">'+
   ' J’ai vérifié sur ma capture que ce paiement est bien un crédit (+) sur la carte, et non un achat.</label>'+
   '<button type="button" class="secondary full smart-card-match-confirm">Associer les deux lignes sans nouvelle transaction</button>'+
   '<p class="trace-smart-card-match-help" role="status"></p></div>'+
  '<div class="trace-movement-preview" role="status" aria-live="polite"></div>'+
  '<div class="trace-review-section-title"><span>03</span><div><strong>Validation</strong><small>Rien n’est ajouté au budget sans ta confirmation.</small></div></div>'+
  (d.needsAmountReview?'<div class="trace-review-ocr-uncertain"><strong>Quel montant lis-tu sur la capture ?</strong>'+
   '<p>La lecture automatique n’est pas assez fiable. Compare le montant dans ce formulaire à celui de la capture, puis confirme ta vérification.</p>'+
   '<label class="trace-smart-confirm"><input type="checkbox" class="smart-amount-confirm"> J’ai vérifié ce montant sur la capture</label></div>':'')+
  ((bank.currency||'CAD').toUpperCase()!=='CAD'?
   '<div class="trace-intl-foreign-review" role="group"><p class="trace-intl-help">Compte en devise étrangère : seuls les achats ordinaires peuvent être confirmés individuellement avec un taux CAD historique daté. Les virements, paiements de carte et remboursements restent en attente.</p>'+
   '<label class="trace-smart-confirm"><input type="checkbox" class="smart-foreign-nature-confirm"> J’ai vérifié sur mon relevé : cet achat est distinct et ne correspond ni à un virement ni à un paiement de carte.</label></div>':'')+
  '<div class="trace-smart-actions"><button class="primary smart-approve" type="button">Confirmer l’opération</button><button class="secondary smart-ignore" type="button">Écarter</button></div>'+
  '<div class="trace-smart-feedback" role="status"></div></div></article>';
}

function updateSavingsImpact(el){
 const panel=el.querySelector('.trace-smart-celi-impact');
 if(!panel)return;
 const raw=el.querySelector('.smart-amount')?.value?.trim()||'',number=Number(raw);
 const recognized=raw!==''&&Number.isFinite(number)&&number>0;
 const formatted=recognized?money(Math.round(number*100)/100):'À vérifier';
 const withdrawing=el.querySelector('.smart-type')?.value==='savings_withdrawal';
 const explainer=panel.querySelector('.trace-smart-savings-explain');
 if(explainer)explainer.textContent=withdrawing?'Le retrait augmente le compte courant et diminue le CELI du même montant. Le budget ne change pas.':'Le versement diminue le compte courant et augmente le CELI du même montant. Le budget ne change pas.';
 panel.querySelector('[data-celi-out]').textContent=recognized?(withdrawing?'+':'−')+formatted:formatted;
 panel.querySelector('[data-celi-in]').textContent=recognized?(withdrawing?'−':'+')+formatted:formatted;
 const selected=el.querySelector('.smart-savings-target')?.value||'';
 panel.querySelector('[data-celi-target]').textContent=
  bridge().savingsAccounts?.().find(a=>a.id===selected)?.name||'CELI à sélectionner';
}
function applyApprovalConstraints(el){
 const btn=el.querySelector('.smart-approve'),bank=bridge().accounts().find(a=>a.id===account),
  guide=window.TraceImportGuide,type=el.querySelector('.smart-type')?.value,
  dir=el.querySelector('.smart-direction')?.value,name=el.querySelector('.smart-name')?.value;
 if(!btn)return;
 const cardMatch=bank?.type==='card'&&(type==='card_payment_received'||guide.cardStatementSettlementLabel(name)),
  def=window.TraceMovement?.get?.(type),
  valid=Boolean(def&&!def.legacyOnly&&type&&guide.allowed(type,bank?.type,dir)),
  duplicateCheck=el.querySelector('.smart-duplicate-confirm'),
  duplicateReviewed=!duplicateCheck||duplicateCheck.checked,
  foreign=(bank?.currency||'CAD').toUpperCase()!=='CAD',
  currentOwner=bridge().currentOwner?.(),
  // Reject a selected nature opposing the OCR bank debit/credit, including CAD.
  capturedDirection=el.dataset.bankDirection||'',
  expectedDirection=guide.direction?.(type,bank?.type,name)||'',
  directionConflict=['in','out'].includes(capturedDirection)&&
   capturedDirection!==expectedDirection,
  safeForeignPurchase=foreign&&type==='expense'&&!directionConflict&&
   !!bank?.owner&&!!currentOwner&&bank.owner===currentOwner&&typeof guide.safeForQuickApproval==='function'&&
   guide.safeForQuickApproval(bank.type,'expense',name),
  foreignReviewed=safeForeignPurchase&&!!el.querySelector('.smart-foreign-nature-confirm')?.checked,
  passThrough=['pass_through_reimbursement','pass_through_payout'].includes(type),
  recipientReady=!passThrough||!!el.querySelector('.smart-pass-through-person')?.value.trim();
 btn.disabled=btn.dataset.duplicateBlocked==='yes'||!duplicateReviewed||!valid||directionConflict||
  cardMatch||!recipientReady||(foreign&&!foreignReviewed);
 btn.textContent=btn.dataset.duplicateBlocked==='yes'?'Déjà comptabilisée':
  !duplicateReviewed?'Comparer les doublons avant de confirmer':
  directionConflict?'Sens bancaire incompatible · À vérifier':
  !recipientReady?'Précise à qui appartient cet argent':
  foreign?(safeForeignPurchase?'Confirmer cet achat étranger':'À vérifier · devise étrangère'):
  cardMatch?'Rapproche ce paiement pour éviter un doublon':'Confirmer l’opération';
}
function synchronizeRow(el){
 const bank=bridge().accounts().find(a=>a.id===account),guide=window.TraceImportGuide,dir=el.querySelector('.smart-direction').value,
 type=el.querySelector('.smart-type').value,def=window.TraceMovement.get(type),
 budget=Boolean(def&&def.budget!=='none');
 const good=Boolean(def&&!def.legacyOnly&&guide.allowed(type,bank?.type,dir));
 const explanation=el.querySelector('.trace-smart-nature-explain');
 if(explanation){
  const impact=def?.budget==='income'?'Compte comme revenu':def?.budget==='expense'?'Compte comme dépense':def?.budget==='refund'?'Diminue les dépenses':'Sans nouvelle dépense ni revenu';
  explanation.innerHTML=def?'<strong>'+esc(impact)+'</strong><span>'+esc(def.help||'')+'</span>':
   '<span>TRACE attend une nature précise avant de modifier le budget ou les soldes.</span>';
 }
 el.querySelector('.smart-approve').disabled=!good;
 window.TraceMovementQuestions?.mount?.(el.querySelector('.smart-nature-guide'),{
  accountType:bank?.type,direction:dir,name:el.querySelector('.smart-name').value,selected:type,
  allowed:window.TraceOperationUI.kindsFor(bank?.type,dir).map(k=>k.id),
  onChoose:kind=>{
   const select=el.querySelector('.smart-type');
   if(![...select.options].some(o=>o.value===kind))return;
   select.value=kind;
   select.dispatchEvent(new Event('change',{bubbles:true}));
  }
 });
 el.querySelector('.smart-pass-through-wrap').classList.toggle('hidden',!['pass_through_reimbursement','pass_through_payout'].includes(type));
 const notice=el.querySelector('.trace-smart-context small');
 if(notice)notice.textContent='Source : '+(bank?.name||'Compte bancaire')+(dir?' · '+(dir==='in'?'entrée':'sortie'):' · sens à confirmer');
 el.querySelector('.smart-budget-fields').classList.toggle('hidden',!budget);
 el.querySelector('.smart-transfer-fields').classList.toggle('hidden',!['transfer','card_payment'].includes(type));
 const destAccounts=(bridge().accounts()||[]).filter(a=>a.id!==account&&(type!=='card_payment'||a.type==='card'));
 const target=el.querySelector('.smart-target'),previousTarget=target.value;
 target.innerHTML=options(destAccounts,destAccounts.some(a=>a.id===previousTarget)?previousTarget:destAccounts[0]?.id||'','Choisir le compte');
 el.querySelector('.trace-card-payment-explainer').classList.toggle('hidden',type!=='card_payment');
 el.querySelector('.smart-savings-fields').classList.toggle('hidden',!['savings_transfer','savings_withdrawal'].includes(type));
  el.querySelector('.trace-smart-friend-note').classList.toggle('hidden',type!=='friend_reimbursement');
 const categories=budget?bridge().importCategoryOptions(def.budget==='income'?'income':def.type):[],
  previous=el.querySelector('.smart-category').value;
 const proposed=categories.some(x=>x.id===previous)?previous:bridge().suggestImportCategory({
  accountId:bank.id,name:el.querySelector('.smart-name').value,amountCAD:Number(el.querySelector('.smart-amount').value),type:def?.type||type
 });
 el.querySelector('.smart-category').innerHTML=options(categories,proposed,'Choisir une catégorie');
 el.querySelector('.smart-who').disabled=!def||def.budget==='income'||def.budget==='none';
 el.querySelector('.smart-custom').classList.toggle('hidden',!budget||def.budget==='income'||el.querySelector('.smart-who').value!=='custom');
 const linkWrap=el.querySelector('.trace-smart-link-wrap'),linkSelect=el.querySelector('.smart-related-expense');
 linkWrap.classList.toggle('hidden',type!=='friend_reimbursement');
 if(type==='friend_reimbursement'){
  const existing=linkSelect.value,amount=Number(el.querySelector('.smart-amount').value),
    date=el.querySelector('.smart-date').value;
  const choices=bridge().friendLinkCandidates?.(date,amount)||[];
  linkSelect.innerHTML='<option value="">Aucune dépense liée</option>'+choices.filter(c=>c.allowed).map(c=>
   '<option value="'+esc(c.id)+'">'+esc(c.label)+' · '+esc(c.date)+' · '+money(c.remaining)+' disponibles</option>').join('');
  if(choices.some(c=>c.id===existing&&c.allowed))linkSelect.value=existing;
 }
 const preview=el.querySelector('.trace-movement-preview');
 const foreignCurrency=String(bank?.currency||'CAD').toUpperCase();
 if(preview)preview.textContent=type==='card_payment_received'?
  'Crédit sur le relevé de carte · à rapprocher du paiement du compte courant. Après association : 0 $ de nouvelle dépense, 0 $ de nouveau revenu et aucune double écriture.':
  foreignCurrency!=='CAD'?
   'Montant du relevé : '+(el.querySelector('.smart-amount').value||'à vérifier')+' '+foreignCurrency+
   '. '+(type==='expense'?'Contre-valeur CAD calculée uniquement au taux historique daté lors de la confirmation.':
      'Revue internationale spécifique requise pour cette nature.')+
   ' Aucun impact budgétaire enregistré à ce stade.':
  def?bridge().movementPreview(type,Number(el.querySelector('.smart-amount').value),
  budget&&def.budget!=='income'?el.querySelector('.smart-who').value:bridge().currentOwner?.()||'la',
  Number(el.querySelector('.smart-friends').value||0),Number(el.querySelector('.smart-partner').value||0)):
  'Choisis la nature du mouvement pour voir son impact.';
 if(!good&&preview)preview.textContent=type?'Cette nature n’est pas compatible avec le compte et le sens sélectionnés.':'Choisis la nature du mouvement avant de confirmer.';
 const matchWrap=el.querySelector('.trace-smart-card-match');
 if(matchWrap&&bank?.type==='card'){
  const name=el.querySelector('.smart-name').value,date=el.querySelector('.smart-date').value,
   amount=Number(el.querySelector('.smart-amount').value),
   payment=type==='card_payment_received'||guide.cardStatementSettlementLabel(name),
   genericUnverified=type==='card_payment_received'&&guide.genericCardPaymentLabel(name)&&
    el.dataset.bankDirection!=='in',
   matches=payment?(bridge().smartCardPaymentMatches?.(account,date,amount)||[]):[];
  matchWrap.classList.toggle('hidden',!payment);
  const creditCheck=matchWrap.querySelector('.trace-smart-credit-check');
  if(creditCheck)creditCheck.hidden=!genericUnverified;
  if(payment){
   const choice=el.querySelector('.smart-card-match-target'),old=choice.value;
   choice.innerHTML='<option value="">Choisir un paiement correspondant</option>'+
    matches.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.date)+' · '+esc(x.sourceAccount)+' · '+money(x.amount)+'</option>').join('');
   if(matches.some(x=>x.id===old))choice.value=old;
   else if(matches.length===1)choice.value=matches[0].id;
   matchWrap.querySelector('.trace-smart-card-match-help').textContent=matches.length?
    matches.length===1?'Un paiement compatible trouvé. Vérifie le montant et la date, puis associe-le sans nouvelle transaction.':
    'Plusieurs paiements correspondent : choisis le bon en comparant les dates et les comptes.':
    'Aucun paiement compatible trouvé. Vérifie que la sortie est enregistrée sur le compte courant avec cette carte comme destinataire.';
  }
  if(payment){
   el.querySelector('.smart-approve').disabled=true;
   const n=el.querySelector('.trace-smart-nature-explain');
   if(n) n.textContent='Règlement reçu sur ta carte : associe-le au paiement du compte courant ci-dessous. Il ne crée aucun revenu ni dépense.';
  }
 }
 updateSavingsImpact(el);
 applyApprovalConstraints(el);
}
function openSmartCategoryCreator(el){
 if(document.getElementById('traceSmartCategoryCreator'))return;
 const type=el.querySelector('.smart-type').value==='income'?'income':'expense';
 const layer=document.createElement('div');
 layer.id='traceSmartCategoryCreator';layer.className='trace-smart-category-layer';
 layer.innerHTML='<div class="trace-smart-category-scrim"></div>'+
  '<section class="trace-smart-category-panel" role="dialog" aria-modal="true" aria-labelledby="traceSmartCategoryTitle">'+
  '<span class="trace-kicker">PERSONNALISER MON BUDGET</span><h3 id="traceSmartCategoryTitle">Nouvelle catégorie</h3>'+
  '<p>Elle sera ajoutée à ton budget et sélectionnée pour cette opération.</p>'+
  '<label>Nom de la catégorie<input id="traceSmartCategoryName" maxlength="60" class="input" placeholder="Ex. Animaux, sorties"></label>'+
  (type==='expense'?'<label>Type de budget<select id="traceSmartCategoryKind" class="input"><option value="variable">Variable</option><option value="fixed">Fixe</option></select></label>':'')+
  '<div class="trace-smart-category-actions"><button type="button" class="primary" id="traceSmartCategorySave">Créer la catégorie</button>'+
  '<button type="button" class="secondary" id="traceSmartCategoryCancel">Annuler</button></div>'+
  '<small id="traceSmartCategoryError" role="status"></small></section>';
 document.body.appendChild(layer);
 const cancel=()=>layer.remove();
 layer.querySelector('#traceSmartCategoryCancel').onclick=cancel;
 layer.querySelector('.trace-smart-category-scrim').onclick=cancel;
 layer.querySelector('#traceSmartCategorySave').onclick=async()=>{
  const btn=layer.querySelector('#traceSmartCategorySave');
  const name=layer.querySelector('#traceSmartCategoryName').value;
  const kind=layer.querySelector('#traceSmartCategoryKind')?.value||'variable';
  btn.disabled=true;
  try{
   const created=await bridge().smartCreateCategory(name,type,kind);
   synchronizeRow(el);
   el.querySelector('.smart-category').value=created.id;
   el.querySelector('.trace-smart-feedback').textContent=created.reused?
    'Catégorie existante sélectionnée.':'Catégorie créée et sélectionnée.';
   cancel();
  }catch(e){btn.disabled=false;layer.querySelector('#traceSmartCategoryError').textContent=e.message;}
 };
 layer.querySelector('#traceSmartCategoryName').focus({preventScroll:true});
}

function updateDuplicateReview(el){
 const d=bridge().smartDrafts(account).find(x=>x.id===el.dataset.smartId);
 if(!d)return;
 const field=x=>el.querySelector(x),date=field('.smart-date')?.value||'',
  name=field('.smart-name')?.value.trim()||'',
  raw=field('.smart-amount')?.value||'',amount=raw===''?null:Number(raw),
  type=field('.smart-type')?.value||'';
 const overlaps=bridge().smartDuplicateMatches?.(d.id,{date,name,amount})||[];
 const inspected=date&&name&&amount>0?
  bridge().inspect([{date,name,amount,type:window.TraceMovement.get(type)?.type||type}],account)[0]:null;
 const recorded=overlaps.some(x=>x.exact&&x.status==='recorded')||inspected?.status==='already';
 const possible=overlaps.length>0||['possible','already'].includes(inspected?.status);
 const slot=field('.trace-smart-risk-slot'),state=field('.trace-review-state'),action=field('.smart-approve');
 // Consent is tied to the precise candidate and comparison evidence. An
 // edited amount/name/date/type or refreshed match invalidates old consent.
 const comparisonSignature=JSON.stringify({date,name,amount,type,
  overlaps:overlaps.map(x=>[x.id,x.status,x.exact,x.date,x.amount,x.name]),
  inspected:inspected?.status||''});
 const previous=el.dataset.duplicateReviewSignature===comparisonSignature&&
  Boolean(slot.querySelector('.smart-duplicate-confirm')?.checked);
 el.classList.toggle('is-duplicate',possible);
 if(state)state.textContent=possible?'DOUBLON À EXAMINER':d.needsAmountReview?'MONTANT À VÉRIFIER':'À CONFIRMER';
 if(!possible){slot.innerHTML='';el.dataset.duplicateReviewSignature='';
  action.dataset.duplicateBlocked='no';applyApprovalConstraints(el);return;}
 const originalCategory=field('.smart-category')?.selectedOptions?.[0]?.textContent?.trim()||'';
 const compare=window.TraceDuplicateCompare.render({
  draft:{name,date,amount,categoryName:originalCategory&&!/choisir|sélectionner|catégorie/i.test(originalCategory)?originalCategory:''},
  matches:overlaps,inspected,
  accountName:bridge().accounts().find(a=>a.id===account)?.name||''
 });
 slot.innerHTML='<div class="trace-smart-duplicate" role="alert"><span class="trace-smart-risk-label">RAPPROCHEMENT À CONTRÔLER</span>'+
  '<strong>'+(recorded?'Cette opération semble déjà comptabilisée':'Doublon potentiel · vérification nécessaire')+'</strong>'+
  '<p>TRACE a identifié les opérations ci-dessous. Compare-les avant toute validation.</p>'+
  compare+
  (recorded?'<p class="trace-smart-risk-blocked">Pour éviter un double comptage, cette ligne ne peut pas être confirmée une deuxième fois. Corrige-la si les informations diffèrent, ou écarte-la.</p>':
   '<label class="trace-smart-confirm"><input type="checkbox" class="smart-duplicate-confirm"'+(previous?' checked':'')+
   '> Ce sont bien deux opérations distinctes ; j’ai comparé les captures.</label>')+
  '</div>';
 action.dataset.duplicateBlocked=recorded?'yes':'no';
 el.dataset.duplicateReviewSignature=comparisonSignature;
 slot.querySelector('.smart-duplicate-confirm')?.addEventListener('change',()=>applyApprovalConstraints(el));
 applyApprovalConstraints(el);
}

function readRow(el){
 const q=x=>el.querySelector(x),d=bridge().smartDrafts(account).find(x=>x.id===el.dataset.smartId);
 return{id:el.dataset.smartId,date:q('.smart-date').value,name:q('.smart-name').value.trim(),
  amount:q('.smart-amount').value,type:q('.smart-type').value,
  counterparty:q('.smart-pass-through-person')?.value.trim()||'',
  purchaseCurrency:q('.smart-purchase-currency')?.value||'',purchaseAmount:q('.smart-purchase-amount')?.value||'',
  manualFxRate:q('.smart-fx-rate')?.value||'',destinationBankAmount:q('.smart-dest-bank-amount')?.value||'',
  relatedExpenseId:q('.smart-related-expense')?.value||'',
  categoryId:q('.smart-category').value,beneficiary:q('.smart-who').value,
  toAccountId:q('.smart-target')?.value||'',investmentAccountId:q('.smart-savings-target')?.value||'',friendsAmount:q('.smart-friends').value,
  partnerAmount:q('.smart-partner').value,allowPossibleDuplicate:!!q('.smart-duplicate-confirm')?.checked,
  amountChecked:!d?.needsAmountReview||!!q('.smart-amount-confirm')?.checked,
  foreignNatureConfirmed:!!q('.smart-foreign-nature-confirm')?.checked,
  creditChecked:!!q('.smart-credit-confirm')?.checked,verified:true};
}
// A review session only stores identifiers. Re-read the live draft and its
// duplicate checks before every approval. Leaving a card never posts a row.
const movementQuestion='Que s’est-il passé ? Vérifie si tu as payé ou reçu cet argent.';
const amountQuestion='Montant à vérifier sur la capture';
function quickReason(d,bank){
 const b=bridge(),guide=window.TraceImportGuide;
 if(!d.date||d.needsDateReview||!window.TraceInternational.calendarDate(d.date))return 'Date à vérifier';
 if(d.needsAmountReview||d.needsReview||!(Number(d.amount)>0)||!window.TraceInternational.exactMoney(d.amount))return amountQuestion;
 if(!d.name||d.name.length<2)return 'Indique le nom du commerce ou de la personne.';
 const probe=b.inspect([{date:d.date,name:d.name,amount:d.amount,type:d.type}],bank.id)[0];
 if(b.smartDuplicateMatches(d.id,{amount:d.amount}).length||probe?.matchId||['already','possible'].includes(probe?.status))return 'Doublon possible · compare les opérations';
 if(probe?.status!=='missing'||!probe.accountingIncluded)return 'Vérifie la date de départ du solde de ce compte.';
 if(bank.currency!=='CAD')return 'Devise étrangère · vérifie la conversion';
 if(d.type!=='expense'||d.bankDirection==='in'||!guide.safeForQuickApproval(bank.type,d.type,d.name)||
    guide.suggest(bank.type,d.type,d.name)!=='expense'||guide.direction(d.type,bank.type,d.name)!=='out')
  return movementQuestion;
 return '';
}
// A question is offered only after checking date, amount, account, and duplicates.
function quickQuestion(d,bank,reason){
 if(reason!==movementQuestion||!d.bankDirection)return null;
 return window.TraceMovementQuestions?.promptFor?.(bank.type,d.bankDirection,d.name)||null;
}
function questionMarkup(prompt){
 return '<fieldset class="t27-options"><legend>'+esc(prompt.title)+'</legend>'+
  prompt.answers.map(([id,label,detail])=>'<label><input type="radio" name="t27-answer" value="'+esc(id)+'"><span><b>'+
   esc(label)+'</b><small>'+esc(detail)+'</small></span></label>').join('')+
  '<label id="t27-person-wrap" hidden>Pour qui ?<input class="input" type="text" id="t27-person" maxlength="45" placeholder="Prénom"></label></fieldset>';
}
let reviewTimer;
function review(accountId,first=[],notice=''){
 if(busy)return;
 const b=bridge(),bank=b.accounts().find(x=>x.id===accountId);
 if(!bank)return;
 account=accountId;
 let correction=null;
 const queue=[...new Set(first.length?first:pending().map(x=>x.id))],total=queue.length,owner=b.currentOwner();
 let saved=0,ignored=0;
 function draw(){
  if(account!==accountId||b.currentOwner()!==owner||!b.accounts().some(x=>x.id===accountId))return close();
  const live=pending(),rows=new Map(live.map(x=>[x.id,x]));
  while(queue.length&&!rows.has(queue[0]))queue.shift();
  const source=rows.get(queue[0]);
  if(!source||correction?.snapshot!==JSON.stringify(source))correction=null;
  const d=correction?{...source,amount:correction.amount,needsAmountReview:false,needsReview:false}:source;
  window.TraceHomeReview?.refresh?.();
  if(!d){
   close();
   const toast=$('#traceDayNotice');
   if(toast){
    const summary=[saved?saved+' validée'+(saved>1?'s':''):'',ignored?ignored+' écartée'+(ignored>1?'s':''):'',
     live.length?live.length+' en attente':''].filter(Boolean).join(' · ');
    toast.textContent=summary||'Vérification terminée';
    toast.classList.add('show');
    clearTimeout(reviewTimer);reviewTimer=setTimeout(()=>toast.classList.remove('show'),3500);
   }
   return;
  }
  const reason=quickReason(d,bank),prompt=quickQuestion(d,bank,reason),
   preview=/^data:image\/(?:png|jpeg|webp);base64,/.test(d.sourcePreview||''),
   fixAmount=reason===amountQuestion&&preview&&d.needsAmountReview&&bank.currency==='CAD'&&
    /Décimales non confirmées|Montant (?:illisible|à confirmer)|Lectures contradictoires/.test(d.raw||'')&&
    (quickQuestion(d,bank,movementQuestion)||d.bankDirection==='out'&&d.type==='expense'&&
      window.TraceImportGuide.safeForQuickApproval(bank.type,d.type,d.name))&&
    !b.smartDuplicateMatches(d.id).length,
   cats=reason?[]:b.importCategoryOptions('expense'),
   selected=reason?'':b.suggestImportCategory({...d,amountCAD:d.amount}),
   recipients=reason?[]:b.importRecipients().filter(x=>x.id!=='custom'),
   whoDefault=reason?owner:b.suggestedRecipient?.(bank.id,d.name)||owner,
   amount=d.amount>0?window.TraceInternational.money(d.amount,bank.currency):fixAmount?'Vérifie le montant':
    d.suggestedAmount?'À vérifier · '+window.TraceInternational.money(d.suggestedAmount,bank.currency):'À vérifier',
   date=window.TraceInternational.calendarDate(d.date)?dayLabel(d.date):'Date à compléter',
   index=total-queue.length+1;
  show('À vérifier · '+index+' / '+total,
   '<div class="tq-deck"><progress max="'+total+'" value="'+index+'" aria-label="Progression"></progress>'+
   (notice?'<small>'+esc(notice)+'</small>':'')+
   '<article class="tq-card" id="tq-card"><div class="tq-swipe"><small>'+esc(bank.name)+' · '+esc(bank.currency)+'</small>'+
   '<h3>'+esc(d.name||'Libellé manquant')+'</h3><strong>'+esc(amount)+'</strong>'+
   '<p>'+esc(date)+' · '+esc(d.bankDirection==='in'?'Argent reçu':d.bankDirection==='out'?'Argent sorti':typeName(d.type))+'</p>'+
   (preview?'<img alt="Ligne de la capture" src="'+esc(d.sourcePreview)+'">':'')+'</div>'+
   (prompt?questionMarkup(prompt):fixAmount?
    '<label>Montant sur la capture ('+esc(bank.currency)+')<input id="t27-price" type="text" class="input" inputmode="decimal" maxlength="12" value="'+
    esc(String(d.suggestedAmount||'').replace('.',','))+'"></label><small>Compare avec l’image et corrige si besoin. Tu pourras ensuite vérifier l’opération.</small>':
    reason?'<p class="tq-alert">'+esc(reason)+'</p>':
    '<label>Catégorie<select class="input" id="tq-cat">'+options(cats,selected,'Choisir une catégorie')+'</select></label>'+
    '<fieldset class="t26-who"><legend>Pour qui ?</legend><div>'+recipients.map(x=>
     '<label><input type="radio" name="tq-who" value="'+esc(x.id)+'" '+(x.id===whoDefault?'checked':'')+'><span>'+esc(x.name)+'</span></label>').join('')+'</div></fieldset>')+
   '<p id="tq-feedback" role="status"></p><div class="tq-actions"><button id="tq-later">Plus tard</button>'+
   '<button id="tq-yes">'+(fixAmount?'Montant vérifié':prompt?'Valider':reason?'Vérifier':'Valider')+'</button></div>'+
   '<small>'+(reason?'Glisse à gauche pour garder cette ligne en attente.':'← Plus tard · Glisse le montant · Valider →')+'</small></article>'+
   '<div class="tq-links">'+(reason&&!prompt&&!fixAmount?'':'<button id="tq-edit">'+(prompt?'Autre situation':'Modifier')+'</button>')+
   '<button id="tq-ignore">Écarter</button><button id="tq-days">Par jour</button></div></div>');
  notice='';
  const card=$('#tq-card'),yes=$('#tq-yes'),msg=$('#tq-feedback'),cat=$('#tq-cat'),who=()=>card.querySelector('[name=tq-who]:checked')?.value;
  const next=()=>{queue.shift();draw();};
  const edit=(kind='')=>{
   if(busy)return;
   openDay(accountId,d.date||'',d.id,result=>{if(pending().some(x=>x.id===d.id))draw();else{if(result==='ignored')ignored++;else saved++;next();}});
   if(correction){
    const price=node().querySelector('.smart-amount');
    if(price){
     price.value=String(correction.amount);price.dispatchEvent(new Event('input',{bubbles:true}));
     const confirmed=node().querySelector('.smart-amount-confirm');
     if(confirmed)confirmed.checked=true;
    }
   }
   if(kind&&typeof kind==='string'){
    const select=node().querySelector('.smart-type');
    if(select&&[...select.options].some(o=>o.value===kind)){
     select.value=kind;select.dispatchEvent(new Event('change',{bubbles:true}));
    }
   }
  };
  $('#tq-edit')?.addEventListener('click',edit);
  $('#tq-days').onclick=()=>{if(!busy)outcome('Opérations en attente');};
  $('#tq-later').onclick=()=>{if(!busy)next();};
  const answer=()=>card.querySelector('[name=t27-answer]:checked')?.value;
  const person=()=>$('#t27-person')?.value.trim()||'';
  const direct=new Set(['employer_reimbursement','external_card_payment','external_refund','pass_through_reimbursement']);
  const chosen=()=>prompt?.answers.some(([id])=>id===answer())&&window.TraceImportGuide.allowed(answer(),bank.type,d.bankDirection);
  if(prompt){
   const refresh=()=>{
    const forOther=answer()==='pass_through_reimbursement';
    $('#t27-person-wrap').hidden=!forOther;
    yes.disabled=!chosen()||(forOther&&!person());
    yes.textContent=!chosen()?'Valider':direct.has(answer())?'Valider':'Compléter';
   };
   card.querySelectorAll('[name=t27-answer]').forEach(x=>x.onchange=refresh);
   $('#t27-person').oninput=refresh;
   refresh();
  }
  const ready=()=>prompt?chosen()&&direct.has(answer())&&(answer()!=='pass_through_reimbursement'||!!person()):!reason&&cats.some(c=>c.id===cat.value)&&recipients.some(x=>x.id===who());
  if(cat){cat.onchange=()=>{yes.disabled=!ready();};cat.onchange();}
  const save=async excluding=>{
   if(busy||!card.isConnected)return;
   if(!excluding&&!ready()){msg.textContent='Choisis une catégorie pour valider.';return;}
   const current=pending().find(x=>x.id===d.id);
   const checked=correction&&current?{...current,amount:correction.amount,needsAmountReview:false,needsReview:false}:current;
   if(!current||JSON.stringify(current)!==JSON.stringify(source)||accountId!==account||owner!==b.currentOwner()||
      !b.accounts().some(x=>x.id===bank.id&&x.type===bank.type&&x.currency===bank.currency)||
      (!excluding&&(prompt?!quickQuestion(checked,bank,quickReason(checked,bank)):quickReason(checked,bank)))){draw();return;}
   const controls=node().querySelectorAll('.tq-deck button,.tq-deck select,.tq-deck input');
   busy=true;controls.forEach(x=>x.disabled=true);msg.textContent='Enregistrement…';
   try{
    if(excluding){await b.smartIgnoreDraft(d.id);ignored++;}
    else{
     const result=await b.smartApproveDraft(d.id,{date:d.date,name:d.name,amount:d.amount,type:prompt?answer():'expense',
      categoryId:cat?.value||'',beneficiary:prompt?owner:who(),verified:true,allowPossibleDuplicate:false,
      amountChecked:!!correction,counterparty:answer()==='pass_through_reimbursement'?person():''});
     if(!result?.alreadySaved)saved++;
    }
   }catch(error){controls.forEach(x=>x.disabled=false);msg.textContent=error.message;busy=false;return;}
   busy=false;next();
  };
  yes.onclick=()=>{
   if(busy)return;
   if(fixAmount){
    const raw=$('#t27-price').value.trim().replace(',','.');
    if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)||!(Number(raw)>0)){
     msg.textContent='Indique un montant positif avec deux décimales au maximum.';return;
    }
    const value=Number(raw);
    const warning=quickReason({...source,amount:value,needsAmountReview:false,needsReview:false},bank);
    if(warning&&!quickQuestion(source,bank,warning)){msg.textContent=warning+' · Ouvre Modifier pour vérifier.';return;}
    correction={snapshot:JSON.stringify(source),amount:value};draw();return;
   }
   if(prompt&&chosen()&&!direct.has(answer()))return edit(answer());
   if(reason&&!prompt)return edit();
   return save(false);
  };
  $('#tq-ignore').onclick=()=>{
   if(busy)return;
   msg.innerHTML='Écarter cette ligne sans modifier les soldes ?<div class="tq-actions"><button id="tq-cancel">Annuler</button><button id="tq-confirm">Écarter la ligne</button></div>';
   $('#tq-cancel').onclick=()=>{msg.textContent='';};
   $('#tq-confirm').onclick=()=>save(true);
  };
  const zone=card.querySelector('.tq-swipe');
  let touch=null;
  zone.onpointerdown=e=>{
   if(busy||!e.isPrimary||e.button!==0)return;
   touch={x:e.clientX,y:e.clientY,id:e.pointerId};
   zone.setPointerCapture?.(e.pointerId);
  };
  const reset=()=>{touch=null;card.style.transform='';card.removeAttribute('data-way');};
  zone.onpointercancel=reset;
  zone.onpointermove=e=>{
   if(!touch||touch.id!==e.pointerId)return;
   const dx=e.clientX-touch.x;
   if(Math.abs(e.clientY-touch.y)>38)return reset();
   card.style.transform='translateX('+Math.min(32,Math.max(-32,dx/3))+'px)';
   card.dataset.way=dx<-72?'later':dx>72&&!reason&&ready()?'approve':'';
  };
  zone.onpointerup=e=>{
   if(!touch||touch.id!==e.pointerId)return;
   const dx=e.clientX-touch.x,dy=e.clientY-touch.y;reset();
   if(busy||Math.abs(dy)>38||Math.abs(dx)<84)return;
   if(dx<0)next();else if(!reason)void save(false);
  };
 }
 draw();
}
function openUnknown(accountId){openDay(accountId,'');}
function openDay(accountId,date,focusId='',resume=null){
 account=accountId;const bank=bridge().accounts().find(a=>a.id===account);if(!bank)return;
 const drafts=bridge().smartDrafts(account,date).filter(x=>!focusId||x.id===focusId),known=Boolean(date),
  targetCard=known&&bank.type==='checking'?(bridge().accounts().filter(a=>a.type==='card').length===1?bridge().accounts().find(a=>a.type==='card'):null):null,
  info=known?bridge().importDayInfo(account,date):null,
  unknown=known?bridge().smartDrafts(account,'').length:0,
  canFinish=known&&!drafts.length&&!info?.pending&&!info?.unresolved&&!unknown;
 show(known?dayLabel(date):'Dates à compléter',
  '<div class="trace-smart-day-header"><strong>'+esc(bank.name)+'</strong><small>'+
  esc(known?drafts.length+' opération(s) à vérifier · ouvre une carte pour la compléter':
   drafts.length+' date(s) à attribuer avant leur vérification')+'</small></div>'+
  (targetCard&&drafts.length>1?'<div class="trace-smart-origin-box"><strong>Ces opérations viennent-elles de la carte ?</strong>'+
   '<small>Si toutes les '+drafts.length+' opérations en attente de cette journée viennent de '+esc(targetCard.name)+', déplace-les ensemble avant de les valider. Les transactions déjà confirmées ne changeront pas.</small>'+
   '<button type="button" class="secondary full" id="smartMoveDayToCard">Déplacer '+drafts.length+' brouillons vers la carte</button>'+
   '<div id="smartMoveDayConfirm" hidden><p>Confirmer le déplacement de '+drafts.length+' brouillons vers '+esc(targetCard.name)+' ?</p>'+
   '<button type="button" class="primary full" id="smartMoveDayConfirmButton">Confirmer le compte carte</button>'+
   '<button type="button" class="secondary full" id="smartMoveDayCancel">Annuler</button></div>'+
   '<small id="smartMoveDayFeedback" role="status"></small></div>':'')+
  '<p id="smartDedupSummary" class="trace-smart-dedup-summary" role="status"></p>'+ 
  (drafts.length?'<div class="trace-smart-draft-list">'+drafts.map((d,i)=>rowForm(d,bank,bridge().accounts(),known,known&&i===0)).join('')+'</div>':
   '<div class="trace-smart-empty">Aucune opération en attente pour cette journée.</div>')+
  (known&&!focusId?'<div class="trace-smart-finish"><strong>La journée est complète ?</strong><p>Confirme seulement lorsque toutes les captures ont été ajoutées.</p>'+
   '<button class="primary full" id="smartFinishDay" type="button"'+(canFinish?'':' disabled')+'>Valider la journée</button>'+
   (canFinish?'':'<p class="trace-smart-waiting">'+(drafts.length?drafts.length+' opération(s) à confirmer. ':'')+
    (unknown?unknown+' date(s) encore à identifier. ':'')+
    (info?.unresolved?'Lignes à relire sur la capture.':'')+'</p>')+
   '<div id="smartFinishMessage" class="trace-smart-feedback" role="status"></div></div>':'')+
  (known&&!focusId&&drafts.length?'<div class="trace-smart-reset-zone"><button class="trace-smart-reset-trigger" type="button" id="smartResetDay">Recommencer l’import de cette journée</button>'+
    '<div id="smartResetPrompt" hidden><strong>Remettre '+drafts.length+' brouillon(s) de côté ?</strong>'+
    '<p>Cette action retire seulement les opérations encore en attente du '+esc(dayLabel(date))+'. '+
    (info?.confirmed?info.confirmed+' transaction(s) déjà validée(s) seront conservée(s). ':'')+
    'Tes soldes, catégories et transactions validées ne seront pas modifiés.</p>'+
    '<button type="button" class="secondary full trace-smart-reset-confirm" id="smartConfirmReset">Oui, recommencer cet import</button>'+
    '<button type="button" class="trace-smart-reset-cancel" id="smartCancelReset">Annuler</button>'+
    '<small id="smartResetFeedback" role="status"></small></div></div>':'')+
  '<button class="secondary full trace-smart-return" id="smartBack" type="button">Toutes les journées</button>');
 if(focusId&&resume){
  $('#smartBack').textContent='Retour aux cartes';
  $('#smartBack').onclick=()=>{if(!busy)resume();};
 }else $('#smartBack').onclick=()=>outcome('Opérations en attente sur ce compte');
 const content=$('#smartContent');
 $('#smartMoveDayToCard')?.addEventListener('click',()=>{
  $('#smartMoveDayConfirm').hidden=false;$('#smartMoveDayToCard').hidden=true;
 });
 $('#smartMoveDayCancel')?.addEventListener('click',()=>{
  $('#smartMoveDayConfirm').hidden=true;$('#smartMoveDayToCard').hidden=false;
 });
 $('#smartMoveDayConfirmButton')?.addEventListener('click',async()=>{
  if(busy||!targetCard)return;
  const btn=$('#smartMoveDayConfirmButton');btn.disabled=true;busy=true;
  try{
   await bridge().smartMoveDayDraftsAccount(account,date,targetCard.id,drafts.map(d=>d.id));
   busy=false;account=targetCard.id;window.TraceImportCalendar?.selectAccount?.(account);openDay(account,date);
  }catch(error){
   busy=false;btn.disabled=false;$('#smartMoveDayFeedback').textContent=String(error.message||error);
  }
 });
 content.querySelectorAll('[data-smart-id]').forEach(el=>{
  if(known){
   const toggle=el.querySelector('.trace-smart-toggle');
   toggle.onclick=()=>{
    const editor=el.querySelector('.trace-smart-editor'),expand=editor.hidden;
    content.querySelectorAll('.trace-smart-fold').forEach(other=>{
     const block=other.querySelector('.trace-smart-editor'),button=other.querySelector('.trace-smart-toggle');
     if(block)block.hidden=true;
     if(button){button.setAttribute('aria-expanded','false');button.querySelector('.trace-smart-chevron').textContent='+';}
     other.classList.remove('is-expanded');
    });
    editor.hidden=!expand;toggle.setAttribute('aria-expanded',String(expand));
    toggle.querySelector('.trace-smart-chevron').textContent=expand?'−':'+';
    el.classList.toggle('is-expanded',expand);
   };
   const dedupStart=el.querySelector('.trace-smart-keep-one');
   if(dedupStart){
    const box=el.querySelector('.trace-smart-dedup-confirm'),
      check=el.querySelector('.trace-smart-dedup-checked'),apply=el.querySelector('.trace-smart-dedup-apply'),
      cancel=el.querySelector('.trace-smart-dedup-cancel'),feedback=el.querySelector('.trace-smart-dedup-feedback');
    dedupStart.addEventListener('click',()=>{
     box.hidden=false;dedupStart.hidden=true;check.checked=false;apply.disabled=true;
    });
    check.addEventListener('change',()=>{apply.disabled=!check.checked||busy;});
    cancel.addEventListener('click',()=>{
     box.hidden=true;dedupStart.hidden=false;check.checked=false;apply.disabled=true;feedback.textContent='';
    });
    apply.addEventListener('click',async()=>{
     if(busy||!check.checked)return;
     const selectedDraft=bridge().smartDrafts(account,date).find(d=>d.id===el.dataset.smartId);
     if(!selectedDraft){feedback.textContent='Cette opération a changé. Rouvre la journée.';return;}
     const copies=bridge().smartDuplicateMatches?.(selectedDraft.id)?.filter(x=>x.status==='pending')||[];
     if(!copies.length){feedback.textContent='Aucune copie en attente à écarter. Rouvre la journée.';return;}
     busy=true;apply.disabled=true;apply.textContent='Vérification…';
     try{
      const result=await bridge().smartKeepSingleDraft(selectedDraft.id,copies.map(x=>x.id));
      busy=false;
      openDay(account,date);
      const note=$('#smartDedupSummary');
      if(note)note.textContent=result.excluded+' copie(s) écartée(s), 1 opération conservée en attente de validation.';
     }catch(err){
      busy=false;apply.disabled=false;apply.textContent='Conserver une seule ligne';
      feedback.textContent=String(err.message||err);
     }
    });
   }
   el.querySelector('.trace-smart-preview-btn')?.addEventListener('click',e=>e.currentTarget.classList.toggle('is-zoomed'));
   el.querySelector('.trace-smart-retry-photo')?.addEventListener('click',()=>start(account));
   const origin=el.querySelector('.smart-origin'),move=el.querySelector('.smart-reassign');
   origin?.addEventListener('change',()=>{
    move.disabled=origin.value===account;
    move.textContent='Déplacer vers '+(bridge().accounts().find(a=>a.id===origin.value)?.name||'ce compte');
   });
   move?.addEventListener('click',async()=>{
    if(busy||origin.value===account)return;
    busy=true;move.disabled=true;
    try{
     const target=origin.value;
     await bridge().smartMoveDraftAccount(el.dataset.smartId,target);
     busy=false;account=target;window.TraceImportCalendar?.selectAccount?.(account);outcome('Brouillon déplacé vers ce compte. Il reste en attente de validation.');
    }catch(e){busy=false;move.disabled=false;el.querySelector('.trace-smart-feedback').textContent=e.message;}
   });
   el.querySelector('.trace-smart-add-category').onclick=()=>openSmartCategoryCreator(el);
   el.querySelector('.smart-direction').onchange=()=>{
    const dir=el.querySelector('.smart-direction').value,
     bank=bridge().accounts().find(a=>a.id===account),
     typeSelect=el.querySelector('.smart-type'),previous=typeSelect.value,
     available=window.TraceOperationUI.kindsFor(bank?.type,dir);
    typeSelect.innerHTML=window.TraceOperationUI.options(available,previous);
    typeSelect.value=available.some(k=>k.id===previous)?previous:'';
    el.querySelector('.smart-family').value=window.TraceMovement.family(typeSelect.value);
    synchronizeRow(el);updateDuplicateReview(el);
   };
   // Families are optgroups within the nature selector, not a second step.
   const familyField=el.querySelector('.smart-family').closest('label');
   familyField.hidden=true;
   familyField.setAttribute('aria-hidden','true');
   el.querySelector('.smart-type').onchange=()=>{
    el.querySelector('.smart-family').value=window.TraceMovement.family(el.querySelector('.smart-type').value);
    synchronizeRow(el);updateDuplicateReview(el);
   };
   el.querySelector('.smart-card-match-confirm')?.addEventListener('click',async()=>{
    if(busy)return;
    const target=el.querySelector('.smart-card-match-target')?.value;
    if(!target){el.querySelector('.trace-smart-feedback').textContent='Sélectionne le paiement du compte courant à rapprocher.';return;}
    const values=readRow(el);
    if(!values.amountChecked){el.querySelector('.trace-smart-feedback').textContent='Vérifie d’abord le montant sur la capture.';return;}
    const draft=bridge().smartDrafts(account).find(x=>x.id===values.id);
    if(window.TraceImportGuide.genericCardPaymentLabel(values.name)&&draft?.bankDirection!=='in'&&!values.creditChecked){
     el.querySelector('.trace-smart-feedback').textContent='Confirme d’abord que la capture indique + devant le paiement de carte.';return;
    }
    busy=true;
    const btn=el.querySelector('.smart-card-match-confirm');btn.disabled=true;btn.textContent='Rapprochement…';
    try{await bridge().smartMatchCardPaymentDraft(values.id,values,target);busy=false;resume?resume():openDay(account,date);}
    catch(e){busy=false;btn.disabled=false;btn.textContent='Associer les deux lignes sans nouvelle transaction';el.querySelector('.trace-smart-feedback').textContent=String(e.message||e);}
   });
   el.querySelector('.smart-who').onchange=()=>synchronizeRow(el);
   const resetForeignReview=()=>{
    const consent=el.querySelector('.smart-foreign-nature-confirm');
    if(consent)consent.checked=false;
   };
   el.querySelector('.smart-foreign-nature-confirm')?.addEventListener('change',()=>applyApprovalConstraints(el));
   ['.smart-type','.smart-direction','.smart-purchase-currency','.smart-purchase-amount']
    .forEach(field=>el.querySelector(field)?.addEventListener('change',()=>{
     resetForeignReview();applyApprovalConstraints(el);
    }));
   const updateIntlDest=()=>{
    const from=bridge().accounts().find(a=>a.id===account),
     to=bridge().accounts().find(a=>a.id===el.querySelector('.smart-target')?.value),
     show=el.querySelector('.smart-type')?.value==='transfer'&&to&&from&&from.currency!==to.currency;
    el.querySelector('.smart-dest-foreign').hidden=!show;
   };
   el.querySelector('.smart-target')?.addEventListener('change',()=>{synchronizeRow(el);updateIntlDest();});
   el.querySelector('.smart-type')?.addEventListener('change',updateIntlDest);
   updateIntlDest();
   ['.smart-friends','.smart-partner','.smart-related-expense'].forEach(id=>el.querySelector(id)?.addEventListener('input',()=>synchronizeRow(el)));
   el.querySelector('.smart-category')?.addEventListener('change',()=>synchronizeRow(el));
   synchronizeRow(el);
   updateDuplicateReview(el);
   ['.smart-amount','.smart-name','.smart-date'].forEach(selector=>{
    el.querySelector(selector)?.addEventListener('input',()=>{
     resetForeignReview();
     if(selector==='.smart-amount'){
      const checked=el.querySelector('.smart-amount-confirm');
      if(checked)checked.checked=false;
     }
     updateDuplicateReview(el);
     if(selector==='.smart-amount'||selector==='.smart-date'||selector==='.smart-name')synchronizeRow(el);
    });
   });
   el.querySelector('.smart-savings-target')?.addEventListener('change',()=>updateSavingsImpact(el));
   el.querySelector('.smart-pass-through-person')?.addEventListener('input',()=>applyApprovalConstraints(el));
   el.querySelector('.smart-approve').onclick=async()=>{
    if(busy)return;
    const v=readRow(el),button=el.querySelector('.smart-approve');
    if(!v.amountChecked){el.querySelector('.trace-smart-feedback').textContent='Vérifie le montant sur ta capture bancaire.';return;}
    busy=true;button.disabled=true;button.textContent='Enregistrement…';
    try{await bridge().smartApproveDraft(v.id,v);busy=false;resume?resume():openDay(account,date);}
    catch(e){busy=false;el.querySelector('.trace-smart-feedback').textContent=e.message;updateDuplicateReview(el);}
   };
  }else{
   el.querySelector('.smart-approve').onclick=async()=>{
    if(busy)return;const btn=el.querySelector('.smart-approve'),dateValue=el.querySelector('.smart-date').value;
    busy=true;btn.disabled=true;
    try{
     const draft=drafts.find(x=>x.id===el.dataset.smartId);
     await bridge().smartSaveDraft(el.dataset.smartId,{date:dateValue,name:draft?.name});
     busy=false;resume?resume():openDay(account,'');
    }catch(e){busy=false;btn.disabled=false;el.querySelector('.trace-smart-feedback').textContent=e.message;}
   };
  }
  el.querySelector('.smart-ignore').onclick=()=>{
   const btn=el.querySelector('.smart-ignore');
   if(btn.dataset.sure!=='yes'){btn.dataset.sure='yes';btn.textContent='Confirmer l’exclusion';return;}
   if(busy)return;
   btn.disabled=true;busy=true;
   bridge().smartIgnoreDraft(el.dataset.smartId).then(()=>{busy=false;window.TraceHomeReview?.refresh?.();resume?resume('ignored'):openDay(account,date);})
    .catch(e=>{busy=false;btn.disabled=false;el.querySelector('.trace-smart-feedback').textContent=e.message;});
  };
 });
 $('#smartResetDay')?.addEventListener('click',()=>{
  const el=$('#smartResetPrompt');el.hidden=false;
  $('#smartResetDay').hidden=true;
 });
 $('#smartCancelReset')?.addEventListener('click',()=>{
  $('#smartResetPrompt').hidden=true;$('#smartResetDay').hidden=false;
 });
 $('#smartConfirmReset')?.addEventListener('click',async()=>{
  if(busy)return;
  const btn=$('#smartConfirmReset');btn.disabled=true;busy=true;
  try{
   await bridge().smartResetDay(account,date,drafts.map(d=>d.id));
   busy=false;openDay(account,date);
  }catch(e){busy=false;btn.disabled=false;$('#smartResetFeedback').textContent=e.message;}
 });
 $('#smartFinishDay')?.addEventListener('click',async()=>{
  const btn=$('#smartFinishDay');btn.disabled=true;
  try{await bridge().markDayChecked(account,date,false);close();
   const toast=$('#traceDayNotice');if(toast){toast.textContent='✓ Journée validée';toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),4500);}
  }catch(e){btn.disabled=false;$('#smartFinishMessage').textContent=e.message;}
 });
}
$('#traceSmartFiles')?.addEventListener('change',e=>{
 const files=[...(e.target.files||[])];e.target.value='';
 if(files.length)void loadFiles(files);
});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const dialog=document.getElementById('traceSmartCategoryCreator');if(dialog){dialog.remove();return;}if(!busy&&!node()?.classList.contains('hidden'))close();});
window.TraceSmartInbox={start,review,openDay,openUnknown,overview:(accountId)=>{account=accountId;outcome('Opérations en attente');},close};
})();