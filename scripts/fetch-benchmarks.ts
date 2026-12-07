function extractPageData(json: any): any[] {
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json)) return json;
  return [];
}

function extractTotalPages(json: any): number | null {
  if (typeof json?.total_pages === 'number') return json.total_pages;
  if (typeof json?.pagination?.total_pages === 'number') return json.pagination.total_pages;
  return null;
}

import { writeFileSync, mkdirSync } from 'node:fs';

const KEY = process.env.AA_API_KEY ?? '';
if (!KEY) {
  console.warn('WARNING: AA_API_KEY unset — preserving existing public/data/benchmarks.json, marking benchmarks source skipped.');
  console.log('benchmarks status=skipped (AA_API_KEY missing)');
  process.exit(0);
}

const out: any[] = [];
let page = 1;
for (;;) {
  const url = `https://artificialanalysis.ai/api/v2/language/models/free?page=${page}`;
  const res = await fetch(url, { headers: { 'x-api-key': KEY, 'User-Agent': 'Token-Max-Pipeline/2.0 (+https://github.com/Heretek-AI/Token-Max)' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`AA HTTP ${res.status} page ${page}`);
  const json: any = await res.json();
  const data: any[] = extractPageData(json);
  if (!data.length) break;
  out.push(...data);
  const totalPages = extractTotalPages(json);
  if (totalPages != null && page >= totalPages) break;
  if (data.length < 10 && totalPages == null) break;
  page++;
  if (page > 50) break;
}
mkdirSync('.scratch', { recursive: true });
writeFileSync('.scratch/benchmarks-raw.json', JSON.stringify(out, null, 2));
console.log(`benchmarks fetched: ${out.length}`);
