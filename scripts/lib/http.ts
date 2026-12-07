export const USER_AGENT = 'Token-Max-Pipeline/2.0 (+https://github.com/Heretek-AI/Token-Max)';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchTextAttempt(url: string, timeoutMs: number, retries: number, attempt: number): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await sleep(500 * 2 ** attempt);
      return fetchTextAttempt(url, timeoutMs, retries, attempt + 1);
    }
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    return await res.text();
  } catch (e) {
    if (attempt >= retries) throw e instanceof Error ? e : new Error(String(e));
    await sleep(500 * 2 ** attempt);
    return fetchTextAttempt(url, timeoutMs, retries, attempt + 1);
  }
}

export async function fetchText(url: string, opts: { timeoutMs?: number; retries?: number } = {}): Promise<string> {
  return fetchTextAttempt(url, opts.timeoutMs ?? 15000, opts.retries ?? 2, 0);
}

export async function fetchJson<T = unknown>(url: string, opts: { timeoutMs?: number; retries?: number } = {}): Promise<T> {
  const text = await fetchText(url, opts);
  return JSON.parse(text) as T;
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
