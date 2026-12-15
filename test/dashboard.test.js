import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.split('<script>').at(-1).split('</script>')[0];

test('dashboard script parses',()=>{new Function(script)});

test('currency preference preserves payout rates and groups earnings by month',()=>{
  const src=script.slice(script.indexOf('let mnTab='),script.indexOf('function renderMoney()'));
  const data={tax:{year:2026,payouts:[
    {date:'2026-02-03',currency:'USD',amount:100,cad:130},
    {date:'2026-02-26',currency:'USD',amount:200,cad:270},
    {date:'2026-02-27',currency:'USD',amount:20,cad:28}
  ]},fx:{rates:{CAD:1,USD:1.5}}};
  const before=JSON.stringify(data);
  const ctx={window:{addEventListener(){}},location:{},esc:String,data,
    isoDay:d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
  const result=runInNewContext(src+`
    mnTab='income';
    const ca=moneyHTML(data), usdTotal=mnConvert(300,'CAD','USD');
    mnCurrency='USD';
    const us=moneyHTML(data);
    ({ca,us,usdTotal,months:mnPayouts(data)})
  `,ctx);
  assert.equal(result.months.length,2);
  assert.equal(result.months[0].key,'2026-01');
  assert.equal(result.months[1].CAD,298);
  assert.equal(result.usdTotal,200);
  assert.match(result.ca,/\$428\.00/);
  assert.match(result.us,/\$320\.00/);
  assert.equal(JSON.stringify(data),before);
});

test('recent income uses the last three months and the net worth target stays fixed in CAD',()=>{
  const src=script.slice(script.indexOf('let mnTab='),script.indexOf('function renderMoney()'));
  const result=runInNewContext(src+`
    mnFX={rates:{CAD:1,USD:2}};
    const rows=[900,200,300,400].map((CAD,i)=>({key:'2026-0'+(i+1),CAD,USD:CAD/2}));
    const recent=mnRecent(rows),goal=mnGoal({net_worth_cad:25000});
    mnCurrency='USD';
    returnValues=[recent,goal,mnRecent(rows),mnGoal({net_worth_cad:25000}),mnSubGroup({status:'ignored'})];
  `,{location:{},window:{addEventListener(){}},esc:String,returnValues:null});
  assert.match(result[0],/300\.00/);
  assert.match(result[1],/25\.0%/);
  assert.match(result[2],/150\.00/);
  assert.match(result[3],/50,000\.00 USD/);
  assert.match(result[3],/25\.0%/);
  assert.equal(result[4],'hidden');
});
