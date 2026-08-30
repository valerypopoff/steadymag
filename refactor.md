# SteadyMag Studio refactor plan

**Status:** All applicable refactor phases are implemented and locally
verified on `develop` as of 2026-08-27. Phases 0–5 and 7 are complete; Phase
6 is not applicable because D1 retains bounded v5 text. Phase 1's temporary
`restore-document` compatibility path is retired, the remaining Phase 4
feature panels have focused modules, and Phase 7 has an enforceable
100-project delivery budget. This file is the completed refactor record;
`developer-docs/` remains the source of truth for current runtime behavior.

This completed record preserves the intended end state, implementation order,
guards, tests, and rollback boundaries. `developer-docs/` remains the contract
for current behaviour; update the relevant current-behaviour document in every
production-code change made under this plan.

## Scope and non-goals

This refactor stabilizes the implemented version-5 product slice: one
self-hosted Fastify application, PostgreSQL, S3-compatible media storage,
Desktop/Mobile layouts, Text/Shape/Picture widgets, Canvas, Preview, public
Viewer, workspace library, draft versioning, and publishing.

It does **not** introduce a microservice architecture, Kubernetes, real-time
collaboration, tablet layout, new widget families, forms, code embeds, or a
general design-system framework. A new feature may accompany a refactor only
when it is necessary to preserve an existing contract or validate a decided
text-model migration.

The approach is a strangler refactor: establish characterization tests, extract
one ownership boundary at a time, keep adapters at old seams temporarily, then
delete the old path only after its replacement passes the same contract tests.
Do not create a long-lived rewrite branch or run old and new persistence paths
for the same user mutation.

## Verified baseline and finding ledger

| Finding | Evidence | Refactor consequence |
| --- | --- | --- |
| Studio was a multi-domain component. | The initial audit found `apps/studio/src/studio-app.tsx` at 3,252 lines, owning bootstrap/routing, session writes/history, dock panels, asset handling, preview, icons, and reusable controls. | Extract session state, chrome state, UI primitives, and feature panels without moving all code at once. |
| Canvas is a second multi-domain component. | `apps/studio/src/canvas-editor.tsx` is 1,382 lines with pointer transforms, marquee, clipboard, WYSIWYG lifecycle, scrolling, height drag, guides, and transient rendering. | First isolate pure gesture/geometry logic; retain one Canvas composition component. |
| Browser coverage was concentrated rather than absent. | Initial audit: `e2e/publish.spec.ts` held 16 scenarios. Phase 0 distributed them across seam specs, shared fixtures/helpers, and a separate visual-regression spec; the current manifest has 17 functional scenarios after the deferred-Preview race was added. | Preserve the current manifest whenever a scenario moves; visual tests supplement rather than replace functional proof. |
| The initial automated baseline was green. | Initial audit: `pnpm test:unit`: 72 passing tests; `pnpm typecheck`: passing. | Keep this as historical evidence; every phase outcome records its own current test count and browser proof. |
| Studio's initial production bundle is large. | Vite emits one 562.77 kB minified Studio JS entry and reports its 500 kB warning. | Measure route and panel loading before splitting; require the warning to be removed only after extraction makes meaningful chunks possible. |
| Domain command types and HTTP schemas are duplicated. | `packages/document-model/src/commands.ts` defines `ProjectCommand`; `apps/app/src/app.ts` independently defines each TypeBox command body. | Make the document-model package own command schemas and types; keep HTTP envelopes in the App. |
| Undo/redo historically used complete document replacement. | The initial audit found `restore-document` in the model, App schema, and Studio history path. | Inverse batches replaced it; the retired wire command is rejected and may not return as an alternate writer. |
| Selection and chrome can temporarily disagree. | `widgetId` and `selectedWidgetIds` are independent Studio state and are reconciled in an effect; panels/trays/preview each have separate state. | Model selection atomically and document valid combinations of chrome state. |
| Renderer presentation and editor-only DOM logic were mixed. | Phase 5 extracted static page/background/widget output under `packages/renderer/src/` and `apps/studio/src/editable-text.tsx` owns editable DOM. | Keep rendering presentation-only; do not reintroduce Studio callbacks or selection state. |
| Scale calculation was duplicated. | Phase 5 builds the content-hashed `viewer-runtime` from the shared `layoutScaleFor()` rule; static documents no longer embed a formula. | Keep manifest lookup, App route, CSP, cache, and runtime artifact deployed together. |
| Project-card iframes are an evidence-led performance decision. | `system-screen.tsx` still renders lazy `/api/preview/...` iframes; Phase 7 re-profiled the clean 100-project fixture and checks it against a reviewed budget. | Keep the current delivery while it meets that budget; do not add thumbnails from assumed iframe cost. The recorded post-sign-in status time is not a generic TTI claim. |
| The roadmap must distinguish current and conditional technologies. | D1 retains bounded v5 text; ProseMirror is neither installed nor selected. | Keep Phase 6 not applicable unless a replacement D1 is backed by a rich-text prototype. |
| Local Compose handling had one drift seam. | `dev`, `dev:services`, and `dev:stop` now use `developmentComposeArgs()` and one executable resolver. | Keep lifecycle arguments centralized and test the supported plugin/standalone forms. |

At initial audit the full E2E suite was deliberately not run because it required
a hand-bootstrapped mutable stack. Phase 0 replaced that setup with a guarded
fresh-stack bootstrap and per-scenario project fixture; its 17 functional cases
and stable visual case now default to the named port-8081 disposable stack. Do not
reinterpret the unit suite as browser or visual coverage.

## Constraints to preserve

- `@steadymag/document-model` remains the sole durable document authority.
- Canvas, authenticated Preview, and public Viewer retain one resolved-page
  rendering path. Studio may add non-persisted authoring chrome only.
- Draft mutations stay version-checked, serialized, and commit once per
  completed gesture—not on pointer movement.
- Existing Canvas selection, Layers, WYSIWYG, page-box, scrolling, media, and
  publishing contracts remain covered while their owners move.
- Database migration files remain append-only. Document migrations keep support
  for their declared historical inputs and are fixture-tested before a writer
  emits a new schema version.

## Target ownership model

```text
Feature panel / Canvas gesture
  -> Studio action and transient state
  -> DraftSession (queue, write boundary, conflict recovery, history)
  -> typed command envelope
  -> App HTTP boundary and ProjectService
  -> document-model validation and command application
  -> resolved page
  -> shared Renderer / browser viewer runtime
```

Proposed Studio structure, adopted incrementally rather than in one rename:

```text
apps/studio/src/
  app/                 bootstrap, routing, top-level composition
  session/             DraftSession, command queue, history, project loading
  editor/              selection, chrome-state, dismissal policy, docks
  canvas/              viewport, gesture reducer, clipboard, overlays
  features/            pages, layers, guides, backgrounds, assets, text, preview
  ui/                  icon registry, dock, floating panel, tooltip, colour controls
  styles/              tokens and feature styles introduced as modules move
```

Use React reducers/hooks and explicit interfaces first. Do not add Zustand only
to divide a file; revisit an external store only if extracted components need
fine-grained subscriptions that React state demonstrably cannot provide.

## Decisions required before irreversible work

### D1. Text model: bounded editing or rich text

The implemented model is deliberately bounded: plain text plus non-overlapping
inline colour ranges. It meets the current developer contract, but is not a
general rich-text document model.

Before a document migration, create a short prototype behind a fixture with the
exact intended next text features. The decision record must choose one path:

1. **Keep bounded text.** Extract the current editable-text adapter from the
   renderer, retain the v5 string/range model, remove ProseMirror as a selected
   stack item from `plan.md`, and add richer text only through a future model
   decision.
2. **Adopt ProseMirror.** Only choose this if the next committed scope needs
   marks/nodes beyond colour ranges (for example rich inline typography, links,
   or structured paragraphs). Define a small schema, safe renderer mapping,
   clipboard policy, and v5-to-v6 migration before installing it.

The prototype must prove preserved widget styles, selection retention across
controls, inline-colour round trips, paste sanitization, Canvas/Preview/public
parity, and migration of existing text. A library name is not an acceptance
criterion.

### D2. Undo/redo command inversion

The recommended replacement for `restore-document` is session-local history of
forward and inverse *command batches*. It must be implemented in the document
model, not reconstructed ad hoc in Studio.

For a batch, clone the working document, derive each inverse from the document
state immediately before that forward command, apply the forward command, and
prepend its inverse to the inverse batch. This reverse ordering is required for
multiple changes to the same widget in one batch.

The inversion contract is:

```text
apply(inverse, apply(forward, document)) == document
```

after normalization, for every supported command and supported batch. Page
deletion is the important edge case: its inverse needs to recreate the original
page and restore the original complete page order. Reorder, duplicate, style,
visibility, lock, layout override, colour library, picture content, and
background commands need equivalent tests. If an operation cannot meet this
contract, do not silently retain a snapshot fallback; define an explicit,
narrow history operation and document why.

The completed retirement sequence was: ship inverse history while current
Studio stopped emitting snapshots; replace the E2E fixture's snapshot clone
with an explicit canonical-command seed; then remove the legacy schema/model
decoder and make the App reject it. No durable document migration is involved,
so a deployed current Studio plus the canonical isolated E2E flow is the
compatibility proof; an older Studio build is not a supported rollback target.

### D3. Viewer scaling runtime

`layoutScaleFor()` is already browser-safe pure TypeScript. Package a tiny
viewer runtime entry that imports it and updates CSS variables on resize.
`renderViewerDocument()` should reference the built static runtime; it must not
own a separately maintained algorithm or embed an import that browsers cannot
resolve from generated HTML. The App must serve the content-hashed runtime with
the correct content type and cache policy. Test Canvas, Preview, and public
runtime against the same scale examples.

### D4. E2E isolation and visual testing

Start with a self-seeding, uniquely named disposable workspace/project fixture
against a supplied local test stack. This removes hand-created owner state from
ordinary developer runs without immediately building a complex Docker test
orchestrator. Add automatic Compose lifecycle and isolated ports only if CI or
repeatability measurements justify it.

Visual snapshots use the Playwright-pinned browser, fixed viewport/DPR, bundled
fonts, deterministic fixture data, and masked timestamps/version notices. They
are comparison tests for intentional Studio UI, not cross-platform pixel claims.

### D5. Workspace thumbnail delivery

Measure a 100-project fixture first: initial page requests, iframe count,
memory/CPU, first interactive time, and scrolling cost. If the current iframe
approach exceeds the approved checked-in budget, add a cached preview
thumbnail/cover derivative with explicit invalidation on draft change. Do not
invent a thumbnail pipeline solely because the current implementation looks
expensive.

## Delivery phases

Every phase is independently releasable. Each production-code pull request
updates the current-behaviour developer document it affects; this file records
the plan and phase outcome, not runtime truth.

### Required controls for every phase

Every phase follows the same delivery loop. The implementation sequence below
does not authorize merging partial work out of order.

1. **Characterize the contract.** Name the user-visible behavior, durable
   document fields, API requests, and tests that must not change. Add an
   explicit regression test before changing behavior that lacks one.
2. **Introduce the replacement behind an internal seam.** A reader or adapter
   may coexist briefly, but two independent writers must never process the same
   user mutation.
3. **Cut one caller or feature seam at a time.** Preserve public wire formats,
   persisted document shapes, and visible UI unless this plan explicitly calls
   out a versioned migration or deliberate product decision.
4. **Exercise the phase evidence.** Run focused unit/browser/visual tests, then
   the applicable reusable project flow. Compare measurements with the Phase 0
   baseline rather than relying on subjective smoothness.
5. **Remove the old path deliberately.** Delete temporary adapters after their
   announced compatibility window, obsolete tests, stale docs, and dead CSS in
   the same phase. Re-run its exit gate on the final removal commit.

For every production pull request, record the changed contract, evidence,
known residual risk, and exact recovery action in the phase outcome entry. Do
not move to the next phase after a stop condition: restore the last passing
release, retain diagnostics, repair the phase locally, and repeat its gate. A
failed phase is not resolved by weakening its test or silently expanding scope.

### Phase 0 — Characterization, decisions, and measurements

**Implementation plan**

1. Create a scenario manifest for the existing 16 Playwright cases before
   moving a line. Map each case to one eventual spec and fixture, including its
   setup, data ownership, assertions, cleanup, and whether it creates a draft
   or publishes an immutable revision. The manifest proves that splitting did
   not drop coverage.
2. Extract shared Playwright helpers without changing their user-facing
   assertions. Split the monolithic spec into workspace, pages, Canvas/viewport,
   selection/clipboard, text, Layers, backgrounds/media, Preview/publish, and
   shortcut specs. Keep the old spec only until the manifest, discovery, and
   equivalent scenario count prove the move; then delete it rather than running
   both suites indefinitely.
3. Build a self-seeding, uniquely named fixture for the supplied local test
   stack. It must create its workspace/project and record generated IDs. Fresh
   remote targets require an explicit one-run acknowledgement before bootstrap.
   The current product has no project-delete API, so browser proof runs only
   against a fresh disposable Compose project and that project's volumes are the
   cleanup boundary. It must never guess at or delete data on an externally
   supplied owner instance. Ordinary tests must not depend on a hand-created
   owner account or global shared project.
4. Add focused regression tests for the current Draft queue/conflict behavior,
   panel dismissal, selection preservation, history, Canvas scale/scroll bounds,
   and page-height edge growth. Prefer pure model/geometry tests; use browser
   tests only where DOM selection, pointer capture, or browser scrolling is the
   actual contract.
5. Capture stable visual baselines for critical docks, tooltips, panel
   alignment/notches, Pages, Layers, text controls, colour controls, Guides,
   Preview controls, and active/disabled states. Pin viewport, DPR, browser,
   seed data, and fonts; mask only known nondeterministic text such as timestamps
   and draft-version notices.
6. Record a repeatable production-build report and a 100-project library trace:
   request and iframe counts, transfer, time to interactive, main-thread work,
   memory/CPU, and scroll responsiveness. Set numerical budgets only after the
   baseline exists.
7. Add D1–D5 decision records and an ownership map under `developer-docs/`,
   link them from the documentation index, and correct `plan.md` so it names
   only installed/current technology as current. No product contract changes in
   this phase.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Splitting the E2E file silently loses a scenario or changes fixture semantics. | Require the manifest, identical discovery count, and a reviewed before/after assertion map. | Keep the original spec until every manifest row passes from its new location; restore it if any row lacks an equivalent. |
| Screenshots are flaky because of fonts, timing, animations, or host rendering. | Pin the browser, DPR, viewport, fonts, fixture data, and nonessential animation; require a repeat-run check. | Do not normalize retries. Isolate the nondeterminism or postpone that snapshot while retaining semantic browser coverage. |
| A self-seeding fixture deletes or mutates a human-owned workspace. | Bootstrap only a local fresh stack; require explicit credentials when an owner exists, and require an explicit acknowledgement for an intentionally empty remote E2E target; namespace generated data with a run ID. The profiler rejects all non-local targets. | Stop before mutation when the target is nonfresh and credentials are missing. Dispose only the explicitly named disposable Compose volumes; do not add a privileged cleanup endpoint. |
| The 100-project profile is synthetic and misleading. | Record fixture composition, machine/browser version, trace method, and raw artifacts beside the numbers. | Treat it as diagnostic only; repeat with a representative fixture before approving a performance design. |
| Decision records merely restate preferences and do not unblock work. | Require alternatives, evidence, an owner, compatibility implications, and an acceptance probe. | Phase 1, 5, or 6 cannot begin when its prerequisite decision is unresolved. |

**Rollback boundary**

Phase 0 changes tests and documentation only. Revert invalid test or fixture
commits, but never delete a known-good test merely to make the new suite pass.
Keep raw profiles and rejected visual baselines as evidence; they are not
production data.

**Exit gate**

- `pnpm test:unit`, `pnpm typecheck`, `git diff --check`, Playwright discovery,
  and the relevant disposable-stack E2E subset pass.
- Baseline screenshots are reviewed, committed, and stable on a repeat run.
- D2 is explicitly decided before Phase 1. D1 must be decided before Phase 5
  moves text editing and before Phase 6 can begin; D3, D4, and D5 are decided
  at their respective implementation gates.

**Phase outcome — 2026-08-27 (implementation and verification complete)**

- Added global self-bootstrap for a fresh disposable stack and a unique cloned
  project fixture per scenario. Unconfigured proof defaults to the dedicated
  port-8081 stack, a generated credential can be reused only for the exact same
  local origin, and tests no longer mutate the bootstrap seed or depend on
  manual credentials for that target.
- Split the former monolithic browser spec into 14 ownership-oriented specs.
  Playwright discovery preserves all 16 manifest scenarios, and the complete
  functional suite passes with three workers against `steadymag-e2e`.
- Added and repeat-ran fixed Chromium UI baselines for docks, tooltip, Pages,
  Layers, Guides, Text controls, colour controls, and Preview controls.
- Added `scripts/profile-library.mjs`, the explicit `steadymag-profile` stack,
  a raw 100-project profile/trace, and the reviewed metrics document. The
  Phase 7 completion addendum adds a checked-in numerical D5 budget and makes
  every fresh profile validate against it.
- Added the browser manifest, decision records, and ownership map; D2 and D3/D4
  are approved, while D1 remains deliberately deferred. Do not begin Phase 1
  until this committed Phase 0 snapshot/baseline set has independent review.

### Phase 1 — Shared command contract and safe history

**Implementation plan**

1. Freeze the existing wire contract in model and App tests: accepted command
   shapes, expected-version failures, authorization failures, asset validation,
   normalization rules, and response envelopes. This is the compatibility oracle
   before schemas move.
2. Make `@steadymag/document-model` export one `ProjectCommandSchema` beside its
   static type. Derive the type from the schema where practical; otherwise add a
   compile-time type-equivalence assertion and runtime `Value.Check` tests so
   the definitions cannot evolve independently.
3. Convert the App command endpoint to own only HTTP concerns: authentication,
   workspace/project lookup, `expectedVersion`, request envelope, response
   mapping, and the imported command schema. Preserve current status codes and
   error payloads. Delete the local TypeBox union only after endpoint tests use
   the shared schema.
4. Implement `invertCommand` and `invertBatch` in document-model. For each
   forward command, capture the document immediately before it runs, apply it to
   a working clone, and prepend its inverse. Test D2's round-trip law for every
   command and mixed batches, including deletion/restoration order, styles,
   sparse layout overrides, media, background, colour library, visibility,
   lock, page reorder, and duplication.
5. Define a session history entry as `{ forwardBatch, inverseBatch, baseVersion
   metadata }`; coalesce only completed gestures by a documented rule. Cut
   Studio to this single history owner while it continues to use the command API.
   Do not recreate inverses in Studio or write on pointer movement.
6. Retire the temporary compatibility path: migrate every test/fixture to an
   explicit canonical-command seed, remove the old command/schema/model and
   compatibility docs, and test that the HTTP boundary rejects the retired
   command while isolated browser proof still seeds and edits projects.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Static command types and runtime schemas drift despite being colocated. | Export one named schema, derive or type-assert the union, and test valid and invalid payloads at the HTTP boundary. | Restore the prior App adapter and block new command kinds until equivalence tests pass. |
| An inverse is incomplete, applied in the wrong order, or fails after normalization. | Use round-trip fixtures for repeated mutations of one widget/page and reject commands without a lawful inverse. | Do not ship that command to inverse history; define a narrow documented history operation instead of a generic snapshot fallback. |
| An unsupported old Studio build emits `restore-document` after retirement. | The App schema rejects it; the current Studio and canonical E2E seed are the supported release contract. | Redeploy a current compatible Studio/App artifact together. Do not revive a second durable writer solely to support a stale client. |
| Batch coalescing changes undo granularity or writes too often. | Document gesture-completion boundaries and test drag, numeric typing, WYSIWYG edit, copy/paste, and multi-selection sequences. | Disable the new coalescing rule only for the affected action until it is characterized. |
| Schema extraction changes error status/payloads consumed by Studio. | Contract-test malformed input, unauthorized workspace, stale version, and asset failures before and after cutover. | Roll back the route adapter while retaining the schema export; investigate the actual wire diff. |

**Rollback boundary**

Until legacy removal, recovery is an App/Studio deployment rollback: the App
still decodes old commands and the prior Studio writer can operate. After
removal, target a release that includes the shared schema and inverse-history
contract. No database migration is involved.

**Exit gate**

- Every command kind has forward/inverse and invalid-input coverage.
- A stale version, an asset validation failure, and an undo/redo sequence still
  recover exactly as documented.
- No command schema is manually duplicated in the App.

**Phase outcome — 2026-08-27 (implementation and verification complete)**

- Added `command-schema.ts` as the model-owned TypeBox command contract and
  made the App import its command batch schema while retaining only the HTTP
  expected-version envelope. The former App-local command union is deleted.
- Added `deriveInverseCommandBatch()` and narrow history operations for exact
  widget restoration, geometry, page-layout, and widget-style restoration.
  Deleted-widget round trips preserve their authored array position without
  asking the normal new-widget path to normalize legacy text styling.
- Replaced Studio's snapshot writer with forward/inverse batch undo/redo.
  The new history tests cover every authored command family, mixed-batch
  reverse ordering, schema rejection, and the absence of `restore-document`
  in current session traffic. Layer reorder inversion restores exact geometry
  and sparse Mobile override data rather than merely reconstructing visual
  order. Scoped state restores also preserve legal explicit `locked: false`
  and explicitly present Mobile visibility overrides. Existing model and App
  tests retain direct-model semantic validation and retired-command rejection
  coverage.
- The E2E fixture now reconstructs its isolated project with canonical page,
  layout, background, guide, palette, widget, and page-creation commands.
  The legacy schema/model decoder and its old direct-model test are deleted;
  the App contract test proves `restore-document` is rejected. This leaves one
  durable command writer and no snapshot compatibility branch.

### Phase 2 — DraftSession and Studio state invariants

**Implementation plan**

1. Write the state contract before extraction. `DraftSession` owns loaded
   project/version, FIFO command queue, write lifecycle, conflict recovery,
   history, and asset render-context refresh. It exposes typed actions and
   immutable snapshots; it does not render panels or interpret Canvas pointers.
2. Wrap the current Studio state in a thin session facade and migrate reads
   first. Attach a monotonically increasing load generation (and physical
   cancellation where available) so an older route/project response can never
   overwrite the latest session. Capture target project ID and base version when
   a write queues, not when it later runs.
3. Migrate one mutation family at a time, then all durable mutations, through
   the one queue. Preserve existing expected-version conflict recovery and
   document exactly which session state resets on route/project change, reload,
   conflict, and unmount. Delete the old queue as soon as the session owns all
   writers; never mirror commands through both paths.
4. Replace `busy` with named operation state such as `loading`, `saving`,
   `conflictRecovery`, `assetUpload`, and `publishing`. Derive disabled UI from
   the operation that makes it unsafe. Preview remains blocked by pending or
   in-flight writes; passive reads do not disable authoring globally.
5. Introduce an atomic `SelectionState { ids, primaryId }` reducer. Select,
   Shift-toggle, marquee, delete, duplicate, Layer action, and route reset all
   use it, so primary selection is either a member of `ids` or null. Canvas and
   Layers consume the same state.
6. Move chrome into compatible domains: one active dock panel, optional
   contextual element control, optional asset tray, and a Preview-only panel.
   Define invalid combinations and centralize open/close transitions.
7. Replace global pointer-down dismissal with a policy that classifies targets
   as Canvas background, selected element, floating widget, dock, editable text,
   or outside editor. Panels and text ranges survive until the user intentionally
   selects another Canvas target or background.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| A stale load or queued write lands in the newly opened project. | Attach route generation, project ID, and base version to requests; test rapid project switch and switch-during-save. | Abort/ignore the stale result and reload the current project. Stop release work if any cross-project mutation occurs. |
| Two queues or history owners process one mutation. | Keep one explicit write boundary, assert queue ownership in tests, and delete the prior writer immediately after cutover. | Revert to the previous single queue; retain command logs and do not attempt repair from client state. |
| Context extraction causes excessive Canvas rerenders and gesture lag. | Expose stable actions and selector-sized snapshots; profile pointer movement and Canvas render counts against Phase 0. | Keep the facade but reduce subscription breadth; do not add Zustand without measured evidence. |
| Named operations miss a state, leaving a control wrongly enabled/disabled. | Maintain an operation-to-control matrix and test save, conflict, upload, publish, and Preview. | Apply a conservative disabled state only to the affected operation, then add the missing derivation. |
| Atomic selection breaks multi-select, deletion, or Layers highlights. | Test every selection transition and derive Layers highlight directly from the reducer. | Revert the calling action to the last correct transition while retaining the reducer API; do not revive split state. |
| Dismissal refactor destroys a text range or closes a panel during a selected-widget gesture. | Browser-test ranges, controls, drag/resize/rotate, panel clicking, and Canvas background clicking. | Restore the old policy for that target class and add its classification before retrying. |

**Rollback boundary**

Keep the facade at the existing Studio seam until all reads and writers move. A
failed cutover can return that seam to its earlier implementation; after the old
queue is deleted, use a deployment rollback rather than reintroducing parallel
state or persistence paths.

**Exit gate**

- Route/project changes cancel stale loads and reset only project-scoped
  transient state.
- Selection cannot have a primary ID outside its IDs, and panel interactions do
  not deselect Canvas widgets.
- Draft writes remain ordered under rapid gestures; Preview cannot open while a
  draft write is pending.

**Phase outcome — 2026-08-27 (implementation and verification complete)**

- Extracted `apps/studio/src/draft-session.ts`; it now solely owns draft load
  generation, assets, one FIFO command writer per active generation, conflict
  reload, stale queued-intent cancellation, and inverse-command undo/redo.
  An uncancellable stale write cannot delay a newly loaded project's save or
  Preview availability. The old Studio queue, history refs, and
  document-snapshot restore writer are deleted.
- Added named exclusive operation tracking for authentication, session,
  asset-upload, and publishing alongside the session's loading/saving state.
  Preview remains blocked for pending writes.
- Replaced split selection IDs with `CanvasSelection`, guaranteeing a primary
  widget is selected or null. Project-route resets now explicitly clear all
  project-scoped panels, selected items, media choices, device/Preview state,
  and unsaved page fields before another draft is accepted.
- Added `studio-chrome.ts` as the sole reducer for editor/Preview mode, active
  panel, contextual Text control, Preview panel, and typed Picture/slideshow
  asset-tray intent. Invalid combinations are normalized in one transition and
  covered independently of React rendering.
- Added unit coverage for ordered expected versions, inverse undo/redo and
  redo branching, conflict recovery with stale queued-command cancellation,
  old-route and same-project-reload result isolation, invalid local inverse
  rejection, transport project-ID validation, and selection normalization.
  The historical Phase 2 checkpoint passed 96 unit tests and 17 browser
  scenarios. Phase 1's compatibility-removal gate is now complete:
  `restore-document` is absent from the command union and rejected at the App
  request boundary.

### Phase 3 — Canvas decomposition without behavior change

**Implementation plan**

1. Define Canvas coordinate types and conversions first: browser client pixels,
   viewport scroll pixels, page design pixels, and scaled design pixels. Keep
   conversions pure and unit-tested; no feature module may introduce another
   ad hoc scale formula.
2. Extract viewport/work-area calculation and scroll bounds without changing
   Canvas composition. Cover short/long page-box centering, editor lower
   out-of-box scrolling, the prohibited upper out-of-box scroll, Preview/public
   bounds, horizontal symmetry, and Scale Layout.
3. Extract a gesture state machine for idle, press, drag, resize, rotate,
   page-height drag, marquee, and text-edit states. Explicitly model pointer
   capture, lost/cancelled pointer, Escape, modifier changes, click-vs-drag
   threshold, and committed versus transient geometry.
4. Move marquee and selection algebra into a pure reducer: intersection rather
   than containment selection, Shift add/remove, Shift-drag removal of an
   already selected item, lock behavior, and primary-selection rules. Canvas
   translates DOM events to reducer input only.
5. Extract transform command building and the page-height/autoscroll controller.
   Pointer movement updates transient geometry only; completed/cancelled gestures
   enqueue one final command or restore captured geometry. Derive autoscroll
   speed from edge distance and document why the handle tracks pointer movement
   one-to-one.
6. Extract the clipboard adapter and overlays separately. Preserve OS copy/paste,
   selection-sensitive text copying, Cmd/Ctrl behavior, and clipboard text to
   new-text-widget behavior without intercepting editable DOM fields.
7. Retain one `CanvasEditor` composition component and existing shared
   `ViewerPage` output. Move small slices and delete inline helpers only after
   their replacement tests pass.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Mixing client, scaled, and design pixels causes off-by-scale movement, resize, or scrolling. | Use distinct named conversions and fixture matrices at 50%, 100%, and Scale Layout; assert geometry numerically. | Revert the affected converter extraction and keep one authoritative function until the coordinate contract is corrected. |
| Pointer capture/cancellation leaks transient state or commits a cancelled drag. | Test `pointercancel`, lost capture, Escape, route change, and hidden/locked elements; include real browser pointer tests. | Restore captured geometry and clear gesture state. Stop if any cancelled gesture persists data. |
| Extraction changes click, Shift/Alt, or marquee selection semantics. | Characterize every modifier path in unit and browser tests before moving handlers. | Restore the old handler for that path and add the missing transition test before continuing. |
| Text edit mode conflicts with Canvas shortcuts or pointer cursor behavior. | Gate Canvas shortcuts on editable targets and test double-click, caret placement, ranges, copy/paste, and Escape. | Keep the text adapter outside the reducer until edit-mode behavior is restored. |
| Scroll/height autogrowth becomes runaway or too slow at viewport edges. | Test edge-distance response, height limits, scroll limits, and handle position using fixed dimensions. | Clamp to prior bounds/velocity and retain event traces until the controller is corrected. |
| Extraction introduces expensive per-pointer React rendering. | Measure renders and frame duration for drag, marquee, and autoscroll against Phase 0 traces. | Keep transient gesture data local to Canvas; do not introduce a store as a speculative cure. |

**Rollback boundary**

This phase changes no durable document shape. An extracted reducer/controller
can return to the prior inline implementation in a focused deployment rollback,
provided its characterization test remains in place.

**Exit gate**

- Current Canvas E2E and geometry tests pass unchanged or with stronger,
  behavior-equivalent assertions.
- No pointer move performs a network write, and cancellation restores the
  captured authoritative geometry.
- Page-height edge growth and out-of-box scroll limits have direct regression
  coverage.

**Phase outcome — 2026-08-27 (implementation and verification complete)**

- `canvas-coordinates.ts` owns the sole client-to-design conversion;
  `canvas-viewport.ts` owns work-area bounds; `canvas-interaction.ts` is the
  mutually exclusive idle/transform/marquee/page-height/text-edit state
  machine; `canvas-gesture.ts`,
  `canvas-selection.ts`, `canvas-height-controller.ts`, and
  `canvas-clipboard.ts` own the corresponding pure transition/value contracts.
  `CanvasEditor` remains the one DOM composition component. Active gesture
  ownership no longer lives in parallel transform, marquee, height, and text
  refs; settled transient geometry/height exists only during the final async
  commit.
- Focused tests characterize axis constraint/patch creation, selection
  symmetry, clipboard sequencing, height edge behaviour, and geometry/work-area
  policy. Browser coverage exercises Canvas transforms, text editing, page
  height, editor/Preview/public scroll ownership, and clipboard behaviour.
- The remaining risk is intentionally concentrated at the DOM composition
  boundary: a newly added Canvas gesture must use the named pure transition
  owner and preserve the one-commit-on-completion rule. If a future pointer
  change breaks cancellation or scrolling, restore only that DOM adapter while
  retaining the focused contract test; do not reintroduce duplicate geometry or
  viewport helpers.
- Phase 3 checkpoint: `npm run typecheck`, `npm run test:unit` (109 tests),
  `npx playwright test` (17 scenarios), and `git diff --check` passed. Later
  phase checkpoints are recorded in their own outcomes; do not treat this
  historical count as the current suite total.

### Phase 4 — Studio primitives and feature ownership

**Implementation plan**

1. Inventory existing primitives and their contracts: icon SVG geometry, dock
   dimensions, circle radii, panel width/alignment, notch origin, tooltip delay
   and hotkey behavior, outside dismissal, no-default-focus-outline policy,
   pointer target, and active/disabled treatment. Screenshot the inventory
   before abstraction.
2. Extract a small icon registry that owns exact icon paths and accessible
   labels. Dock buttons, contextual controls, viewer buttons, and Layers rows
   use the same source; avoid feature-CSS icon lookalikes.
3. Extract a floating-panel primitive that attaches to an explicit anchor,
   matches control-panel width when required, aligns consistently, renders its
   triangle notch, and participates in the shared dismissal boundary. Build
   tooltip behavior beside, not inside, the dock button.
4. Extract reusable colour controls with value parsing, hue/saturation/brightness
   updates while dragging, editable hex, palette/library, opacity variants,
   image/background modes, keyboard/pointer safety, and explicit value callbacks.
   The component does not own background or text persistence semantics.
5. Extract numeric-control/control-widget primitives for page height, rotation,
   and similar values. Preserve drag speed, typeable input, cooldown label,
   focus, units, min/max/clamp policy, and completed-gesture commit boundary.
6. Move feature panels one at a time in this order: dock/tooltip/panel boundary;
   Pages; Layers; Guides; Background/media/assets; Text controls; Preview/viewer
   controls; then the residual asset tray, Devices, Widgets palette, project
   settings, and generic Shape/Picture properties. Move each feature's UI,
   actions, tests, and styles together. Keep document operations in features
   rather than generic UI primitives.
7. Introduce tokens/style modules only for declarations moved by that feature.
   Retain base/global styles and remove old selectors after screenshot and
   interaction parity pass. This is not a global cosmetic CSS rewrite.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| A generic panel abstraction erases Readymag-specific geometry or ownership. | Start with a narrow anchored-panel contract and expose only demonstrated variants. | Split the primitive rather than add conditionals for unrelated panels; stop when a consumer needs undocumented behavior. |
| CSS extraction changes specificity, stacking, clipping, or pointer behavior. | Move feature styles together, namespace selectors, test overlap/open-close states, and compare screenshots. | Revert only the migrated feature style module; do not add global `!important` as a fix. |
| Shared colours conflate background opacity with text alpha/range colour. | Use explicit value/mode types and parent-owned callbacks; test each caller's color/opacity semantics separately. | Retain a thin caller adapter for real semantic differences; do not fork picker UI without an interaction difference. |
| Focus/tooltip changes create browser outlines or block editor shortcuts. | Test pointer/keyboard activation, Shift/Alt/Cmd/Ctrl flows, opened-widget tooltip suppression, and focus-visible styles. | Restore the prior focus boundary for that primitive and add a scoped focus rule; never disable browser focus globally. |
| A feature migration breaks outside dismissal or selection preservation. | Run panel/selection browser tests while every panel is open and while interacting with selected elements. | Keep that feature on the shared dismissal adapter until target classification is correct. |
| Icon normalization is only approximately correct. | Snapshot extracted SVGs at target size in active, disabled, and hover states. | Preserve that icon's current path and postpone its registry migration. |

**Rollback boundary**

Each feature migration is independently releasable. Roll back the affected
feature module and scoped styles as one unit; do not revert shared primitives
with passing consumers unless the primitive itself violates its contract.

**Exit gate**

- Shared primitives replace duplicate implementations, while screenshot tests
  demonstrate the established Readymag-like dimensions, icons, colours, notches,
  and tooltip behavior.
- A feature panel can be changed without editing unrelated feature code.

**Phase outcome — 2026-08-27 (implemented and verified).** `studio-types.ts`,
`studio-chrome.ts`, `studio-icons.tsx`, `studio-primitives.tsx`, `studio-dock.tsx`,
`style-number.ts`, and `color-control-model.ts` own shared
presentation/value contracts. Pages, Layers, Preview, Shape/Picture inspectors,
Guides, background/media controls, Text controls, the image asset tray, Devices,
Widgets palette, project settings, and generic Shape/Picture properties have
focused feature modules. `pages-controller.ts`, `layers-controller.ts`, and
`media-controller.ts` keep feature-local drafts, live drag ordering, request
generations, uploads, and durable command intent beside those panels;
`widget-factory.ts` and `studio-ordering.ts` own their pure construction/order
rules. `studio-app.tsx` is reduced to route/session composition plus the shared
save adapter; it no longer embeds dock/floating panel implementations or the
feature state machines above. Existing class selectors remain central in
`styles.css` as a behavior-preserving CSS compatibility layer; no feature
duplicates style declarations, and future scoped stylesheet work must move a
complete feature's selectors with screenshot proof. The shared colour/opacity
controls capture drag pointers, commit their visible value on an outside release,
and reset preview state on cancellation. Their persistence semantics remain
caller-owned. Image-background fit and focal point are durable renderer fields
but remain outside the currently supported background-image panel UI; adding them
is future product work, not an incomplete extraction.

At this phase boundary, ownership re-verification passed `pnpm typecheck`,
`pnpm test:unit` (142 tests), `pnpm build:report` (405,344 B initial JavaScript /
54,174 B CSS), and all 17 isolated Chromium scenarios. The later
post-completion audit below supersedes those cumulative counts.

### Phase 5 — Renderer separation and shared viewer runtime

**Implementation plan**

1. Freeze rendering fixtures for current widget types, Desktop/Mobile resolution,
   hidden/locked semantics, backgrounds, image opacity, text colour ranges,
   page-box overflow, short/long page centering, and Scale Layout. Canvas,
   authenticated Preview, and public Viewer consume one resolved-page contract.
2. Split `ViewerPage` in behavior-equivalent slices: page shell/layout; page
   background; widget dispatcher; Text output; Shape output; Picture/media
   output; then static document generation. Keep public semantic markup, CSS
   dependencies, asset URLs, and stacking order unchanged until parity tests
   prove an intentional change.
3. Move editable-DOM serialization, range offsets, contentEditable lifecycle,
   and Studio selection mechanics into a Studio text adapter. Keep visual Text
   output shared. Perform this only after D1: Phase 5A may move non-text render
   pieces before D1, but Phase 5B must not lock in an adapter D1 contradicts.
4. Build D3's browser viewer runtime as a content-hashed artifact importing the
   shared browser-safe scale function. `renderViewerDocument()` links it using a
   manifest URL; App serves correct MIME type, immutable cache headers for hashed
   assets, and CSP compatible with the runtime. Update CSS variables on resize;
   do not retain an independent inline scale formula.
5. Add equivalent scale/rendering fixture tests to Canvas/Preview/public paths,
   plus browser tests for initial load, resize, cached runtime, fresh deployment,
   and missing-asset diagnostics. Keep `resolvePageUnchecked` internal to trusted
   rendering and make validation preconditions explicit at module boundaries.
6. Delete editor-only imports and duplicate scale code only after public revision,
   Preview, and Canvas parity passes. This phase changes no durable document shape.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Renderer splitting creates Canvas/Preview/public visual drift. | Use identical fixtures, render tests, and screenshot parity at normal, short, tall, and Scale Layout sizes. | Revert the last renderer slice, not the shared resolved-page contract; investigate markup/CSS/scale diffs. |
| The static runtime 404s or runs stale after deploy because HTML and assets mismatch. | Generate URLs from the build manifest, test MIME/cache headers, and deploy App plus static assets atomically in one artifact. | Roll back the complete artifact set. Do not cache an unhashed runtime indefinitely as a workaround. |
| Resize handling duplicates scaling or loops on layout changes. | Use one pure exported formula, unit examples, a scheduled resize update, and browser resize tests. | Disable the new runtime hook and restore the last single algorithm; never keep two live formulas. |
| Public rendering gains editor-only behavior or mutation capability. | Enforce package imports so renderer has no Studio/persistence imports; test public pages without editor APIs/controls. | Revert the renderer-boundary change and inspect the import/security test failure. |
| Moving text helpers loses caret/range behavior or output accessibility. | Retain visual Text renderer, add adapter DOM selection tests, and check semantic public markup. | Keep the old adapter at the Studio seam until selection/copy/paste parity returns. |
| `resolvePageUnchecked` reaches an untrusted request path. | Export it only from an internal module; static import-boundary test and review require validated entry points. | Remove the unsafe caller immediately and route through validated resolution. |

**Rollback boundary**

Renderer and browser-runtime changes ship as one versioned App artifact. Rollback
redeploys the prior artifact set, so public HTML is never paired with missing or
mismatched static assets. Immutable published revisions remain readable.

**Exit gate**

- The same fixture documents render identically in Canvas, Preview, and public
  Viewer at normal and Scale Layout sizes.
- The renderer has no editor selection, pointer, or persistence policy.

**Phase outcome — 2026-08-27 (implemented and verified)**

- `ViewerPage` now composes separate page-background, Text, Shape, Picture,
  URL, style, CSS, and widget-dispatch modules. The static renderer has no
  editable-DOM callbacks or selection policy.
- `EditableTextWidget` is Studio-only and owns bounded v5 `contentEditable`
  serialization, range offsets, caret placement, plain-text paste, and edit
  commit/cancel callbacks while reusing the static Text styles and colour spans.
- The renderer Vite build emits a 1.14 kB content-hashed Viewer runtime. The
  App resolves it from the manifest, serves exactly that asset with immutable
  cache/MIME/CSP policy, and fails closed for a Scale Layout page if the release
  artifact is incomplete. Initial scale is synchronous; resize updates are
  animation-frame coalesced.
- The runtime build forces dynamic imports to inline into that manifest-selected
  module. This preserves the App's intentionally narrow asset route: a new
  runtime dependency cannot silently produce an unserved sibling chunk. The
  manifest loader rejects escaped paths and non-file entries, while Studio's
  Vite proxy preserves the same runtime URL for authenticated Preview in local
  development.
- Full disposable-stack browser proof exercised Canvas, Preview, public Viewer,
  and Scale Layout. A production-like App image also proved the ESM package
  resolver seam; the App uses `import.meta.resolve()`, not CommonJS resolution.
  At this phase boundary, source/artifact verification passed `pnpm typecheck`,
  128 unit tests, `pnpm build:report`, and all 17 browser scenarios. The later
  post-completion audit below supersedes those cumulative counts.

### Phase 6 — Conditional rich-text migration

This phase runs only if D1 chooses ProseMirror.

**Implementation plan**

1. Run this phase only if D1 selects ProseMirror and its prototype proves a
   committed feature the bounded v5 string/range model cannot safely express. If
   D1 keeps bounded text, mark this phase not applicable and keep its current
   regression tests/docs up to date.
2. Define the smallest durable schema: whitelisted block/inline nodes, marks,
   attributes, defaults, parser, serializer, sanitization/paste policy, and
   semantic React mapping. Do not store arbitrary HTML, allow unbounded
   extensions, or permit plugin execution as a shortcut.
3. Add an explicit document version and migration pipeline. Preserve v5 fixtures,
   migrate a copy, validate it, and report targeted errors with project/revision
   identity. Published immutable revisions are never rewritten: readers/renderers
   support declared historic versions, while a draft migration writes through an
   expected-version transaction only.
4. Implement the Studio adapter against this schema while leaving widget
   geometry, fixed/auto-height behavior, alignment, transforms, visual
   typography, and selection-preserving color control at widget/Canvas layers.
   A retained text range receives a colour mark; an otherwise selected text
   widget receives whole-widget color.
5. Deploy in order: a reader/renderer that understands v5 and v6; a verified
   pre-upgrade backup; migration fixtures and a disposable-database rehearsal;
   v6 draft writer; then versioned draft migration. Keep historic public v5
   revisions renderable for the documented support window.
6. Exercise editing, undo/redo, selected-range colour, clipboard/paste,
   Cmd/Ctrl shortcuts, WYSIWYG selection retention, fixed-height clipping, and
   Canvas/Preview/public output. Remove v5 draft writing only then; retain v5
   readers as long as published-revision compatibility requires.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Migration loses text, colours, or layout meaning. | Fixture every v5 shape, validate migrated docs, compare rendering, and verify a backup before enabling a v6 writer. | Stop on the first validation/render diff; restore the backup or leave that draft v5. Never overwrite source data to retry. |
| Published immutable revisions become unreadable. | Version-aware reader/render tests for historical public revisions and a documented support policy. | Revert the v6 writer/reader deployment; do not rewrite published revisions. |
| Paste or renderer mapping introduces an XSS/content-policy bypass. | Whitelist nodes/attrs, sanitize clipboard input, render semantic React without raw HTML injection, and security-test URLs/styles. | Disable the unsafe mark/node/parser path and keep plain-text paste until safe mapping exists. |
| Rich-text selection and Canvas controls fight for focus or destroy ranges. | Browser-test caret/range selection, color panel, mark application, drag/resize, and shortcut boundaries. | Keep v5 adapter active for that editor flow and repair focus/selection preservation before migration proceeds. |
| Dual readers/writers make data permanently ambiguous. | Use one v6 draft writer after cutover, a dated v5 reader support policy, migration telemetry, and an actual removal condition. | Freeze extra rich-text features; document remaining historic version population rather than adding a third representation. |
| Rollback has a database backup but no compatible app build. | Rehearse backup restore plus old-app deployment against a disposable copy before production rollout. | Do not enable v6 writing until the rehearsal completes and recovery time is recorded. |

**Rollback boundary**

Before v6 writes, roll back the App only. After v6 drafts exist, the rollback
release must retain a v6 reader or restore the verified pre-upgrade backup as a
coordinated operation. Never claim a one-click downgrade if the old App cannot
read the new draft schema.

**Exit gate**

- Existing v5 text loads and renders correctly after migration.
- Direct editing, selected-range colour, paste policy, Preview, and public
  output are parity-tested.
- `plan.md` and developer docs record the real installed text architecture.

**Phase outcome — 2026-08-27 (not applicable)**

D1 retains the bounded v5 plain-string plus inline-colour-range model. No
ProseMirror package, v6 document schema, migration, dual reader/writer, or
rich-text persistence path was introduced. Phase 5 moved the bounded adapter to
its proper Studio boundary; future rich text requires a new D1 decision and the
full migration plan above.

### Phase 7 — Evidence-led performance and operations improvements

**Implementation plan**

1. Re-run the Phase 0 profile after Phases 1–5. Compare requests, iframe count,
   JS/CSS transfer, initial interaction, main-thread work, memory, scrolling,
   and saved-write responsiveness. Attribute each regression to a route/module
   before selecting mitigation.
2. Decide thumbnails only if the library exceeds its agreed budget. If justified,
   specify a derivative/cover contract: source draft/revision key, crop/size,
   storage location, authorization, fallback, cache headers, invalidation on
   relevant draft change, generation owner, and stale/missing behavior. It is a
   display optimization, never a second project renderer or writer.
3. Use earlier composition boundaries to split root/library and Studio routes.
   Lazy-load only noninitial panels whose absence improves initial navigation.
   Preload only on demonstrated intent, such as dock hover/click, and preserve
   the current reliable loading/error state.
4. Add a CI build report with a baseline and enforce a regression budget for the
   initial Studio route, not a cosmetic total-bundle goal. Remove the Vite warning
   through real route/panel splitting, never by raising or hiding its threshold.
5. Extract existing Compose executable/fallback resolution into one utility used
   by `dev`, `dev:services`, and `dev:stop`. Test selection on supported
   environments without starting or stopping unrelated stacks; document compose
   forms and cleanup scope.
6. Add evidence for storage/cache changes: cold/warm load, draft invalidation,
   authorization denial, missing derivative, App rollback, and 100-project
   scrolling. Delete old iframe/card presentation only after thumbnail fallback
   proves equivalent library navigation behavior.

**Risks, safeguards, and recovery**

| Risk | Prevent / detect | Recovery or stop condition |
| --- | --- | --- |
| Optimization solves a guessed bottleneck and adds needless complexity. | Require a measured budget breach tied to the proposed mitigation. | Do not implement it; keep the measured current path until evidence changes. |
| Thumbnails are stale, unauthorized, missing, or diverge from project content. | Key/invalidate from a revision contract, enforce equivalent access control, retain accessible fallback, and test edit/publish/cache paths. | Serve the prior preview path for the affected card and do not delete it until consistency is proven. |
| Code splitting creates loading flicker or a rejected chunk breaks editor entry. | Browser-test cold/warm route and panel navigation, error boundary/retry, and manifest asset serving. | Roll back only the failed split point; do not lazily hide critical controls without reliable fallback. |
| A bundle budget merely moves blocking work later. | Track route interactive time and panel-open latency beside kB on the same fixture. | Reject the split if first action/panel opening regresses despite smaller initial bytes. |
| Shared Compose resolver targets the wrong project or stack. | Resolve explicit compose file/project name, keep status read-only, and test selection before `up`/`down`. | Stop on an ambiguous target; require explicit configuration rather than guessing. |
| Cache rules make rollback serve incompatible assets. | Use content-hashed immutable assets, versioned HTML/manifest references, and deploy/rollback smoke tests. | Roll back the complete artifact set and invalidate only the documented non-hashed entry cache. |

**Rollback boundary**

Performance work remains removable independently of document editing. Revert a
route split, thumbnail display switch, or Compose resolver as its own deployment;
never roll back durable document data to solve a display or tooling regression.

**Exit gate**

- The 100-project library meets the agreed request and interaction budget.
- No Vite Studio-entry warning remains, and a slow panel cannot block initial
  workspace navigation.
- `dev`, `dev:services`, and `dev:stop` choose the same supported Compose form.

**Phase outcome — 2026-08-27 (implemented and verified)**

- The fresh isolated 100-project profile recorded 100 card/iframe elements, 48
  initial preview requests, 100 after a full scroll, 481,497 transferred bytes,
  no long tasks, a 233 ms status-ready measurement, and a 4,045 ms scripted
  scroll traversal. `library-100-budget.json` now enforces the approved
  100-project delivery contract: 750 ms status-ready, 6,500 ms traversal,
  60-or-fewer initial and exactly 100 after-scroll preview requests, 1 MB
  transfer, 50 MB used heap, and bounded main-thread work. The profiler writes
  its trace/report before rejecting a breach, so regressions remain diagnosable.
  The existing iframe delivery meets this budget; no thumbnail/derivative worker
  or second renderer is justified.
- Canvas is dynamically imported after opening a project. The initial Studio
  route has an emitted-manifest report and enforced 500,000-byte JS / 75,000-byte
  CSS limits; the current build is below both. The Canvas chunk is excluded from
  that initial-entry budget by the real route boundary; its load boundary shows
  a visible fallback and offers an editor reload if a chunk cannot load.
- `scripts/docker-compose-command.mjs` is the sole local Compose resolver for
  `dev`, `dev:services`, and `dev:stop`, with isolated unit coverage. Caddy now
  bakes its configuration into `Caddy.Dockerfile`, preventing a proxy-only
  deploy from retaining stale Viewer-runtime routes.
- The current verification keeps the generated Studio entry at 405,924 B
  JavaScript and 54,174 B CSS, under the checked-in 500,000 B / 75,000 B
  budgets. `pnpm typecheck`, the full 145-test unit suite, and all 18 isolated
  browser scenarios passed with the final runtime artifact in place.
- Cold/warm cache changes and thumbnail derivatives remain intentionally
  unimplemented because neither is justified by the measured baseline and the
  approved budget. An intentional delivery-model change must replace the budget
  and its supporting evidence rather than merely loosening a threshold.

## Post-completion hardening audit — 2026-08-27

A failure-oriented audit after the phase work found six integration gaps at
the remaining async/layout seams and closed them without adding a new owner:

- Canvas settled geometry, height, and WYSIWYG previews now carry their owning
  page/layout identity. A completion from an old page or device layout cannot
  paint into or clear the active Canvas.
- Canvas synchronously reports the short interval between finishing a
  `contentEditable` session and enqueueing its deferred save. Preview refuses
  entry during that interval as well as during the resulting `DraftSession`
  write; browser proof covers the immediate click sequence.
- Canvas selection has one synchronous state/ref setter. Async Layers effects
  read the current selection after persistence and re-check the page/layout
  that initiated the action before removing selection or showing a completion
  notice.
- Every active Canvas interaction records page/layout ownership, and every
  Canvas selection report records its page. Switching page/device suppresses
  and resets the old gesture; a late duplicate, clipboard paste, plain-text
  paste, delete, or pointer completion cannot select widgets on the new page.
- New Text and Picture widgets calculate their z-index over both stored base
  geometry and the resolved active-layout stack. A high Mobile override can no
  longer leave a newly created widget behind an existing layer.
- Cancelling a captured colour gesture now restores the editable hex value
  together with the HSV marker and semantic preview.

Focused unit evidence covers stale Layers ownership, active Canvas-context
ownership, and active-layout z-index construction. The full gate passed 29 unit
files / 145 tests, workspace typecheck, the production build report, and 18
Chromium scenarios. The named
`steadymag-e2e` stack and its disposable volumes were removed after proof.

## Cross-cutting verification matrix

| Layer | Required evidence |
| --- | --- |
| Document model | command validation, inversion, migration, resolution, colour-range, and layout-scale unit tests |
| App/service | expected-version conflict, workspace authorization, asset-manifest validation, publish immutability, and retired-command rejection tests |
| Studio state | DraftSession, selection/chrome invariants, queue sequencing, and dismissal policy tests; add a DOM test environment only where pure tests cannot cover the seam |
| Canvas | pure gesture/geometry tests plus browser tests for pointer capture, marquee, clipboard, drag modifiers, WYSIWYG focus, and scrolling |
| Renderer | fixture markup/render tests and browser parity tests across Canvas, Preview, and public routes |
| Visual UI | deterministic Playwright screenshot comparisons for every extracted dock/panel/control family |
| Operations | typecheck, unit tests, disposable-stack E2E subset, build report, Compose smoke test, and restore rehearsal before schema migration |

## Migration, rollout, and removal rules

1. Add adapters before changing callers; cut callers over in small commits.
2. Keep only one writer for a durable mutation at any time.
3. For document-shape changes, test migration against checked-in old fixtures,
   produce a pre-upgrade backup, validate every migrated document, and document
   rollback compatibility before enabling writes.
4. Maintain temporary legacy wire support for exactly the announced transition
   window; add a removal test and delete it promptly afterward.
5. Delete the obsolete component/state/schema path, its tests, and its docs in
   the same phase that proves the replacement. Do not leave dual behavior as
   permanent “safety.”

## Definition of done

The refactor is complete only when:

- ownership is visible in module structure and the largest Studio files are
  orchestration components rather than feature implementations;
- command schemas have one owner, history no longer depends on generic document
  replacement, and new commands cannot bypass inversion tests;
- Canvas/Preview/public renderer parity and all documented editing contracts
  remain demonstrably intact;
- text architecture is either explicitly bounded or deliberately migrated with
  a tested schema and rollout path;
- E2E is organized by seam, visual regression is stable, and test setup does
  not require hand-created owner state for ordinary local verification;
- the 100-project workspace and bundle improvements are measured rather than
  assumed; and
- `developer-docs/`, `plan.md`, and this plan agree on what exists, what is a
  decided target, and what remains a roadmap item.

## Completion and future changes

The planned refactor has no remaining implementation phase. Future work starts
from the current ownership documents and the product roadmap, not by reopening
temporary compatibility paths. A new cross-cutting change must first name its
own contract, evidence, risk, rollback boundary, and relevant developer-doc
updates; a rich-text migration additionally requires a new D1 decision.
