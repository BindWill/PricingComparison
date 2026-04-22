'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import AutoRefresh from '@/components/AutoRefresh';
import { getProviderColor, TYPE_LABELS, TYPE_COLORS } from '@/lib/providerColors';

const STABLES = new Set(['USDC', 'USDT', 'DAI', 'BUSD']);

function fmtUsdPrice(num: number): string {
  if (!isFinite(num) || num <= 0) return '—';
  if (num >= 10000) return '$' + num.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (num >= 100) return '$' + num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (num >= 1) return '$' + num.toFixed(4);
  return '$' + num.toFixed(5);
}

function priceOf(quote: any, side: 'sell' | 'buy'): number | null {
  const input = parseFloat(quote.input_amount);
  const output = parseFloat(quote.output_amount);
  if (!isFinite(input) || !isFinite(output) || input <= 0 || output <= 0) return null;
  // sell: token → USDC, price = USDC per token = output/input
  if (side === 'sell' && STABLES.has(quote.dest_token)) return output / input;
  // buy: USDC → token, price = USDC per token = input/output
  if (side === 'buy' && STABLES.has(quote.source_token)) return input / output;
  return null;
}

type VenuePriceRow = {
  provider: string;
  type: string;
  chain: string;
  price: number;
  pairId: string;  // so rows can deep-link into the pair page
  providerRank: number; // rank across all venues for this asset on that chain
};

export default function Home() {
  const [pairs, setPairs] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [side, setSide] = useState<'sell' | 'buy'>('sell');
  const [activeToken, setActiveToken] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [qRes, aRes] = await Promise.all([
        fetch('/api/quotes'),
        fetch('/api/analytics?period=24h'),
      ]);
      const qData = await qRes.json();
      setPairs(qData.pairs || []);
      setAnalytics(await aRes.json());
      setLastUpdated(new Date());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); const i = setInterval(fetchData, 30000); return () => clearInterval(i); }, [fetchData]);

  // Scroll-spy: highlight the asset whose section is closest to the top of the viewport.
  useEffect(() => {
    if (loading) return;
    const sections = Array.from(document.querySelectorAll<HTMLElement>('section[data-asset]'));
    if (!sections.length) return;
    const onScroll = () => {
      const NAV_OFFSET = 100; // sticky nav + small margin
      let current = sections[0]?.dataset.asset || null;
      for (const s of sections) {
        const top = s.getBoundingClientRect().top;
        if (top - NAV_OFFSET <= 0) current = s.dataset.asset || current;
        else break;
      }
      setActiveToken(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [loading, pairs]);

  const jumpToAsset = (token: string) => {
    const el = document.querySelector<HTMLElement>(`section[data-asset="${token}"]`);
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  // Group pairs by base asset. Every remaining route is TOKEN/USDC, so each
  // pair contributes one chain's worth of quotes for that asset.
  const assets = useMemo(() => {
    const order = ['ETH', 'WBTC', 'LINK', 'ARB', 'OP', 'DAI', 'BRZ', 'BRLA'];
    const byToken = new Map<string, any[]>();
    for (const p of pairs) {
      const list = byToken.get(p.baseToken) || [];
      list.push(p);
      byToken.set(p.baseToken, list);
    }
    const ordered: Array<{ token: string; pairs: any[] }> = [];
    for (const t of order) {
      const ps = byToken.get(t);
      if (ps && ps.length) ordered.push({ token: t, pairs: ps });
    }
    // Anything not in the canonical order goes last
    for (const [t, ps] of byToken) {
      if (!order.includes(t)) ordered.push({ token: t, pairs: ps });
    }
    return ordered;
  }, [pairs]);

  const leaderboard = analytics?.venueLeaderboard || [];
  const ordaMetrics = analytics?.venueMetrics?.find((v: any) => v.provider === 'orda');

  // Precompute sidebar summary (best price + spread + venue count) per asset so
  // the left rail stays in sync with the cards below without re-deriving in JSX.
  const assetSummaries = useMemo(() => {
    return assets.map(({ token, pairs: assetPairs }) => {
      const rows: number[] = [];
      for (const p of assetPairs) {
        const quotes: any[] = side === 'sell' ? p.sellQuotes : p.buyQuotes;
        for (const q of quotes) {
          const price = priceOf(q, side);
          if (price !== null) rows.push(price);
        }
      }
      if (!rows.length) return { token, best: null as number | null, spreadBps: 0, count: 0, chains: [] as string[] };
      // Filter outliers relative to median before computing best/spread
      const sorted = [...rows].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const clean = rows.filter((r) => median <= 0 || Math.abs(r - median) / median <= 0.03);
      const pool = clean.length ? clean : rows;
      const best = side === 'sell' ? Math.max(...pool) : Math.min(...pool);
      const spreadBps = Math.max(...pool) > 0 ? Math.round(((Math.max(...pool) - Math.min(...pool)) / Math.max(...pool)) * 10000) : 0;
      const chains = [...new Set(assetPairs.map((p: any) => p.chain))];
      return { token, best, spreadBps, count: rows.length, chains };
    });
  }, [assets, side]);

  return (
    <div className="min-h-screen">
      {/* Nav */}
      <nav className="border-b border-[var(--border)] sticky top-0 bg-[var(--bg)]/80 backdrop-blur-xl z-50">
        <div className="max-w-[1120px] mx-auto px-6 h-12 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-[6px] bg-blue-500 flex items-center justify-center text-[10px] font-semibold text-white">o</div>
              <span className="font-semibold text-[15px] text-[var(--text-primary)] tracking-[-0.01em]">orda</span>
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/" className="px-3 py-1.5 text-[13px] font-medium rounded-lg bg-white/[0.08] text-[var(--text-primary)]">Markets</Link>
              <Link href="/analytics" className="px-3 py-1.5 text-[13px] font-medium rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors">Analytics</Link>
            </div>
          </div>
          <AutoRefresh lastFetched={lastUpdated} />
        </div>
      </nav>

      <main className="max-w-[1280px] mx-auto px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="w-5 h-5 border-2 border-white/10 border-t-white/40 rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid lg:grid-cols-[190px_1fr_240px] gap-6">

            {/* ─── Left sidebar — pinned asset nav ─── */}
            <aside className="hidden lg:block">
              <div className="sticky top-[68px] space-y-1">
                <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-2 px-3">Assets</p>
                {assetSummaries.map(({ token, best, spreadBps, count, chains }) => {
                  const isActive = activeToken === token;
                  return (
                    <button
                      key={token}
                      onClick={() => jumpToAsset(token)}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-all border ${isActive
                        ? 'bg-white/[0.06] border-white/[0.08]'
                        : 'bg-transparent border-transparent hover:bg-white/[0.02] hover:border-[var(--border-subtle)]'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[13px] font-semibold tracking-[-0.01em] ${isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>{token}</span>
                        {best !== null && (
                          <span className="text-[11px] font-mono text-[var(--text-tertiary)] tabular-nums">{fmtUsdPrice(best)}</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-[10px] text-[var(--text-muted)]">{count} quotes · {chains.length}ch</span>
                        <span className={`text-[10px] font-mono tabular-nums ${spreadBps < 20 ? 'text-[var(--text-muted)]' : spreadBps < 80 ? 'text-[var(--warning)]/80' : 'text-[var(--negative)]/70'}`}>
                          {spreadBps}bps
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* ─── Main column — asset cards ─── */}
            <div className="space-y-8 min-w-0">
              {/* Header */}
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">Markets</h1>
                  {ordaMetrics && (
                    <p className="text-[13px] text-[var(--text-tertiary)] mt-1">
                      Every asset priced in USDC · orda is <span className={ordaMetrics.bestPct >= 30 ? 'text-[var(--positive)]' : 'text-[var(--text-secondary)]'}>#1 {ordaMetrics.bestPct}%</span> of the time across {ordaMetrics.totalAppearances} comparisons
                    </p>
                  )}
                </div>
                <div className="flex bg-[var(--surface)] border border-[var(--border)] rounded-lg p-0.5">
                  {(['sell', 'buy'] as const).map((s) => (
                    <button key={s} onClick={() => setSide(s)}
                      className={`px-3 py-1 text-[12px] font-medium rounded-md transition-all capitalize ${side === s ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}>
                      {s === 'sell' ? 'Sell (token → USDC)' : 'Buy (USDC → token)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Asset cards */}
              {assets.map(({ token, pairs: assetPairs }) => {
                // Flatten all venue quotes across every chain for this asset, current side.
                const allRows: VenuePriceRow[] = [];
                for (const p of assetPairs) {
                  const quotes: any[] = side === 'sell' ? p.sellQuotes : p.buyQuotes;
                  // Rank within this chain/side
                  const priced = quotes.map((q) => ({ q, price: priceOf(q, side) })).filter((x) => x.price !== null);
                  // sell: higher USDC out is better, so sort descending; buy: lower USDC in is better, so ascending
                  priced.sort((a, b) => side === 'sell' ? (b.price! - a.price!) : (a.price! - b.price!));
                  priced.forEach((x, i) => {
                    allRows.push({
                      provider: x.q.provider,
                      type: getProviderColor(x.q.provider).type,
                      chain: p.chain,
                      price: x.price!,
                      pairId: p.id,
                      providerRank: i + 1,
                    });
                  });
                }

                if (!allRows.length) return null;

                // Sort table: best price first
                allRows.sort((a, b) => side === 'sell' ? b.price - a.price : a.price - b.price);

                // Outlier detection — flag quotes > 3% off the median so one
                // broken router adapter (e.g. stale Sushi pool) doesn't blow
                // out the spread metric or mislead the "best price" headline.
                const sortedPrices = [...allRows.map((r) => r.price)].sort((a, b) => a - b);
                const median = sortedPrices[Math.floor(sortedPrices.length / 2)];
                const outlierSet = new Set<number>();
                allRows.forEach((r, i) => {
                  if (median > 0 && Math.abs(r.price - median) / median > 0.03) outlierSet.add(i);
                });

                const cleanRows = allRows.filter((_, i) => !outlierSet.has(i));
                const cleanPrices = cleanRows.map((r) => r.price);
                const bestPrice = cleanPrices.length
                  ? (side === 'sell' ? Math.max(...cleanPrices) : Math.min(...cleanPrices))
                  : (side === 'sell' ? Math.max(...allRows.map((r) => r.price)) : Math.min(...allRows.map((r) => r.price)));

                const minP = cleanPrices.length ? Math.min(...cleanPrices) : Math.min(...allRows.map((r) => r.price));
                const maxP = cleanPrices.length ? Math.max(...cleanPrices) : Math.max(...allRows.map((r) => r.price));
                const spreadBps = maxP > 0 ? Math.round(((maxP - minP) / maxP) * 10000) : 0;
                const chains = [...new Set(allRows.map((r) => r.chain))];

                return (
                  <section key={token} data-asset={token} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden scroll-mt-20">
                    {/* Card header */}
                    <header className="px-5 py-4 border-b border-[var(--border)] flex items-center gap-4 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-white/[0.04] flex items-center justify-center text-[13px] font-semibold text-[var(--text-tertiary)]">
                          {token.charAt(0)}
                        </div>
                        <div>
                          <h2 className="text-[17px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">{token}</h2>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {chains.join(' · ')} · {allRows.length} quotes from {new Set(allRows.map((r) => r.provider)).size} venues
                          </p>
                        </div>
                      </div>
                      <div className="flex-1" />
                      <div className="flex items-center gap-5 text-right">
                        <div>
                          <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Best {side}</p>
                          <p className="text-[15px] font-mono font-semibold text-[var(--positive)] tabular-nums">{fmtUsdPrice(bestPrice)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Spread</p>
                          <p className={`text-[15px] font-mono font-semibold tabular-nums ${spreadBps < 10 ? 'text-[var(--text-secondary)]' : spreadBps < 50 ? 'text-[var(--warning)]' : 'text-[var(--negative)]'}`}>{spreadBps}bps</p>
                        </div>
                      </div>
                    </header>

                    {/* Venue × Chain price list */}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px]">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)]">
                            <th className="text-left pl-5 pr-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider w-8">#</th>
                            <th className="text-left px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Venue</th>
                            <th className="text-left px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Chain</th>
                            <th className="text-right px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">USDC Price</th>
                            <th className="text-right pl-2 pr-5 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">vs Best</th>
                          </tr>
                        </thead>
                        <tbody>
                          {allRows.map((row, i) => {
                            const c = getProviderColor(row.provider);
                            const isOrda = row.provider === 'orda';
                            const isOutlier = outlierSet.has(i);
                            const deltaBps = bestPrice > 0 ? Math.round(((row.price - bestPrice) / bestPrice) * 10000) : 0;
                            const signedBps = side === 'sell' ? deltaBps : -deltaBps;
                            return (
                              <tr key={`${row.provider}-${row.chain}-${i}`}
                                className={`border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-white/[0.015] transition-colors ${isOrda ? 'bg-blue-500/[0.03]' : ''} ${isOutlier ? 'opacity-50' : ''}`}>
                                <td className="pl-5 pr-2 py-2.5 text-[11px] font-mono text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                                <td className="px-2 py-2.5">
                                  <Link href={`/venue/${row.provider}`} className="inline-flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                                    <span className={`text-[13px] capitalize ${isOrda ? 'text-blue-400 font-medium' : 'text-[var(--text-secondary)]'}`}>{row.provider}</span>
                                    <span className={`text-[9px] px-1.5 py-0.5 rounded-md ${TYPE_COLORS[row.type as keyof typeof TYPE_COLORS] || ''}`}>
                                      {TYPE_LABELS[row.type as keyof typeof TYPE_LABELS] || row.type}
                                    </span>
                                    {isOutlier && (
                                      <span
                                        className="text-[9px] px-1.5 py-0.5 rounded-md bg-amber-400/[0.08] text-amber-400/80 font-medium uppercase tracking-wider"
                                        title="Outlier — price is >3% off the median, likely a stale pool or broken adapter. Excluded from the spread metric."
                                      >
                                        outlier
                                      </span>
                                    )}
                                  </Link>
                                </td>
                                <td className="px-2 py-2.5">
                                  <Link href={`/pair/${row.pairId}`} className="text-[12px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors">
                                    {row.chain}
                                  </Link>
                                </td>
                                <td className="text-right px-2 py-2.5">
                                  <span className={`text-[13px] font-mono tabular-nums ${isOutlier ? 'text-[var(--text-muted)]' : i === 0 ? 'text-[var(--positive)] font-semibold' : 'text-[var(--text-secondary)]'}`}>
                                    {fmtUsdPrice(row.price)}
                                  </span>
                                </td>
                                <td className="text-right pl-2 pr-5 py-2.5">
                                  <span className={`text-[11px] font-mono tabular-nums ${i === 0 ? 'text-[var(--text-muted)]' : signedBps < -50 ? 'text-[var(--negative)]/70' : 'text-[var(--text-muted)]'}`}>
                                    {i === 0 ? '—' : `${signedBps > 0 ? '+' : ''}${signedBps}bps`}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>

            {/* ─── Right column: leaderboard ─── */}
            <div className="space-y-6">
              <h2 className="text-[13px] font-medium text-[var(--text-tertiary)]">Venue Rankings</h2>
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
                {leaderboard.slice(0, 12).map((v: any, i: number) => {
                  const colors = getProviderColor(v.provider);
                  const isOrda = v.provider === 'orda';
                  return (
                    <Link key={v.provider} href={`/venue/${v.provider}`}
                      className={`flex items-center gap-3 px-4 py-2.5 border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-white/[0.02] transition-colors ${isOrda ? 'bg-blue-500/[0.03]' : ''}`}>
                      <span className="text-[12px] font-mono text-[var(--text-muted)] w-4 tabular-nums">{i + 1}</span>
                      <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                      <span className={`text-[13px] flex-1 capitalize ${isOrda ? 'text-blue-400 font-medium' : 'text-[var(--text-secondary)]'}`}>{v.provider}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${TYPE_COLORS[v.type as keyof typeof TYPE_COLORS]}`}>
                        {TYPE_LABELS[v.type as keyof typeof TYPE_LABELS]}
                      </span>
                      <span className="text-[12px] font-mono text-[var(--text-tertiary)] w-10 text-right tabular-nums">{v.winRate}%</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
