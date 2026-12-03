import test from 'node:test';
import assert from 'node:assert/strict';
import {canClose,closeTicket,renderTranscript} from './ticket-close.js';
const owner='413632141818068993';
const config={guildId:'guild',support:{categoryId:'tickets',staffRoleId:'king'}};
const channel={id:'channel',guild_id:'guild',parent_id:'tickets',topic:`heartbeat-ticket:${owner}`,permission_overwrites:[{id:owner,type:1,allow:'68608',deny:'0'}]};
const interaction={guild_id:'guild',channel_id:'channel',member:{user:{id:owner},roles:[]},data:{components:[]}};
test('only requester and Kings can close a genuine ticket',()=>{
 assert.equal(canClose(interaction,channel,config),true);
 assert.equal(canClose({...interaction,member:{user:{id:'other'},roles:[]}},channel,config),false);
 assert.equal(canClose({...interaction,member:{user:{id:'staff'},roles:['king']}},channel,config),true);
 assert.equal(canClose(interaction,{...channel,parent_id:'public'},config),false);
});
test('transcript sorts messages and includes attachment references',()=>{
 const text=renderTranscript([{id:'2',content:'second',author:{id:'a'},attachments:[{filename:'log.txt',url:'https://example.com/log'}]},{id:'1',content:'first'}],{channel,owner,closer:owner,reason:''});
 assert.ok(text.indexOf('first')<text.indexOf('second'));assert.match(text,/log.txt/);assert.match(text,/Not provided/);
});
for(const dmFails of [false,true])test(`closing without reason preserves history; DM failure=${dmFails}`,async()=>{
 const calls=[];
 const request=async(method,path,body)=>{
  calls.push({method,path,body});
  if(method==='GET'&&path==='/channels/channel')return channel;
  if(method==='GET')return [];
  if(path==='/users/@me/channels'){if(dmFails)throw Error('blocked DMs');return {id:'dm'};}
 };
 const result=await closeTicket(interaction,config,request);
 assert.equal(calls.some(c=>c.method==='DELETE'),false);
 const update=calls.find(c=>c.method==='PATCH');
 assert.equal(update.body.topic,`heartbeat-ticket-closed:${owner}`);
 assert.ok(BigInt(update.body.permission_overwrites[0].deny)&2048n);
 if(dmFails)assert.match(result,/could not be delivered/);
 else assert.ok(calls.find(c=>c.path==='/channels/dm/messages').body instanceof FormData);
});
