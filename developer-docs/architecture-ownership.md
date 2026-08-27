# Refactor ownership map

This map records the intended module ownership during the staged Studio
refactor. It does not move code by itself; current code owners remain listed in
the feature documents until each phase completes.

| Boundary | Owns | Must not own | First phase |
| --- | --- | --- | --- |
| `document-model` | durable commands, inversion, validation, resolution, schema migration | HTTP, React, database, pointer events | 1 |
| App command boundary | auth, workspace lookup, expected-version envelope, response mapping | duplicated command unions, Canvas state | 1 |
| DraftSession | loading, one FIFO writer, conflicts, session history, asset render context | panels, pointer gesture interpretation | 2 |
| editor state | atomic selection, chrome combinations, dismissal classification | persisted project fields | 2 |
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
