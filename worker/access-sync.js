const defaultUrl = 'https://heartbeat-bot.vercel.app/api/sync';

export function startAccessSync({token,fetcher = fetch,url = defaultUrl,intervalMs = 1800000,
  timeoutMs = 90000, schedule = setInterval, unschedule = clearInterval, logger = console} = {}) {
  if (!token) throw Error('Missing Discord token for access sync');
  let inFlight = false, stopped = false, failed = false;
  async function run() {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const response = await fetcher(url,{
        method:'POST',headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!result.ok) throw Error('Sync rejected');
      if (result.nicknameForbidden) throw Error(`Nickname updates forbidden for ${result.nicknameForbidden} member(s)`);
      if (failed) logger.log(JSON.stringify({event:'access_sync_recovered'}));
      failed = false;
      if (result.changed || result.nicknamesChanged || result.nicknamesCleared || result.handlesUpdated || result.tombstonesCleared)
        logger.log(JSON.stringify({event:'access_sync',changed:result.changed || 0,nicknamesChanged:result.nicknamesChanged || 0,
          nicknamesCleared:result.nicknamesCleared || 0,handlesUpdated:result.handlesUpdated || 0,tombstonesCleared:result.tombstonesCleared || 0}));
    } catch (error) {
      if (!failed) logger.warn(JSON.stringify({event:'access_sync_failed',reason:error?.message || 'unknown'}));
      failed = true;
    } finally {
      inFlight = false;
    }
  }
  const timer = schedule(() => { void run(); },intervalMs);
  timer?.unref?.();
  void run();
  return () => { stopped = true; unschedule(timer); };
}
