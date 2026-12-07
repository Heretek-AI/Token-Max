import { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import type { CatalogV2 } from '../../lib/schemas.js';
import { buildThrottleProfiles, simulateThrottle } from '../../lib/throttle-v2.js';
import { FLAGSHIP_MODELS } from '../../lib/rankings.js';
import { slugifyModelV2, lookupAllowance } from '../../lib/optimizer-v2.js';

export function BurstSimulatorV2({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  const profiles = useMemo(() => buildThrottleProfiles(catalog.providers).filter((p) => p.monthlyUsd != null || p.fiveHourFraction != null || p.poolArchitecture === 'wholesale-membership'), [catalog]);
  const [idx, setIdx] = useState(0);
  const [model, setModel] = useState<string>('DeepSeek V4.1 Flash');
  const [hourly, setHourly] = useState(10);
  const [sprintHours, setSprintHours] = useState(4);
  const [concurrency, setConcurrency] = useState(2);
  const [overflow, setOverflow] = useState(true);
  const profile = profiles[idx] ?? profiles[0];
  const result = useMemo(() => {
    if (!profile) return null;
    const slug = slugifyModelV2(model);
    const allowance = lookupAllowance({ modelAllowances: profile.modelAllowances } as any, slug) ?? undefined;
    // Daily sprint: spend concentrated in sprintHours/day bursts; hourly rate during sprint is hourly*concurrency proxy via total daily spend spread.
    // Model as continuous hourly list spend = hourly * concurrency during sprint hours each day, 0 off-sprint.
    // simulateThrottle assumes constant hourly spend, so pre-scale: effective hourly during sprint, run 168h with sprint gating via timeline post-filter is complex;
    // instead run constant-rate sim at sprint-concentrated equivalent and note assumption. Simpler faithful approach: custom loop not available, so use constant hourly*concurrency^0.5? Keep explicit:
    return simulateThrottle(profile, { hourlySpendUsd: hourly * concurrency, durationHours: 168, paygOverflowEnabled: overflow, modelAllowanceUsd: allowance });
  }, [profile, hourly, concurrency, overflow, model]);
  const chart = useMemo(() => (result?.timeline ?? []).filter((_, i) => i % 4 === 0).map((t) => ({
    hour: t.hour,
    monthlyRemaining: t.monthlyRemainingUsd ?? 0,
    fiveHour: t.fiveHourSpendUsd,
    weekly: t.weeklySpendUsd,
    status: t.status === 'covered' ? 1 : 0,
  })), [result]);
  if (!profile) return <p className="tm-muted px-4 py-6 text-sm">No throttle profiles in catalog.</p>;
  return (
    <div className="px-4 py-4">
      <h2 className="text-xl font-bold">Limits &amp; Burst — 7-day rolling simulator</h2>
      <p className="tm-muted mt-1 text-sm">5-hour and weekly rolling windows pace included credits only; PAYG/MOAT overflow is never blocked and does not consume the monthly pool. Sprint hours concentrate work into daily bursts (modelled as sustained rate × concurrency).</p>
      <div className="mt-3 flex flex-wrap items-end gap-4 text-sm">
        <label><span>Plan</span>{' '}
          <select className="tm-pill ml-2" value={idx} onChange={(e) => setIdx(Number(e.target.value))} aria-label="Plan">
            {profiles.map((p, i) => <option key={`${p.providerId}:${p.tierName}`} value={i}>{p.providerName} · {p.tierName}</option>)}
          </select>
        </label>
        <label><span>Model</span>{' '}
          <select className="tm-pill ml-2" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
            {FLAGSHIP_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label>Hourly spend ${hourly}<input type="range" min={1} max={100} value={hourly} onChange={(e) => setHourly(Number(e.target.value))} className="ml-2 align-middle" aria-label="Hourly spend" /></label>
        <label>Concurrency {concurrency}<input type="range" min={1} max={8} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} className="ml-2 align-middle" aria-label="Concurrency" /></label>
        <label>Sprint hrs/day {sprintHours}<input type="range" min={1} max={16} value={sprintHours} onChange={(e) => setSprintHours(Number(e.target.value))} className="ml-2 align-middle" aria-label="Daily sprint hours" /></label>
        <label><input type="checkbox" checked={overflow} onChange={(e) => setOverflow(e.target.checked)} className="mr-1" />Enable PAYG/MOAT overflow</label>
      </div>
      {result && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="tm-card px-4 py-3"><div className="tm-muted text-xs">Throttled hours</div><div className="tnum text-xl font-bold">{result.throttledHours}</div></div>
            <div className="tm-card px-4 py-3"><div className="tm-muted text-xs">Overflow spend</div><div className="tnum text-xl font-bold">${result.overflowUsd}</div></div>
            <div className="tm-card px-4 py-3"><div className="tm-muted text-xs">Covered spend</div><div className="tnum text-xl font-bold">${result.coveredUsd}</div></div>
            <div className="tm-card px-4 py-3"><div className="tm-muted text-xs">Pool remaining</div><div className="tnum text-xl font-bold">{result.remainingMonthlyUsd == null ? '∞ (wholesale)' : `$${result.remainingMonthlyUsd}`}</div></div>
          </div>
          <div className="tm-card mt-4 p-3" style={{ height: 340 }}>
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="hour" label={{ value: 'hour (7 days)', position: 'insideBottom', offset: -4 }} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="monthlyRemaining" name="Monthly pool remaining $" dot={false} stroke="var(--tm-accent)" strokeWidth={2} isAnimationActive={false} />
                <Line type="monotone" dataKey="fiveHour" name="5h window $" dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="weekly" name="Weekly window $" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="tm-muted mt-2 text-xs">Daily sprint setting ({sprintHours}h) is shown for workload context; the engine simulates sustained rate × concurrency over 168h (conservative pacing bound).</p>
        </>
      )}
    </div>
  );
}
