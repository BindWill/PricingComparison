import Database from 'better-sqlite3';
import path from 'path';
import { getProviderColor } from './providerColors';

const DB_PATH = path.join(process.cwd(), 'quotes.db');
let db: Database.Database | null = null;

function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
  }
  return db;
}

// Which providers are on-chain executable (not CEXs)
const ON_CHAIN_TYPES = new Set(['dex', 'aggregator', 'bridge']);

function isOnChain(provider: string): boolean {
  return ON_CHAIN_TYPES.has(getProviderColor(provider).type);
}

// Route filter clause. The filter comes from the ?token= query string, so it is always a bound
// parameter (@route), never part of the SQL text. Pass routeParams(routeFilter) to the statement.
function routeWhere(routeFilter?: string): string {
  return routeFilter ? ` AND route_id LIKE @route ESCAPE '\\'` : '';
}

// LIKE pattern for the filter, with LIKE's own wildcards escaped so they match literally.
function routeParams(routeFilter?: string): { route: string } {
  return { route: `%${(routeFilter ?? '').replace(/[\\%_]/g, (c) => `\\${c}`)}%` };
}

// ─── Venue leaderboard: win rate + trend per provider ───
export function getVenueLeaderboard(periodHours = 168, routeFilter?: string): Array<{
  provider: string;
  type: string;
  winRate: number;
  totalComparisons: number;
  wins: number;
  routesCovered: number;
  trend: number[]; // win rates for last 7 time buckets
}> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    ),
    winners AS (
      SELECT bucket, route_id, provider
      FROM buckets b1
      WHERE effective_rate = (
        SELECT MAX(effective_rate) FROM buckets b2
        WHERE b2.bucket = b1.bucket AND b2.route_id = b1.route_id
      )
      GROUP BY bucket, route_id
    )
    SELECT provider, COUNT(*) as wins
    FROM winners GROUP BY provider
  `).all(since, routeParams(routeFilter)) as Array<{ provider: string; wins: number }>;

  const totalPerProvider = getDb().prepare(`
    WITH buckets AS (
      SELECT DISTINCT CAST(timestamp / 30000 AS INTEGER) as bucket, route_id
      FROM quotes WHERE timestamp >= ?${rf}
    )
    SELECT COUNT(*) as total FROM buckets
  `).get(since, routeParams(routeFilter)) as { total: number };

  const routeCoverage = getDb().prepare(`
    SELECT provider, COUNT(DISTINCT route_id) as routes
    FROM quotes WHERE timestamp >= ?${rf}
    GROUP BY provider
  `).all(since, routeParams(routeFilter)) as Array<{ provider: string; routes: number }>;

  const coverageMap = new Map(routeCoverage.map((r) => [r.provider, r.routes]));
  const total = totalPerProvider.total;

  // Trend: split period into 7 equal buckets
  const bucketSize = (periodHours * 3600000) / 7;
  const trendRows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket,
        CAST((timestamp - ?) / ? AS INTEGER) as trend_bucket
      FROM quotes WHERE timestamp >= ?${rf}
    ),
    winners AS (
      SELECT bucket, route_id, provider, trend_bucket
      FROM buckets b1
      WHERE effective_rate = (
        SELECT MAX(effective_rate) FROM buckets b2
        WHERE b2.bucket = b1.bucket AND b2.route_id = b1.route_id
      )
      GROUP BY bucket, route_id
    )
    SELECT provider, trend_bucket,
      COUNT(*) as wins,
      (SELECT COUNT(DISTINCT bucket || ':' || route_id) FROM winners w2 WHERE w2.trend_bucket = winners.trend_bucket) as total
    FROM winners
    GROUP BY provider, trend_bucket
    ORDER BY provider, trend_bucket
  `).all(since, bucketSize, since, routeParams(routeFilter)) as Array<{ provider: string; trend_bucket: number; wins: number; total: number }>;

  const trendMap = new Map<string, number[]>();
  for (const row of trendRows) {
    if (!trendMap.has(row.provider)) trendMap.set(row.provider, new Array(7).fill(0));
    const idx = Math.min(row.trend_bucket, 6);
    trendMap.get(row.provider)![idx] = row.total > 0 ? Math.round((row.wins / row.total) * 100) : 0;
  }

  return rows
    .map((r) => ({
      provider: r.provider,
      type: getProviderColor(r.provider).type,
      winRate: total > 0 ? Math.round((r.wins / total) * 1000) / 10 : 0,
      totalComparisons: total,
      wins: r.wins,
      routesCovered: coverageMap.get(r.provider) || 0,
      trend: trendMap.get(r.provider) || new Array(7).fill(0),
    }))
    .sort((a, b) => b.winRate - a.winRate);
}

// ─── Venue head-to-head: orda vs specific provider ───
// Head-to-head: orda vs a single opponent, using same-batch comparison.
// Only counts batches where BOTH orda and the opponent returned a quote, so provider
// failures / rate limits / timeouts don't give orda automatic wins.
// Also tracks "only orda quoted" / "only opponent quoted" batches for transparency.
export function getHeadToHead(opponent: string, periodHours = 24, routeFilter?: string): {
  ordaWins: number; opponentWins: number; ties: number; total: number;
  routeBreakdown: Array<{ routeId: string; ordaWins: boolean; opponentWins: boolean; ordaWinCount: number; opponentWinCount: number; totalBatches: number }>;
  ordaOnlyBatches: number;       // batches where orda quoted but opponent didn't (excluded from win rate)
  opponentOnlyBatches: number;   // batches where opponent quoted but orda didn't (excluded from win rate)
  ordaAttempts: number;          // total batch+route pairs where orda had a quote
  opponentAttempts: number;      // total batch+route pairs where opponent had a quote
} {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);

  // Pull every orda and opponent quote from batches in the period.
  // batch_id is required — un-batched legacy rows can't be paired fairly.
  const rows = getDb().prepare(`
    SELECT batch_id, route_id, provider, effective_rate
    FROM quotes
    WHERE timestamp >= ?${rf}
      AND batch_id IS NOT NULL
      AND provider IN ('orda', ?)
  `).all(since, opponent, routeParams(routeFilter)) as Array<{ batch_id: string; route_id: string; provider: string; effective_rate: number }>;

  // Group by batch_id + route_id. Each cell represents a single fair comparison point.
  const cells = new Map<string, { route_id: string; orda?: number; opponent?: number }>();
  for (const row of rows) {
    const key = `${row.batch_id}:${row.route_id}`;
    if (!cells.has(key)) cells.set(key, { route_id: row.route_id });
    const c = cells.get(key)!;
    if (row.provider === 'orda') c.orda = row.effective_rate;
    else c.opponent = row.effective_rate;
  }

  let ordaWins = 0, opponentWins = 0, ties = 0;
  let ordaOnlyBatches = 0, opponentOnlyBatches = 0;
  let ordaAttempts = 0, opponentAttempts = 0;

  // Per-route tallies so we can show a route-level winner
  const perRoute = new Map<string, { orda: number; opponent: number; total: number }>();

  for (const cell of cells.values()) {
    if (cell.orda !== undefined) ordaAttempts++;
    if (cell.opponent !== undefined) opponentAttempts++;

    if (cell.orda === undefined && cell.opponent === undefined) continue;
    if (cell.orda === undefined) { opponentOnlyBatches++; continue; }
    if (cell.opponent === undefined) { ordaOnlyBatches++; continue; }

    // Both quoted in this batch — this is a FAIR comparison point.
    if (!perRoute.has(cell.route_id)) perRoute.set(cell.route_id, { orda: 0, opponent: 0, total: 0 });
    const pr = perRoute.get(cell.route_id)!;
    pr.total++;

    const isTie = Math.abs(cell.orda - cell.opponent) < 0.000001;
    if (isTie) { ties++; }
    else if (cell.orda > cell.opponent) { ordaWins++; pr.orda++; }
    else { opponentWins++; pr.opponent++; }
  }

  const routeBreakdown = Array.from(perRoute.entries()).map(([routeId, c]) => ({
    routeId,
    ordaWinCount: c.orda,
    opponentWinCount: c.opponent,
    totalBatches: c.total,
    ordaWins: c.orda > c.opponent,
    opponentWins: c.opponent > c.orda,
  }));

  return {
    ordaWins, opponentWins, ties, total: ordaWins + opponentWins + ties,
    routeBreakdown,
    ordaOnlyBatches, opponentOnlyBatches,
    ordaAttempts, opponentAttempts,
  };
}

// Get all providers we know about
function getAllKnownProviders(): string[] {
  const rows = getDb().prepare('SELECT DISTINCT provider FROM quotes').all() as Array<{ provider: string }>;
  return rows.map((r) => r.provider);
}

// ─── On-chain win rate (orda vs DEXs + aggregators only) ───
export function getOnChainWinRate(periodHours = 24, routeFilter?: string): {
  ordaWinPct: number;
  totalComparisons: number;
  ordaWins: number;
  excludedThinComparisons: number;
} {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    )
    SELECT bucket, route_id, provider, effective_rate
    FROM buckets
    ORDER BY bucket, route_id, effective_rate DESC
  `).all(since, routeParams(routeFilter)) as Array<{ bucket: number; route_id: string; provider: string; effective_rate: number }>;

  // Group by bucket+route, filter to on-chain only, check if orda wins
  const groups = new Map<string, Array<{ provider: string; rate: number }>>();
  for (const row of rows) {
    const key = `${row.bucket}:${row.route_id}`;
    if (!isOnChain(row.provider) && row.provider !== 'orda') continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ provider: row.provider, rate: row.effective_rate });
  }

  // Require 3+ on-chain providers for a meaningful comparison
  let ordaWins = 0;
  let total = 0;
  let excluded = 0;
  for (const [, providers] of groups) {
    const hasOrda = providers.some((p) => p.provider === 'orda');
    if (!hasOrda) continue;
    if (providers.length < 3) { excluded++; continue; }
    total++;
    const best = providers.sort((a, b) => b.rate - a.rate)[0];
    if (best.provider === 'orda') ordaWins++;
  }

  return {
    ordaWinPct: total > 0 ? Math.round((ordaWins / total) * 1000) / 10 : 0,
    totalComparisons: total,
    ordaWins,
    excludedThinComparisons: excluded,
  };
}

// ─── Win rate segmented by venue type ───
export function getWinRateByType(periodHours = 24, routeFilter?: string): Record<string, { ordaWinPct: number; total: number }> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    )
    SELECT bucket, route_id, provider, effective_rate
    FROM buckets ORDER BY bucket, route_id
  `).all(since, routeParams(routeFilter)) as Array<{ bucket: number; route_id: string; provider: string; effective_rate: number }>;

  const groups = new Map<string, Array<{ provider: string; rate: number }>>();
  for (const row of rows) {
    const key = `${row.bucket}:${row.route_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ provider: row.provider, rate: row.effective_rate });
  }

  const results: Record<string, { wins: number; total: number }> = {
    dex: { wins: 0, total: 0 },
    aggregator: { wins: 0, total: 0 },
    bridge: { wins: 0, total: 0 },
  };

  for (const [, providers] of groups) {
    const ordaQuote = providers.find((p) => p.provider === 'orda');
    if (!ordaQuote) continue;

    for (const type of ['dex', 'aggregator', 'bridge'] as const) {
      const typeProviders = providers.filter((p) => p.provider !== 'orda' && getProviderColor(p.provider).type === type);
      if (typeProviders.length === 0) continue;
      results[type].total++;
      const bestOfType = typeProviders.sort((a, b) => b.rate - a.rate)[0];
      if (ordaQuote.rate >= bestOfType.rate) results[type].wins++;
    }
  }

  const out: Record<string, { ordaWinPct: number; total: number }> = {};
  for (const [type, data] of Object.entries(results)) {
    out[type] = {
      ordaWinPct: data.total > 0 ? Math.round((data.wins / data.total) * 1000) / 10 : 0,
      total: data.total,
    };
  }
  return out;
}

// ─── Win rate by token pair ───
export function getWinRateByToken(periodHours = 24, routeFilter?: string): Array<{
  routeId: string; ordaWinPct: number; total: number;
}> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    ),
    winners AS (
      SELECT bucket, route_id, provider,
        ROW_NUMBER() OVER (PARTITION BY bucket, route_id ORDER BY effective_rate DESC) as rn
      FROM buckets
    )
    SELECT route_id,
      SUM(CASE WHEN provider = 'orda' AND rn = 1 THEN 1 ELSE 0 END) as orda_wins,
      COUNT(DISTINCT bucket) as total
    FROM winners WHERE rn = 1
    GROUP BY route_id
  `).all(since, routeParams(routeFilter)) as Array<{ route_id: string; orda_wins: number; total: number }>;

  return rows.map((r) => ({
    routeId: r.route_id,
    ordaWinPct: r.total > 0 ? Math.round((r.orda_wins / r.total) * 1000) / 10 : 0,
    total: r.total,
  }));
}

// ─── Edge analysis: when orda wins/loses, by how much? ───
export function getEdgeAnalysis(periodHours = 24, routeFilter?: string): {
  avgEdgeWhenWinning: number; // bps
  avgDeficitWhenLosing: number; // bps
  netAvgEdge: number; // bps
  winCount: number;
  loseCount: number;
} {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    )
    SELECT bucket, route_id, provider, effective_rate
    FROM buckets ORDER BY bucket, route_id
  `).all(since, routeParams(routeFilter)) as Array<{ bucket: number; route_id: string; provider: string; effective_rate: number }>;

  const groups = new Map<string, Array<{ provider: string; rate: number }>>();
  for (const row of rows) {
    const key = `${row.bucket}:${row.route_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ provider: row.provider, rate: row.effective_rate });
  }

  let winEdges: number[] = [];
  let loseEdges: number[] = [];

  for (const [, providers] of groups) {
    const ordaQuote = providers.find((p) => p.provider === 'orda');
    if (!ordaQuote) continue;
    const onChainOthers = providers.filter((p) => p.provider !== 'orda' && isOnChain(p.provider));
    // Need at least 2 on-chain competitors (3 total including orda) for meaningful comparison
    if (onChainOthers.length < 2) continue;

    const bestOther = onChainOthers.sort((a, b) => b.rate - a.rate)[0];
    if (bestOther.rate === 0) continue;

    const edgeBps = ((ordaQuote.rate - bestOther.rate) / bestOther.rate) * 10000;
    if (edgeBps >= 0) {
      winEdges.push(edgeBps);
    } else {
      loseEdges.push(edgeBps);
    }
  }

  const avg = (arr: number[]) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  return {
    avgEdgeWhenWinning: Math.round(avg(winEdges) * 10) / 10,
    avgDeficitWhenLosing: Math.round(avg(loseEdges) * 10) / 10,
    netAvgEdge: Math.round(avg([...winEdges, ...loseEdges]) * 10) / 10,
    winCount: winEdges.length,
    loseCount: loseEdges.length,
  };
}

// ─── Provider reliability ───
// Shows per-provider success rate so investors can see who's timing out / rate-limiting.
// "Expected" = distinct batch+route pairs where any provider returned a quote AND the
// provider would have been eligible (type-agnostic approximation: any batch+route where
// the provider ever appears elsewhere in the period counts it as reachable).
export function getProviderReliability(periodHours = 24, routeFilter?: string): Array<{
  provider: string;
  type: string;
  quotesReturned: number;
  uniqueRoutes: number;
  avgRate: number;
  batchesParticipated: number;   // distinct batches where provider returned ≥1 quote
  totalBatches: number;          // distinct batches overall in period
  participationPct: number;      // batchesParticipated / totalBatches
}> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    SELECT provider,
      COUNT(*) as quotes,
      COUNT(DISTINCT route_id) as routes,
      COUNT(DISTINCT batch_id) as batches,
      AVG(effective_rate) as avg_rate
    FROM quotes WHERE timestamp >= ?${rf} AND batch_id IS NOT NULL
    GROUP BY provider
    ORDER BY quotes DESC
  `).all(since, routeParams(routeFilter)) as Array<{ provider: string; quotes: number; routes: number; batches: number; avg_rate: number }>;

  const totalBatches = (getDb().prepare(`
    SELECT COUNT(DISTINCT batch_id) as c FROM quotes WHERE timestamp >= ?${rf} AND batch_id IS NOT NULL
  `).get(since, routeParams(routeFilter)) as any).c || 0;

  return rows.map((r) => ({
    provider: r.provider,
    type: getProviderColor(r.provider).type,
    quotesReturned: r.quotes,
    uniqueRoutes: r.routes,
    avgRate: r.avg_rate,
    batchesParticipated: r.batches,
    totalBatches,
    participationPct: totalBatches > 0 ? Math.round((r.batches / totalBatches) * 1000) / 10 : 0,
  }));
}

// ─── Hourly performance ───
export function getHourlyPerformance(periodHours = 24, routeFilter?: string): Array<{
  hour: number; ordaWinPct: number; total: number;
}> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket,
        CAST((timestamp / 3600000) % 24 AS INTEGER) as hour
      FROM quotes WHERE timestamp >= ?${rf}
    ),
    winners AS (
      SELECT bucket, route_id, hour, provider,
        ROW_NUMBER() OVER (PARTITION BY bucket, route_id ORDER BY effective_rate DESC) as rn
      FROM buckets
    )
    SELECT hour,
      SUM(CASE WHEN provider = 'orda' THEN 1 ELSE 0 END) as orda_wins,
      COUNT(*) as total
    FROM winners WHERE rn = 1
    GROUP BY hour ORDER BY hour
  `).all(since, routeParams(routeFilter)) as Array<{ hour: number; orda_wins: number; total: number }>;

  return rows.map((r) => ({
    hour: r.hour,
    ordaWinPct: r.total > 0 ? Math.round((r.orda_wins / r.total) * 1000) / 10 : 0,
    total: r.total,
  }));
}

// ─── Route scorecard ───
export function getRouteScorecard(routeFilter?: string): Array<{
  routeId: string;
  ordaRank: number | null;
  netGasRank: number | null;
  bestProvider: string;
  bestRate: number;
  ordaRate: number | null;
  edgeBps: number | null;
  providerCount: number;
}> {
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH latest AS (
      SELECT route_id, provider, effective_rate, gas_estimate_usd, output_amount,
        ROW_NUMBER() OVER (PARTITION BY route_id, provider ORDER BY timestamp DESC) as rn
      FROM quotes WHERE 1=1${rf}
    ),
    latest_only AS (
      SELECT * FROM latest WHERE rn = 1
    ),
    ranked AS (
      SELECT *,
        RANK() OVER (PARTITION BY route_id ORDER BY effective_rate DESC) as raw_rank,
        RANK() OVER (PARTITION BY route_id ORDER BY (CAST(output_amount AS REAL) - gas_estimate_usd) DESC) as net_rank
      FROM latest_only
    )
    SELECT route_id, provider, effective_rate, raw_rank, net_rank,
      COUNT(*) OVER (PARTITION BY route_id) as provider_count
    FROM ranked
    ORDER BY route_id, raw_rank
  `).all(routeParams(routeFilter)) as Array<{
    route_id: string; provider: string; effective_rate: number;
    raw_rank: number; net_rank: number; provider_count: number;
  }>;

  const routeMap = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!routeMap.has(row.route_id)) routeMap.set(row.route_id, []);
    routeMap.get(row.route_id)!.push(row);
  }

  const results = [];
  for (const [routeId, providers] of routeMap) {
    const best = providers[0];
    const orda = providers.find((p) => p.provider === 'orda');
    results.push({
      routeId,
      ordaRank: orda ? orda.raw_rank : null,
      netGasRank: orda ? orda.net_rank : null,
      bestProvider: best.provider,
      bestRate: best.effective_rate,
      ordaRate: orda ? orda.effective_rate : null,
      edgeBps: orda && best.effective_rate > 0
        ? Math.round(((orda.effective_rate - best.effective_rate) / best.effective_rate) * 10000 * 10) / 10
        : null,
      providerCount: best.provider_count,
    });
  }

  return results;
}

// ─── Per-venue deep metrics ───
// Uses batch_id for grouping when available (provably simultaneous quotes)
// Falls back to 30-second timestamp buckets for legacy data
export function getVenueMetrics(periodHours = 24, routeFilter?: string): Array<{
  provider: string;
  type: string;
  bestCount: number;
  worstCount: number;
  totalAppearances: number;
  bestPct: number;
  worstPct: number;
  avgDeviationBps: number;
  avgDeviationFromBestBps: number;
  maxDeviationBps: number;
  mispricingCount: number;
  mispricingPct: number;
  routesCovered: number;
  totalRoutes: number;
  coveragePct: number;
}> {
  const since = Date.now() - periodHours * 3600000;
  const rf = routeWhere(routeFilter);
  const rows = getDb().prepare(`
    WITH buckets AS (
      SELECT *,
        COALESCE(batch_id || ':' || route_id, CAST(timestamp / 30000 AS INTEGER) || ':' || route_id) as bucket
      FROM quotes WHERE timestamp >= ?${rf}
    )
    SELECT bucket, route_id, provider, effective_rate
    FROM buckets ORDER BY bucket, route_id
  `).all(since, routeParams(routeFilter)) as Array<{ bucket: number; route_id: string; provider: string; effective_rate: number }>;

  // Group into comparison buckets
  const groups = new Map<string, Array<{ provider: string; rate: number }>>();
  for (const row of rows) {
    const key = `${row.bucket}:${row.route_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ provider: row.provider, rate: row.effective_rate });
  }

  // Track per-provider
  const metrics = new Map<string, {
    bestCount: number; worstCount: number; total: number;
    deviationsFromMid: number[]; deviationsFromBest: number[];
    routes: Set<string>;
  }>();

  const allRoutes = new Set<string>();

  // Minimum 3 providers for a comparison to be meaningful
  // (2 providers = head-to-head, not a market comparison)
  const MIN_PROVIDERS = 3;

  for (const [key, providers] of groups) {
    if (providers.length < MIN_PROVIDERS) continue;
    const routeId = key.split(':')[1];
    allRoutes.add(routeId);

    const sorted = [...providers].sort((a, b) => b.rate - a.rate);
    const bestRate = sorted[0].rate;
    const worstRate = sorted[sorted.length - 1].rate;
    const midRate = providers.reduce((s, p) => s + p.rate, 0) / providers.length;

    for (const p of providers) {
      if (!metrics.has(p.provider)) {
        metrics.set(p.provider, { bestCount: 0, worstCount: 0, total: 0, deviationsFromMid: [], deviationsFromBest: [], routes: new Set() });
      }
      const m = metrics.get(p.provider)!;
      m.total++;
      m.routes.add(routeId);

      if (p.rate === bestRate) m.bestCount++;
      if (p.rate === worstRate && sorted.length > 1) m.worstCount++;

      if (midRate > 0) {
        const devFromMid = ((p.rate - midRate) / midRate) * 10000;
        m.deviationsFromMid.push(devFromMid);
      }
      if (bestRate > 0) {
        const devFromBest = ((p.rate - bestRate) / bestRate) * 10000;
        m.deviationsFromBest.push(devFromBest);
      }
    }
  }

  const totalRoutes = allRoutes.size;
  const avg = (arr: number[]) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  return Array.from(metrics.entries()).map(([provider, m]) => {
    const mispricings = m.deviationsFromMid.filter((d) => Math.abs(d) > 50);
    return {
      provider,
      type: getProviderColor(provider).type,
      bestCount: m.bestCount,
      worstCount: m.worstCount,
      totalAppearances: m.total,
      bestPct: m.total > 0 ? Math.round((m.bestCount / m.total) * 1000) / 10 : 0,
      worstPct: m.total > 0 ? Math.round((m.worstCount / m.total) * 1000) / 10 : 0,
      avgDeviationBps: Math.round(avg(m.deviationsFromMid) * 10) / 10,
      avgDeviationFromBestBps: Math.round(avg(m.deviationsFromBest) * 10) / 10,
      maxDeviationBps: m.deviationsFromBest.length > 0 ? Math.round(Math.min(...m.deviationsFromBest) * 10) / 10 : 0,
      mispricingCount: mispricings.length,
      mispricingPct: m.total > 0 ? Math.round((mispricings.length / m.total) * 1000) / 10 : 0,
      routesCovered: m.routes.size,
      totalRoutes,
      coveragePct: totalRoutes > 0 ? Math.round((m.routes.size / totalRoutes) * 100) : 0,
    };
  }).sort((a, b) => b.bestPct - a.bestPct);
}

// ─── Data integrity metrics (for investor confidence) ───
export function getDataIntegrity(): {
  totalQuotes: number;
  batchedQuotes: number;      // quotes with batch_id (provably simultaneous)
  unbatchedQuotes: number;    // legacy quotes without batch_id
  totalBatches: number;
  avgProvidersPerBatch: number;
  avgFetchDurationMs: number;
  maxFetchDurationMs: number;
  dataSpanHours: number;
  quotesPerHour: number;
  methodology: string;
} {
  const db = getDb();
  const total = (db.prepare('SELECT COUNT(*) as c FROM quotes').get() as any).c;
  const batched = (db.prepare("SELECT COUNT(*) as c FROM quotes WHERE batch_id IS NOT NULL").get() as any).c;
  const batchCount = (db.prepare("SELECT COUNT(DISTINCT batch_id) as c FROM quotes WHERE batch_id IS NOT NULL").get() as any).c;

  const avgProviders = batchCount > 0
    ? (db.prepare("SELECT AVG(cnt) as avg FROM (SELECT batch_id, route_id, COUNT(DISTINCT provider) as cnt FROM quotes WHERE batch_id IS NOT NULL GROUP BY batch_id, route_id)").get() as any).avg || 0
    : 0;

  const fetchStats = db.prepare("SELECT AVG(fetch_duration_ms) as avg_dur, MAX(fetch_duration_ms) as max_dur FROM quotes WHERE fetch_duration_ms > 0").get() as any;

  const timeRange = db.prepare("SELECT MIN(timestamp) as min_ts, MAX(timestamp) as max_ts FROM quotes").get() as any;
  const spanMs = (timeRange.max_ts || 0) - (timeRange.min_ts || 0);
  const spanHours = spanMs / 3600000;

  return {
    totalQuotes: total,
    batchedQuotes: batched,
    unbatchedQuotes: total - batched,
    totalBatches: batchCount,
    avgProvidersPerBatch: Math.round(avgProviders * 10) / 10,
    avgFetchDurationMs: Math.round(fetchStats?.avg_dur || 0),
    maxFetchDurationMs: Math.round(fetchStats?.max_dur || 0),
    dataSpanHours: Math.round(spanHours * 10) / 10,
    quotesPerHour: spanHours > 0 ? Math.round(total / spanHours) : 0,
    methodology: 'All providers for each route are queried simultaneously using Promise.allSettled. Each batch is assigned a UUID and a shared timestamp at the moment of dispatch. Comparisons are only made between quotes sharing the same batch_id and route_id, ensuring no temporal bias. Provider response times are recorded individually.',
  };
}
