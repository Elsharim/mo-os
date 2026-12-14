import test from 'node:test';
import assert from 'node:assert/strict';
import {insights} from '../api/_insights.js';
import {ingest,summary,mapRows,preview} from '../api/_bridge.js';
import {identity,todayLA} from '../api/_ledger.js';
import cron from '../api/bank-sync.js';
const row={name:'Card',institution:'Demo',type:'credit',currency:'CAD',balance:100,source:'estimate',balance_date:'2026-02-01'};
const target=identity(row);
function report(entries,subscriptions=[]){
 const posted=entries.map(([d,amount,description],i)=>({key:String(i),target,posted:Date.parse(d+'T18:00Z')/1000,amount,description}));
 return insights({bank:{links:[{target}],posted},subscriptions},[row],'2026-02-10');
}
test('repayments excluded, credits separate, repeated debits reviewed only',()=>{
 const entries=[['2026-01-05',-60,'Tools'],['2026-02-05',-60,'Tools'],['2026-02-06',-60,'Credit card payment'],['2026-02-06',15,'Refund']];
 const r=report(entries);
 assert.equal(r.review.length,1);
 assert.equal(r.review[0].status,'review');
 assert.equal(report(entries,[{...r.review[0],status:'ignored'}]).review.length,0);
 assert.equal(r.coverage[0].reason,'estimate');
 assert.equal(r.statements[0].status,'statement needed');
 assert.deepEqual(r.linked_activity,[{currency:'CAD',posted_debits:60,excluded_transfers:1,credits:15}]);
});
test('different charge IDs still count and are flagged',()=>{
 const r=report([['2026-01-05',-10,'Tool'],['2026-02-05',-20,'Tool'],['2026-02-05',-20,'Tool']]);
 assert.equal(r.flags.length,2);assert.equal(r.linked_activity[0].posted_debits,40);
});
test('foreign balances require same currency and verified rate, preserve dated history',()=>{
 const today=todayLA(), usd={...row,currency:'USD',balance_date:today,cad:130};
 const raw={accounts:[{id:'usd',currency:'USD',balance:'-50','balance-date':Math.floor(Date.now()/1000)-1,transactions:[]}]};
 const opt=preview(raw),links=[{id:opt[0].id,target:identity(usd),invert:true}];
 assert.throws(()=>mapRows([{...links[0],target}],[row],opt));
 const s={days:{[today]:{accounts:[usd]}},bank:{links:mapRows(links,[usd],opt),posted:[{key:'old',posted:Date.now()/1000-120*86400,target:identity(usd)}]}};
 ingest(s,raw);assert.equal(summary(s).status,'partial');assert.equal(usd.cad,130);
 ingest(s,raw,{USD:1.4});assert.equal(s.days[today].net_worth_cad,-70);
 assert.equal(summary(s).accounts[0].count,1);
 s.bank.checked='2020-01-01';assert.equal(summary(s).status,'stale');
});
test('off and unauthorized syncs are never reported successful',async t=>{
 const before=process.env.CRON_SECRET;process.env.CRON_SECRET='fixture';
 t.after(()=>{if(before===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=before});
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
 const res={setHeader(){},status(n){this.n=n;return this},json(x){this.x=x},end(){}};
 await cron({method:'GET',headers:{}},res);assert.equal(res.n,401);
 await cron({method:'GET',headers:{authorization:'Bearer fixture'}},res);
 assert.equal(res.n,503);assert.equal(res.x.status,'off');
});
test('only confirmed dated renewals within 30 days',()=>{
 const a={merchant:'Demo',status:'active',next_due:'2026-03-10'};
 assert.equal(report([],[a,{...a,status:'review'},{...a,next_due:'2026-03-14'},{...a,next_due:'2026-01-01'}]).upcoming.length,1);
});
