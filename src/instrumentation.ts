// Patch fetch to strip invalid "referrer: client" from ethers v5,
// and spin up a built-in quote poller so `npm run dev` / `next start`
// auto-fetches every minute — no separate cron process needed.
export async function register() {
  if (typeof globalThis.fetch === 'function') {
    const origFetch = globalThis.fetch;
    globalThis.fetch = function patchedFetch(
      input: RequestInfo | URL,
      init?: RequestInit
    ) {
      if (init && (init as any).referrer === 'client') {
        const { referrer, ...rest } = init as any;
        return origFetch(input, rest);
      }
      return origFetch(input, init);
    } as typeof fetch;
  }

  // Only run the poller on the Node.js server runtime, not edge.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Skip during build
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  // Allow opt-out (useful when running the standalone `npm run cron` process)
  if (process.env.DISABLE_AUTO_POLL === '1') return;

  // Avoid double-starting across HMR reloads
  const g = globalThis as any;
  if (g.__quotePollerStarted) return;
  g.__quotePollerStarted = true;

  const { fetchAllQuotes } = await import('./lib/fetcher');
  let inFlight = false;
  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const result = await fetchAllQuotes();
      console.log(
        `[poll ${new Date().toISOString()}] ${result.success} ok / ${result.failed} fail`
      );
    } catch (err) {
      console.error('[poll] error:', err);
    } finally {
      inFlight = false;
    }
  };

  // Kick off shortly after boot, then every 60s
  setTimeout(tick, 5_000);
  setInterval(tick, 60_000);
  console.log('[poll] auto-poller started — fetching every 60s');
}
