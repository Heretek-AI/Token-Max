import type { PeakSchedule, FreeModelRule } from './schemas.js';
import { AGENT_REQUEST_INPUT_TOKENS, AGENT_REQUEST_OUTPUT_TOKENS, DEFAULT_CACHE_RATE } from './estimate-constants.js';

function parseUtcTime(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
}

/** Exact weekly fraction of peak hours. Mon-Fri 01:00-04:00 + 06:00-10:00 UTC = 5*7/168. */
export function computePeakShareFromSchedule(schedule: PeakSchedule): number {
  const days = schedule.days?.length ?? 0;
  const windowHours = (schedule.utcWindows ?? []).reduce((acc, w) => {
    const end = parseUtcTime(w.end);
    const start = parseUtcTime(w.start);
    return acc + Math.max(0, end - start);
  }, 0);
  const share = (days * windowHours) / 168;
  return Number(Math.min(1, Math.max(0, share)).toFixed(6));
}

/**
 * Effective blended $/1M tokens at the standard 20:1 agentic ratio.
 * Input tokens are split by cacheHitRate between list input price and cache-read price;
 * peak share of traffic pays the schedule multiplier, the rest pays list.
 */
export function computeTimeBlendedRate(
  input: number,
  output: number,
  cacheRead: number | null,
  schedule: PeakSchedule | null,
  customPeakShare?: number,
  cacheHitRate?: number,
): number {
  const hit = cacheHitRate ?? DEFAULT_CACHE_RATE;
  const effectiveInput = (1 - hit) * input + hit * (cacheRead ?? input);
  const peakShare = customPeakShare ?? (schedule ? computePeakShareFromSchedule(schedule) : 0);
  const multiplier = schedule?.multiplier ?? 1;
  const weighted = (1 - peakShare) * 1 + peakShare * multiplier;
  const inTok = AGENT_REQUEST_INPUT_TOKENS;
  const outTok = AGENT_REQUEST_OUTPUT_TOKENS;
  const blended = ((inTok * effectiveInput + outTok * output) / (inTok + outTok)) * weighted;
  return Number(blended.toFixed(6));
}

export interface SharedPoolResult {
  poolUsedFraction: number;
  coveredUsd: number;
  overflowUsd: number;
  hitsFiveHourInSingleBurst: boolean;
  hitsWeeklyInSingleWeek: boolean;
}

export function simulateSharedPool(
  items: Array<{ modelId: string; listCostUsd: number; monthlyAllowanceUsd: number }>,
  fiveHourFraction = 0.2,
  weeklyFraction = 0.5,
): SharedPoolResult {
  let poolUsedFraction = 0;
  let coveredUsd = 0;
  let overflowUsd = 0;
  for (const item of items) {
    if (item.monthlyAllowanceUsd <= 0) {
      overflowUsd += item.listCostUsd;
      continue;
    }
    const neededFraction = item.listCostUsd / item.monthlyAllowanceUsd;
    const remainingFraction = Math.max(0, 1 - poolUsedFraction);
    if (neededFraction <= remainingFraction) {
      poolUsedFraction += neededFraction;
      coveredUsd += item.listCostUsd;
    } else {
      const coveredPart = remainingFraction * item.monthlyAllowanceUsd;
      coveredUsd += coveredPart;
      overflowUsd += item.listCostUsd - coveredPart;
      poolUsedFraction = 1;
    }
  }
  return {
    poolUsedFraction: Number(poolUsedFraction.toFixed(6)),
    coveredUsd: Number(coveredUsd.toFixed(2)),
    overflowUsd: Number(overflowUsd.toFixed(2)),
    hitsFiveHourInSingleBurst: poolUsedFraction > fiveHourFraction,
    hitsWeeklyInSingleWeek: poolUsedFraction > weeklyFraction,
  };
}

export interface DualPoolResult {
  standardUsedFraction: number;
  premiumUsedFraction: number;
  coveredUsd: number;
  overflowUsd: number;
  standardCoveredUsd: number;
  premiumCoveredUsd: number;
  standardOverflowUsd: number;
  premiumOverflowUsd: number;
}

/** Partitioned dual pools (Command Code Max): standard and premium drain independently. */
export function simulateDualPool(
  items: Array<{ modelId: string; listCostUsd: number; monthlyAllowanceUsd: number; pool: 'standard' | 'premium' }>,
  standardUsd: number,
  premiumUsd: number,
): DualPoolResult {
  void standardUsd;
  void premiumUsd;
  const std = simulateSharedPool(items.filter((i) => i.pool === 'standard').map(({ modelId, listCostUsd, monthlyAllowanceUsd }) => ({ modelId, listCostUsd, monthlyAllowanceUsd })));
  const prem = simulateSharedPool(items.filter((i) => i.pool === 'premium').map(({ modelId, listCostUsd, monthlyAllowanceUsd }) => ({ modelId, listCostUsd, monthlyAllowanceUsd })));
  return {
    standardUsedFraction: std.poolUsedFraction,
    premiumUsedFraction: prem.poolUsedFraction,
    coveredUsd: Number((std.coveredUsd + prem.coveredUsd).toFixed(2)),
    overflowUsd: Number((std.overflowUsd + prem.overflowUsd).toFixed(2)),
    standardCoveredUsd: std.coveredUsd,
    premiumCoveredUsd: prem.coveredUsd,
    standardOverflowUsd: std.overflowUsd,
    premiumOverflowUsd: prem.overflowUsd,
  };
}

export interface WholesaleOverlayResult {
  netCostUsd: number;
  savingsUsd: number;
  breakevenListSpendUsd: number;
  effectiveMultiplier: number;
}

export function evaluateWholesaleOverlay(
  monthlyListSpendUsd: number,
  avgDiscountPct: number,
  membershipFeeUsd: number,
): WholesaleOverlayResult {
  const frac = avgDiscountPct / 100;
  const discountedSpend = monthlyListSpendUsd * (1 - frac);
  const netCostUsd = Number((membershipFeeUsd + discountedSpend).toFixed(2));
  const savingsUsd = Number((monthlyListSpendUsd - netCostUsd).toFixed(2));
  const breakevenListSpendUsd = frac > 0 ? Number((membershipFeeUsd / frac).toFixed(2)) : Infinity;
  const effectiveMultiplier = netCostUsd > 0 ? Number((monthlyListSpendUsd / netCostUsd).toFixed(4)) : 0;
  return { netCostUsd, savingsUsd, breakevenListSpendUsd, effectiveMultiplier };
}

export interface FreeModelContribution {
  modelCount: number;
  trainingModelCount: number;
  zdrModelCount: number;
  totalDailyRequestCap: number | null;
  effectiveDailyTokens: number | null;
  privacyWarnings: string[];
}

export function evaluateFreeModelContribution(freeModels: FreeModelRule[], avgTokensPerReq: number): FreeModelContribution {
  const privacyWarnings: string[] = [];
  let trainingModelCount = 0;
  let zdrModelCount = 0;
  let totalCap: number | null = 0;
  for (const m of freeModels) {
    if (m.training) {
      trainingModelCount++;
      privacyWarnings.push(`${m.modelName}: training on your data (no ZDR)`);
    }
    if (m.zdr) zdrModelCount++;
    if (m.dailyRequestCap == null) totalCap = null;
    else if (totalCap != null) totalCap += m.dailyRequestCap;
  }
  return {
    modelCount: freeModels.length,
    trainingModelCount,
    zdrModelCount,
    totalDailyRequestCap: totalCap,
    effectiveDailyTokens: totalCap == null ? null : totalCap * avgTokensPerReq,
    privacyWarnings,
  };
}
