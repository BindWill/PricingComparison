'use client';

import { useEffect, useState } from 'react';

interface Props {
  /** Server-side batch timestamp (ms) — shows how fresh the on-disk data is. Optional. */
  batchTimestamp?: number | null;
  /** Client-side last successful data fetch. */
  lastFetched?: Date | null;
}

// Small status pill that replaces the old manual Refresh button.
// Quotes poll server-side every 60s (see src/instrumentation.ts) and the
// client re-polls every 30s, so there is nothing for the user to click.
export default function AutoRefresh({ batchTimestamp, lastFetched }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const ref = batchTimestamp ?? lastFetched?.getTime() ?? null;
  const ageSec = ref ? Math.max(0, Math.round((now - ref) / 1000)) : null;
  const ageLabel =
    ageSec === null
      ? '—'
      : ageSec < 5
        ? 'just now'
        : ageSec < 60
          ? `${ageSec}s ago`
          : ageSec < 3600
            ? `${Math.round(ageSec / 60)}m ago`
            : `${Math.round(ageSec / 3600)}h ago`;

  // "fresh" if within 90s of target 60s cycle
  const fresh = ageSec !== null && ageSec < 90;

  return (
    <div
      className="flex items-center gap-2 h-8 px-3 rounded-lg bg-white/[0.04] border border-[var(--border)] text-[12px] text-[var(--text-tertiary)]"
      title="Quotes auto-refresh every 60 seconds — no manual action needed"
    >
      <span className="relative flex h-2 w-2">
        {fresh && (
          <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--positive)] opacity-60 animate-ping" />
        )}
        <span
          className={`relative inline-flex rounded-full h-2 w-2 ${fresh ? 'bg-[var(--positive)]' : 'bg-[var(--warning)]'}`}
        />
      </span>
      <span className="font-medium text-[var(--text-secondary)]">Auto</span>
      <span className="text-[var(--text-muted)]">·</span>
      <span className="tabular-nums">{ageLabel}</span>
    </div>
  );
}
