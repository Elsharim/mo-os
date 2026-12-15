import test from 'node:test';
import assert from 'node:assert/strict';
import {recordActivity,activitySummary} from '../api/_activity.js';
import {identity} from '../api/_ledger.js';
const date='2026-01-01',a={institution:'Example',name:'Savings',currency:'CAD',balance_date:date,source:'feed'};
const t={date,amount:1,currency:'CAD',description:'Shop 123456789',category:'shopping'};
const x={...a,start:date,kind:'cash',complete:true,rows:Array(21).fill(t)};
test('activity is idempotent, bounded, redacted and segregated',()=>{
 const s={};for(let i=0;i<2;i++)recordActivity(s,[a],[x],date);
 const [v]=activitySummary(s,[a],false);
 assert.equal(v.rows.length,20);assert.equal(v.more,true);assert.equal(v.count,21);
 assert.doesNotMatch(JSON.stringify(v),/123456789/);
 recordActivity(s,[a],[{...x,complete:false,rows:[]}],date);
 assert.equal(activitySummary(s,[a],true)[0].rows.length,21);
 assert.equal(activitySummary(s,[a],true)[0].incomplete,true);
 assert.throws(()=>recordActivity({bank:{links:[{target:identity(a)}]}},[a],[x],date));
 assert.throws(()=>recordActivity({},[a],[x,x],date));
 assert.throws(()=>recordActivity({},[a],[{...x,rows:[{...t,amount:null}]}],date));
});

import {insights} from '../api/_insights.js';
test('card payments never imply statement dates or include reversals and refunds',()=>{
 const card={...a,type:'credit',name:'Card'};
 const target=identity(card);
 const bank={links:[{target}],posted:['PAYMENT - THANK YOU / PAIEMENT - MERCI','Payment received reversal','Refund'].map((description,i)=>({target,description,amount:25+i,posted:1767254400+i*86400,key:String(i)}))};
 const record=insights({bank},[card],'2026-01-04').statements[0];
 assert.equal(record.last_recorded_payment.amount,25);
 assert.equal(record.due,null);
 assert.equal(record.status,'statement needed');
 assert.equal(insights({},[card],date).statements[0].last_recorded_payment,null);
});
