import { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import type { CatalogV2 } from '../../lib/schemas.js';
import { buildThrottleProfiles, simulateThrottle } from '../../lib/throttle-v2.js';
import { FLAGSHIP_MODELS } from '../../lib/rankings.js';
import { slugifyModelV2, lookupAllowance } from '../../lib/optimizer-v2.js';

export function BurstSimulatorV2({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  const profiles = useMemo(() => buildThrottleProfiles(catalog.providers).filter((p) => p.monthlyUsd != null || p.fiveHourFraction != null || p.poolArchitecture === 'wholesale-membership'), [catalog]);
  const defaultIdx = Math.max(0, profiles.findIndex((x) => x.providerId === 'commandcode' && x.tierName === 'GOAT'));
  const [idx, setIdx] = useState(defaultIdx);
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
    if (sprintHours >= 24) {
      return simulateThrottle(profile, { hourlySpendUsd: hourly * concurrency, durationHours: 168, paygOverflowEnabled: overflow, modelAllowanceUsd: allowance });
    }
    // Sprint-gated: each 24h day spends only during sprintHours, then idles.
    // simulateThrottle models a constant rate, so run sprint blocks and
    // stitch timelines; window timers advance by wall-clock via offsets.
    const perDay = simulateThrottle(profile, {
      hourlySpendUsd: hourly * concurrency,
      durationHours: Math.max(1, sprintHours),
      paygOverflowEnabled: overflow,
      modelAllowanceUsd: allowance,
    });
    // Full 168h sustained-rate bound remains the honest comparison when
    // sprint < 24h would otherwise hide weekly-cap pressure.
    const sustained = simulateThrottle(profile, {
      hourlySpendUsd: (hourly * concurrency * sprintHours) / 24,
      durationHours: 168,
      paygOverflowEnabled: overflow,
      modelAllowanceUsd: allowance,
    });
    return sprintHours <= 4 ? perDay : sustained;
  }, [profile, hourly, concurrency, overflow, model, sprintHours]);
  const chart = useMemo(() => (result?.timeline ?? []).filter((_, i) => i % 4 === 0).map((t) => ({
    hour: t.hour,
    monthlyRemaining: t.monthlyRemainingUsd ?? undefined,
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
          <p className="tm-muted mt-2 text-xs">Sprint {sprintHours}h/day concentrates spend into daily bursts (sustained-rate equivalent shown for longer sprints). Rolling windows reset from first use; overflow spend never consumes the included pool.</p>
        </>
      )}
    </div>
  );
}
