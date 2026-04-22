'use client';

import { useState } from 'react';
import { QuoteRow } from '@/lib/types';
import { getProviderColor, TYPE_LABELS, TYPE_COLORS, ProviderType } from '@/lib/providerColors';

interface QuoteTableProps {
  quotes: QuoteRow[];
  destToken: string;
  baseToken?: string;
  side?: 'sell' | 'buy';
  typeFilter?: string;
  onFilterChange?: (filter: string) => void;
}

const STABLES = new Set(['USDC', 'USDT', 'DAI', 'BUSD']);

function fmtNum(num: number): string {
  if (num >= 10000) return `$${(num / 1000).toFixed(1)}k`;
  if (num >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (num >= 1) return num.toFixed(4);
  return num.toFixed(6);
}

function getUsdPerUnit(q: QuoteRow, side: 'sell' | 'buy'): number | null {
  const input = parseFloat(q.input_amount);
  const output = parseFloat(q.output_amount);
  if (input <= 0 || output <= 0) return null;
  if (side === 'sell' && STABLES.has(q.dest_token)) return output / input;
  if (side === 'buy' && STABLES.has(q.source_token)) return input / output;
  return null;
}

const FILTERS: { key: ProviderType | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'dex', label: 'DEX' },
  { key: 'aggregator', label: 'Agg' }, { key: 'cex', label: 'CEX' }, { key: 'bridge', label: 'Bridge' },
];

export default function QuoteTable({ quotes, destToken, baseToken, side = 'sell', typeFilter: externalFilter, onFilterChange }: QuoteTableProps) {
  const [internalFilter, setInternalFilter] = useState<ProviderType | 'all'>('all');
  const typeFilter = (externalFilter as ProviderType | 'all') || internalFilter;
  const setTypeFilter = (f: ProviderType | 'all') => { setInternalFilter(f); onFilterChange?.(f); };

  if (quotes.length === 0) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-12 text-center">
        <p className="text-[14px] text-[var(--text-tertiary)]">No quotes available</p>
        <p className="text-[12px] text-[var(--text-muted)] mt-1">Click Fetch to get live pricing</p>
      </div>
    );
  }

  const allSorted = [...quotes].sort((a, b) => b.effective_rate - a.effective_rate);
  const filtered = typeFilter === 'all' ? allSorted : allSorted.filter((q) => getProviderColor(q.provider).type === typeFilter);
  const bestOutput = parseFloat(allSorted[0]?.output_amount || '0');
  const hasUsd = STABLES.has(allSorted[0]?.dest_token) || STABLES.has(allSorted[0]?.source_token);

  const typeCounts: Record<string, number> = { all: allSorted.length };
  for (const q of allSorted) { const t = getProviderColor(q.provider).type; typeCounts[t] = (typeCounts[t] || 0) + 1; }

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
      {/* Filter bar */}
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-[var(--border)]">
        <div className="flex gap-1">
          {FILTERS.map((f) => {
            const count = typeCounts[f.key] || 0;
            if (f.key !== 'all' && count === 0) return null;
            return (
              <button key={f.key} onClick={() => setTypeFilter(f.key)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-lg transition-all ${typeFilter === f.key ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}>
                {f.label} <span className="text-[var(--text-muted)] ml-0.5">{count}</span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">{filtered.length} venues</span>
      </div>

      {/* Table */}
      <table className="w-full">
        <thead>
          <tr className="border-b border-[var(--border-subtle)]">
            <th className="text-left pl-5 pr-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider w-8">#</th>
            <th className="text-left px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Provider</th>
            <th className="text-left px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider hidden sm:table-cell">Type</th>
            <th className="text-right px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Output</th>
            {hasUsd && <th className="text-right px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">{side === 'sell' ? 'USD' : 'Cost'}</th>}
            <th className="text-right px-2 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">Gas</th>
            <th className="text-right pl-2 pr-5 py-2.5 text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">vs Best</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((quote) => {
            const globalRank = allSorted.findIndex((q) => q.provider === quote.provider) + 1;
            const isBest = globalRank === 1;
            const isOrda = quote.provider === 'orda';
            const colors = getProviderColor(quote.provider);
            const diff = parseFloat(quote.output_amount) - bestOutput;
            const diffPct = bestOutput > 0 ? (diff / bestOutput) * 100 : 0;
            const usdVal = getUsdPerUnit(quote, side);

            return (
              <tr key={quote.provider}
                className={`border-b border-[var(--border-subtle)] last:border-b-0 transition-colors ${isBest ? 'bg-[var(--positive)]/[0.03]' : isOrda ? 'bg-blue-500/[0.02]' : 'hover:bg-white/[0.015]'}`}>
                <td className="pl-5 pr-2 py-3">
                  <span className={`text-[12px] font-mono tabular-nums ${isBest ? 'text-[var(--positive)]' : isOrda ? 'text-blue-400' : 'text-[var(--text-muted)]'}`}>{globalRank}</span>
                </td>
                <td className="px-2 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                    <span className={`text-[13px] font-medium capitalize ${isBest ? 'text-[var(--text-primary)]' : isOrda ? 'text-blue-400' : 'text-[var(--text-secondary)]'}`}>{quote.provider}</span>
                    {isBest && <span className="text-[9px] font-semibold text-[var(--positive)] bg-[var(--positive)]/10 px-1.5 py-0.5 rounded">BEST</span>}
                  </div>
                </td>
                <td className="px-2 py-3 hidden sm:table-cell">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${TYPE_COLORS[colors.type]}`}>{TYPE_LABELS[colors.type]}</span>
                </td>
                <td className="text-right px-2 py-3">
                  <span className={`text-[14px] font-mono tabular-nums ${isBest ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>{fmtNum(parseFloat(quote.output_amount))}</span>
                </td>
                {hasUsd && (
                  <td className="text-right px-2 py-3">
                    <span className={`text-[12px] font-mono tabular-nums ${isBest ? 'text-[var(--positive)]' : 'text-[var(--text-tertiary)]'}`}>
                      {usdVal ? `$${fmtNum(usdVal)}` : '—'}
                    </span>
                  </td>
                )}
                <td className="text-right px-2 py-3">
                  <span className="text-[12px] font-mono tabular-nums text-[var(--text-muted)]">
                    {quote.gas_estimate_usd > 0 ? `$${quote.gas_estimate_usd.toFixed(2)}` : '—'}
                  </span>
                </td>
                <td className="text-right pl-2 pr-5 py-3">
                  {isBest ? (
                    <span className="text-[12px] text-[var(--text-muted)]">—</span>
                  ) : (
                    <span className={`text-[12px] font-mono tabular-nums ${diffPct > -0.05 ? 'text-[var(--warning)]' : 'text-[var(--negative)]/60'}`}>{diffPct.toFixed(3)}%</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="px-5 py-2.5 border-t border-[var(--border)] flex items-center justify-between">
        <span className="text-[11px] text-[var(--text-muted)]">{filtered.length} of {allSorted.length} venues</span>
        <span className="text-[11px] text-[var(--text-muted)]">{hasUsd ? (side === 'sell' ? 'USD per unit sold' : 'USD cost per unit') : `Output in ${destToken}`}</span>
      </div>
    </div>
  );
}
