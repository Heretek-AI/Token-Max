import { useEffect, useState } from 'react';
import { CatalogV2Schema, type CatalogV2 } from '../lib/schemas.js';

export interface UseCatalogResult {
  catalog: CatalogV2 | null;
  loading: boolean;
  error: string | null;
}

export function useCatalog(): UseCatalogResult {
  const [catalog, setCatalog] = useState<CatalogV2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/catalog.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`catalog HTTP ${r.status}`))))
      .then((data) => {
        if (cancelled) return;
        const parsed = CatalogV2Schema.safeParse(data);
        if (!parsed.success) { setError(`catalog schema: ${parsed.error.issues[0]?.message ?? 'invalid'}`); }
        else setCatalog(parsed.data);
        setLoading(false);
      })
      .catch((e) => { if (!cancelled) { setError(String(e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);
  return { catalog, loading, error };
}
