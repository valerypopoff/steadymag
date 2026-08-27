# D3 — Viewer scaling runtime

**Status:** approved for Phase 5; not implemented.

## Decision

Build a small content-hashed browser runtime that imports the shared,
browser-safe layout-scale function and updates viewer CSS variables on resize.
`renderViewerDocument()` references the build-manifest asset; it does not embed
a second formula or a browser-unresolvable TypeScript import.

The App and static runtime deploy together. Hashed assets use immutable cache
headers and correct content types. Canvas, Preview, and public Viewer use the
same scale fixture examples.
