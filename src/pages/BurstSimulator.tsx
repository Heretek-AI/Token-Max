import { useMemo, useState } from 'react';
import { simulateThrottle, type ThrottleProfileV2 } from '../lib/throttle-v2';

// Interim page (replaced by BurstSimulatorV2 in Milestone 10).
// Profiles are derived via the v2 dynamic builder shapes; full catalog wiring lands in M10.
const PROFILES: ThrottleProfileV2[] = [
  { providerId: 'commandcode', providerName: 'CommandCode', tierName: 'GOAT', monthlyPrice: 10, monthlyUsd: 100, fiveHourUsd: 20, fiveHourFraction: 0.2, weeklyUsd: 50, weeklyFraction: 0.5, paygOverflowExempt: true, poolArchitecture: 'shared-proportional', modelAllowances: {} },
  { providerId: 'commandcode', providerName: 'CommandCode', tierName: 'MOAT Membership', monthlyPrice: 5, monthlyUsd: null, fiveHourUsd: null, fiveHourFraction: null, weeklyUsd: null, weeklyFraction: null, paygOverflowExempt: true, poolArchitecture: 'wholesale-membership', modelAllowances: {} },
  { providerId: 'opencode', providerName: 'OpenCode', tierName: 'Go', monthlyPrice: 10, monthlyUsd: 100, fiveHourUsd: 20, fiveHourFraction: 0.2, weeklyUsd: 50, weeklyFraction: 0.5, paygOverflowExempt: true, poolArchitecture: 'shared-proportional', modelAllowances: {} },
];

export default function BurstSimulator() {
  const [profileIdx, setProfileIdx] = useState(0);
  const [hourly, setHourly] = useState(10);
  const [overflow, setOverflow] = useState(true);
  const profile = PROFILES[profileIdx];
  const result = useMemo(() => simulateThrottle(profile, { hourlySpendUsd: hourly, durationHours: 168, paygOverflowEnabled: overflow }), [profile, hourly, overflow]);
  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-2xl font-bold">Burst Simulator (v2 interim)</h1>
      <p className="mt-2 text-sm opacity-70">Rolling 5h + weekly windows with unthrottled PAYG overflow. Full simulator lands in M10.</p>
      <div className="mt-4 flex flex-wrap gap-4 items-end">
        <label className="text-sm">Plan
          <select className="ml-2 border rounded px-2 py-1" value={profileIdx} onChange={(e) => setProfileIdx(Number(e.target.value))}>
            {PROFILES.map((p, i) => <option key={i} value={i}>{p.providerName} {p.tierName}</option>)}
          </select>
        </label>
        <label className="text-sm">Hourly spend ${hourly}
          <input type="range" min={1} max={50} value={hourly} onChange={(e) => setHourly(Number(e.target.value))} className="ml-2" />
        </label>
        <label className="text-sm"><input type="checkbox" checked={overflow} onChange={(e) => setOverflow(e.target.checked)} className="mr-1" />Enable PAYG overflow</label>
      </div>
      <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="border rounded p-3"><div className="text-xs opacity-60">Throttled hours</div><div className="text-xl font-bold">{result.throttledHours}</div></div>
        <div className="border rounded p-3"><div className="text-xs opacity-60">Overflow spend</div><div className="text-xl font-bold">${result.overflowUsd}</div></div>
        <div className="border rounded p-3"><div className="text-xs opacity-60">Covered spend</div><div className="text-xl font-bold">${result.coveredUsd}</div></div>
        <div className="border rounded p-3"><div className="text-xs opacity-60">Remaining pool</div><div className="text-xl font-bold">{result.remainingMonthlyUsd == null ? '—' : `$${result.remainingMonthlyUsd}`}</div></div>
      </div>
    </div>
  );
}
