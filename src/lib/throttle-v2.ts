import type { ProviderV2, PlanTierV2 } from './schemas.js';

export interface ThrottleProfileV2 {
  providerId: string;
  providerName: string;
  tierName: string;
  monthlyPrice: number | null;
  /** Monthly included pool in USD (list value), or null when per-model only. */
  monthlyUsd: number | null;
  fiveHourUsd: number | null;
  fiveHourFraction: number | null;
  weeklyUsd: number | null;
  weeklyFraction: number | null;
  paygOverflowExempt: boolean;
  poolArchitecture: string;
  /** Reference per-model allowance (modelId) used when monthlyUsd is null and a model is specified. */
  modelAllowances: Record<string, number>;
}

export function buildThrottleProfile(provider: ProviderV2, tier: PlanTierV2): ThrottleProfileV2 {
  const rw = tier.rollingWindows;
  return {
    providerId: provider.id,
    providerName: provider.name,
    tierName: tier.name,
    monthlyPrice: tier.monthlyPrice,
    monthlyUsd: tier.monthlyCreditsUsd,
    fiveHourUsd: rw.fiveHourUsd,
    fiveHourFraction: rw.fiveHourFraction,
    weeklyUsd: rw.weeklyUsd,
    weeklyFraction: rw.weeklyFraction,
    paygOverflowExempt: rw.paygOverflowExempt,
    poolArchitecture: tier.poolArchitecture,
    modelAllowances: tier.modelAllowances ?? {},
  };
}

/** Derive every throttle profile dynamically from ProviderV2[] (no hardcoded array). */
export function buildThrottleProfiles(providers: ProviderV2[]): ThrottleProfileV2[] {
  const out: ThrottleProfileV2[] = [];
  for (const p of providers) for (const t of p.tiers) out.push(buildThrottleProfile(p, t));
  return out;
}

export function findProfile(profiles: ThrottleProfileV2[], providerId: string, tierName: string): ThrottleProfileV2 | undefined {
  return profiles.find((x) => x.providerId === providerId && x.tierName.toLowerCase() === tierName.toLowerCase());
}

export interface ThrottleHour {
  hour: number;
  status: 'covered' | 'throttled' | 'overflow';
  spendUsd: number;
  monthlyRemainingUsd: number | null;
  fiveHourSpendUsd: number;
  weeklySpendUsd: number;
}

export interface ThrottleSimResult {
  throttledHours: number;
  overflowHours: number;
  coveredHours: number;
  coveredUsd: number;
  overflowUsd: number;
  remainingMonthlyUsd: number | null;
  uninterruptedBurstHours: number;
  timeline: ThrottleHour[];
}

export interface ThrottleSimOptions {
  hourlySpendUsd: number;
  durationHours?: number;
  paygOverflowEnabled?: boolean;
  /** Per-model monthly allowance (USD) — becomes the monthly pool when profile.monthlyUsd is null. */
  modelAllowanceUsd?: number;
}

function resolveCaps(profile: ThrottleProfileV2, modelAllowanceUsd?: number): { monthly: number | null; five: number | null; weekly: number | null } {
  const monthly = profile.monthlyUsd ?? modelAllowanceUsd ?? null;
  const five = profile.fiveHourUsd ?? (profile.fiveHourFraction != null && monthly != null ? profile.fiveHourFraction * monthly : null);
  const weekly = profile.weeklyUsd ?? (profile.weeklyFraction != null && monthly != null ? profile.weeklyFraction * monthly : null);
  return { monthly, five, weekly };
}

/**
 * 7-day (168h default) hourly simulation.
 * 5h window: opens on first covered spend, resets 5h later.
 * Weekly window: opens on first covered spend, resets 168h later.
 * Overflow (when exempt + enabled): excess spend routes to PAYG, never blocked,
 * and does NOT consume monthly pool or window budget (preserved for reset).
 */
export function simulateThrottle(profile: ThrottleProfileV2, opts: ThrottleSimOptions): ThrottleSimResult {
  const duration = opts.durationHours ?? 168;
  const spend = opts.hourlySpendUsd;
  const overflowEnabled = opts.paygOverflowEnabled ?? false;
  const caps = resolveCaps(profile, opts.modelAllowanceUsd);
  const hasWindows = caps.five != null || caps.weekly != null;

  let monthlyRemaining: number | null = caps.monthly;
  let fiveSpend = 0;
  let fiveStart: number | null = null;
  let weeklySpend = 0;
  let weeklyStart: number | null = null;

  let throttledHours = 0;
  let overflowHours = 0;
  let coveredHours = 0;
  let coveredUsd = 0;
  let overflowUsd = 0;
  let uninterrupted = 0;
  let firstThrottleSeen = false;
  const timeline: ThrottleHour[] = [];

  for (let h = 0; h < duration; h++) {
    if (fiveStart != null && h - fiveStart >= 5) { fiveStart = null; fiveSpend = 0; }
    if (weeklyStart != null && h - weeklyStart >= 168) { weeklyStart = null; weeklySpend = 0; }

    const exceedsFive = hasWindows && caps.five != null && fiveSpend + spend > caps.five + 1e-9;
    const exceedsWeekly = hasWindows && caps.weekly != null && weeklySpend + spend > caps.weekly + 1e-9;
    const exceedsMonthly = monthlyRemaining != null && spend > monthlyRemaining + 1e-9;
    const blocked = exceedsFive || exceedsWeekly || exceedsMonthly;

    let status: ThrottleHour['status'];
    if (!hasWindows && monthlyRemaining == null) {
      // No windows and no pool (e.g. MOAT wholesale / pure PAYG): never throttled, spend is overflow/PAYG.
      status = 'overflow';
      overflowHours++;
      overflowUsd += spend;
    } else if (blocked) {
      if (overflowEnabled && profile.paygOverflowExempt) {
        status = 'overflow';
        overflowHours++;
        overflowUsd += spend;
      } else {
        status = 'throttled';
        throttledHours++;
      }
    } else {
      status = 'covered';
      coveredHours++;
      coveredUsd += spend;
      if (monthlyRemaining != null) monthlyRemaining = Math.max(0, monthlyRemaining - spend);
      if (fiveStart == null) fiveStart = h;
      fiveSpend += spend;
      if (weeklyStart == null) weeklyStart = h;
      weeklySpend += spend;
    }

    if (!firstThrottleSeen) {
      if (status === 'covered') uninterrupted++;
      else firstThrottleSeen = true;
    }
    timeline.push({
      hour: h,
      status,
      spendUsd: spend,
      monthlyRemainingUsd: monthlyRemaining,
      fiveHourSpendUsd: fiveSpend,
      weeklySpendUsd: weeklySpend,
    });
  }

  return {
    throttledHours,
    overflowHours,
    coveredHours,
    coveredUsd: Number(coveredUsd.toFixed(2)),
    overflowUsd: Number(overflowUsd.toFixed(2)),
    remainingMonthlyUsd: monthlyRemaining == null ? null : Number(monthlyRemaining.toFixed(2)),
    uninterruptedBurstHours: uninterrupted,
    timeline,
  };
}
