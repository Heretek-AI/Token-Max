import { describe, it, expect } from 'vitest';
import { collectValidationErrors } from './validate-data.js';

const baseProvider: any = {
  id: 'test', name: 'Test', category: 'coding-router', url: 'https://example.com',
  sourceUrls: [], syncMode: 'manual', lastVerified: '2026-12-07',
  stackingPolicy: 'unknown', dataTraining: '', ipIndemnity: true, gotchas: [], tosHighlights: [],
  tiers: [{ name: 'Go', monthlyPrice: 10, annualMonthlyPrice: null, poolArchitecture: 'shared-proportional',
    monthlyCreditsUsd: 100, modelAllowances: { a: 100 },
    rollingWindows: { fiveHourFraction: 0.2, fiveHourUsd: 20, weeklyFraction: 0.5, weeklyUsd: 50, resetMode: 'rolling-from-first-use', paygOverflowExempt: true },
    freeModels: [], models: ['a'] }],
};

describe('validate-data', () => {
  it('passes a valid provider', () => {
    expect(collectValidationErrors([baseProvider])).toEqual([]);
  });
  it('fails closed on price mutated to -1', () => {
    const mutated = structuredClone(baseProvider);
    mutated.tiers[0].monthlyPrice = -1;
    const errs = collectValidationErrors([mutated]);
    expect(errs.length).toBeGreaterThan(0);
    expect(errs.join(' ')).toContain('negative');
  });
  it('fails on fiveHourUsd > weeklyUsd', () => {
    const mutated = structuredClone(baseProvider);
    mutated.tiers[0].rollingWindows.fiveHourUsd = 999;
    expect(collectValidationErrors([mutated]).join(' ')).toContain('fiveHourUsd');
  });
  it('fails on discountPct out of range', () => {
    const mutated = structuredClone(baseProvider);
    mutated.tiers[0].wholesaleOverlay = { markupPct: 0, discounts: [{ modelId: 'x', modelName: 'X', discountPct: 150, memberInput: 1, memberOutput: 1, directInput: 1, directOutput: 1, offPeakOnly: false }] };
    expect(collectValidationErrors([mutated]).join(' ')).toContain('discountPct');
  });
  it('fails on negative allowance', () => {
    const mutated = structuredClone(baseProvider);
    mutated.tiers[0].modelAllowances = { a: -5 };
    expect(collectValidationErrors([mutated]).length).toBeGreaterThan(0);
  });
});
