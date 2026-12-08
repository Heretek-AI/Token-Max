import { fetchJson, writeJsonScratch } from './lib/http.js';
import { normalizeOpenRouter } from './lib/parsers.js';

const raw = await fetchJson<any>('https://openrouter.ai/api/v1/models');
writeJsonScratch('.scratch/openrouter-raw.json', raw);
const models = normalizeOpenRouter(raw);
writeJsonScratch('.scratch/openrouter-normalized.json', models);
console.log(`openrouter models: ${models.length}`);
