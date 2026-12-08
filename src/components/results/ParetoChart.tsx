import { useMemo, useState } from 'react';
import { ResponsiveContainer, Scatter, XAxis, YAxis, Tooltip, CartesianGrid, Line, ComposedChart, LabelList } from 'recharts';
import type { TierModelRow } from '../../lib/rankings.js';
import { computeParetoFrontier } from '../../lib/optimizer-v2.js';

/** Deterministic horizontal jitter so identical-rate tiers don't collapse into one dot. */
function jittered(points: Array<{ name: string; cost: number; score: number; isPareto: boolean }>) {
  const byCost = new Map<number, number>();
  return points.map((pt) => {
    const n = byCost.get(pt.cost) ?? 0;
    byCost.set(pt.cost, n + 1);
    // spread stacked points vertically by index within the same cost
    return { ...pt, scoreJittered: pt.score + n * Math.max(1, pt.score * 0.02) * (n % 2 === 0 ? 1 : -1) * (n === 0 ? 0 : 1) };
  });
}

export function ParetoChart({ rows }: Readonly<{ rows: TierModelRow[] }>) {
  const [yKey, setYKey] = useState<'monthlyTokensM' | 'codingIndex'>('monthlyTokensM');
  const { points, frontier, constantY } = useMemo(() => {
    const pts = rows.filter((r) => r.effectiveRate != null && r.effectiveRate > 0 && r[yKey] != null)
      .map((r) => ({ name: `${r.providerName} ${r.tierName}`, cost: r.effectiveRate ?? 0, score: r[yKey] ?? 0 }));
    const marked = computeParetoFrontier(pts);
    const distinctY = new Set(pts.map((x) => x.score));
    return { points: jittered(marked), frontier: marked.filter((x) => x.isPareto).sort((a, b) => a.cost - b.cost), constantY: distinctY.size <= 1 && pts.length > 1 };
  }, [rows, yKey]);
  const frontierData = frontier.map((pt) => ({ cost: pt.cost, score: pt.score }));
  const paretoPts = points.filter((x) => x.isPareto);
  const dominatedPts = points.filter((x) => !x.isPareto);
  const shortLabel = (name: string): string => {
    const parts = name.split(' ');
    return parts.length > 2 ? parts.slice(0, 2).join(' ') : name;
  };
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="tm-muted">Y axis:</span>
        <button type="button" className="tm-pill" aria-pressed={yKey === 'monthlyTokensM'} onClick={() => setYKey('monthlyTokensM')}>Monthly tokens</button>
        <button type="button" className="tm-pill" aria-pressed={yKey === 'codingIndex'} onClick={() => setYKey('codingIndex')}>Coding Index</button>
        <span className="tm-muted text-xs">X = effective $/1M (log scale) · staircase = Pareto frontier · <span className="font-semibold" style={{ color: 'var(--tm-accent)' }}>●</span> frontier · <span className="font-semibold text-gray-400">●</span> dominated (faded)</span>
      </div>
      {constantY && (
        <p className="tm-muted mb-2 text-sm">
          All tiers share the same {yKey === 'codingIndex' ? 'coding score for this model' : 'value'} — the chart is a flat line by construction.
          Switch to <strong>Monthly tokens</strong> to compare plans, or pick another model.
        </p>
      )}
      <div style={{ width: '100%', height: 360 }}>
        <ResponsiveContainer>
          <ComposedChart margin={{ top: 16, right: 24, bottom: 24, left: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--tm-line)" />
            <XAxis type="number" dataKey="cost" scale="log" domain={['auto', 'auto']} tickFormatter={(v: number) => `$${v.toFixed(2)}`} stroke="var(--tm-muted)" tick={{ fill: 'var(--tm-muted)', fontSize: 12 }} />
            <YAxis type="number" dataKey="score" stroke="var(--tm-muted)" tick={{ fill: 'var(--tm-muted)', fontSize: 12 }} />
            <Tooltip
              labelFormatter={(_label: unknown, payload: readonly any[]) => String(payload?.[0]?.payload?.name ?? '')}
              contentStyle={{ background: 'var(--tm-card)', border: '1px solid var(--tm-line)', color: 'var(--tm-ink)' }}
            />
            <Line type="stepAfter" data={frontierData} dataKey="score" stroke="var(--tm-accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Scatter name="Pareto frontier" data={paretoPts} dataKey="scoreJittered" fill="var(--tm-accent)" isAnimationActive={false}>
              <LabelList dataKey="name" position="top" fontSize={10} fill="var(--tm-ink)" formatter={(v: unknown) => shortLabel(String(v ?? ''))} />
            </Scatter>
            <Scatter name="Dominated" data={dominatedPts} dataKey="scoreJittered" fill="#9aa0aa" fillOpacity={0.45} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="tm-muted mt-1 text-xs">Up and to the left is better. The highlighted staircase connects plans no other plan beats on both price and output. Hover a dot for its name; identical-rate tiers are gently spread so none hides another.</p>
    </section>
  );
}
