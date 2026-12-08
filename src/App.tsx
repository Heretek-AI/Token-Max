import { useMemo, useState } from 'react';
import { HashRouter } from 'react-router-dom';
import { useCatalog } from './hooks/useCatalog.js';
import { useQueryState } from './hooks/useQueryState.js';
import { TopBar } from './components/layout/TopBar.js';
import { TabNav } from './components/layout/TabNav.js';
import type { MainTab } from './lib/main-tabs.js';
import { FilterPills, type FilterState } from './components/layout/FilterPills.js';
import { FLAGSHIP_MODELS, buildTierRows } from './lib/rankings.js';
import { OverallBars } from './components/results/OverallBars.js';
import { PerformanceBars } from './components/results/PerformanceBars.js';
import { CostBars } from './components/results/CostBars.js';
import { ParetoChart } from './components/results/ParetoChart.js';
import { RankMatrix } from './components/results/RankMatrix.js';
import { LeaderboardTable } from './components/results/LeaderboardTable.js';
import { OptimizerTab } from './components/optimizer/OptimizerTab.js';
import { BurstSimulatorV2 } from './components/limits/BurstSimulatorV2.js';
import { ToolsHub } from './components/tools/ToolsHub.js';
import { MethodAndFaq } from './components/method/MethodAndFaq.js';

const SUBTABS = ['Overall', 'Performance', 'Cost', 'Pareto', 'Ranks', 'Leaderboard'] as const;
type SubTab = (typeof SUBTABS)[number];

function ResultsTab() {
  const { catalog, loading, error } = useCatalog();
  const [subtab, setSubtab] = useQueryState<SubTab>('sub', 'Overall');
  const [model, setModel] = useQueryState<string>('model', 'GLM-5.3 Flash');
  const [budget, setBudget] = useQueryState<number>('budget', 200);
  const [cacheHit, setCacheHit] = useQueryState<number>('cache', 0.75);
  const [peak, setPeak] = useQueryState<string>('peak', 'auto');
  const [tosSafe, setTosSafe] = useQueryState<boolean>('tos', false);
  const [localSub, setLocalSub] = useState<SubTab | null>(null);
  const activeSub = localSub ?? subtab;
  const filters: FilterState = { model, budget, cacheHit, peak: (peak === 'off-peak' || peak === 'peak' ? peak : 'auto'), tosSafe };
  const onFilters = (f: FilterState) => { setModel(f.model); setBudget(f.budget); setCacheHit(f.cacheHit); setPeak(f.peak); setTosSafe(f.tosSafe); };
  const safeModel = (FLAGSHIP_MODELS as readonly string[]).includes(filters.model) ? filters.model : 'GLM-5.3 Flash';
  const safeCache = Math.min(1, Math.max(0, filters.cacheHit));
  const safeBudget = Math.max(0, filters.budget);
  const safeSub: SubTab = (SUBTABS as readonly string[]).includes(activeSub) ? activeSub : 'Overall';
  const rows = useMemo(() => {
    if (!catalog) return [];
    return buildTierRows(catalog, safeModel, { cacheHitRate: safeCache, peakMode: filters.peak, budget: safeBudget, tosSafeOnly: filters.tosSafe });
  }, [catalog, safeModel, safeCache, filters.peak, safeBudget, filters.tosSafe]);
  if (loading) return <p className="px-4 py-8 text-sm tm-muted">Loading catalog…</p>;
  if (error || !catalog) return <p className="px-4 py-8 text-sm text-red-600">Failed to load catalog: {error}</p>;
  return (
    <div>
      <div className="px-4 pt-4">
        <h1 className="text-xl font-bold">Which coding plan gives you the most tokens per dollar?</h1>
        <p className="tm-muted mt-1 text-sm">Same models, real published prices and allowances. Pick a model, set your budget, and compare every plan on equal footing.{' '}
          <button type="button" className="underline" onClick={() => setSubtab('Leaderboard')}>See the full leaderboard</button></p>
      </div>
      <FilterPills filters={{ ...filters, model: safeModel, cacheHit: safeCache, budget: safeBudget }} onChange={onFilters} models={[...FLAGSHIP_MODELS]} />
      <div className="flex gap-1 overflow-x-auto px-4" role="tablist" aria-label="Results views">
        {SUBTABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={activeSub === t} className="tm-pill"
            onClick={() => { setLocalSub(t); setSubtab(t); }}>{t}</button>
        ))}
      </div>
      <div className="px-4 py-4">
        {safeSub === 'Overall' && <OverallBars rows={rows} />}
        {safeSub === 'Performance' && <PerformanceBars rows={rows} />}
        {safeSub === 'Cost' && <CostBars rows={rows} />}
        {safeSub === 'Pareto' && <ParetoChart rows={rows} />}
        {safeSub === 'Ranks' && <RankMatrix catalog={catalog} cacheHitRate={safeCache} peakMode={filters.peak} />}
        {safeSub === 'Leaderboard' && <LeaderboardTable catalog={catalog} rows={rows} />}
      </div>
    </div>
  );
}


function Shell() {
  const [tab, setTab] = useQueryState<string>('tab', 'Results');
  const { catalog, loading: catalogLoading, error: catalogError } = useCatalog();
  const active = (['Results', 'Optimizer', 'Limits & Burst', 'Tools', 'Method & FAQ'] as MainTab[]).includes(tab as MainTab) ? (tab as MainTab) : 'Results';
  return (
    <div className="min-h-screen">
      <TopBar catalog={catalog} />
      <TabNav active={active} onChange={(t) => setTab(t)} />
      <main className="mx-auto max-w-7xl py-2">
        {active === 'Results' && <ResultsTab />}
        {active === 'Optimizer' && (catalogError ? <p className="px-4 py-8 text-sm text-red-600">Failed to load catalog: {catalogError}</p> : catalog ? <OptimizerTab catalog={catalog} /> : <p className="px-4 py-8 text-sm tm-muted">Loading catalog…</p>)}
        {active === 'Limits & Burst' && (catalogError ? <p className="px-4 py-8 text-sm text-red-600">Failed to load catalog: {catalogError}</p> : catalog ? <BurstSimulatorV2 catalog={catalog} /> : <p className="px-4 py-8 text-sm tm-muted">Loading catalog…</p>)}
        {active === 'Tools' && <ToolsHub />}
        {active === 'Method & FAQ' && (catalogError ? <p className="px-4 py-8 text-sm text-red-600">Failed to load catalog: {catalogError}</p> : catalog ? <MethodAndFaq catalog={catalog} /> : <p className="px-4 py-8 text-sm tm-muted">Loading catalog…</p>)}
        {catalogLoading && active !== 'Results' && <p className="px-4 pb-2 text-xs tm-muted">Loading catalog…</p>}
      </main>
      <footer className="border-t px-4 py-4 text-center text-xs tm-muted" style={{ borderColor: 'var(--tm-line)' }}>
        Token-Max v2 · data/providers + Zod schema are the single source of truth · verify prices at source before subscribing.
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}
