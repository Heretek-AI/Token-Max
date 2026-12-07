import { describe, it, expect } from 'vitest';
import { buildThrottleProfiles, findProfile, simulateThrottle, buildThrottleProfile, type ThrottleProfileV2 } from './throttle-v2.js';
import type { ProviderV2 } from './schemas.js';

function provider(id: string, name: string, tiers: any[]): ProviderV2 {
  return {
    id, name, category: 'coding-router', url: 'https://example.com', sourceUrls: [], syncMode: 'scraper',
    lastVerified: '2026-12-07', stackingPolicy: 'unknown', dataTraining: '', ipIndemnity: false,
    gotchas: [], tosHighlights: [], tiers,
  } as ProviderV2;
}

const goatProvider = provider('commandcode', 'CommandCode', [
  { name: 'GOAT', monthlyPrice: 10, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: 100,
    modelAllowances: { 'deepseek-v4.1-flash': 100 },
    rollingWindows: { fiveHourFraction: 0.2, fiveHourUsd: 20, weeklyFraction: 0.5, weeklyUsd: 50, resetMode: 'rolling-from-first-use', paygOverflowExempt: true },
    freeModels: [], models: ['DeepSeek V4.1 Flash'] },
  { name: 'MOAT Membership', monthlyPrice: 5, poolArchitecture: 'wholesale-membership', monthlyCreditsUsd: null,
    modelAllowances: {}, rollingWindows: { fiveHourFraction: null, fiveHourUsd: null, weeklyFraction: null, weeklyUsd: null, resetMode: 'none', paygOverflowExempt: true },
    freeModels: [], models: ['GLM-5.3 Flash'] },
]);

const opencodeProvider = provider('opencode', 'OpenCode', [
  { name: 'Go', monthlyPrice: 10, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null,
    modelAllowances: { 'deepseek-v4.1-flash': 100 },
    rollingWindows: { fiveHourFraction: 0.2, fiveHourUsd: null, weeklyFraction: 0.5, weeklyUsd: null, resetMode: 'rolling-from-first-use', paygOverflowExempt: true },
    freeModels: [], models: ['DeepSeek V4.1 Flash'] },
  { name: 'Go Plus', monthlyPrice: 40, poolArchitecture: 'shared-proportional', monthlyCreditsUsd: null,
    modelAllowances: { 'deepseek-v4.1-flash': 200 },
    rollingWindows: { fiveHourFraction: 0.2, fiveHourUsd: null, weeklyFraction: 0.5, weeklyUsd: null, resetMode: 'rolling-from-first-use', paygOverflowExempt: true },
    freeModels: [], models: ['DeepSeek V4.1 Flash'] },
]);

const profiles = buildThrottleProfiles([goatProvider, opencodeProvider]);

describe('buildThrottleProfiles (dynamic derivation)', () => {
  it('derives one profile per tier from ProviderV2[]', () => {
    expect(profiles).toHaveLength(4);
    const goat = findProfile(profiles, 'commandcode', 'GOAT');
    expect(goat?.fiveHourUsd).toBe(20);
    expect(goat?.weeklyUsd).toBe(50);
    expect(goat?.monthlyUsd).toBe(100);
  });
  it('MOAT profile has all-null windows', () => {
    const moat = findProfile(profiles, 'commandcode', 'MOAT Membership');
    expect(moat?.fiveHourUsd).toBeNull();
    expect(moat?.weeklyUsd).toBeNull();
    expect(moat?.paygOverflowExempt).toBe(true);
  });
  it('buildThrottleProfile maps a single tier', () => {
    const p = buildThrottleProfile(goatProvider, goatProvider.tiers[0]);
    expect(p.tierName).toBe('GOAT');
    expect(p.providerId).toBe('commandcode');
  });
});

describe('simulateThrottle — Command Code GOAT 5h cap', () => {
  const goat = findProfile(profiles, 'commandcode', 'GOAT') as ThrottleProfileV2;

  it('hits 5h cap at $20 of $100 and pauses without overflow', () => {
    const r = simulateThrottle(goat, { hourlySpendUsd: 10, durationHours: 5, paygOverflowEnabled: false });
    expect(r.coveredUsd).toBe(20);
    expect(r.throttledHours).toBe(3);
    expect(r.remainingMonthlyUsd).toBe(80);
  });

  it('with overflow enabled, excess routes to PAYG and preserves $80 pool in first window', () => {
    const r = simulateThrottle(goat, { hourlySpendUsd: 10, durationHours: 5, paygOverflowEnabled: true });
    expect(r.throttledHours).toBe(0);
    expect(r.overflowHours).toBe(3);
    expect(r.overflowUsd).toBe(30);
    expect(r.coveredUsd).toBe(20);
    expect(r.remainingMonthlyUsd).toBe(80);
  });

  it('window resets after 5h so covered spend resumes', () => {
    const r = simulateThrottle(goat, { hourlySpendUsd: 10, durationHours: 8, paygOverflowEnabled: true });
    expect(r.timeline[5].status).toBe('covered');
    expect(r.timeline[2].status).toBe('overflow');
  });

  it('low spend never throttles', () => {
    const r = simulateThrottle(goat, { hourlySpendUsd: 1, durationHours: 24, paygOverflowEnabled: false });
    expect(r.throttledHours).toBe(0);
  });
});

describe('simulateThrottle — MOAT wholesale', () => {
  const moat = findProfile(profiles, 'commandcode', 'MOAT Membership') as ThrottleProfileV2;
  it('has 0 throttled hours at any burst rate', () => {
    const r = simulateThrottle(moat, { hourlySpendUsd: 500, durationHours: 168, paygOverflowEnabled: false });
    expect(r.throttledHours).toBe(0);
    expect(r.overflowUsd).toBe(500 * 168);
  });
});

describe('simulateThrottle — OpenCode Go vs Go Plus burst', () => {
  it('Go Plus delivers 2x-4x uninterrupted burst hours vs Go (DeepSeek allowance)', () => {
    const go = findProfile(profiles, 'opencode', 'Go') as ThrottleProfileV2;
    const plus = findProfile(profiles, 'opencode', 'Go Plus') as ThrottleProfileV2;
    const rGo = simulateThrottle(go, { hourlySpendUsd: 15, durationHours: 168, modelAllowanceUsd: 100 });
    const rPlus = simulateThrottle(plus, { hourlySpendUsd: 15, durationHours: 168, modelAllowanceUsd: 200 });
    expect(rGo.uninterruptedBurstHours).toBe(1);
    expect(rPlus.uninterruptedBurstHours).toBe(2);
    const ratio = rPlus.uninterruptedBurstHours / Math.max(1, rGo.uninterruptedBurstHours);
    expect(ratio).toBeGreaterThanOrEqual(2);
    expect(ratio).toBeLessThanOrEqual(4);
  });
});

describe('simulateThrottle — edge cases', () => {
  it('non-exempt profile blocks even with overflow enabled', () => {
    const p: ThrottleProfileV2 = { providerId: 'x', providerName: 'X', tierName: 'T', monthlyPrice: 10, monthlyUsd: 100, fiveHourUsd: 20, fiveHourFraction: 0.2, weeklyUsd: 50, weeklyFraction: 0.5, paygOverflowExempt: false, poolArchitecture: 'flat-credit', modelAllowances: {} };
    const r = simulateThrottle(p, { hourlySpendUsd: 10, durationHours: 5, paygOverflowEnabled: true });
    expect(r.throttledHours).toBe(3);
    expect(r.overflowUsd).toBe(0);
  });
  it('timeline length equals duration and records remaining pool', () => {
    const goat = findProfile(profiles, 'commandcode', 'GOAT') as ThrottleProfileV2;
    const r = simulateThrottle(goat, { hourlySpendUsd: 5, durationHours: 168 });
    expect(r.timeline).toHaveLength(168);
    expect(r.timeline[167].monthlyRemainingUsd).not.toBeNull();
  });
  it('weekly cap eventually throttles sustained spend', () => {
    const goat = findProfile(profiles, 'commandcode', 'GOAT') as ThrottleProfileV2;
    // $5/hr: 5h cap 20 allows 4h per window; weekly 50 allows 10 covered hours per week
    const r = simulateThrottle(goat, { hourlySpendUsd: 5, durationHours: 168, paygOverflowEnabled: false });
    expect(r.throttledHours).toBeGreaterThan(0);
    expect(r.coveredUsd).toBeLessThanOrEqual(100);
  });
});
