import { fetchJson, writeOpenRouterRawScratch, writeOpenRouterNormalizedScratch } from './lib/http.js';
import { normalizeOpenRouter } from './lib/parsers.js';

const raw = await fetchJson<any>('https://openrouter.ai/api/v1/models');
writeOpenRouterRawScratch(raw);
const models = normalizeOpenRouter(raw);
writeOpenRouterNormalizedScratch(models);
console.log(`openrouter models: ${models.length}`);
