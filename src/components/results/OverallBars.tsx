import { useMemo, useState } from 'react';
import type { TierModelRow } from '../../lib/rankings.js';
import { computeCompositeScore } from '../../lib/optimizer-v2.js';

/** Quality vs Value slider: default 70% Value / 30% Coding Score. Ties within 2% are bracketed. */
export function OverallBars({ rows }: Readonly<{ rows: TierModelRow[] }>) {
  const [valueWeight, setValueWeight] = useState(70); // % value
  const scored = useMemo(() => {
    const withCoding = rows.filter((r) => r.codingIndex != null && r.effectiveRate != null && r.effectiveRate > 0);
    const bestScore = Math.max(1, ...withCoding.map((r) => r.codingIndex ?? 0));
    const cheapest = Math.min(...withCoding.map((r) => r.effectiveRate ?? Infinity));
    const scoreWeight = 1 - valueWeight / 100;
    return withCoding
      .map((r) => ({ row: r, composite: computeCompositeScore(r.codingIndex ?? 0, bestScore, r.effectiveRate ?? Infinity, cheapest, scoreWeight) }))
      .sort((a, b) => b.composite - a.composite);
  }, [rows, valueWeight]);
  const max = scored[0]?.composite ?? 1;
  // Tie brackets: consecutive rows within 2% grouped
  const brackets: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (let i = 1; i <= scored.length; i++) {
    if (i === scored.length || Math.abs(scored[i].composite - scored[start].composite) / Math.max(1, scored[start].composite) > 0.02) {
      if (i - start > 1) brackets.push({ start, end: i - 1 });
      start = i;
    }
  }
  const bracketFor = (idx: number) => brackets.find((b) => idx >= b.start && idx <= b.end);
  const sharedRank = (idx: number): string => {
    const b = bracketFor(idx);
    return b ? `=${b.start + 1}` : String(idx + 1);
  };
  const codingConstant = scored.length > 1 && new Set(scored.map((s) => s.row.codingIndex)).size <= 1;
  return (
    <section>
      <label className="text-sm font-medium">Quality vs. Value — {100 - valueWeight}% Coding Score / {valueWeight}% Value
        <input type="range" min={0} max={100} value={valueWeight} aria-valuetext={`${valueWeight}% value, ${100 - valueWeight}% coding score`} onChange={(e) => setValueWeight(Number(e.target.value))} className="ml-3 align-middle" aria-label="Value weight percent" />
      </label>
      {codingConstant && (
        <p className="tm-muted mt-1 text-xs">All rows share this model's coding score, so moving the slider rescales bars but cannot change the order. Try Cost or Performance to re-rank by price or volume.</p>
      )}
      {scored.length === 0 && (
        <p className="tm-muted mt-4 text-sm">
          No benchmarked rows for this model yet — its coding index is not in the catalog (benchmark coverage is partial; see Method &amp; FAQ).
          The <strong>Performance</strong> and <strong>Cost</strong> views below still rank every plan by tokens and price.
        </p>
      )}
      <div className="mt-4 space-y-1.5">
        {scored.slice(0, 25).map((s, i) => (
          <div key={`${s.row.providerId}:${s.row.tierName}`} className="flex items-center gap-3 text-sm">
            <span className="w-64 shrink-0 truncate" title={`${s.row.providerName} ${s.row.tierName}`}>
              {bracketFor(i) ? (i === bracketFor(i)?.start ? '⎡' : '⎢') : ' '} {sharedRank(i)}. {s.row.providerName} · {s.row.tierName} {s.row.isMoat ? <span className="tm-accent font-semibold">MOAT</span> : null}{bracketFor(i) && i === bracketFor(i)?.end ? ' ⎦' : ''}
            </span>
            <div className="h-5 flex-1 rounded bg-black/5 dark:bg-white/10"><div className="h-5 rounded" style={{ width: `${Math.max(2, (s.composite / max) * 100)}%`, background: 'var(--tm-accent)' }} /></div>
            <span className="tnum w-36 text-right">{s.composite.toFixed(1)} · ${s.row.effectiveRate?.toFixed(3)}/1M</span>
          </div>
        ))}
      </div>
      {brackets.length > 0 && <p className="tm-muted mt-2 text-xs">⎡⎢⎦ bracket with shared rank (=N) = tied within 2% composite score.</p>}
    </section>
  );
}
