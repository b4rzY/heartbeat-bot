// Creates only a disposable test ticket; never reads or closes existing tickets.
import config from '../config.json' with {type:'json'};
import {discord} from '../lib/discord.js';
import {ticketPermissions} from '../lib/tickets.js';
import {closeTicket} from '../lib/ticket-close.js';
const userId='413632141818068993';
const channel=await discord('POST',`/guilds/${config.guildId}/channels`,{name:'ticket-transcript-test',type:0,parent_id:config.support.categoryId,topic:`heartbeat-ticket:${userId}`,permission_overwrites:ticketPermissions({guildId:config.guildId,userId,staffRoleId:config.support.staffRoleId,botId:config.support.botId})});
try{
 await discord('POST',`/channels/${channel.id}/messages`,{content:'Automated transcript delivery test. This disposable ticket contains no real support conversation.',allowed_mentions:{parse:[]}});
 const result=await closeTicket({guild_id:config.guildId,channel_id:channel.id,member:{user:{id:userId},roles:[]},data:{components:[{components:[{custom_id:'reason',value:'Transcript delivery test completed'}]}]}},config,discord);
 console.log(result);
 const closed=await discord('GET',`/channels/${channel.id}`);
 if(closed.topic!==`heartbeat-ticket-closed:${userId}`)throw Error('Ticket did not close');
 if(!result.includes('was sent'))throw Error('DM delivery failed; check account privacy settings');
 console.log('Verified real Discord DM attachment delivery and closed channel state.');
}finally{await discord('DELETE',`/channels/${channel.id}`);}
