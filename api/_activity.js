import {day,identity} from './_ledger.js';

// Independent snapshot, never included in bank transaction or cash-flow totals.
function label(s) {
  if(typeof s!=='string')throw Error('Missing activity label');
  return s.replace(/\d(?:[ -]?\d){5,}/g,'…').replace(/[\x00-\x1f]/g,' ').slice(0,80);
}
export function recordActivity(s,updates,entries,date){
  if(!Array.isArray(entries)||entries.length>30||entries.length===0)throw Error('Check activity');
  const archive=s.external_activity??={}, seen=new Set();
  for(const e of entries){
    const id=identity(e);
    const row=updates.find(x=>identity(x)===id);
    if(!row||row.source!=='feed'||seen.has(id)||s.bank?.links?.some(l=>l.target===id))throw Error('Check activity target');
    seen.add(id);
    const start=day(e.start,date);
    if(archive[id]?.as_of>row.balance_date||!Array.isArray(e.rows)||e.rows.length>500||
       !['cash','investment'].includes(e.kind)||typeof e.complete!=='boolean')throw Error('Check activity window');
    const rows=e.rows.map(t=>{
      if(day(t.date,date)<start||!Number.isFinite(t.amount)||!/^[A-Z]{3}$/.test(t.currency))throw Error('Check activity row');
      return {date:t.date,amount:t.amount,currency:t.currency,description:label(t.description),category:label(t.category)};
    }).sort((a,b)=>b.date.localeCompare(a.date));
    if(!e.complete&&archive[id]){
      archive[id].incomplete=true;
      continue;
    }
    archive[id]={start,through:date,as_of:row.balance_date,checked:new Date().toISOString(),kind:e.kind,incomplete:!e.complete,rows};
  }
  if(Buffer.byteLength(JSON.stringify(archive))>150000)throw Error('Activity too large');
}
export function activitySummary(s,accounts,full){
  const records=[];
  for(const a of accounts){
    const e=s.external_activity?.[identity(a)];
    if(!e)continue;
    records.push({account:a.name,currency:a.currency,...e,count:e.rows.length,more:!full&&e.rows.length>20,rows:full?e.rows:e.rows.slice(0,20)});
  }
  return records;
}
