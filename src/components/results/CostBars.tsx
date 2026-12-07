import type { TierModelRow } from '../../lib/rankings.js';

export function CostBars({ rows }: { rows: TierModelRow[] }) {
  const sorted = [...rows].filter((r) => r.effectiveRate != null).sort((a, b) => (a.effectiveRate ?? 0) - (b.effectiveRate ?? 0)).slice(0, 25);
  const max = sorted[sorted.length - 1]?.effectiveRate ?? 1;
  return (
    <section>
      {sorted.length === 0 && <p className="tm-muted text-sm">No pricing for this model.</p>}
      <div className="space-y-1.5">
        {sorted.map((r, i) => (
          <div key={`${r.providerId}:${r.tierName}`} className="flex items-center gap-3 text-sm">
            <span className="w-64 shrink-0 truncate">{i + 1}. {r.providerName} · {r.tierName}
              {r.isMoat && r.discountPct ? <span className="tm-accent font-semibold"> · MOAT -{r.discountPct}%</span> : null}
            </span>
            <div className="h-5 flex-1 rounded bg-black/5 dark:bg-white/10"><div className="h-5 rounded bg-sky-600" style={{ width: `${Math.max(2, ((r.effectiveRate ?? 0) / max) * 100)}%` }} /></div>
            <span className="tnum w-28 text-right">${r.effectiveRate?.toFixed(3)}/1M</span>
          </div>
        ))}
      </div>
    </section>
  );
}
