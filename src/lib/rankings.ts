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

export function buildTierRows(
  catalog: CatalogV2,
  modelName: string,
  opts: { cacheHitRate: number; peakMode: PeakMode; budget?: number | null; tosSafeOnly?: boolean },
): TierModelRow[] {
  const slug = slugifyModelV2(modelName);
  const model = findModel(catalog, slug);
  const rows: TierModelRow[] = [];
  for (const provider of catalog.providers) {
    for (const tier of provider.tiers) {
      if (opts.budget != null && tier.monthlyPrice != null && tier.monthlyPrice > opts.budget) continue;
      if (opts.tosSafeOnly && provider.stackingPolicy === 'prohibited') continue;
      const isMoat = tier.poolArchitecture === 'wholesale-membership';
      const discount = tier.wholesaleOverlay?.discounts.find((d) => slugifyModelV2(d.modelName) === slug || d.modelId === slug || d.modelId.startsWith(slug));
      if (isMoat && !discount) continue;
      const pricing = pricingFor(tier, slug, model, discount) as any;
      if (!pricing) continue;
      const scheduleEntry = tier.peakSchedules ? (tier.peakSchedules[slug] ?? Object.entries(tier.peakSchedules).find(([k]) => k.startsWith(slug) || slug.startsWith(k))?.[1]) : undefined;
      const schedule = scheduleEntry ?? null;
      const customPeak = opts.peakMode === 'off-peak' ? 0 : opts.peakMode === 'peak' ? 1 : undefined;
      const effectiveRate = computeTimeBlendedRate(
        Number(pricing.input ?? 0), Number(pricing.output ?? 0),
        pricing.cacheRead ?? null, schedule, customPeak, opts.cacheHitRate,
      );
      const allowanceUsd = isMoat ? null : (lookupAllowance(tier, slug) ?? tier.monthlyCreditsUsd ?? null);
      const monthlyTokensM = allowanceUsd != null && effectiveRate > 0 ? allowanceUsd / effectiveRate : null;
      rows.push({
        providerId: provider.id, providerName: provider.name, tierName: tier.name, category: provider.category,
        syncMode: provider.syncMode, lastVerified: provider.lastVerified, stackingPolicy: provider.stackingPolicy,
        monthlyCost: tier.monthlyPrice, poolArchitecture: tier.poolArchitecture,
        allowanceUsd, effectiveRate, monthlyTokensM,
        monthlyRequests: monthlyTokensM == null ? null : Math.round((monthlyTokensM * 1e6) / 21000),
        codingIndex: model?.codingIndex ?? null,
        isMoat, discountPct: discount?.discountPct ?? null, modelName,
      });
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
