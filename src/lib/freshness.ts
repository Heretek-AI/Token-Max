export type FreshnessTier = 'fresh' | 'aging' | 'stale';
export function freshnessTier(lastVerifiedIso: string, now: Date = new Date()): { tier: FreshnessTier; ageDays: number } {
  const verified = new Date(`${lastVerifiedIso}T00:00:00Z`).getTime();
  const ageMs = now.getTime() - verified;
  const ageDays = Math.max(0, Math.floor(ageMs / 86400000));
  const tier: FreshnessTier = ageDays <= 14 ? 'fresh' : ageDays <= 30 ? 'aging' : 'stale';
  return { tier, ageDays };
}
export function isStale(lastVerifiedIso: string, now: Date = new Date()): boolean {
  return freshnessTier(lastVerifiedIso, now).tier === 'stale';
}
