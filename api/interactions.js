// Discord interactions endpoint: verifies the signature and toggles game roles
// when someone clicks a button in #choose-your-games.
import { createPublicKey, verify } from 'node:crypto';
import config from '../config.json' with { type: 'json' };
import { discord } from '../lib/discord.js';
import { waitUntil } from '@vercel/functions';
import { openTicket } from '../lib/tickets.js';
import { GAMES } from '../lib/games.js';

const key = createPublicKey({
  key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(process.env.DISCORD_PUBLIC_KEY, 'hex')]),
  format: 'der',
  type: 'spki',
});
const gameRoles = new Set(GAMES.filter(g => !g.private).map(g => config.games[g.slug]?.roleId).filter(Boolean));

const reply = (content) => Response.json({ type: 4, data: { content, flags: 64 } });

export async function POST(request) {
  const body = await request.text();
  const sig = request.headers.get('x-signature-ed25519');
  const ts = request.headers.get('x-signature-timestamp');
  if (!sig || !ts || !verify(null, Buffer.from(ts + body), key, Buffer.from(sig, 'hex'))) {
    return new Response('bad signature', { status: 401 });
  }

  const i = JSON.parse(body);
  if (i.type === 1) return Response.json({ type: 1 }); // PING
  if (i.guild_id !== config.guildId) return reply('This action is only available in Heart Beat.');
  if (i.type === 3 && i.data.custom_id === 'support:open') {
    waitUntil((async () => {
      let content;
      try { content = await openTicket(i, config, discord); }
      catch { content = 'Ticket creation failed. Please retry or contact King’s support.'; }
      await discord('PATCH', `/webhooks/${i.application_id}/${i.token}/messages/@original`, {
        content, allowed_mentions: { parse: [] },
      });
    })());
    return Response.json({ type: 5, data: { flags: 64 } });
  }

  if (i.type === 3 && i.data.custom_id.startsWith('role:')) {
    const roleId = i.data.custom_id.slice(5);
    if (!gameRoles.has(roleId) || !i.member) return reply('Unknown role.');
    const has = i.member.roles.includes(roleId);
    await discord(has ? 'DELETE' : 'PUT', `/guilds/${i.guild_id}/members/${i.member.user.id}/roles/${roleId}`);
    return reply(has ? `Removed <@&${roleId}>.` : `Added <@&${roleId}> — you'll be pinged for its updates.`);
  }

  return reply('Unknown interaction.');
}
