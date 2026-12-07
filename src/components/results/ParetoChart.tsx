import { useMemo, useState } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, Tooltip, CartesianGrid, Line, ComposedChart } from 'recharts';
import type { TierModelRow } from '../../lib/rankings.js';
import { computeParetoFrontier } from '../../lib/optimizer-v2.js';

export function ParetoChart({ rows }: Readonly<{ rows: TierModelRow[] }>) {
  const [yKey, setYKey] = useState<'monthlyTokensM' | 'codingIndex'>('monthlyTokensM');
  const { points, frontier } = useMemo(() => {
    const pts = rows.filter((r) => r.effectiveRate != null && r.effectiveRate > 0 && r[yKey] != null)
      .map((r) => ({ name: `${r.providerName} ${r.tierName}`, cost: r.effectiveRate ?? 0, score: r[yKey] ?? 0 }));
    const marked = computeParetoFrontier(pts);
    const frontierPts = marked.filter((p) => p.isPareto).sort((a, b) => a.cost - b.cost);
    return { points: marked, frontier: frontierPts };
  }, [rows, yKey]);
  const frontierData = frontier.map((p) => ({ cost: p.cost, score: p.score }));
  return (
    <section>
      <div className="mb-2 flex items-center gap-2 text-sm">
        <span className="tm-muted">Y axis:</span>
        <button type="button" className="tm-pill" aria-pressed={yKey === 'monthlyTokensM'} onClick={() => setYKey('monthlyTokensM')}>Monthly tokens</button>
        <button type="button" className="tm-pill" aria-pressed={yKey === 'codingIndex'} onClick={() => setYKey('codingIndex')}>Coding Index</button>
        <span className="tm-muted text-xs">X = effective $/1M (log scale) · staircase = Pareto frontier</span>
      </div>
      <div style={{ width: '100%', height: 360 }}>
        <ResponsiveContainer>
          <ComposedChart margin={{ top: 16, right: 24, bottom: 24, left: 16 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" dataKey="cost" scale="log" domain={['auto', 'auto']} tickFormatter={(v: number) => `$${v.toFixed(2)}`} />
            <YAxis type="number" dataKey="score" />
            <Tooltip formatter={(v: any, name: any) => [typeof v === 'number' ? v.toFixed(3) : v, name]} />
            <Line type="stepAfter" data={frontierData} dataKey="score" stroke="var(--tm-accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Scatter data={points.filter((p) => p.isPareto)} dataKey="score" fill="var(--tm-accent)" isAnimationActive={false} />
            <Scatter data={points.filter((p) => !p.isPareto)} dataKey="score" fill="#9aa0aa" fillOpacity={0.45} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ScatterChart className="hidden" aria-hidden="true"><Scatter data={[]} /></ScatterChart>
    </section>
  );
}
