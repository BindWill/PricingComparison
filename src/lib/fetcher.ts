import { randomUUID } from 'crypto';
import { TRADE_ROUTES } from './routes';
import { ALL_PROVIDERS } from './providers';
import { insertQuote } from './db';

const CROSS_CHAIN_TYPES = new Set(['bridge', 'aggregator']);

export async function fetchAllQuotes(): Promise<{
  success: number;
  failed: number;
  batchId: string;
  results: Array<{ routeId: string; provider: string; status: string; durationMs: number }>;
}> {
  // Single batch ID for the entire fetch cycle — proves all quotes came from one run
  const batchId = randomUUID();
  let success = 0;
  let failed = 0;
  const results: Array<{ routeId: string; provider: string; status: string; durationMs: number }> = [];

  for (const route of TRADE_ROUTES) {
    const isCrossChain = route.sourceChain.id !== route.destChain.id;
    const providers = isCrossChain
      ? ALL_PROVIDERS.filter((p) => CROSS_CHAIN_TYPES.has(p.type))
      : ALL_PROVIDERS;

    // Batch timestamp: the EXACT moment all providers start fetching for this route
    // This is the fair comparison point — all providers get the same start time
    const batchTimestamp = Date.now();

    // Fire ALL providers simultaneously
    const startTimes = providers.map(() => Date.now());
    const settled = await Promise.allSettled(
      providers.map((p, i) => {
        startTimes[i] = Date.now();
        return p.getQuote(route);
      })
    );
    const endTime = Date.now();

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      const result = settled[i];
      const quote = result.status === 'fulfilled' ? result.value : null;
      const durationMs = endTime - startTimes[i];

      if (quote) {
        insertQuote({
          // Use batch timestamp, NOT the individual provider's Date.now()
          // This ensures all quotes for a route share the exact same timestamp
          timestamp: batchTimestamp,
          provider: quote.provider,
          route_id: route.id,
          source_chain: quote.sourceChain,
          dest_chain: quote.destChain,
          source_token: quote.sourceToken,
          dest_token: quote.destToken,
          input_amount: quote.inputAmount,
          output_amount: quote.outputAmount,
          gas_estimate_usd: quote.gasEstimateUsd,
          effective_rate: quote.effectiveRate,
          batch_id: batchId,
          fetch_duration_ms: durationMs,
        });
        success++;
        results.push({ routeId: route.id, provider: provider.name, status: 'ok', durationMs });
      } else {
        failed++;
        results.push({ routeId: route.id, provider: provider.name, status: 'failed', durationMs });
      }
    }
  }

  return { success, failed, batchId, results };
}
