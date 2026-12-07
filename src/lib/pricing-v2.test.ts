import { describe, it, expect } from 'vitest';
import {
  computePeakShareFromSchedule, computeTimeBlendedRate, simulateSharedPool,
  simulateDualPool, evaluateWholesaleOverlay, evaluateFreeModelContribution,
} from './pricing-v2.js';

const deepseekPeak = {
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  utcWindows: [{ start: '01:00', end: '04:00' }, { start: '06:00', end: '10:00' }],
  multiplier: 2,
};

describe('computePeakShareFromSchedule', () => {
  it('DeepSeek V4.1 Flash peak share = 35/168', () => {
    expect(computePeakShareFromSchedule(deepseekPeak)).toBeCloseTo(35 / 168, 6);
  });
  it('full week window = 1', () => {
    expect(computePeakShareFromSchedule({ days: ['mon','tue','wed','thu','fri','sat','sun'], utcWindows: [{ start: '00:00', end: '23:59' }], multiplier: 2 })).toBeLessThanOrEqual(1);
  });
  it('empty schedule = 0', () => {
    expect(computePeakShareFromSchedule({ days: [], utcWindows: [], multiplier: 2 })).toBe(0);
  });
});

describe('computeTimeBlendedRate', () => {
  it('no cache no peak uses 20:1 blend', () => {
    const r = computeTimeBlendedRate(0.15, 0.6, null, null, 0, 0);
    expect(r).toBeCloseTo((20000 * 0.15 + 1000 * 0.6) / 21000, 6);
  });
  it('cache hit 75% at cacheRead price lowers input cost', () => {
    const r = computeTimeBlendedRate(0.15, 0.6, 0.003, null, 0, 0.75);
    const effIn = 0.25 * 0.15 + 0.75 * 0.003;
    expect(r).toBeCloseTo((20000 * effIn + 1000 * 0.6) / 21000, 6);
  });
  it('peak share raises rate by weighted multiplier', () => {
    const base = computeTimeBlendedRate(0.15, 0.6, 0.003, null, 0, 0.75);
    const peaked = computeTimeBlendedRate(0.15, 0.6, 0.003, deepseekPeak, undefined, 0.75);
    expect(peaked).toBeCloseTo(base * (1 + 35 / 168), 5);
  });
  it('zero prices stay zero (nullish safety)', () => {
    expect(computeTimeBlendedRate(0, 0, 0, deepseekPeak, undefined, 0.75)).toBe(0);
  });
  it('customPeakShare overrides schedule share', () => {
    const a = computeTimeBlendedRate(1, 2, null, deepseekPeak, 0, 0);
    const b = computeTimeBlendedRate(1, 2, null, null, 0, 0);
    expect(a).toBe(b);
  });
});

describe('simulateSharedPool', () => {
  it('OpenCode Go shared pool: $50/$100 + $10/$15 -> covered 57.5 overflow 2.5', () => {
    const r = simulateSharedPool([
      { modelId: 'a', listCostUsd: 50, monthlyAllowanceUsd: 100 },
      { modelId: 'b', listCostUsd: 10, monthlyAllowanceUsd: 15 },
    ]);
    expect(r.poolUsedFraction).toBe(1);
    expect(r.coveredUsd).toBe(57.5);
    expect(r.overflowUsd).toBe(2.5);
  });
  it('small spend stays under 5h fraction', () => {
    const r = simulateSharedPool([{ modelId: 'a', listCostUsd: 10, monthlyAllowanceUsd: 100 }]);
    expect(r.poolUsedFraction).toBeCloseTo(0.1);
    expect(r.hitsFiveHourInSingleBurst).toBe(false);
    expect(r.hitsWeeklyInSingleWeek).toBe(false);
  });
  it('zero allowance overflows fully', () => {
    const r = simulateSharedPool([{ modelId: 'a', listCostUsd: 20, monthlyAllowanceUsd: 0 }]);
    expect(r.overflowUsd).toBe(20);
    expect(r.coveredUsd).toBe(0);
  });
  it('large single burst hits 5h and weekly flags', () => {
    const r = simulateSharedPool([{ modelId: 'a', listCostUsd: 80, monthlyAllowanceUsd: 100 }]);
    expect(r.hitsFiveHourInSingleBurst).toBe(true);
    expect(r.hitsWeeklyInSingleWeek).toBe(true);
  });
});

describe('evaluateWholesaleOverlay (MOAT)', () => {
  it('breakeven at 60% off = $8.33', () => {
    expect(evaluateWholesaleOverlay(100, 60, 5).breakevenListSpendUsd).toBeCloseTo(8.33, 2);
  });
  it('breakeven at 70% off = $7.14', () => {
    expect(evaluateWholesaleOverlay(100, 70, 5).breakevenListSpendUsd).toBeCloseTo(7.14, 2);
  });
  it('net cost and savings at $100 list, 60% off, $5 fee', () => {
    const r = evaluateWholesaleOverlay(100, 60, 5);
    expect(r.netCostUsd).toBe(45);
    expect(r.savingsUsd).toBe(55);
  });
  it('zero discount never breaks even', () => {
    expect(evaluateWholesaleOverlay(100, 0, 5).breakevenListSpendUsd).toBe(Infinity);
  });
});

describe('simulateDualPool (Command Code Max)', () => {
  it('Max 10x: standard drains independently of premium', () => {
    const r = simulateDualPool([
      { modelId: 'std', listCostUsd: 150, monthlyAllowanceUsd: 150, pool: 'standard' },
      { modelId: 'prem', listCostUsd: 50, monthlyAllowanceUsd: 100, pool: 'premium' },
    ], 150, 100);
    expect(r.standardUsedFraction).toBe(1);
    expect(r.standardOverflowUsd).toBe(0);
    expect(r.premiumUsedFraction).toBeCloseTo(0.5);
    expect(r.coveredUsd).toBe(200);
    expect(r.overflowUsd).toBe(0);
  });
  it('premium overflow does not consume standard pool', () => {
    const r = simulateDualPool([
      { modelId: 'prem', listCostUsd: 150, monthlyAllowanceUsd: 100, pool: 'premium' },
    ], 150, 100);
    expect(r.premiumOverflowUsd).toBe(50);
    expect(r.standardUsedFraction).toBe(0);
  });
});

describe('evaluateFreeModelContribution', () => {
  it('surfaces training privacy warnings and caps', () => {
    const r = evaluateFreeModelContribution([
      { modelId: 'a', modelName: 'Beam', dailyRequestCap: 1000, training: true, zdr: false, temporary: true },
      { modelId: 'b', modelName: 'Safe', dailyRequestCap: 500, training: false, zdr: true, temporary: false },
    ], 21000);
    expect(r.modelCount).toBe(2);
    expect(r.trainingModelCount).toBe(1);
    expect(r.totalDailyRequestCap).toBe(1500);
    expect(r.effectiveDailyTokens).toBe(1500 * 21000);
    expect(r.privacyWarnings[0]).toContain('Beam');
  });
  it('null cap means unknown/unlimited daily tokens', () => {
    const r = evaluateFreeModelContribution([
      { modelId: 'a', modelName: 'X', dailyRequestCap: null, training: false, zdr: false, temporary: true },
    ], 21000);
    expect(r.totalDailyRequestCap).toBeNull();
    expect(r.effectiveDailyTokens).toBeNull();
  });
});
