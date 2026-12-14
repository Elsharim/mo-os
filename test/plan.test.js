import test from 'node:test';
import assert from 'node:assert/strict';
import '../task-plan.js';
import {taskCard} from '../api/_taskcard.js';
const now=Date.parse('2026-06-10T10:00:00-07:00');
const tasks=['A','B','C','D'].map((name,i)=>({name,priority:'P1',order:i}));
test('short list, preserves overflow and excludes linked copies',()=>{
 const p=TaskPlan.plan([...tasks,{name:'copy',duplicateOf:'original'},{name:'reply',waiting:true},{status:'completed'}],[],now);
 assert.deepEqual(p.P1.map(t=>t.name),['A','B','C']);
 assert.equal(p.P2[0].name,'D');
 assert.equal(p.W.length,1);
});
test('calendar match promotes prep, manual and future work stay put',()=>{
 const sample={name:'Prepare Finch call',priority:'P2'};
 const event={title:'Finch meeting',start_iso:new Date(now+3600000).toISOString()};
 const p=TaskPlan.plan([sample,{...sample,manual:true},{...sample,when:new Date(now+86400000).toISOString()}],[event],now);
 assert.equal(p.P1.length,1);assert.equal(p.P2.length,2);
});
test('renders PNG with long names',async()=>{
 const bytes=await taskCard([...tasks,{name:'long '.repeat(50)}],[],now);
 assert.equal(bytes.subarray(1,4).toString(),'PNG');
});
