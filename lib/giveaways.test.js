import test from 'node:test';
import assert from 'node:assert/strict';
import {isGiveawayHost,reactionEntrants,runGiveaway,giveawayMessage,giveawayPanel,panelState} from './giveaways.js';
const config={guildId:'guild',support:{staffRoleId:'king',panelId:'support'}};
test('selector settings survive updates and publish only the chosen games',async()=>{
 const panel=giveawayPanel({count:'3',mode:'request',games:['rob-run','wardogs']});
 assert.deepEqual(panelState(panel),{count:'3',mode:'request',games:['rob-run','wardogs']});
 let creation;
 const result=await runGiveaway({id:'interaction',channel_id:'c',message:{id:'123456789012345678',...panel},member:{roles:['king'],user:{id:'host'}},data:{custom_id:'giveaway:publish'}},config,async()=>({id:'message'}),async input=>{
 if(input.action==='create'){creation=input;return {id:input.id,channelId:'c',count:3,prize:{name:'choice'},choices:input.catalog};}return {};
 });
 assert.equal(creation.count,3);assert.equal(creation.game,'request');assert.deepEqual(creation.catalog.map(g=>g.id),['rob-run','wardogs']);assert.match(result,/Giveaway created/);
});
test('only Kings can manage giveaways',async()=>{
 assert.equal(isGiveawayHost({member:{roles:['king']}},config),true);
 assert.equal(isGiveawayHost({member:{roles:['other']}},config),false);
 await assert.rejects(runGiveaway({member:{roles:[]}},config,()=>{}),/Only King/);
});
test('normal and burst reactions deduplicate people and exclude bots',async()=>{
 const ids=await reactionEntrants('c','m',async(method,path)=>path.includes('type=0')?[{id:'a'},{id:'bot',bot:true}]:[{id:'a'},{id:'b'}]);
 assert.deepEqual(ids,['a','b']);
});
test('retries use persisted winners without rerolling and announce closed DMs',async()=>{
 const g={id:'123456789012345678',channelId:'c',messageId:'m',status:'rolled',winners:['winner'],entrantCount:2,prize:{name:'DayZ'}};
 const calls=[];const result=await runGiveaway({channel_id:'c',message:{id:'m'},member:{roles:['king']},data:{custom_id:`giveaway:roll:${g.id}`}},config,async(method,path,body)=>{calls.push({method,path,body});if(path==='/users/@me/channels')throw Error('blocked');},async input=>{assert.equal(input.action,'get');return g;});
 assert.equal(calls[0].method,'PATCH');assert.match(result,/0 DM/);assert.equal(giveawayMessage(g).components[0].components[0].disabled,true);
});
test('copied giveaway message cannot roll original',async()=>{
 await assert.rejects(runGiveaway({channel_id:'c',message:{id:'copy'},member:{roles:['king']},data:{custom_id:'giveaway:roll:123456789012345678'}},config,()=>{},async()=>({channelId:'c',messageId:'original'})),/original/);
});
