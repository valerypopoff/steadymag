# D3 — Viewer scaling runtime

**Status:** implemented in Phase 5.

## Decision

Build a small content-hashed browser runtime that imports the shared,
browser-safe layout-scale function and updates viewer CSS variables on resize.
`renderViewerDocument()` references the build-manifest asset; it does not embed
a second formula or a browser-unresolvable TypeScript import.

The App and static runtime deploy together. The renderer Vite entry writes
`dist/static/viewer-runtime-manifest.json`; the App reads only its
`src/viewer-runtime.ts` entry and serves that exact hashed file through
`/viewer-runtime/:assetName` with `application/javascript` and immutable cache
headers. Scale Layout HTML references the manifest URL and a same-origin CSP;
an absent manifest/asset fails closed with an actionable diagnostic.

The runtime build uses inline dynamic imports. Its serving route therefore
needs to authorize only the manifest-selected entry rather than a mutable list
of secondary chunks; build configuration and manifest-loader tests preserve
that invariant.

`Caddy.Dockerfile` bakes `Caddyfile` into the proxy artifact, so a proxy-route
change rebuilds and replaces Caddy instead of leaving a bind-mounted running
proxy on stale routes. Canvas uses the same pure scale rule directly; Preview
and public Viewer run the browser artifact.
