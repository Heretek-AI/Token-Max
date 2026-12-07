import { writeFileSync, mkdirSync } from 'node:fs';
import { fetchJson } from './lib/http.js';

async function tryFetch(url: string): Promise<{ ok: boolean; summary: string }> {
  try {
    const j: any = await fetchJson(url);
    const keys = j && typeof j === 'object' ? Object.keys(j).slice(0, 8).join(', ') : String(j);
    const count = Array.isArray(j?.data) ? j.data.length : Array.isArray(j) ? j.length : 'n/a';
    return { ok: true, summary: `keys=[${keys}] dataCount=${count}` };
  } catch (e) {
    return { ok: false, summary: `fetch failed: ${(e as Error).message}` };
  }
}

const lines: string[] = ['# Audit sources cross-check', '', `Generated: ${new Date().toISOString()}`, ''];
for (const [label, url] of [
  ['tokenplans.dev', 'https://api.tokenplans.dev/plans.json'],
  ['llmprice.com', 'https://llmprice.com/assets/pricing-data.json'],
] as const) {
  const r = await tryFetch(url);
  lines.push(`- ${label} (${url}): ${r.ok ? 'OK' : 'WARN'} ${r.summary}`);
  console.log(`${label}: ${r.ok ? 'OK' : 'WARN'} ${r.summary}`);
}
lines.push('', 'Tier-2 manual providers are cross-checked manually; mismatches require human review (no auto-merge).');
mkdirSync('.scratch', { recursive: true });
writeFileSync('.scratch/audit-sources.md', lines.join('\n') + '\n');
console.log('audit written: .scratch/audit-sources.md');
