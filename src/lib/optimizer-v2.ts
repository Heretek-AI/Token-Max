import type { ProviderV2, PlanTierV2 } from './schemas.js';

export interface WorkloadMix {
  modelId?: string;
  modelName?: string;
  shares?: Record<string, number>;
}

export interface HybridLeg {
  providerId: string;
  providerName: string;
  tierName: string;
  costUsd: number;
  listValueUsd: number;
  kind: 'subscription' | 'moat-membership' | 'moat-payg' | 'payg';
}

export interface HybridStackRecommendation {
  legs: HybridLeg[];
  totalCostUsd: number;
  totalListValueUsd: number;
  effectiveMultiplier: number;
  stackingPolicy: string;
  notes: string;
}

export interface HybridOptions {
  allowProhibitedMultiAccount: boolean;
  includeMoatOverlay: boolean;
  minCodingIndex?: number;
}

export function slugifyModelV2(name: string): string {
  return name.toLowerCase().replace(/\(latest\)/g, '').trim().replace(/\s+/g, '-').replace(/[^a-z0-9.-]/g, '');
}

function workloadSlug(workload: WorkloadMix): string {
  if (workload.modelId) return slugifyModelV2(workload.modelId.split('/').pop() ?? workload.modelId);
  if (workload.modelName) return slugifyModelV2(workload.modelName);
  const first = Object.keys(workload.shares ?? {})[0] ?? '';
  return slugifyModelV2(first.split('/').pop() ?? first);
}

/** Allowance lookup tolerant of version suffixes (e.g. deepseek-v4.1-flash matches deepseek-v4.1-flash-1017). */
export function lookupAllowance(tier: PlanTierV2, slug: string): number | null {
  const rec = tier.modelAllowances ?? {};
  if (slug in rec) return rec[slug];
  for (const [k, v] of Object.entries(rec)) {
    if (k === slug || k.startsWith(`${slug}-`) || slug.startsWith(`${k}-`)) return v;
  }
  return null;
}

function tierValueForWorkload(tier: PlanTierV2, workload: WorkloadMix): number {
  if (workload.shares && Object.keys(workload.shares).length) {
    let total = 0;
    let weightSum = 0;
    for (const [model, share] of Object.entries(workload.shares)) {
      const s = slugifyModelV2(model.split('/').pop() ?? model);
      const v = lookupAllowance(tier, s) ?? tier.monthlyCreditsUsd ?? 0;
      total += share * v;
      weightSum += share;
    }
    return weightSum > 0 ? total : 0;
  }
  const slug = workloadSlug(workload);
  return lookupAllowance(tier, slug) ?? tier.monthlyCreditsUsd ?? 0;
}

interface SubCandidate {
  provider: ProviderV2;
  tier: PlanTierV2;
  cost: number;
  value: number;
  efficiency: number;
}

function moatInfo(providers: ProviderV2[], slug: string): { provider: ProviderV2; tier: PlanTierV2; fee: number; discountPct: number } | null {
  for (const p of providers) {
    for (const t of p.tiers) {
      if (t.poolArchitecture === 'wholesale-membership' && t.wholesaleOverlay) {
        const fee = t.monthlyPrice ?? 5;
        const d = t.wholesaleOverlay.discounts.find((x) => x.modelId === slug || slugifyModelV2(x.modelName) === slug || x.modelId.startsWith(slug) || slug.startsWith(x.modelId));
        return { provider: p, tier: t, fee, discountPct: d?.discountPct ?? 0 };
      }
    }
  }
  return null;
}

function finalize(legs: HybridLeg[], budget: number, stackingPolicy: string, notes: string): HybridStackRecommendation {
  const totalCostUsd = Number(legs.reduce((a, l) => a + l.costUsd, 0).toFixed(2));
  const totalListValueUsd = Number(legs.reduce((a, l) => a + l.listValueUsd, 0).toFixed(2));
  return {
    legs,
    totalCostUsd,
    totalListValueUsd,
    effectiveMultiplier: budget > 0 ? Number((totalListValueUsd / budget).toFixed(4)) : 0,
    stackingPolicy,
    notes,
  };
}

export function computeHybridStacks(
  providers: ProviderV2[],
  budgetUsd: number,
  workload: WorkloadMix,
  options: HybridOptions,
): HybridStackRecommendation[] {
  const slug = workloadSlug(workload);
  const candidates: SubCandidate[] = [];
  for (const p of providers) {
    for (const t of p.tiers) {
      if (t.poolArchitecture === 'wholesale-membership') continue;
      const cost = t.monthlyPrice ?? 0;
      if (cost <= 0 || cost > budgetUsd) continue;
      if (!options.allowProhibitedMultiAccount && p.stackingPolicy === 'prohibited') {
        // Still allow a single seat of a prohibited-stacking provider; duplicates handled below.
      }
      const value = tierValueForWorkload(t, workload);
      if (options.minCodingIndex != null && lookupAllowance(t, slug) == null) continue;
      if (value <= 0) continue;
      candidates.push({ provider: p, tier: t, cost, value, efficiency: value / cost });
    }
  }
  candidates.sort((a, b) => b.efficiency - a.efficiency);

  const recommendations: HybridStackRecommendation[] = [];
  const seen = new Set<string>();
  const pushRec = (legs: HybridLeg[], notes: string) => {
    if (!legs.length) return;
    const key = legs.map((l) => `${l.providerId}:${l.tierName}:${l.kind}:${l.costUsd}`).sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const policy = legs[0]?.kind === 'subscription' ? (providers.find((p) => p.id === legs[0].providerId)?.stackingPolicy ?? 'unknown') : 'unknown';
    recommendations.push(finalize(legs, budgetUsd, policy, notes));
  };

  // Greedy fill, one tier per provider (respecting stacking), then optional duplicates if allowed.
  // Multiple orderings are tried (efficiency, absolute value, price) because the optimal
  // stack is not always the efficiency-greedy one (e.g. Go Plus $200/$40 beats Go $100/$10
  // once the remainder goes to MOAT PAYG at 2.5x).
  const byValue = [...candidates].sort((a, b) => b.value - a.value);
  const byPrice = [...candidates].sort((a, b) => a.cost - b.cost);
  const greedyLegs = (withMoat: boolean, ordered: SubCandidate[] = candidates): HybridLeg[] => {
    const legs: HybridLeg[] = [];
    const usedProviders = new Set<string>();
    let remaining = budgetUsd;
    for (const c of ordered) {
      if (c.cost > remaining) continue;
      if (usedProviders.has(c.provider.id)) continue;
      if (c.provider.stackingPolicy === 'prohibited' && legs.some((l) => l.providerId === c.provider.id)) continue;
      legs.push({ providerId: c.provider.id, providerName: c.provider.name, tierName: c.tier.name, costUsd: c.cost, listValueUsd: c.value, kind: 'subscription' });
      usedProviders.add(c.provider.id);
      remaining -= c.cost;
    }
    if (options.allowProhibitedMultiAccount) {
      for (const c of ordered) {
        while (c.cost <= remaining) {
          legs.push({ providerId: c.provider.id, providerName: c.provider.name, tierName: c.tier.name, costUsd: c.cost, listValueUsd: c.value, kind: 'subscription' });
          remaining -= c.cost;
        }
      }
    }
    if (withMoat && options.includeMoatOverlay) {
      const moat = moatInfo(providers, slug);
      if (moat && moat.fee <= remaining) {
        const paygSpend = remaining - moat.fee;
        const discFrac = moat.discountPct / 100;
        const paygValue = discFrac > 0 && discFrac < 1 ? paygSpend / (1 - discFrac) : paygSpend;
        legs.push({ providerId: moat.provider.id, providerName: moat.provider.name, tierName: moat.tier.name, costUsd: moat.fee, listValueUsd: 0, kind: 'moat-membership' });
        if (paygSpend > 0) legs.push({ providerId: moat.provider.id, providerName: moat.provider.name, tierName: 'MOAT PAYG', costUsd: Number(paygSpend.toFixed(2)), listValueUsd: Number(paygValue.toFixed(2)), kind: 'moat-payg' });
      } else if (remaining > 0) {
        legs.push({ providerId: 'direct-payg', providerName: 'Direct PAYG', tierName: 'PAYG', costUsd: Number(remaining.toFixed(2)), listValueUsd: Number(remaining.toFixed(2)), kind: 'payg' });
      }
    } else if (remaining > 0) {
      legs.push({ providerId: 'direct-payg', providerName: 'Direct PAYG', tierName: 'PAYG', costUsd: Number(remaining.toFixed(2)), listValueUsd: Number(remaining.toFixed(2)), kind: 'payg' });
    }
    return legs;
  };

  pushRec(greedyLegs(true, candidates), options.includeMoatOverlay ? 'Greedy (value/$) subscriptions + MOAT wholesale overlay, remainder as MOAT PAYG.' : 'Greedy subscriptions + direct PAYG remainder.');
  pushRec(greedyLegs(true, byValue), 'Value-greedy subscriptions + MOAT wholesale overlay.');
  pushRec(greedyLegs(true, byPrice), 'Price-greedy subscriptions + MOAT wholesale overlay.');
  pushRec(greedyLegs(false, candidates), 'Subscriptions only (+ direct PAYG remainder).');
  pushRec(greedyLegs(false, byValue), 'Value-greedy subscriptions only.');

  // Best single subscription
  if (candidates.length) {
    const best = candidates[0];
    pushRec([{ providerId: best.provider.id, providerName: best.provider.name, tierName: best.tier.name, costUsd: best.cost, listValueUsd: best.value, kind: 'subscription' }], 'Best single subscription by value per dollar.');
  }

  // MOAT-only
  if (options.includeMoatOverlay) {
    const moat = moatInfo(providers, slug);
    if (moat && moat.fee <= budgetUsd) {
      const paygSpend = budgetUsd - moat.fee;
      const discFrac = moat.discountPct / 100;
      const paygValue = discFrac > 0 && discFrac < 1 ? paygSpend / (1 - discFrac) : paygSpend;
      pushRec([
        { providerId: moat.provider.id, providerName: moat.provider.name, tierName: moat.tier.name, costUsd: moat.fee, listValueUsd: 0, kind: 'moat-membership' },
        { providerId: moat.provider.id, providerName: moat.provider.name, tierName: 'MOAT PAYG', costUsd: Number(paygSpend.toFixed(2)), listValueUsd: Number(paygValue.toFixed(2)), kind: 'moat-payg' },
      ], 'MOAT membership only, remainder at wholesale member prices.');
    }
  }

  recommendations.sort((a, b) => b.effectiveMultiplier - a.effectiveMultiplier);
  return recommendations.slice(0, 5);
}

export function computeParetoFrontier<T extends { cost: number; score: number }>(points: T[]): Array<T & { isPareto: boolean }> {
  return points.map((p) => {
    const dominated = points.some((q) => q !== p && q.cost <= p.cost && q.score >= p.score && (q.cost < p.cost || q.score > p.score));
    return { ...p, isPareto: !dominated };
  });
}

export function computeCompositeScore(score: number, bestScore: number, cost: number, cheapestCost: number, scoreWeight: number): number {
  const scoreTerm = bestScore > 0 ? (score / bestScore) * 100 * scoreWeight : 0;
  const costTerm = cost > 0 ? (cheapestCost / cost) * 100 * (1 - scoreWeight) : 0;
  return scoreTerm + costTerm;
}
