import { timingSafeEqual } from 'node:crypto';
import config from '../config.json' with {type:'json'};
import { discord } from '../lib/discord.js';
export async function POST(request) {
  const secret=process.env.DISCORD_TOKEN;
  const header=request.headers.get('authorization')||'';
  const expected=Buffer.from(`Bearer ${secret||''}`),actual=Buffer.from(header);
  if(!secret||expected.length!==actual.length||!timingSafeEqual(expected,actual))return Response.json({ok:false},{status:401});
  const syncSecret=process.env.HEARTBEAT_DISCORD_SYNC_SECRET;
  if(!syncSecret)return Response.json({ok:false,error:'Sync not configured'},{status:503});
  const response=await fetch('https://heartbeatpub.com/api/internal/discord/roster',{headers:{authorization:`Bearer ${syncSecret}`},signal:AbortSignal.timeout(15000)});
  if(!response.ok)return Response.json({ok:false,error:'Website roster unavailable'},{status:502});
  const data=await response.json();
  if(!data.ok||!Array.isArray(data.roster)||!Array.isArray(data.roleCatalog))return Response.json({ok:false},{status:502});
  const roles=await discord('GET',`/guilds/${config.guildId}/roles`);
  const mapping=new Map();
  const privateMappings=new Map();
  for(const entry of data.roleCatalog){
    if(entry.id!=='beta'&&!entry.id.startsWith('game:'))continue;
    const name=`HB Access · ${entry.id}`;
    if(name.length>100)throw Error('Role identifier too long');
    let role=roles.find(r=>r.name===name);
    if(!role){role=await discord('POST',`/guilds/${config.guildId}/roles`,{name,permissions:'0',mentionable:false});roles.push(role);}
    if(BigInt(role.permissions)!==0n)throw Error('Managed access role has unexpected server permissions');
    mapping.set(entry.id,role.id);
    const normalized=entry.name.toLowerCase().replace(/ access$/,'').replace(/[^a-z0-9]/g,'');
    if(normalized==='gaylorant'&&config.games['gay-lorant'])privateMappings.set(entry.id,config.games['gay-lorant'].roleId);
  }
  const managed=[...new Set([...roles.filter(r=>r.name.startsWith('HB Access · ')&&BigInt(r.permissions)===0n).map(r=>r.id),...privateMappings.values()])];
  let changed=0,missing=0;
  for(const entry of data.roster){
    if(!/^\d{17,20}$/.test(entry.discordId)||!Array.isArray(entry.roles))throw Error('Invalid roster');
    let member;
    try{member=await discord('GET',`/guilds/${config.guildId}/members/${entry.discordId}`);}
    catch(error){if(String(error.message).includes('-> 404')){missing++;continue;}throw error;}
    const wanted=new Set(entry.roles.flatMap(id=>[mapping.get(id),privateMappings.get(id)]).filter(Boolean));
    for(const roleId of managed){
      const has=member.roles.includes(roleId),want=wanted.has(roleId);
      if(has===want)continue;
      await discord(want?'PUT':'DELETE',`/guilds/${config.guildId}/members/${entry.discordId}/roles/${roleId}`);changed++;
    }
  }
  return Response.json({ok:true,changed,missing,members:data.roster.length});
}
