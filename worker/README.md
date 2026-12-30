# Live support listener

Discord Gateway delivers human mentions immediately. The listener shows typing before calling the existing website support API, which owns the approved documentation and short OpenAI answers. It needs DISCORD_TOKEN and HEARTBEAT_DISCORD_SYNC_SECRET from the existing production environment. Both the Heart Beat app account and its role are accepted. Message Content intent is enabled in the Discord Developer Portal and requested by the listener so role-tagged questions are readable. Only tagged questions are sent to the support API.

Run `npm ci` and `npm start` in this directory on Node 24. Vercel builds its Dockerfile as a production daemon. Monitor runtime logs for `gateway_ready`, `answered` (elapsed milliseconds), or `reply_failed`. Logs omit question and answer content. Discord.js reconnects and resumes the session.

The old minute poll is disabled by default because persisting its cursor lease through the forum document exhausts database transfer quotas. Set `HEARTBEAT_POLL_FALLBACK_ENABLED=true` only for a short recovery window. The live listener handles up to eight concurrent questions and ignores bots, webhooks, other servers, and messages without a mention.

Vercel Daemons is beta. The minimum instance is 1 GiB. Hobby includes only 420 GB-hours/month across the team, roughly 17.5 days for one continuously running instance, not a full month. No plan upgrade is configured. Polling remains available when the daemon is unavailable. For sustained 24/7 immediate delivery, move this container to an always-on host or arrange additional hosting capacity. See https://vercel.com/docs/daemons/limits.

The listener also runs a full website access sync on startup and every 30 minutes while connected. The sync uses the authoritative private roster and is bounded to 90 seconds with no overlapping runs. This picks up the Discord `User` verification role after a member links their forum profile. Set `HEARTBEAT_DISCORD_VERIFIED_ROLE_ID` to that role ID; without it, forum nickname changes fail closed. A 30-minute GitHub Actions role sync remains a fallback when the daemon is unavailable. The listener logs sync failures once until recovery.

Rollback: remove `daemons` from vercel.json and redeploy; existing ticket and polling endpoints continue to work.
