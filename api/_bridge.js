import {createHash} from 'node:crypto';
import {identity,todayLA} from './_ledger.js';
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const hosts=['bridge.simplefin.org','beta-bridge.simplefin.org'];
function check(raw,claim=false){
  const u=new URL(raw);
  if(u.protocol!=='https:'||!hosts.includes(u.hostname)||u.port||u.search||u.hash||
    (claim?u.username||u.password||!/^\/simplefin\/claim\/[a-zA-Z0-9_.~-]+$/.test(u.pathname):
    !u.username||!u.password||!/^\/simplefin\/?$/.test(u.pathname)))throw Error('Invalid bridge URL');
  return u;
}
export async function claimToken(token){
  if(typeof token!=='string'||token.length>2048)throw Error('Invalid token');
  const u=check(Buffer.from(token,'base64').toString(),true);
  const r=await fetch(u,{method:'POST',redirect:'error',body:'',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Claim failed');
  return check((await r.text()).trim()).href;
}
export async function fetchAccounts(access){
  const u=check(access);
  const auth=Buffer.from(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)).toString('base64');
  u.username=u.password='';
  u.pathname='/simplefin/accounts';
  // Use overlapping four-week reads. Older posted rows remain in the local ledger.
  u.searchParams.set('start-date',Math.floor(Date.now()/1000)-28*86400);
  const r=await fetch(u,{redirect:'error',cache:'no-store',headers:{authorization:'Basic '+auth},signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(r.status===403?'reconnect':'unavailable');
  const data=await r.json();
  if(!Array.isArray(data.accounts))throw Error('unavailable');
  return data;
}
const clean=v=>String(v||'').replace(/\d(?:[ -]?\d){5,}/g,'••••').replace(/[\x00-\x1F]/g,' ').slice(0,90);
const local=sec=>new Date(sec*1000).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
const validTime=t=>Number.isSafeInteger(t)&&t>0&&t<=Math.floor(Date.now()/1000);
const numeric=v=>/^-?\d+(\.\d+)?$/.test(String(v))&&Number.isFinite(Number(v));
export const latestRows=s=>s.days[Object.keys(s.days).sort().at(-1)]?.accounts||[];
export function preview(data){
  return data.accounts.filter(a=>a.id&&numeric(a.balance)&&validTime(a['balance-date'])&&['CAD','USD','EUR','GBP'].includes(a.currency)).map(a=>({
    id:digest(String(a.id)),currency:a.currency,label:clean(a.org?.name)+' · '+clean(a.name),balance:Number(a.balance),date:local(a['balance-date'])
  }));
}
export function mapRows(mappings,accounts,options){
  if(!Array.isArray(mappings)||!mappings.length)throw Error('Choose accounts');
  const used=new Set();
  return mappings.map(({id,target,invert})=>{
    const row=accounts.find(x=>identity(x)===target);
    if(!row||!options.some(o=>o.id===id&&o.currency===row.currency)||used.has(id)||used.has(target)||typeof invert!=='boolean'||(invert&&row.type!=='credit'))throw Error('Check mapping');
    used.add(id);used.add(target);
    return {id,target,invert};
  });
}
export function ingest(s,data,rates={CAD:1}){
  const bank=s.bank, options=preview(data),now=Date.now(),previous=latestRows(s);
  const tx=new Map((bank.posted||[]).filter(x=>x.posted*1000>now-400*86400000).map(x=>[x.key,x]));
  const updates=[];
  bank.gaps=[];
  bank.warning=!!(data.errlist?.length||data.errors?.length||data['errors-v2']?.length);
  for(const m of bank.links){
    const a=data.accounts.find(a=>digest(String(a.id))===m.id);
    const old=previous.find(b=>identity(b)===m.target);
    const opt=options.find(o=>o.id===m.id);
    if(!a||!old||!opt||opt.currency!==old.currency||!Array.isArray(a.transactions)){
      bank.gaps.push(m.target);continue;
    }
    const balance=opt.balance*(m.invert?-1:1);
    const rate=old.currency==='CAD'?1:rates[old.currency];
    if(Date.parse(todayLA())-Date.parse(opt.date)>86400000)bank.gaps.push(m.target);
    if(!Number.isFinite(rate)||rate<=0||(opt.date<old.balance_date&&old.source!=='estimate')||(old.type==='credit'&&balance<0)){
      bank.gaps.push(m.target);
    }else{
      updates.push({...old,balance,cad:Math.round(balance*rate*100)/100,source:'feed',balance_date:opt.date});
    }
    for(const t of a.transactions){
      if(!t.id){bank.warning=true;continue;}
      const key=digest(JSON.stringify([m.id,t.id]));
      if(t.pending||!validTime(t.posted)||!numeric(t.amount)||t.posted*1000<now-400*86400000)continue;
      tx.set(key,{key,target:m.target,posted:t.posted,amount:Number(t.amount),description:clean(t.description)});
    }
  }
  if(updates.length){
    const date=todayLA();
    const rows=previous.map(x=>updates.find(u=>identity(u)===identity(x))||x);
    const net=rows.reduce((sum,x)=>sum+(['credit','loan'].includes(x.type)?-Math.abs(x.cad):x.cad),0);
    s.days[date]={accounts:rows,net_worth_cad:Math.round(net*100)/100,updated:new Date().toISOString()};
    for(const k of Object.keys(s.days).sort().slice(0,-400))delete s.days[k];
  }
  // Reserve capacity for the rest of the encrypted document. Keep the newest first.
  bank.posted=[];
  let budget=Math.min(450000,720000-Buffer.byteLength(JSON.stringify(s)));
  for(const t of [...tx.values()].sort((a,b)=>b.posted-a.posted)){
    budget-=Buffer.byteLength(JSON.stringify(t))+1;
    if(budget<0)break;
    bank.posted.push(t);
  }
  bank.limited=tx.size>bank.posted.length;
  if(bank.limited)bank.warning=true;
  bank.gaps=[...new Set(bank.gaps)];
  bank.checked=new Date().toISOString();
  bank.status=bank.gaps.length||bank.warning?'partial':'connected';
}
export function summary(s,full=false){
  const b=s.bank;
  if(!b)return {status:'off'};
  const stale=b.status==='connected'&&(!b.checked||Date.now()-Date.parse(b.checked)>36*36e5);
  return {status:stale?'stale':b.status,checked:b.checked,limited:b.limited,accounts:(b.links||[]).map(m=>{
    const a=latestRows(s).find(x=>identity(x)===m.target);
    const rows=(b.posted||[]).filter(t=>t.target===m.target);
    return {account:a?.name,currency:a?.currency,balance_date:a?.balance_date,more:!full&&rows.length>20,gap:b.gaps?.includes(m.target)||!a,count:rows.length,
      transactions:rows.slice(0,full?rows.length:20).map(t=>({date:local(t.posted),description:t.description,amount:t.amount}))};
  })};
}
