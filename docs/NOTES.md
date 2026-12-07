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
