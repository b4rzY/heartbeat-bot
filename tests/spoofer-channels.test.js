import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureSpooferChannels,SPOOFER_ACCESS_ROLE} from '../lib/spoofer-channels.js';

const guildId='471138099871744030';
const botId='123456789012345678';
const VIEW=1n<<10n,SEND=1n<<11n;

function fixture() {
  const roles=[],channels=[],writes=[];
  let next=1;
  const discord=async(method,path,body)=>{
    assert.equal(method,'POST');
    writes.push({path,body});
    const id=String(next++);
    if(path.endsWith('/roles'))return {id,...body};
    if(path.endsWith('/channels'))return {id,...body,parent_id:body.parent_id??null};
    throw Error('Unexpected Discord path');
  };
  const run=()=>ensureSpooferChannels({discord,guildId,botId,roles,channels});
  return {roles,channels,writes,run};
}

test('creates a subscription-only role and private category, updates and chat',async()=>{
  const f=fixture(),ids=await f.run();
  assert.equal(f.roles[0].name,SPOOFER_ACCESS_ROLE);
  assert.equal(f.roles[0].permissions,'0');
  assert.equal(f.roles[0].mentionable,false);
  assert.equal(f.writes.length,4);
  assert.deepEqual(f.channels.map(channel=>channel.name),['❤️ HWID SPOOFER','hwid-spoofer-updates','hwid-spoofer-chat']);
  assert.equal(ids.roleId,f.roles[0].id);
  assert.equal(ids.categoryId,f.channels[0].id);
  assert.equal(ids.updatesId,f.channels[1].id);
  assert.equal(ids.chatId,f.channels[2].id);
  for(const channel of f.channels){
    const everyone=channel.permission_overwrites.find(entry=>entry.id===guildId);
    const member=channel.permission_overwrites.find(entry=>entry.id===ids.roleId);
    assert.ok(BigInt(everyone.deny)&VIEW,`${channel.name} must deny public viewing`);
    assert.ok(BigInt(member.allow)&VIEW,`${channel.name} must allow a subscribed member`);
  }
  const updatesRole=f.channels[1].permission_overwrites.find(entry=>entry.id===ids.roleId);
  assert.ok(BigInt(updatesRole.deny)&SEND,'members cannot post updates');
  const chatRole=f.channels[2].permission_overwrites.find(entry=>entry.id===ids.roleId);
  assert.ok(BigInt(chatRole.allow)&SEND,'members can post in chat');
});

test('setup is idempotent and refuses an existing public product channel',async()=>{
  const f=fixture(),first=await f.run();
  assert.deepEqual(await f.run(),first);
  assert.equal(f.writes.length,4);
  const category=f.channels[0];
  category.permission_overwrites.find(entry=>entry.id===guildId).deny='0';
  await assert.rejects(f.run(),/unsafe access permissions/);
  assert.equal(f.writes.length,4,'unsafe existing permissions are never overwritten');
});

test('existing product channel cannot grant another role access',async()=>{
  const f=fixture();
  await f.run();
  f.channels[2].permission_overwrites.push({id:'other-role',type:0,allow:String(VIEW),deny:'0'});
  await assert.rejects(f.run(),/grants viewing to another role or member/);
  assert.equal(f.writes.length,4);
});

test('existing spoofer role with server permissions is rejected',async()=>{
  const f=fixture();
  f.roles.push({id:'9',name:SPOOFER_ACCESS_ROLE,permissions:'8'});
  await assert.rejects(f.run(),/has server permissions/);
  assert.equal(f.writes.length,0);
});
