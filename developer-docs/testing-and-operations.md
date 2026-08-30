# Testing and operations

## Local development

Install once with `pnpm install`, ensure Docker Desktop is running, then start
the live development stack with:

```powershell
npm run dev
```

This launcher starts loopback-only PostgreSQL (`55432`) and SeaweedFS (`58333`),
applies migrations, starts the App at `http://localhost:3000`, and starts Vite
Studio at `http://localhost:5173`. `dev`, `dev:services`, and `dev:stop` use
the same Compose-command resolver: they prefer the Docker Compose plugin and
fall back to standalone `docker-compose` when that is what Docker Desktop
provides. `dev:services` starts only the local backing services when the App
and Studio will be run separately.
Bootstrap an owner in Studio on first use. The seeded public Viewer is available
under the App’s `/p/...` route. Stop the processes with `Ctrl+C`; stop
persistent local containers later with:

```powershell
npm run dev:stop
```

For a production-like local topology use `docker compose up --build`, which
adds Caddy and the configured Studio/Viewer `.localhost` origins. Caddy uses
the checked-in `Caddy.Dockerfile`, so proxy route changes are part of the image
and cannot be silently missed by an unchanged bind-mounted container. Copy
`.env.development.example` to ignored `.env.development` only when overriding
local disposable endpoints; never commit credentials.

## Required checks

| Change type | Minimum verification |
| --- | --- |
| document model/commands/renderer | `pnpm typecheck`, `pnpm test:unit`, targeted render/model test |
| Canvas/Studio interaction | above plus targeted browser E2E where a user gesture changed |
| App route, publishing, auth, media | typecheck, unit/service tests, relevant E2E/public route probe |
| Compose/runtime/config | `pnpm build`, Compose config/startup check, relevant smoke test |
| Markdown-only documentation | inspect links/content and run `git diff --check` |

The standard commands are:

```powershell
pnpm typecheck
pnpm test:unit
pnpm build
pnpm build:report
pnpm test:e2e
```

`pnpm build:report` runs the normal production build and verifies the Studio
HTML entry's static import closure against
[`../performance/baselines/studio-entry-build.json`](../performance/baselines/studio-entry-build.json).
It intentionally excludes the dynamically imported Canvas route; that is the
measured editor route boundary, not a hidden exception for eagerly imported
code.

When testing Scale Layout under `npm run dev`, Preview loads the App runtime
through Studio Vite's `/viewer-runtime/*` proxy. Do not replace that proxy with
an inline formula or an external script: Preview and public Viewer must keep
the same manifest-selected browser artifact.

Canvas is a lazy editor route after project opening. Its Suspense state is
visible, and a failed chunk presents a reload action rather than leaving the
editor surface blank. Retain an equivalent recovery path if its load boundary
or split point changes.

`pnpm test` is the stable alias for the repository-wide `pnpm test:unit`
suite. Do not recursively invoke package-local Vitest scripts: the shared
discovery configuration intentionally owns one cross-workspace test graph.

`pnpm test:e2e` defaults to the dedicated port-8081 disposable Compose stack,
formed by `compose.yaml` plus `compose.e2e.yaml`, not the ordinary port-80
local stack. The override pins `PUBLIC_VIEWER_ORIGIN` to the port-8081 Viewer
origin; start it with `docker compose -p steadymag-e2e -f compose.yaml -f
compose.e2e.yaml up -d --build --wait`. On a fresh local, `.localhost`, or
loopback stack, Playwright creates a unique local owner automatically and stores
its generated credentials only in ignored `.cache/steadymag-e2e-state.json`.
Later runs reuse those credentials only for the same local origin and never
reuse user-supplied environment credentials. A fresh non-local target is
rejected unless the caller explicitly sets
`STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP=true` for that run. Each browser scenario
then gets a fresh project cloned from the untouched bootstrap seed through the
normal expected-version command API. This removes the shared-project ordering
hazard without adding a privileged test-only data path.

Browser helpers must wait for an authoritative settled draft revision
(`Draft vN`), not merely a matching status message or the transient
`Saving…` state: success notices may be intentionally quiet, may be reused by
two consecutive actions, and do not identify which command settled. The
publish helper follows the same rule: it waits for the specific publish POST to
succeed before treating the public revision as available; the success notice is
only a UI confirmation after that durable boundary. The
workspace Google-font library is deliberately shared across scenario projects;
tests should assert that a newly remembered font is present, Roboto remains
first, and the library has no duplicates rather than asserting a globally
fixed complete list.

If the target already has an owner, provide both `STEADYMAG_E2E_EMAIL` and
`STEADYMAG_E2E_PASSWORD`; the suite otherwise stops before changing anything.
It creates normal projects and revisions and cannot delete them through a hidden
endpoint, so never point it at production or a valuable shared instance. Remove
the isolated Compose volumes after proof. `STEADYMAG_E2E_BASE_URL` and
`STEADYMAG_E2E_VIEWER_BASE_URL` support an alternate stack. The functional
cases are split by product seam and the deterministic Studio UI snapshots live
in `e2e/ui-visuals.spec.ts`; see [`../e2e/README.md`](../e2e/README.md) for
the scenario manifest and baseline-update procedure.

## Test ownership

- Model resolution/migration/inline colour behaviour:
  `packages/document-model/src/*.test.ts`
- Shared command schema and inverse-history round trips:
  `packages/document-model/src/command-history.test.ts`
- Studio draft lifecycle and atomic selection invariants:
  `apps/studio/src/draft-session.test.ts` and
  `apps/studio/src/canvas-selection.test.ts`
- Feature-controller ownership and widget-stack construction:
  `apps/studio/src/layers-controller.test.ts`,
  `media-controller.test.ts`, and `widget-factory.test.ts`
- Canvas geometry and selection math:
  `apps/studio/src/canvas-geometry.test.ts`
- Typography multiplier/pixel conversion, project-font creation fallback, and
  project Text-style command/history coverage:
  `apps/studio/src/typography-values.test.ts`,
  `apps/studio/src/widget-factory.test.ts`, and
  `packages/document-model/src/{resolve,command-history}.test.ts`
- App service rules/assets/projects: `apps/app/src/services/*.test.ts` and
  `apps/app/src/app.test.ts`
- Viewer-runtime deployment manifest validation:
  `apps/app/src/viewer-runtime-asset.test.ts`
- Shared visual renderer and Scale Layout runtime:
  `packages/renderer/src/viewer-document.test.tsx` and
  `packages/renderer/src/viewer-runtime.test.ts`; runtime build shape:
  `packages/renderer/viewer-runtime-build.test.ts`
- Studio App-origin proxy routing: `apps/studio/studio-proxy.test.ts`
- Compose resolver/plugin fallback: `scripts/docker-compose-command.test.mjs`
- Browser publication/Studio flows: seam-specific `e2e/*.spec.ts` files plus
  the shared `e2e/support/` fixture/helpers and manifest; see
  [`../e2e/README.md`](../e2e/README.md) before moving a scenario.
  `preview.spec.ts` specifically protects both settled Viewer entry and the
  deferred WYSIWYG-commit interval before a save reaches the draft queue.
  `text-and-widgets.spec.ts` also owns rail transition phases, metric typing and
  scrubbing, upper/lower typography-lock behavior, system-font exclusion,
  project adoption, and same-origin Preview/public delivery. `ui-visuals.spec.ts` freezes the typography panel,
  its variable-runner, dual-lock, and static-dropdown states, the font picker, and
  Google-font library geometry.
- E2E safety guard: `e2e/support/e2e-target.test.ts` proves that automatic
  bootstrap remains local by default, a remote empty instance requires an
  explicit acknowledgement, and generated credentials cannot cross target or
  credential-source boundaries.

Playwright discovers only `e2e/**/*.spec.ts`; support checks stay in Vitest so a
shared helper cannot accidentally become a second browser test with a different
runner contract.

When adding a feature, add coverage at the lowest durable layer first. Browser
coverage should protect real interaction seams (focus, selection, drag,
publication, routing), not duplicate every unit assertion.

## Workspace performance baseline

The current 100-project library baseline is documented in
[`performance-baseline.md`](performance-baseline.md). Run it only on the
explicit `steadymag-profile` disposable Compose stack; the script refuses a
target that already has an owner or is not local. It creates normal projects
through the App,
captures browser resource/heap/scroll measurements and a local raw Playwright
trace, then writes the reviewed JSON baseline under `performance/baselines/`.
The fresh report is checked against the reviewed
`library-100-budget.json` contract after it is written; a failure keeps the
trace/report for diagnosis and exits nonzero. The trace is intentionally ignored
because it is host-specific and can be large.
The profiler also rejects a malformed budget before bootstrapping its disposable
workspace and rejects incomplete report telemetry rather than substituting zero
values for missing metrics; finite profile measurements must also be
non-negative.
After a profile, inspect `docker compose -p steadymag-profile ... ps` and remove
only that named disposable stack with the documented `down -v` command.

## Data, backup, and recovery

PostgreSQL stores workspace metadata, drafts, revisions, and asset catalogues.
S3-compatible storage stores normalized images and MP4 sources. The local VM’s
database/media volume is not a backup. Production requires encrypted backups of
both stores outside the VM and regular restores into a clean environment.

Migration files are append-only. Create a new numbered SQL migration and update
the Drizzle journal for schema changes; never edit an applied migration. Before
deploying, verify the App can reach the configured bucket, database, and local
font assets, and that public viewer/media origins agree with the proxy setup.

## Debugging boundaries

- A missing visual feature in Preview/public usually belongs in
  `packages/renderer`, not Canvas CSS.
- A stale save or conflict begins at `DraftSession`’s FIFO write boundary and
  ends at the App’s expected-version `saveDraftIfVersion` path; inspect both
  before adding retries. Do not replay queued commands after recovery: the
  session invalidates them and reloads the current draft.
- A media privacy issue must be traced through the App’s route authorization,
  repository public-reference lookup, and manifest/revision creation—not merely
  the client URL.
- A document data issue should be reproduced with a command/model test before
  a browser-level workaround is considered.
