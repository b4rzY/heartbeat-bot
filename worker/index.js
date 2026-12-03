import {Client, Events, GatewayIntentBits, Options} from 'discord.js';
import {createHandler} from './handler.js';

if (!process.env.DISCORD_TOKEN || !process.env.HEARTBEAT_DISCORD_SYNC_SECRET) throw Error('Missing required support credentials');
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  makeCache: Options.cacheWithLimits({...Options.DefaultMakeCacheSettings, MessageManager: 0}),
  allowedMentions: {parse: [], repliedUser: false},
});
client.once(Events.ClientReady, () => {
  console.log(JSON.stringify({event: 'gateway_ready', botId: client.user.id}));
  const handle = createHandler({botId: client.user.id, answer: async question => {
    const response = await fetch('https://heartbeatpub.com/api/internal/support/answer', {
      method: 'POST',
      headers: {'content-type': 'application/json', authorization: `Bearer ${process.env.HEARTBEAT_DISCORD_SYNC_SECRET}`},
      body: JSON.stringify({question}), signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw Error(`Support API status ${response.status}`);
    const result = await response.json();
    if (typeof result.answer !== 'string' || !result.answer.trim()) throw Error('Empty support answer');
    return result;
  }});
  client.on(Events.MessageCreate, handle);
});
client.on(Events.Error, () => console.error('gateway_error'));
client.on(Events.ShardDisconnect, event => console.log(JSON.stringify({event:'gateway_disconnected', code:event.code})));
client.on(Events.ShardResume, () => console.log('gateway_resumed'));
process.on('SIGTERM', () => {client.destroy(); process.exit(0);});
process.on('SIGINT', () => {client.destroy(); process.exit(0);});
await client.login(process.env.DISCORD_TOKEN);
