export function mentionedQuestion(message,botId){
 if(message.author?.bot||message.webhook_id)return null;
 if(!message.mentions?.some(user=>user.id===botId)&&!message.mention_roles?.includes('1555637029558026393'))return null;
 const text=(message.content||'').replace(new RegExp(`<@!?${botId}>|<@&1555637029558026393>`,'g'),'').trim();
 return text?text.slice(0,1500):null;
}
