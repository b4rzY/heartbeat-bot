export function ticketOwner(channel, config) {
 if(channel.guild_id!==config.guildId||channel.parent_id!==config.support.categoryId)return null;
 return /^heartbeat-ticket(?:-closed)?:([0-9]{17,20})$/.exec(channel.topic||'')?.[1]||null;
}
export function canClose(interaction,channel,config){
 const owner=ticketOwner(channel,config);
 return !!owner&&interaction.guild_id===config.guildId&&!!interaction.member?.user?.id&&
  (interaction.member.user.id===owner||interaction.member.roles?.includes(config.support.staffRoleId));
}
export function renderTranscript(messages,{channel,owner,closer,reason}){
 const lines=[`Heart Beat support transcript`,`Ticket: ${channel.id}`,`Opened by: ${owner}`,`Closed by: ${closer}`,`Closed at: ${new Date().toISOString()}`,`Reason: ${reason||'Not provided'}`,'','Messages (oldest first):',''];
 for(const m of [...messages].sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:1)){
  lines.push(`[${m.timestamp}] ${m.author?.username||'Unknown'} (${m.author?.id||'unknown'})${m.edited_timestamp?' [edited]':''}`);
  if(m.message_reference?.message_id)lines.push(`Reply to: ${m.message_reference.message_id}`);
  lines.push(m.content||'[No text]');
  for(const a of m.attachments||[])lines.push(`Attachment: ${a.filename}: ${a.url}`);
  for(const e of m.embeds||[])lines.push(`Embed: ${JSON.stringify(e)}`);
  lines.push('');
 }
 lines.push('Attachments are referenced by URL; Discord links may expire. Deleted messages are not recoverable.');
 return lines.join('\n');
}
export async function closeTicket(i,config,discord){
 const channel=await discord('GET',`/channels/${i.channel_id}`);
 if(!canClose(i,channel,config))return 'Only the ticket opener or King’s can close this ticket or request its transcript.';
 const owner=ticketOwner(channel,config);
 const closed=channel.topic.startsWith('heartbeat-ticket-closed:');
 const reason=(i.data.components?.flatMap(r=>r.components||[]).find(c=>c.custom_id==='reason')?.value||'').trim().slice(0,1000);
 const messages=[];let before;
 for(let page=0;page<100;page++){
  const batch=await discord('GET',`/channels/${channel.id}/messages?limit=100${before?'&before='+before:''}`);
  messages.push(...batch);
  if(batch.length<100)break;
  if(page===99)throw Error('Ticket too large for automatic export; original channel preserved');
  before=batch.at(-1).id;
 }
 const transcript=renderTranscript(messages,{channel,owner,closer:i.member.user.id,reason});
 const bytes=new TextEncoder().encode(transcript);
 if(bytes.length>7_000_000)return 'This ticket is too large for automatic DM export. It remains available here; ask King’s to archive it manually.';
 let delivered=false;
 try{
  const dm=await discord('POST','/users/@me/channels',{recipient_id:owner});
  const form=new FormData();
  form.append('payload_json',JSON.stringify({content:`Your Heart Beat ticket transcript (${channel.id}).${reason?'\nClose reason: '+reason:''}`,allowed_mentions:{parse:[]},attachments:[{id:0,filename:`heartbeat-ticket-${channel.id}.txt`}]}));
  form.append('files[0]',new Blob([bytes],{type:'text/plain;charset=utf-8'}),`heartbeat-ticket-${channel.id}.txt`);
  await discord('POST',`/channels/${dm.id}/messages`,form);delivered=true;
 }catch{}
 if(!closed){
  const lock=String((1n<<11n)|(1n<<35n)|(1n<<36n)|(1n<<38n));
  const overwrites=channel.permission_overwrites.map(p=>p.type===1&&p.id===owner?{...p,allow:String(BigInt(p.allow)&~BigInt(lock)),deny:String(BigInt(p.deny)|BigInt(lock))}:p);
  await discord('PATCH',`/channels/${channel.id}`,{name:`closed-${owner}`,topic:`heartbeat-ticket-closed:${owner}`,permission_overwrites:overwrites});
 }
 await discord('POST',`/channels/${channel.id}/messages`,{
  content:`**Ticket closed** by <@${i.member.user.id}>.\nReason: ${reason||'Not provided'}\n${delivered?'Transcript sent privately to the ticket opener’s DMs.':'I could not deliver the DM. Enable direct messages from server members, then use Send Transcript below. The full ticket is preserved here.'}`,
  allowed_mentions:{parse:[]},components:[{type:1,components:[{type:2,style:2,label:'Send Transcript to Opener',custom_id:'support:transcript'}]}],
 });
 return delivered?'Ticket closed. The transcript was sent to the opener’s DMs.':'Ticket closed, but the DM could not be delivered. The transcript history is preserved in this channel; enable DMs and use Send Transcript to retry.';
}
