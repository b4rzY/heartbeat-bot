import { readFileSync, writeFileSync } from 'node:fs';
import { discord } from '../lib/discord.js';
const configUrl = new URL('../config.json', import.meta.url);
const config = JSON.parse(readFileSync(configUrl));
const guild = config.guildId;
const roles = await discord('GET', `/guilds/${guild}/roles`);
const kings = roles.filter(r => /^king(?:['’]?s)?$/i.test(r.name.trim()));
console.log('Administrator roles (Discord bypasses channel overrides):', JSON.stringify(roles.filter(r=>(BigInt(r.permissions)&8n)!==0n).map(r=>({name:r.name,id:r.id,managed:r.managed}))));
if (kings.length !== 1) throw Error('Expected exactly one King’s support role.');
const me = await discord('GET', '/users/@me');
const channels = await discord('GET', `/guilds/${guild}/channels`);
const access = String(1024n | 2048n | 65536n);
const privatePermissions = [
  {id:guild,type:0,allow:'0',deny:'1024'},
  {id:kings[0].id,type:0,allow:access,deny:'0'},
  {id:me.id,type:1,allow:access,deny:'0'},
];
async function create(name,type,permissions) {
  const matches=channels.filter(c=>c.name===name&&c.type===type);
  if(matches.length>1)throw Error(`Ambiguous channel ${name}`);
  if(matches.length)return matches[0];
  const channel=await discord('POST',`/guilds/${guild}/channels`,{name,type,permission_overwrites:permissions});
  channels.push(channel);return channel;
}
const category=await create('🎫 PRIVATE TICKETS',4,privatePermissions);
const panel=await create('support',0,[
  {id:guild,type:0,allow:String(1024n|65536n),deny:String(2048n|(1n<<35n)|(1n<<36n))},
  {id:me.id,type:1,allow:access,deny:'0'},
]);
config.support={categoryId:category.id,panelId:panel.id,staffRoleId:kings[0].id,botId:me.id};
writeFileSync(configUrl,JSON.stringify(config,null,2)+'\n');
// Publish the button only after the matching handler has been deployed.
if(process.argv.includes('--publish')) {
  const body={embeds:[{title:'Heart Beat Support',description:'Press Open ticket to talk privately with King’s support. Include your game and error code. Never share passwords or license keys.',color:0xe91e63}],components:[{type:1,components:[{type:2,style:1,label:'Open ticket',custom_id:'support:open'}]}],allowed_mentions:{parse:[]}};
  body.components[0].components.push({type:2,style:2,label:'Ask Heart Beat',custom_id:'support:ask'});
  const messages=await discord('GET',`/channels/${panel.id}/messages?limit=50`);
  const old=messages.find(m=>m.author.id===me.id&&m.components?.some(row=>row.components?.some(c=>c.custom_id==='support:open')));
  await discord(old?'PATCH':'POST',`/channels/${panel.id}/messages${old?'/'+old.id:''}`,body);
}
console.log(JSON.stringify({support:config.support,staffRoleName:kings[0].name}));
