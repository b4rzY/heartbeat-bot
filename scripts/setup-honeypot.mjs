import {readFileSync,writeFileSync} from 'node:fs';
import {discord} from '../lib/discord.js';
const file=new URL('../worker/honeypot-config.json',import.meta.url);
const config=JSON.parse(readFileSync(file));
const channels=await discord('GET',`/guilds/${config.guildId}/channels`);
const roles=await discord('GET',`/guilds/${config.guildId}/roles`);
const bot=await discord('GET',`/guilds/${config.guildId}/members/${config.botId}`);
const botRoles=roles.filter(r=>bot.roles.includes(r.id));
const permissions=botRoles.reduce((p,r)=>p|BigInt(r.permissions),0n);
if(!(permissions&8n)&&(!(permissions&2n)||!(permissions&16n)||!(permissions&8192n)))throw Error('Bot requires Kick Members, Manage Channels and Manage Messages');
const allow=String(1024n|2048n|65536n);
const privateOverwrites=[{id:config.guildId,type:0,allow:'0',deny:'1024'},{id:config.staffRoleId,type:0,allow,deny:'0'},{id:config.botId,type:1,allow,deny:'0'}];
let logs=channels.find(c=>c.id===config.logChannelId);
if(!logs)logs=await discord('POST',`/guilds/${config.guildId}/channels`,{name:'honeypot-log',type:0,topic:'Private honeypot moderation log for King’s.',permission_overwrites:privateOverwrites});
config.logChannelId=logs.id;
let trap=channels.find(c=>c.id===config.channelId);
const topic='DO NOT POST HERE. Anti-spam trap: posting here causes automatic message deletion and a kick. Use #general-chat or #support. King’s and Heart Beat are exempt.';
if(!trap)trap=await discord('POST',`/guilds/${config.guildId}/channels`,{name:'honeypot',type:0,position:0,topic,permission_overwrites:[
 {id:config.guildId,type:0,allow,deny:String((1n<<35n)|(1n<<36n)|(1n<<38n)|(1n<<15n)|(1n<<17n))},
 {id:config.staffRoleId,type:0,allow,deny:'0'},
 {id:config.botId,type:1,allow,deny:'0'},
]});
config.channelId=trap.id;
const messages=await discord('GET',`/channels/${trap.id}/messages?limit=20`);
if(!messages.some(m=>m.author.id===config.botId&&m.content.includes('DO NOT SEND MESSAGES'))){
 await discord('POST',`/channels/${trap.id}/messages`,{content:'## 🍯 DO NOT SEND MESSAGES IN THIS CHANNEL\nThis is an anti-spam honeypot. **Any non-exempt account posting here will have its message deleted and be kicked from the server.** This also catches compromised accounts spreading fake giveaways or malware links.\n\nUse <#1555637348627386408> for chat or <#1577828633970479154> for help. King’s accounts and Heart Beat are exempt. Kicks are recorded privately for King’s. This is a kick, not a ban.',allowed_mentions:{parse:[]}});
}
writeFileSync(file,JSON.stringify(config,null,2)+'\n');
console.log(JSON.stringify({honeypot:trap.id,privateLog:logs.id,botHighestRole:Math.max(...botRoles.map(r=>r.position)),kingsRole:roles.find(r=>r.id===config.staffRoleId)?.position}));
