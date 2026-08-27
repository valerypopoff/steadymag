# Refactor ownership map

This map records module ownership during the staged Studio refactor. Phases 1
through 3 have landed as behavior-preserving boundaries. Phase 4 has shared
primitives and several feature migrations; its unmigrated Guides,
background/media/assets, and Text controls remain explicit target boundaries
rather than hidden partial ownership. Phase 5's shared renderer/runtime is a
completed boundary and must remain free of Studio interaction state.

| Boundary | Owns | Must not own | First phase |
| --- | --- | --- | --- |
| `document-model` | durable commands, inversion, validation, resolution, schema migration | HTTP, React, database, pointer events | 1 — implemented |
| App command boundary | auth, workspace lookup, expected-version envelope, response mapping | duplicated command unions, Canvas state | 1 — implemented |
| DraftSession | loading, one FIFO writer per active route generation, conflicts, session history, asset render context | panels, pointer gesture interpretation | 2 — implemented |
| editor state | atomic selection, route-scoped chrome resets, dismissal classification | persisted project fields | 2 — implemented at the top-level seam |
| Canvas | viewport, named coordinate conversion, transient transform state, clipboard, selection, height controller, overlays | validation, public rendering semantics | 3 — implemented in `canvas-*.ts` |
| feature modules | Pages, Layers, Preview controls, Shape/Picture inspectors; Guides, backgrounds/media/assets, and Text remain to migrate | shared primitive internals | 4 — in progress |
| UI primitives | exact icons, dock, anchored panel/notch, tooltip, colour/numeric value models | feature persistence semantics | 4 — implemented in `studio-*.tsx`, `color-control-model.ts`, `style-number.ts` |
| renderer/viewer runtime | resolved page shell/background/widgets, static document generation, and one browser scale runtime | editor selection, mutation, persistence | 5 — implemented |

The handoff path is:

```text
feature action or Canvas gesture
  -> DraftSession command batch
  -> App HTTP expected-version boundary
  -> document-model command application
  -> resolved page
  -> shared renderer and viewer runtime
```

No stage may introduce two durable writers for the same gesture or a separate
published renderer.

Phase 5 leaves the public renderer presentation-only. `ViewerPage` composes
page/background/widget output; the Studio-only `editable-text.tsx` adapter owns
`contentEditable`, DOM range offsets, paste, caret placement, and commit/cancel
callbacks. The browser-scale entry is built from the renderer manifest and
served only by the App under a content-hashed URL.
