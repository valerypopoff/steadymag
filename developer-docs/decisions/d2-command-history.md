# D2 — Command-based undo and redo

**Status:** implemented; legacy snapshot decoder retired.

## Decision

Replace Studio's complete-document `restore-document` history writer with
session-local forward/inverse command batches owned by
`@steadymag/document-model`. For each forward command, derive its inverse from
the document immediately before application and prepend the inverse within a
batch. The required law is:

```text
apply(inverse, apply(forward, document)) == document
```

after command normalization.

## Compatibility and acceptance

`command-history.ts` now derives reverse-order inverse batches and Studio's
`DraftSession` sends those batches for undo/redo. Scoped history commands
preserve exact deleted widgets, geometry, page layout, and type-specific style
without reintroducing a whole-document history snapshot. Unit proof covers
every authored command family plus mixed batches and current Studio session
traffic never emits `restore-document`.

The isolated browser fixture constructs its scenario project with canonical
page, layout, background, guide, palette, widget, and page-creation commands.
The App rejects `restore-document`, and the command is absent from the shared
schema/model. A command that cannot meet the round-trip law needs a narrow,
documented history operation; generic document snapshots may not return as an
untested fallback. Recovery from an unsupported older Studio is a compatible
current Studio/App deployment, not reintroducing a second durable writer.
