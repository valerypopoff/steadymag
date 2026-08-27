# Workspace performance baseline

This is a diagnostic baseline, not a performance promise or a reason to build
a thumbnail pipeline. It records the current library implementation: 100 DOM
card iframes use lazy loading, so only visible cards initially request previews.
Revisit a thumbnail design only after an agreed user-facing budget is exceeded.

## 2026-08-27 local baseline

Source artifact:
[`../performance/baselines/library-100-local.json`](../performance/baselines/library-100-local.json).
It was captured from a clean `steadymag-profile` Compose project on this host
with Playwright Chromium `151.0.7922.34`, a 1440×900 CSS-pixel viewport, and
one seeded project plus 99 blank projects.

| Measure | Initial library | After a complete scroll traversal |
| --- | ---: | ---: |
| Project cards / iframe elements | 100 / 100 | 100 / 100 |
| Browser resources | 57 | 109 |
| Preview-iframe requests | 48 | 100 |
| Resource transfer | 643,932 bytes | 643,932 bytes |
| Used JS heap | 27,600,000 bytes | 27,600,000 bytes |
| Long-task count / duration | 0 / 0 ms | 0 / 0 ms |

The library reached its loaded project-status state in **242 ms** after the
sign-in click. This is a reproducible UI-readiness measurement, not a general
browser "time to interactive" claim. A scripted full scroll traversal took
**4,033 ms**, including intentional 175 ms
settling pauses at each viewport step so lazy frames could begin loading. The
raw Playwright trace is left locally beside the JSON baseline and ignored by
Git; it is the evidence for browser CPU work because there is no portable
in-page CPU-percentage API.

`pnpm build:report` now inspects the production Vite manifest and enforces a
500,000-byte JavaScript and 75,000-byte CSS budget for the Studio HTML entry's
static import closure. The dynamically imported Canvas route is intentionally
outside that initial-navigation measure; it is the concrete Phase 7 route
boundary rather than an exemption for eager code. The report prints the exact
current artifact sizes on each run. The latest 2026-08-27 report measured
**399,700 B JavaScript** and **54,174 B CSS**, both within the budget.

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
It also rejects non-local targets before reading or writing data. Never run it
against a development, shared, or production workspace.

After recording the artifact, remove only the explicitly named disposable
stack:

```powershell
docker compose -p steadymag-profile -f compose.yaml -f compose.profile.yaml down -v
```

The baseline is synthetic. Repeat it on a representative non-disposable
workspace before setting a thumbnail, request, memory, or interaction budget.
