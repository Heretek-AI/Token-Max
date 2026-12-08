import { useCallback, useEffect, useState } from 'react';

/** Read the hash route's query string. */
function readHashParams(): URLSearchParams {
  const hash = window.location.hash;
  const qStart = hash.indexOf('?');
  return new URLSearchParams(qStart >= 0 ? hash.slice(qStart + 1) : '');
}

/** Shell-owned param keys that legacy Tools pages must preserve on share writes. */
export const SHELL_PARAM_KEYS = ['tab', 'sub', 'model', 'budget', 'cache', 'peak', 'tos', 'tool'] as const;

/** Read current shell params (tab/sub/tool + Results filters) for preservation. */
export function readShellParams(): URLSearchParams {
  const all = readHashParams();
  const out = new URLSearchParams();
  for (const k of SHELL_PARAM_KEYS) {
    const v = all.get(k);
    if (v != null) out.set(k, v);
  }
  return out;
}

/** Write/patch hash query params (null removes) without adding history entries. */
function writeHashParams(patch: Record<string, string | number | null>) {
  const params = readHashParams();
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined) params.delete(k);
    else params.set(k, String(v));
  }
  const qs = params.toString();
  const base = window.location.hash.split('?')[0] || '#/';
  const url = new URL(window.location.href);
  url.hash = qs ? `${base}?${qs}` : base;
  window.history.replaceState(null, '', url.toString());
}

/**
 * URL-synced state: reads from the hash query string first, falls back to the
 * last locally persisted value, then to `default`. Writes update the hash
 * query (shareable) and localStorage (restore). Lives under HashRouter
 * invariants — no server-side interpretation needed.
 */
export function useQueryState<T extends string | number | boolean>(
  key: string,
  defaultValue: T
): [T, (v: T) => void] {
  const storageKey = `tm-${key}`;

  const parse = (raw: string | null): T | undefined => {
    if (raw === null || raw === '') return undefined;
    if (typeof defaultValue === 'number') {
      const n = Number(raw);
      return (Number.isFinite(n) ? n : undefined) as T | undefined;
    }
    if (typeof defaultValue === 'boolean') {
      return (raw === 'true' || raw === '1') as T;
    }
    return raw as T;
  };

  const [value, setValue] = useState<T>(() => {
    try {
      const fromUrl = parse(readHashParams().get(key));
      if (fromUrl !== undefined) return fromUrl;
      const stored = localStorage.getItem(storageKey);
      const fromStorage = stored !== null ? parse(stored) : undefined;
      if (fromStorage !== undefined) return fromStorage;
    } catch {
      /* storage/URL unavailable — keep default */
    }
    return defaultValue;
  });

  const update = useCallback(
    (v: T) => {
      setValue(v);
      try {
        writeHashParams({ [key]: v === defaultValue ? null : String(v) });
      } catch {
        /* URL manipulation optional */
      }
      try {
        localStorage.setItem(storageKey, String(v));
      } catch {
        /* storage optional */
      }
    },
    [key, storageKey, defaultValue]
  );

  useEffect(() => {
    const onPop = (): void => {
      const raw = readHashParams().get(key);
      if (raw == null || raw === '') return;
      let next: T | undefined;
      if (typeof defaultValue === 'number') {
        const n = Number(raw);
        next = Number.isFinite(n) ? (n as T) : undefined;
      } else if (typeof defaultValue === 'boolean') {
        next = (raw === 'true' || raw === '1') as T;
      } else {
        next = raw as T;
      }
      if (next !== undefined) setValue(next);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, [key, defaultValue]);

  return [value, update];
}
