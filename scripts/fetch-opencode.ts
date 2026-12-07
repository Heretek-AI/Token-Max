import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { fetchJson, todayUtc } from './lib/http.js';
import { extractPeakSchedules, goTextPricing, isFreeGoModel, slugifyModel } from './lib/parsers.js';
import { ProviderV2Schema, type ProviderV2, type PlanTierV2, type FreeModelRule, type PeakSchedule } from '../src/lib/schemas.js';

const raw: any = await fetchJson('https://opencode.ai/inference/go/v1/models');
const data: any[] = Array.isArray(raw?.data) ? raw.data : [];

// Preserve ToS/stacking metadata from legacy file if present
let meta: any = {};
for (const p of ['data/coding-plans/opencode.json', 'data/providers/opencode.json']) {
  if (existsSync(p)) { try { meta = JSON.parse(readFileSync(p, 'utf8')); break; } catch { /* ignore */ } }
}

const chatModels = data.filter((m) => m.type === 'chat' || !m.type);
const paid = chatModels.filter((m) => !isFreeGoModel(m));
const freeModelsRaw = chatModels.filter((m) => isFreeGoModel(m));

const freeModels: FreeModelRule[] = freeModelsRaw.map((m) => ({
  modelId: String(m.id),
  modelName: String(m.name ?? m.id),
  dailyRequestCap: null,
  training: Boolean(m.go?.training),
  zdr: Boolean(m.go?.zdr),
  temporary: true,
}));

function allowances(key: string): Record<string, number> {
  const rec: Record<string, number> = {};
  for (const m of paid) {
    const v = m.go?.monthly_usage?.[key];
    if (typeof v === 'number') rec[slugifyModel(String(m.name ?? m.id))] = v;
  }
  return rec;
}
function modelNames(key: string): string[] {
  return paid.filter((m) => typeof m.go?.monthly_usage?.[key] === 'number').map((m) => String(m.name ?? m.id));
}
function peakSchedules(): Record<string, PeakSchedule> {
  const rec: Record<string, PeakSchedule> = {};
  for (const m of paid) {
    const scheds = extractPeakSchedules(m);
    if (scheds.length) rec[slugifyModel(String(m.name ?? m.id))] = scheds[0];
  }
  return rec;
}
function modelPricing(): Record<string, { input: number; output: number; cacheRead: number | null; cacheWrite: number | null }> {
  const rec: Record<string, { input: number; output: number; cacheRead: number | null; cacheWrite: number | null }> = {};
  for (const m of [...paid, ...freeModelsRaw]) {
    const p = goTextPricing(m);
    if (p) rec[slugifyModel(String(m.name ?? m.id))] = p;
  }
  return rec;
}

const peaks = peakSchedules();
const pricing = modelPricing();
const rolling = { fiveHourFraction: 0.2, fiveHourUsd: null as number | null, weeklyFraction: 0.5, weeklyUsd: null as number | null, resetMode: 'rolling-from-first-use' as const, paygOverflowExempt: true };
const noRoll = { fiveHourFraction: null as number | null, fiveHourUsd: null as number | null, weeklyFraction: null as number | null, weeklyUsd: null as number | null, resetMode: 'none' as const, paygOverflowExempt: true };

const tiers: PlanTierV2[] = [
  {
    name: 'OpenSource CLI', monthlyPrice: 0, poolArchitecture: 'free-stealth', monthlyCreditsUsd: null,
    modelAllowances: {}, rollingWindows: noRoll, freeModels: [], models: ['BYOK any provider'],
    notes: 'Free open-source agent; BYOK to any provider (preserved from legacy data).',
  },
  {
    name: 'Go', monthlyPrice: 10, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null,
    modelAllowances: allowances('go'), rollingWindows: rolling, freeModels, models: modelNames('go'),
    peakSchedules: peaks, modelPricing: pricing,
    notes: 'One shared proportional meter: sum(listCost_i / allowance_i) <= 1. Per-model monthly dollar allowances live-synced from opencode.ai Go API.',
  },
  {
    name: 'Go Plus', monthlyPrice: 40, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null,
    modelAllowances: allowances('go-plus'), rollingWindows: rolling, freeModels, models: modelNames('go-plus'),
    peakSchedules: peaks, modelPricing: pricing,
    notes: 'Go Plus shared proportional allowances (go-plus key).',
  },
  {
    name: 'Go Teams', monthlyPrice: 20, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null,
    modelAllowances: allowances('go-teams'), rollingWindows: rolling, freeModels, models: modelNames('go-teams'),
    peakSchedules: peaks, modelPricing: pricing,
    notes: 'Per-seat price $20.',
  },
  {
    name: 'Zen PAYG', monthlyPrice: 0, poolArchitecture: 'payg', monthlyCreditsUsd: null,
    modelAllowances: {}, rollingWindows: noRoll, freeModels, models: paid.map((m) => String(m.name ?? m.id)),
    peakSchedules: peaks, modelPricing: pricing,
    notes: 'Pay-as-you-go at list prices; $0 base.',
  },
];

const provider: ProviderV2 = ProviderV2Schema.parse({
  id: 'opencode',
  name: meta.name ?? 'OpenCode',
  category: meta.category ?? 'coding-router',
  url: meta.url ?? 'https://opencode.ai/go',
  sourceUrls: ['https://opencode.ai/inference/go/v1/models', 'https://opencode.ai/go'],
  syncMode: 'api',
  lastVerified: todayUtc(),
  stackingPolicy: meta.stackingPolicy ?? 'unknown',
  stackingPolicyNote: meta.stackingPolicyNote,
  dataTraining: typeof meta.dataTraining === 'string' ? meta.dataTraining : 'Per-model go.training / go.zdr flags from live API; free contributor models train on data.',
  ipIndemnity: meta.ipIndemnity ?? false,
  gotchas: Array.isArray(meta.gotchas) ? meta.gotchas : [],
  tosHighlights: Array.isArray(meta.tosHighlights) ? meta.tosHighlights : Array.isArray(meta.gotchas) ? [] : [],
  tiers,
});

mkdirSync('data/providers', { recursive: true });
writeFileSync('data/providers/opencode.json', JSON.stringify(provider, null, 2) + '\n');
console.log(`opencode paid=${paid.length} free=${freeModels.length} tiers=${tiers.length}`);
