# Token-Max v2 Rewrite & Automated Data Pipeline — Implementation Brief

## 1. Mission

Rewrite `Heretek-AI/Token-Max` into a single-stack TypeScript + Zod application with a deterministic, self-auditing data pipeline and an accurate modern AI coding-plan pricing, rolling-cap, wholesale-overlay, and hybrid-stacking engine. Redesign the primary UI after the Hugging Face [Harness Leaderboard](https://huggingface.co/spaces/harness-hub/harness-leaderboard) (filter pills, tabbed views, freshness strip, weight slider, tie-bracketed ranked bars, log-scale Pareto frontier, model rank matrix, and dense sortable leaderboard).

**Read this entire document from top to bottom before writing a single line of code.** Your training data is out of date for this project: `Token-Max` uses React 19, Vite 8 (Rolldown), TypeScript 6, Vitest 5, Tailwind CSS 4, Recharts 3, and 2026 AI coding plans (Command Code Go/GOAT/Pro/Max/MOAT, OpenCode Go/Go Plus/Go Teams, DeepSeek V4.1 Flash peak/off-peak schedules, free stealth/contributor models). Never guess an API, DOM selector, or plan rule—everything verified is in Section 4.

## 2. How to work

1. **Execute milestones strictly in order (Milestone 1 → Milestone 12).** Do not start Milestone N+1 until every Acceptance command in Milestone N passes with exit code `0`.
2. **Commit once per milestone with explicit staging.** Run `git status`, stage only the files belonging to that milestone (`git add <file1> <file2> ...`, never `git add -A`), and commit with `feat(mN): <short summary>`.
3. **Never skip, delete, weaken, or `.skip` a test.** If a test fails, fix the implementation—never relax an assertion or lower a tolerance to make it pass.
4. **Never invent APIs, flags, or selectors.** Look them up in this exact order: (a) `node_modules/<pkg>/**/*.d.ts`, (b) package source in `node_modules/<pkg>`, (c) a 10-line throwaway script in `.scratch/`.
5. **Log every discovery, assumption check, and discrepancy in `docs/NOTES.md`** with the exact command run and captured stdout/stderr.
6. **Stop after 3 failed attempts on the same error.** Do not thrash. Write what you tried, the exact error output, and your hypothesis into `docs/NOTES.md`, then stop and report to the user.
7. **Hard NEVER rules (from verified spikes):**
   - **NEVER** keep or re-introduce Python scripts (`data/generate_plans.py`, `scripts/generate_source_md.py`). TypeScript + Zod is the sole source of truth.
   - **NEVER** import `cheerio` from the root entry point in Node scripts—always import `cheerio/slim` (root `cheerio` pulls in `undici`, which breaks on Node < 20 and adds unnecessary fetch bloat).
   - **NEVER** select only `td` in Command Code MOAT HTML tables—column 1 (Model name) is a `<th>`, so always select `th, td`.
   - **NEVER** assume `m.cost.text.input.price` exists on every OpenCode Go API model—free contributor models have `go.monthly_usage: null` and put pricing at `m.cost.input` / `m.cost.output`.
   - **NEVER** assume `m.cost.text.input.cache.write` is a number in the OpenCode Go API—models like `gpt-5.6-luna` return an object (`{"30m":0.25,"12h":0.5}`).
   - **NEVER** model OpenCode Go or Command Code Go/GOAT/Pro as independent per-model allowances—they draw proportionally from **one shared monthly meter**.
   - **NEVER** auto-push scraped/fetched data straight to `main`. All scheduled refreshes must land via PR with a Markdown diff summary and fail closed on validator errors.
   - **NEVER** commit API keys, tokens, or `.scratch/` files, and never interpolate untrusted scraped strings into shell commands.

## 3. Paths and setup

- **Target repository:** `https://github.com/Heretek-AI/Token-Max` (base commit inspected: `f151e1819db0d514770a5dacf5e047ecfa79105c`). Run all commands from the repository root (`$REPO_ROOT`).
- **Branch to create:** `git checkout -b feat/v2-rewrite-harness-style`
- **Scratch directory (git-ignored):** Add `.scratch/` to `.gitignore` and place all throwaway spike scripts and raw captured HTTP fixtures there.
- **Pinned runtime & toolchain:**
  - **Node.js:** `>= 22.12.0` (matches `.github/workflows/deploy.yml` and `update-data.yml` `node-version: 22`; required by `rolldown@1.3.4` inside Vite 8 / Vitest 5).
  - **Install command:** `npm ci` (or `npm install` after writing the new `package.json` in Milestone 1).
  - **Expected versions:**
    - `node -v` → `v22.x.x` (`>= v22.12.0`)
    - `npx tsc --version` → `Version 6.0.x`
    - `npx vitest --version` → `vitest/5.x.x`
    - `npx tsx --version` → `tsx v4.x.x`
    - `npx oxlint --version` → `1.81.x` (or `^1.81.0`)
- **Port vs. delete table from existing `Token-Max`:**

| Existing path | Action | What to take / why |
| :--- | :--- | :--- |
| `data/generate_plans.py` | **Delete** | 222 KB split-brain Python generator (`LAST_VERIFIED = "2026-09-19"`). Replaced by `data/providers/*.json` + Zod. |
| `scripts/generate_source_md.py` | **Delete** | Legacy Python doc generator. |
| `scripts/*.mjs` (5 files) | **Replace** | Rewritten as typed `scripts/*.ts` executed via `tsx`, sharing Zod schemas from `src/lib/schemas.ts`. |
| `data/coding-plans/*.json` (34 provider files + `_schema.json`) | **Migrate → `data/providers/*.json`** | Port static metadata (ToS highlights, `dataTraining`, `ipIndemnity`, `stackingPolicy`, `stackingPolicyNote`, URLs) into the new v2 Zod schema; replace stale Command Code & OpenCode tiers with live-synced outputs. |
| `src/lib/pricing.ts`, `src/lib/throttle.ts`, `src/lib/throttle-profiles.ts` | **Rewrite** | Legacy code has broken OpenCode independent-pool math, hardcoded 50% off-peak strings, and turn-only throttle profiles with no weekly cap or PAYG overflow. |
| `src/lib/{exporters,hardware,log-parser,reasoning,receipt-math,teams,tos}.ts` + `*.test.ts` | **Port & wire to v2 types** | Keep working pure calculators and their 6 unit test suites; expose them under the secondary **Tools** tab so no working utility is lost. |
| `src/pages/*` (12 pages) | **Consolidate into Harness-style tabbed shell** | Primary views become Harness Leaderboard tabs (`Results`, `Optimizer`, `Limits & Burst`, `Tools`, `Method & FAQ`); delete redundant legacy page wrappers after migration. |
| `.github/workflows/update-data.yml`, `deploy.yml` | **Update** | Keep SHA-pinned actions and PR-only data refresh (`VULN-01`); add structured Markdown diff summary and `--allow-partial-benchmarks` handling. |

- **License:** Existing repository is MIT (`LICENSE`). All new dependencies (`zod`, `cheerio`, `tsx`) are MIT. Do not copy copyrighted copy/prose from Hugging Face Harness Leaderboard; replicate only the layout/information architecture and clean data-visualization patterns.

## 4. Verified facts

### 4.1 Design Decisions Log (Locked)

1. **Targeted rewrite + Harness Leaderboard UI overhaul:** Replace the entire data pipeline, schema, and pricing/throttle/stacking engine, and redesign the UI into a 5-tab Harness Leaderboard shell (`Results` [Overall, Performance, Cost, Pareto, Ranks, Leaderboard], `Optimizer` [Hybrid Stacker + MOAT Calculator], `Limits & Burst` [5h/Weekly/Overflow Simulator], `Tools` [Session Receipt, Hardware Breakeven, Reasoning Exploder, Team Economics, ToS Audit, Config Exporter], `Method & FAQ`).
2. **Single-stack TypeScript + Zod:** Delete all Python scripts (`generate_plans.py`, `generate_source_md.py`). `src/lib/schemas.ts` (Zod v3 `^3.24.2`) is the single source of truth shared by `scripts/*.ts` (run via `tsx`) and the React frontend.
3. **Provider Automation Tiers:**
   - **Tier 1 (Automated daily via API or deterministic HTML parser):**
     - **OpenRouter** (`https://openrouter.ai/api/v1/models`) — unauthenticated JSON API for canonical model catalog + baseline direct/router per-token pricing.
     - **OpenCode** (`https://opencode.ai/inference/go/v1/models`) — unauthenticated JSON API for Go (`$10`), Go Plus (`$40`), Go Teams (`$20/seat`), exact per-model monthly dollar allowances, token prices, UTC peak multipliers, free contributor models, ZDR/training flags.
     - **Command Code** (`https://commandcode.ai/docs/resources/usage-limits`, `/docs/plans/go`, `/docs/plans/goat`, `/docs/plans/pro`, `/docs/plans/max`, `/moat/models`) — deterministic `cheerio/slim` SSR HTML table extractors for all plans, per-model monthly credits, 5h/weekly caps, free stealth models, and MOAT wholesale discounts.
     - **Artificial Analysis** (`https://artificialanalysis.ai/api/v2/language/models/free?page=N`) — benchmark scores when `AA_API_KEY` is present; gracefully preserves last-known `public/data/benchmarks.json` with a staleness flag when `AA_API_KEY` is absent.
   - **Tier 2 (Manual/assisted with strict freshness enforcement):** Remaining coding IDEs/routers/APIs (`claude-code`, `cursor`, `windsurf`, `github-copilot`, `openai-codex`, `kimi-code`, `z-ai`, `minimax`, `augment-code`, `kilo-code`, `kiro`, etc.) stored in `data/providers/*.json` with explicit `syncMode: "manual"`, `lastVerified`, and optional cross-check against `https://api.tokenplans.dev/plans.json` and `https://llmprice.com/assets/pricing-data.json`.
4. **Freshness & PR Diff Guardrails:** Every provider carries `syncMode: "api" | "scraper" | "manual"`, `lastVerified` (ISO date), and `sourceUrls`. UI renders freshness badges: green (`<= 14d`), amber (`15–30d`), red (`> 30d`). `validate-data.ts` fails closed on schema errors, zero/negative prices on paid models, >40% unexpected model count drop, or >30% single-day price/allowance swing unless `ALLOW_LARGE_DIFF=1` is set.

### 4.2 Verified Live Endpoints & Captured Shapes

All probes executed on `2026-12-07` with `User-Agent: Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)`:

| Endpoint | HTTP | Content-Type | Verified Shape / Notes |
| :--- | :--- | :--- | :--- |
| `https://openrouter.ai/api/v1/models` | `200` | `application/json` | `{ data: Model[470], total_count, links }`. No auth required. |
| `https://opencode.ai/inference/go/v1/models` | `200` | `application/json` | `{ object: "list", data: GoModel[36] }` (`30 chat` [27 paid + 3 free], `3 decision`, `3 embedding`). No auth required. |
| `https://models.dev/api.json` | `200` | `application/json` | Provider-keyed open model metadata catalog. No auth required. |
| `https://artificialanalysis.ai/api/v2/language/models/free?page=1` | `401` | `application/json` | `{ error: ... }` without `AA_API_KEY`. Requires `x-api-key: $AA_API_KEY`. |
| `https://llmprice.com/assets/pricing-data.json` | `200` | `application/json` | `{ verified, captured_at, direct_captured_at, openrouter_captured_at, currency, unit, ... }`. |
| `https://api.tokenplans.dev/plans.json` | `200` | `application/json` | `{ schema_version, last_modified, total, data[15] }`. |
| `https://commandcode.ai/docs/resources/usage-limits` | `200` | `text/html` | 1 SSR `<table>`: `["Plan","Your cost","Monthly credits","5-hour cap","Weekly cap"]`. |
| `https://commandcode.ai/docs/plans/{go,goat,pro}` | `200` | `text/html` | SSR `<table>`s: Table[0] full catalog (incl. `Free` models), Table[1] request estimates, Tables with header `Monthly credits` list exact per-model allowances (`go`: 55 models across 2 tables, `goat`: 71 models across 3 tables, `pro`: 90 models across 3 tables). |
| `https://commandcode.ai/docs/plans/max` | `200` | `text/html` | SSR HTML with Max 10× (`$100`, `$150` std / `$100` prem, `$45` 5h / `$90` wk) and Max 20× (`$200`, `$300` std / `$200` prem, `$90` 5h / `$180` wk). |
| `https://commandcode.ai/moat/models` | `200` | `text/html` | 1 SSR `<table>` (`112` rows, `12` discounted `-70%` to `-10%`). **SURPRISE:** Column 1 is `<th>`, not `<td>`! |
| `https://commandcode.ai/docs/plans/goat.md` | `404` | `text/html` | Do NOT assume `.md` endpoints exist on Command Code docs. |

### 4.3 Captured Real Fixtures (Use Directly in Unit Tests)

**OpenCode Go API (`https://opencode.ai/inference/go/v1/models`) — paid model with peak multiplier:**
```json
{
  "id": "deepseek-v4.1-flash",
  "name": "DeepSeek V4.1 Flash 1017",
  "canonical_id": "deepseek/deepseek-v4.1-flash-1017",
  "type": "chat",
  "open_weights": true,
  "release_date": "2026-10-17",
  "limit": { "context": 1000000, "output": 384000 },
  "cost": {
    "text": {
      "input": { "price": 0.15, "cache": { "read": 0.003 } },
      "output": { "price": 0.6 }
    },
    "multipliers": [
      {
        "when": {
          "utc_days": { "in": ["mon", "tue", "wed", "thu", "fri"] },
          "any": [
            { "all": [{ "utc_hours": { "gte": "01:00" } }, { "utc_hours": { "lt": "04:00" } }] },
            { "all": [{ "utc_hours": { "gte": "06:00" } }, { "utc_hours": { "lt": "10:00" } }] }
          ]
        },
        "factor": 2
      }
    ]
  },
  "go": {
    "monthly_usage": { "go": 100, "go-plus": 200, "go-teams": 105 },
    "training": false,
    "zdr": true
  }
}
```

**OpenCode Go API — two edge-case shapes that MUST parse without throwing:**
```json
// Edge case A: cache.write is a TTL-keyed object, not a number (gpt-5.6-luna)
{ "read": 0.02, "write": { "30m": 0.25, "12h": 0.5 } }

// Edge case B: free contributor model has go.monthly_usage === null and no cost.text
{
  "id": "beam-contributor",
  "type": "chat",
  "cost": { "input": {}, "output": {} },
  "go": { "monthly_usage": null, "training": true, "zdr": false, "featured": true }
}
```

**Command Code Usage Limits table (`https://commandcode.ai/docs/resources/usage-limits`):**
```json
[
  { "plan": "Go", "monthlyPrice": 1, "monthlyCredits": 10, "fiveHourCap": 2, "weeklyCap": 5 },
  { "plan": "GOAT", "monthlyPrice": 10, "monthlyCredits": 100, "fiveHourCap": 20, "weeklyCap": 50 },
  { "plan": "Pro", "monthlyPrice": 20, "monthlyCredits": 110, "fiveHourCap": 22, "weeklyCap": 55 },
  { "plan": "Max 10×", "monthlyPrice": 100, "monthlyCredits": 150, "fiveHourCap": 45, "weeklyCap": 90 },
  { "plan": "Max 20×", "monthlyPrice": 200, "monthlyCredits": 300, "fiveHourCap": 90, "weeklyCap": 180 },
  { "plan": "Team Pro", "monthlyPrice": 40, "monthlyCredits": 40, "fiveHourCap": 12, "weeklyCap": 24 }
]
```

**Command Code MOAT top 5 discounted models (`https://commandcode.ai/moat/models`):**
```json
[
  { "model": "GLM-5.3 Flash", "discountPct": 70, "moatIn": 0.045, "moatOut": 0.15, "directIn": 0.15, "directOut": 0.5, "offPeakOnly": false },
  { "model": "GLM-5.3", "discountPct": 65, "moatIn": 0.49, "moatOut": 1.54, "directIn": 1.4, "directOut": 4.4, "offPeakOnly": false },
  { "model": "DeepSeek V4.1 Flash", "discountPct": 60, "moatIn": 0.06, "moatOut": 0.24, "directIn": 0.15, "directOut": 0.6, "offPeakOnly": true },
  { "model": "Ling 3.1 Flash 1019", "discountPct": 60, "moatIn": 0.12, "moatOut": 0.36, "directIn": 0.3, "directOut": 0.9, "offPeakOnly": false },
  { "model": "Ling 3.1 Flash", "discountPct": 50, "moatIn": 0.15, "moatOut": 0.45, "directIn": 0.3, "directOut": 0.9, "offPeakOnly": false }
]
```

### 4.4 Not verified, be careful

1. **Authenticated Artificial Analysis API (`AA_API_KEY`):** Returned `401` without a key in the spike. Verify the live paginated response shape on Milestone 3 if you have `AA_API_KEY`, otherwise test against the existing `public/data/benchmarks.json` fixture and ensure `fetch-benchmarks.ts` exits `0` with a warning when `AA_API_KEY` is unset.
2. **Full `vite build` & `vitest run` on Node 22.12+:** The spike environment ran Node `v18.20.4`, where `tsc 6.0.3`, `tsx 4.23.15`, `vitest 5.1.2`, `zod`, and `cheerio/slim` installed and ran, while `rolldown@1.3.4` emitted an `EBADENGINE` warning requiring `^20.19.0 || >=22.12.0`. Verify `npm run build` and `npm test` on Node 22+ in Milestone 1 and record exact output in `docs/NOTES.md`.
3. **Tier 2 manual provider pricing:** Only Command Code and OpenCode were live-verified in Phase 3. Check `lastVerified` dates on all 32 other providers during Milestone 4 migration so stale entries accurately trigger amber/red UI badges rather than falsely showing today's date.

## 5. Target layout

```text
Token-Max/
├── .github/workflows/
│   ├── deploy.yml                  # Node 22 CI: lint, build-data, validate-data, test, build, Pages deploy
│   └── update-data.yml             # Daily cron: fetch APIs + scrapers, validate, open PR with diff table
├── data/
│   ├── estimate-constants.json     # Shared token/cache/request blend constants
│   ├── providers/                  # Single source of truth (one Zod-validated JSON per provider)
│   │   ├── commandcode.json        # Auto-updated by scripts/scrape-commandcode.ts
│   │   ├── opencode.json           # Auto-updated by scripts/fetch-opencode.ts
│   │   └── <32 Tier-2 providers>.json
│   └── overrides/
│       └── benchmark-aliases.json  # Explicit OpenRouter ID -> AA benchmark name map (no silent fuzzy guesses)
├── docs/
│   ├── IMPLEMENTATION_PROMPT.md    # This brief
│   └── NOTES.md                    # Agent discovery & verification log
├── public/data/                    # Built static JSON served to the SPA (generated by scripts/build-data.ts)
│   ├── catalog.json                # Unified v2 bundle: meta, freshness, providers, models, benchmarks
│   ├── plans.json                  # Built plans array (for backwards-compatible consumers)
│   ├── models.json                 # Built normalized models array
│   ├── benchmarks.json             # Built benchmark scores
│   └── last-updated.json           # Per-source sync timestamps & status
├── scripts/
│   ├── lib/http.ts                 # Shared fetch wrapper with timeout, retries, and required User-Agent
│   ├── fetch-openrouter.ts         # Fetch https://openrouter.ai/api/v1/models -> .scratch/openrouter.json
│   ├── fetch-opencode.ts           # Fetch https://opencode.ai/inference/go/v1/models -> data/providers/opencode.json
│   ├── scrape-commandcode.ts       # Parse Command Code docs + MOAT -> data/providers/commandcode.json
│   ├── fetch-benchmarks.ts         # Fetch AA API (graceful fallback if AA_API_KEY missing)
│   ├── build-data.ts               # Merge providers + models + benchmarks -> public/data/*.json
│   ├── validate-data.ts            # Zod validation + sanity bounds + PR diff Markdown generator
│   └── audit-sources.ts            # Cross-check Tier 2 manual providers against tokenplans.dev & llmprice.com
├── src/
│   ├── App.tsx                     # Harness-style 5-tab shell + filter bar + freshness header
│   ├── main.tsx                    # React 19 entry point
│   ├── index.css                   # Tailwind 4 + Harness Leaderboard editorial palette & tabular-nums
│   ├── hooks/
│   │   ├── useCatalog.ts           # Loads public/data/catalog.json with typed state
│   │   └── useQueryState.ts        # URL-synced filter state (model, budget, cache, peakShare)
│   ├── lib/
│   │   ├── schemas.ts              # Zod v3 schemas + inferred TS types (shared by scripts & SPA)
│   │   ├── pricing-v2.ts           # Shared proportional pool, peak/off-peak, MOAT overlay, free tiers
│   │   ├── pricing-v2.test.ts      # Exhaustive Vitest suite for v2 pricing math
│   │   ├── throttle-v2.ts          # Dollar-based 5h + weekly rolling caps + unthrottled PAYG overflow
│   │   ├── throttle-v2.test.ts     # Vitest suite for rolling windows & overflow exemption
│   │   ├── optimizer-v2.ts         # Hybrid subscription + MOAT/PAYG budget stacker & Pareto frontier
│   │   ├── optimizer-v2.test.ts    # Vitest suite for $100 hybrid stack & Pareto dominance
│   │   ├── freshness.ts            # Staleness tier calculator (<=14d fresh, 15-30d aging, >30d stale)
│   │   └── {exporters,hardware,log-parser,reasoning,receipt-math,teams,tos}.ts (+ *.test.ts)
│   └── components/
│       ├── layout/                 # TopBar (brand + version + freshness strip), FilterPills, TabNav
│       ├── results/                # OverallBars (weight slider + tie brackets), ParetoChart, RankMatrix, LeaderboardTable
│       ├── optimizer/              # HybridStacker, MoatCalculator
│       ├── limits/                 # BurstSimulatorV2 (5h + weekly + overflow timeline)
│       ├── tools/                  # ToolsHub wrapping the 6 ported calculators
│       ├── method/                 # MethodAndFaq (methodology, data sources, per-provider freshness table)
│       └── shared/                 # FreshnessBadge, KpiStrip, StatCard, SortableTable
├── package.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── .oxlintrc.json
├── vite.config.ts
└── vitest.config.ts
```

### Verbatim `package.json`

```json
{
  "name": "token-max",
  "private": true,
  "version": "2.0.0",
  "type": "module",
  "engines": {
    "node": ">=22.12.0"
  },
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "oxlint",
    "test": "vitest run",
    "fetch:openrouter": "tsx scripts/fetch-openrouter.ts",
    "fetch:opencode": "tsx scripts/fetch-opencode.ts",
    "scrape:commandcode": "tsx scripts/scrape-commandcode.ts",
    "fetch:benchmarks": "tsx scripts/fetch-benchmarks.ts",
    "build-data": "tsx scripts/build-data.ts",
    "validate-data": "tsx scripts/validate-data.ts",
    "update-data": "npm run fetch:openrouter && npm run fetch:opencode && npm run scrape:commandcode && npm run fetch:benchmarks && npm run build-data",
    "audit-sources": "tsx scripts/audit-sources.ts"
  },
  "dependencies": {
    "cheerio": "^1.0.0",
    "clsx": "^2.1.1",
    "lucide-react": "^1.47.0",
    "react": "^19.2.8",
    "react-dom": "^19.2.8",
    "react-router-dom": "^7.18.4",
    "recharts": "^3.10.1",
    "zod": "^3.24.2"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "@types/node": "^24.13.3",
    "@types/react": "^19.2.18",
    "@types/react-dom": "^19.2.7",
    "@vitejs/plugin-react": "^6.1.1",
    "oxlint": "^1.81.0",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.19.2",
    "typescript": "~6.0.2",
    "vite": "^8.3.0",
    "vitest": "^5.0.1"
  }
}
```

### Verbatim `vitest.config.ts`

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
```

Keep existing `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, and `.oxlintrc.json`, updating `tsconfig.node.json` `include` to cover `scripts/**/*.ts` and `src/lib/schemas.ts`.

## 6. Milestones

### Milestone 1: Branch, Toolchain, Cleanup & Baseline

**Do:**
1. Create branch `feat/v2-rewrite-harness-style`.
2. Add `.scratch/` to `.gitignore`.
3. Delete `data/generate_plans.py` and `scripts/generate_source_md.py`.
4. Replace `package.json` with the verbatim manifest in Section 5 and create `vitest.config.ts`.
5. Run `npm install`, create `docs/NOTES.md`, and record `node -v`, `npx tsc --version`, `npx vitest --version`, and `npx tsx --version`.

**Acceptance:**
- `test ! -f data/generate_plans.py && test ! -f scripts/generate_source_md.py` exits `0`.
- `npx tsc --version && npx vitest --version && npx tsx --version` exits `0` with versions matching Section 3.
- `npx oxlint --version` exits `0`.

### Milestone 2: Re-run Live API & Scraper Verification Spike

**Do:**
1. Create `.scratch/verify-live.ts` that fetches `https://openrouter.ai/api/v1/models`, `https://opencode.ai/inference/go/v1/models`, `https://commandcode.ai/docs/resources/usage-limits`, `https://commandcode.ai/docs/plans/goat`, and `https://commandcode.ai/moat/models` using `User-Agent: Token-Max-Pipeline/2.0 (+https://github.com/Heretek-AI/Token-Max)`.
2. Parse the Command Code tables using `cheerio/slim` (`th, td` on MOAT!) and validate OpenCode Go JSON with Zod.
3. Log exact counts (OpenRouter model count, OpenCode paid/free counts, Command Code usage-limit row count, GOAT per-model credit count, MOAT discounted model count) into `docs/NOTES.md`.

**Acceptance:**
- `npx tsx .scratch/verify-live.ts` exits `0` and prints:
  - `openrouter >= 300`
  - `opencode_paid >= 20` and `opencode_free >= 1`
  - `cc_usage_plans >= 5`
  - `cc_goat_models >= 50`
  - `cc_moat_discounted >= 8` and first MOAT row `model` does NOT start with `$`.

### Milestone 3: Unified Zod v2 Schema (`src/lib/schemas.ts`)

**Do:**
1. Create `src/lib/schemas.ts` defining and exporting Zod schemas + `z.infer<>` types for:
   - `SyncModeSchema`: `z.enum(['api', 'scraper', 'manual'])`
   - `PoolArchitectureSchema`: `z.enum(['shared-proportional', 'partitioned-dual-pool', 'flat-credit', 'wholesale-membership', 'payg', 'unlimited-fair-use', 'free-stealth'])`
   - `RollingWindowSchema`: `{ fiveHourFraction: number | null; fiveHourUsd: number | null; weeklyFraction: number | null; weeklyUsd: number | null; resetMode: 'rolling-from-first-use' | 'fixed-utc' | 'none'; paygOverflowExempt: boolean }`
   - `PeakScheduleSchema`: `{ days: string[]; utcWindows: Array<{ start: string; end: string }>; multiplier: number }`
   - `WholesaleDiscountSchema`: `{ modelId: string; modelName: string; discountPct: number; memberInput: number; memberOutput: number; directInput: number; directOutput: number; offPeakOnly: boolean }`
   - `FreeModelRuleSchema`: `{ modelId: string; modelName: string; dailyRequestCap: number | null; training: boolean; zdr: boolean; temporary: boolean }`
   - `PlanTierV2Schema`: `name`, `monthlyPrice`, `annualMonthlyPrice`, `poolArchitecture`, `monthlyCreditsUsd`, `dualPools?: { standardUsd: number; premiumUsd: number }`, `modelAllowances: Record<string, number>`, `rollingWindows`, `wholesaleOverlay?: { discounts: WholesaleDiscount[]; markupPct: number }`, `freeModels: FreeModelRule[]`, `models: string[]`, `notes?: string`
   - `ProviderV2Schema`: `id`, `name`, `category`, `url`, `sourceUrls: string[]`, `syncMode`, `lastVerified` (`YYYY-MM-DD`), `stackingPolicy`, `stackingPolicyNote?`, `dataTraining`, `ipIndemnity`, `gotchas`, `tosHighlights`, `tiers: PlanTierV2[]`
   - `CatalogV2Schema`: `{ schemaVersion: 2, generatedAt: string, sources: Record<string, { status: 'ok' | 'stale' | 'skipped', updatedAt: string, itemCount: number }>, providers: ProviderV2[], models: NormalizedModelV2[], benchmarks: BenchmarkEntryV2[] }`
2. Add unit tests `src/lib/schemas.test.ts` validating the captured fixtures from Section 4.3 (including the `gpt-5.6-luna` `cache.write` object and `beam-contributor` null allowance).

**Acceptance:**
- `npx vitest run src/lib/schemas.test.ts` exits `0` with >= 6 passing tests.
- `npx tsc --noEmit` exits `0`.

### Milestone 4: Tier 1 Automated Fetchers & Deterministic Scrapers

**Do:**
1. Create `scripts/lib/http.ts` with `fetchText(url, opts)` and `fetchJson(url, opts)` (15s timeout, 2 retries with exponential backoff on 429/5xx, strict `User-Agent`, never logs auth headers).
2. Create `scripts/fetch-openrouter.ts` → writes `.scratch/openrouter-raw.json` (or `data/.cache/openrouter.json` gitignored).
3. Create `scripts/fetch-opencode.ts` → fetches `https://opencode.ai/inference/go/v1/models`, parses all 36+ entries cleanly (handling `cost.text` vs `cost.input` and numeric vs object `cache.write`), and writes `data/providers/opencode.json` with tiers: `OpenSource CLI ($0)`, `Go ($10)`, `Go Plus ($40)`, `Go Teams ($20/seat)`, `Zen PAYG ($0 base)`, preserving ToS/stacking metadata, setting `syncMode: 'api'` and `lastVerified: <today UTC>`.
4. Create `scripts/scrape-commandcode.ts` → fetches `usage-limits`, `plans/go`, `plans/goat`, `plans/pro`, `plans/max`, and `moat/models` using `cheerio/slim`. Extracts:
   - Exact plan prices, monthly credits, 5h caps, weekly caps (`usage-limits`).
   - Per-model monthly dollar allowances for Go, GOAT, Pro (all tables with `Monthly credits` header).
   - Free stealth/contributor models from Table[0] where Input/Output === `Free`.
   - MOAT wholesale tier (`$5/mo` annual / `$10/mo` monthly, `poolArchitecture: 'wholesale-membership'`, `paygOverflowExempt: true`, `rollingWindows` all `null`) with all discounted models using `th, td` and stripping badge/context `<span>` elements.
   - Writes `data/providers/commandcode.json` with `syncMode: 'scraper'` and `lastVerified: <today UTC>`.
5. Create `scripts/fetch-benchmarks.ts` → fetches Artificial Analysis when `AA_API_KEY` is set; if unset, logs a clear warning, keeps existing `public/data/benchmarks.json`, marks `sources.benchmarks.status = 'skipped'`, and exits `0`.
6. Write unit tests `scripts/parsers.test.ts` using saved HTML/JSON fixtures (zero network calls in `npm test`).

**Acceptance:**
- `npm run fetch:openrouter && npm run fetch:opencode && npm run scrape:commandcode && npm run fetch:benchmarks` exits `0`.
- `npx vitest run scripts/parsers.test.ts` exits `0`.
- `node -e "const p=JSON.parse(require('fs').readFileSync('data/providers/commandcode.json','utf8')); const moat=p.tiers.find(t=>t.poolArchitecture==='wholesale-membership'); if(!moat||moat.wholesaleOverlay.discounts.length<8) process.exit(1); console.log('MOAT OK:', moat.wholesaleOverlay.discounts.length);"` exits `0`.

### Milestone 5: Migrate Tier 2 Providers, Build Pipeline & Fail-Closed Validator

**Do:**
1. Migrate all 32 remaining files from `data/coding-plans/*.json` into `data/providers/*.json` conforming to `ProviderV2Schema` (`syncMode: 'manual'`, preserving original `lastVerified` dates—do NOT fake today's date). Delete `data/coding-plans/` once migrated.
2. Create `data/overrides/benchmark-aliases.json` mapping canonical model IDs to AA benchmark names so `build-data.ts` uses explicit deterministic matching first and logs any unmatched frontier models explicitly.
3. Create `scripts/build-data.ts` merging `data/providers/*.json`, OpenRouter models, and benchmarks into `public/data/{catalog,plans,models,benchmarks,last-updated}.json`.
4. Create `scripts/validate-data.ts` that:
   - Validates every `data/providers/*.json` and `public/data/catalog.json` with Zod.
   - Enforces sanity bounds: no negative prices, no `NaN`/`Infinity`, `fiveHourUsd <= weeklyUsd <= monthlyCreditsUsd` when all present, `discountPct` in `(0, 95]`.
   - Compares against previous `public/data/catalog.json` (via `git show HEAD:public/data/catalog.json` when available) and fails closed if any provider's model count drops `> 40%` or any price/allowance changes `> 30%` unless `ALLOW_LARGE_DIFF=1`.
   - Emits `.scratch/diff-summary.md` containing a clean Markdown diff table for the PR body.
5. Create `scripts/audit-sources.ts` replacing `scripts/audit-external-sources.mjs`, cross-checking Tier 2 manual providers against `tokenplans.dev` and `llmprice.com`.

**Acceptance:**
- `npm run build-data && npm run validate-data` exits `0` and writes `public/data/catalog.json`.
- Mutating a price to `-1` in a temp test causes `validate-data.ts` to exit non-zero (tested in `scripts/validate-data.test.ts`).

### Milestone 6: Modern Pricing Engine (`src/lib/pricing-v2.ts`)

**Do:**
1. Implement `src/lib/pricing-v2.ts` with these exact exported functions:
   - `computePeakShareFromSchedule(schedule: PeakSchedule): number` — computes exact weekly fraction of peak hours (e.g., Mon–Fri `01:00–04:00` + `06:00–10:00` UTC = `5 * 7 / 168 = 35 / 168 ≈ 0.208333`).
   - `computeTimeBlendedRate(input: number, output: number, cacheRead: number | null, schedule: PeakSchedule | null, customPeakShare?: number, cacheHitRate?: number): number` — computes effective blended $/1M tokens at 20:1 agentic ratio with prompt caching and peak multiplier.
   - `simulateSharedPool(items: Array<{ modelId: string; listCostUsd: number; monthlyAllowanceUsd: number }>, fiveHourFraction?: number, weeklyFraction?: number): SharedPoolResult` — exact reference algorithm:
     ```ts
     export interface SharedPoolResult {
       poolUsedFraction: number;
       coveredUsd: number;
       overflowUsd: number;
       hitsFiveHourInSingleBurst: boolean;
       hitsWeeklyInSingleWeek: boolean;
     }

     export function simulateSharedPool(
       items: Array<{ modelId: string; listCostUsd: number; monthlyAllowanceUsd: number }>,
       fiveHourFraction = 0.2,
       weeklyFraction = 0.5
     ): SharedPoolResult {
       let poolUsedFraction = 0;
       let coveredUsd = 0;
       let overflowUsd = 0;
       for (const item of items) {
         if (item.monthlyAllowanceUsd <= 0) {
           overflowUsd += item.listCostUsd;
           continue;
         }
         const neededFraction = item.listCostUsd / item.monthlyAllowanceUsd;
         const remainingFraction = Math.max(0, 1 - poolUsedFraction);
         if (neededFraction <= remainingFraction) {
           poolUsedFraction += neededFraction;
           coveredUsd += item.listCostUsd;
         } else {
           const coveredPart = remainingFraction * item.monthlyAllowanceUsd;
           coveredUsd += coveredPart;
           overflowUsd += item.listCostUsd - coveredPart;
           poolUsedFraction = 1;
         }
       }
       return {
         poolUsedFraction: Number(poolUsedFraction.toFixed(6)),
         coveredUsd: Number(coveredUsd.toFixed(2)),
         overflowUsd: Number(overflowUsd.toFixed(2)),
         hitsFiveHourInSingleBurst: poolUsedFraction > fiveHourFraction,
         hitsWeeklyInSingleWeek: poolUsedFraction > weeklyFraction,
       };
     }
     ```
   - `simulateDualPool(items, standardUsd, premiumUsd)` — for Command Code Max 10× / Max 20×.
   - `evaluateWholesaleOverlay(monthlyListSpendUsd: number, avgDiscountPct: number, membershipFeeUsd: number): { netCostUsd: number; savingsUsd: number; breakevenListSpendUsd: number; effectiveMultiplier: number }`.
   - `evaluateFreeModelContribution(freeModels: FreeModelRule[], avgTokensPerReq: number)` — computes effective free token capacity while surfacing `training: true` privacy warnings.
2. Create `src/lib/pricing-v2.test.ts` testing:
   - OpenCode Go shared pool (`$50` of `$100` model + `$10` of `$15` model → `poolUsedFraction: 1`, `coveredUsd: 57.5`, `overflowUsd: 2.5`).
   - DeepSeek V4.1 Flash peak share (`35 / 168`).
   - Command Code MOAT breakeven (`$5 / 0.60 = $8.33/mo` at 60% off DeepSeek V4.1 Flash; `$5 / 0.70 = $7.14/mo` at 70% off GLM-5.3 Flash).
   - Command Code Max 10× dual pool (`$150` standard + `$100` premium).

**Acceptance:**
- `npx vitest run src/lib/pricing-v2.test.ts` exits `0` with >= 12 passing tests.

### Milestone 7: Rolling 5h/Weekly Throttle & Overflow Engine (`src/lib/throttle-v2.ts`)

**Do:**
1. Implement `src/lib/throttle-v2.ts` deriving throttle profiles **dynamically from `ProviderV2[]`** (delete the hardcoded `src/lib/throttle-profiles.ts` array).
2. Model a 7-day (168-hour) hourly/5-minute simulation tracking:
   - Remaining **monthly pool fraction** (`1.0 → 0.0`).
   - **5-hour rolling dollar/fraction window** (opens on first request, resets 5h later, e.g. `20%` of monthly).
   - **7-day rolling weekly dollar/fraction window** (e.g. `50%` of monthly).
   - **Unthrottled PAYG / MOAT overflow toggle**: when `paygOverflowExempt === true` and the user enables on-demand credits, hitting the 5h or weekly cap routes excess spend to on-demand PAYG (never blocked!) while **preserving** the remaining monthly pool for when the window resets.
3. Create `src/lib/throttle-v2.test.ts` verifying:
   - Command Code GOAT hits 5h cap at `$20` of `$100` model usage, pauses without overflow, and continues seamlessly with overflow enabled while preserving `$80` monthly pool.
   - Command Code MOAT (`rollingWindows` all `null`) has `0` throttled hours at any burst rate.
   - OpenCode Go Plus (`$40`) delivers 2×–4× more uninterrupted burst hours than OpenCode Go (`$10`).

**Acceptance:**
- `npx vitest run src/lib/throttle-v2.test.ts` exits `0` with >= 8 passing tests.

### Milestone 8: Hybrid Budget Stacker & Pareto Frontier (`src/lib/optimizer-v2.ts`)

**Do:**
1. Implement `src/lib/optimizer-v2.ts`:
   - `computeHybridStacks(providers: ProviderV2[], budgetUsd: number, workload: WorkloadMix, options: { allowProhibitedMultiAccount: boolean; includeMoatOverlay: boolean; minCodingIndex?: number }): HybridStackRecommendation[]`
   - Supports combining **subscriptions** (respecting `stackingPolicy !== 'prohibited'` for duplicate accounts unless overridden) + **wholesale membership overlay (MOAT `$5/mo` + discounted PAYG overflow)** + **direct PAYG overflow** so every dollar of `budgetUsd` is allocated optimally.
   - `computeParetoFrontier<T extends { cost: number; score: number }>(points: T[]): Array<T & { isPareto: boolean }>` — computes the exact upper-left staircase Pareto frontier (lower cost + higher score dominates).
   - `computeCompositeScore(score: number, bestScore: number, cost: number, cheapestCost: number, scoreWeight: number): number` — matches Harness Leaderboard's formula: `(score / bestScore) * 100 * scoreWeight + (cheapestCost / cost) * 100 * (1 - scoreWeight)`.
2. Create `src/lib/optimizer-v2.test.ts` verifying:
   - `$100/mo` DeepSeek V4.1 Flash hybrid stack (`OpenCode Go Plus $40 + Command Code GOAT $10 + MOAT $5 + $45 MOAT PAYG`) yields `$412.50` list value (`4.13×` effective multiplier).
   - Pareto frontier correctly marks dominated plans `isPareto: false` and frontier plans `isPareto: true`.
   - Composite score at `scoreWeight = 0.7` matches exact formula within `1e-6`.

**Acceptance:**
- `npx vitest run src/lib/optimizer-v2.test.ts` exits `0` with >= 10 passing tests.

### Milestone 9: Harness Leaderboard Shell, Design System & Results Tab

**Do:**
1. Update `src/index.css` with a crisp, light-first + dark-toggle editorial research aesthetic inspired by Hugging Face Harness Leaderboard: high-contrast typography, `font-variant-numeric: tabular-nums`, compact bordered cards, subtle accent highlights for best-in-column cells, zero cluttered gradients.
2. Build `src/components/layout/`:
   - `TopBar.tsx`: Brand (`Token-Max v2.0`), global freshness timestamp (`updated YYYY-MM-DD HH:MM UTC`), expandable `What changed` changelog strip, dark/light toggle.
   - `FilterPills.tsx`: Compact top pill bar (`Model Focus`, `Monthly Budget` [$10 / $20 / $50 / $100 / $200 / custom], `Cache Hit` [0% / 75% / 90%], `Peak Traffic` [Auto / Off-Peak / Peak], `Stacking Policy` [ToS-Safe / All]).
   - `TabNav.tsx`: 5 top-level tabs: `Results`, `Optimizer`, `Limits & Burst`, `Tools`, `Method & FAQ`.
3. Build `src/components/results/` (6 sub-tabs mirroring Harness Leaderboard):
   - `OverallBars.tsx`: Interactive **Quality vs. Value Weight Slider** (default 70% Value / 30% Coding Score) + ranked horizontal bars with tie brackets (`<= 2%` gap grouped as tied).
   - `PerformanceBars.tsx`: Ranked bars by effective monthly tokens / requests on selected model.
   - `CostBars.tsx`: Ranked bars by effective $/1M tokens (cheapest first) with MOAT / Off-Peak badges.
   - `ParetoChart.tsx`: Recharts log-scale X-axis (effective $/1M tokens or $/mo) vs Y-axis (Coding Index or Monthly Tokens) with highlighted Pareto staircase line and faded dominated dots.
   - `RankMatrix.tsx`: Heatmap matrix of `Plan × Flagship Models` (DeepSeek V4.1 Flash, GLM-5.3, GLM-5.3 Flash, Kimi K3, Claude Sonnet 5.5, GPT-5.6 Luna) showing rank + dollar allowance / M tokens per cell and "Best vs. worst" footer row.
   - `LeaderboardTable.tsx`: KPI summary strip (4 stat cards: Highest Value Multiplier, Cheapest $/1M, Largest Single Pool, Freshness Coverage) + dense sortable table with highlighted best-in-column cells, `Pareto` badge, `syncMode` + `FreshnessBadge` (`<=14d` green, `15-30d` amber, `>30d` red).

**Acceptance:**
- `npm run build && npm run lint` exits `0`.
- `npm test` exits `0`.

### Milestone 10: Optimizer, Limits & Burst, Tools, and Method & FAQ Tabs

**Do:**
1. Build `src/components/optimizer/`:
   - `HybridStacker.tsx`: Budget slider + workload model-mix selector → displays top 5 hybrid stacks (combining subscriptions + MOAT wholesale + PAYG overflow), effective multiplier, ToS stacking badge, and itemized breakdown.
   - `MoatCalculator.tsx`: Interactive breakeven calculator showing exact MOAT payback point (`$5/mo` annual vs `$10/mo` monthly) across the 12 live-scraped discounted models vs Direct and OpenRouter (+5.5%).
2. Build `src/components/limits/BurstSimulatorV2.tsx`:
   - Concurrency + daily sprint hours + model selector + **Enable PAYG/MOAT Overflow** toggle.
   - Recharts 7-day timeline showing 5-hour rolling meter, weekly rolling meter, monthly pool drain, and overflow spend (in USD) vs hard-block downtime.
3. Build `src/components/tools/ToolsHub.tsx`:
   - Clean sub-tab switcher hosting the 6 ported utility calculators (`SessionReceipt`, `HardwareBreakeven`, `ReasoningExploder`, `TeamEconomics`, `TosAudit`, `ConfigExporter`), updated to consume `useCatalog()` v2 types.
   - Delete unused legacy page wrappers in `src/pages/` once routed through `App.tsx`.
4. Build `src/components/method/MethodAndFaq.tsx`:
   - Explicit methodology (20:1 agentic ratio, prompt cache math, shared proportional pool formula, UTC peak schedule calculation, Pareto dominance).
   - Live **Data Sources & Freshness Audit Table** listing all 34 providers, `syncMode`, `lastVerified`, staleness badge, and clickable `sourceUrls`.

**Acceptance:**
- `npm run build && npm run lint && npm test` exits `0` with zero TypeScript errors and zero skipped tests.

### Milestone 11: CI Workflows & Automated PR Diff Gate

**Do:**
1. Update `.github/workflows/update-data.yml`:
   - Keep SHA-pinned actions (`checkout`, `setup-node` Node 22).
   - Run `npm run update-data` followed by `npm run validate-data`.
   - Stage `data/providers/` and `public/data/`.
   - Open or update a PR on branch `data-refresh/YYYY-MM-DD` whose body includes the generated `.scratch/diff-summary.md` Markdown table. Never push directly to `main`.
2. Update `.github/workflows/deploy.yml`:
   - Run `npm ci`, `npm run lint`, `npm run build-data`, `npm run validate-data`, `npm test`, `npm run build`, and deploy `dist/` to GitHub Pages.
3. Verify both YAML files parse cleanly with a quick Node check.

**Acceptance:**
- `node -e "const fs=require('fs'); for (const f of ['.github/workflows/deploy.yml','.github/workflows/update-data.yml']) { const s=fs.readFileSync(f,'utf8'); if(!s.includes('node-version: 22')) throw new Error(f); } console.log('WORKFLOWS OK');"` exits `0`.
- `npm run build-data && npm run validate-data && npm run lint && npm test && npm run build` exits `0`.

### Milestone 12: Spec Audit & Pull Request

**Do:**
1. Walk through every item in Section 8 (Definition of Done) and verify each against the actual codebase.
2. Run the full verification sequence:
   ```bash
   npm run lint
   npm run build-data
   npm run validate-data
   npm test
   npm run build
   ```
3. Confirm `git status` is clean and `.scratch/` is ignored.
4. Push `feat/v2-rewrite-harness-style` and open a PR with this exact body structure:
   - `## Summary` (3 bullets: pipeline consolidation, v2 pricing/throttle/stacking engine, Harness Leaderboard UI)
   - `## Verification` (exact command outputs for `lint`, `validate-data`, `test`, `build`)
   - `## Known Limitations` (copied from `docs/NOTES.md`)

**Acceptance:**
- All 5 verification commands exit `0`.
- `git status --porcelain` prints empty output.

## 7. Gotchas

1. Never import `cheerio` from root—always `import * as cheerio from 'cheerio/slim'` to avoid `undici`'s Node 20 `File` global crash.
2. In `https://commandcode.ai/moat/models`, column 1 (Model name) is a `<th>`, not a `<td>`; always query `$(tr).find('th, td')` or every price column shifts left by 1.
3. In `https://commandcode.ai/moat/models`, strip child `<span>` badges matching `/^(?:\d+(?:\.\d+)?[KM]|[A-Z][a-z])$/` from the model cell so lab initials (`Th`, `St`, `Am`) and context sizes (`1M`, `1.05M`) don't pollute model names.
4. In `https://opencode.ai/inference/go/v1/models`, `cost.text.input.cache.write` can be a TTL-keyed object (`{"30m":0.25,"12h":0.5}`) instead of a number; validate with `z.union([z.number(), z.record(z.number())])`.
5. In `https://opencode.ai/inference/go/v1/models`, free contributor models have `go.monthly_usage: null` and omit `cost.text`; always guard before reading `cost.text.input.price`.
6. OpenCode Go / Go Plus and Command Code Go / GOAT / Pro use **one shared proportional meter** (`sum(spend_i / allowance_i) <= 1.0`), NOT independent per-model allowances.
7. Command Code on-demand/PAYG overflow skips both the 5-hour and weekly rolling window checks while preserving remaining monthly included credits.
8. `https://artificialanalysis.ai/api/v2/language/models/free` returns `401` without `AA_API_KEY`; `fetch-benchmarks.ts` must gracefully preserve existing `benchmarks.json` when the env var is absent.
9. `https://commandcode.ai/docs/plans/goat.md` returns `404`; scrape the SSR HTML tables directly.
10. Vite 8 / Vitest 5 (`rolldown@1.3.4`) require Node `>= 22.12.0`; never downgrade CI below Node 22.
11. Do not fabricate `lastVerified: <today>` for Tier 2 manual providers during migration—preserve their real dates so staleness badges work honestly.
12. Every external HTTP request from scripts must set a descriptive `User-Agent` and a `15s` timeout (`AbortSignal.timeout(15000)`).

## 8. Definition of done

- [ ] `data/generate_plans.py`, `scripts/generate_source_md.py`, and `data/coding-plans/` are deleted; `data/providers/*.json` + `src/lib/schemas.ts` (Zod) are the single source of truth.
- [ ] `npm run update-data` live-fetches OpenRouter, OpenCode Go API (`opencode.ai/inference/go/v1/models`), and Command Code docs + MOAT (`cheerio/slim`), with graceful `AA_API_KEY` fallback.
- [ ] `npm run validate-data` enforces Zod schemas, sanity bounds, and >30% swing / >40% drop fail-closed gates, and emits `.scratch/diff-summary.md`.
- [ ] `pricing-v2.ts`, `throttle-v2.ts`, and `optimizer-v2.ts` accurately model shared proportional pools, rolling 5h/weekly caps, unthrottled PAYG overflow, Command Code MOAT wholesale discounts, UTC peak/off-peak schedules, free stealth/contributor models, and hybrid budget stacking.
- [ ] UI follows the Hugging Face Harness Leaderboard architecture (filter pills, 5 tabs, freshness strip, weight slider, tie-bracketed bars, log-scale Pareto frontier, model rank matrix, sortable leaderboard with freshness badges, MOAT calculator, burst simulator, ported Tools hub, Method & FAQ).
- [ ] All unit tests (`schemas`, `parsers`, `validate-data`, `pricing-v2`, `throttle-v2`, `optimizer-v2`, plus 6 ported calculator suites) pass via `npm test` with zero skipped tests.
- [ ] `npm run lint`, `npm run build-data`, `npm run validate-data`, `npm test`, and `npm run build` all exit `0` on Node 22.
- [ ] `.github/workflows/update-data.yml` and `deploy.yml` use Node 22, SHA-pinned actions, and PR-gated data updates.
- [ ] `docs/NOTES.md` logs all verification outputs and discrepancies, and PR is opened from `feat/v2-rewrite-harness-style`.
