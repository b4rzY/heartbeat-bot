import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler, questionFrom, GUILD_ID} from './handler.js';
const message = () => ({id:'123', guildId:GUILD_ID, author:{bot:false}, content:'<@42> error 410', mentions:{users:new Map([['42',{}]])}});
test('Heart Beat role mentions use the same answer path', () => {
  const roles=new Map([['1555637029558026393',{}]]);
  assert.equal(questionFrom({...message(),content:'<@&1555637029558026393> loader outdated',mentions:{users:new Map(),roles}},'42'),'loader outdated');
});
test('only human mentions in our guild are handled', () => {
  assert.equal(questionFrom(message(),'42'),'error 410');
  assert.equal(questionFrom({...message(),guildId:'other'},'42'),null);
  assert.equal(questionFrom({...message(),author:{bot:true}},'42'),null);
  assert.equal(questionFrom({...message(),webhookId:'1'},'42'),null);
  assert.equal(questionFrom({...message(),mentions:{users:new Map()}},'42'),null);
});
test('typing precedes inference and replies do not ping users', async () => {
  const calls=[];
  const handle=createHandler({botId:'42',log:()=>{},answer:async q=>{calls.push(q);return {answer:'Reset link expired.'};}});
  await handle({...message(),channel:{sendTyping:async()=>calls.push('typing'),send:async body=>calls.push(body)}});
  assert.equal(calls[0],'typing');assert.equal(calls[1],'error 410');
  assert.equal(calls[2].nonce,'123');assert.equal(calls[2].enforceNonce,true);
  assert.deepEqual(calls[2].allowedMentions,{parse:[],repliedUser:false});
});
test('API failure still produces a short reply', async () => {
  let reply;
  await createHandler({botId:'42',log:()=>{},answer:async()=>{throw Error('offline');}})({...message(),channel:{sendTyping:async()=>{},send:async body=>{reply=body;}}});
  assert.match(reply.content,/private support ticket/);
});
