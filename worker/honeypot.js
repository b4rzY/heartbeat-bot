// This rule applies only to the explicitly provisioned trap channel.
export function createHoneypot({config, request, log = console.log}) {
  const handled = new Set();
  return async message => {
    if (!config.channelId || message.guild_id !== config.guildId || message.channel_id !== config.channelId) return false;
    if (message.author.id === config.botId || handled.has(message.id)) return true;
    try {
      if (message.webhook_id) {
        await request('DELETE', `/channels/${config.channelId}/messages/${message.id}`);
        await audit('Deleted webhook spam; a webhook is not a member and cannot be kicked.', message);
      } else {
        // Always fetch current membership before deciding; never infer trust from a display name.
        const [guild, member] = await Promise.all([
          request('GET', `/guilds/${config.guildId}`),
          request('GET', `/guilds/${config.guildId}/members/${message.author.id}`),
        ]);
        if (guild.owner_id === message.author.id || member.roles.includes(config.staffRoleId)) return true;
        await request('DELETE', `/channels/${config.channelId}/messages/${message.id}`);
        await request('DELETE', `/guilds/${config.guildId}/members/${message.author.id}`);
        await audit('Kicked member for posting in the clearly marked honeypot.', message);
      }
      handled.add(message.id);
      if (handled.size > 1000) handled.delete(handled.values().next().value);
    } catch (error) {
      log(JSON.stringify({event:'honeypot_failed', messageId:message.id, code:error.code || 'request_failed'}));
      try { await audit('Honeypot action incomplete. Check member hierarchy, bot permissions, and runtime logs.', message); } catch {}
    }
    return true;
  };
  async function audit(action, message) {
    log(JSON.stringify({event:'honeypot_action', userId:message.author.id, messageId:message.id, action}));
    if (config.logChannelId) await request('POST', `/channels/${config.logChannelId}/messages`, {
      content:`${action}\nAccount: ${message.author.id}\nMessage: ${message.id}`,
      allowed_mentions:{parse:[]}, nonce:message.id, enforce_nonce:true,
    });
  }
}
