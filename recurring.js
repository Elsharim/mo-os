// Parse one account locally. Only user-selected recurring items leave this device.
export function candidates(csv, account, order, positive) {
  const rows=[];
  let row=[], field='', quoted=false;
  for(let i=0;i<=csv.length;i++){
    const c=csv[i]??'\n';
    if(c==='"'){
      if(quoted&&csv[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&(c===','||c==='\n')){
      row.push(field.trim());field='';
      if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[];}
    }else field+=c;
  }
  if(quoted||!rows.length) throw Error('Choose a comma-separated account export.');
  const header=rows[0].map(x=>x.toLowerCase());
  const col=re=>header.findIndex(x=>re.test(x));
  let date=col(/^(transaction date|posted date|posting date|date)$/), merchant=col(/^(description( 1)?|merchant|payee|transaction description)$/);
  let debit=col(/^(debit( amount)?|withdrawals?|money out)$/), value=col(new RegExp('^('+account.currency+' \\$|amount|transaction amount|amount \\('+account.currency+'\\))$','i'));
  if(date===-1 && /^\d+[/-]/.test(header[0])&&header.length===5){date=0;merchant=1;debit=2;}
  else rows.shift();
  if(date<0||merchant<0||(debit<0&&value<0)) throw Error('Need date, description and debit or amount columns. Check the currency.');
  const charges=new Map();
  for(const r of rows){
    const raw=r[debit>=0?debit:value]?.replace(/[$, ]/g,'');
    const amount=Number(raw)*(debit>=0||positive?1:-1);
    const name=r[merchant]?.trim().replace(/\s+/g,' ').toUpperCase();
    if(!name||!Number.isFinite(amount)||amount<=0||/TRANSFER|PAYMENT RECEIVED|CREDIT CARD PAYMENT|REFUND|PENDING|WITHDRAWAL|\d{6}/.test(name)) continue;
    let [a,b,c]=String(r[date]).split(/[-/]/);
    if(!c) continue;
    const [y,m,d]=a.length===4?[a,b,c]:order==='DMY'?[c,b,a]:[c,a,b];
    const iso=[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
    if(!/^\d{4}-\d\d-\d\d$/.test(iso)||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso) continue;
    const id=JSON.stringify([name,amount]);
    if(!charges.has(id)) charges.set(id,{name,amount,dates:new Set()});
    charges.get(id).dates.add(iso);
  }
  const results=[];
  for(const {name,amount,dates} of charges.values()){
    const sorted=[...dates].sort(),last=sorted.at(-1);
    const gap=(Date.parse(last)-Date.parse(sorted.at(-2)))/86400000;
    const cadence=gap>=26&&gap<=35?'monthly':gap>=360&&gap<=370?'annual':gap>=87&&gap<=95?'quarterly':gap===7&&sorted.length>=3?'weekly':null;
    if(cadence) results.push({merchant:name,amount,cadence,last_paid:last,source:'export',status:'review',account:account.name,currency:account.currency});
  }
  return results;
}
