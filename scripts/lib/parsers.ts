import * as cheerio from 'cheerio/slim';
import type { WholesaleDiscount, FreeModelRule, PeakSchedule, NormalizedModelV2, RollingWindow } from '../../src/lib/schemas.js';

export function slugifyModel(name: string): string {
  return name.toLowerCase().replaceAll('(latest)', '').trim().replace(/\s+/g, '-').replace(/[^a-z0-9.-]/g, '');
}

export function parseMoney(s: string): number | null {
  const t = s.replaceAll(',', '').trim();
  if (/^free$/i.test(t) || t === '—' || t === '-' || t === '') return null;
  const numRe = /\d+(?:\.\d+)?/;
  const m = numRe.exec(t);
  if (!m) return null;
  const v = Number(m[0]);
  return Number.isFinite(v) ? v : null;
}

export function cleanCellText($cell: cheerio.Cheerio<any>, _$: any): string {
  const trunc = $cell.find('span.truncate').first().text().trim();
  if (trunc) return trunc.replace(/\s+/g, ' ');
  const clone = $cell.clone();
  clone.find('span').remove();
  clone.find('a:not(:first-of-type)').remove();
  const txt = clone.text().trim().replace(/\s+/g, ' ');
  return txt;
}

export function stripBadges(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(Free|Off-peak)$/i, '')
    .trim();
}

// ---------- Command Code ----------

export interface CcUsageRow { plan: string; monthlyPrice: number; monthlyCredits: number; fiveHourCap: number; weeklyCap: number; }

export function parseCcUsage(html: string): CcUsageRow[] {
  const $ = cheerio.load(html);
  const rows: CcUsageRow[] = [];
  $('table').first().find('tr').each((i, tr) => {
    if (i === 0) return;
    const cells = $(tr).find('th, td').map((_, c) => $(c).text().trim()).get();
    if (cells.length < 5) return;
    const monthlyPrice = parseMoney(cells[1]) ?? 0;
    const monthlyCredits = parseMoney(cells[2]) ?? 0;
    const fiveHourCap = parseMoney(cells[3]) ?? 0;
    const weeklyCap = parseMoney(cells[4]) ?? 0;
    rows.push({ plan: cells[0], monthlyPrice, monthlyCredits, fiveHourCap, weeklyCap });
  });
  return rows;
}

export function parseMonthlyCreditsTable(html: string): Array<{ model: string; allowanceUsd: number }> {
  const $ = cheerio.load(html);
  const out: Array<{ model: string; allowanceUsd: number }> = [];
  $('table').each((_ti, t) => {
    const $t = $(t);
    const headers = $t.find('tr').first().find('th, td').map((_, c) => $(c).text().trim()).get();
    const credIdx = headers.findIndex((h) => /^monthly credits$/i.test(h));
    if (credIdx < 0) return;
    $t.find('tr').slice(1).each((_i, tr) => {
      const cells = $(tr).find('th, td');
      if (cells.length <= credIdx) return;
      const model = cleanCellText(cells.eq(0), $);
      const allowanceUsd = parseMoney(cells.eq(credIdx).text()) ?? 0;
      if (model) out.push({ model, allowanceUsd });
    });
  });
  return out;
}

export function parseMaxCredits(html: string): Array<{ model: string; max10: number | null; max20: number | null }> {
  const $ = cheerio.load(html);
  const out: Array<{ model: string; max10: number | null; max20: number | null }> = [];
  $('table').each((_ti, t) => {
    const $t = $(t);
    const headers = $t.find('tr').first().find('th, td').map((_, c) => $(c).text().trim()).get();
    const i10 = headers.findIndex((h) => /max 10/i.test(h));
    const i20 = headers.findIndex((h) => /max 20/i.test(h));
    if (i10 < 0 || i20 < 0) return;
    $t.find('tr').slice(1).each((_i, tr) => {
      const cells = $(tr).find('th, td');
      const model = cleanCellText(cells.eq(0), $);
      if (!model) return;
      // The Max credits table interleaves limit rows (5-hour/weekly/monthly
      // limits) among model rows; they are not models.
      if (/limit$/i.test(model) || /^(5-hour|weekly|monthly)\s/i.test(model)) return;
      out.push({ model, max10: parseMoney(cells.eq(i10).text()), max20: parseMoney(cells.eq(i20).text()) });
    });
  });
  return out;
}

export function parseFreeCatalogModels(html: string): FreeModelRule[] {
  const $ = cheerio.load(html);
  const out: FreeModelRule[] = [];
  const seen = new Set<string>();
  $('table').each((_ti, tableEl) => {
    const table = $(tableEl);
    const headers = table.find('tr').first().find('th, td').map((_, c) => $(c).text().trim().replaceAll('↕', '')).get();
    // Free rows appear either as Input === 'Free' (catalog tables) or as
    // Requests === 'Free' (Max page request tables). Accept either signal.
    const inputIdx = headers.findIndex((h) => /input/i.test(h));
    const reqIdx = headers.findIndex((h) => /requests \/ 5/i.test(h));
    if (inputIdx < 0 && reqIdx < 0) return;
    table.find('tr').slice(1).each((_i, tr) => {
    const cells = $(tr).find('th, td');
    const isFreeRow =
      (inputIdx >= 0 && cells.length > inputIdx && /^free$/i.test(cells.eq(inputIdx).text().trim())) ||
      (reqIdx >= 0 && cells.length > reqIdx && /^free$/i.test(cells.eq(reqIdx).text().trim()));
    if (!isFreeRow) return;
    const name = cleanCellText(cells.eq(0), $);
    if (!name || seen.has(name)) return;
    seen.add(name);
    out.push({ modelId: slugifyModel(name), modelName: name, dailyRequestCap: null, training: true, zdr: false, temporary: true });
    });
  });
  return out;
}

export function isBadgeText(t: string): boolean {
  if (/^[A-Z][a-z]$/.test(t)) return true;
  return isContextSize(t);
}

export function isContextSize(t: string): boolean {
  if (!/[KM]$/.test(t)) return false;
  const prefix = t.slice(0, -1);
  return prefix.length > 0 && prefix.split('').every((c) => (c >= '0' && c <= '9') || c === '.');
}

export function stripTrailingContext(s: string): string {
  // Strip a trailing context size glued to the name (e.g. "GLM-5.3 Flash1.05M" -> "GLM-5.3 Flash").
  for (let i = s.length - 1; i > 0; i--) {
    if (isContextSize(s.slice(i))) return s.slice(0, i).trim();
    if (!/[0-9.]/.test(s[i])) break;
  }
  return s;
}

export function parseMoat(html: string): { discounts: WholesaleDiscount[]; allModels: string[] } {
  const $ = cheerio.load(html);
  const discounts: WholesaleDiscount[] = [];
  const allModels: string[] = [];
  $('table').first().find('tr').each((i, tr) => {
    if (i === 0) return;
    const cells = $(tr).find('th, td');
    if (cells.length < 4) return;
    // cells: discount, model(th), moat in/out, direct in/out, openrouter
    const discText = cells.eq(0).text().trim();
    const modelCell = cells.eq(1);
    let model = modelCell.find('span[translate="no"]').first().text().trim();
    if (!model) {
      const c = modelCell.clone();
      c.find('span').each((_j, s) => {
        const t = $(s).text().trim();
        if (isBadgeText(t)) $(s).remove();
      });
      model = c.text().trim();
    }
    model = stripTrailingContext(model.replace(/\s+/g, ' ')).trim();
    if (!model) return;
    allModels.push(model);
    const discMatch = /(\d+(?:\.\d+)?)%/.exec(discText);
    if (!discMatch) return;
    const discountPct = Number(discMatch[1]);
    const parsePair = (txt: string): [number, number] => {
      const nums = [...txt.matchAll(/\d+(?:\.\d+)?/g)].map((x) => Number(x[0]));
      return [nums[0] ?? 0, nums[1] ?? 0];
    };
    const [memberInput, memberOutput] = parsePair(cells.eq(2).text());
    const [directInput, directOutput] = parsePair(cells.eq(3).text());
    const offPeakOnly = /off-peak/i.test($(tr).text());
    discounts.push({
      modelId: slugifyModel(model),
      modelName: model,
      discountPct,
      memberInput,
      memberOutput,
      directInput,
      directOutput,
      offPeakOnly,
    });
  });
  return { discounts, allModels };
}

export function rollingFromCaps(fiveHourUsd: number | null, weeklyUsd: number | null, monthlyUsd: number | null): RollingWindow {
  const frac = (cap: number | null, monthly: number | null) =>
    cap != null && monthly != null && monthly > 0 ? Number((cap / monthly).toFixed(6)) : null;
  return {
    fiveHourFraction: frac(fiveHourUsd, monthlyUsd),
    fiveHourUsd,
    weeklyFraction: frac(weeklyUsd, monthlyUsd),
    weeklyUsd,
    resetMode: fiveHourUsd == null && weeklyUsd == null ? 'none' : 'rolling-from-first-use',
    paygOverflowExempt: true,
  };
}

// ---------- OpenCode Go ----------

function windowFromConditions(all: any[]): { start: string; end: string } | null {
  let start: string | null = null;
  let end: string | null = null;
  for (const cond of all) {
    const h = cond?.utc_hours;
    if (!h) continue;
    if (h.gte) start = h.gte;
    if (h.lt) end = h.lt;
    if (h.gt && !start) start = h.gt;
    if (h.lte && !end) end = h.lte;
  }
  return start && end ? { start, end } : null;
}

function scheduleFromMultiplier(m: any): PeakSchedule | null {
  const days: string[] = Array.isArray(m?.when?.utc_days?.in) ? m.when.utc_days.in : [];
  const factor = typeof m?.factor === 'number' ? m.factor : 1;
  const windows: Array<{ start: string; end: string }> = [];
  const anyArr: any[] = Array.isArray(m?.when?.any) ? m.when.any : [];
  for (const a of anyArr) {
    const all: any[] = Array.isArray(a?.all) ? a.all : [];
    const w = windowFromConditions(all);
    if (w) windows.push(w);
  }
  return windows.length ? { days, utcWindows: windows, multiplier: factor } : null;
}

export function extractPeakSchedules(model: any): PeakSchedule[] {
  const out: PeakSchedule[] = [];
  const mults: any[] = Array.isArray(model?.cost?.multipliers) ? model.cost.multipliers : [];
  for (const m of mults) {
    const s = scheduleFromMultiplier(m);
    if (s) out.push(s);
  }
  return out;
}

export function goTextPricing(model: any): { input: number; output: number; cacheRead: number | null; cacheWrite: number | null } | null {
  // cost.text.input.price / cost.text.output.price  OR cost.input.price fallback
  const text = model?.cost?.text;
  const inputPrice = text?.input?.price ?? model?.cost?.input?.price;
  const outputPrice = text?.output?.price ?? model?.cost?.output?.price;
  if (typeof inputPrice !== 'number' && typeof outputPrice !== 'number') return null;
  const cacheObj = text?.input?.cache ?? model?.cost?.input?.cache;
  const cacheRead = typeof cacheObj?.read === 'number' ? cacheObj.read : null;
  let cacheWrite: number | null = null;
  const w = cacheObj?.write;
  if (typeof w === 'number') cacheWrite = w;
  else if (w && typeof w === 'object') {
    const vals = Object.values(w).filter((v) => typeof v === 'number') as number[];
    cacheWrite = vals.length ? Math.min(...vals) : null;
  }
  return { input: typeof inputPrice === 'number' ? inputPrice : 0, output: typeof outputPrice === 'number' ? outputPrice : 0, cacheRead, cacheWrite };
}

export function isFreeGoModel(model: any): boolean {
  if (model?.go?.monthly_usage == null) return true;
  const p = goTextPricing(model);
  return p?.input === 0 && p?.output === 0;
}

// ---------- OpenRouter ----------

export function normalizeOpenRouter(raw: any): NormalizedModelV2[] {
  const data: any[] = Array.isArray(raw?.data) ? raw.data : [];
  const out: NormalizedModelV2[] = [];
  for (const m of data) {
    const pricingRaw = m?.pricing ?? {};
    const toNum = (v: unknown): number | null => {
      if (v == null) return null;
      const n = Number(v);
      if (!Number.isFinite(n)) return null;
      // OpenRouter routers use -1 sentinel for variable (post-routing) pricing.
      // Preserve it as null instead of forging a $0 price: downstream rate
      // math must treat variable-priced routers as unpriced, not free.
      if (n < 0) return null;
      return n * 1_000_000;
    };
    const variablePricing = toNum(pricingRaw.prompt) === null && pricingRaw.prompt != null && Number(pricingRaw.prompt) < 0;
    const input = variablePricing ? null : (toNum(pricingRaw.prompt) ?? 0);
    const output = variablePricing ? null : (toNum(pricingRaw.completion) ?? 0);
    out.push({
      id: String(m.id ?? ''),
      name: String(m.name ?? m.id ?? ''),
      provider: typeof m.id === 'string' && m.id.includes('/') ? m.id.split('/')[0] : null,
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
      maxOutput: typeof m?.top_provider?.max_completion_tokens === 'number' ? m.top_provider.max_completion_tokens : null,
      openWeights: typeof m.is_open_weight === 'boolean' ? m.is_open_weight : null,
      pricing: {
        input: input as number,
        output: output as number,
        cacheRead: toNum(pricingRaw.input_cache_read),
        cacheWrite: toNum(pricingRaw.input_cache_write),
      },
      codingIndex: null,
      intelligenceIndex: null,
    } as NormalizedModelV2);
  }
  return out;
}
