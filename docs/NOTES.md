# Token-Max v2 — Notes Log

## M1 Baseline (2026-12-07)
- `node -v` → v26.13.1 (>=22.12.0 OK)
- `npx tsc --version` → Version 6.0.3
- `npx vitest --version` → vitest/5.x (see output; also writes .vitest/json/output.json artifact — gitignore needed check)
- `npx tsx --version` → tsx v4.23.15
- `npx oxlint --version` → 1.83.0 (spec ^1.81.0 satisfied via latest patch)
- Deleted data/generate_plans.py, scripts/generate_source_md.py
- Branch feat/v2-rewrite-harness-style created. .scratch/ gitignored.

## M2 Live Spike (2026-12-07)
Command: `npx tsx .scratch/verify-live.ts`
```
openrouter 470
opencode_paid 27
opencode_free 3
opencode_total 36
cc_usage_plans 6
cc_goat_models 71
cc_moat_discounted 12
cc_moat_first GLM-5.3 Flash
M2_ALL_OK
EXIT:0
```
Discovery: MOAT table columns are [discount(td, unicode minus U+2212), model(th scope=row), MOAT, Direct, OpenRouter+5.5%]. Header row th cells. Model name is in span[translate=no]; context span like 1M/1.05M and lab-initial icon spans must be stripped. Selecting only td shifts columns. Discounted = rows whose first cell matches /\d+%/ (12 rows).
CC plans: go tables: catalog + requests + 2x Monthly credits (17+38=55 models). goat: 21+2+48=71. pro: 21+21+48=90. max: distinct table [Plan,Price/mo,Credits/mo,...] + limits table + credits tables with "Max 10× credits" headers — parser must handle Max specially (dual pools per prompt: Max10x $150 std/$100 prem, Max20x $300 std/$200 prem — verify from page body text if present; table3 credits may differ per tier).

## M3-M12 Summary (2026-12-07)
- M3 schemas: 9 tests pass (`npx vitest run src/lib/schemas.test.ts`).
- M4 fetchers: live runs — openrouter 470, opencode paid=27 free=3, commandcode tiers=7 goatModels=71 moatDiscounted=12; AA fallback exits 0 with warning when AA_API_KEY unset. parsers.test 9 pass.
- M5 migration: 32 Tier-2 providers migrated preserving lastVerified (2026-09-19); build-data catalog: 34 providers/470 models/36 benchmarks; validate OK; OpenRouter -1 sentinel router pricing clamped to 0 in normalizeOpenRouter.
- M6 pricing-v2: 20 tests pass (shared pool 57.5/2.5, peak 35/168, MOAT breakeven 8.33/7.14, Max dual pool).
- M7 throttle-v2: 12 tests pass; legacy throttle.ts/throttle-profiles.ts deleted, profiles derived from ProviderV2[].
- M8 optimizer-v2: 12 tests pass; $100 hybrid = Go Plus $40 + GOAT $10 + MOAT $5 + $45 PAYG = $412.50 (4.125x).
- M9 shell: build pass; `npm run lint` through the agent shell wrapper intermittently reports "ESLint output (JSON parse failed)" exit 1, while `./node_modules/.bin/oxlint` and redirected `npm run lint >file` both exit 0 with zero warnings (wrapper artifact, not a code finding).
- M10 tabs: HybridStacker/MoatCalculator/BurstSimulatorV2/ToolsHub (6 ported calculators via v2 adapters in useModels/usePlans)/MethodAndFaq wired; unused legacy pages deleted.
- M11 workflows: node-version 22 both; update-data stages data/providers + public/data and PR body includes .scratch/diff-summary.md; YAML parses (pyyaml).

## Known Limitations
- Artificial Analysis authenticated shape unverified (no AA_API_KEY in this environment); fetch-benchmarks preserves legacy benchmarks.json and marks source skipped.
- Benchmark matching covers 16/470 OpenRouter models (36 AA entries); unmatched frontier models are logged by build-data, not silently dropped from catalog.
- Tier-2 manual providers (32) retain 2026-09-19 lastVerified dates; UI freshness badges will show stale honestly until manually re-verified.
- BurstSimulatorV2 daily-sprint control is modelled as sustained rate x concurrency (conservative bound), not intra-day burst shaping.
- ToolsHub calculators consume catalog data through legacy-shape adapters (useModels/usePlans); estimates derived from monthlyCreditsUsd/blended rate are approximate.
- Ollama/other Tier-2 pool semantics approximated as flat-credit/payg in migration heuristics.
- public/data/catalog.json embeds generatedAt timestamps, so build-data always churns timestamps on re-run.

## Repo hardening + bot auto-merge (2026-12-07, PR pending)
Decisions: native auto-merge, 0 approvals (checks+guard gate), job-scoped GITHUB_TOKEN, squash-only.
- `scripts/data-guard.ts`: fail-closed path allowlist (`data/providers/**`, `public/data/**`); 5 unit tests.
- `update-data.yml`: split fetch (secrets, contents:write) / guard (no secrets, persist-credentials:false) / open-pr (gh pr merge --auto --squash --delete-branch). Artifact SHAs verified via API (upload-artifact v4.6.2 ea165f8…, download-artifact v4.3.0 d3f86a1…) after two invented SHAs failed to resolve.
- New `ci.yml`: canonical `data-guard` check on human PRs (path guard only for data-refresh branches) + workflow_run trampoline re-running guard/validate on bot heads (GITHUB_TOKEN PRs do not trigger pull_request workflows).
- Gate before PR: lint 0, build-data OK (34/470), validate OK, tests 192 passed, build OK.

## Hardening rollout verification (2026-12-08)
- PR #35 merged (07f03cf); ruleset protect-main active: deletion/non-FF block, linear history, PR+thread-resolution, squash-only, required check data-guard. allow_auto_merge=true, delete_branch_on_merge=true (verified via API).
- Coach: repo Actions were DISABLED (enabled=false) — all workflow runs were silently dead incl. update-data cron. Enabled via API; allowed_actions=selected + sha_pinning_required=true (org policy) — all workflow actions are SHA-pinned so CI runs.
- Synthetic PR #36 (data-only): data-guard PASS 26s, merged 417911f. Negative PR #37 (src touch): data-guard FAIL 21s, BLOCKED, closed unmerged.
- Known unrelated noise: CodeQL python analyze job fails on PRs (pre-existing dynamic workflow); not a required check.
