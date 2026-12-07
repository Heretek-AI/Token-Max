import { freshnessTier } from '../../lib/freshness.js';

export function FreshnessBadge({ lastVerified }: { lastVerified: string }) {
  const { tier, ageDays } = freshnessTier(lastVerified);
  const cls = tier === 'fresh' ? 'bg-green-100 text-green-800' : tier === 'aging' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';
  const label = tier === 'fresh' ? 'Fresh' : tier === 'aging' ? 'Aging' : 'Stale';
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`} title={`${lastVerified} (${ageDays}d ago)`}>{label} · {ageDays}d</span>;
}
