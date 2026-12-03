import test from 'node:test';
import assert from 'node:assert/strict';
import {startAccessSync} from './access-sync.js';

const flush = () => new Promise(resolve => setImmediate(resolve));

test('runs immediately and on schedule with bot auth, while never overlapping calls',async () => {
  let tick, release;
  const calls = [];
  const stop = startAccessSync({token:'private-token',schedule:callback => {tick = callback; return 1;},unschedule:() => {},
    fetcher:(url,options) => {calls.push({url,options}); return new Promise(resolve => {release = () => resolve(Response.json({ok:true}));});},
    logger:{log:() => {},warn:() => {}}});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://heartbeat-bot.vercel.app/api/sync');
  assert.equal(calls[0].options.headers.authorization,'Bearer private-token');
  assert.equal(calls[0].options.method,'POST');
  tick();
  assert.equal(calls.length,1);
  release();
  await flush();
  tick();
  assert.equal(calls.length,2);
  stop();
  release();
  await flush();
  tick();
  assert.equal(calls.length,2);
});

test('logs a failing sync once and recovery once',async () => {
  let tick, attempts = 0;
  const warnings = [], messages = [];
  const stop = startAccessSync({token:'private-token',schedule:callback => {tick = callback;},unschedule:() => {},
    fetcher:async () => {
      attempts++;
      return attempts <= 2 ? Response.json({ok:false},{status:503}) : Response.json({ok:true});
    },logger:{log:message => messages.push(JSON.parse(message)),warn:message => warnings.push(JSON.parse(message))}});
  await flush();
  tick();
  await flush();
  tick();
  await flush();
  stop();
  assert.equal(warnings.length,1);
  assert.equal(warnings[0].event,'access_sync_failed');
  assert.equal(messages.filter(m => m.event === 'access_sync_recovered').length,1);
});

test('marks a hierarchy-blocked nickname as a failed run',async () => {
  const warnings = [];
  const stop = startAccessSync({token:'private-token',schedule:() => {},unschedule:() => {},
    fetcher:async () => Response.json({ok:true,nicknameForbidden:1}),
    logger:{log:() => {},warn:message => warnings.push(JSON.parse(message))}});
  await flush();
  stop();
  assert.equal(warnings.length,1);
  assert.match(warnings[0].reason,/Nickname updates forbidden/);
});
