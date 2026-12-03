// Discord interactions endpoint: verifies the signature and toggles game roles
// when someone clicks a button in #choose-your-games.
import { createPublicKey, verify } from 'node:crypto';
import config from '../config.json' with { type: 'json' };
import { discord } from '../lib/discord.js';
import { waitUntil } from '@vercel/functions';
import { openTicket } from '../lib/tickets.js';
import {canClose,closeTicket} from '../lib/ticket-close.js';
import {isGiveawayHost,runGiveaway,giveawayPanel,panelState} from '../lib/giveaways.js';
export const maxDuration=60;
import { GAMES } from '../lib/games.js';

const key = createPublicKey({
  key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(process.env.DISCORD_PUBLIC_KEY, 'hex')]),
  format: 'der',
  type: 'spki',
});
const gameRoles = new Set(GAMES.filter(g => !g.private).map(g => config.games[g.slug]?.roleId).filter(Boolean));

const reply = (content) => Response.json({ type: 4, data: { content, flags: 64 } });

export async function POST(request) {
  const body = await request.text();
  const sig = request.headers.get('x-signature-ed25519');
  const ts = request.headers.get('x-signature-timestamp');
  if (!sig || !ts || !verify(null, Buffer.from(ts + body), key, Buffer.from(sig, 'hex'))) {
    return new Response('bad signature', { status: 401 });
  }

  const i = JSON.parse(body);
  if (i.type === 1) return Response.json({ type: 1 }); // PING
  if (i.guild_id !== config.guildId) return reply('This action is only available in Heart Beat.');
  if((i.type===3||i.type===5)&&i.data.custom_id?.startsWith('giveaway:')){
    if(!isGiveawayHost(i,config))return reply('Only King’s can create or roll giveaways.');
    if(i.type===3&&i.data.custom_id==='giveaway:create')return Response.json({type:4,data:{...giveawayPanel(),flags:64}});
    if(i.type===3&&i.data.custom_id.startsWith('giveaway:select:')){
      const state=panelState(i.message);const key=i.data.custom_id.split(':')[2];
      state[key]=key==='games'?i.data.values:i.data.values[0];
      return Response.json({type:7,data:giveawayPanel(state)});
    }
    if((i.type===5&&i.data.custom_id==='giveaway:create-submit')||(i.type===3&&(i.data.custom_id==='giveaway:publish'||/^giveaway:roll:\d{17,20}$/.test(i.data.custom_id)))){
      waitUntil((async()=>{let content;try{content=await runGiveaway(i,config,discord);}catch(error){console.error('Giveaway failed',error.message);content='Could not finish: '+error.message;}await discord('PATCH',`/webhooks/${i.application_id}/${i.token}/messages/@original`,{content:content.slice(0,2000),allowed_mentions:{parse:[]}});})());
      return Response.json({type:5,data:{flags:64}});
    }
    return reply('Unknown giveaway action.');
  }
  if(i.type===3&&['support:close','support:transcript'].includes(i.data.custom_id)){
    const channel=await discord('GET',`/channels/${i.channel_id}`);
    if(!canClose(i,channel,config))return reply('Only the ticket opener or King’s can do this.');
    return Response.json({type:9,data:{custom_id:'support:close-submit',title:i.data.custom_id==='support:close'?'Close Ticket':'Send Transcript',components:[{type:1,components:[{type:4,custom_id:'reason',label:'Reason (optional — leave blank to skip)',style:2,required:false,max_length:1000}]}]}});
  }
  if(i.type===5&&i.data.custom_id==='support:close-submit'){
    waitUntil((async()=>{
      let content;
      try{content=await closeTicket(i,config,discord);}catch{content='Could not finish closing or sending the transcript. The ticket history is preserved; please retry.';}
      await discord('PATCH',`/webhooks/${i.application_id}/${i.token}/messages/@original`,{content,allowed_mentions:{parse:[]}});
    })());
    return Response.json({type:5,data:{flags:64}});
  }
  if(i.type===3&&i.data.custom_id==='support:ask')return Response.json({type:9,data:{custom_id:'support:question',title:'Ask Heart Beat',components:[{type:1,components:[{type:4,custom_id:'question',label:'Your question or error code',style:2,required:true,max_length:1500}]}]}});
  if(i.type===5&&i.data.custom_id==='support:question'){
    const question=i.data.components?.flatMap(row=>row.components||[]).find(c=>c.custom_id==='question')?.value;
    waitUntil((async()=>{
      let content='Support answers are unavailable. Please open a private ticket.';
      try{
        const response=await fetch('https://heartbeatpub.com/api/internal/support/answer',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.HEARTBEAT_DISCORD_SYNC_SECRET}`},body:JSON.stringify({question}),signal:AbortSignal.timeout(15000)});
        if(response.ok){const data=await response.json();if(data.ok)content=data.answer+(data.source?`\n\nSource: ${data.source}`:'');}
      }catch{}
      await discord('PATCH',`/webhooks/${i.application_id}/${i.token}/messages/@original`,{content:content.slice(0,2000),allowed_mentions:{parse:[]}});
    })());
    return Response.json({type:5,data:{flags:64}});
  }
  if (i.type === 3 && i.data.custom_id === 'support:open') {
    waitUntil((async () => {
      let content;
      try { content = await openTicket(i, config, discord); }
      catch { content = 'Ticket creation failed. Please retry or contact King’s support.'; }
      await discord('PATCH', `/webhooks/${i.application_id}/${i.token}/messages/@original`, {
        content, allowed_mentions: { parse: [] },
      });
    })());
    return Response.json({ type: 5, data: { flags: 64 } });
  }

  if (i.type === 3 && i.data.custom_id.startsWith('role:')) {
    const roleId = i.data.custom_id.slice(5);
    if (!gameRoles.has(roleId) || !i.member) return reply('Unknown role.');
    const has = i.member.roles.includes(roleId);
    await discord(has ? 'DELETE' : 'PUT', `/guilds/${i.guild_id}/members/${i.member.user.id}/roles/${roleId}`);
    return reply(has ? `Removed <@&${roleId}>.` : `Added <@&${roleId}> — you'll be pinged for its updates.`);
  }

  return reply('Unknown interaction.');
}
