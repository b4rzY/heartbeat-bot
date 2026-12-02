import { timingSafeEqual } from 'node:crypto';
export async function POST(request){
 const token=process.env.DISCORD_TOKEN;
 const expected=Buffer.from(`Bearer ${token||''}`),actual=Buffer.from(request.headers.get('authorization')||'');
 if(!token||actual.length!==expected.length||!timingSafeEqual(actual,expected))return Response.json({ok:false},{status:401});
 let input;try{input=await request.json();}catch{return Response.json({ok:false},{status:400});}
 if(typeof input.question!=='string'||!input.question.trim()||input.question.length>1500)return Response.json({ok:false},{status:400});
 const response=await fetch('https://heartbeatpub.com/api/internal/support/answer',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${process.env.HEARTBEAT_DISCORD_SYNC_SECRET}`},body:JSON.stringify({question:input.question}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)return Response.json({ok:false},{status:502});
 return Response.json(await response.json());
}
