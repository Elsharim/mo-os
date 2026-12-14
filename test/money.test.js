import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeAccounts,upsertSubscriptions} from '../api/_ledger.js';
import {candidates} from '../recurring.js';
import {logMoney,moneySummary} from '../api/_money.js';
const date='2025-03-05',card={institution:'Example',name:'Blue',type:'credit',currency:'CAD',balance:30,source:'statement',balance_date:date};
const cash={...card,type:'cash',name:'Green',balance:0};
test('partial balances, date regression and duplicate protections',()=>{
  assert.deepEqual(mergeAccounts([card,cash],[cash],date),[card,cash]);
  for(const changes of [[cash,cash],[{...cash,balance_date:'2025-03-01'}],[{...cash,name:'Changed'}],[{...cash,source:'estimate'}]])
    assert.throws(()=>mergeAccounts([cash],changes,date));
});
test('recurring evidence stays separated from confirmed plans',()=>{
  const rows=candidates('Date,Description,Amount\n01/04/2025,"SaaS, Inc",-2\n02/04/2025,"SaaS, Inc",-2\n02/04/2025,"SaaS, Inc",-2\n01/04/2025,Refund,2\n02/04/2025,Refund,2',card,'MDY',false);
  assert.equal(rows.length,1);
  const active=upsertSubscriptions([],[{...rows[0],status:'active'}],[card],date);
  assert.deepEqual(upsertSubscriptions(active,rows,[card],date),active);
  assert.throws(()=>upsertSubscriptions(active,[{...rows[0],currency:'USD'}],[card],date));
});
test('headerless debit and split currencies',()=>{
  assert.equal(candidates('01/04/2025,Music,10,,30\n02/04/2025,Music,10,,20',cash,'MDY',false).length,1);
  const csv='Transaction Date,Description 1,CAD $,USD $\n2025-01-01,Example,-10,\n2025-02-01,Example,-10,';
  assert.equal(candidates(csv,card,'MDY',false).length,1);
  assert.equal(candidates(csv,{...card,currency:'USD'},'MDY',false).length,0);
});
test('encrypted round trip retains zero, statements and original source dates',async t=>{
  const original=process.env.WHOOP_STORE_SECRET;
  process.env.WHOOP_STORE_SECRET='synthetic-fixture';
  t.after(()=>{if(original===undefined)delete process.env.WHOOP_STORE_SECRET;else process.env.WHOOP_STORE_SECRET=original;});
  let doc;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.includes('frankfurter'))return Response.json({rates:{}});
    if(opts?.method==='PATCH'){
      assert.ok(url.includes(doc?'currentDocument.updateTime=':'currentDocument.exists=false'));
      doc={...JSON.parse(opts.body),updateTime:'2025-03-05T00:00:00Z'};
    }
    return doc?Response.json(doc):new Response(null,{status:404});
  });
  await logMoney({date,accounts:[cash,{...card,statement:{statement_date:date,due_date:'2025-03-20'}}]});
  await logMoney({date:'2025-03-06',accounts:[cash]});
  await logMoney({subscriptions:[{account:card.name,merchant:'Music',amount:5,currency:'CAD',source:'receipt',status:'active',last_paid:date,cadence:'monthly'}]});
  const d=await moneySummary();
  assert.equal(d.accounts.length,2);
  assert.equal(d.accounts[1].statement.due_date,'2025-03-20');
  assert.equal(d.accounts[1].balance_date,date);
  assert.equal(d.net_worth_cad,-30);
  assert.equal(d.subscriptions.length,1);
  assert.equal(d.as_of,'2025-03-06');
  assert.ok(!JSON.stringify(doc).includes('Music'));
});

test('legacy client can annotate balances but cannot substitute them',async()=>{
  const {withEvidence}=await import('../api/_ledger.js');
  const note='evidence-v1:'+JSON.stringify({balances:[{...card,balance:999}]});
  const result=withEvidence({accounts:[card],note});
  assert.equal(result.accounts[0].balance,30);
  assert.equal(result.note,undefined);
  assert.throws(()=>withEvidence({accounts:[cash],note}));
  assert.throws(()=>withEvidence({accounts:[],note}));
  assert.equal(withEvidence({accounts:[cash],note:'ordinary'}).note,'ordinary');
});
