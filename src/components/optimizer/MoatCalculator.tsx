import { useMemo, useState } from 'react';
import type { CatalogV2 } from '../../lib/schemas.js';
import { evaluateWholesaleOverlay } from '../../lib/pricing-v2.js';

export function MoatCalculator({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  const [spend, setSpend] = useState(50);
  const [annual, setAnnual] = useState(true);
  const fee = annual ? 5 : 10;
  const discounts = useMemo(() => {
    for (const p of catalog.providers) for (const t of p.tiers) if (t.wholesaleOverlay) return t.wholesaleOverlay.discounts;
    return [];
  }, [catalog]);
  return (
    <section className="mt-6">
      <h3 className="text-lg font-bold">MOAT breakeven calculator</h3>
      <div className="mt-2 flex flex-wrap items-end gap-4 text-sm">
        <label>Monthly list spend: <strong className="tnum">${spend}</strong>
          <input type="range" min={5} max={500} step={5} value={spend} onChange={(e) => setSpend(Number(e.target.value))} className="ml-2 align-middle" aria-label="Monthly list spend" />
        </label>
        <label><input type="radio" name="moat-billing" checked={annual} onChange={() => setAnnual(true)} className="mr-1" />$5/mo annual</label>
        <label><input type="radio" name="moat-billing" checked={!annual} onChange={() => setAnnual(false)} className="mr-1" />$10/mo monthly</label>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm tnum">
          <thead><tr className="border-b" style={{ borderColor: 'var(--tm-line)' }}><th className="py-2 pr-3 text-left">Model</th><th className="py-2 pr-3 text-left">Off</th><th className="py-2 pr-3 text-left">MOAT in/out</th><th className="py-2 pr-3 text-left">Direct in/out</th><th className="py-2 pr-3 text-left">OpenRouter +5.5%</th><th className="py-2 pr-3 text-left">Breakeven/mo</th><th className="py-2 pr-3 text-left">Net @ ${spend}</th></tr></thead>
          <tbody>
            {discounts.map((d) => {
              const r = evaluateWholesaleOverlay(spend, d.discountPct, fee);
              return (
                <tr key={d.modelId} className="border-b" style={{ borderColor: 'var(--tm-line)' }}>
                  <td className="py-1.5 pr-3 font-medium">{d.modelName}{d.offPeakOnly ? ' (off-peak)' : ''}</td>
                  <td className="py-1.5 pr-3 tm-accent font-semibold">-{d.discountPct}%</td>
                  <td className="py-1.5 pr-3">${d.memberInput} / ${d.memberOutput}</td>
                  <td className="py-1.5 pr-3">${d.directInput} / ${d.directOutput}</td>
                  <td className="py-1.5 pr-3">${(d.directInput * 1.055).toFixed(3)} / ${(d.directOutput * 1.055).toFixed(3)}</td>
                  <td className="py-1.5 pr-3">${r.breakevenListSpendUsd.toFixed(2)}</td>
                  <td className={`py-1.5 pr-3 ${r.savingsUsd > 0 ? 'tm-best' : ''}`}>${r.netCostUsd.toFixed(2)} (save ${r.savingsUsd.toFixed(2)})</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {discounts.length === 0 && <p className="tm-muted py-3 text-sm">No MOAT discounts in catalog — run the Command Code scraper.</p>}
      </div>
    </section>
  );
}
