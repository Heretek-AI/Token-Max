import { freshnessTier } from '../../lib/freshness.js';

export function FreshnessBadge({ lastVerified }: Readonly<{ lastVerified: string }>) {
  const { tier, ageDays } = freshnessTier(lastVerified);
  let cls = 'bg-red-100 text-red-800';
  let label = 'Stale';
  if (tier === 'fresh') { cls = 'bg-green-100 text-green-800'; label = 'Fresh'; }
  else if (tier === 'aging') { cls = 'bg-amber-100 text-amber-800'; label = 'Aging'; }
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`} title={`${lastVerified} (${ageDays}d ago)`}>{label} · {ageDays}d</span>;
}
