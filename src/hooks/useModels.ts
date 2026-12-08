import { useEffect, useState } from 'react';
import type { NormalizedModel } from '../lib/types';
import { CatalogV2Schema, type NormalizedModelV2 } from '../lib/schemas.js';
import { computeTimeBlendedRate } from '../lib/pricing-v2.js';

/** v2 adapter: catalog.json models -> legacy NormalizedModel shape consumed by ported tools. */
export function adaptV2Model(m: NormalizedModelV2): NormalizedModel {
  // Variable-priced routers carry null input/output (OpenRouter -1 sentinel):
  // they are NOT free. blendedCost 0 marks them unpriced; consumers already
  // guard blendedCost > 0 for ranking/yield math.
  const variablePriced = m.pricing.input == null || m.pricing.output == null;
  const blendedCost = variablePriced ? 0 : (3 * (m.pricing.input ?? 0) + (m.pricing.output ?? 0)) / 4;
  const agentBlendedCost = variablePriced ? 0 : computeTimeBlendedRate(m.pricing.input ?? 0, m.pricing.output ?? 0, m.pricing.cacheRead, null, 0, 0.75);
  return {
    id: m.id,
    name: m.name,
    provider: m.provider ?? 'unknown',
    series: 'other',
    releasedAt: null,
    createdUnix: null,
    unbenchmarked: m.codingIndex == null && m.intelligenceIndex == null,
    modality: 'text',
    contextWindow: m.contextLength ?? 0,
    maxOutput: m.maxOutput ?? 0,
    pricing: {
      input: m.pricing.input ?? 0,
      output: m.pricing.output ?? 0,
      cachedInput: m.pricing.cacheRead,
      cachedInputWrite: m.pricing.cacheWrite,
      reasoning: null,
      webSearch: null,
    },
    blendedCost,
    agentBlendedCost,
    costPer1kRequests: agentBlendedCost * 21,
    benchmarks: {
      intelligenceIndex: m.intelligenceIndex ?? null,
      codingIndex: m.codingIndex ?? null,
      agenticIndex: (m as { agenticIndex?: number | null }).agenticIndex ?? null,
      valueScore: (m as { valueScore?: number | null }).valueScore ?? null,
    },
    // catalog schema carries agenticIndex on benchmarks; model-level rows do not
    reasoning: null,
    isFree: !variablePriced && m.pricing.input === 0 && m.pricing.output === 0,
  } as NormalizedModel;
}

export function useModels() {
  const [models, setModels] = useState<NormalizedModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/catalog.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`catalog HTTP ${r.status}`))))
      .then((data) => {
        if (cancelled) return;
        const parsed = CatalogV2Schema.safeParse(data);
        const raw: NormalizedModelV2[] = parsed.success ? parsed.data.models : (data?.models ?? []);
        setModels(raw.map(adaptV2Model));
        setLoading(false);
      })
      .catch((e) => { if (!cancelled) { setError(String(e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  return { models, loading, error };
}
