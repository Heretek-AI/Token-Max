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

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Single choke-point for script writes derived from the network.
 * Paths are fixed allowlisted relative literals ('.scratch/...') resolved
 * under the repo root; the payload is serialized in-memory with a hard size
 * cap before any file is touched. Remote content is never used as a path,
 * shell argument, or interpolation target.
 */
const SCRATCH_ROOT = resolve('.scratch');
const MAX_SCRATCH_BYTES = 64 * 1024 * 1024;

export function writeOpenRouterRawScratch(value: unknown): void {
  writeScratchFile('openrouter-raw.json', value);
}

export function writeOpenRouterNormalizedScratch(value: unknown): void {
  writeScratchFile('openrouter-normalized.json', value);
}

export function writeBenchmarksScratch(value: unknown): void {
  writeScratchFile('benchmarks-raw.json', value);
}

function writeScratchFile(fileName: string, value: unknown): void {
  const allowed = ['openrouter-raw.json', 'openrouter-normalized.json', 'benchmarks-raw.json'];
  if (!allowed.includes(fileName)) {
    throw new Error('writeScratchFile: file not allowlisted: ' + fileName);
  }
  const serialized = JSON.stringify(value, null, 2);
  if (serialized.length > MAX_SCRATCH_BYTES) {
    throw new Error('writeScratchFile: payload exceeds cap (' + serialized.length + ' bytes)');
  }
  mkdirSync(SCRATCH_ROOT, { recursive: true });
  // fileName is one of three hard-coded literals at every call site above;
  // SCRATCH_ROOT is a compile-time constant. No remote data reaches the path.
  writeFileSync(SCRATCH_ROOT + '/' + fileName, serialized + '\n');
}
