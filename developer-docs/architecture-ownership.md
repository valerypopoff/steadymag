# Refactor ownership map

This map records ownership after the completed Studio refactor. Phases 1
through 5 and 7 are implemented behavior-preserving boundaries; Phase 6 is not
applicable while D1 retains bounded v5 text. Phase 4's Pages, Layers, Guides,
background/media, image asset tray, Text controls, Devices, Widgets palette,
project settings, and generic Shape/Picture properties now have focused
modules. Phase 5's shared renderer/runtime remains a completed boundary and
must stay free of Studio interaction state.

| Boundary | Owns | Must not own | First phase |
| --- | --- | --- | --- |
| `document-model` | durable commands, inversion, validation, resolution, schema migration | HTTP, React, database, pointer events | 1 — implemented |
| App command boundary | auth, workspace lookup, expected-version envelope, response mapping | duplicated command unions, Canvas state | 1 — implemented |
| DraftSession | loading, one FIFO writer per active route generation, conflicts, session history, asset render context | panels, pointer gesture interpretation | 2 — implemented |
| editor state | atomic selection plus reducer-owned panel/mode/tray transitions in `studio-chrome.ts`, route-scoped resets, dismissal classification | persisted project fields, parallel UI flags | 2 — implemented |
| Canvas | viewport, named coordinate conversion, one `canvas-interaction.ts` owner for transform/marquee/page-height/text-edit sessions, settled commit preview, clipboard, selection, height controller, overlays | validation, public rendering semantics, parallel gesture refs | 3 — implemented in `canvas-*.ts` |
| feature modules | Pages and Layers controllers, media/background request controller, widget factory/ordering, plus focused Guides, image asset tray, Text controls, Devices, Widgets palette, project settings, Preview controls, Shape/Picture inspectors/properties | shared primitive internals, durable queue/history ownership | 4 — implemented |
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
