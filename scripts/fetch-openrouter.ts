import { writeFileSync, mkdirSync } from 'node:fs';
import { fetchJson } from './lib/http.js';
import { normalizeOpenRouter } from './lib/parsers.js';

const raw = await fetchJson<any>('https://openrouter.ai/api/v1/models');
mkdirSync('.scratch', { recursive: true });
writeFileSync('.scratch/openrouter-raw.json', JSON.stringify(raw, null, 2));
const models = normalizeOpenRouter(raw);
writeFileSync('.scratch/openrouter-normalized.json', JSON.stringify(models, null, 2));
console.log(`openrouter models: ${models.length}`);
