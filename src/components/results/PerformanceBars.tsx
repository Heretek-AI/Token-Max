import type { TierModelRow } from '../../lib/rankings.js';

export function PerformanceBars({ rows }: Readonly<{ rows: TierModelRow[] }>) {
  const sorted = [...rows].filter((r) => r.monthlyTokensM != null).sort((a, b) => (b.monthlyTokensM ?? 0) - (a.monthlyTokensM ?? 0)).slice(0, 25);
  const max = sorted[0]?.monthlyTokensM ?? 1;
  return (
    <section>
      {sorted.length === 0 && <p className="tm-muted text-sm">No token allowances for this model.</p>}
      <div className="space-y-1.5">
        {sorted.map((r, i) => (
          <div key={`${r.providerId}:${r.tierName}`} className="flex items-center gap-3 text-sm">
            <span className="w-64 shrink-0 truncate">{i + 1}. {r.providerName} · {r.tierName}</span>
            <div className="h-5 flex-1 rounded bg-black/5 dark:bg-white/10"><div className="h-5 rounded bg-emerald-600" style={{ width: `${Math.max(2, ((r.monthlyTokensM ?? 0) / max) * 100)}%` }} /></div>
            <span className="tnum w-40 text-right">{r.monthlyTokensM?.toFixed(1)}M tok · {r.monthlyRequests?.toLocaleString()} req</span>
          </div>
        ))}
      </div>
    </section>
  );
}
