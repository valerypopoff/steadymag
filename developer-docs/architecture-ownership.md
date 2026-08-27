# Refactor ownership map

This map records module ownership during the staged Studio refactor. Phases 1
and 2 have landed; later rows remain target boundaries until their phase
completes.

| Boundary | Owns | Must not own | First phase |
| --- | --- | --- | --- |
| `document-model` | durable commands, inversion, validation, resolution, schema migration | HTTP, React, database, pointer events | 1 — implemented |
| App command boundary | auth, workspace lookup, expected-version envelope, response mapping | duplicated command unions, Canvas state | 1 — implemented |
| DraftSession | loading, one FIFO writer per active route generation, conflicts, session history, asset render context | panels, pointer gesture interpretation | 2 — implemented |
| editor state | atomic selection, route-scoped chrome resets, dismissal classification | persisted project fields | 2 — implemented at the top-level seam |
| Canvas | viewport, geometry conversion, transient gesture state, clipboard, overlays | validation, public rendering semantics | 3 |
| feature modules | Pages, Layers, Guides, backgrounds/media/assets, Text, Preview actions | shared primitive internals | 4 |
| UI primitives | exact icons, dock, anchored panel/notch, tooltip, colour/numeric controls | feature persistence semantics | 4 |
| renderer/viewer runtime | resolved page shell/background/widgets and one scale rule | editor selection, mutation, persistence | 5 |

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
