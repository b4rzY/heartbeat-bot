import {readFileSync,writeFileSync} from 'node:fs';
import {discord} from '../lib/discord.js';
import {mentionedQuestion} from '../lib/mentions.js';
import config from '../config.json' with {type:'json'};
const stateUrl=new URL('../state.json',import.meta.url);
const state=JSON.parse(readFileSync(stateUrl));state.mentionCursors??={};
const me=await discord('GET','/users/@me');
const channels=await discord('GET',`/guilds/${config.guildId}/channels`);
let answered=0;
for(const channel of channels.filter(channel=>channel.type===0)){
 try{
  const cursor=state.mentionCursors[channel.id];
  const messages=await discord('GET',`/channels/${channel.id}/messages?limit=100${cursor?'&after='+cursor:''}`);
  messages.sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:1);
  for(const message of messages){
   const question=mentionedQuestion(message,me.id);
   const recent=cursor||Date.parse(message.timestamp)>Date.now()-10*60*1000;
   const alreadyAnswered=messages.some(m=>m.author.id===me.id&&m.message_reference?.message_id===message.id);
   if(question&&recent&&!alreadyAnswered){
    const response=await fetch('https://heartbeat-bot.vercel.app/api/answer',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.DISCORD_TOKEN}`},body:JSON.stringify({question}),signal:AbortSignal.timeout(25000)});
    if(!response.ok)throw Error(`Support API ${response.status}`);
    const result=await response.json();if(!result.ok)throw Error('Invalid support response');
    await discord('POST',`/channels/${channel.id}/messages`,{
     content:(result.answer+(result.source?`\n\nSource: ${result.source}`:'')+`\nNeed more help? Open a private ticket in <#${config.support.panelId}>.`).slice(0,2000),
     message_reference:{message_id:message.id,fail_if_not_exists:false},allowed_mentions:{parse:[],replied_user:false},
    });answered++;
   }
   state.mentionCursors[channel.id]=message.id;
  }
 }catch(error){
  if(!/-> 40[34]/.test(error.message)){console.error(`Mention check failed in ${channel.id}: ${error.message}`);process.exitCode=1;}
 }
 writeFileSync(stateUrl,JSON.stringify(state,null,2)+'\n');
}
console.log(`Mention replies sent: ${answered}`);
