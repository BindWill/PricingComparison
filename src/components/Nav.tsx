'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavProps {
  breadcrumb?: string;
  right?: React.ReactNode;
}

export default function Nav({ breadcrumb, right }: NavProps) {
  const pathname = usePathname();
  const isMarkets = pathname === '/';
  const isAnalytics = pathname === '/analytics';

  return (
    <nav className="border-b border-[var(--border)] sticky top-0 bg-[var(--bg)]/80 backdrop-blur-xl z-50">
      <div className="max-w-[1120px] mx-auto px-6 h-12 flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-[6px] bg-blue-500 flex items-center justify-center text-[10px] font-semibold text-white">o</div>
            <span className="font-semibold text-[15px] text-[var(--text-primary)] tracking-[-0.01em]">orda</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/" className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${isMarkets ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}>
              Markets
            </Link>
            <Link href="/analytics" className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${isAnalytics ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}>
              Analytics
            </Link>
          </div>
          {breadcrumb && (
            <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-tertiary)]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[var(--text-muted)]"><path d="m9 18 6-6-6-6" /></svg>
              <span className="text-[var(--text-secondary)]">{breadcrumb}</span>
            </div>
          )}
        </div>
        {right && <div className="flex items-center gap-4">{right}</div>}
      </div>
    </nav>
  );
}
