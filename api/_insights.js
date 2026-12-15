import {identity,todayLA} from './_ledger.js';

const dateOf=t=>new Date(t*1000).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
const transfer=/\b(transfer|e-?transfer|payment (?:received|thank you)|card payment|payment to (?:rbc|amex|visa|mastercard)|internal move|autopay payment|balance transfer)\b/i;
const normalize=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
const days=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
const round=x=>Math.round(x*100)/100;

// Keep linked-account observations independent from manually reconciled totals.
export function insights(s,accounts,today=todayLA()){
  const b=s.bank, byId=new Map(accounts.map(a=>[identity(a),a]));
  const coverage=accounts.map(a=>{
    const linked=!!b?.links?.some(m=>m.target===identity(a));
    const age=days(today,a.balance_date);
    const reason=!a.balance_date||!a.source||a.source==='unknown'?'unverified':
      a.source==='estimate'?'estimate':!Number.isFinite(age)||age<0||age>1?'stale':
      linked&&(b.gaps?.includes(identity(a))||b.warning||b.status!=='connected'||
        !b.checked||Date.now()-Date.parse(b.checked)>36*36e5)?'check feed':'recent';
    return {account:a.name,currency:a.currency,source:a.source||'unknown',as_of:a.balance_date||null,linked,reason};
  });
  const debits=new Map(), groups=new Map(), totals=new Map(),flags=[],seen=new Set();
  for(const t of [...(b?.posted||[])].sort((a,b)=>a.posted-b.posted)){
    const a=byId.get(t.target);
    if(!a||!b.links.some(l=>l.target===t.target)||seen.has(t.key))continue;
    seen.add(t.key);
    const date=dateOf(t.posted),name=normalize(t.description||''),amount=-t.amount;
    if(date>today||!amount)continue;
    const current=date.startsWith(today.slice(0,7));
    if(!totals.has(a.currency))totals.set(a.currency,{currency:a.currency,posted_debits:0,excluded_transfers:0,credits:0});
    const total=totals.get(a.currency);
    if(transfer.test(name)){if(current)total.excluded_transfers++;continue}
    if(amount<0){if(current)total.credits=round(total.credits-amount);continue}
    if(current){
      total.posted_debits=round(total.posted_debits+amount);
      const row=debits.get(t.target)||{account:a.name,currency:a.currency,amount:0};
      row.amount=round(row.amount+amount);
      debits.set(t.target,row);
    }
    if(!name||name.length>80||/••••|^payment$|^unknown$|withdrawal|refund|pending|\d{6}/.test(name))continue;
    const key=JSON.stringify([t.target,name]);
    if(!groups.has(key))groups.set(key,[]);
    const rows=groups.get(key),prev=rows.at(-1);
    if(prev&&prev.date===date&&prev.amount===amount){
      if(days(today,date)<8)flags.push({reason:'Possible duplicate',account:a.name,merchant:name,date,amount,currency:a.currency});
      continue;
    }
    rows.push({date,amount,a,merchant:name});
  }
  const review=[];
  for(const rows of groups.values()){
    if(rows.length<2)continue;
    const {a,amount,date}=rows.at(-1),prev=rows.at(-2);
    const delta=days(date,prev.date);
    const cadence=delta>=26&&delta<=35?'monthly':delta>=6&&delta<=8?'weekly':delta>=85&&delta<=97?'quarterly':delta>=355&&delta<=375?'annual':null;
    if(!cadence||days(today,date)>delta+7)continue;
    const merchant=rows.at(-1).merchant;
    const known=(s.subscriptions||[]).find(u=>normalize(u.account)===normalize(a.name)&&normalize(u.merchant)===merchant&&u.currency===a.currency);
    if(known&&['ignored','cancelled'].includes(known.status))continue;
    if(amount>prev.amount)flags.push({reason:'Higher repeat charge',account:a.name,merchant,date,amount,previous:prev.amount,currency:a.currency});
    if(known||amount!==prev.amount)continue;
    const entry={account:a.name,merchant,currency:a.currency,amount,cadence,last_paid:date,source:'feed',status:'review'};
    if(accounts.filter(x=>normalize(x.name)===normalize(a.name)&&x.currency===a.currency).length===1)
      review.push(entry);
  }
  // Project only dated, confirmed subscriptions. This is a lower bound, never a spendable balance.
  const upcoming=(s.subscriptions||[]).filter(u=>u.status==='active'&&u.next_due&&days(u.next_due,today)>=0&&days(u.next_due,today)<=30)
    .sort((a,b)=>a.next_due.localeCompare(b.next_due))
    .map(({merchant,amount,currency,next_due,account})=>({merchant,amount,currency,next_due,account}));
  const latestPayment=a=>{
    const key=identity(a);
    if(!b?.links?.some(l=>l.target===key))return null;
    const t=(b.posted||[]).filter(x=>x.target===key&&x.amount>0&&
      /\b(payment[\s-]*(thank you|received)|paiement[\s-]*merci)\b/i.test(x.description)&&
      !/revers|refund|return|declin|cancel/i.test(x.description)).sort((x,y)=>y.posted-x.posted)[0];
    return t?{date:dateOf(t.posted),amount:t.amount,currency:a.currency}:null;
  };
  const statements=accounts.filter(a=>a.type==='credit').map(a=>({
    account:a.name,currency:a.currency,last_recorded_payment:latestPayment(a),due:a.statement?.due_date||null,
    status:!a.statement?.due_date?'statement needed':a.statement.due_date<today?'verify payment':'check statement',
    utilization_pct:a.statement?.credit_limit?round(100*a.balance/a.statement.credit_limit):null
  }));
  return {version:2,upcoming,coverage,statements,month:today.slice(0,7),debits_by_account:[...debits.values()],linked_activity:[...totals.values()],
    scope:'Posted debits on mapped accounts only. Known transfers excluded. Credits separate. Never add to reconciled monthly spend.',
    flags:flags.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30),review};
}
