// Private support channels: requester, configured King's role, and bot only.
export const closeButton = [{type:1,components:[{type:2,style:4,label:'Close Ticket',custom_id:'support:close'}]}];
export const ticketPermissions = ({ guildId, userId, staffRoleId, botId }) => {
  const access = String((1n << 10n) | (1n << 11n) | (1n << 16n) | (1n << 15n));
  return [
    { id: guildId, type: 0, allow: '0', deny: String(1n << 10n) },
    ...[userId, botId].map(id => ({ id, type: 1, allow: access, deny: '0' })),
    { id: staffRoleId, type: 0, allow: access, deny: '0' },
  ];
};

export async function openTicket(interaction, config, discord) {
  const support = config.support;
  if (!support?.staffRoleId || !support?.categoryId || !support?.botId) {
    return 'Support is not configured yet.';
  }
  const userId = interaction.member?.user?.id;
  if (!userId || interaction.guild_id !== config.guildId) return 'Invalid ticket request.';
  const marker = `heartbeat-ticket:${userId}`;
  const channels = await discord('GET', `/guilds/${config.guildId}/channels`);
  const existing = channels.find(c => c.parent_id === support.categoryId && c.topic === marker);
  if (existing) return `Your ticket is already open: <#${existing.id}>.`;
  const channel = await discord('POST', `/guilds/${config.guildId}/channels`, {
    name: `ticket-${userId}`, type: 0, parent_id: support.categoryId, topic: marker,
    permission_overwrites: ticketPermissions({ guildId: config.guildId, userId,
      staffRoleId: support.staffRoleId, botId: support.botId }),
  });
  await discord('POST', `/channels/${channel.id}/messages`, {
    content: `<@${userId}> Describe your issue, game, and error code here. King's support can reply privately. Never post passwords or license keys.`,
    allowed_mentions: { users: [userId], parse: [] },
    components: closeButton,
  });
  return `Your private support ticket: <#${channel.id}>.`;
}
