# D1 — Text model

**Status:** deferred; the current bounded v5 text model remains the only
implemented architecture.

## Decision

Keep text as a plain string with non-overlapping inline colour ranges. Extract
the existing editor adapter from the renderer during Phase 5 only after the
shared Text output has parity coverage. Do not install ProseMirror solely to
split files.

Re-open this decision only when approved product scope requires durable
structures the bounded model cannot represent, such as marks/nodes beyond
colour ranges, links, or structured paragraphs. Then create a small prototype
and choose bounded text or a ProseMirror schema using the acceptance probes in
`refactor.md`.

## Consequences

- `plan.md` must not describe ProseMirror as installed/current technology.
- Phase 5 may split non-text rendering, but cannot finalize the editable-text
  adapter until this record is reaffirmed or changed.
- Phase 6 is not applicable unless this decision explicitly selects ProseMirror.
