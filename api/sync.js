import { timingSafeEqual } from 'node:crypto';
import config from '../config.json' with {type:'json'};
import { discord } from '../lib/discord.js';
import { ensureSpooferChannels } from '../lib/spoofer-channels.js';

const snowflake = id => typeof id === 'string' && /^\d{17,20}$/.test(id);
const forbidden = error => error?.status === 403 || /-> 403(?:\s|$)/.test(String(error?.message));
const notFound = error => error?.status === 404 || /-> 404(?:\s|$)/.test(String(error?.message));
const safeName = name => typeof name === 'string' && name.length > 0 && name.length <= 32 && name === name.trim() && !/[\p{Cc}\p{Cf}]/u.test(name);
const safeHandle = name => typeof name === 'string' && name.length > 0 && name.length <= 32 && !/[\p{Cc}\p{Cf}]/u.test(name);

function bearerMatches(header, secret) {
  if (!secret) return false;
  const expected = Buffer.from('Bearer ' + secret), actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function createSyncHandler({env = process.env, requestDiscord = discord, fetcher = fetch, guildId = config.guildId} = {}) {
  return async function sync(request) {
    const header = request.headers.get('authorization') || '';
    const fullSync = bearerMatches(header, env.DISCORD_TOKEN);
    const targetedSync = !fullSync && bearerMatches(header, env.HEARTBEAT_DISCORD_SYNC_SECRET);
    if (!fullSync && !targetedSync) return Response.json({ok:false}, {status:401});
    const syncSecret = env.HEARTBEAT_DISCORD_SYNC_SECRET;
    if (!syncSecret) return Response.json({ok:false,error:'Sync not configured'}, {status:503});

    let targetId;
    if (targetedSync) {
      let input;
      try { input = await request.json(); } catch { return Response.json({ok:false,error:'Invalid target'}, {status:400}); }
      targetId = input?.discordId;
      if (!snowflake(targetId)) return Response.json({ok:false,error:'Invalid target'}, {status:400});
    }

    const response = await fetcher('https://heartbeatpub.com/api/internal/discord/roster', {
      headers:{authorization:'Bearer ' + syncSecret}, signal:AbortSignal.timeout(15000),
    });
    if (!response.ok) return Response.json({ok:false,error:'Website roster unavailable'}, {status:502});
    const data = await response.json();
    if (!data.ok || !Array.isArray(data.roster) || !Array.isArray(data.roleCatalog)) return Response.json({ok:false}, {status:502});

    // Reject ambiguous links before any Discord write. The caller supplies an ID,
    // never a forum name; only the verified website roster supplies names.
    const linked = new Map();
    for (const entry of data.roster) {
      if (!snowflake(entry.discordId) || !Array.isArray(entry.roles) || !entry.roles.every(id => typeof id === 'string')) return Response.json({ok:false,error:'Invalid roster'}, {status:502});
      if (entry.forumName !== undefined && typeof entry.forumName !== 'string') return Response.json({ok:false,error:'Invalid roster'}, {status:502});
      if (entry.previousForumName !== undefined && typeof entry.previousForumName !== 'string') return Response.json({ok:false,error:'Invalid roster'}, {status:502});
      if (entry.forumName !== undefined && entry.previousForumName !== undefined) return Response.json({ok:false,error:'Invalid roster'}, {status:502});
      if (entry.forumName === undefined && entry.roles.length) return Response.json({ok:false,error:'Invalid roster'}, {status:502});
      if (linked.has(entry.discordId)) return Response.json({ok:false,error:'Ambiguous roster'}, {status:409});
      linked.set(entry.discordId, entry);
    }
    if (data.revokedDiscordIds !== undefined && !Array.isArray(data.revokedDiscordIds)) return Response.json({ok:false,error:'Invalid revoked roster'}, {status:502});
    const revoked = new Map();
    for (const record of data.revokedDiscordIds || []) {
      const id = typeof record === 'string' ? record : record?.discordId;
      if (!snowflake(id)) return Response.json({ok:false,error:'Invalid revoked roster'}, {status:502});
      if (record && typeof record === 'object' && record.previousForumName !== undefined && typeof record.previousForumName !== 'string')
        return Response.json({ok:false,error:'Invalid revoked roster'}, {status:502});
      if (revoked.has(id)) return Response.json({ok:false,error:'Ambiguous revoked roster'}, {status:409});
      if (!linked.has(id)) revoked.set(id,typeof record === 'string' ? undefined : record.previousForumName);
    }
    if (targetId && !linked.has(targetId) && !revoked.has(targetId)) return Response.json({ok:false,error:'Target not verified'}, {status:404});
    const unlinked = id => ({discordId:id,roles:[],unlinked:true,previousForumName:revoked.get(id)});
    const targets = targetId ? [linked.get(targetId) || unlinked(targetId)] : [...data.roster,...[...revoked.keys()].map(unlinked)];

    // Validate the complete role contract before any nickname or role write.
    const roleSpecs = [];
    for (const entry of data.roleCatalog) {
      if (typeof entry?.id !== 'string' || typeof entry.name !== 'string') return Response.json({ok:false,error:'Invalid role catalog'}, {status:502});
      if (entry.id !== 'beta' && !entry.id.startsWith('game:') && entry.id !== 'product:hwid-spoofer') continue;
      const name = 'HB Access · ' + entry.id;
      if (name.length > 100) return Response.json({ok:false,error:'Invalid role catalog'}, {status:502});
      roleSpecs.push({...entry,roleName:name});
    }
    const roles = await requestDiscord('GET', '/guilds/' + guildId + '/roles');
    if (!Array.isArray(roles)) throw Error('Invalid guild roles');
    for (const role of roles.filter(r => r.name.startsWith('HB Access · '))) {
      if (BigInt(role.permissions) !== 0n) throw Error('Managed access role has unexpected server permissions');
    }
    // The production daemon calls this endpoint on startup and every two minutes.
    // Provision the private product channels here so they appear without running
    // the one-off game-setup workflow, while preserving existing channel settings.
    if (roleSpecs.some(entry => entry.id === 'product:hwid-spoofer')) {
      if (!snowflake(config.support?.botId)) throw Error('Missing configured Discord bot ID');
      const channels = await requestDiscord('GET', '/guilds/' + guildId + '/channels');
      if (!Array.isArray(channels)) throw Error('Invalid guild channels');
      await ensureSpooferChannels({discord:requestDiscord,guildId,botId:config.support.botId,roles,channels});
    }

    // The server independently verifies a linked member with its User role.
    // An absent or invalid role ID fails closed.
    const verifiedRoleId = env.HEARTBEAT_DISCORD_VERIFIED_ROLE_ID;
    const hasVerifiedRoleGate = snowflake(verifiedRoleId);
    let changed = 0, missing = 0, nicknamesChanged = 0, nicknamesCleared = 0, nicknameForbidden = 0, invalidNames = 0, pending = 0;
    const members = [], handles = [], clearedDiscordIds = [], unresolvedRevocations = new Set();
    for (const entry of targets) {
      let member;
      try { member = await requestDiscord('GET', '/guilds/' + guildId + '/members/' + entry.discordId); }
      catch (error) {
        if (notFound(error)) { missing++; if (entry.unlinked) clearedDiscordIds.push(entry.discordId); continue; }
        throw error;
      }
      if (!Array.isArray(member.roles)) throw Error('Invalid guild member');
      members.push({entry,member});
      if (entry.unlinked || (entry.forumName === undefined && entry.previousForumName !== undefined)) {
        // Only clear a nickname proven to be the old forum name. A manual or
        // otherwise changed nickname is left alone.
        if (safeName(entry.previousForumName) && member.nick === entry.previousForumName) {
          try {
            await requestDiscord('PATCH', '/guilds/' + guildId + '/members/' + entry.discordId, {nick:null});
            nicknamesCleared++;
          } catch (error) {
            if (forbidden(error)) { nicknameForbidden++; unresolvedRevocations.add(entry.discordId); }
            else throw error;
          }
        }
        if (entry.unlinked) continue;
      }

      if (entry.forumName !== undefined) {
        if (!safeName(entry.forumName)) invalidNames++;
        else if (!hasVerifiedRoleGate || !member.roles.includes(verifiedRoleId)) {
          pending++;
          // If the configured server verification is revoked, remove only the
          // forum nickname this sync would have assigned.
          if (hasVerifiedRoleGate && member.nick === entry.forumName) {
            try {
              await requestDiscord('PATCH', '/guilds/' + guildId + '/members/' + entry.discordId, {nick:null});
              nicknamesCleared++;
            } catch (error) {
              if (forbidden(error)) nicknameForbidden++;
              else throw error;
            }
          }
        } else if (member.nick !== entry.forumName) {
          try {
            await requestDiscord('PATCH', '/guilds/' + guildId + '/members/' + entry.discordId, {nick:entry.forumName});
            nicknamesChanged++;
          } catch (error) {
            // A guild owner or member above the bot may be uneditable. Continue
            // reconciling other verified members and surface the failure count.
            if (forbidden(error)) nicknameForbidden++;
            else throw error;
          }
        }
      }
      if (entry.forumName !== undefined && member.user?.id === entry.discordId && safeHandle(member.user.username)) {
        handles.push({discordId:entry.discordId,username:member.user.username});
      }
    }

    const mapping = new Map(), privateMappings = new Map();
    for (const entry of roleSpecs) {
      let role = roles.find(r => r.name === entry.roleName);
      if (!role) { role = await requestDiscord('POST', '/guilds/' + guildId + '/roles', {name:entry.roleName,permissions:'0',mentionable:false}); roles.push(role); }
      if (BigInt(role.permissions) !== 0n) throw Error('Managed access role has unexpected server permissions');
      mapping.set(entry.id, role.id);
      const normalized = entry.name.toLowerCase().replace(/ access$/,'').replace(/[^a-z0-9]/g,'');
      if (normalized === 'gaylorant' && config.games['gay-lorant']) privateMappings.set(entry.id, config.games['gay-lorant'].roleId);
    }
    const managed = [...new Set([...roles.filter(r => r.name.startsWith('HB Access · ') && BigInt(r.permissions) === 0n).map(r => r.id), ...privateMappings.values()])];
    for (const {entry,member} of members) {
      const wanted = new Set(entry.roles.flatMap(id => [mapping.get(id),privateMappings.get(id)]).filter(Boolean));
      for (const roleId of managed) {
        const has = member.roles.includes(roleId), want = wanted.has(roleId);
        if (has === want) continue;
        await requestDiscord(want ? 'PUT' : 'DELETE', '/guilds/' + guildId + '/members/' + entry.discordId + '/roles/' + roleId);
        changed++;
      }
      if (entry.unlinked && !unresolvedRevocations.has(entry.discordId)) clearedDiscordIds.push(entry.discordId);
    }

    // The guild API is authoritative for current global usernames. The website
    // accepts updates only for unique linked IDs. Failed feedback is retried by
    // the regular full sync; no forum data is inferred from Discord display names.
    let handlesUpdated = 0, handlesFailed = 0, tombstonesCleared = 0, tombstonesAckFailed = 0;
    const batches = Math.max(Math.ceil(handles.length / 100), Math.ceil(clearedDiscordIds.length / 100));
    for (let i = 0; i < batches; i++) {
      const batch = handles.slice(i * 100,(i + 1) * 100);
      const clearBatch = clearedDiscordIds.slice(i * 100,(i + 1) * 100);
      try {
        const result = await fetcher('https://heartbeatpub.com/api/internal/discord/handles', {
          method:'POST',headers:{authorization:'Bearer ' + syncSecret,'content-type':'application/json'},
          body:JSON.stringify({handles:batch,clearedDiscordIds:clearBatch}),signal:AbortSignal.timeout(15000),
        });
        if (!result.ok) throw Error('Handle feedback unavailable');
        const payload = await result.json();
        if (!payload.ok || !Number.isInteger(payload.updated) || !Number.isInteger(payload.cleared)) throw Error('Invalid handle feedback');
        handlesUpdated += payload.updated;
        tombstonesCleared += payload.cleared;
      } catch {
        handlesFailed += batch.length;
        tombstonesAckFailed += clearBatch.length;
        console.warn('Discord handle feedback unavailable');
      }
    }
    return Response.json({ok:true,changed,missing,members:data.roster.length,nicknamesChanged,nicknamesCleared,nicknameForbidden,invalidNames,pending,handlesUpdated,handlesFailed,tombstonesCleared,tombstonesAckFailed});
  };
}

const handler = createSyncHandler();
export async function POST(request) { return handler(request); }
