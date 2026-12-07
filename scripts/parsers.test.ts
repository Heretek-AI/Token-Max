import { describe, it, expect } from 'vitest';
import {
  parseCcUsage, parseMonthlyCreditsTable, parseMoat, parseFreeCatalogModels,
  extractPeakSchedules, goTextPricing, isFreeGoModel, normalizeOpenRouter, parseMoney,
} from './lib/parsers.js';

const USAGE_HTML = `<table><tr><th>Plan</th><th>Your cost</th><th>Monthly credits</th><th>5-hour cap</th><th>Weekly cap</th></tr>
<tr><td>Go</td><td>$1</td><td>$10 of usage</td><td>$2</td><td>$5</td></tr>
<tr><td>GOAT</td><td>$10</td><td>Up to $100 of usage</td><td>Up to $20</td><td>Up to $50</td></tr></table>`;

const CREDITS_HTML = `<table><tr><th>Model</th><th>Input</th><th>Monthly credits</th></tr>
<tr><td><span class="truncate">DeepSeek V4.1 Flash (latest)</span></td><td>$0.15</td><td>$100</td></tr>
<tr><td><span class="truncate">GLM-5.3 Flash</span></td><td>$0.15</td><td>$100</td></tr></table>`;

const CATALOG_HTML = `<table><tr><th>Model</th><th>Context</th><th>Input</th><th>Output</th></tr>
<tr><td><span class="truncate">Tinsel Alpha</span><a>Free</a></td><td>1M</td><td>Free</td><td>Free</td></tr>
<tr><td><span class="truncate">Paid Model</span></td><td>1M</td><td>$0.30</td><td>$1.00</td></tr></table>`;

// MOAT: column 1 model is <th>, discount is first td with unicode minus
const MOAT_HTML = `<table><tr><th>Off</th><th>$ per 1M</th><th>MOAT</th><th>Direct</th><th>OpenRouter +5.5%</th></tr>
<tr><td>\u221270%</td><th scope="row"><a><span title="Z AI"><span>Zi</span></span><span translate="no">GLM-5.3 Flash</span><span>1.05M</span></a></th><td>$0.045 / $0.15</td><td>$0.15 / $0.50</td><td>$0.158 / $0.527</td></tr>
<tr><td>\u221260%</td><th scope="row"><a><span translate="no">DeepSeek V4.1 Flash</span><span>1M</span></a></th><td>Off-peak$0.06 / $0.24</td><td>Off-peak$0.15 / $0.60</td><td>Off-peak$0.158 / $0.633</td></tr>
<tr><td>\u2014</td><th scope="row"><a><span translate="no">Claude Opus 5</span><span>1M</span></a></th><td>$5.00 / $25.00</td><td>$5.00 / $25.00</td><td>$5.28 / $26.38</td></tr></table>`;

describe('parsers (offline fixtures)', () => {
  it('parseCcUsage extracts plan rows', () => {
    const rows = parseCcUsage(USAGE_HTML);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ plan: 'Go', monthlyPrice: 1, monthlyCredits: 10, fiveHourCap: 2, weeklyCap: 5 });
    expect(rows[1].monthlyCredits).toBe(100);
  });

  it('parseMonthlyCreditsTable extracts allowances', () => {
    const out = parseMonthlyCreditsTable(CREDITS_HTML);
    expect(out).toHaveLength(2);
    expect(out[0].allowanceUsd).toBe(100);
    expect(out[0].model).toContain('DeepSeek');
  });

  it('parseFreeCatalogModels finds Free input rows only', () => {
    const out = parseFreeCatalogModels(CATALOG_HTML);
    expect(out).toHaveLength(1);
    expect(out[0].modelName).toBe('Tinsel Alpha');
    expect(out[0].temporary).toBe(true);
  });

  it('parseMoat uses th model column and strips badges/context', () => {
    const { discounts, allModels } = parseMoat(MOAT_HTML);
    expect(allModels).toEqual(['GLM-5.3 Flash', 'DeepSeek V4.1 Flash', 'Claude Opus 5']);
    expect(discounts).toHaveLength(2);
    expect(discounts[0].discountPct).toBe(70);
    expect(discounts[0].memberInput).toBeCloseTo(0.045);
    expect(discounts[0].directOutput).toBeCloseTo(0.5);
    expect(discounts[1].offPeakOnly).toBe(true);
    expect(discounts[0].modelName).not.toContain('1.05M');
  });

  it('extractPeakSchedules parses DeepSeek UTC windows', () => {
    const model = {
      cost: { multipliers: [{ when: { utc_days: { in: ['mon','tue','wed','thu','fri'] }, any: [
        { all: [{ utc_hours: { gte: '01:00' } }, { utc_hours: { lt: '04:00' } }] },
        { all: [{ utc_hours: { gte: '06:00' } }, { utc_hours: { lt: '10:00' } }] },
      ] }, factor: 2 }] },
    };
    const s = extractPeakSchedules(model);
    expect(s).toHaveLength(1);
    expect(s[0].utcWindows).toEqual([{ start: '01:00', end: '04:00' }, { start: '06:00', end: '10:00' }]);
    expect(s[0].multiplier).toBe(2);
  });

  it('goTextPricing handles cache.write object and cost.input fallback', () => {
    const luna = { cost: { text: { input: { price: 0.2, cache: { read: 0.02, write: { '30m': 0.25, '12h': 0.5 } } }, output: { price: 1.2 } } } };
    const p = goTextPricing(luna);
    expect(p?.input).toBe(0.2);
    expect(p?.cacheRead).toBe(0.02);
    expect(p?.cacheWrite).toBe(0.25);
    const fallback = { cost: { input: { price: 0.1 }, output: { price: 0.3 } } };
    expect(goTextPricing(fallback)?.input).toBe(0.1);
  });

  it('isFreeGoModel detects null usage and zero price', () => {
    expect(isFreeGoModel({ go: { monthly_usage: null }, cost: { input: {}, output: {} } })).toBe(true);
    expect(isFreeGoModel({ go: { monthly_usage: { go: 100 } }, cost: { text: { input: { price: 0.15 }, output: { price: 0.6 } } } })).toBe(false);
    expect(isFreeGoModel({ go: { monthly_usage: { go: 100 } }, cost: { text: { input: { price: 0 }, output: { price: 0 } } } })).toBe(true);
  });

  it('normalizeOpenRouter converts per-token to per-1M', () => {
    const raw = { data: [{ id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', context_length: 1000000, pricing: { prompt: '0.00000015', completion: '0.0000006', input_cache_read: '0.000000003' } }] };
    const out = normalizeOpenRouter(raw);
    expect(out).toHaveLength(1);
    expect(out[0].pricing.input).toBeCloseTo(0.15);
    expect(out[0].pricing.output).toBeCloseTo(0.6);
    expect(out[0].pricing.cacheRead).toBeCloseTo(0.003);
    expect(out[0].provider).toBe('deepseek');
  });

  it('parseMoney handles Free/dash/commas', () => {
    expect(parseMoney('Free')).toBeNull();
    expect(parseMoney('—')).toBeNull();
    expect(parseMoney('$1,000')).toBe(1000);
    expect(parseMoney('Up to $20')).toBe(20);
  });
});
