import test from 'node:test';
import assert from 'node:assert/strict';
import {createHoneypot} from './honeypot.js';
const config={guildId:'guild',channelId:'trap',staffRoleId:'king',botId:'bot',logChannelId:'logs'};
const message={guild_id:'guild',channel_id:'trap',id:'message',author:{id:'spam'}};
function harness({roles=[],owner='owner',fail=false}={}) {
 const calls=[];
 const handle=createHoneypot({config,log:()=>{},request:async(method,path,body)=>{
  calls.push({method,path,body});
  if(method==='GET'&&fail)throw Error('offline');
  if(path==='/guilds/guild')return {owner_id:owner};
  if(method==='GET')return {roles};
 }});
 return {handle,calls};
}
test('trap deletes message then kicks sender and privately logs without content',async()=>{
 const {handle,calls}=harness();await handle(message);
 assert.deepEqual(calls.filter(c=>c.method==='DELETE').map(c=>c.path),['/channels/trap/messages/message','/guilds/guild/members/spam']);
 assert.equal(calls.at(-1).path,'/channels/logs/messages');
 assert.deepEqual(calls.at(-1).body.allowed_mentions,{parse:[]});
 const count=calls.length;await handle(message);assert.equal(calls.length,count);
});
test('ordinary channels and foreign guilds never trigger moderation',async()=>{
 const {handle,calls}=harness();assert.equal(await handle({...message,channel_id:'chat'}),false);
 assert.equal(await handle({...message,guild_id:'foreign'}),false);assert.equal(calls.length,0);
});
test('Kings, guild owner and Heart Beat are exempt',async()=>{
 for(const options of [{roles:['king']},{owner:'spam'}]){
  const {handle,calls}=harness(options);await handle(message);assert.equal(calls.some(c=>c.method==='DELETE'),false);
 }
 const {handle,calls}=harness();await handle({...message,author:{id:'bot'}});assert.equal(calls.length,0);
});
test('unavailable membership information never causes a kick',async()=>{
 const {handle,calls}=harness({fail:true});await handle(message);assert.equal(calls.some(c=>c.method==='DELETE'),false);
});
test('webhook spam is deleted but no nonexistent member is kicked',async()=>{
 const {handle,calls}=harness();await handle({...message,webhook_id:'webhook'});
 assert.equal(calls.filter(c=>c.method==='DELETE').length,1);
 assert.equal(calls.some(c=>c.path.includes('/members/')),false);
});
