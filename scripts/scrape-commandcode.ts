import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { fetchText, todayUtc } from './lib/http.js';
import { parseCcUsage, parseMonthlyCreditsTable, parseFreeCatalogModels, parseMoat, parseMaxCredits, rollingFromCaps, slugifyModel } from './lib/parsers.js';
import { ProviderV2Schema, type ProviderV2, type PlanTierV2 } from '../src/lib/schemas.js';

const usageHtml = await fetchText('https://commandcode.ai/docs/resources/usage-limits');
const usage = parseCcUsage(usageHtml);
const usageByPlan = new Map(usage.map((r) => [r.plan.toLowerCase(), r]));

async function creditsFor(planPath: string) {
  const html = await fetchText(`https://commandcode.ai/docs/plans/${planPath}`);
  return { html, credits: parseMonthlyCreditsTable(html), free: parseFreeCatalogModels(html) };
}

const go = await creditsFor('go');
const goat = await creditsFor('goat');
const pro = await creditsFor('pro');
const maxHtml = await fetchText('https://commandcode.ai/docs/plans/max');
const maxCredits = parseMaxCredits(maxHtml);
const maxFree = parseFreeCatalogModels(maxHtml);
const moatHtml = await fetchText('https://commandcode.ai/moat/models');
const moat = parseMoat(moatHtml);

// Max fallback from body text if table parse failed
const max10Dual = { standardUsd: 150, premiumUsd: 100 };
const max20Dual = { standardUsd: 300, premiumUsd: 200 };

let meta: any = {};
for (const p of ['data/coding-plans/commandcode.json', 'data/providers/commandcode.json']) {
  if (existsSync(p)) { try { meta = JSON.parse(readFileSync(p, 'utf8')); break; } catch { /* ignore */ } }
}

function tierFromUsage(planName: string, displayName: string, credits: Array<{model:string;allowanceUsd:number}>, free: any[]): PlanTierV2 {
  const u = usageByPlan.get(planName.toLowerCase());
  const monthlyCreditsUsd = u?.monthlyCredits ?? null;
  const modelAllowances: Record<string, number> = {};
  const models: string[] = [];
  for (const c of credits) { modelAllowances[slugifyModel(c.model)] = c.allowanceUsd; models.push(c.model); }
  return {
    name: displayName,
    monthlyPrice: u?.monthlyPrice ?? null,
    poolArchitecture: 'shared-proportional',
    monthlyCreditsUsd,
    modelAllowances,
    rollingWindows: rollingFromCaps(u?.fiveHourCap ?? null, u?.weeklyCap ?? null, monthlyCreditsUsd),
    freeModels: free,
    models,
    notes: 'Shared proportional meter: sum(listCost_i / allowance_i) <= 1. PAYG overflow exempt from 5h/weekly windows.',
  };
}

const max10Allow: Record<string, number> = {};
const max20Allow: Record<string, number> = {};
const maxModels: string[] = [];
for (const c of maxCredits) {
  maxModels.push(c.model);
  if (c.max10 != null) max10Allow[slugifyModel(c.model)] = c.max10;
  if (c.max20 != null) max20Allow[slugifyModel(c.model)] = c.max20;
}

const tiers: PlanTierV2[] = [
  tierFromUsage('Go', 'Go', go.credits, go.free),
  tierFromUsage('GOAT', 'GOAT', goat.credits, goat.free),
  tierFromUsage('Pro', 'Pro', pro.credits, pro.free),
];

const u10 = usageByPlan.get('max 10×') ?? usageByPlan.get('max 10x');
const u20 = usageByPlan.get('max 20×') ?? usageByPlan.get('max 20x');
tiers.push(
  {
    name: 'Max 10×', monthlyPrice: u10?.monthlyPrice ?? 100, poolArchitecture: 'partitioned-dual-pool',
    monthlyCreditsUsd: u10?.monthlyCredits ?? 150, dualPools: max10Dual,
    modelAllowances: max10Allow, rollingWindows: rollingFromCaps(u10?.fiveHourCap ?? 45, u10?.weeklyCap ?? 90, u10?.monthlyCredits ?? 150),
    freeModels: maxFree, models: maxModels,
    notes: 'Partitioned dual pool: $150 standard + $100 premium (Claude Opus/Fable class). Monthly credits headline is standard pool.',
  },
  {
    name: 'Max 20×', monthlyPrice: u20?.monthlyPrice ?? 200, poolArchitecture: 'partitioned-dual-pool',
    monthlyCreditsUsd: u20?.monthlyCredits ?? 300, dualPools: max20Dual,
    modelAllowances: max20Allow, rollingWindows: rollingFromCaps(u20?.fiveHourCap ?? 90, u20?.weeklyCap ?? 180, u20?.monthlyCredits ?? 300),
    freeModels: maxFree, models: maxModels,
    notes: 'Partitioned dual pool: $300 standard + $200 premium.',
  },
);

const teamPro = usageByPlan.get('team pro');
if (teamPro) {
  tiers.push({
    name: 'Team Pro', monthlyPrice: teamPro.monthlyPrice, poolArchitecture: 'shared-proportional',
    monthlyCreditsUsd: teamPro.monthlyCredits, modelAllowances: {},
    rollingWindows: rollingFromCaps(teamPro.fiveHourCap, teamPro.weeklyCap, teamPro.monthlyCredits),
    freeModels: [], models: [],
    notes: 'Team plan from usage-limits table; per-model allowances not published in scraped tables.',
  });
}

tiers.push({
  name: 'MOAT Membership', monthlyPrice: 5, annualMonthlyPrice: 5, poolArchitecture: 'wholesale-membership',
  monthlyCreditsUsd: null, modelAllowances: {},
  rollingWindows: { fiveHourFraction: null, fiveHourUsd: null, weeklyFraction: null, weeklyUsd: null, resetMode: 'none', paygOverflowExempt: true },
  wholesaleOverlay: { discounts: moat.discounts, markupPct: 0 },
  freeModels: [], models: moat.allModels,
  notes: '$5/mo annual ($10/mo month-to-month) wholesale membership. No 5h/weekly limits. Discounted PAYG at member prices.',
});

const provider: ProviderV2 = ProviderV2Schema.parse({
  id: 'commandcode',
  name: meta.name ?? 'CommandCode',
  category: meta.category ?? 'coding-router',
  url: meta.url ?? 'https://commandcode.ai/pricing',
  sourceUrls: [
    'https://commandcode.ai/docs/resources/usage-limits',
    'https://commandcode.ai/docs/plans/go',
    'https://commandcode.ai/docs/plans/goat',
    'https://commandcode.ai/docs/plans/pro',
    'https://commandcode.ai/docs/plans/max',
    'https://commandcode.ai/moat/models',
  ],
  syncMode: 'scraper',
  lastVerified: todayUtc(),
  stackingPolicy: meta.stackingPolicy ?? 'unknown',
  stackingPolicyNote: meta.stackingPolicyNote,
  dataTraining: typeof meta.dataTraining === 'string' ? meta.dataTraining : 'See sourceUrls; free models may train on data.',
  ipIndemnity: meta.ipIndemnity ?? false,
  gotchas: Array.isArray(meta.gotchas) ? meta.gotchas : [],
  tosHighlights: Array.isArray(meta.tosHighlights) ? meta.tosHighlights : [],
  tiers,
});

mkdirSync('data/providers', { recursive: true });
writeFileSync('data/providers/commandcode.json', JSON.stringify(provider, null, 2) + '\n');
const moatTier = tiers.find((t) => t.poolArchitecture === 'wholesale-membership');
console.log(`commandcode tiers=${tiers.length} goatModels=${goat.credits.length} moatDiscounted=${moatTier?.wholesaleOverlay?.discounts.length ?? 0}`);
