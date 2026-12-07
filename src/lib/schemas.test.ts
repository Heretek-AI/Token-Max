import { describe, it, expect } from 'vitest';
import {
  OpenCodeGoModelSchema, ProviderV2Schema, CatalogV2Schema,
  RollingWindowSchema, WholesaleDiscountSchema, PeakScheduleSchema,
} from './schemas.js';

const deepseekPeak = {
  id: 'deepseek-v4.1-flash',
  name: 'DeepSeek V4.1 Flash 1017',
  canonical_id: 'deepseek/deepseek-v4.1-flash-1017',
  type: 'chat',
  open_weights: true,
  release_date: '2026-10-17',
  limit: { context: 1000000, output: 384000 },
  cost: {
    text: {
      input: { price: 0.15, cache: { read: 0.003 } },
      output: { price: 0.6 },
    },
    multipliers: [
      {
        when: {
          utc_days: { in: ['mon','tue','wed','thu','fri'] },
          any: [
            { all: [{ utc_hours: { gte: '01:00' } }, { utc_hours: { lt: '04:00' } }] },
            { all: [{ utc_hours: { gte: '06:00' } }, { utc_hours: { lt: '10:00' } }] },
          ],
        },
        factor: 2,
      },
    ],
  },
  go: { monthly_usage: { go: 100, 'go-plus': 200, 'go-teams': 105 }, training: false, zdr: true },
};

describe('schemas v2', () => {
  it('parses DeepSeek peak fixture', () => {
    const m = OpenCodeGoModelSchema.parse(deepseekPeak);
    expect(m.id).toBe('deepseek-v4.1-flash');
    expect(m.go?.monthly_usage?.go).toBe(100);
  });

  it('parses gpt-5.6-luna cache.write object (not number)', () => {
    const luna = {
      id: 'gpt-5.6-luna', type: 'chat',
      cost: { text: { input: { price: 0.5, cache: { read: 0.02, write: { '30m': 0.25, '12h': 0.5 } } }, output: { price: 1 } } },
      go: { monthly_usage: { go: 20 }, training: false, zdr: true },
    };
    expect(() => OpenCodeGoModelSchema.parse(luna)).not.toThrow();
    const parsed = OpenCodeGoModelSchema.parse(luna);
    expect(parsed.cost).toBeDefined();
  });

  it('parses beam-contributor free model with null monthly_usage and no cost.text', () => {
    const beam = {
      id: 'beam-contributor', type: 'chat',
      cost: { input: {}, output: {} },
      go: { monthly_usage: null, training: true, zdr: false, featured: true },
    };
    const m = OpenCodeGoModelSchema.parse(beam);
    expect(m.go?.monthly_usage).toBeNull();
  });

  it('validates PeakSchedule and computes days/windows', () => {
    const s = PeakScheduleSchema.parse({ days: ['mon','tue','wed','thu','fri'], utcWindows: [{start:'01:00',end:'04:00'},{start:'06:00',end:'10:00'}], multiplier: 2 });
    expect(s.utcWindows).toHaveLength(2);
    expect(s.multiplier).toBe(2);
  });

  it('validates WholesaleDiscount', () => {
    const d = WholesaleDiscountSchema.parse({ modelId:'glm-5.3-flash', modelName:'GLM-5.3 Flash', discountPct:70, memberInput:0.045, memberOutput:0.15, directInput:0.15, directOutput:0.5, offPeakOnly:false });
    expect(d.discountPct).toBe(70);
  });

  it('validates RollingWindow with nulls (MOAT)', () => {
    const r = RollingWindowSchema.parse({ fiveHourFraction:null, fiveHourUsd:null, weeklyFraction:null, weeklyUsd:null, resetMode:'none', paygOverflowExempt:true });
    expect(r.paygOverflowExempt).toBe(true);
  });

  it('validates a minimal ProviderV2', () => {
    const p = ProviderV2Schema.parse({
      id:'test', name:'Test', category:'coding-router', url:'https://example.com',
      sourceUrls:['https://example.com'], syncMode:'manual', lastVerified:'2026-12-07',
      stackingPolicy:'unknown', dataTraining:'no', ipIndemnity:true, gotchas:[], tosHighlights:[],
      tiers:[{ name:'Go', monthlyPrice:10, poolArchitecture:'shared-proportional', monthlyCreditsUsd:100,
        modelAllowances:{ 'a':100 },
        rollingWindows:{ fiveHourFraction:0.2, fiveHourUsd:20, weeklyFraction:0.5, weeklyUsd:50, resetMode:'rolling-from-first-use', paygOverflowExempt:true },
        freeModels:[], models:['a'] }],
    });
    expect(p.tiers[0].monthlyCreditsUsd).toBe(100);
  });

  it('validates a minimal CatalogV2', () => {
    const c = CatalogV2Schema.parse({
      schemaVersion:2, generatedAt:'2026-12-07T00:00:00Z',
      sources:{ openrouter:{status:'ok',updatedAt:'2026-12-07',itemCount:470} },
      providers:[], models:[{id:'m1',name:'M1',pricing:{input:0.1,output:0.2,cacheRead:null,cacheWrite:null},codingIndex:80}],
      benchmarks:[{name:'M1',codingIndex:80,intelligenceIndex:70}],
    });
    expect(c.schemaVersion).toBe(2);
    expect(c.models[0].codingIndex).toBe(80);
  });

  it('rejects invalid lastVerified format', () => {
    expect(() => ProviderV2Schema.parse({
      id:'x', name:'X', category:'coding-router', url:'https://x', sourceUrls:[], syncMode:'manual',
      lastVerified:'2026/12/07', stackingPolicy:'unknown', dataTraining:'', ipIndemnity:true,
      gotchas:[], tosHighlights:[], tiers:[],
    })).toThrow();
  });
});
