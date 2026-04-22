'use client';

import { useState, useEffect, useCallback, use } from 'react';
import Link from 'next/link';
import Nav from '@/components/Nav';
import { getProviderColor, TYPE_LABELS, TYPE_COLORS } from '@/lib/providerColors';

export default function VenueDetail({ params }: { params: Promise<{ name: string }> }) {
  const { name: venueName } = use(params);
  const [analytics, setAnalytics] = useState<any>(null);
  const [headToHead, setHeadToHead] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const [a, h] = await Promise.all([
        fetch('/api/analytics?period=24h'), fetch(`/api/analytics?venue=${encodeURIComponent(venueName)}&period=24h`),
      ]);
      setAnalytics(await a.json());
      setHeadToHead(await h.json());
    } catch (err) { console.error(err); } finally { setLoading(false); }
  }, [venueName]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-5 h-5 border-2 border-white/10 border-t-white/40 rounded-full animate-spin" />
    </div>
  );

  const colors = getProviderColor(venueName);
  const venueData = analytics?.venueLeaderboard?.find((v: any) => v.provider === venueName);
  const venueMetrics = analytics?.venueMetrics?.find((v: any) => v.provider === venueName);
  const h2h = headToHead?.headToHead;
  const routeScorecard = analytics?.routeScorecard || [];
  const venueWinRoutes = routeScorecard.filter((r: any) => r.bestProvider === venueName);
  const totalH2h = h2h?.total || 0;
  const ordaWinPct = totalH2h > 0 ? Math.round((h2h.ordaWins / totalH2h) * 100) : 0;

  let signal = 'Negligible';
  let signalColor = 'text-[var(--text-muted)]';
  if (venueData?.winRate >= 15) { signal = 'High priority — consistent winner'; signalColor = 'text-[var(--negative)]'; }
  else if (venueData?.winRate >= 8) { signal = 'Medium priority'; signalColor = 'text-[var(--warning)]'; }
  else if (venueData?.winRate >= 3) { signal = 'Low priority'; signalColor = 'text-[var(--text-tertiary)]'; }

  return (
    <div className="min-h-screen">
      <Nav breadcrumb={venueName} />

      <main className="max-w-[1120px] mx-auto px-6 py-8 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className={`w-5 h-5 rounded-full ${colors.dot}`} />
            <h1 className="text-[28px] font-semibold tracking-[-0.03em] capitalize">{venueName}</h1>
            <span className={`text-[11px] px-2 py-1 rounded-lg ${TYPE_COLORS[colors.type]}`}>{TYPE_LABELS[colors.type]}</span>
          </div>
          <p className={`text-[13px] font-medium ${signalColor}`}>{signal}</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: '#1 Rate', value: `${venueMetrics?.bestPct || 0}%` },
            { label: 'Routes', value: `${venueData?.routesCovered || 0}` },
            { label: 'Quotes', value: `${venueMetrics?.totalAppearances || 0}` },
            { label: 'vs Market', value: `${(venueMetrics?.avgDeviationBps || 0) >= 0 ? '+' : ''}${venueMetrics?.avgDeviationBps || 0}bps` },
          ].map((s) => (
            <div key={s.label} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-5 py-4">
              <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">{s.label}</p>
              <p className="text-[22px] font-mono font-semibold text-[var(--text-primary)] mt-1 tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Head to head */}
        {(totalH2h > 0 || h2h?.ordaOnlyBatches > 0 || h2h?.opponentOnlyBatches > 0) && (() => {
          const CHAIN_NAMES: Record<string, string> = {
            eth: 'Ethereum', arb: 'Arbitrum', base: 'Base', op: 'Optimism', poly: 'Polygon',
          };
          // Parse either same-chain ({base}-{quote}-{chain}-{buy|sell}) or cross-chain ({token}-{chain}-to-{chain} or {token}-{chain}-to-{token}-{chain})
          type Parsed =
            | { kind: 'same-chain'; pair: string; chain: string; direction: 'buy' | 'sell' }
            | { kind: 'cross-chain'; fromToken: string; fromChain: string; toToken: string; toChain: string; pair: string; chainLabel: string };
          const parseRoute = (routeId: string): Parsed => {
            if (routeId.endsWith('-buy') || routeId.endsWith('-sell')) {
              const parts = routeId.split('-');
              const direction = parts[parts.length - 1] as 'buy' | 'sell';
              const chainAbbr = parts[parts.length - 2];
              const tokens = parts.slice(0, -2).map((t) => t.toUpperCase());
              const [base, quote] = [tokens[0], tokens[tokens.length - 1]];
              // Aggregate rows key off the base/quote pair, not the direction
              const pair = `${base}/${quote}`;
              return { kind: 'same-chain', pair, chain: CHAIN_NAMES[chainAbbr] || chainAbbr, direction };
            }
            if (routeId.includes('-to-')) {
              const [left, right] = routeId.split('-to-');
              const leftParts = left.split('-');
              const rightParts = right.split('-');
              const fromToken = leftParts[0].toUpperCase();
              const fromChain = CHAIN_NAMES[leftParts[1]] || leftParts[1];
              const toToken = rightParts.length > 1 ? rightParts[0].toUpperCase() : fromToken;
              const toChain = CHAIN_NAMES[rightParts[rightParts.length - 1]] || rightParts[rightParts.length - 1];
              const pair = `${fromToken} → ${toToken}`;
              return { kind: 'cross-chain', fromToken, fromChain, toToken, toChain, pair, chainLabel: `${fromChain} → ${toChain}` };
            }
            return { kind: 'same-chain', pair: routeId, chain: '—', direction: 'sell' };
          };

          // Split breakdown into same-chain (aggregated by buy/sell) and cross-chain (one row per route)
          type SameChainRow = { pair: string; chain: string; buy?: { ordaWins: boolean }; sell?: { ordaWins: boolean } };
          const sameChainRows = new Map<string, SameChainRow>();
          type CrossRow = { pair: string; chainLabel: string; ordaWins: boolean };
          const crossChainRows: CrossRow[] = [];

          for (const r of h2h.routeBreakdown || []) {
            const p = parseRoute(r.routeId);
            if (p.kind === 'same-chain') {
              const key = `${p.pair}|${p.chain}`;
              if (!sameChainRows.has(key)) sameChainRows.set(key, { pair: p.pair, chain: p.chain });
              sameChainRows.get(key)![p.direction] = { ordaWins: r.ordaWins };
            } else {
              crossChainRows.push({ pair: p.pair, chainLabel: p.chainLabel, ordaWins: r.ordaWins });
            }
          }
          const sameRows = Array.from(sameChainRows.values()).sort((a, b) =>
            a.pair.localeCompare(b.pair) || a.chain.localeCompare(b.chain)
          );
          crossChainRows.sort((a, b) => a.pair.localeCompare(b.pair) || a.chainLabel.localeCompare(b.chainLabel));

          const isCex = colors.type === 'cex';
          // Correct percentages — account for ties; opponent% is not (100 - orda%).
          const ordaPct = totalH2h > 0 ? Math.round((h2h.ordaWins / totalH2h) * 100) : 0;
          const opponentPct = totalH2h > 0 ? Math.round((h2h.opponentWins / totalH2h) * 100) : 0;
          const tiesPct = totalH2h > 0 ? 100 - ordaPct - opponentPct : 0;

          const chainsWhereOrdaBeats = sameRows.filter((r) => r.buy?.ordaWins || r.sell?.ordaWins).length;
          const totalComparisons = h2h.total;
          const ordaOnly = h2h.ordaOnlyBatches || 0;
          const opponentOnly = h2h.opponentOnlyBatches || 0;
          const totalObserved = totalComparisons + ordaOnly + opponentOnly;

          return (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--text-tertiary)]">Head-to-Head vs orda</span>
                <span className="text-[11px] text-[var(--text-muted)]">{totalComparisons} fair comparisons · {sameRows.length + crossChainRows.length} route combinations</span>
              </div>

              {/* CEX methodology callout */}
              {isCex && sameRows.length > 0 && (
                <div className="px-5 py-3 border-b border-[var(--border)] bg-amber-400/[0.04]">
                  <div className="flex gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400/60 flex-shrink-0 mt-0.5">
                      <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
                    </svg>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      <span className="text-amber-400/80 font-medium">CEX methodology:</span> {venueName} publishes a single global spot price (not per-chain). Each row below shows how orda&apos;s on-chain price on that specific chain compares to {venueName}&apos;s one global price. orda wins on <span className="text-blue-400">{chainsWhereOrdaBeats} of {sameRows.length}</span> chain×pair combinations.
                    </p>
                  </div>
                </div>
              )}

              <div className="px-5 py-5 space-y-5">
                {totalComparisons > 0 ? (
                  <>
                    <div className="flex h-2.5 rounded-full overflow-hidden bg-white/[0.04]">
                      <div className="bg-blue-400 transition-all rounded-l-full" style={{ width: `${ordaPct}%` }} />
                      {tiesPct > 0 && <div className="bg-white/20" style={{ width: `${tiesPct}%` }} />}
                      <div className={`${colors.dot} transition-all rounded-r-full`} style={{ width: `${opponentPct}%` }} />
                    </div>
                    <div className="flex justify-between text-[12px]">
                      <span className="text-blue-400">orda {h2h.ordaWins} wins ({ordaPct}%)</span>
                      {h2h.ties > 0 && <span className="text-[var(--text-tertiary)]">{h2h.ties} ties</span>}
                      <span className={colors.text}>{venueName} {h2h.opponentWins} wins ({opponentPct}%)</span>
                    </div>
                  </>
                ) : (
                  <p className="text-[12px] text-[var(--text-muted)] text-center py-2">No batches where both venues returned a quote.</p>
                )}

                {/* Fairness transparency banner */}
                {(ordaOnly > 0 || opponentOnly > 0) && (
                  <div className="px-4 py-3 bg-white/[0.02] border border-[var(--border-subtle)] rounded-xl">
                    <p className="text-[11px] font-medium text-[var(--text-tertiary)] mb-1.5">Fairness note — excluded from win rate</p>
                    <div className="grid grid-cols-3 gap-3 text-[11px]">
                      <div>
                        <p className="text-[var(--text-muted)]">Fair comparisons</p>
                        <p className="text-blue-400 font-mono tabular-nums">{totalComparisons} <span className="text-[var(--text-muted)]">/ {totalObserved}</span></p>
                      </div>
                      <div>
                        <p className="text-[var(--text-muted)]">Orda quoted, {venueName} didn&apos;t</p>
                        <p className="text-[var(--text-tertiary)] font-mono tabular-nums">{ordaOnly} <span className="text-[var(--text-muted)]">batches</span></p>
                      </div>
                      <div>
                        <p className="text-[var(--text-muted)]">{venueName} quoted, orda didn&apos;t</p>
                        <p className="text-[var(--text-tertiary)] font-mono tabular-nums">{opponentOnly} <span className="text-[var(--text-muted)]">batches</span></p>
                      </div>
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] mt-2 leading-relaxed">
                      Only batches where BOTH venues returned a quote count toward the win rate — rate limits and timeouts never give either side automatic wins.
                    </p>
                  </div>
                )}

                {/* Same-chain breakdown */}
                {sameRows.length > 0 && (
                  <div>
                    <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-2">Same-chain swaps</p>
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)]">
                          <th className="text-left py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Pair</th>
                          <th className="text-left py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Chain</th>
                          <th className="text-center py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Buy</th>
                          <th className="text-center py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Sell</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sameRows.map((row) => (
                          <tr key={`${row.pair}|${row.chain}`} className="border-b border-[var(--border-subtle)] last:border-b-0">
                            <td className="py-2.5 text-[12px] font-medium text-[var(--text-secondary)]">{row.pair}</td>
                            <td className="py-2.5 text-[12px] text-[var(--text-tertiary)]">{row.chain}</td>
                            <td className="py-2.5 text-center">
                              {row.buy ? (
                                <span className={`inline-flex items-center gap-1.5 text-[11px] ${row.buy.ordaWins ? 'text-blue-400' : colors.text}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${row.buy.ordaWins ? 'bg-blue-400' : colors.dot}`} />
                                  {row.buy.ordaWins ? 'orda' : venueName}
                                </span>
                              ) : <span className="text-[var(--text-muted)] text-[11px]">—</span>}
                            </td>
                            <td className="py-2.5 text-center">
                              {row.sell ? (
                                <span className={`inline-flex items-center gap-1.5 text-[11px] ${row.sell.ordaWins ? 'text-blue-400' : colors.text}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${row.sell.ordaWins ? 'bg-blue-400' : colors.dot}`} />
                                  {row.sell.ordaWins ? 'orda' : venueName}
                                </span>
                              ) : <span className="text-[var(--text-muted)] text-[11px]">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Cross-chain breakdown */}
                {crossChainRows.length > 0 && (
                  <div>
                    <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-2">Cross-chain bridges</p>
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)]">
                          <th className="text-left py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Asset</th>
                          <th className="text-left py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Route</th>
                          <th className="text-center py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Winner</th>
                        </tr>
                      </thead>
                      <tbody>
                        {crossChainRows.map((row, i) => (
                          <tr key={`${row.pair}|${row.chainLabel}|${i}`} className="border-b border-[var(--border-subtle)] last:border-b-0">
                            <td className="py-2.5 text-[12px] font-medium text-[var(--text-secondary)]">{row.pair}</td>
                            <td className="py-2.5 text-[12px] text-[var(--text-tertiary)]">{row.chainLabel}</td>
                            <td className="py-2.5 text-center">
                              <span className={`inline-flex items-center gap-1.5 text-[11px] ${row.ordaWins ? 'text-blue-400' : colors.text}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${row.ordaWins ? 'bg-blue-400' : colors.dot}`} />
                                {row.ordaWins ? 'orda' : venueName}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Routes where this venue wins */}
        {venueWinRoutes.length > 0 && (() => {
          const CHAIN_NAMES: Record<string, string> = {
            eth: 'Ethereum', arb: 'Arbitrum', base: 'Base', op: 'Optimism', poly: 'Polygon',
          };
          return (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--text-tertiary)]">Routes where {venueName} is #1</span>
                <span className="text-[10px] text-[var(--text-muted)]"><span className="text-amber-400/80">thin</span> = &lt; 3 competing venues · excluded from main win-rate</span>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="text-left pl-5 pr-2 py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Pair</th>
                    <th className="text-left px-2 py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Chain</th>
                    <th className="text-left px-2 py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Direction</th>
                    <th className="text-right pl-2 pr-5 py-2 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Competitors</th>
                  </tr>
                </thead>
                <tbody>
                  {venueWinRoutes.map((r: any) => {
                    let pair = r.routeId;
                    let chain = '—';
                    let directionLabel = '—';
                    let directionColor = 'text-[var(--text-muted)]';
                    if (r.routeId.endsWith('-buy') || r.routeId.endsWith('-sell')) {
                      const parts = r.routeId.split('-');
                      const direction = parts[parts.length - 1];
                      const chainAbbr = parts[parts.length - 2];
                      const tokens = parts.slice(0, -2).map((t: string) => t.toUpperCase());
                      const [base, quote] = [tokens[0], tokens[tokens.length - 1]];
                      // SELL base: base → quote. BUY base: quote → base.
                      pair = direction === 'sell' ? `${base} → ${quote}` : `${quote} → ${base}`;
                      chain = CHAIN_NAMES[chainAbbr] || chainAbbr;
                      directionLabel = direction === 'sell' ? 'SELL' : 'BUY';
                      directionColor = direction === 'sell' ? 'text-[var(--negative)]/60' : 'text-[var(--positive)]/60';
                    } else if (r.routeId.includes('-to-')) {
                      const [left, right] = r.routeId.split('-to-');
                      const leftParts = left.split('-');
                      const rightParts = right.split('-');
                      const fromToken = leftParts[0].toUpperCase();
                      const fromChain = CHAIN_NAMES[leftParts[1]] || leftParts[1];
                      const toToken = rightParts.length > 1 ? rightParts[0].toUpperCase() : fromToken;
                      const toChain = CHAIN_NAMES[rightParts[rightParts.length - 1]] || rightParts[rightParts.length - 1];
                      pair = `${fromToken} → ${toToken}`;
                      chain = `${fromChain} → ${toChain}`;
                      directionLabel = 'BRIDGE';
                      directionColor = 'text-blue-400/60';
                    }
                    const thin = r.providerCount < 3;
                    return (
                      <tr key={r.routeId} className="border-b border-[var(--border-subtle)] last:border-b-0">
                        <td className="pl-5 pr-2 py-2.5 text-[12px] font-medium text-[var(--text-secondary)]">{pair}</td>
                        <td className="px-2 py-2.5 text-[12px] text-[var(--text-tertiary)]">{chain}</td>
                        <td className="px-2 py-2.5">
                          <span className={`text-[11px] font-medium ${directionColor}`}>{directionLabel}</span>
                        </td>
                        <td className="pl-2 pr-5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                            {r.providerCount} venues
                            {thin && (
                              <span
                                className="px-1.5 py-0.5 rounded-md bg-amber-400/[0.08] text-amber-400/80 text-[9px] font-medium uppercase tracking-wider"
                                title="Fewer than 3 competing venues — #1 here is a thin-market win and is excluded from the main win-rate metrics."
                              >
                                thin
                              </span>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
      </main>
    </div>
  );
}
