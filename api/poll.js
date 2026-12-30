import {randomUUID,timingSafeEqual} from 'node:crypto';
import {discord} from '../lib/discord.js';
import {mentionedQuestion} from '../lib/mentions.js';
import config from '../config.json' with {type:'json'};
import {createHoneypot} from '../worker/honeypot.js';
import honeypotConfig from '../worker/honeypot-config.json' with {type:'json'};
const trap=createHoneypot({config:honeypotConfig,request:discord});
export const maxDuration=60;
async function website(path,body){
 const response=await fetch('https://heartbeatpub.com/api/internal/'+path,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.HEARTBEAT_DISCORD_SYNC_SECRET}`},body:JSON.stringify(body),signal:AbortSignal.timeout(18000)});
 if(!response.ok)throw Error(`Website status ${response.status}`);
 return response.json();
}
export async function POST(request){
 const secret=process.env.HEARTBEAT_DISCORD_SYNC_SECRET;
 const expected=Buffer.from(`Bearer ${secret||''}`),actual=Buffer.from(request.headers.get('authorization')||'');
 if(!secret||actual.length!==expected.length||!timingSafeEqual(actual,expected))return Response.json({ok:false},{status:401});
 if(process.env.HEARTBEAT_POLL_FALLBACK_ENABLED!=='true')return Response.json({ok:true,disabled:true});
 const lease=randomUUID();
 const state=await website('discord/poll-state',{action:'claim',lease});
 if(!state.ok)return Response.json({ok:true,busy:true});
 const cursors=state.cursors;let answered=0;let failed=0;const started=Date.now();
 try{
  const channels=await discord('GET',`/guilds/${config.guildId}/channels`);
  for(const channel of channels.filter(c=>c.type===0)){
   if(Date.now()-started>38000)break;
   try{
    // Always fetch latest messages so reply deduplication survives a failed state save.
    const messages=await discord('GET',`/channels/${channel.id}/messages?limit=100`);
    messages.sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:1);
    for(const message of messages){
     if(cursors[channel.id]&&BigInt(message.id)<=BigInt(cursors[channel.id]))continue;
     const question=mentionedQuestion(message,config.support.botId);
     const recent=Date.parse(message.timestamp)>Date.now()-24*60*60*1000;
     if(recent&&await trap({...message,guild_id:config.guildId,channel_id:channel.id})){cursors[channel.id]=message.id;continue;}
     const replied=messages.some(m=>m.author.id===config.support.botId&&m.message_reference?.message_id===message.id);
     if(question&&recent&&!replied){
      if(answered>=8||Date.now()-started>38000)break;
      let result;try{result=await website('support/answer',{question});}catch{result={answer:'I’m having trouble checking the support information right now. Please try again shortly or open a private support ticket.'};}
      await discord('POST',`/channels/${channel.id}/messages`,{content:result.answer.slice(0,1800),nonce:message.id,enforce_nonce:true,message_reference:{message_id:message.id,fail_if_not_exists:false},allowed_mentions:{parse:[],replied_user:false}});
      answered++;
     }
     cursors[channel.id]=message.id;
    }
   }catch(error){if(!/-> 40[34]/.test(error.message))failed++;}
  }
 }finally{await website('discord/poll-state',{action:'save',lease,cursors});}
 return Response.json({ok:true,answered,failed});
}
