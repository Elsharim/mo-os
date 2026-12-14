import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {validCardTicket} from '../api/mcp.js';
test('card downloads require a valid, brief, scoped signature',()=>{
  process.env.MOOS_MCP_TOKEN=randomUUID();
  const now=Date.now(),until=now+120000;
  const mac=createHmac('sha256',process.env.MOOS_MCP_TOKEN).update('private-task-card-v1:'+until).digest('hex');
  const ticket=until+'.'+mac;
  assert.ok(validCardTicket(ticket,now));
  for(const t of [null,'',ticket+'0',until+'.'+'a'.repeat(64),ticket.replace(String(until),String(until+1))])assert.ok(!validCardTicket(t,now));
  assert.ok(!validCardTicket(ticket,until));
  assert.ok(!validCardTicket(ticket,now-1));
});
