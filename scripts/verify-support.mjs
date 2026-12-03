import {discord} from '../lib/discord.js';
import config from '../config.json' with {type:'json'};
const channels=await discord('GET',`/guilds/${config.guildId}/channels`);
for(const channel of channels.filter(c=>c.name==='staff-chatterino')){
 const messages=await discord('GET',`/channels/${channel.id}/messages?limit=30`);
 for(const message of messages.filter(m=>m.author.id===config.support.botId&&m.message_reference&&Date.parse(m.timestamp)>Date.now()-3600000)){
  console.log(JSON.stringify({channel:channel.name,messageId:message.id,replyTo:message.message_reference.message_id,answer:message.content,timestamp:message.timestamp}));
 }
}
