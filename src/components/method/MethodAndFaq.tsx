import type { CatalogV2 } from '../../lib/schemas.js';
import { FreshnessBadge } from '../shared/FreshnessBadge.js';

export function MethodAndFaq({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  return (
    <div className="px-4 py-4">
      <h2 className="text-xl font-bold">Method &amp; FAQ</h2>
      <div className="tm-card mt-3 space-y-3 p-4 text-sm leading-relaxed">
        <p><strong>Agentic blend (20:1).</strong> Every effective-rate calculation assumes the standard agent request from <code>data/estimate-constants.json</code>: 20,000 input + 1,000 output tokens. Input tokens split by the selected cache-hit rate between list input price and cache-read price; the remainder pays list. Chat 3:1 blends are not used for budget yields.</p>
        <p><strong>Shared proportional pool.</strong> OpenCode Go/Plus/Teams and Command Code Go/GOAT/Pro draw from one meter: pool fraction = Σ(listCost<sub>i</sub> / allowance<sub>i</sub>). There are no independent per-model allowances for these tiers — spending $50 against a $100 allowance plus $10 against a $15 allowance exhausts 116% of the meter (57.5 covered, 2.5 overflow).</p>
        <p><strong>UTC peak schedules.</strong> Providers with time-of-day multipliers (e.g. DeepSeek V4.1 Flash on OpenCode Go: Mon–Fri 01:00–04:00 + 06:00–10:00 UTC at 2×) contribute an exact peak share = Σ(days × window hours)/168 (35/168 ≈ 20.83% for DeepSeek). The blended rate weights peak traffic by the multiplier.</p>
        <p><strong>Rolling windows &amp; overflow.</strong> 5-hour and weekly windows pace included credits only (open on first use, reset 5h/7d later). PAYG/MOAT overflow spend is never blocked and does not consume the remaining monthly pool.</p>
        <p><strong>MOAT wholesale.</strong> Membership ($5/mo annual, $10/mo monthly) unlocks member prices on discounted models; breakeven list spend = fee / discount fraction (e.g. $5/0.60 = $8.33/mo at 60% off).</p>
        <p><strong>Pareto dominance.</strong> A plan is Pareto-optimal when no other plan is both cheaper and higher-scoring. Composite scores follow (score/best)·100·w + (cheapest/cost)·100·(1−w).</p>
        <p><strong>Freshness.</strong> Tier-1 providers sync daily via API/scraper; Tier-2 manual providers keep their true <code>lastVerified</code> dates — badges show ≤14d fresh, 15–30d aging, &gt;30d stale. Negative sentinel prices (-1) from OpenRouter routers are clamped to $0 (variable pricing).</p>
      </div>
      <h3 className="mt-6 text-lg font-bold">Data Sources &amp; Freshness Audit</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm tnum">
          <thead><tr className="border-b" style={{ borderColor: 'var(--tm-line)' }}><th className="py-2 pr-3 text-left">Provider</th><th className="py-2 pr-3 text-left">Sync</th><th className="py-2 pr-3 text-left">Last verified</th><th className="py-2 pr-3 text-left">Freshness</th><th className="py-2 pr-3 text-left">Sources</th></tr></thead>
          <tbody>
            {catalog.providers.map((p) => (
              <tr key={p.id} className="border-b" style={{ borderColor: 'var(--tm-line)' }}>
                <td className="py-1.5 pr-3 font-medium">{p.name}</td>
                <td className="py-1.5 pr-3">{p.syncMode}</td>
                <td className="py-1.5 pr-3">{p.lastVerified}</td>
                <td className="py-1.5 pr-3"><FreshnessBadge lastVerified={p.lastVerified} /></td>
                <td className="py-1.5 pr-3">{p.sourceUrls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-2 underline">{new URL(u).hostname}</a>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="mt-6 text-lg font-bold">FAQ</h3>
      <div className="tm-card mt-2 space-y-2 p-4 text-sm">
        <p><strong>Why does my $100 pool buy different token counts per model?</strong> Because allowances are dollar-denominated per model and models price differently per token — the pool fraction, not tokens, is the constraint.</p>
        <p><strong>Is stacking allowed?</strong> Each provider carries a stacking policy (allowed/silent/prohibited/unknown) with evidence notes in the catalog; the Optimizer flags prohibited multi-account stacks unless you explicitly override.</p>
        <p><strong>Why is data stale for some providers?</strong> Tier-2 manual providers are only as fresh as their last human verification. The badge is honest by design — staleness is surfaced, never hidden by editing dates.</p>
      </div>
    </div>
  );
}
