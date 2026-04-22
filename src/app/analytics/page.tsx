'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Nav from '@/components/Nav';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { getProviderColor, TYPE_LABELS, TYPE_COLORS } from '@/lib/providerColors';

function Tip({ label, tip }: { label: string; tip: string }) {
  return (
    <span className="group relative cursor-help">
      {label}
      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-[10px] text-[var(--text-secondary)] normal-case tracking-normal whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 shadow-lg">
        {tip}
      </span>
    </span>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState('24h');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    const params = new URLSearchParams({ period });
    if (token) params.set('token', token);
    try { setData(await (await fetch(`/api/analytics?${params}`)).json()); }
    catch (err) { console.error(err); } finally { setLoading(false); }
  }, [period, token]);

  useEffect(() => { setLoading(true); fetchData(); }, [fetchData]);

  if (loading && !data) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-5 h-5 border-2 border-white/10 border-t-white/40 rounded-full animate-spin" />
    </div>
  );

  const { onChainWinRate, winRateByType, edge, hourly, venueMetrics, routeScorecard, tokens, integrity, reliability } = data || {};
  const reliabilityByProvider = new Map<string, any>();
  for (const r of (reliability || [])) reliabilityByProvider.set(r.provider, r);
  const ordaMetrics = venueMetrics?.find((v: any) => v.provider === 'orda');
  const hourlyData = hourly?.map((h: any) => ({ hour: `${String(h.hour).padStart(2, '0')}`, winRate: h.ordaWinPct, total: h.total })) || [];
  const marketAvgBest = venueMetrics?.length > 0 ? (venueMetrics.reduce((s: number, v: any) => s + v.bestPct, 0) / venueMetrics.length).toFixed(1) : '0';

  // Group routes
  const routeGroups = new Map<string, any[]>();
  for (const r of (routeScorecard || [])) {
    const parts = r.routeId.replace(/-sell|-buy/, '').split('-');
    const key = parts.slice(0, -1).join('/').toUpperCase() + ' ' + parts[parts.length - 1].toUpperCase();
    if (!routeGroups.has(key)) routeGroups.set(key, []);
    routeGroups.get(key)!.push(r);
  }

  return (
    <div className="min-h-screen">
      <Nav right={
        <div className="flex items-center gap-3">
          <div className="flex bg-white/[0.03] rounded-lg p-0.5">
            <button onClick={() => setToken('')} className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all ${!token ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-tertiary)]'}`}>All</button>
            {(tokens || []).map((t: string) => (
              <button key={t} onClick={() => setToken(t)} className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all ${token === t ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-tertiary)]'}`}>{t}</button>
            ))}
          </div>
          <div className="flex bg-white/[0.03] rounded-lg p-0.5">
            {['24h', '7d', '30d'].map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all ${period === p ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-tertiary)]'}`}>{p.toUpperCase()}</button>
            ))}
          </div>
        </div>
      } />

      <main className="max-w-[1120px] mx-auto px-6 py-8 space-y-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Analytics {token && <span className="text-[var(--text-tertiary)]">— {token}</span>}</h1>

        {/* Scorecard */}
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'BEST PRICE', tip: '% of comparisons where orda had the #1 rate', value: `${ordaMetrics?.bestPct || 0}%`, color: (ordaMetrics?.bestPct || 0) >= 20 ? 'text-[var(--positive)]' : 'text-[var(--warning)]' },
            { label: 'WORST PRICE', tip: '% of comparisons where orda was last', value: `${ordaMetrics?.worstPct || 0}%`, color: (ordaMetrics?.worstPct || 0) < 10 ? 'text-[var(--positive)]' : 'text-[var(--negative)]' },
            { label: 'VS MARKET', tip: 'Avg bps above or below the market mean', value: `${(ordaMetrics?.avgDeviationBps || 0) >= 0 ? '+' : ''}${ordaMetrics?.avgDeviationBps || 0}`, color: (ordaMetrics?.avgDeviationBps || 0) >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]', unit: 'bps' },
            { label: 'VS BEST', tip: 'Avg bps behind the #1 price', value: `${ordaMetrics?.avgDeviationFromBestBps || 0}`, color: 'text-[var(--negative)]', unit: 'bps' },
            { label: 'MISPRICING', tip: '% of times >50bps from market consensus', value: `${ordaMetrics?.mispricingPct || 0}%`, color: (ordaMetrics?.mispricingPct || 0) < 5 ? 'text-[var(--positive)]' : 'text-[var(--negative)]' },
            { label: 'COVERAGE', tip: '% of routes with a quote', value: `${ordaMetrics?.coveragePct || 0}%`, color: 'text-[var(--text-primary)]' },
          ].map((card) => (
            <div key={card.label} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-4 py-4">
              <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider"><Tip label={card.label} tip={card.tip} /></p>
              <p className={`text-[22px] font-mono font-semibold mt-1 tabular-nums ${card.color}`}>{card.value}{card.unit && <span className="text-[12px] font-normal ml-0.5">{card.unit}</span>}</p>
            </div>
          ))}
        </div>

        {/* Venue table */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between">
            <span className="text-[12px] font-medium text-[var(--text-tertiary)]">Venue Pricing Quality</span>
            <span className="text-[11px] text-[var(--text-muted)]">market avg #1: {marketAvgBest}%</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="text-left px-5 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Venue</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="#1" tip="% best price" /></th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="Last" tip="% worst price" /></th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="Misp" tip=">50bps from mid" /></th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="vs Mid" tip="Avg deviation from mean" /></th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="vs Best" tip="Avg behind winner" /></th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"><Tip label="Uptime" tip="% of fetch batches where this venue returned a quote. Lower = more timeouts or rate limits." /></th>
                  <th className="text-right px-5 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Cover</th>
                </tr>
              </thead>
              <tbody>
                {venueMetrics?.map((v: any) => {
                  const c = getProviderColor(v.provider);
                  const isOrda = v.provider === 'orda';
                  return (
                    <tr key={v.provider} className={`border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-white/[0.015] transition-colors ${isOrda ? 'bg-blue-500/[0.02]' : ''}`}>
                      <td className="px-5 py-2.5">
                        <Link href={`/venue/${v.provider}`} className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                          <span className={`text-[13px] capitalize ${isOrda ? 'text-blue-400 font-medium' : 'text-[var(--text-secondary)]'}`}>{v.provider}</span>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded-md ${TYPE_COLORS[v.type as keyof typeof TYPE_COLORS]}`}>{TYPE_LABELS[v.type as keyof typeof TYPE_LABELS]}</span>
                        </Link>
                      </td>
                      <td className="text-right px-3 py-2.5"><span className={`text-[12px] font-mono tabular-nums ${v.bestPct >= 15 ? 'text-[var(--positive)]' : 'text-[var(--text-tertiary)]'}`}>{v.bestPct}%</span></td>
                      <td className="text-right px-3 py-2.5"><span className={`text-[12px] font-mono tabular-nums ${v.worstPct > 15 ? 'text-[var(--negative)]/60' : 'text-[var(--text-muted)]'}`}>{v.worstPct}%</span></td>
                      <td className="text-right px-3 py-2.5"><span className={`text-[12px] font-mono tabular-nums ${v.mispricingPct > 10 ? 'text-[var(--negative)]/60' : 'text-[var(--text-muted)]'}`}>{v.mispricingPct}%</span></td>
                      <td className="text-right px-3 py-2.5"><span className={`text-[12px] font-mono tabular-nums ${v.avgDeviationBps >= 0 ? 'text-[var(--positive)]/60' : 'text-[var(--negative)]/50'}`}>{v.avgDeviationBps >= 0 ? '+' : ''}{v.avgDeviationBps}</span></td>
                      <td className="text-right px-3 py-2.5"><span className="text-[12px] font-mono tabular-nums text-[var(--text-muted)]">{v.avgDeviationFromBestBps}</span></td>
                      <td className="text-right px-3 py-2.5">
                        {(() => {
                          const rel = reliabilityByProvider.get(v.provider);
                          const pct = rel?.participationPct ?? 0;
                          const cls = pct >= 95 ? 'text-[var(--positive)]/70' : pct >= 70 ? 'text-[var(--text-tertiary)]' : 'text-[var(--negative)]/60';
                          return <span className={`text-[12px] font-mono tabular-nums ${cls}`}>{pct}%</span>;
                        })()}
                      </td>
                      <td className="text-right px-5 py-2.5"><span className="text-[12px] font-mono tabular-nums text-[var(--text-muted)]">{v.coveragePct}%</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Charts */}
        <div className="grid lg:grid-cols-2 gap-6">
          {[
            { title: 'orda vs Venue Types', data: winRateByType ? Object.entries(winRateByType).map(([type, d]: [string, any]) => ({ name: TYPE_LABELS[type as keyof typeof TYPE_LABELS] || type, winRate: d.ordaWinPct })) : [], layout: 'vertical' as const },
            { title: 'Hourly Win Rate', data: hourlyData, layout: 'horizontal' as const },
          ].map((chart) => (
            <div key={chart.title} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[var(--border)]">
                <span className="text-[12px] font-medium text-[var(--text-tertiary)]">{chart.title}</span>
              </div>
              <div className="p-5">
                {chart.data.length > 0 ? (
                  <ResponsiveContainer width="100%" height={140}>
                    {chart.layout === 'vertical' ? (
                      <BarChart data={chart.data} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis type="number" domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                        <YAxis dataKey="name" type="category" width={70} tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <ReferenceLine x={50} stroke="var(--border)" strokeDasharray="3 3" />
                        <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', fontSize: '11px' }} formatter={(v: any) => [`${v}%`, 'win rate']} />
                        <Bar dataKey="winRate" radius={[0, 4, 4, 0]}>
                          {chart.data.map((e: any, i: number) => <Cell key={i} fill={e.winRate >= 50 ? 'var(--positive)' : e.winRate >= 30 ? 'var(--warning)' : 'var(--negative)'} fillOpacity={0.5} />)}
                        </Bar>
                      </BarChart>
                    ) : (
                      <BarChart data={chart.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis dataKey="hour" tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} width={30} />
                        <ReferenceLine y={50} stroke="var(--border)" strokeDasharray="3 3" />
                        <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', fontSize: '11px' }} formatter={(v: any, n: any, p: any) => [`${v}% (${p.payload.total} samples)`, 'win rate']} />
                        <Bar dataKey="winRate" radius={[3, 3, 0, 0]}>
                          {chart.data.map((e: any, i: number) => <Cell key={i} fill={e.winRate >= 50 ? 'var(--positive)' : e.winRate >= 25 ? 'var(--warning)' : e.total > 0 ? 'var(--negative)' : 'transparent'} fillOpacity={0.4} />)}
                        </Bar>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                ) : <div className="h-36 flex items-center justify-center text-[var(--text-muted)] text-[13px]">No data</div>}
              </div>
            </div>
          ))}
        </div>

        {/* Route Performance */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border)]">
            <span className="text-[12px] font-medium text-[var(--text-tertiary)]">Route Performance</span>
          </div>
          {Array.from(routeGroups.entries()).map(([group, routes]) => (
            <div key={group}>
              <div className="px-5 py-2 bg-white/[0.015] border-b border-[var(--border-subtle)]">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)]">{group}</span>
              </div>
              <table className="w-full">
                <tbody>
                  {routes.map((r: any) => {
                    const isSell = r.routeId.includes('sell');
                    return (
                      <tr key={r.routeId} className={`border-b border-[var(--border-subtle)] last:border-b-0 ${r.ordaRank === 1 ? 'bg-[var(--positive)]/[0.02]' : ''}`}>
                        <td className="pl-5 pr-2 py-2 w-16"><span className={`text-[11px] font-medium ${isSell ? 'text-[var(--negative)]/40' : 'text-[var(--positive)]/40'}`}>{isSell ? 'SELL' : 'BUY'}</span></td>
                        <td className="px-2 py-2 w-12 text-center"><span className={`text-[12px] font-mono tabular-nums ${r.ordaRank === 1 ? 'text-[var(--positive)]' : r.ordaRank <= 3 ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'}`}>{r.ordaRank ? `#${r.ordaRank}` : '—'}</span></td>
                        <td className="px-2 py-2"><div className="flex items-center justify-end gap-1.5"><span className={`w-1.5 h-1.5 rounded-full ${getProviderColor(r.bestProvider).dot}`} /><span className="text-[11px] text-[var(--text-muted)]">{r.bestProvider}</span></div></td>
                        <td className="px-2 py-2 text-right w-20"><span className={`text-[11px] font-mono tabular-nums ${(r.edgeBps || 0) >= 0 ? 'text-[var(--positive)]/60' : 'text-[var(--negative)]/50'}`}>{r.edgeBps !== null ? `${r.edgeBps >= 0 ? '+' : ''}${r.edgeBps}bps` : '—'}</span></td>
                        <td className="pl-2 pr-5 py-2 text-right w-10"><span className="text-[10px] text-[var(--text-muted)]">{r.providerCount}v</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        {/* Data Integrity */}
        {integrity && (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--border)]">
              <span className="text-[12px] font-medium text-[var(--text-tertiary)]">Data Integrity</span>
            </div>
            <div className="px-5 py-5 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Total Quotes</p>
                  <p className="text-[18px] font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{integrity.totalQuotes.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Verified Batches</p>
                  <p className="text-[18px] font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{integrity.totalBatches}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">{integrity.batchedQuotes} quotes ({integrity.totalQuotes > 0 ? Math.round(integrity.batchedQuotes / integrity.totalQuotes * 100) : 0}% verified)</p>
                </div>
                <div>
                  <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Avg Providers/Batch</p>
                  <p className="text-[18px] font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{integrity.avgProvidersPerBatch}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Avg Fetch Time</p>
                  <p className="text-[18px] font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{integrity.avgFetchDurationMs}ms</p>
                  <p className="text-[10px] text-[var(--text-muted)]">max {integrity.maxFetchDurationMs}ms</p>
                </div>
              </div>
              {onChainWinRate?.excludedThinComparisons > 0 && (
                <div className="pt-4 border-t border-[var(--border-subtle)]">
                  <p className="text-[11px] font-medium text-[var(--text-tertiary)] mb-1">Excluded Comparisons</p>
                  <p className="text-[12px] text-[var(--text-muted)]">{onChainWinRate.excludedThinComparisons} comparisons excluded — routes with fewer than 3 competing providers are not counted in win rates (prevents inflated results from thin markets like cross-chain routes with only 2 bridges)</p>
                </div>
              )}
              <div className="pt-4 border-t border-[var(--border-subtle)]">
                <p className="text-[11px] font-medium text-[var(--text-tertiary)] mb-1">Methodology</p>
                <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">{integrity.methodology} Comparisons require a minimum of 3 providers per route per batch — routes with fewer competitors (e.g., cross-chain routes with only 2 bridges) are excluded from win rate calculations to prevent inflated results.</p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
