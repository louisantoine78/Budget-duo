/* TRACE 5.33.0 — conservative account-aware movement guide. Pure and read-only. */
(function(root){'use strict';
const checkingOut=['expense','professional_spend','friend_payment_expense','friend_advance','card_payment','external_card_payment','pass_through_payout','transfer','external_transfer','savings_transfer'];
const checkingIn=['income','refund','friend_reimbursement','employer_reimbursement','pass_through_reimbursement','friend_advance_return','external_refund','savings_withdrawal'];
const cardOut=['expense','professional_spend'];
const cardIn=['refund','card_payment_received'];
const all=(kind,dir)=>kind==='card'?(dir==='in'?cardIn:dir==='out'?cardOut:[...cardOut,...cardIn]):
(dir==='in'?checkingIn:dir==='out'?checkingOut:[...checkingOut,...checkingIn]);
function clean(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
// Label evidence can prompt a question, never prove who owns a payment.
function scenario(text){
 const s=clean(text).replace(/[^a-z0-9]+/g,' ').trim();
 if(/\b(?:sun ?life|manuvie|manulife|beneva|canada life|assurance maladie|assurance sante)\b/.test(s))return 'insurance';
 if(/\b(?:remboursement (?:de |des |d )?(?:frais|depenses)|expense reimbursement|frais professionnels|note de frais)\b/.test(s))return 'work';
 if(/\b(?:paiement|payment|reglement|versement)\b.{0,70}\b(?:amex|american ?express)\b|\b(?:amex|american ?express)\b.{0,70}\b(?:paiement|payment|reglement)\b/.test(s))return 'otherCard';
 return '';
}
function cardPaymentLabel(text){
 const s=clean(text);
 return scenario(s)==='otherCard'||/(?:paiement|payment|versement|reglement).{0,65}(?:carte|mastercard|visa|world elite|odyssee)|(?:mastercard|visa|carte de credit).{0,65}(?:paiement|payment|versement)/.test(s);
}
// Card statement credits can say "PAIEMENT CAISSE" without mentioning the card.
// This broader heuristic applies only on credit-card statements.
function cardStatementSettlementLabel(text){
 const s=clean(text);
 return cardPaymentLabel(text)||/\b(?:paiement\s+(?:caisse|recu|recue)|payment\s+(?:received|thank\s*you))\b/.test(s);
}
// Ambiguous on its own: a plain "Paiement" can be a purchase or a card settlement.
// Offer the card-received workflow, but never approve it without matching evidence.
function genericCardPaymentLabel(text){
 return /^\s*(?:paiement|payment)\s*$/i.test(clean(text));
}
function direction(type,accountType,name){
 const s=clean(name),t=String(type||'');
 if(accountType==='card'&&(t==='card_payment_received'||cardStatementSettlementLabel(s)))return'in';
 if(accountType==='checking'&&/\b(virement|interac|e.?transfer)\b/.test(s)){
  if(/\b(recu|recue|received|entrant|credit)\b/.test(s))return'in';
  if(/\b(envoye|emis|sortant|debit)\b/.test(s))return'out';
 }
 if(t==='income'||t==='refund'||t==='external_refund'||t==='friend_reimbursement'||t==='employer_reimbursement'||t==='pass_through_reimbursement'||t==='friend_advance_return'||t==='savings_withdrawal')return'in';
 if(t==='expense'||t==='professional_spend'||t==='transfer'||t==='external_transfer'||t==='card_payment'||t==='external_card_payment'||t==='pass_through_payout'||t==='savings_transfer'||t==='friend_payment_expense'||t==='friend_advance'||t==='friend_payment_settlement')return'out';
 if(accountType==='checking'){
  if(/\b(salaire|paie|payroll|depot direct|virement recu|interac recu|credit recu|reimbursement received)\b/.test(s))return'in';
  if(/\b(virement emis|virement envoye|interac envoye|prelevement|loyer|assurance)\b/.test(s))return'out';
 }
 return'';
}
function suggest(accountType,type,name){
 const label=clean(name),base=String(type||''),dir=direction(base,accountType,name);
 // A bank transfer or Interac is only a payment method; not proof of a budget expense,
 // a loan, an internal transfer or income. Do not guess its accounting nature.
 const interac=/\b(interac|virement|etransfer|e-transfer|e transfer)\b/.test(label);
 if(accountType==='card'&&(cardStatementSettlementLabel(name)||genericCardPaymentLabel(name)))return'card_payment_received';
 if(accountType==='checking'&&scenario(name))return '';
 if(accountType==='checking'&&cardPaymentLabel(name)&&dir!=='in')return'card_payment';
 if(interac&&accountType==='checking')return'';
 const allowedTypes=all(accountType,dir);
 if(allowedTypes.includes(base))return base;
 if(accountType==='checking'&&dir==='out'&&/\b(loyer|assurance|prelevement|facture|electricite|hydro)\b/.test(label))return'expense';
 if(accountType==='checking'&&dir==='in'&&/\b(salaire|paie|payroll|depot direct)\b/.test(label))return'income';
 if(accountType==='card'&&dir==='out')return'expense';
 if(accountType==='card'&&dir==='in'&&/\b(remboursement|refund|return|retour|credit marchand)\b/.test(label))return'refund';
 return'';
}
function allowed(type,accountType,dir){return all(accountType,dir).includes(type);}
function eligibleCardPayments(transactions,imports,accountId,date,amount,accounts){
 const target=(accounts||[]).find(a=>a.id===accountId);
 if(!target||target.type!=='card'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(Number(amount)>0))return[];
 const day=s=>Date.parse(s+'T12:00:00');
 const amountCents=Math.round(Number(amount)*100);
 return (transactions||[]).filter(t=>{
  const from=accounts.find(a=>a.id===t.accountId);
  if(t.status!=='confirmed'||t.type!=='transfer'||t.toAccountId!==accountId||
   !from||from.type!=='checking'||target.owner!==undefined&&from.owner!==undefined&&from.owner!==target.owner||
   Math.round(Number(t.amountCAD)*100)!==amountCents||
   !/^\d{4}-\d{2}-\d{2}$/.test(t.date)||Math.abs(day(date)-day(t.date))>5*86400000)return false;
  if((imports||[]).some(d=>d.kind==='smart_draft'&&d.status==='matched_card_payment'&&d.linkedTransactionId===t.id))return false;
  return true;
 }).map(t=>({id:t.id,date:t.date,amount:Number(t.amountCAD),name:t.name||'Paiement de carte',sourceAccount:accounts.find(a=>a.id===t.accountId)?.name||'Compte courant'}));
}
// Legacy OCR/PDF quick approval offers only expense/income/refund. Transfers,
// card repayments and other ambiguous lines must stay pending for full review.
function safeForQuickApproval(accountType,type,name){
 const dir=type==='expense'?'out':type==='income'||type==='refund'?'in':'';
 if(scenario(name)||!dir||!allowed(type,accountType,dir)||type==='card_payment_received'||cardPaymentLabel(name)||
   accountType==='card'&&(cardStatementSettlementLabel(name)||genericCardPaymentLabel(name)))return false;
 const s=clean(name);
 return !/\b(?:interac|virement|transfert|transfer|etransfer|e-transfer|e transfer|celi|epargne|savings|remboursement (?:d.un|de |d.amis|ami|amie|proche)|argent prete)\b/.test(s);
}
root.TraceImportGuide=Object.freeze({scenario,allowed,direction,suggest,all,cardPaymentLabel,cardStatementSettlementLabel,genericCardPaymentLabel,eligibleCardPayments,safeForQuickApproval});
})(typeof window!=='undefined'?window:globalThis);