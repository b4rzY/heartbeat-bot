import assert from 'node:assert/strict';
import test from 'node:test';
import {POST} from '../api/poll.js';

test('minute poll is disabled by default without touching website state',async()=>{
 const previousSecret=process.env.HEARTBEAT_DISCORD_SYNC_SECRET;
 const previousFallback=process.env.HEARTBEAT_POLL_FALLBACK_ENABLED;
 process.env.HEARTBEAT_DISCORD_SYNC_SECRET='test-secret';
 delete process.env.HEARTBEAT_POLL_FALLBACK_ENABLED;
 try{
  const response=await POST(new Request('https://heartbeat-bot.test/api/poll',{method:'POST',headers:{authorization:'Bearer test-secret'}}));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true,disabled:true});
 }finally{
  if(previousSecret===undefined)delete process.env.HEARTBEAT_DISCORD_SYNC_SECRET;else process.env.HEARTBEAT_DISCORD_SYNC_SECRET=previousSecret;
  if(previousFallback===undefined)delete process.env.HEARTBEAT_POLL_FALLBACK_ENABLED;else process.env.HEARTBEAT_POLL_FALLBACK_ENABLED=previousFallback;
 }
});
