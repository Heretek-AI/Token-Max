import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ProviderV2Schema, CatalogV2Schema, type ProviderV2, type CatalogV2 } from '../src/lib/schemas.js';

function collectNonFinite(value: unknown, path: string, errors: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) errors.push(path + ': non-finite number');
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((x, i) => collectNonFinite(x, path + '[' + i + ']', errors));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, x] of Object.entries(value as Record<string, unknown>)) collectNonFinite(x, path + '.' + k, errors);
  }
}

function validateWholesale(base: string, discounts: Array<{ discountPct: number; memberInput: number; memberOutput: number; directInput: number; directOutput: number; modelId: string }>, errors: string[]): void {
  for (const d of discounts) {
    if (!(d.discountPct > 0 && d.discountPct <= 95)) errors.push(base + ': discountPct out of (0,95] for ' + d.modelId + ': ' + d.discountPct);
    if (d.memberInput < 0 || d.memberOutput < 0) errors.push(base + ': negative MOAT price ' + d.modelId);
    if (d.directInput < 0 || d.directOutput < 0) errors.push(base + ': negative MOAT direct price ' + d.modelId);
    if (d.memberInput > d.directInput || d.memberOutput > d.directOutput) errors.push(base + ': member price exceeds direct for ' + d.modelId);
  }
}

function validateTier(providerId: string, t: ProviderV2['tiers'][number], errors: string[]): void {
  const base = providerId + '/' + t.name;
  if (t.monthlyPrice != null && t.monthlyPrice < 0) errors.push(base + ': negative monthlyPrice ' + t.monthlyPrice);
  if (t.monthlyCreditsUsd != null && t.monthlyCreditsUsd < 0) errors.push(base + ': negative monthlyCreditsUsd');
  for (const [k, v] of Object.entries(t.modelAllowances)) {
    if (v < 0) errors.push(base + ': negative allowance ' + k + '=' + v);
  }
  const rw = t.rollingWindows;
  if (rw.fiveHourUsd != null && rw.weeklyUsd != null && rw.fiveHourUsd > rw.weeklyUsd) errors.push(base + ': fiveHourUsd > weeklyUsd');
  if (rw.weeklyUsd != null && t.monthlyCreditsUsd != null && rw.weeklyUsd > t.monthlyCreditsUsd) errors.push(base + ': weeklyUsd > monthlyCreditsUsd');
  if (t.annualMonthlyPrice != null && t.annualMonthlyPrice < 0) errors.push(base + ': negative annualMonthlyPrice');
  if (t.dualPools && (t.dualPools.standardUsd < 0 || t.dualPools.premiumUsd < 0)) errors.push(base + ': negative dualPools');
  const fracOk = (f: number | null, label: string): void => {
    if (f != null && (f < 0 || f > 1)) errors.push(base + ': rolling fraction out of [0,1] ' + label + '=' + f);
  };
  fracOk(rw.fiveHourFraction, 'fiveHourFraction');
  fracOk(rw.weeklyFraction, 'weeklyFraction');
  if (rw.fiveHourFraction != null && rw.weeklyFraction != null && rw.fiveHourFraction > rw.weeklyFraction) errors.push(base + ': fiveHourFraction > weeklyFraction');
  if (rw.fiveHourUsd != null && rw.fiveHourUsd < 0) errors.push(base + ': negative fiveHourUsd');
  if (rw.weeklyUsd != null && rw.weeklyUsd < 0) errors.push(base + ': negative weeklyUsd');
  for (const [k, pr] of Object.entries(t.modelPricing ?? {})) {
    if ((pr.input ?? 0) < 0 || (pr.output ?? 0) < 0 || (pr.cacheRead ?? 0) < 0 || (pr.cacheWrite ?? 0) < 0) errors.push(base + ': negative modelPricing ' + k);
  }
  for (const [k, s] of Object.entries(t.peakSchedules ?? {})) {
    if (!(s.multiplier > 0)) errors.push(base + ': peak multiplier must be > 0 for ' + k);
    for (const w of s.utcWindows) {
      if (w.end <= w.start) errors.push(base + ': peak window end<=start for ' + k + ' ' + w.start + '-' + w.end);
    }
  }
  if (t.wholesaleOverlay) validateWholesale(base, t.wholesaleOverlay.discounts, errors);
}

export function collectValidationErrors(providers: ProviderV2[], catalog?: CatalogV2 | null): string[] {
  const errors: string[] = [];
  collectNonFinite(providers, 'providers', errors);
  if (catalog) collectNonFinite(catalog, 'catalog', errors);
  const seenProviders = new Set<string>();
  const todayIso = new Date().toISOString().slice(0, 10);
  for (const p of providers) {
    if (seenProviders.has(p.id)) errors.push('duplicate provider id: ' + p.id);
    seenProviders.add(p.id);
    if (p.lastVerified > todayIso) errors.push(p.id + ': lastVerified in the future (' + p.lastVerified + ')');
    if (!p.tiers.length) errors.push(p.id + ': no tiers');
    for (const t of p.tiers) validateTier(p.id, t, errors);
  }
  if (catalog) {
    const seenModels = new Set<string>();
    for (const m of catalog.models) {
      if (seenModels.has(m.id)) errors.push('duplicate model id: ' + m.id);
      seenModels.add(m.id);
    }
    const catalogIds = new Set(catalog.providers.map((x) => x.id));
    for (const p of providers) if (!catalogIds.has(p.id)) errors.push('provider missing from catalog: ' + p.id);
    for (const p of catalog.providers) if (!seenProviders.has(p.id)) errors.push('catalog provider not in data/providers: ' + p.id);
  }
  if (catalog) {
    for (const m of catalog.models) {
      if ((m.pricing.input ?? 0) < 0 || (m.pricing.output ?? 0) < 0 || (m.pricing.cacheRead ?? 0) < 0 || (m.pricing.cacheWrite ?? 0) < 0) errors.push('model ' + m.id + ': negative pricing');
    }
    for (const b of catalog.benchmarks) {
      if ((b.codingIndex ?? 0) < 0 || (b.intelligenceIndex ?? 0) < 0) errors.push('benchmark ' + b.name + ': negative index');
    }
  }
  return errors;
}

function priceSwing(prev: number, cur: number): number {
  if (prev !== 0) return Math.abs(cur - prev) / prev;
  return cur === 0 ? 0 : Infinity;
}

function modelCount(p: ProviderV2): number {
  return p.tiers.reduce((a, t) => a + (t.models?.length ?? 0), 0);
}

function diffProvider(p: ProviderV2, prev: ProviderV2, errors: string[], rows: string[]): number {
  let changed = 0;
  const prevCount = modelCount(prev);
  const curCount = modelCount(p);
  if (prevCount > 0 && curCount > 0 && curCount < prevCount * 0.6) {
    errors.push(p.id + ': model count drop >40% (' + prevCount + ' -> ' + curCount + ')');
  }
  const prevTier = new Map(prev.tiers.map((t) => [t.name, t]));
  for (const t of p.tiers) {
    const pt = prevTier.get(t.name);
    if (!pt) continue;
    changed += diffTierPrices(p.id, pt, t, errors, rows);
  }
  return changed;
}

function diffTierPrices(providerId: string, pt: ProviderV2['tiers'][number], t: ProviderV2['tiers'][number], errors: string[], rows: string[]): number {
  let changed = 0;
  if (pt.monthlyPrice != null && t.monthlyPrice != null && pt.monthlyPrice >= 0) {
    if (priceSwing(pt.monthlyPrice, t.monthlyPrice) > 0.3) {
      errors.push(providerId + '/' + t.name + ': price swing >30% (' + pt.monthlyPrice + ' -> ' + t.monthlyPrice + ')');
      rows.push('| ' + providerId + ' | ' + t.name + ' | monthlyPrice | ' + pt.monthlyPrice + ' | ' + t.monthlyPrice + ' |');
      changed++;
    } else if (pt.monthlyPrice !== t.monthlyPrice) {
      rows.push('| ' + providerId + ' | ' + t.name + ' | monthlyPrice | ' + pt.monthlyPrice + ' | ' + t.monthlyPrice + ' |');
      changed++;
    }
  }
  if (pt.monthlyCreditsUsd != null && t.monthlyCreditsUsd != null && pt.monthlyCreditsUsd > 0) {
    const swing = Math.abs(t.monthlyCreditsUsd - pt.monthlyCreditsUsd) / pt.monthlyCreditsUsd;
    if (swing > 0.3) {
      errors.push(providerId + '/' + t.name + ': credits swing >30% (' + pt.monthlyCreditsUsd + ' -> ' + t.monthlyCreditsUsd + ')');
      rows.push('| ' + providerId + ' | ' + t.name + ' | monthlyCreditsUsd | ' + pt.monthlyCreditsUsd + ' | ' + t.monthlyCreditsUsd + ' |');
      changed++;
    }
  }
  return changed;
}

export function diffAgainstPrevious(current: ProviderV2[], previous: ProviderV2[]): { errors: string[]; rows: string[] } {
  const errors: string[] = [];
  const rows: string[] = ['| Provider | Tier | Field | Previous | Current |', '| --- | --- | --- | --- | --- |'];
  const prevById = new Map(previous.map((p) => [p.id, p]));
  let changed = 0;
  for (const p of current) {
    const prev = prevById.get(p.id);
    if (!prev) { rows.push('| ' + p.id + ' | (new provider) | - | - | present |'); continue; }
    changed += diffProvider(p, prev, errors, rows);
  }
  const currentIds = new Set(current.map((x) => x.id));
  for (const prev of previous) {
    if (!currentIds.has(prev.id)) {
      errors.push(prev.id + ': provider deleted vs HEAD');
      rows.push('| ' + prev.id + ' | (deleted) | - | present | gone |');
      changed++;
    }
  }
  if (!changed && !errors.length) rows.push('| - | (no changes vs HEAD) | - | - | - |');
  return { errors, rows };
}

function formatIssues(issues: Array<{ path: Array<PropertyKey>; message: string }>): string {
  return issues.map((x) => x.path.join('.') + ': ' + x.message).join('; ');
}

export function validateProviderList(rawList: unknown[]): string[] {
  const errors: string[] = [];
  rawList.forEach((raw, i) => {
    const r = ProviderV2Schema.safeParse(raw);
    if (!r.success) errors.push('provider[' + i + ']: ' + formatIssues(r.error.issues));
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
    if (!parsed.success) errors.push('catalog: ' + formatIssues(parsed.error.issues));
    else catalog = parsed.data;
  } else {
    errors.push('catalog: public/data/catalog.json missing (run build-data)');
  }

  errors.push(...collectValidationErrors(providers, catalog));

  // Diff vs HEAD
  let prevProviders: ProviderV2[] = [];
  let diffRows: string[] = ['| Provider | Tier | Field | Previous | Current |', '| --- | --- | --- | --- | --- |', '| - | (no previous catalog in git) | - | - | - |'];
  try {
    const gitBin = existsSync('/usr/bin/git') ? '/usr/bin/git' : 'git';
    const prevCatText = execFileSync(gitBin, ['show', 'HEAD:public/data/catalog.json'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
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
