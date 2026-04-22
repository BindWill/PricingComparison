import Database from 'better-sqlite3';
import path from 'path';
import { QuoteRow } from './types';

const DB_PATH = path.join(process.cwd(), 'quotes.db');

let db: Database.Database | null = null;

function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp INTEGER NOT NULL,
        provider TEXT NOT NULL,
        route_id TEXT NOT NULL,
        source_chain TEXT NOT NULL,
        dest_chain TEXT NOT NULL,
        source_token TEXT NOT NULL,
        dest_token TEXT NOT NULL,
        input_amount TEXT NOT NULL,
        output_amount TEXT NOT NULL,
        gas_estimate_usd REAL NOT NULL DEFAULT 0,
        effective_rate REAL NOT NULL DEFAULT 0,
        batch_id TEXT,
        fetch_duration_ms INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_quotes_route_time ON quotes(route_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_quotes_timestamp ON quotes(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_quotes_batch ON quotes(batch_id);
    `);
    // Add columns if they don't exist (migration for existing DB)
    try { db.exec('ALTER TABLE quotes ADD COLUMN batch_id TEXT'); } catch {}
    try { db.exec('ALTER TABLE quotes ADD COLUMN fetch_duration_ms INTEGER DEFAULT 0'); } catch {}
    try { db.exec('CREATE INDEX IF NOT EXISTS idx_quotes_batch ON quotes(batch_id)'); } catch {}
  }
  return db;
}

export function insertQuote(quote: Omit<QuoteRow, 'id'> & { batch_id?: string; fetch_duration_ms?: number }): void {
  // Reject bad data: Infinity, NaN, or unreasonable values
  if (!isFinite(quote.effective_rate) || quote.effective_rate <= 0) return;
  if (!isFinite(quote.gas_estimate_usd)) quote.gas_estimate_usd = 0;
  const outNum = parseFloat(quote.output_amount);
  if (!isFinite(outNum) || outNum <= 0) return;

  const stmt = getDb().prepare(`
    INSERT INTO quotes (timestamp, provider, route_id, source_chain, dest_chain, source_token, dest_token, input_amount, output_amount, gas_estimate_usd, effective_rate, batch_id, fetch_duration_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    quote.timestamp,
    quote.provider,
    quote.route_id,
    quote.source_chain,
    quote.dest_chain,
    quote.source_token,
    quote.dest_token,
    quote.input_amount,
    quote.output_amount,
    quote.gas_estimate_usd,
    quote.effective_rate,
    quote.batch_id || null,
    quote.fetch_duration_ms || 0
  );
}

export function getLatestQuotePerProvider(routeId: string): QuoteRow[] {
  const stmt = getDb().prepare(`
    SELECT q.* FROM quotes q
    INNER JOIN (
      SELECT provider, MAX(timestamp) as max_ts
      FROM quotes
      WHERE route_id = ?
      GROUP BY provider
    ) latest ON q.provider = latest.provider AND q.timestamp = latest.max_ts
    WHERE q.route_id = ?
  `);
  return stmt.all(routeId, routeId) as QuoteRow[];
}

// Provably-fair snapshot: returns ALL quotes from the most recent batch for this route.
// Providers that failed/timed-out in that batch will be absent from the result — that's
// intentional and surfaced in the UI so no provider gets auto-wins from missing data.
// Also returns how many providers were in that batch and its batch_id for transparency.
export function getLatestBatchQuotes(routeId: string): {
  quotes: QuoteRow[];
  batchId: string | null;
  batchTimestamp: number | null;
  providerCount: number;
} {
  // Find the most recent batch_id that has a quote for this route.
  const latestBatch = getDb().prepare(`
    SELECT batch_id, timestamp FROM quotes
    WHERE route_id = ? AND batch_id IS NOT NULL
    ORDER BY timestamp DESC LIMIT 1
  `).get(routeId) as { batch_id: string; timestamp: number } | undefined;

  if (!latestBatch) {
    // Fallback for legacy data without batch_id — return latest-per-provider
    const quotes = getLatestQuotePerProvider(routeId);
    return { quotes, batchId: null, batchTimestamp: null, providerCount: quotes.length };
  }

  const quotes = getDb().prepare(`
    SELECT * FROM quotes WHERE route_id = ? AND batch_id = ?
  `).all(routeId, latestBatch.batch_id) as QuoteRow[];

  return {
    quotes,
    batchId: latestBatch.batch_id,
    batchTimestamp: latestBatch.timestamp,
    providerCount: quotes.length,
  };
}

export function getQuoteHistory(
  routeId: string,
  periodHours: number = 24
): QuoteRow[] {
  const since = Date.now() - periodHours * 60 * 60 * 1000;
  const stmt = getDb().prepare(`
    SELECT * FROM quotes
    WHERE route_id = ? AND timestamp >= ?
    ORDER BY timestamp ASC
  `);
  return stmt.all(routeId, since) as QuoteRow[];
}

// Win rate per provider for a single route.
// Same-batch fairness: groups by batch_id (falls back to 30s bucket for legacy rows),
// requires a minimum of 3 providers per bucket so thin comparisons don't inflate results.
// Excluded buckets are reported separately so the UI can be transparent.
export function getWinRates(
  routeId: string,
  periodHours: number = 24
): { rates: Record<string, number>; totalBuckets: number; excludedThinBuckets: number } {
  const since = Date.now() - periodHours * 60 * 60 * 1000;
  const rows = getDb().prepare(`
    SELECT
      COALESCE(batch_id, CAST(timestamp / 30000 AS INTEGER) || '') as bucket,
      provider,
      effective_rate
    FROM quotes
    WHERE route_id = ? AND timestamp >= ?
  `).all(routeId, since) as Array<{ bucket: string; provider: string; effective_rate: number }>;

  const buckets = new Map<string, Array<{ provider: string; rate: number }>>();
  for (const r of rows) {
    if (!buckets.has(r.bucket)) buckets.set(r.bucket, []);
    buckets.get(r.bucket)!.push({ provider: r.provider, rate: r.effective_rate });
  }

  const MIN_PROVIDERS = 3;
  const winCounts = new Map<string, number>();
  let counted = 0;
  let excluded = 0;
  for (const [, providers] of buckets) {
    if (providers.length < MIN_PROVIDERS) { excluded++; continue; }
    counted++;
    const best = providers.reduce((a, b) => (a.rate >= b.rate ? a : b));
    winCounts.set(best.provider, (winCounts.get(best.provider) || 0) + 1);
  }

  const rates: Record<string, number> = {};
  if (counted > 0) {
    for (const [provider, wins] of winCounts) {
      rates[provider] = Math.round((wins / counted) * 1000) / 10;
    }
  }
  return { rates, totalBuckets: counted, excludedThinBuckets: excluded };
}

export function getGlobalStats(): {
  totalQuotes: number;
  totalProviders: number;
  ordaWinPct: number;
  ordaAvgRank: number;
  routesTracked: number;
  lastFetchTime: number;
} {
  const db = getDb();

  const totals = db.prepare(`
    SELECT COUNT(*) as total, COUNT(DISTINCT provider) as providers,
      COUNT(DISTINCT route_id) as routes, MAX(timestamp) as last_ts
    FROM quotes
  `).get() as any;

  // orda win rate across all routes (last 24h)
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const winData = db.prepare(`
    WITH buckets AS (
      SELECT *, CAST(timestamp / 30000 AS INTEGER) as bucket, route_id as rid
      FROM quotes WHERE timestamp >= ?
    ),
    winners AS (
      SELECT bucket, rid, provider
      FROM buckets b1
      WHERE effective_rate = (
        SELECT MAX(effective_rate) FROM buckets b2
        WHERE b2.bucket = b1.bucket AND b2.rid = b1.rid
      )
      GROUP BY bucket, rid
    )
    SELECT
      ROUND(SUM(CASE WHEN provider = 'orda' THEN 1 ELSE 0 END) * 100.0 / MAX(COUNT(*), 1), 1) as orda_pct
    FROM winners
  `).get(since) as any;

  // orda average rank across latest quotes per route
  const rankData = db.prepare(`
    WITH latest AS (
      SELECT route_id, provider, effective_rate,
        ROW_NUMBER() OVER (PARTITION BY route_id, provider ORDER BY timestamp DESC) as rn
      FROM quotes
    ),
    latest_per_provider AS (
      SELECT route_id, provider, effective_rate FROM latest WHERE rn = 1
    ),
    ranked AS (
      SELECT route_id, provider,
        RANK() OVER (PARTITION BY route_id ORDER BY effective_rate DESC) as rnk
      FROM latest_per_provider
    )
    SELECT ROUND(AVG(rnk), 1) as avg_rank
    FROM ranked WHERE provider = 'orda'
  `).get() as any;

  return {
    totalQuotes: totals?.total || 0,
    totalProviders: totals?.providers || 0,
    ordaWinPct: winData?.orda_pct || 0,
    ordaAvgRank: rankData?.avg_rank || 0,
    routesTracked: totals?.routes || 0,
    lastFetchTime: totals?.last_ts || 0,
  };
}

