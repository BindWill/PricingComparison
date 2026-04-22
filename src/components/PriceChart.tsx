'use client';

import { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine, Area, ComposedChart } from 'recharts';
import { QuoteRow } from '@/lib/types';
import { getProviderColor } from '@/lib/providerColors';

interface PriceChartProps {
  history: QuoteRow[];
  destToken: string;
  onPeriodChange: (period: string) => void;
  typeFilter?: string;
}

export default function PriceChart({ history, destToken, onPeriodChange, typeFilter = 'all' }: PriceChartProps) {
  const [period, setPeriod] = useState('24h');
  const [view, setView] = useState<'price' | 'deviation'>('price');

  const allProviders = [...new Set(history.map((q) => q.provider))];
  const filteredProviders = typeFilter === 'all'
    ? allProviders
    : allProviders.filter((p) => getProviderColor(p).type === typeFilter || p === 'orda');

  const bucketMap = new Map<number, Record<string, number>>();
  for (const q of history) {
    const bucket = Math.floor(q.timestamp / 300000) * 300000;
    if (!bucketMap.has(bucket)) bucketMap.set(bucket, { timestamp: bucket });
    bucketMap.get(bucket)![q.provider] = q.effective_rate;
  }
  const chartData = Array.from(bucketMap.values()).sort((a, b) => a.timestamp - b.timestamp);

  const deviationData = chartData.map((bucket) => {
    let best = -Infinity, ordaRate = 0;
    for (const p of allProviders) {
      if (bucket[p] !== undefined) { if (bucket[p] > best) best = bucket[p]; if (p === 'orda') ordaRate = bucket[p]; }
    }
    const devPct = best > 0 && ordaRate > 0 ? ((ordaRate - best) / best) * 100 : null;
    return { timestamp: bucket.timestamp, deviation: devPct };
  }).filter((d) => d.deviation !== null);

  const sortedProviders = [...filteredProviders].sort((a, b) => a === 'orda' ? 1 : b === 'orda' ? -1 : 0);

  const handlePeriod = (p: string) => { setPeriod(p); onPeriodChange(p); };

  const isUsd = ['USDC', 'USDT', 'DAI'].includes(destToken);

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)]">
        <div className="flex gap-1">
          {[{ k: 'price', l: 'All Venues' }, { k: 'deviation', l: 'orda vs Best' }].map((v) => (
            <button key={v.k} onClick={() => setView(v.k as any)}
              className={`px-3 py-1 text-[12px] font-medium rounded-lg transition-all ${view === v.k ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}>
              {v.l}
            </button>
          ))}
        </div>
        <div className="flex bg-white/[0.03] rounded-lg p-0.5">
          {['24h', '7d', '30d'].map((p) => (
            <button key={p} onClick={() => handlePeriod(p)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all ${period === p ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-tertiary)]'}`}>
              {p.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5">
        {chartData.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center gap-2">
            <p className="text-[var(--text-muted)] text-[13px]">No historical data yet</p>
          </div>
        ) : view === 'price' ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
              <XAxis dataKey="timestamp" stroke="transparent" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} tickFormatter={(ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} axisLine={false} tickLine={false} />
              <YAxis stroke="transparent" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} domain={['auto', 'auto']} tickFormatter={(v) => isUsd ? `$${v >= 1000 ? (v/1000).toFixed(1) + 'k' : v.toFixed(0)}` : v.toFixed(4)} axisLine={false} tickLine={false} width={60} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', fontSize: '11px', padding: '8px 12px' }}
                labelFormatter={(ts) => new Date(ts).toLocaleString()}
                formatter={(value: any, name: any) => [isUsd ? `$${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : Number(value).toFixed(6), String(name)]}
                itemSorter={(item: any) => -(item.value || 0)} />
              <Legend iconType="circle" iconSize={6} wrapperStyle={{ fontSize: '11px', color: 'var(--text-tertiary)', paddingTop: '8px' }} />
              {sortedProviders.map((provider) => (
                <Line key={provider} type="monotone" dataKey={provider} stroke={getProviderColor(provider).chart}
                  strokeWidth={provider === 'orda' ? 2.5 : 1.5} strokeOpacity={provider === 'orda' ? 1 : 0.5} dot={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={deviationData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
              <XAxis dataKey="timestamp" stroke="transparent" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} tickFormatter={(ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} axisLine={false} tickLine={false} />
              <YAxis stroke="transparent" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} tickFormatter={(v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`} axisLine={false} tickLine={false} width={50} />
              <ReferenceLine y={0} stroke="var(--border)" strokeDasharray="3 3" />
              <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', fontSize: '11px', padding: '8px 12px' }}
                labelFormatter={(ts) => new Date(ts).toLocaleString()}
                formatter={(value: any) => [`${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(4)}%`, 'orda vs best']} />
              <Area type="monotone" dataKey="deviation" fill="#3B82F6" fillOpacity={0.1} stroke="#3B82F6" strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
