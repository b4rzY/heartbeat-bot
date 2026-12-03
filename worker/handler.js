export const GUILD_ID = '471138099871744030';
export const BOT_ROLE_ID = '1555637029558026393';
export function questionFrom(message, botId) {
  if (message.guildId !== GUILD_ID || message.author.bot || message.webhookId) return null;
  if (!message.mentions.users.has(botId) && !message.mentions.roles?.has(BOT_ROLE_ID)) return null;
  return message.content.replace(new RegExp(`<@!?${botId}>|<@&${BOT_ROLE_ID}>`, 'g'), '').trim().slice(0, 1500) || 'Hello';
}

export function createHandler({botId, answer, log = console.log}) {
  const pending = new Map();
  return async function handle(message) {
    const question = questionFrom(message, botId);
    if (!question || pending.has(message.id)) return;
    // Bounded concurrency. The minute poller catches overflow if the service is busy.
    if (pending.size >= 8) return;
    const started = Date.now();
    pending.set(message.id, true);
    try {
      await message.channel.sendTyping().catch(() => {});
      let result;
      try { result = await answer(question); }
      catch { result = {answer: 'I’m having trouble checking the support information. Please try again shortly or open a private support ticket.'}; }
      await message.channel.send({
        content: result.answer.slice(0, 1800),
        nonce: message.id, enforceNonce: true,
        reply: {messageReference: message.id, failIfNotExists: false},
        allowedMentions: {parse: [], repliedUser: false},
      });
      log(JSON.stringify({event: 'answered', messageId: message.id, elapsedMs: Date.now() - started}));
    } catch (error) {
      log(JSON.stringify({event: 'reply_failed', code: error.code || 'unknown'}));
    } finally { pending.delete(message.id); }
  };
}
