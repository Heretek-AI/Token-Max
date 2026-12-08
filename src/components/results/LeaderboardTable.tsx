import { useMemo, useState } from 'react';
import type { CatalogV2 } from '../../lib/schemas.js';
import { bestInColumn, type TierModelRow } from '../../lib/rankings.js';
import { computeParetoFrontier } from '../../lib/optimizer-v2.js';
import { freshnessTier } from '../../lib/freshness.js';
import { FreshnessBadge } from '../shared/FreshnessBadge.js';

type SortKey = 'effectiveRate' | 'monthlyTokensM' | 'codingIndex' | 'monthlyCost';

function sortArrow(asc: boolean): string {
  return asc ? ' ↑' : ' ↓';
}

function KpiStrip({ rows, catalog }: Readonly<{ rows: TierModelRow[]; catalog: CatalogV2 }>) {
  const withRate = rows.filter((r) => r.effectiveRate != null && r.effectiveRate > 0);
  const cheapest = withRate.length ? Math.min(...withRate.map((r) => r.effectiveRate ?? Infinity)) : null;
  const largestPool = Math.max(0, ...rows.map((r) => r.allowanceUsd ?? 0));
  // Honest KPIs only (no cross-rate proxies): each describes the filtered
  // rows directly. "Most tokens at $price" is tokens-per-dollar of the best
  // included tier, which a buyer can verify from the table itself.
  const priced = rows.filter((r) => r.monthlyCost != null && r.monthlyCost > 0 && r.monthlyTokensM != null);
  const bestTokensPerDollar = priced.length
    ? Math.max(...priced.map((r) => (r.monthlyTokensM ?? 0) / (r.monthlyCost as number)))
    : null;
  const bestRow = bestTokensPerDollar != null ? priced.find((r) => (r.monthlyTokensM ?? 0) / (r.monthlyCost as number) === bestTokensPerDollar) : undefined;
  const freshCount = catalog.providers.filter((p) => freshnessTier(p.lastVerified).tier === 'fresh').length;
  const cards = [
    { label: bestRow ? `Most tokens per $1 (${bestRow.providerName} ${bestRow.tierName})` : 'Most tokens per $1', value: bestTokensPerDollar != null ? `${bestTokensPerDollar.toFixed(1)}M tok/$1` : '—' },
    { label: 'Cheapest $/1M', value: cheapest != null ? `$${cheapest.toFixed(3)}` : '—' },
    { label: 'Largest Single Pool', value: largestPool ? `$${largestPool}` : '—' },
    { label: `Freshness Coverage (≤14d) · ${freshCount}/${catalog.providers.length} providers fresh`, value: `${freshCount}/${catalog.providers.length}` },
  ];
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className="tm-card px-4 py-3"><div className="tm-muted text-xs">{c.label}</div><div className="tnum text-xl font-bold">{c.value}</div></div>
      ))}
    </div>
  );
}

export function LeaderboardTable({ catalog, rows }: Readonly<{ catalog: CatalogV2; rows: TierModelRow[] }>) {
  const [sortKey, setSortKey] = useState<SortKey>('effectiveRate');
  const [asc, setAsc] = useState(true);
  const pareto = useMemo(() => {
    const pts = rows.filter((r) => r.effectiveRate != null && r.monthlyTokensM != null)
      .map((r) => ({ key: `${r.providerId}:${r.tierName}`, cost: r.effectiveRate ?? 0, score: r.monthlyTokensM ?? 0 }));
    return new Set(computeParetoFrontier(pts).filter((p) => p.isPareto).map((p) => p.key));
  }, [rows]);
  const bestRate = bestInColumn(rows, 'effectiveRate', true);
  const bestTokens = bestInColumn(rows, 'monthlyTokensM', false);
  const codingValues = new Set(rows.map((r) => r.codingIndex).filter((v) => v != null));
  const bestCoding = codingValues.size > 1 ? bestInColumn(rows, 'codingIndex', false) : new Set<string>();
  const showCoding = rows.some((r) => r.codingIndex != null);
  const showTokens = rows.some((r) => r.monthlyTokensM != null);
  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey]; const bv = b[sortKey];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return asc ? av - bv : bv - av;
  });
  const th = (label: string, key: SortKey) => (
    <th scope="col" className="py-2 pr-3 text-left" aria-sort={sortKey === key ? (asc ? 'ascending' : 'descending') : undefined}>
      <button type="button" className="cursor-pointer font-semibold" onClick={() => { if (sortKey === key) setAsc(!asc); else { setSortKey(key); setAsc(key === 'effectiveRate' || key === 'monthlyCost'); } }}>{label}{sortKey === key ? sortArrow(asc) : ''}</button>
    </th>
  );
  return (
    <section>
      <KpiStrip rows={rows} catalog={catalog} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm tnum">
          <thead><tr className="border-b" style={{ borderColor: 'var(--tm-line)' }}>
            <th className="py-2 pr-3 text-left">Rank</th><th className="py-2 pr-3 text-left">Provider · Tier</th>
            {th('$/1M eff.', 'effectiveRate')}{showTokens ? th('M tokens/mo', 'monthlyTokensM') : null}{showCoding ? th('Coding', 'codingIndex') : null}{th('$/mo', 'monthlyCost')}
            <th className="py-2 pr-3 text-left">Sync</th><th className="py-2 pr-3 text-left">Freshness</th><th className="py-2 pr-3 text-left">Pareto</th>
          </tr></thead>
          <tbody>
            {sorted.map((r, i) => {
              const key = `${r.providerId}:${r.tierName}`;
              return (
                <tr key={key} className="border-b" style={{ borderColor: 'var(--tm-line)' }}>
                  <td className="py-1.5 pr-3">{i + 1}</td>
                  <td className="py-1.5 pr-3 font-medium">{r.providerName} · {r.tierName} {r.isMoat ? <span className="tm-accent font-semibold">MOAT</span> : null}</td>
                  <td className={`py-1.5 pr-3 ${bestRate.has(key) ? 'tm-best' : ''}`}>{r.effectiveRate?.toFixed(3) ?? '—'}</td>
                  {showTokens ? <td className={`py-1.5 pr-3 ${bestTokens.has(key) ? 'tm-best' : ''}`}>{r.monthlyTokensM?.toFixed(1) ?? '—'}</td> : null}
                  {showCoding ? <td className={`py-1.5 pr-3 ${bestCoding.has(key) ? 'tm-best' : ''}`}>{r.codingIndex ?? '—'}</td> : null}
                  <td className="py-1.5 pr-3">{r.monthlyCost ?? '—'}</td>
                  <td className="py-1.5 pr-3">{r.syncMode}</td>
                  <td className="py-1.5 pr-3"><FreshnessBadge lastVerified={r.lastVerified} /></td>
                  <td className="py-1.5 pr-3">{pareto.has(key) ? <span className="rounded-full bg-black/80 px-2 py-0.5 text-[11px] text-white dark:bg-white dark:text-black">Pareto</span> : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sorted.length === 0 && <p className="tm-muted py-4 text-sm">No rows match the current filters.</p>}
    </section>
  );
}

