import { MAIN_TABS, type MainTab } from '../../lib/main-tabs.js';
export type { MainTab };

export function TabNav({ active, onChange }: Readonly<{ active: MainTab; onChange: (t: MainTab) => void }>) {
  return (
    <nav className="border-b" style={{ borderColor: 'var(--tm-line)' }} aria-label="Primary">
      <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4">
        {MAIN_TABS.map((t) => (
          <button key={t} type="button" aria-pressed={active === t}
            className={`whitespace-nowrap px-3 py-2.5 text-sm font-medium ${active === t ? 'tm-accent border-b-2' : 'tm-muted'}`}
            style={active === t ? { borderColor: 'var(--tm-accent)' } : undefined}
            onClick={() => onChange(t)}>{t}</button>
        ))}
      </div>
    </nav>
  );
}
