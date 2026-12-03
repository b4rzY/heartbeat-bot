import config from '../config.json' with {type:'json'};
import {discord} from '../lib/discord.js';
import {closeButton} from '../lib/tickets.js';
const channels=await discord('GET',`/guilds/${config.guildId}/channels`);
for(const c of channels.filter(c=>c.parent_id===config.support.categoryId&&/^heartbeat-ticket:[0-9]+$/.test(c.topic||''))){
 const messages=await discord('GET',`/channels/${c.id}/messages?limit=100`);
 if(messages.some(m=>m.author.id===config.support.botId&&m.components?.some(r=>r.components?.some(b=>b.custom_id==='support:close'))))continue;
 await discord('POST',`/channels/${c.id}/messages`,{content:'Use **Close Ticket** when you’re finished. The opener or King’s can close it, with an optional reason. Heart Beat will DM the opener a text transcript. The closed channel remains preserved if DMs are blocked.',components:closeButton,allowed_mentions:{parse:[]}});
 console.log(`Added Close Ticket button: ${c.id}`);
}
