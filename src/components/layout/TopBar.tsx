import { useEffect, useState } from 'react';
import type { CatalogV2 } from '../../lib/schemas.js';

export function TopBar({ catalog }: Readonly<{ catalog: CatalogV2 | null }>) {
  const [showChanges, setShowChanges] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    try { return localStorage.getItem('tm-theme') === 'dark'; } catch { return false; }
  });
  const generated = catalog?.generatedAt ? new Date(catalog.generatedAt) : null;
  const stamp = generated ? `updated ${generated.toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'loading…';
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('tm-theme', next ? 'dark' : 'light'); } catch { /* ignore */ }
  };
  return (
    <header className="border-b" style={{ borderColor: 'var(--tm-line)', background: 'var(--tm-card)' }}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <div>
          <div className="text-lg font-bold tracking-tight">Token-Max <span className="tm-accent">v2.0</span></div>
          <div className="tm-muted text-xs tnum">{stamp}</div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="tm-pill" aria-expanded={showChanges} onClick={() => setShowChanges((v) => !v)}>What changed</button>
          <button type="button" className="tm-pill" onClick={toggleTheme}>{dark ? 'Light' : 'Dark'}</button>
        </div>
      </div>
      {showChanges && catalog && (
        <div className="mx-auto max-w-7xl px-4 pb-3 text-xs tnum">
          <ul className="grid gap-1 sm:grid-cols-3">
            {Object.entries(catalog.sources).map(([k, v]) => (
              <li key={k} className="tm-card px-3 py-2"><strong>{k}</strong>: {v.status} · {v.itemCount} items · {v.updatedAt.slice(0, 19).replace('T', ' ')} UTC</li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}
