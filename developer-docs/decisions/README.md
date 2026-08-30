# Refactor decisions

These records are the deliberate decisions that gate the Studio refactor in
[`../../refactor.md`](../../refactor.md). They are not a description of features
already implemented. The current implementation contract remains the documents
listed in [`../README.md`](../README.md).

| Record | Status | Gate |
| --- | --- | --- |
| [D1 — Text model](d1-text-model.md) | retained bounded v5 text | Phase 5 adapter complete; Phase 6 is not applicable |
| [D2 — History](d2-command-history.md) | implemented; legacy snapshot decoder retired | Phase 1 complete; governs scoped inverse additions |
| [D3 — Viewer runtime](d3-viewer-runtime.md) | implemented | governs the manifest, App route, cache, and CSP contract |
| [D4 — Browser proof isolation](d4-browser-proof-isolation.md) | approved and implemented for local proof | governs Phase 0 E2E work |
| [D5 — Library thumbnails](d5-library-thumbnails.md) | current iframe delivery approved by a checked-in budget | governs any future thumbnail work |

Update a record when its decision, evidence, compatibility window, or owner
changes. Do not convert a deferred target into a current-architecture claim.
