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
  return name.toLowerCase().replaceAll('(latest)', '').trim().replace(/\s+/g, '-').replace(/[^a-z0-9.-]/g, '');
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

function collectCandidates(providers: ProviderV2[], budgetUsd: number, workload: WorkloadMix, options: HybridOptions, slug: string): SubCandidate[] {
  const candidates: SubCandidate[] = [];
  for (const provider of providers) {
    for (const tier of provider.tiers) {
      if (tier.poolArchitecture === 'wholesale-membership') continue;
      const cost = tier.monthlyPrice ?? 0;
      if (cost <= 0 || cost > budgetUsd) continue;
      const value = tierValueForWorkload(tier, workload);
      if (options.minCodingIndex != null && lookupAllowance(tier, slug) == null) continue;
      if (value <= 0) continue;
      candidates.push({ provider, tier, cost, value, efficiency: value / cost });
    }
  }
  candidates.sort((a, b) => b.efficiency - a.efficiency);
  return candidates;
}

function subscriptionLeg(c: SubCandidate): HybridLeg {
  return { providerId: c.provider.id, providerName: c.provider.name, tierName: c.tier.name, costUsd: c.cost, listValueUsd: c.value, kind: 'subscription' };
}

function fillDuplicates(legs: HybridLeg[], ordered: SubCandidate[], remaining: number): number {
  let rem = remaining;
  for (const c of ordered) {
    while (c.cost <= rem) {
      legs.push(subscriptionLeg(c));
      rem -= c.cost;
    }
  }
  return rem;
}

function moatLegs(provider: ProviderV2, tier: PlanTierV2, fee: number, remaining: number, discountPct: number): HybridLeg[] {
  const legs: HybridLeg[] = [{ providerId: provider.id, providerName: provider.name, tierName: tier.name, costUsd: fee, listValueUsd: 0, kind: 'moat-membership' }];
  const paygSpend = remaining - fee;
  if (paygSpend > 0) {
    const discFrac = discountPct / 100;
    let paygValue = paygSpend;
    if (discFrac > 0 && discFrac < 1) paygValue = paygSpend / (1 - discFrac);
    legs.push({ providerId: provider.id, providerName: provider.name, tierName: 'MOAT PAYG', costUsd: Number(paygSpend.toFixed(2)), listValueUsd: Number(paygValue.toFixed(2)), kind: 'moat-payg' });
  }
  return legs;
}

function directPaygLeg(remaining: number): HybridLeg {
  return { providerId: 'direct-payg', providerName: 'Direct PAYG', tierName: 'PAYG', costUsd: Number(remaining.toFixed(2)), listValueUsd: Number(remaining.toFixed(2)), kind: 'payg' };
}

interface GreedyContext {
  providers: ProviderV2[];
  budgetUsd: number;
  slug: string;
  options: HybridOptions;
}

function greedyLegs(ctx: GreedyContext, withMoat: boolean, ordered: SubCandidate[]): HybridLeg[] {
  const legs: HybridLeg[] = [];
  const usedProviders = new Set<string>();
  let remaining = ctx.budgetUsd;
  for (const c of ordered) {
    if (c.cost > remaining) continue;
    if (usedProviders.has(c.provider.id)) continue;
    if (c.provider.stackingPolicy === 'prohibited' && legs.some((l) => l.providerId === c.provider.id)) continue;
    legs.push(subscriptionLeg(c));
    usedProviders.add(c.provider.id);
    remaining -= c.cost;
  }
  if (ctx.options.allowProhibitedMultiAccount) remaining = fillDuplicates(legs, ordered, remaining);
  if (withMoat && ctx.options.includeMoatOverlay) {
    const moat = moatInfo(ctx.providers, ctx.slug);
    if (moat && moat.fee <= remaining) legs.push(...moatLegs(moat.provider, moat.tier, moat.fee, remaining, moat.discountPct));
    else if (remaining > 0) legs.push(directPaygLeg(remaining));
  } else if (remaining > 0) {
    legs.push(directPaygLeg(remaining));
  }
  return legs;
}

function bestSubsetLegs(ctx: GreedyContext, candidates: SubCandidate[], withMoat: boolean): HybridLeg[] {
  // Bounded exhaustive search: at most one tier per provider (respecting
  // stacking), remainder to MOAT PAYG / direct PAYG. The candidate pool is
  // capped to the top 14 by value so worst-case subsets stay tractable
  // (2^14); for larger pools this degrades to the same optimum in practice
  // because low-value tiers never beat the PAYG remainder rate.
  const pool = [...candidates].sort((a, b) => b.value - a.value).slice(0, 14);
  const moat = withMoat && ctx.options.includeMoatOverlay ? moatInfo(ctx.providers, ctx.slug) : null;
  const moatFee = moat ? moat.fee : 0;
  const moatRate = moat && moat.discountPct > 0 && moat.discountPct < 100 ? 1 / (1 - moat.discountPct / 100) : 1;
  let bestValue = -1;
  let bestLegs: HybridLeg[] = [];
  const n = pool.length;
  for (let mask = 0; mask < (1 << n); mask++) {
    const legs: HybridLeg[] = [];
    const used = new Set<string>();
    let cost = 0;
    let value = 0;
    let valid = true;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const c = pool[i];
      if (used.has(c.provider.id)) { valid = false; break; }
      if (!ctx.options.allowProhibitedMultiAccount && c.provider.stackingPolicy === 'prohibited' && legs.some((l) => l.providerId === c.provider.id)) { valid = false; break; }
      used.add(c.provider.id);
      legs.push(subscriptionLeg(c));
      cost += c.cost;
      value += c.value;
    }
    if (!valid) continue;
    const remaining = ctx.budgetUsd - cost;
    if (remaining < 0) continue;
    if (moat && remaining >= moatFee) {
      const total = value + (remaining - moatFee) * moatRate;
      if (total > bestValue) { bestValue = total; bestLegs = [...legs, ...moatLegs(moat.provider, moat.tier, moatFee, remaining, moat.discountPct)]; }
    } else if (remaining >= 0) {
      const total = value + remaining;
      if (total > bestValue) { bestValue = total; bestLegs = [...legs, ...(remaining > 0 ? [directPaygLeg(remaining)] : [])]; }
    }
  }
  return bestLegs;
}

function legKey(legs: HybridLeg[]): string {
  return legs.map((l) => l.providerId + ':' + l.tierName + ':' + l.kind + ':' + l.costUsd).sort((a, b) => a.localeCompare(b)).join('|');
}

export function computeHybridStacks(
  providers: ProviderV2[],
  budgetUsd: number,
  workload: WorkloadMix,
  options: HybridOptions,
): HybridStackRecommendation[] {
  const slug = workloadSlug(workload);
  const candidates = collectCandidates(providers, budgetUsd, workload, options, slug);
  const recommendations: HybridStackRecommendation[] = [];
  const seen = new Set<string>();
  const pushRec = (legs: HybridLeg[], notes: string): void => {
    if (!legs.length) return;
    const key = legKey(legs);
    if (seen.has(key)) return;
    seen.add(key);
    // Label reflects the tightest policy among subscription legs; MOAT legs on
    // the same provider do not change it. 'prohibited' here means duplicate
    // accounts of that provider are prohibited, not that this stack is.
    let policy = 'unknown';
    const subProviders = [...new Set(legs.filter((l) => l.kind === 'subscription').map((l) => l.providerId))];
    if (subProviders.includes('commandcode')) policy = providers.find((pr) => pr.id === 'commandcode')?.stackingPolicy ?? 'unknown';
    else if (legs[0]?.kind === 'subscription') policy = providers.find((pr) => pr.id === legs[0].providerId)?.stackingPolicy ?? 'unknown';
    recommendations.push(finalize(legs, budgetUsd, policy, notes));
  };
  const ctx: GreedyContext = { providers, budgetUsd, slug, options };
  const byValue = [...candidates].sort((a, b) => b.value - a.value);
  const byPrice = [...candidates].sort((a, b) => a.cost - b.cost);
  pushRec(bestSubsetLegs(ctx, candidates, true), 'Exhaustive best subset + MOAT wholesale overlay, remainder as MOAT PAYG.');
  pushRec(greedyLegs(ctx, true, candidates), options.includeMoatOverlay ? 'Greedy (value/$) subscriptions + MOAT wholesale overlay, remainder as MOAT PAYG.' : 'Greedy subscriptions + direct PAYG remainder.');
  pushRec(greedyLegs(ctx, true, byValue), 'Value-greedy subscriptions + MOAT wholesale overlay.');
  pushRec(greedyLegs(ctx, true, byPrice), 'Price-greedy subscriptions + MOAT wholesale overlay.');
  pushRec(greedyLegs(ctx, false, candidates), 'Subscriptions only (+ direct PAYG remainder).');
  pushRec(greedyLegs(ctx, false, byValue), 'Value-greedy subscriptions only.');
  if (candidates.length) pushRec([subscriptionLeg(candidates[0])], 'Best single subscription by value per dollar.');
  if (options.includeMoatOverlay) {
    const moat = moatInfo(providers, slug);
    if (moat && moat.fee <= budgetUsd) pushRec(moatLegs(moat.provider, moat.tier, moat.fee, budgetUsd, moat.discountPct), 'MOAT membership only, remainder at wholesale member prices.');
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
