import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../lib/games.js';

test('official community games have distinct notification roles and verified Steam app IDs',()=>{
  for(const [slug,appid] of [['r6',359550],['apex',1172470],['pubg',578080]]) {
    const game=GAMES.find(g=>g.slug===slug);
    assert.ok(game,slug);
    assert.equal(game.appid,appid);
    assert.notEqual(game.private,true);
  }
  assert.equal(new Set(GAMES.map(g=>g.slug)).size,GAMES.length);
  assert.ok(GAMES.filter(g=>!g.private).length<=25,'Discord role picker fits 5 rows of 5 buttons');
});
