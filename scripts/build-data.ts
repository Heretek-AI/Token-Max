import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ProviderV2Schema, CatalogV2Schema, type ProviderV2, type NormalizedModelV2, type BenchmarkEntryV2, type CatalogV2 } from '../src/lib/schemas.js';
import { normalizeOpenRouter } from './lib/parsers.js';

function readJson(p: string): any { return JSON.parse(readFileSync(p, 'utf8')); }

function stripEffortSuffix(s: string): string {
  const open = s.lastIndexOf(' (');
  if (open > 0 && s.endsWith(')')) return s.slice(0, open);
  return s;
}

function normalizeStr(s: string): string {
  return stripEffortSuffix(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

const EFFORT_RANK: Record<string, number> = { low: 1, medium: 2, high: 3, max: 4, xhigh: 5 };

export function effortRank(name: string): number {
  const lower = name.toLowerCase();
  let best = 0;
  for (const [level, rank] of Object.entries(EFFORT_RANK)) {
    if (lower.includes('(' + level + ')') || lower.includes(level + ' effort')) best = Math.max(best, rank);
  }
  if (lower.includes('max effort')) best = Math.max(best, 4);
  return best;
}

function preferBenchmark(existing: BenchmarkEntryV2 | undefined, candidate: BenchmarkEntryV2): BenchmarkEntryV2 {
  if (!existing) return candidate;
  const eRank = effortRank(existing.name);
  const cRank = effortRank(candidate.name);
  if (cRank !== eRank) return cRank > eRank ? candidate : existing;
  const eCoding = existing.codingIndex ?? -1;
  const cCoding = candidate.codingIndex ?? -1;
  return cCoding > eCoding ? candidate : existing;
}

function legacyModelsToV2(raw: any[]): NormalizedModelV2[] {
  return raw.map((m) => ({
    id: String(m.id ?? ''),
    name: String(m.name ?? m.id ?? ''),
    provider: m.provider ?? null,
    contextLength: m.contextWindow ?? null,
    maxOutput: m.maxOutput ?? null,
    openWeights: null,
    pricing: {
      input: typeof m.pricing?.input === 'number' ? (m.pricing.input < 0 ? null : m.pricing.input) : 0,
      output: typeof m.pricing?.output === 'number' ? (m.pricing.output < 0 ? null : m.pricing.output) : 0,
      cacheRead: m.pricing?.cachedInput ?? null,
      cacheWrite: m.pricing?.cachedInputWrite ?? null,
    },
    codingIndex: m.benchmarks?.codingIndex ?? null,
    intelligenceIndex: m.benchmarks?.intelligenceIndex ?? null,
  } as NormalizedModelV2));
}

function legacyBenchmarksToV2(raw: any[]): BenchmarkEntryV2[] {
  return raw.map((b) => ({
    modelId: b.slug ?? null,
    name: String(b.name ?? ''),
    codingIndex: b.evaluations?.codingIndex ?? b.codingIndex ?? null,
    intelligenceIndex: b.evaluations?.intelligenceIndex ?? b.intelligenceIndex ?? null,
    agenticIndex: b.evaluations?.agenticIndex ?? null,
    valueScore: b.valueScore ?? null,
  } as BenchmarkEntryV2));
}

function loadModels(): { models: NormalizedModelV2[]; source: string; count: number } {
  if (existsSync('.scratch/openrouter-normalized.json')) {
    const m = readJson('.scratch/openrouter-normalized.json') as NormalizedModelV2[];
    return { models: m, source: 'openrouter-live', count: m.length };
  }
  if (existsSync('.scratch/openrouter-raw.json')) {
    const m = normalizeOpenRouter(readJson('.scratch/openrouter-raw.json'));
    return { models: m, source: 'openrouter-live-raw', count: m.length };
  }
  if (existsSync('public/data/models.json')) {
    const m = legacyModelsToV2(readJson('public/data/models.json'));
    return { models: m, source: 'legacy-fallback', count: m.length };
  }
  return { models: [], source: 'none', count: 0 };
}

function loadBenchmarks(): { benchmarks: BenchmarkEntryV2[]; source: string } {
  if (existsSync('.scratch/benchmarks-raw.json')) {
    const raw = readJson('.scratch/benchmarks-raw.json');
    // Raw AA shape unknown without key; map defensively
    const arr: any[] = Array.isArray(raw) ? raw : [];
    const mapped: BenchmarkEntryV2[] = arr.map((b) => ({
      modelId: b.slug ?? b.id ?? null,
      name: String(b.name ?? b.slug ?? ''),
      codingIndex: b.evaluations?.codingIndex ?? b.codingIndex ?? null,
      intelligenceIndex: b.evaluations?.intelligenceIndex ?? b.intelligenceIndex ?? null,
      agenticIndex: b.evaluations?.agenticIndex ?? null,
      valueScore: b.valueScore ?? null,
    }));
    if (mapped.length) return { benchmarks: mapped, source: 'aa-live' };
  }
  if (existsSync('public/data/benchmarks.json')) {
    return { benchmarks: legacyBenchmarksToV2(readJson('public/data/benchmarks.json')), source: 'legacy-fallback' };
  }
  return { benchmarks: [], source: 'none' };
}

// Providers
const providerFiles = readdirSync('data/providers').filter((f) => f.endsWith('.json')).sort();
const providers: ProviderV2[] = providerFiles.map((f) => ProviderV2Schema.parse(readJson(join('data/providers', f))));
console.log(`providers: ${providers.length}`);

// Aliases
const aliases: Record<string, string> = existsSync('data/overrides/benchmark-aliases.json')
  ? (() => { const a = readJson('data/overrides/benchmark-aliases.json'); delete a._comment; return a as Record<string, string>; })()
  : {};

const { models, source: modelSource } = loadModels();
const { benchmarks, source: benchSource } = loadBenchmarks();

// Match benchmarks: alias first, then normalized name
const benchByName = new Map<string, BenchmarkEntryV2>();
for (const b of benchmarks) {
  const key = normalizeStr(b.name);
  benchByName.set(key, preferBenchmark(benchByName.get(key), b));
}
const benchByExact = new Map<string, BenchmarkEntryV2>();
for (const b of benchmarks) benchByExact.set(b.name, b);

let matched = 0;
const unmatched: string[] = [];
for (const m of models) {
  let hit: BenchmarkEntryV2 | undefined;
  const alias = aliases[m.id];
  if (alias) hit = benchByExact.get(alias) ?? benchByName.get(normalizeStr(alias));
  if (!hit) {
    const baseName = m.name.replace(/^[^:]+:\s*/, '');
    hit = benchByName.get(normalizeStr(baseName)) ?? benchByName.get(normalizeStr(m.name)) ?? benchByName.get(normalizeStr(m.id.split('/').pop() ?? ''));
  }
  if (hit) {
    m.codingIndex ??= hit.codingIndex;
    m.intelligenceIndex ??= hit.intelligenceIndex;
  }
  if (m.codingIndex != null || m.intelligenceIndex != null) matched++;
  else unmatched.push(m.id);
}
console.log(`benchmark matched: ${matched}/${models.length}; unmatched(no benchmark): ${unmatched.length}`);
if (unmatched.length) console.log(`unmatched frontier sample: ${unmatched.slice(0, 10).join(', ')}`);

const now = new Date().toISOString();
let benchStatus: 'ok' | 'stale' | 'skipped' = 'skipped';
if (benchSource === 'aa-live' || process.env.AA_API_KEY) benchStatus = 'ok';

function sourceUpdatedAt(candidates: string[]): string {
  let latest = 0;
  for (const c of candidates) {
    if (existsSync(c)) latest = Math.max(latest, statSync(c).mtimeMs);
  }
  return latest > 0 ? new Date(latest).toISOString() : now;
}

const providersUpdatedAt = providers.reduce((latest, p) => (p.lastVerified > latest ? p.lastVerified : latest), '');
const providersStamp = providersUpdatedAt ? providersUpdatedAt + 'T00:00:00.000Z' : now;
const modelsStamp = sourceUpdatedAt(['.scratch/openrouter-normalized.json', '.scratch/openrouter-raw.json', 'public/data/models.json']);
const benchmarksStamp = sourceUpdatedAt(['.scratch/benchmarks-raw.json', 'public/data/benchmarks.json']);
const catalog: CatalogV2 = CatalogV2Schema.parse({
  schemaVersion: 2,
  generatedAt: now,
  sources: {
    providers: { status: 'ok', updatedAt: providersStamp, itemCount: providers.length },
    openrouter: { status: modelSource.startsWith('openrouter') ? 'ok' : 'stale', updatedAt: modelsStamp, itemCount: models.length },
    benchmarks: { status: benchStatus, updatedAt: benchmarksStamp, itemCount: benchmarks.length },
  },
  providers,
  models,
  benchmarks,
});

mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/catalog.json', JSON.stringify(catalog, null, 2) + '\n');
writeFileSync('public/data/plans.json', JSON.stringify(providers, null, 2) + '\n');
writeFileSync('public/data/models.json', JSON.stringify(models, null, 2) + '\n');
writeFileSync('public/data/benchmarks.json', JSON.stringify(benchmarks, null, 2) + '\n');
writeFileSync('public/data/last-updated.json', JSON.stringify({ generatedAt: now, timestamp: now, sources: catalog.sources }, null, 2) + '\n');
console.log(`catalog written: providers=${providers.length} models=${models.length} benchmarks=${benchmarks.length}`);
