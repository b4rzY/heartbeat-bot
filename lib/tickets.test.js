import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketPermissions, openTicket } from './tickets.js';
test('ticket denies everyone and permits only requester, staff and bot', () => {
  const permissions = ticketPermissions({guildId:'guild',userId:'user',staffRoleId:'kings',botId:'bot'});
  assert.deepEqual(permissions.map(p=>p.id), ['guild','user','bot','kings']);
  assert.equal(permissions[0].deny, '1024');
  assert.equal(permissions[3].type, 0);
  assert.ok(permissions.slice(1).every(p => (BigInt(p.allow) & 1024n) !== 0n));
});
test('existing open ticket is reused without writes', async () => {
  const calls=[];
  const config={guildId:'guild',support:{staffRoleId:'kings',categoryId:'support',botId:'bot'}};
  const result=await openTicket({guild_id:'guild',member:{user:{id:'user'}}},config,async (method,path)=>{
    calls.push(method);return [{id:'ticket',parent_id:'support',topic:'heartbeat-ticket:user'}];
  });
  assert.match(result, /<#ticket>/);
  assert.deepEqual(calls,['GET']);
});
test('foreign guild cannot create ticket', async () => {
  const result=await openTicket({guild_id:'other',member:{user:{id:'user'}}},{guildId:'guild',support:{staffRoleId:'k',categoryId:'c',botId:'b'}},()=>{throw Error('unexpected request');});
  assert.equal(result,'Invalid ticket request.');
});
