import type { PeakMode } from '../../lib/rankings.js';

export interface FilterState {
  model: string;
  budget: number;
  cacheHit: number;
  peak: PeakMode;
  tosSafe: boolean;
}

const BUDGETS = [10, 20, 50, 100, 200];
const CACHES = [0, 0.75, 0.9];

function peakLabel(p: PeakMode): string {
  if (p === 'auto') return 'Auto';
  if (p === 'off-peak') return 'Off-Peak';
  return 'Peak';
}

export function FilterPills({ filters, onChange, models }: Readonly<{ filters: FilterState; onChange: (f: FilterState) => void; models: string[] }>) {
  const pill = (label: string, pressed: boolean, fn: () => void) => (
    <button key={label} type="button" className="tm-pill" aria-pressed={pressed} onClick={fn}>{label}</button>
  );
  return (
    <fieldset className="flex flex-wrap items-center gap-2 px-4 py-3 text-xs" aria-label="Filters">
      <span className="tm-muted font-medium">Model Focus</span>
      <select aria-label="Model focus" className="tm-pill" value={filters.model} onChange={(e) => onChange({ ...filters, model: e.target.value })}>
        {models.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <span className="tm-muted font-medium ml-2">Monthly Budget</span>
      {BUDGETS.map((b) => pill(`$${b}`, filters.budget === b, () => onChange({ ...filters, budget: b })))}
      <span className="tm-muted font-medium ml-2">Cache Hit</span>
      {CACHES.map((c) => pill(`${Math.round(c * 100)}%`, filters.cacheHit === c, () => onChange({ ...filters, cacheHit: c })))}
      <span className="tm-muted font-medium ml-2">Peak Traffic</span>
      {(['auto', 'off-peak', 'peak'] as PeakMode[]).map((p) => pill(peakLabel(p), filters.peak === p, () => onChange({ ...filters, peak: p })))}
      <span className="tm-muted font-medium ml-2">Stacking Policy</span>
      {pill('ToS-Safe', filters.tosSafe, () => onChange({ ...filters, tosSafe: true }))}
      {pill('All', !filters.tosSafe, () => onChange({ ...filters, tosSafe: false }))}
    </fieldset>
  );
}
