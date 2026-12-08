import type { CatalogV2 } from '../../lib/schemas.js';
import { FLAGSHIP_MODELS, buildTierRows, type PeakMode } from '../../lib/rankings.js';

export function RankMatrix({ catalog, cacheHitRate, peakMode }: Readonly<{ catalog: CatalogV2; cacheHitRate: number; peakMode: PeakMode }>) {
  // Per flagship model, rank tiers by allowance value (tokens) — show best tier per provider? Show all tiers pooled.
  const perModel = FLAGSHIP_MODELS.map((model) => {
    const rows = buildTierRows(catalog, model, { cacheHitRate, peakMode });
    const ranked = [...rows].filter((r) => r.monthlyTokensM != null).sort((a, b) => (b.monthlyTokensM ?? 0) - (a.monthlyTokensM ?? 0));
    return { model, ranked };
  });
  const tierKeys = new Map<string, { label: string }>();
  for (const { ranked } of perModel) for (const r of ranked.slice(0, 12)) tierKeys.set(`${r.providerId}:${r.tierName}`, { label: `${r.providerName} ${r.tierName}` });
  const tiers = [...tierKeys.entries()].slice(0, 14);
  const cellFor = (model: string, key: string) => {
    const { ranked } = perModel.find((x) => x.model === model) ?? { ranked: [] };
    const idx = ranked.findIndex((r) => `${r.providerId}:${r.tierName}` === key);
    if (idx < 0) return '—';
    const r = ranked[idx];
    return `#${idx + 1} · ${r.monthlyTokensM?.toFixed(0)}M`;
  };
  return (
    <section className="overflow-x-auto">
      <table className="w-full text-left text-sm tnum">
        <thead><tr className="border-b" style={{ borderColor: 'var(--tm-line)' }}><th className="py-2 pr-3">Plan \\ Model</th>{FLAGSHIP_MODELS.map((m) => <th key={m} className="py-2 pr-3">{m}</th>)}</tr></thead>
        <tbody>
          {tiers.map(([key, { label }]) => (
            <tr key={key} className="border-b" style={{ borderColor: 'var(--tm-line)' }}>
              <td className="py-1.5 pr-3 font-medium">{label}</td>
              {FLAGSHIP_MODELS.map((m) => <td key={m} className={`py-1.5 pr-3 ${cellFor(m, key).startsWith('#1 ') || cellFor(m, key) === '#1' ? 'tm-best' : ''}`}>{cellFor(m, key)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tm-muted mt-2 text-xs">Cell = rank · effective monthly tokens (M) on that model. Best-vs-worst spread is computed in the Leaderboard KPI strip.</p>
    </section>
  );
}
