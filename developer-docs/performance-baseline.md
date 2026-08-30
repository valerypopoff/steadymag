# Workspace performance baseline

This baseline records the current 100-project library implementation and its
enforceable delivery budget. It is not, by itself, a reason to build a thumbnail
pipeline: 100 DOM card iframes use lazy loading, so only visible cards initially
request previews. Revisit thumbnail delivery only when a fresh profile breaches
the checked-in budget or a deliberately approved product change replaces it.

## 2026-08-27 local baseline

Source artifacts:
[`../performance/baselines/library-100-local.json`](../performance/baselines/library-100-local.json)
and [`../performance/baselines/library-100-budget.json`](../performance/baselines/library-100-budget.json).
It was captured from a clean `steadymag-profile` Compose project on this host
with Playwright Chromium `151.0.7922.34`, a 1440×900 CSS-pixel viewport, and
one seeded project plus 99 blank projects.

| Measure | Initial library | After a complete scroll traversal | Budget |
| --- | ---: | ---: | ---: |
| Project cards / iframe elements | 100 / 100 | 100 / 100 | exactly 100 / 100 |
| Browser resources | 57 | 109 | ≤75 / ≤125 |
| Preview-iframe requests | 48 | 100 | ≤60 / exactly 100 |
| Resource transfer | 481,497 bytes | 481,497 bytes | ≤1,000,000 bytes |
| Used JS heap | 27,600,000 bytes | 27,600,000 bytes | ≤50,000,000 bytes |
| Long-task count / duration | 0 / 0 ms | 0 / 0 ms | ≤1 / ≤125 ms |

The library reached its loaded project-status state in **233 ms** after the
sign-in click, within the **750 ms** status-ready budget. This is a reproducible
UI-readiness measurement, not a general browser "time to interactive" claim. A
scripted full scroll traversal took **4,045 ms**, including intentional 175 ms
settling pauses at each viewport step so lazy frames could begin loading, within
the **6,500 ms** traversal budget. The raw Playwright trace is left locally
beside the JSON baseline and ignored by Git; it is the evidence for browser CPU
work because there is no portable in-page CPU-percentage API.

`pnpm build:report` now inspects the production Vite manifest and enforces a
500,000-byte JavaScript and 75,000-byte CSS budget for the Studio HTML entry's
static import closure. The dynamically imported Canvas route is intentionally
outside that initial-navigation measure; it is the concrete Phase 7 route
boundary rather than an exemption for eager code. The report prints the exact
current artifact sizes on each run. The latest 2026-08-27 report measured
**405,924 B JavaScript** and **54,174 B CSS**, both within the budget.

## Reproduce safely

Start a fresh, isolated profile stack on port 8082:

```powershell
$env:PUBLIC_VIEWER_ORIGIN = "http://viewer.localhost:8082"
docker compose -p steadymag-profile -f compose.yaml -f compose.profile.yaml up -d --wait
node scripts/profile-library.mjs
```

The script exits before mutation if the target already has an owner. It creates
exactly the configured `STEADYMAG_PROFILE_PROJECT_COUNT` (100 by default), then
writes a JSON result to `STEADYMAG_PROFILE_OUTPUT` (default:
`performance/baselines/library-100-local.json`) and a sibling raw trace zip.
It validates that fresh report against `STEADYMAG_PROFILE_BUDGET` (default:
`performance/baselines/library-100-budget.json`) after writing it, so a breach
preserves its diagnostic artifact and exits nonzero. It also rejects non-local
targets before reading or writing data. That approved budget is specifically for
100 projects; profiling another count requires a matching explicit budget before
the script starts its disposable workspace. Never run it against a development,
shared, or production workspace.

The budget file is itself validated before the disposable stack is touched, and
the report must contain every measured field used by the budget. In particular,
missing preview-iframe telemetry is a failed measurement, never interpreted as
zero requests; every reported measurement must also be finite and non-negative.
This prevents partial or malformed browser telemetry from producing a
misleading passing baseline.

After recording the artifact, remove only the explicitly named disposable
stack:

```powershell
docker compose -p steadymag-profile -f compose.yaml -f compose.profile.yaml down -v
```

The baseline is synthetic. Repeat it on a representative non-disposable
workspace before proposing a thumbnail, request, memory, or interaction-budget
change. Do not weaken the checked-in budget without equivalent replacement
evidence and an updated D5 decision record.
