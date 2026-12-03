import test from 'node:test';
import assert from 'node:assert/strict';
import {createSyncHandler} from '../api/sync.js';

const guildId = '471138099871744030';
const aliceId = '111111111111111111';
const bobId = '222222222222222222';
const oldId = '333333333333333333';
const verifiedRoleId = '444444444444444444';
const managedRoleId = '555555555555555555';
const accessRoleId = '666666666666666666';
const secret = 'website-shared-secret';
const token = 'bot-token';

function harness({roster = [{discordId:aliceId,roles:[],forumName:'Alice'}], revokedDiscordIds = [],
  roleCatalog = [],
  members = {[aliceId]:{roles:[verifiedRoleId],nick:null,user:{id:aliceId,username:'alice_global'}}},
  guildFeatures = [], roles = [], channels = [], failNickFor = [], failRoleFor = [], env = {DISCORD_TOKEN:token,HEARTBEAT_DISCORD_SYNC_SECRET:secret,HEARTBEAT_DISCORD_VERIFIED_ROLE_ID:verifiedRoleId}} = {}) {
  const calls = [], feedback = [];
  const requestDiscord = async (method,path,body) => {
    calls.push({method,path,body});
    if (method === 'GET' && path === `/guilds/${guildId}`) return {features:guildFeatures};
    if (method === 'GET' && path === `/guilds/${guildId}/roles`) return roles;
    if (method === 'GET' && path === `/guilds/${guildId}/channels`) return channels;
    if (method === 'POST' && path === `/guilds/${guildId}/roles`) {
      return {id:String(900000000000000000n+BigInt(roles.length)),...body};
    }
    if (method === 'POST' && path === `/guilds/${guildId}/channels`) {
      return {id:String(800000000000000000n+BigInt(channels.length)),...body,parent_id:body.parent_id??null};
    }
    const memberPath = path.match(new RegExp(`^/guilds/${guildId}/members/(\\d{17,20})(?:/roles/(\\d{17,20}))?$`));
    if (!memberPath) throw Error(`Unexpected Discord call ${method} ${path}`);
    const [,id,roleId] = memberPath;
    if (method === 'GET') {
      if (!members[id]) throw Object.assign(Error('member missing'),{status:404});
      return members[id];
    }
    if (method === 'PATCH' && !roleId) {
      if (failNickFor.includes(id)) throw Object.assign(Error('nickname forbidden'),{status:403});
      members[id].nick = body.nick;
      return members[id];
    }
    if ((method === 'PUT' || method === 'DELETE') && roleId) {
      if (failRoleFor.includes(id)) throw Object.assign(Error('role forbidden'),{status:403});
      if (method === 'DELETE') members[id].roles = members[id].roles.filter(r => r !== roleId);
      else members[id].roles.push(roleId);
      return null;
    }
    throw Error(`Unexpected Discord call ${method} ${path}`);
  };
  const fetcher = async (url,options) => {
    assert.equal(options.headers.authorization,`Bearer ${secret}`);
    if (url.endsWith('/roster')) return Response.json({ok:true,roster,revokedDiscordIds,roleCatalog});
    if (url.endsWith('/handles')) {
      const payload = JSON.parse(options.body);
      feedback.push(payload);
      return Response.json({ok:true,updated:payload.handles.length,skipped:0,cleared:payload.clearedDiscordIds.length});
    }
    throw Error(`Unexpected website call ${url}`);
  };
  const sync = createSyncHandler({env,requestDiscord,fetcher,guildId});
  async function run({authorization = secret,discordId = aliceId} = {}) {
    const targeted = authorization === secret;
    const response = await sync(new Request('https://bot.example/api/sync',{
      method:'POST',headers:{authorization:`Bearer ${authorization}`,'content-type':'application/json'},
      body:JSON.stringify(targeted ? {discordId} : {}),
    }));
    return {status:response.status,body:await response.json()};
  }
  return {run,calls,feedback,members,channels};
}

const nicknamePatches = calls => calls.filter(c => c.method === 'PATCH');

test('verified OAuth-linked member gets exact forum nickname and global handle feedback',async () => {
  const h = harness();
  const {status,body} = await h.run();
  assert.equal(status,200);
  assert.equal(body.nicknamesChanged,1);
  assert.deepEqual(nicknamePatches(h.calls).map(c => c.body),[{nick:'Alice'}]);
  assert.deepEqual(h.feedback,[{handles:[{discordId:aliceId,username:'alice_global'}],clearedDiscordIds:[]}]);
});

test('already matching nickname is idempotent',async () => {
  const h = harness({members:{[aliceId]:{roles:[verifiedRoleId],nick:'Alice',user:{id:aliceId,username:'alice_global'}}}});
  const {body} = await h.run();
  assert.equal(body.nicknamesChanged,0);
  assert.equal(nicknamePatches(h.calls).length,0);
});

test('unverified member, absent gate, and invalid forum name never get a nickname PATCH',async () => {
  const unverified = harness({members:{[aliceId]:{roles:[],nick:null,user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await unverified.run()).body.pending,1);
  assert.equal(nicknamePatches(unverified.calls).length,0);
  const absent = harness({env:{DISCORD_TOKEN:token,HEARTBEAT_DISCORD_SYNC_SECRET:secret}});
  assert.equal((await absent.run()).body.pending,1);
  assert.equal(nicknamePatches(absent.calls).length,0);
  const invalid = harness({roster:[{discordId:aliceId,roles:[],forumName:'x'.repeat(33)}]});
  assert.equal((await invalid.run()).body.invalidNames,1);
  assert.equal(nicknamePatches(invalid.calls).length,0);
});

test('Membership Screening alone cannot bypass the configured User role gate',async () => {
  const h = harness({env:{DISCORD_TOKEN:token,HEARTBEAT_DISCORD_SYNC_SECRET:secret},
    guildFeatures:['MEMBER_VERIFICATION_GATE_ENABLED'],
    members:{[aliceId]:{roles:[],pending:false,nick:null,user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await h.run()).body.nicknamesChanged,0);
  assert.equal(nicknamePatches(h.calls).length,0);
});

test('revoked server verification clears only an exact forum nickname',async () => {
  const forumNick = harness({members:{[aliceId]:{roles:[],nick:'Alice',user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await forumNick.run()).body.nicknamesCleared,1);
  assert.equal(forumNick.members[aliceId].nick,null);
  const manualNick = harness({members:{[aliceId]:{roles:[],nick:'Manual',user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await manualNick.run()).body.nicknamesCleared,0);
  assert.equal(manualNick.members[aliceId].nick,'Manual');
  const unknownGate = harness({env:{DISCORD_TOKEN:token,HEARTBEAT_DISCORD_SYNC_SECRET:secret},
    members:{[aliceId]:{roles:[],nick:'Alice',user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await unknownGate.run()).body.nicknamesCleared,0);
  assert.equal(unknownGate.members[aliceId].nick,'Alice');
  const invalidGate = harness({env:{DISCORD_TOKEN:token,HEARTBEAT_DISCORD_SYNC_SECRET:secret,HEARTBEAT_DISCORD_VERIFIED_ROLE_ID:'invalid'},
    members:{[aliceId]:{roles:[],nick:'Alice',user:{id:aliceId,username:'alice_global'}}}});
  assert.equal((await invalidGate.run()).body.nicknamesCleared,0);
  assert.equal(invalidGate.members[aliceId].nick,'Alice');
});

test('403 nickname hierarchy error leaves other members processing',async () => {
  const h = harness({roster:[{discordId:aliceId,roles:[],forumName:'Alice'},{discordId:bobId,roles:[],forumName:'Bob'}],
    members:{[aliceId]:{roles:[verifiedRoleId],nick:null,user:{id:aliceId,username:'alice_global'}},
      [bobId]:{roles:[verifiedRoleId],nick:null,user:{id:bobId,username:'bob_global'}}},
    failNickFor:[aliceId]});
  const {body} = await h.run({authorization:token});
  assert.equal(body.nicknameForbidden,1);
  assert.equal(body.nicknamesChanged,1);
  assert.equal(h.members[bobId].nick,'Bob');
  assert.equal(h.feedback[0].handles.length,2);
});

test('targeted shared-secret request uses authoritative roster and rejects unknown or duplicate IDs',async () => {
  const h = harness();
  assert.equal((await h.run({authorization:'wrong'})).status,401);
  assert.equal((await h.run({discordId:bobId})).status,404);
  assert.equal(h.calls.length,0);
  const ambiguous = harness({roster:[{discordId:aliceId,roles:[],forumName:'Alice'},{discordId:aliceId,roles:[],forumName:'Other'}]});
  assert.equal((await ambiguous.run()).status,409);
  assert.equal(ambiguous.calls.length,0);
});

test('revoked link removes only managed access roles, preserves nickname, then acknowledges tombstone',async () => {
  const h = harness({roster:[],revokedDiscordIds:[oldId],
    members:{[oldId]:{roles:[managedRoleId,accessRoleId],nick:'Hand-set',user:{id:oldId,username:'old_global'}}},
    roles:[{id:managedRoleId,name:'HB Access · beta',permissions:'0'},
      {id:accessRoleId,name:'Some unrelated role',permissions:'0'}]});
  const {body} = await h.run({discordId:oldId});
  assert.equal(body.changed,1);
  assert.deepEqual(h.members[oldId].roles,[accessRoleId]);
  assert.equal(h.members[oldId].nick,'Hand-set');
  assert.equal(nicknamePatches(h.calls).length,0);
  assert.deepEqual(h.feedback,[{handles:[],clearedDiscordIds:[oldId]}]);
});

test('HWID Spoofer entitlement maps to its dedicated managed Discord role',async () => {
  const roleName='HB Access · product:hwid-spoofer';
  const h = harness({
    roster:[{discordId:aliceId,roles:['member','product:hwid-spoofer'],forumName:'Alice'}],
    roleCatalog:[{id:'product:hwid-spoofer',name:'HWID Spoofer'}],
    roles:[{id:managedRoleId,name:roleName,permissions:'0'}],
  });
  const {status,body}=await h.run();
  assert.equal(status,200);
  assert.equal(body.changed,1);
  assert.ok(h.members[aliceId].roles.includes(managedRoleId));
  assert.deepEqual(h.channels.map(channel=>channel.name),['❤️ HWID SPOOFER','hwid-spoofer-updates','hwid-spoofer-chat']);
  const created=h.calls.filter(call=>call.method==='POST'&&call.path.endsWith('/channels')).length;
  assert.equal(created,3);
  assert.equal((await h.run()).status,200);
  assert.equal(h.calls.filter(call=>call.method==='POST'&&call.path.endsWith('/channels')).length,created,'regular sync preserves existing channels');
});

test('revoked link clears exact former forum nickname after managed role cleanup',async () => {
  const h = harness({roster:[],revokedDiscordIds:[{discordId:oldId,previousForumName:'OldForum'}],
    members:{[oldId]:{roles:[managedRoleId,accessRoleId],nick:'OldForum',user:{id:oldId,username:'old_global'}}},
    roles:[{id:managedRoleId,name:'HB Access · beta',permissions:'0'},
      {id:accessRoleId,name:'Some unrelated role',permissions:'0'}]});
  const {body} = await h.run({discordId:oldId});
  assert.equal(body.nicknamesCleared,1);
  assert.equal(h.members[oldId].nick,null);
  assert.deepEqual(h.members[oldId].roles,[accessRoleId]);
  assert.deepEqual(h.feedback,[{handles:[],clearedDiscordIds:[oldId]}]);
});

test('forbidden former-name clear retains tombstone for retry but continues role cleanup',async () => {
  const h = harness({roster:[],revokedDiscordIds:[{discordId:oldId,previousForumName:'OldForum'}],
    members:{[oldId]:{roles:[managedRoleId],nick:'OldForum'}},
    roles:[{id:managedRoleId,name:'HB Access · beta',permissions:'0'}],failNickFor:[oldId]});
  const {body} = await h.run({discordId:oldId});
  assert.equal(body.nicknameForbidden,1);
  assert.equal(body.tombstonesCleared,0);
  assert.deepEqual(h.members[oldId].roles,[]);
  assert.deepEqual(h.feedback,[]);
});

test('inactive link clears only exact old forum nickname and sends no handle feedback',async () => {
  const h = harness({roster:[{discordId:aliceId,roles:[],previousForumName:'Alice'}],
    members:{[aliceId]:{roles:[verifiedRoleId],nick:'Alice',user:{id:aliceId,username:'alice_global'}}}});
  const {body} = await h.run();
  assert.equal(body.nicknamesCleared,1);
  assert.equal(h.members[aliceId].nick,null);
  assert.deepEqual(h.feedback,[]);
});

test('invalid role catalog or managed role permissions fail before any Discord write',async () => {
  const catalog = harness({roleCatalog:[{id:'game:' + 'x'.repeat(100),name:'Too long'}]});
  assert.equal((await catalog.run()).status,502);
  assert.equal(catalog.calls.length,0);
  const unsafeRole = harness({roles:[{id:managedRoleId,name:'HB Access · beta',permissions:'8'}]});
  await assert.rejects(() => unsafeRole.run(),/unexpected server permissions/);
  assert.equal(unsafeRole.calls.some(c => c.method !== 'GET'),false);
});

test('failed revocation does not acknowledge tombstone',async () => {
  const h = harness({roster:[],revokedDiscordIds:[oldId],
    members:{[oldId]:{roles:[managedRoleId],nick:'Hand-set'}},
    roles:[{id:managedRoleId,name:'HB Access · beta',permissions:'0'}],failRoleFor:[oldId]});
  await assert.rejects(() => h.run({discordId:oldId}),/role forbidden/);
  assert.deepEqual(h.feedback,[]);
});
