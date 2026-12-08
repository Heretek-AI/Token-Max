import { useMemo, useState } from 'react';
import type { CatalogV2 } from '../../lib/schemas.js';
import { computeHybridStacks } from '../../lib/optimizer-v2.js';
import { FLAGSHIP_MODELS } from '../../lib/rankings.js';

export function HybridStacker({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  const [budget, setBudget] = useState(100);
  const [model, setModel] = useState<string>('DeepSeek V4.1 Flash');
  const [allowProhibited, setAllowProhibited] = useState(false);
  const recs = useMemo(() => computeHybridStacks(catalog.providers, budget, { modelName: model }, { allowProhibitedMultiAccount: allowProhibited, includeMoatOverlay: true }), [catalog, budget, model, allowProhibited]);
  const legKeys = (legs: Array<{ providerId: string; tierName: string; kind: string; costUsd: number }>): string[] => {
    const counts = new Map<string, number>();
    return legs.map((l) => {
      const base = l.providerId + ':' + l.tierName + ':' + l.kind + ':' + l.costUsd;
      const n = (counts.get(base) ?? 0) + 1;
      counts.set(base, n);
      return base + '#' + n;
    });
  };
  return (
    <section>
      <div className="flex flex-wrap items-end gap-4">
        <label className="text-sm">Monthly budget: <strong className="tnum">${budget}</strong>
          <input type="range" min={10} max={300} step={5} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="ml-2 align-middle" aria-label="Monthly budget USD" />
        </label>
        <label className="text-sm"><span>Workload model</span>{' '}
          <select className="tm-pill ml-2" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Workload model">
            {FLAGSHIP_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="text-sm"><input type="checkbox" checked={allowProhibited} onChange={(e) => setAllowProhibited(e.target.checked)} className="mr-1" />Allow prohibited multi-account stacking</label>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {recs.map((r) => (
          <article key={r.legs.map((l) => l.providerId + ':' + l.tierName + ':' + l.kind).join('|') + ':' + r.totalListValueUsd} className="tm-card p-4">
            <div className="flex items-baseline justify-between">
              <h3 className="font-bold">Stack — {r.effectiveMultiplier.toFixed(2)}×</h3>
              <span className="tnum text-sm">${r.totalCostUsd} → ${r.totalListValueUsd} list</span>
            </div>
            <ul className="mt-2 space-y-1 text-sm tnum">
              {r.legs.map((l, j) => (
                <li key={legKeys(r.legs)[j]} className="flex justify-between gap-2"><span>{l.providerName} · {l.tierName} <span className="tm-muted">({l.kind})</span></span><span>${l.costUsd.toFixed(2)} → ${l.listValueUsd.toFixed(2)}</span></li>
              ))}
            </ul>
            <p className="tm-muted mt-2 text-xs">{r.stackingPolicy === 'prohibited' ? 'Duplicate accounts prohibited · this stack uses single accounts' : `Stacking: ${r.stackingPolicy}`} · {r.notes}</p>
          </article>
        ))}
        {recs.length === 0 && <p className="tm-muted text-sm">No stacks within budget for this workload.</p>}
      </div>
    </section>
  );
}
