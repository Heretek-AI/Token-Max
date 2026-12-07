import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ProviderV2Schema, CatalogV2Schema, type ProviderV2, type CatalogV2 } from '../src/lib/schemas.js';

export function collectValidationErrors(providers: ProviderV2[], catalog?: CatalogV2 | null): string[] {
  const errors: string[] = [];
  const checkNum = (v: unknown, path: string) => {
    if (typeof v === 'number' && !Number.isFinite(v)) errors.push(`${path}: non-finite number`);
  };
  const walk = (v: unknown, path: string) => {
    if (typeof v === 'number') checkNum(v, path);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, `${path}.${k}`);
  };
  walk(providers, 'providers');
  if (catalog) walk(catalog, 'catalog');

  for (const p of providers) {
    for (const t of p.tiers) {
      const base = `${p.id}/${t.name}`;
      if (t.monthlyPrice != null && t.monthlyPrice < 0) errors.push(`${base}: negative monthlyPrice ${t.monthlyPrice}`);
      if (t.monthlyCreditsUsd != null && t.monthlyCreditsUsd < 0) errors.push(`${base}: negative monthlyCreditsUsd`);
      for (const [k, v] of Object.entries(t.modelAllowances)) {
        if (v < 0) errors.push(`${base}: negative allowance ${k}=${v}`);
      }
      const rw = t.rollingWindows;
      if (rw.fiveHourUsd != null && rw.weeklyUsd != null && rw.fiveHourUsd > rw.weeklyUsd) errors.push(`${base}: fiveHourUsd > weeklyUsd`);
      if (rw.weeklyUsd != null && t.monthlyCreditsUsd != null && rw.weeklyUsd > t.monthlyCreditsUsd) errors.push(`${base}: weeklyUsd > monthlyCreditsUsd`);
      if (t.wholesaleOverlay) {
        for (const d of t.wholesaleOverlay.discounts) {
          if (!(d.discountPct > 0 && d.discountPct <= 95)) errors.push(`${base}: discountPct out of (0,95] for ${d.modelId}: ${d.discountPct}`);
          if (d.memberInput < 0 || d.memberOutput < 0) errors.push(`${base}: negative MOAT price ${d.modelId}`);
        }
      }
    }
  }
  if (catalog) {
    for (const m of catalog.models) {
      if (m.pricing.input < 0 || m.pricing.output < 0) errors.push(`model ${m.id}: negative pricing`);
    }
  }
  return errors;
}

export function diffAgainstPrevious(current: ProviderV2[], previous: ProviderV2[]): { errors: string[]; rows: string[] } {
  const errors: string[] = [];
  const rows: string[] = ['| Provider | Tier | Field | Previous | Current |', '| --- | --- | --- | --- | --- |'];
  const prevById = new Map(previous.map((p) => [p.id, p]));
  let changed = 0;
  for (const p of current) {
    const prev = prevById.get(p.id);
    if (!prev) { rows.push(`| ${p.id} | (new provider) | - | - | present |`); continue; }
    const prevModelCount = prev.tiers.reduce((a, t) => a + (t.models?.length ?? 0), 0);
    const curModelCount = p.tiers.reduce((a, t) => a + (t.models?.length ?? 0), 0);
    if (prevModelCount > 0 && curModelCount > 0 && curModelCount < prevModelCount * 0.6) {
      errors.push(`${p.id}: model count drop >40% (${prevModelCount} -> ${curModelCount})`);
    }
    const prevTier = new Map(prev.tiers.map((t) => [t.name, t]));
    for (const t of p.tiers) {
      const pt = prevTier.get(t.name);
      if (!pt) continue;
      if (pt.monthlyPrice != null && t.monthlyPrice != null && pt.monthlyPrice >= 0) {
        const swing = pt.monthlyPrice === 0 ? (t.monthlyPrice === 0 ? 0 : Infinity) : Math.abs(t.monthlyPrice - pt.monthlyPrice) / pt.monthlyPrice;
        if (swing > 0.3) {
          errors.push(`${p.id}/${t.name}: price swing >30% (${pt.monthlyPrice} -> ${t.monthlyPrice})`);
          rows.push(`| ${p.id} | ${t.name} | monthlyPrice | ${pt.monthlyPrice} | ${t.monthlyPrice} |`); changed++;
        } else if (pt.monthlyPrice !== t.monthlyPrice) {
          rows.push(`| ${p.id} | ${t.name} | monthlyPrice | ${pt.monthlyPrice} | ${t.monthlyPrice} |`); changed++;
        }
      }
      if (pt.monthlyCreditsUsd != null && t.monthlyCreditsUsd != null && pt.monthlyCreditsUsd > 0) {
        const swing = Math.abs(t.monthlyCreditsUsd - pt.monthlyCreditsUsd) / pt.monthlyCreditsUsd;
        if (swing > 0.3) {
          errors.push(`${p.id}/${t.name}: credits swing >30% (${pt.monthlyCreditsUsd} -> ${t.monthlyCreditsUsd})`);
          rows.push(`| ${p.id} | ${t.name} | monthlyCreditsUsd | ${pt.monthlyCreditsUsd} | ${t.monthlyCreditsUsd} |`); changed++;
        }
      }
    }
  }
  if (!changed && !errors.length) rows.push('| - | (no changes vs HEAD) | - | - | - |');
  return { errors, rows };
}

export function validateProviderList(rawList: unknown[]): string[] {
  const errors: string[] = [];
  rawList.forEach((raw, i) => {
    const r = ProviderV2Schema.safeParse(raw);
    if (!r.success) errors.push(`provider[${i}]: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
  });
  return errors;
}

function main() {
  const errors: string[] = [];
  const providerFiles = readdirSync('data/providers').filter((f) => f.endsWith('.json')).sort();
  const rawProviders = providerFiles.map((f) => JSON.parse(readFileSync(join('data/providers', f), 'utf8')));
  errors.push(...validateProviderList(rawProviders));
  const providers = rawProviders.flatMap((r) => { const p = ProviderV2Schema.safeParse(r); return p.success ? [p.data] : []; });

  let catalog: CatalogV2 | null = null;
  if (existsSync('public/data/catalog.json')) {
    const rawCat = JSON.parse(readFileSync('public/data/catalog.json', 'utf8'));
    const parsed = CatalogV2Schema.safeParse(rawCat);
    if (!parsed.success) errors.push(`catalog: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
    else catalog = parsed.data;
  } else {
    errors.push('catalog: public/data/catalog.json missing (run build-data)');
  }

  errors.push(...collectValidationErrors(providers, catalog));

  // Diff vs HEAD
  let prevProviders: ProviderV2[] = [];
  let diffRows: string[] = ['| Provider | Tier | Field | Previous | Current |', '| --- | --- | --- | --- | --- |', '| - | (no previous catalog in git) | - | - | - |'];
  try {
    const prevCatText = execFileSync('git', ['show', 'HEAD:public/data/catalog.json'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
    const prevCat = JSON.parse(prevCatText);
    const parsedPrev = CatalogV2Schema.safeParse(prevCat);
    if (parsedPrev.success) {
      prevProviders = parsedPrev.data.providers;
      const diff = diffAgainstPrevious(providers, prevProviders);
      diffRows = diff.rows;
      if (process.env.ALLOW_LARGE_DIFF !== '1') errors.push(...diff.errors);
      else if (diff.errors.length) console.warn(`ALLOW_LARGE_DIFF=1 bypassing: ${diff.errors.join('; ')}`);
    }
  } catch { /* no previous catalog — first build */ }

  mkdirSync('.scratch', { recursive: true });
  const md = `# Data diff vs HEAD\n\nGenerated: ${new Date().toISOString()}\n\n${diffRows.join('\n')}\n`;
  writeFileSync('.scratch/diff-summary.md', md);

  if (errors.length) {
    console.error('VALIDATION FAILED:');
    for (const e of errors) console.error(` - ${e}`);
    process.exit(1);
  }
  console.log(`VALIDATION OK: ${providers.length} providers, ${catalog?.models.length ?? 0} models`);
  console.log(`diff summary: .scratch/diff-summary.md`);
}

// Only run as CLI
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
