import { NextRequest, NextResponse } from 'next/server';
import {
  getLatestQuotePerProvider,
  getLatestBatchQuotes,
  getQuoteHistory,
  getWinRates,
  getGlobalStats,
} from '@/lib/db';
import { TRADE_ROUTES, TOKEN_PAIRS, CROSS_CHAIN_ROUTE_LIST } from '@/lib/routes';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const routeId = searchParams.get('routeId');
  const pairId = searchParams.get('pairId');
  const period = searchParams.get('period') || '24h';
  const periodHours = period === '7d' ? 168 : period === '30d' ? 720 : 24;

  // Single route detail
  if (routeId) {
    const snapshot = getLatestBatchQuotes(routeId);
    const history = getQuoteHistory(routeId, periodHours);
    const winRates = getWinRates(routeId, periodHours);
    const route = TRADE_ROUTES.find((r) => r.id === routeId);

    return NextResponse.json({
      routeId,
      displayName: route?.displayName || routeId,
      latestQuotes: snapshot.quotes,
      batchId: snapshot.batchId,
      batchTimestamp: snapshot.batchTimestamp,
      providerCount: snapshot.providerCount,
      history,
      winRates: winRates.rates,
      winRateStats: { totalBuckets: winRates.totalBuckets, excludedThinBuckets: winRates.excludedThinBuckets },
    });
  }

  // Token pair detail (buy + sell)
  if (pairId) {
    const pair = TOKEN_PAIRS.find((p) => p.id === pairId);
    if (!pair) return NextResponse.json({ error: 'Pair not found' }, { status: 404 });

    // Fair snapshot — only quotes from the most recent batch per side
    const sellSnap = pair.sellRouteId ? getLatestBatchQuotes(pair.sellRouteId) : { quotes: [], batchId: null, batchTimestamp: null, providerCount: 0 };
    const buySnap = pair.buyRouteId ? getLatestBatchQuotes(pair.buyRouteId) : { quotes: [], batchId: null, batchTimestamp: null, providerCount: 0 };

    const sellHistory = pair.sellRouteId ? getQuoteHistory(pair.sellRouteId, periodHours) : [];
    const buyHistory = pair.buyRouteId ? getQuoteHistory(pair.buyRouteId, periodHours) : [];
    const sellWinRates = pair.sellRouteId ? getWinRates(pair.sellRouteId, periodHours) : { rates: {}, totalBuckets: 0, excludedThinBuckets: 0 };
    const buyWinRates = pair.buyRouteId ? getWinRates(pair.buyRouteId, periodHours) : { rates: {}, totalBuckets: 0, excludedThinBuckets: 0 };

    return NextResponse.json({
      pair,
      sell: {
        quotes: sellSnap.quotes,
        batchId: sellSnap.batchId,
        batchTimestamp: sellSnap.batchTimestamp,
        providerCount: sellSnap.providerCount,
        history: sellHistory,
        winRates: sellWinRates.rates,
        winRateStats: { totalBuckets: sellWinRates.totalBuckets, excludedThinBuckets: sellWinRates.excludedThinBuckets },
      },
      buy: {
        quotes: buySnap.quotes,
        batchId: buySnap.batchId,
        batchTimestamp: buySnap.batchTimestamp,
        providerCount: buySnap.providerCount,
        history: buyHistory,
        winRates: buyWinRates.rates,
        winRateStats: { totalBuckets: buyWinRates.totalBuckets, excludedThinBuckets: buyWinRates.excludedThinBuckets },
      },
    });
  }

  // Homepage — token pairs overview. Use fair batch snapshots for each side.
  const stats = getGlobalStats();
  const pairs = TOKEN_PAIRS.map((pair) => {
    const sellSnap = pair.sellRouteId ? getLatestBatchQuotes(pair.sellRouteId) : { quotes: [] };
    const buySnap = pair.buyRouteId ? getLatestBatchQuotes(pair.buyRouteId) : { quotes: [] };

    const sellSorted = [...sellSnap.quotes].sort((a, b) => b.effective_rate - a.effective_rate);
    const buySorted = [...buySnap.quotes].sort((a, b) => b.effective_rate - a.effective_rate);

    return {
      ...pair,
      sellQuotes: sellSorted,
      buyQuotes: buySorted,
      sellBest: sellSorted[0] || null,
      buyBest: buySorted[0] || null,
      sellOrda: sellSorted.find((q) => q.provider === 'orda') || null,
      buyOrda: buySorted.find((q) => q.provider === 'orda') || null,
      sellProviderCount: sellSorted.length,
      buyProviderCount: buySorted.length,
    };
  });

  // Legacy routes payload (used by the older /route/[id] page consumers, kept for compat)
  const routes = TRADE_ROUTES.map((route) => {
    const latestQuotes = getLatestQuotePerProvider(route.id);
    const wr = getWinRates(route.id, 24);
    return {
      id: route.id,
      displayName: route.displayName,
      inputAmount: route.inputAmount,
      sourceToken: route.sourceToken.symbol,
      destToken: route.destToken.symbol,
      winRates: wr.rates,
      latestQuotes,
    };
  });

  // Cross-chain routes use the same fair snapshot
  const crossChain = CROSS_CHAIN_ROUTE_LIST.map((route) => {
    const snap = getLatestBatchQuotes(route.id);
    const sorted = [...snap.quotes].sort((a, b) => b.effective_rate - a.effective_rate);
    return {
      id: route.id,
      displayName: route.displayName,
      sourceChain: route.sourceChain.name,
      destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol,
      destToken: route.destToken.symbol,
      inputAmount: route.inputAmount,
      best: sorted[0] || null,
      orda: sorted.find((q) => q.provider === 'orda') || null,
      providerCount: sorted.length,
      quotes: sorted,
    };
  });

  return NextResponse.json({ pairs, routes, stats, crossChain });
}
