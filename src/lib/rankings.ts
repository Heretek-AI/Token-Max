import type { CatalogV2, ProviderV2, PlanTierV2 } from './schemas.js';
import { computeTimeBlendedRate } from './pricing-v2.js';
import { lookupAllowance, slugifyModelV2 } from './optimizer-v2.js';

export const FLAGSHIP_MODELS = [
  'DeepSeek V4.1 Flash',
  'GLM-5.3',
  'GLM-5.3 Flash',
  'Kimi K3',
  'Claude Sonnet 5.5',
  'GPT-5.6 Luna',
] as const;

export type PeakMode = 'auto' | 'off-peak' | 'peak';

export interface TierModelRow {
  providerId: string;
  providerName: string;
  tierName: string;
  category: string;
  syncMode: string;
  lastVerified: string;
  stackingPolicy: string;
  monthlyCost: number | null;
  poolArchitecture: string;
  allowanceUsd: number | null;
  effectiveRate: number | null;
  monthlyTokensM: number | null;
  monthlyRequests: number | null;
  codingIndex: number | null;
  isMoat: boolean;
  discountPct: number | null;
  modelName: string;
}

function findModel(catalog: CatalogV2, slug: string) {
  return catalog.models.find((m) => slugifyModelV2(m.id) === slug || slugifyModelV2(m.name.replace(/^[^:]+:\s*/, '')) === slug || slugifyModelV2(m.id.split('/').pop() ?? '') === slug)
    ?? catalog.models.find((m) => slugifyModelV2(m.name).includes(slug) || slugifyModelV2(m.id).includes(slug));
}

function pricingFor(tier: PlanTierV2, slug: string, model: any, discount: any) {
  const fromTier = tier.modelPricing?.[slug] ?? Object.entries(tier.modelPricing ?? {}).find(([k]) => k.startsWith(slug) || slug.startsWith(k))?.[1];
  if (fromTier) return fromTier;
  if (discount) return { input: discount.memberInput, output: discount.memberOutput, cacheRead: null, cacheWrite: null };
  if (model) return model.pricing;
  return null;
}

function scheduleForTier(tier: PlanTierV2, slug: string) {
  if (!tier.peakSchedules) return null;
  const direct = tier.peakSchedules[slug];
  if (direct) return direct;
  const found = Object.entries(tier.peakSchedules).find(([k]) => k.startsWith(slug) || slug.startsWith(k));
  return found ? found[1] : null;
}

function peakShareFor(mode: PeakMode): number | undefined {
  if (mode === 'off-peak') return 0;
  if (mode === 'peak') return 1;
  return undefined;
}

interface RowContext {
  slug: string;
  model: ReturnType<typeof findModel>;
  cacheHitRate: number;
  peakMode: PeakMode;
  budget?: number | null;
  tosSafeOnly?: boolean;
}

function tierOffersModel(tier: PlanTierV2, slug: string): boolean {
  // A tier offers the model if it is in its model list, has a priced entry,
  // or has a non-empty allowance table (shared-pool tiers price every model
  // in the pool even when the display list is abbreviated).
  const models = tier.models ?? [];
  if (models.some((m) => slugifyModelV2(m) === slug || slugifyModelV2(m).startsWith(slug) || slug.startsWith(slugifyModelV2(m)))) return true;
  if (tier.modelPricing && Object.keys(tier.modelPricing).some((k) => k === slug || k.startsWith(slug) || slug.startsWith(k))) return true;
  if (tier.poolArchitecture === 'wholesale-membership') {
    return (tier.wholesaleOverlay?.discounts ?? []).some((d) => d.modelId === slug || slugifyModelV2(d.modelName) === slug || d.modelId.startsWith(slug) || slug.startsWith(d.modelId));
  }
  if (tier.poolArchitecture === 'shared-proportional' && Object.keys(tier.modelAllowances ?? {}).length > 0) return true;
  return false;
}

function buildTierRow(provider: ProviderV2, tier: PlanTierV2, ctx: RowContext): TierModelRow | null {
  if (ctx.budget != null && tier.monthlyPrice != null && tier.monthlyPrice > ctx.budget) return null;
  if (ctx.tosSafeOnly && provider.stackingPolicy === 'prohibited') return null;
  const isMoat = tier.poolArchitecture === 'wholesale-membership';
  const discount = tier.wholesaleOverlay?.discounts.find((d) => slugifyModelV2(d.modelName) === ctx.slug || d.modelId === ctx.slug || d.modelId.startsWith(ctx.slug) || ctx.slug.startsWith(d.modelId));
  if (isMoat && !discount) return null;
  if (!isMoat && !tierOffersModel(tier, ctx.slug)) return null;
  const pricing = pricingFor(tier, ctx.slug, ctx.model, discount) as any;
  if (!pricing) return null;
  if (pricing.input == null || pricing.output == null) return null;
  const schedule = scheduleForTier(tier, ctx.slug);
  // MOAT off-peak-only discounts: in peak mode the member price does not
  // apply; fall back to the direct price so peak rows are not understated.
  let effPricing = pricing;
  if (discount?.offPeakOnly && ctx.peakMode === 'peak') {
    effPricing = { input: discount.directInput, output: discount.directOutput, cacheRead: pricing.cacheRead ?? null, cacheWrite: pricing.cacheWrite ?? null };
  }
  const effectiveRate = computeTimeBlendedRate(
    Number(effPricing.input ?? 0), Number(effPricing.output ?? 0),
    effPricing.cacheRead ?? null, schedule, peakShareFor(ctx.peakMode), ctx.cacheHitRate,
  );
  const allowanceUsd = isMoat ? null : (lookupAllowance(tier, ctx.slug) ?? tier.monthlyCreditsUsd ?? null);
  const monthlyTokensM = allowanceUsd != null && effectiveRate > 0 ? allowanceUsd / effectiveRate : null;
  return {
    providerId: provider.id, providerName: provider.name, tierName: tier.name, category: provider.category,
    syncMode: provider.syncMode, lastVerified: provider.lastVerified, stackingPolicy: provider.stackingPolicy,
    monthlyCost: tier.monthlyPrice, poolArchitecture: tier.poolArchitecture,
    allowanceUsd, effectiveRate, monthlyTokensM,
    monthlyRequests: monthlyTokensM == null ? null : Math.round((monthlyTokensM * 1e6) / 21000),
    codingIndex: ctx.model?.codingIndex ?? null,
    isMoat, discountPct: discount?.discountPct ?? null, modelName: ctx.model?.name ?? ctx.slug,
  };
}

export function buildTierRows(
  catalog: CatalogV2,
  modelName: string,
  opts: { cacheHitRate: number; peakMode: PeakMode; budget?: number | null; tosSafeOnly?: boolean },
): TierModelRow[] {
  const slug = slugifyModelV2(modelName);
  const ctx: RowContext = { slug, model: findModel(catalog, slug), cacheHitRate: opts.cacheHitRate, peakMode: opts.peakMode, budget: opts.budget, tosSafeOnly: opts.tosSafeOnly };
  const rows: TierModelRow[] = [];
  for (const provider of catalog.providers) {
    for (const tier of provider.tiers) {
      const row = buildTierRow(provider, tier, ctx);
      if (row) rows.push({ ...row, modelName });
    }
  }
  return rows;
}

export function bestInColumn(rows: TierModelRow[], key: 'effectiveRate' | 'monthlyTokensM' | 'codingIndex' | 'monthlyCost', lowerBetter: boolean): Set<string> {
  const vals = rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!vals.length) return new Set();
  const best = lowerBetter ? Math.min(...vals) : Math.max(...vals);
  return new Set(rows.filter((r) => r[key] === best).map((r) => `${r.providerId}:${r.tierName}`));
}

export function providerById(catalog: CatalogV2, id: string): ProviderV2 | undefined {
  return catalog.providers.find((p) => p.id === id);
}
