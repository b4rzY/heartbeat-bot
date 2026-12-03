import {GAMES} from './games.js';
export const prizeGames=GAMES.filter(g=>!g.private&&!['uni-api','arc-raiders'].includes(g.slug)).map(g=>({id:g.slug,name:g.name}));
export const isGiveawayHost=(i,config)=>Boolean(i.member?.roles?.includes(config.support.staffRoleId));
export function giveawayPanel(state={}){
 const select=(id,placeholder,options,max=1)=>({type:1,components:[{type:3,custom_id:'giveaway:select:'+id,placeholder,min_values:1,max_values:max,options}]});
 return {content:'**Create a giveaway**\nChoose winners, prize mode and games below, then press **Publish Giveaway**. Leave the game list unchanged to include all public game roles. Each prize is 7 days of access, claimed through support.',allowed_mentions:{parse:[]},components:[
 select('count','Number of winners',[1,2,3].map(n=>({label:`${n} winner${n>1?'s':''}`,value:String(n),default:String(state.count||1)===String(n)}))),
 select('mode','Prize mode',[{label:'Random game from selected games',value:'random',default:state.mode!=='request'},{label:'Winner chooses from selected games',value:'request',default:state.mode==='request'}]),
 select('games','Select games (default: all public games)',prizeGames.map(g=>({label:g.name,value:g.id,default:(state.games||[]).includes(g.id)})),prizeGames.length),
 {type:1,components:[{type:2,style:3,label:'Publish Giveaway',custom_id:'giveaway:publish'}]}]};
}
export function panelState(message){
 const state={};for(const row of message.components||[])for(const c of row.components||[]){if(c.type!==3)continue;const key=c.custom_id.split(':')[2];const selected=c.options.filter(o=>o.default).map(o=>o.value);state[key]=key==='games'?selected:selected[0];}return state;
}
export async function giveawayStore(input){
 const response=await fetch('https://heartbeatpub.com/api/internal/discord/giveaways',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.HEARTBEAT_DISCORD_SYNC_SECRET}`},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});
 const result=await response.json();if(!response.ok||!result.ok)throw Error(result.message||result.error||'Giveaway storage is unavailable');return result.giveaway;
}
export function giveawayMessage(g){
 const rolled=g.status==='rolled';
 return {content:rolled?`🎉 Winners: ${g.winners.map(id=>`<@${id}>`).join(', ')} — open a support ticket to claim your **7 days of ${g.prize.name} access**.`:'',embeds:[{title:`🎁 ${g.prize.name} — 7 days of access`,description:rolled?`Draw complete. ${g.winners.length} winner(s) from ${g.entrantCount} eligible entries.\nKing’s will activate each prize through a private support ticket.`:`React with 🎉 to enter. King’s will roll **${g.count} winner(s)** manually.\nThe prize is **one week of game access**.\nWant another game? Request it in <#1555637348627386408>. New games must be available publicly before they can be prizes.`,fields:g.choices?[{name:'Available choices',value:g.choices.map(game=>game.name).join(', ').slice(0,1024)}]:[],color:0xe74c3c,footer:{text:`Giveaway ${g.id}`}}],components:[{type:1,components:[{type:2,style:1,label:rolled?'Draw complete':'Roll winners',custom_id:`giveaway:roll:${g.id}`,disabled:rolled}]}],allowed_mentions:{parse:[],users:rolled?g.winners:[]}};
}
export async function reactionEntrants(channelId,messageId,discord){
 const users=new Map();
 for(const type of [0,1]){
  let after='';
  for(;;){
   const page=await discord('GET',`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent('🎉')}?limit=100&type=${type}${after?`&after=${after}`:''}`);
   for(const user of page)if(!user.bot)users.set(user.id,user);
   if(users.size>500)throw Error('This giveaway supports up to 500 entrants. Contact King’s before rolling.');
   if(page.length<100)break;after=page.at(-1).id;
  }
 }
 return [...users.keys()];
}
export async function runGiveaway(i,config,discord,store=giveawayStore){
 if(!isGiveawayHost(i,config))throw Error('Only King’s can create or roll giveaways.');
 if(['giveaway:create-submit','giveaway:publish'].includes(i.data.custom_id)){
  const state=i.data.custom_id==='giveaway:publish'?panelState(i.message):null;
  const fields=state?{count:state.count||'1',game:state.mode||'random'}:Object.fromEntries(i.data.components.flatMap(r=>r.components).map(c=>[c.custom_id,c.value]));
  const catalog=state?.games?.length?prizeGames.filter(g=>state.games.includes(g.id)):prizeGames;
  const count=Number(fields.count);if(!Number.isInteger(count)||count<1||count>3)throw Error('Choose 1, 2 or 3 winners.');
  const g=await store({action:'create',id:state?i.message.id:i.id,count,game:fields.game||'random',catalog,hostId:i.member.user.id,channelId:i.channel_id});
  const msg=g.messageId?{id:g.messageId}:await discord('POST',`/channels/${g.channelId}/messages`,{...giveawayMessage(g),nonce:g.id,enforce_nonce:true});
  await store({action:'bind',id:g.id,messageId:msg.id});
  await discord('PUT',`/channels/${g.channelId}/messages/${msg.id}/reactions/${encodeURIComponent('🎉')}/@me`);
  return `Giveaway created: https://discord.com/channels/${config.guildId}/${g.channelId}/${msg.id}`;
 }
 const id=i.data.custom_id.split(':')[2];let g=await store({action:'get',id});
 if(!g||g.channelId!==i.channel_id||g.messageId!==i.message?.id)throw Error('This is not the original giveaway message.');
 if(g.status!=='rolled'){
  const entrants=await reactionEntrants(g.channelId,g.messageId,discord);
  const eligible=[];
  for(let start=0;start<entrants.length;start+=10){
   const checked=await Promise.all(entrants.slice(start,start+10).map(async id=>{
    try{const member=await discord('GET',`/guilds/${config.guildId}/members/${id}`);return member.user?.bot?null:id;}
    catch(error){if(String(error.message).includes('-> 404'))return null;throw error;}
   }));eligible.push(...checked.filter(Boolean));
  }
  g=await store({action:'roll',id,entrants:eligible});
 }
 await discord('PATCH',`/channels/${g.channelId}/messages/${g.messageId}`,giveawayMessage(g));
 let delivered=0;
 for(const userId of g.winners){try{
  const dm=await discord('POST','/users/@me/channels',{recipient_id:userId});
  await discord('POST',`/channels/${dm.id}/messages`,{content:`🎉 You won **7 days of ${g.prize.name} access** in Heart Beat! Open a ticket at https://discord.com/channels/${config.guildId}/${config.support.panelId} to claim. King’s will activate your access. Giveaway: ${g.id}`,allowed_mentions:{parse:[]},nonce:`${g.id}${userId.slice(-5)}`,enforce_nonce:true});delivered++;
 }catch{}}
 return `Draw saved and announced. ${g.winners.length} winner(s); ${delivered} DM(s) delivered. Winners with closed DMs can claim through support.`;
}
