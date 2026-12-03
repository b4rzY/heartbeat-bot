const response=await fetch('https://heartbeat-bot.vercel.app/api/sync',{
  method:'POST',headers:{authorization:`Bearer ${process.env.DISCORD_TOKEN}`},signal:AbortSignal.timeout(120000),
});
const result=await response.json();
if(!response.ok||!result.ok)throw Error(`Role sync failed (${response.status})`);
console.log(JSON.stringify(result));
if(result.nicknameForbidden)throw Error(`Discord nickname updates forbidden for ${result.nicknameForbidden} member(s)`);
