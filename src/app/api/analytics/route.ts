import { NextRequest, NextResponse } from 'next/server';
import {
  getOnChainWinRate,
  getWinRateByType,
  getWinRateByToken,
  getEdgeAnalysis,
  getProviderReliability,
  getHourlyPerformance,
  getRouteScorecard,
  getVenueLeaderboard,
  getHeadToHead,
  getVenueMetrics,
  getDataIntegrity,
} from '@/lib/analytics';
import { TOKEN_PAIRS } from '@/lib/routes';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const period = searchParams.get('period') || '24h';
  const periodHours = period === '7d' ? 168 : period === '30d' ? 720 : 24;
  const venue = searchParams.get('venue');
  const token = searchParams.get('token'); // e.g. 'ETH', 'WBTC'

  if (venue) {
    return NextResponse.json({ headToHead: getHeadToHead(venue, periodHours), venue });
  }

  // Get route filter pattern for SQL LIKE if token specified
  // Token filter: match routes containing the token name
  // Token symbols only. The filter is also bound as a parameter in every query (lib/analytics.ts).
  if (token && !/^[a-z0-9]{1,16}$/i.test(token)) {
    return NextResponse.json({ error: 'Invalid token filter' }, { status: 400 });
  }
  const routeFilter = token ? token.toLowerCase() : undefined;

  // Available tokens for the filter UI
  const tokens = [...new Set(TOKEN_PAIRS.map((p) => p.baseToken))];

  return NextResponse.json({
    onChainWinRate: getOnChainWinRate(periodHours, routeFilter),
    winRateByType: getWinRateByType(periodHours, routeFilter),
    winRateByToken: getWinRateByToken(periodHours, routeFilter),
    edge: getEdgeAnalysis(periodHours, routeFilter),
    hourly: getHourlyPerformance(periodHours, routeFilter),
    routeScorecard: getRouteScorecard(routeFilter),
    venueLeaderboard: getVenueLeaderboard(periodHours, routeFilter),
    venueMetrics: getVenueMetrics(periodHours, routeFilter),
    reliability: getProviderReliability(periodHours, routeFilter),
    integrity: getDataIntegrity(),
    tokens,
  });
}
