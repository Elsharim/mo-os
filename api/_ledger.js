const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g,' ');
export const identity = a => JSON.stringify([norm(a.institution), norm(a.name), a.currency]);
export const todayLA = () => new Date().toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
export function day(s, max='9999-12-31') {
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || s > max || !Number.isFinite(Date.parse(s)) ||
      new Date(s).toISOString().slice(0,10)!==s) throw Error('Check date or future observation');
  return s;
}
function label(s) {
  if(typeof s!=='string'||!s.trim()||s.length>80||/(?:\d[ -]?){6}/.test(s)) throw Error('Use short labels without account numbers');
  return s.trim();
}
function amount(v) {
  if(!Number.isFinite(v)||v<0) throw Error('Check amount');
  return Math.round(v*100)/100;
}
export const sources=['feed','statement','export','bank','estimate','unknown'];
export function mergeAccounts(previous, updates, date) {
  const rows=new Map(previous.map(x=>[identity(x),x])), seen=new Set();
  for(const x of updates){
    const id=identity(x), old=rows.get(id);
    if(old && old.type!==x.type) throw Error('Keep the saved account type');
    if(seen.has(id)) throw Error('Duplicate account');
    seen.add(id);
    if(!old && previous.length && x.new_account!==true) throw Error('Match existing account labels or explicitly flag new_account');
    const source=x.source||'unknown';
    if(!sources.includes(source)) throw Error('Check source');
    const asOf=x.balance_date ? day(x.balance_date,date) : null;
    if(source!=='unknown'&&!asOf) throw Error('Include the actual balance date');
    if(old?.balance_date && (!asOf || asOf<old.balance_date)) throw Error('Older or undated balance');
    if(old?.balance_date===asOf && old?.source && !['estimate','unknown'].includes(old.source) && ['estimate','unknown'].includes(source)) throw Error('Keep verified balance');
    const row={...x,source,balance_date:asOf};
    delete row.new_account;
    if(old?.statement) row.statement=old.statement;
    if(x.statement){
      if(x.type!=='credit') throw Error('Statement requires credit account');
      const b=x.statement, issued=day(b.statement_date,date);
      if(issued<old?.statement?.statement_date) throw Error('Older statement');
      row.statement={statement_date:issued};
      if(b.due_date){
        if(day(b.due_date)<issued) throw Error('Check due date');
        row.statement.due_date=b.due_date;
      }
      for(const k of ['minimum_due','statement_balance','credit_limit']) if(b[k]!=null) row.statement[k]=amount(b[k]);
    }
    rows.set(id,row);
  }
  return [...rows.values()];
}

export function upsertSubscriptions(existing=[], updates, accounts, date) {
  const key=x=>JSON.stringify([norm(x.account),norm(x.merchant),x.currency,x.cadence]);
  const rows=new Map(existing.map(x=>[key(x),x]));
  for(const u of updates){
    const merchant=label(u.merchant), account=label(u.account);
    if(accounts.filter(a=>norm(a.name)===norm(account)&&a.currency===u.currency).length!==1) throw Error('Use a unique account label and its currency');
    if(!['monthly','annual','weekly','quarterly'].includes(u.cadence)||!['review','active','ignored','cancelled'].includes(u.status)||
       !['export','statement','feed','receipt','manual'].includes(u.source)) throw Error('Check subscription classification');
    const id=key(u), old=rows.get(id);
    const item={merchant,account,currency:u.currency,cadence:u.cadence,status:u.status,source:u.source,
      amount:amount(u.amount),last_paid:day(u.last_paid,date)};
    if(!item.amount) throw Error('Expected a paid amount');
    if(u.next_due){
      if(day(u.next_due)<=item.last_paid) throw Error('Check renewal date');
      item.next_due=u.next_due;
    }
    if(old && (item.last_paid<old.last_paid || (item.status==='review'&&old.status!=='review'))) continue;
    rows.set(id,item);
  }
  if(rows.size>500) throw Error('Subscription storage limit');
  return [...rows.values()];
}

// Older clients only expose the note field for source annotations. Decode
// evidence only. Account identity and balance still come from the typed rows.
export function withEvidence(input){
  if(typeof input.note!=='string'||!input.note.startsWith('evidence-v1:'))return input;
  const evidence=JSON.parse(input.note.slice('evidence-v1:'.length));
  const rows=input.accounts||[], dates=evidence.balances||[];
  if(!Array.isArray(rows)||!Array.isArray(dates)||dates.length!==rows.length||
     (evidence.subscriptions&&!Array.isArray(evidence.subscriptions))) throw Error('Mismatch in evidence rows');
  const accounts=rows.map((row,i)=>{
    const {name,currency,source,balance_date,statement}=dates[i];
    if(name!==row.name||currency!==row.currency||!source||!balance_date) throw Error('Match evidence to account in order');
    return {...row,source,balance_date,statement};
  });
  return {...input,accounts,note:undefined,subscriptions:evidence.subscriptions||input.subscriptions};
}
