# D1 — Text model

**Status:** bounded v5 retained; Phase 5 extraction complete and Phase 6 is
not applicable.

## Decision

Keep text as a plain string with non-overlapping inline colour ranges. Phase 5
has extracted the Studio adapter into `apps/studio/src/editable-text.tsx` after
sharing static Text output from `packages/renderer/src/text-widget.tsx`. Do not
install ProseMirror solely to split files.

Re-open this decision only when approved product scope requires durable
structures the bounded model cannot represent, such as marks/nodes beyond
colour ranges, links, or structured paragraphs. Then create a small prototype
and choose bounded text or a ProseMirror schema using the acceptance probes in
`refactor.md`.

## Consequences

- `plan.md` must not describe ProseMirror as installed/current technology.
- The bounded Studio adapter and static renderer output must remain behaviorally
  aligned through text/caret/range tests.
- Phase 6 is not applicable unless this decision is explicitly superseded by a
  ProseMirror decision backed by a concrete feature prototype.
