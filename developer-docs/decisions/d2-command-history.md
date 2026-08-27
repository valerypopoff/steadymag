# D2 — Command-based undo and redo

**Status:** approved for Phase 1.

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

The App decodes `restore-document` for one compatibility release while the new
Studio stops emitting it. The Phase 0 browser fixture currently uses that
decoder only to clone the immutable bootstrap seed into an isolated scenario
project. Before legacy decoding is removed, replace that fixture step with an
explicit current-document seed builder (or deliberately extend the decoder's
compatibility window). It is removed only after inversion coverage, browser
history proof, fixture migration, and deployment smoke tests pass. A command
that cannot meet the round-trip law needs a narrow, documented history
operation; generic document snapshots may not return as an untested fallback.
