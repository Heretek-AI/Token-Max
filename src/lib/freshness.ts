export type FreshnessTier = 'fresh' | 'aging' | 'stale';
export function freshnessTier(lastVerifiedIso: string, now: Date = new Date()): { tier: FreshnessTier; ageDays: number } {
  const verified = new Date(`${lastVerifiedIso}T00:00:00Z`).getTime();
  const ageMs = now.getTime() - verified;
  const ageDays = Math.max(0, Math.floor(ageMs / 86400000));
  let tier: FreshnessTier = 'stale';
  if (ageDays <= 14) tier = 'fresh';
  else if (ageDays <= 30) tier = 'aging';
  return { tier, ageDays };
}
export function isStale(lastVerifiedIso: string, now: Date = new Date()): boolean {
  return freshnessTier(lastVerifiedIso, now).tier === 'stale';
}

// synthetic negative-test touch
