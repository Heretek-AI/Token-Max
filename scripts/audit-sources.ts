import { writeFileSync, mkdirSync } from 'node:fs';
import { fetchJson } from './lib/http.js';

function dataCount(j: any): number | string {
  if (Array.isArray(j?.data)) return j.data.length;
  if (Array.isArray(j)) return j.length;
  return 'n/a';
}

async function tryFetch(url: string): Promise<{ ok: boolean; summary: string }> {
  try {
    const j: any = await fetchJson(url);
    const keys = j && typeof j === 'object' ? Object.keys(j).slice(0, 8).join(', ') : String(j);
    const count = dataCount(j);
    return { ok: true, summary: `keys=[${keys}] dataCount=${count}` };
  } catch (e) {
    return { ok: false, summary: `fetch failed: ${(e as Error).message}` };
  }
}

const lines: string[] = ['# Audit sources cross-check', '', `Generated: ${new Date().toISOString()}`, ''];
const targets = [
  ['tokenplans.dev', 'https://api.tokenplans.dev/plans.json'],
  ['llmprice.com', 'https://llmprice.com/assets/pricing-data.json'],
] as const;
const results = await Promise.all(targets.map(async ([label, url]) => {
  const r = await tryFetch(url);
  return { label, url, ok: r.ok, summary: r.summary };
}));
for (const r of results) {
  const status = r.ok ? 'OK' : 'WARN';
  lines.push('- ' + r.label + ' (' + r.url + '): ' + status + ' ' + r.summary);
  console.log(r.label + ': ' + status + ' ' + r.summary);
}
lines.push('', 'Tier-2 manual providers are cross-checked manually; mismatches require human review (no auto-merge).');
mkdirSync('.scratch', { recursive: true });
writeFileSync('.scratch/audit-sources.md', lines.join('\n') + '\n');
console.log('audit written: .scratch/audit-sources.md');
