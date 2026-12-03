import {discord} from '../lib/discord.js';
const channels=await discord('GET','/guilds/471138099871744030/channels');
const channel=channels.find(c=>c.name==='staff-chatterino');
const messages=await discord('GET',`/channels/${channel.id}/messages?limit=8`);
console.log(JSON.stringify(messages.map(m=>({id:m.id,timestamp:m.timestamp,bot:!!m.author.bot,mentions:m.mentions.map(u=>u.id),roles:m.mention_roles,replyTo:m.message_reference?.message_id,contentPresent:!!m.content})),null,2));
