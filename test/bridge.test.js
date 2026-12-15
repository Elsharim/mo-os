import test from 'node:test';
import assert from 'node:assert/strict';
import {claimToken,fetchAccounts,preview,mapRows,ingest,summary} from '../api/_bridge.js';
import {bankAction,moneySummary,logMoney} from '../api/_money.js';
import {identity,todayLA} from '../api/_ledger.js';
const today=todayLA(),now=Math.floor(Date.now()/1000)-30;
const row={name:'Checking',institution:'Example',type:'cash',currency:'CAD',source:'estimate',balance_date:today,balance:10,cad:10};
const card={...row,name:'Credit',type:'credit'};
const posted={id:'first',posted:now,amount:'-10.70',description:'Cafe'};
const item={id:'a',name:'Checking',currency:'CAD',balance:'21.00','balance-date':now,transactions:[posted,posted,{...posted,id:'hold',pending:true},{...posted,id:'zero',posted:0}]};
const data={accounts:[item,{...item,id:'b',balance:'-12'}]};
const links=preview(data).map(({id},i)=>({id,target:identity([row,card][i]),invert:i===1}));
test('only approved hosts and paths can receive tokens',async()=>{
 for(const url of ['https://bridge.simplefin.org.evil.invalid/simplefin/claim/a','https://bridge.simplefin.org/other','http://bridge.simplefin.org/simplefin/claim/a']){
   await assert.rejects(claimToken(Buffer.from(url).toString('base64')),/Invalid/);
 }
 await assert.rejects(fetchAccounts('https://test:test@localhost/simplefin'),/Invalid/);
});
test('matches, posted transaction dedupe, partial results and retained dates',()=>{
 const s={days:{[today]:{accounts:[row,card]}},bank:{links}};
 assert.throws(()=>mapRows([links[0],links[0]],[row,card],preview(data)));
 ingest(s,data);ingest(s,data);
 assert.deepEqual(s.days[today].accounts.map(x=>x.balance),[21,12]);
 assert.equal(s.days[today].net_worth_cad,9);
 assert.equal(s.bank.posted.length,2);
 ingest(s,{accounts:[{...item,balance:'30'}]});
 assert.equal(summary(s).status,'partial');
 assert.equal(summary(s).accounts[1].gap,true);
 assert.deepEqual(s.days[today].accounts.map(x=>x.balance),[30,12]);
});
test('encrypted setup, refresh, readback, revoked access and disconnect',async t=>{
 const saved=process.env.WHOOP_STORE_SECRET;process.env.WHOOP_STORE_SECRET='fixture';
 t.after(()=>{if(saved===undefined)delete process.env.WHOOP_STORE_SECRET;else process.env.WHOOP_STORE_SECRET=saved;});
 let doc,revoked=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const u=new URL(url);
  if(u.hostname==='bridge.simplefin.org'){
    assert.equal(opts.redirect,'error');
    if(u.pathname.includes('claim'))return new Response('https://fixture:password@bridge.simplefin.org/simplefin');
    assert.equal(u.username,'');assert.match(opts.headers.authorization,/^Basic /);
    return revoked?new Response(null,{status:403}):Response.json(data);
  }
  if(u.hostname.includes('frankfurter'))return Response.json({rates:{}});
  if(opts?.method==='PATCH')doc={...JSON.parse(opts.body),updateTime:'v1'};
  return doc?Response.json(doc):new Response(null,{status:404});
 });
 await logMoney({accounts:[row,card]});
 const token=Buffer.from('https://bridge.simplefin.org/simplefin/claim/test').toString('base64');
 const pre=await bankAction('connect',{token});
 assert.equal(pre.options.length,2);
 await bankAction('map',{links});
 await logMoney({accounts:[row,card]});
 const m=await moneySummary();
 assert.equal(m.net_worth_cad,9);
 assert.equal(m.bank_feed.accounts[0].transactions[0].description,'Cafe');
 assert.doesNotMatch(JSON.stringify([pre,m,doc]),/password|simplefin\.org/);
 const stamp=Date.now();
 t.mock.method(Date,'now',()=>stamp+7200000);
 revoked=true;
 assert.equal((await bankAction('sync')).status,'reconnect');
 assert.equal((await moneySummary()).net_worth_cad,9);
 await bankAction('disconnect');
 assert.equal((await moneySummary()).bank_feed.status,'off');
});

test('rolling reads stay within four weeks and preserve previous history and warnings',async t=>{
 const start=Math.floor(Date.now()/1000);
 t.mock.method(globalThis,'fetch',async url=>{
   const since=Number(new URL(url).searchParams.get('start-date'));
   assert.ok(since>=start-28*86400 && since<=Math.floor(Date.now()/1000)-28*86400);
   return Response.json(data);
 });
 const s={days:{[today]:{accounts:[row,card]}},bank:{links}};
 const earlier={...posted,id:'earlier',posted:now-40*86400};
 ingest(s,{accounts:[{...item,transactions:[earlier]},data.accounts[1]],errors:['range warning']});
 assert.equal(summary(s).status,'partial');
 ingest(s,await fetchAccounts('https://fixture:password@bridge.simplefin.org/simplefin'));
 assert.equal(summary(s).status,'connected');
 assert.equal(summary(s).accounts[0].count,2);
 for(const key of ['errlist','errors','errors-v2']){
   ingest(s,{...data,[key]:['provider issue']});
   assert.equal(summary(s).status,'partial');
 }
});
