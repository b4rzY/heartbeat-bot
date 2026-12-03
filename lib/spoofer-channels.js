// The spoofer role is granted by the website roster sync, never by a public picker.
export const SPOOFER_ACCESS_ROLE = 'HB Access · product:hwid-spoofer';

const VIEW = 1n << 10n;
const SEND = 1n << 11n;
const EMBED = 1n << 14n;
const HISTORY = 1n << 16n;
const REACT = 1n << 6n;
const THREADS = (1n << 35n) | (1n << 36n) | (1n << 38n);
const TEXT = 0;
const CATEGORY = 4;

function overwrite(list, id, type) {
  return list.find(entry => entry.id === id && entry.type === type);
}

function verifyPrivate(channel, guildId, roleId, botId, readOnly) {
  if (!Array.isArray(channel.permission_overwrites)) throw Error(`Cannot verify private permissions on ${channel.name}`);
  const everyone = overwrite(channel.permission_overwrites, guildId, 0);
  const access = overwrite(channel.permission_overwrites, roleId, 0);
  if (!everyone || !access || !(BigInt(everyone.deny) & VIEW) || !(BigInt(access.allow) & VIEW) ||
      (readOnly && !(BigInt(access.deny) & SEND))) {
    throw Error(`Existing ${channel.name} has unsafe access permissions`);
  }
  if (channel.permission_overwrites.some(entry => entry.id !== roleId && entry.id !== botId &&
      (BigInt(entry.allow) & VIEW))) {
    throw Error(`Existing ${channel.name} grants viewing to another role or member`);
  }
}

export async function ensureSpooferChannels({discord, guildId, botId, roles, channels}) {
  const matched = roles.filter(role => role.name === SPOOFER_ACCESS_ROLE);
  if (matched.length > 1) throw Error('Duplicate HWID Spoofer access roles');
  let role = matched[0];
  if (!role) {
    role = await discord('POST', `/guilds/${guildId}/roles`, {
      name:SPOOFER_ACCESS_ROLE, permissions:'0', mentionable:false, hoist:false, color:0xe91e63,
    });
    roles.push(role);
  }
  if (BigInt(role.permissions) !== 0n) throw Error('HWID Spoofer access role has server permissions');

  const botAllow = {id:botId,type:1,allow:String(VIEW | SEND | EMBED | HISTORY),deny:'0'};
  const everyoneDeny = {id:guildId,type:0,allow:'0',deny:String(VIEW)};
  const memberAllow = {id:role.id,type:0,allow:String(VIEW | SEND | HISTORY),deny:'0'};
  const memberReadOnly = {id:role.id,type:0,allow:String(VIEW | HISTORY),deny:String(SEND | THREADS | REACT)};
  const privateAccess = [botAllow,everyoneDeny,memberAllow];
  const privateUpdates = [botAllow,everyoneDeny,memberReadOnly];

  async function ensure(name, type, parentId, permissions, topic, readOnly=false) {
    const existing = channels.filter(channel => channel.name === name && channel.type === type &&
      (channel.parent_id ?? null) === (parentId ?? null));
    if (existing.length > 1) throw Error(`Duplicate ${name} channels`);
    if (existing.length) {
      verifyPrivate(existing[0],guildId,role.id,botId,readOnly);
      return existing[0];
    }
    const channel = await discord('POST', `/guilds/${guildId}/channels`, {
      name,type,parent_id:parentId ?? undefined,permission_overwrites:permissions,topic,
    });
    verifyPrivate(channel,guildId,role.id,botId,readOnly);
    channels.push(channel);
    return channel;
  }

  const category = await ensure('❤️ HWID SPOOFER',CATEGORY,null,privateAccess);
  const updates = await ensure('hwid-spoofer-updates',TEXT,category.id,privateUpdates,
    'Heartbeat HWID Spoofer news and maintenance',true);
  const chat = await ensure('hwid-spoofer-chat',TEXT,category.id,privateAccess,
    'Support and discussion for active HWID Spoofer members');
  return {roleId:role.id,categoryId:category.id,updatesId:updates.id,chatId:chat.id};
}
