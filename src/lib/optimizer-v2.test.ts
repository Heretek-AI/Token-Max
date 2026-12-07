import { describe, it, expect } from 'vitest';
import { computeHybridStacks, computeParetoFrontier, computeCompositeScore } from './optimizer-v2.js';
import type { ProviderV2 } from './schemas.js';

function rolling() { return { fiveHourFraction: 0.2, fiveHourUsd: null, weeklyFraction: 0.5, weeklyUsd: null, resetMode: 'rolling-from-first-use' as const, paygOverflowExempt: true }; }

const providers: ProviderV2[] = [
  {
    id: 'opencode', name: 'OpenCode', category: 'coding-router', url: 'https://opencode.ai/go', sourceUrls: [], syncMode: 'api',
    lastVerified: '2026-12-07', stackingPolicy: 'unknown', dataTraining: '', ipIndemnity: false, gotchas: [], tosHighlights: [],
    tiers: [
      { name: 'Go', monthlyPrice: 10, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null, modelAllowances: { 'deepseek-v4.1-flash-1017': 100 }, rollingWindows: rolling(), freeModels: [], models: ['DeepSeek V4.1 Flash'] },
      { name: 'Go Plus', monthlyPrice: 40, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null, modelAllowances: { 'deepseek-v4.1-flash-1017': 200 }, rollingWindows: rolling(), freeModels: [], models: ['DeepSeek V4.1 Flash'] },
    ],
  },
  {
    id: 'commandcode', name: 'CommandCode', category: 'coding-router', url: 'https://commandcode.ai/pricing', sourceUrls: [], syncMode: 'scraper',
    lastVerified: '2026-12-07', stackingPolicy: 'unknown', dataTraining: '', ipIndemnity: false, gotchas: [], tosHighlights: [],
    tiers: [
      { name: 'GOAT', monthlyPrice: 10, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: 100, modelAllowances: { 'deepseek-v4.1-flash': 100 }, rollingWindows: { ...rolling(), fiveHourUsd: 20, weeklyUsd: 50 }, freeModels: [], models: ['DeepSeek V4.1 Flash'] },
      { name: 'MOAT Membership', monthlyPrice: 5, poolArchitecture: 'wholesale-membership', monthlyCreditsUsd: null, modelAllowances: {},
        rollingWindows: { fiveHourFraction: null, fiveHourUsd: null, weeklyFraction: null, weeklyUsd: null, resetMode: 'none', paygOverflowExempt: true },
        wholesaleOverlay: { markupPct: 0, discounts: [{ modelId: 'deepseek-v4.1-flash', modelName: 'DeepSeek V4.1 Flash', discountPct: 60, memberInput: 0.06, memberOutput: 0.24, directInput: 0.15, directOutput: 0.6, offPeakOnly: true }] },
        freeModels: [], models: ['DeepSeek V4.1 Flash'] },
    ],
  },
];

describe('computeHybridStacks', () => {
  it('$100 DeepSeek hybrid: Go Plus $40 + GOAT $10 + MOAT $5 + $45 PAYG = $412.50 list (4.13x)', () => {
    const recs = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: true });
    expect(recs.length).toBeGreaterThan(0);
    const top = recs[0];
    expect(top.totalCostUsd).toBe(100);
    expect(top.totalListValueUsd).toBeCloseTo(412.5, 2);
    expect(top.effectiveMultiplier).toBeCloseTo(4.125, 3);
    const kinds = top.legs.map((l) => `${l.tierName}:${l.costUsd}`);
    expect(kinds).toContain('Go Plus:40');
    expect(kinds).toContain('GOAT:10');
    expect(kinds).toContain('MOAT PAYG:45');
  });

  it('returns at most 5 recommendations sorted by multiplier desc', () => {
    const recs = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: true });
    expect(recs.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < recs.length; i++) expect(recs[i - 1].effectiveMultiplier).toBeGreaterThanOrEqual(recs[i].effectiveMultiplier);
  });

  it('without MOAT overlay remainder is direct PAYG at 1x', () => {
    const recs = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: false });
    const top = recs[0];
    expect(top.legs.some((l) => l.kind === 'moat-payg')).toBe(false);
    expect(top.totalListValueUsd).toBeLessThan(412.5);
  });

  it('MOAT-only stack at $100 yields $237.50 list', () => {
    const recs = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: true });
    const moatOnly = recs.find((r) => r.legs.every((l) => l.providerId === 'commandcode' && l.kind !== 'subscription'));
    expect(moatOnly).toBeDefined();
    expect(moatOnly?.totalListValueUsd).toBeCloseTo(95 / 0.4, 2);
  });

  it('respects budget: no recommendation exceeds budget', () => {
    const recs = computeHybridStacks(providers, 20, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: true });
    for (const r of recs) expect(r.totalCostUsd).toBeLessThanOrEqual(20);
  });

  it('allowProhibitedMultiAccount permits duplicate legs', () => {
    const a = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: false, includeMoatOverlay: false });
    const b = computeHybridStacks(providers, 100, { modelId: 'deepseek-v4.1-flash' }, { allowProhibitedMultiAccount: true, includeMoatOverlay: false });
    expect(b[0].totalListValueUsd).toBeGreaterThanOrEqual(a[0].totalListValueUsd);
  });

  it('workload shares weight model values', () => {
    const recs = computeHybridStacks(providers, 50, { shares: { 'deepseek-v4.1-flash': 1 } }, { allowProhibitedMultiAccount: false, includeMoatOverlay: true });
    expect(recs.length).toBeGreaterThan(0);
  });
});

describe('computeParetoFrontier', () => {
  it('marks dominated points false and frontier true', () => {
    const pts = [
      { name: 'a', cost: 10, score: 80 },
      { name: 'b', cost: 20, score: 70 },
      { name: 'c', cost: 5, score: 60 },
      { name: 'd', cost: 30, score: 95 },
    ];
    const out = computeParetoFrontier(pts);
    const byName = Object.fromEntries(out.map((p) => [p.name, p.isPareto]));
    expect(byName.a).toBe(true);
    expect(byName.b).toBe(false);
    expect(byName.c).toBe(true);
    expect(byName.d).toBe(true);
  });
  it('identical points are both pareto (no strict dominance)', () => {
    const out = computeParetoFrontier([{ cost: 10, score: 50 }, { cost: 10, score: 50 }]);
    expect(out.every((p) => p.isPareto)).toBe(true);
  });
});

describe('computeCompositeScore', () => {
  it('matches Harness formula at weight 0.7 within 1e-6', () => {
    const got = computeCompositeScore(80, 100, 20, 10, 0.7);
    const want = (80 / 100) * 100 * 0.7 + (10 / 20) * 100 * 0.3;
    expect(Math.abs(got - want)).toBeLessThan(1e-6);
  });
  it('best+cheapest scores 100', () => {
    expect(computeCompositeScore(100, 100, 10, 10, 0.7)).toBeCloseTo(100, 6);
  });
  it('zero cost guards without NaN', () => {
    expect(Number.isFinite(computeCompositeScore(50, 100, 0, 10, 0.5))).toBe(true);
  });
});
