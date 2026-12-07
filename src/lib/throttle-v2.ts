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
interface SimState {
  monthlyRemaining: number | null;
  fiveSpend: number;
  fiveStart: number | null;
  weeklySpend: number;
  weeklyStart: number | null;
  throttledHours: number;
  overflowHours: number;
  coveredHours: number;
  coveredUsd: number;
  overflowUsd: number;
  uninterrupted: number;
  firstThrottleSeen: boolean;
  timeline: ThrottleHour[];
}

interface Caps {
  monthly: number | null;
  five: number | null;
  weekly: number | null;
}

function resetWindows(s: SimState, h: number): void {
  if (s.fiveStart != null && h - s.fiveStart >= 5) { s.fiveStart = null; s.fiveSpend = 0; }
  if (s.weeklyStart != null && h - s.weeklyStart >= 168) { s.weeklyStart = null; s.weeklySpend = 0; }
}

function isBlocked(s: SimState, caps: Caps, spend: number): boolean {
  const hasWindows = caps.five != null || caps.weekly != null;
  if (!hasWindows) return false;
  if (caps.five != null && s.fiveSpend + spend > caps.five + 1e-9) return true;
  if (caps.weekly != null && s.weeklySpend + spend > caps.weekly + 1e-9) return true;
  return caps.monthly != null && s.monthlyRemaining != null && spend > s.monthlyRemaining + 1e-9;
}

function applyCovered(s: SimState, h: number, spend: number): void {
  s.coveredHours++;
  s.coveredUsd += spend;
  if (s.monthlyRemaining != null) s.monthlyRemaining = Math.max(0, s.monthlyRemaining - spend);
  s.fiveStart ??= h;
  s.fiveSpend += spend;
  s.weeklyStart ??= h;
  s.weeklySpend += spend;
}

function stepHour(s: SimState, profile: ThrottleProfileV2, caps: Caps, h: number, spend: number, overflowEnabled: boolean): ThrottleHour['status'] {
  const hasWindows = caps.five != null || caps.weekly != null;
  let status: ThrottleHour['status'];
  if (!hasWindows && caps.monthly == null) {
    status = 'overflow';
    s.overflowHours++;
    s.overflowUsd += spend;
  } else if (isBlocked(s, caps, spend)) {
    if (overflowEnabled && profile.paygOverflowExempt) {
      status = 'overflow';
      s.overflowHours++;
      s.overflowUsd += spend;
    } else {
      status = 'throttled';
      s.throttledHours++;
    }
  } else {
    status = 'covered';
    applyCovered(s, h, spend);
  }
  if (!s.firstThrottleSeen) {
    if (status === 'covered') s.uninterrupted++;
    else s.firstThrottleSeen = true;
  }
  s.timeline.push({ hour: h, status, spendUsd: spend, monthlyRemainingUsd: s.monthlyRemaining, fiveHourSpendUsd: s.fiveSpend, weeklySpendUsd: s.weeklySpend });
  return status;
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
  const s: SimState = {
    monthlyRemaining: caps.monthly,
    fiveSpend: 0, fiveStart: null, weeklySpend: 0, weeklyStart: null,
    throttledHours: 0, overflowHours: 0, coveredHours: 0, coveredUsd: 0, overflowUsd: 0,
    uninterrupted: 0, firstThrottleSeen: false, timeline: [],
  };
  for (let h = 0; h < duration; h++) {
    resetWindows(s, h);
    stepHour(s, profile, caps, h, spend, overflowEnabled);
  }
  return {
    throttledHours: s.throttledHours,
    overflowHours: s.overflowHours,
    coveredHours: s.coveredHours,
    coveredUsd: Number(s.coveredUsd.toFixed(2)),
    overflowUsd: Number(s.overflowUsd.toFixed(2)),
    remainingMonthlyUsd: s.monthlyRemaining == null ? null : Number(s.monthlyRemaining.toFixed(2)),
    uninterruptedBurstHours: s.uninterrupted,
    timeline: s.timeline,
  };
}
