export function mentionedQuestion(message,botId){
 if(message.author?.bot||message.webhook_id||!message.mentions?.some(user=>user.id===botId))return null;
 const text=(message.content||'').replace(new RegExp(`<@!?${botId}>`,'g'),'').trim();
 return text?text.slice(0,1500):null;
}
