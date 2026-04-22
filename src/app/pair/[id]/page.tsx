'use client';

import { useState, useEffect, useCallback, use } from 'react';
import Link from 'next/link';
import Nav from '@/components/Nav';
import QuoteTable from '@/components/QuoteTable';
import PriceChart from '@/components/PriceChart';
import AutoRefresh from '@/components/AutoRefresh';
import { getProviderColor } from '@/lib/providerColors';

const STABLES = new Set(['USDC', 'USDT', 'DAI', 'BUSD']);

function fmtUsd(num: number): string {
  if (num >= 10000) return `$${(num / 1000).toFixed(1)}k`;
  if (num >= 100) return `$${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return `$${num.toFixed(4)}`;
}

function getUsdPerUnit(quote: any, side: 'sell' | 'buy'): number | null {
  const input = parseFloat(quote.input_amount);
  const output = parseFloat(quote.output_amount);
  if (input <= 0 || output <= 0) return null;
  if (side === 'sell' && STABLES.has(quote.dest_token)) return output / input;
  if (side === 'buy' && STABLES.has(quote.source_token)) return input / output;
  return null;
}

export default function PairDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id: pairId } = use(params);
  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState('24h');
  const [activeTab, setActiveTab] = useState<'sell' | 'buy'>('sell');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try { setData(await (await fetch(`/api/quotes?pairId=${pairId}&period=${period}`)).json()); }
    catch (err) { console.error(err); } finally { setLoading(false); }
  }, [pairId, period]);

  useEffect(() => { fetchData(); const i = setInterval(fetchData, 30000); return () => clearInterval(i); }, [fetchData]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-5 h-5 border-2 border-white/10 border-t-white/40 rounded-full animate-spin" />
    </div>
  );

  const pair = data?.pair;
  const sell = data?.sell || { quotes: [], history: [], winRates: {} };
  const buy = data?.buy || { quotes: [], history: [], winRates: {} };
  const active = activeTab === 'sell' ? sell : buy;

  const sellSorted = [...sell.quotes].sort((a: any, b: any) => b.effective_rate - a.effective_rate);
  const buySorted = [...buy.quotes].sort((a: any, b: any) => b.effective_rate - a.effective_rate);
  const sellBest = sellSorted[0];
  const buyBest = buySorted[0];

  const sellBestUsd = sellBest ? getUsdPerUnit(sellBest, 'sell') : null;
  const buyBestUsd = buyBest ? getUsdPerUnit(buyBest, 'buy') : null;
  let spreadPct: number | null = null;
  if (sellBestUsd && buyBestUsd && sellBestUsd > 0) spreadPct = ((sellBestUsd - buyBestUsd) / sellBestUsd) * 100;

  const winEntries = Object.entries(active.winRates).sort((a: any, b: any) => b[1] - a[1]);
  const topWinners = winEntries.slice(0, 5);
  const activeBatchStats = active.winRateStats || { totalBuckets: 0, excludedThinBuckets: 0 };
  const activeBatchTimestamp: number | null = active.batchTimestamp;
  const activeBatchAge = activeBatchTimestamp ? Math.round((Date.now() - activeBatchTimestamp) / 1000) : null;

  const sides = [
    { key: 'sell' as const, label: 'Sell', best: sellBest, sorted: sellSorted, quotes: sell.quotes },
    { key: 'buy' as const, label: 'Buy', best: buyBest, sorted: buySorted, quotes: buy.quotes },
  ];

  return (
    <div className="min-h-screen">
      <Nav breadcrumb={`${pair?.baseToken}/${pair?.quoteToken}`} right={
        <AutoRefresh batchTimestamp={activeBatchTimestamp} />
      } />

      <main className="max-w-[1120px] mx-auto px-6 py-8 space-y-8">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{pair?.baseToken}<span className="text-[var(--text-tertiary)]">/</span>{pair?.quoteToken}</h1>
            <p className="text-[14px] text-[var(--text-tertiary)] mt-1">{pair?.chain}</p>
          </div>
          {spreadPct !== null && (
            <div className="text-right">
              <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider">Spread</p>
              <p className={`text-[22px] font-mono font-semibold tabular-nums ${Math.abs(spreadPct) < 0.1 ? 'text-[var(--positive)]' : Math.abs(spreadPct) < 0.5 ? 'text-[var(--text-secondary)]' : 'text-[var(--negative)]'}`}>
                {spreadPct.toFixed(3)}%
              </p>
            </div>
          )}
        </div>

        {/* Fairness / batch transparency banner */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-5 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] animate-pulse" />
            <span>
              {activeBatchAge !== null
                ? `Snapshot from ${activeBatchAge < 60 ? `${activeBatchAge}s` : `${Math.round(activeBatchAge / 60)}m`} ago`
                : 'Snapshot: no batch data yet'}
            </span>
          </span>
          <span>·</span>
          <span>{active.providerCount ?? active.quotes.length} venues in this batch</span>
          <span>·</span>
          <span>
            Win rate from {activeBatchStats.totalBuckets} fair comparison{activeBatchStats.totalBuckets === 1 ? '' : 's'}
            {activeBatchStats.excludedThinBuckets > 0 && (
              <span className="text-[var(--text-muted)]"> ({activeBatchStats.excludedThinBuckets} excluded as thin)</span>
            )}
          </span>
          <span className="ml-auto text-[var(--text-muted)]">Missing providers = failures, not auto-wins</span>
        </div>

        {/* Sell / Buy toggle */}
        <div className="grid grid-cols-2 gap-3">
          {sides.map(({ key, label, best, sorted, quotes }) => {
            const isActive = activeTab === key;
            const usd = best ? getUsdPerUnit(best, key) : null;
            const ordaQuote = sorted.find((q: any) => q.provider === 'orda');
            const ordaUsd = ordaQuote ? getUsdPerUnit(ordaQuote, key) : null;
            const ordaRank = ordaQuote ? sorted.findIndex((q: any) => q.provider === 'orda') + 1 : null;

            return (
              <button key={key} onClick={() => setActiveTab(key)}
                className={`text-left bg-[var(--surface)] border rounded-2xl px-6 py-5 transition-all ${isActive ? 'border-blue-500/30 ring-1 ring-blue-500/10' : 'border-[var(--border)] hover:border-white/10'}`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[12px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider">{label} {pair?.baseToken}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">{pair?.baseToken} → {pair?.quoteToken}</span>
                </div>
                {best ? (
                  <>
                    <p className="text-[24px] font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {usd && usd > 0.001 && usd < 1000000 ? fmtUsd(usd) : parseFloat(best.output_amount).toFixed(4)}
                      <span className="text-[14px] text-[var(--text-tertiary)] font-normal ml-1">/ {pair?.baseToken}</span>
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <span className={`w-2 h-2 rounded-full ${getProviderColor(best.provider).dot}`} />
                      <span className="text-[12px] text-[var(--text-tertiary)]">{best.provider} · best of {quotes.length}</span>
                    </div>
                    {ordaQuote && (
                      <div className="flex items-center gap-3 mt-3 pt-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        <span>orda</span>
                        <span className="text-blue-400 font-mono tabular-nums">{ordaUsd ? fmtUsd(ordaUsd) : parseFloat(ordaQuote.output_amount).toFixed(4)}</span>
                        <span className={`font-mono ${ordaRank === 1 ? 'text-[var(--positive)]' : ordaRank && ordaRank <= 3 ? 'text-[var(--warning)]' : ''}`}>#{ordaRank}</span>
                      </div>
                    )}
                  </>
                ) : <p className="text-[var(--text-muted)]">No quotes</p>}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          <div className="space-y-6">
            <QuoteTable quotes={active.quotes} destToken={activeTab === 'sell' ? pair?.quoteToken : pair?.baseToken}
              baseToken={pair?.baseToken} side={activeTab} typeFilter={typeFilter} onFilterChange={setTypeFilter} />
          </div>

          <div className="space-y-6">
            <div>
              <h3 className="text-[13px] font-medium text-[var(--text-tertiary)] mb-3">Win Rate ({period})</h3>
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 space-y-4">
                {topWinners.length > 0 ? (
                  <>
                    <div className="flex h-2 rounded-full overflow-hidden bg-white/[0.04]">
                      {topWinners.map(([provider, pct]: [string, any]) => (
                        <div key={provider} className={`${getProviderColor(provider).dot} transition-all`} style={{ width: `${pct}%` }} />
                      ))}
                    </div>
                    <div className="space-y-2.5">
                      {topWinners.map(([provider, pct]: [string, any]) => (
                        <div key={provider} className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${getProviderColor(provider).dot}`} />
                            <span className="text-[12px] text-[var(--text-secondary)] capitalize">{provider}</span>
                          </div>
                          <span className="text-[12px] font-mono tabular-nums text-[var(--text-tertiary)]">{pct}%</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : <p className="text-center text-[var(--text-muted)] text-[13px] py-4">No data yet</p>}
              </div>
            </div>
          </div>
        </div>

        {/* Chart */}
        <div>
          <h3 className="text-[13px] font-medium text-[var(--text-tertiary)] mb-3">
            Historical — {activeTab === 'sell' ? 'Sell' : 'Buy'} Price
          </h3>
          <PriceChart history={active.history} destToken={activeTab === 'sell' ? pair?.quoteToken : pair?.baseToken}
            onPeriodChange={(p) => setPeriod(p)} typeFilter={typeFilter} />
        </div>
      </main>
    </div>
  );
}
