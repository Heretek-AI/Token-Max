import { useEffect, useState } from 'react';
import type { CodingPlan, PlanTier } from '../lib/types';
import { CatalogV2Schema, type ProviderV2 } from '../lib/schemas.js';
import { computeTimeBlendedRate } from '../lib/pricing-v2.js';

/** v2 adapter: catalog providers -> legacy CodingPlan shape consumed by ported tools. */
export function adaptV2Provider(p: ProviderV2): CodingPlan {
  const tiers: PlanTier[] = p.tiers.map((t) => {
    const firstPricing = t.modelPricing ? Object.values(t.modelPricing)[0] : undefined;
    let tokensM = 0;
    if (t.monthlyCreditsUsd != null && firstPricing) {
      const rate = computeTimeBlendedRate(firstPricing.input, firstPricing.output, firstPricing.cacheRead, null, 0, 0.75);
      tokensM = rate > 0 ? t.monthlyCreditsUsd / rate : 0;
    }
    const limits: Record<string, string> = {};
    if (t.rollingWindows.fiveHourUsd != null) limits.fiveHourCap = `$${t.rollingWindows.fiveHourUsd} (5h rolling)`;
    if (t.rollingWindows.weeklyUsd != null) limits.weeklyCap = `$${t.rollingWindows.weeklyUsd} (weekly rolling)`;
    if (t.monthlyCreditsUsd != null) limits.monthlyCredits = `$${t.monthlyCreditsUsd}/mo included`;
    const creditPrefix = t.monthlyCreditsUsd ? '$' + t.monthlyCreditsUsd + ' ' : '';
    return {
      name: t.name,
      monthlyPrice: t.monthlyPrice,
      annualPrice: t.annualMonthlyPrice != null ? Math.round(t.annualMonthlyPrice * 12) : null,
      limits,
      models: t.models,
      modelAllowances: t.modelAllowances,
      estimatedTokenBudget: tokensM > 0 ? {
        description: creditPrefix + 'included credits (v2 adapter estimate)',
        estimatedMillionTokens: Math.round(tokensM * 10) / 10,
        assumptions: 'Adapter-derived: monthlyCreditsUsd / blended rate of first priced model at 75% cache.',
        estimateMeta: { sourceUrl: p.sourceUrls[0] ?? p.url, sourceType: 'derived' as const, confidence: 'medium' as const, verifiedAt: p.lastVerified },
      } : null,
      notes: t.notes,
    } as PlanTier;
  });
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    url: p.url,
    lastVerified: p.lastVerified,
    tiers,
    gotchas: p.gotchas,
    tosHighlights: p.tosHighlights,
    dataTraining: p.dataTraining,
    ipIndemnity: p.ipIndemnity,
    stackingPolicy: p.stackingPolicy,
    stackingPolicyNote: p.stackingPolicyNote,
  };
}

export function usePlans() {
  const [plans, setPlans] = useState<CodingPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/catalog.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`catalog HTTP ${r.status}`))))
      .then((data) => {
        if (cancelled) return;
        const parsed = CatalogV2Schema.safeParse(data);
        const raw: ProviderV2[] = parsed.success ? parsed.data.providers : (data?.providers ?? []);
        setPlans(raw.map(adaptV2Provider));
        setLoading(false);
      })
      .catch((e) => { if (!cancelled) { setError(String(e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  return { plans, loading, error };
}
