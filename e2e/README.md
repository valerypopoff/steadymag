# Browser proof scenarios

The browser suite defaults to the dedicated port-8081 E2E stack formed by
`compose.yaml` plus `compose.e2e.yaml`; the override sets
`PUBLIC_VIEWER_ORIGIN=http://viewer.localhost:8081` so Project Settings links
remain on the same disposable origin. Start it with
`docker compose -p steadymag-e2e -f compose.yaml -f compose.e2e.yaml up -d --build --wait`.
Set `STEADYMAG_E2E_BASE_URL` and
`STEADYMAG_E2E_VIEWER_BASE_URL` only for another disposable target.
`global-setup.ts` bootstraps a fresh local owner only on
`localhost`/`.localhost`/loopback targets when the target has no owner. A remote
empty target requires the explicit one-run
`STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP=true` acknowledgement. The `project`
fixture creates a unique project for each scenario by copying the untouched
bootstrap seed through the existing expected-version command API. Tests do not
mutate the seed project, so spec splitting and parallel execution do not create
cross-scenario draft conflicts.

The fixture intentionally does not delete normal project records after each
scenario: the product has no project-delete API, and browser proof must not gain
a privileged cleanup backdoor. Use the dedicated `steadymag-e2e` Compose project
and remove its volumes after a run. Later runs reuse the ignored credentials
only when they were generated for that exact local target. Otherwise, if the
target is already bootstrapped, provide `STEADYMAG_E2E_EMAIL` and
`STEADYMAG_E2E_PASSWORD`; the suite then fails before changing any project.
The shared workspace opener establishes its test browser session through the
same login endpoint and reloads into the authenticated client state. This
deliberately keeps session setup out of every product scenario and avoids a
race with the initial sign-in-form hydration; authentication-form behavior
should have its own focused test if the product adds it.

## Scenario manifest

This manifest is the coverage-preservation contract for the 16 functional
browser scenarios. Each row is owned by exactly one seam-specific spec. The
separate `ui-visuals.spec.ts` is a deterministic visual-regression gate and is
not a replacement for any functional row.

| Scenario | Owning spec | Durable contract protected |
| --- | --- | --- |
| workspace screen creates collections and opens new projects | `workspace.spec.ts` | root library creation, collection placement, dock/panel shell |
| publish remains immutable after later draft edit | `publishing.spec.ts` | draft/revision separation and public immutability |
| Preview renders without editor chrome | `preview.spec.ts` | authenticated viewer surface and compact Preview controls |
| freeform Canvas persists Desktop/Mobile edits | `canvas-geometry.spec.ts` | transform persistence, text sizing, rotation, mobile overrides |
| page box guide and Viewer scroll limit | `canvas-viewport.spec.ts` | Canvas guide versus Preview/public scroll ownership |
| Canvas reaches horizontal/lower outside geometry | `canvas-viewport.spec.ts` | editor-only work-area bounds |
| stale geometry command reloads draft | `draft-conflicts.spec.ts` | expected-version conflict recovery |
| Canvas copy and clipboard Text creation | `canvas-clipboard.spec.ts` | Cmd/Ctrl copy/paste and text-to-widget conversion |
| Canvas authors text, shapes, and local typography | `text-and-widgets.spec.ts` | widget creation, WYSIWYG, font delivery, public parity |
| Layers reorders visual stack | `layers.spec.ts` | live row reordering and persisted z-index order |
| uploaded picture stays private until publish | `media.spec.ts` | draft media authorization and published asset manifest |
| backgrounds, guides, and centered bounds publish | `backgrounds-and-guides.spec.ts` | background modes, scale/guides, public parity |
| marquee, constrained move, duplicate drag, deletion | `canvas-selection.spec.ts` | multi-selection and modifier gesture semantics |
| history undo/redo | `history.spec.ts` | command-batch history behavior |
| non-Latin physical shortcuts | `shortcuts.spec.ts` | semantic and physical-key shortcut support |
| text settings apply to compatible selection | `text-and-widgets.spec.ts` | batch style/colour/alignment/rotation updates |

Do not remove or merge a row without changing this manifest and reviewing the
replacement evidence. Browser specs should retain only interaction seams; model
and geometry details belong in lower-layer tests.

## Visual regression

`ui-visuals.spec.ts` captures the fixed Studio chrome controls that are most
sensitive to fidelity regressions: docks, tooltips, Pages, Layers, Guides, Text
controls, the reusable colour picker, and Preview controls. Baselines live beside
the spec and use the pinned browser, light theme, CSS-pixel scale, hidden carets,
and disabled animations. Generate them deliberately with
`pnpm exec playwright test e2e/ui-visuals.spec.ts --update-snapshots`; then run
the same spec again without that flag before accepting a visual change.
