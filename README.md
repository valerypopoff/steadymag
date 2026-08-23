# SteadyMag

SteadyMag is an open-source, self-hosted freeform visual publisher. This first
implementation slice proves the critical seam: a typed project draft is rendered
by the same package in the Studio preview and the public Viewer, while publish
creates an immutable revision.

## Current scope

The revision-to-render slice includes local owner bootstrap/login, a PostgreSQL
project draft, desktop/mobile sparse overrides, a direct-manipulation Canvas,
server-rendered public pages, atomic immutable publish, a small self-hosted font
catalogue, and an S3-compatible raster-image catalogue. The Canvas uses the
same Viewer component as Preview and supports creation of Text, Rectangle,
Ellipse, and selected-image Picture widgets; text, shape, and Picture authoring;
selection; drag move; eight-handle resize; rotation; arrow-key nudge (Shift = 10
units); and zoom. Pictures support local JPEG/PNG/WebP upload, accessible
alt/decorative treatment, `cover`/`contain`, and numeric focal point. It
intentionally does **not** yet include multi-selection, snapping, alignment
guides, visual cropping, custom-font uploads, animation, embeds, domains,
teams, static export, or media deletion.

## Run locally

1. Copy `.env.example` to `.env` and replace the development secrets.
2. Run `docker compose up --build`.
3. Open `http://studio.localhost`, bootstrap the first owner, and use the seeded
   project. The live Viewer is available at `http://viewer.localhost/p/field-notes`.

The Caddy configuration deliberately keeps the Studio/API origin
(`studio.localhost`) separate from the public Viewer origin
(`viewer.localhost`). Studio proxies its authenticated preview HTML and draft
media through the App, so Canvas, Preview, and published pages use the same
shared renderer with context-appropriate media URLs. The public Viewer routes
only published pages and public variants; control-plane paths return `404`, and
the Viewer never reads drafts.
Studio's hashed build assets instead use `/studio-assets/*`; keeping that
namespace separate from `/media/*` prevents the authenticated Studio bundle
from colliding with project media at the reverse proxy.

This checked-in Caddyfile is a **local-development** configuration: it serves
plain HTTP for the reserved `.localhost` hosts so the Studio can be tried
without DNS or certificates. Before exposing an instance, configure Caddy for
the verified production domains and HTTPS, set `COOKIE_SECURE=true`, set
`PUBLIC_VIEWER_ORIGIN` to the canonical public URL, and use strong non-default
database/session secrets. Do not copy the local verification credentials or
development defaults into a real client instance. Studio reads the configured
public Viewer origin from the App, so its **Open Viewer** link follows the
deployment setting rather than assuming the local hostname.

## Development commands

```powershell
pnpm install
pnpm typecheck
pnpm test:unit
pnpm build
pnpm test:e2e
```

`pnpm test:e2e` expects the Compose stack to be running and accepts
`STEADYMAG_E2E_BASE_URL` when a different Studio URL is used. It also needs an
already-bootstrapped local owner; provide credentials only through the shell
environment, never a tracked file:

```powershell
$env:STEADYMAG_E2E_EMAIL = "owner@example.test"
$env:STEADYMAG_E2E_PASSWORD = "your-local-test-password"
pnpm test:e2e
```

Use `STEADYMAG_E2E_VIEWER_BASE_URL` as well when the Viewer host differs from
`http://viewer.localhost`. The E2E suite changes the seeded project and creates
published revisions, so run it only against disposable local development data.
For a clean proof without touching the normal local stack, combine
[`compose.yaml`](compose.yaml) with [`compose.e2e.yaml`](compose.e2e.yaml) under
a different project name. It exposes the isolated Studio and Viewer at port
8081 and creates separate disposable PostgreSQL and SeaweedFS volumes:

```powershell
$env:PUBLIC_VIEWER_ORIGIN = "http://viewer.localhost:8081"
docker compose -p steadymag-e2e -f compose.yaml -f compose.e2e.yaml up -d --build
```

Bootstrap `http://studio.localhost:8081`, then set both E2E base URLs to the
port-8081 Studio and Viewer origins before running the suite. Remove only that
temporary stack afterward with the same `-p` and `-f` arguments followed by
`down -v`; it does not target the normal local instance.

## Canvas interaction contract

Canvas geometry is stored only as typed, unscaled document fields (`x`, `y`,
`width`, `height`, and `rotation`). The Studio resolves the selected layout and
renders it through the same `@steadymag/renderer` `ViewerPage` used by Preview
and the public Viewer; selection frames and handles are Studio-only overlay
elements and never enter a project document or published HTML. The Viewer CSS
is scoped to its `.sm-viewer` root when embedded in Studio, while the public
document adds its own page reset. Stored rotation is canonicalized to
`[0, 360)`.

All local mutations run through one FIFO write boundary. A short burst of
completed inspector actions is queued in order and each command uses the latest
authoritative draft version returned by the previous write; it is never silently
dropped. Canvas commands retain the page and layout where the gesture began, so
a rapid gesture, inspector action, or surface switch cannot race a stale draft
version or write geometry into a newly selected layout.

Each pointer gesture snapshots one widget geometry, renders transient movement
locally, and submits one expected-version `set-geometry` command only on a
changed pointer-up. Pointer capture begins on the handle, while stable
window-level Pointer Event listeners complete the active gesture so a selection
render cannot drop move/up events. Escape or `pointercancel` discards the
transient geometry without saving. A failed write reloads the authoritative
draft instead of retrying a stale gesture. Studio serializes local
draft-changing requests so a rapid click, keypress, or publish action cannot
send a second command against an outdated version. Desktop writes update base
geometry; Mobile writes remain sparse overrides.

The current Canvas is intentionally single-selection only. The add-widget
toolbar creates Text, Rectangle, and Ellipse widgets at the artboard centre with
a small deterministic cascade and a z-index above the existing page. Its Image
action opens the workspace image tray; uploading does not create a Picture until
a ready asset is explicitly selected. Creation is persisted before the new
widget is selected. Text controls edit content, semantic tag, font
family/weight, size, line height, tracking, alignment, and colour; shape
controls edit rectangle/ellipse, fill, and corner radius. Shared
text and style values do not gain Mobile overrides in this increment—only
geometry does. Snapping, guides, multi-select, groups, locking, z-order
controls, delete, and duplicate are the next transform-layer increment rather
than hidden behavior in this foundation.

## Self-hosted typography

`packages/font-catalog` defines the reviewed Playfair Display, Space Grotesk,
and IBM Plex Mono catalogue. The locked Fontsource packages provide local WOFF2
assets during the Docker build; the App verifies each asset's SHA-256 at startup
and serves it from `/fonts/{font-id}.woff2` with immutable caching. Its
[`LICENSES.md`](packages/font-catalog/LICENSES.md) records the provider and OFL
license information. The shared renderer emits `@font-face` only for font IDs
used by a page, always using the same-origin route; Studio's Caddy host proxies
that route to the App. No runtime request is made to Google Fonts, Fontsource,
or another font provider. New Text widgets must reference this catalogue, and
their stored fallback family is canonicalized by the command layer. In this
first styling slice, Text colours and Shape fills are hexadecimal colours rather
than arbitrary CSS values.

## Self-hosted image assets

The App accepts one authenticated JPEG, PNG, or WebP upload at a time (maximum
25 MB and 40 megapixels). It inspects decoded bytes, rejects animation and
unsupported formats, applies EXIF orientation, strips metadata by normalizing
to WebP, and creates non-upscaled 640, 1280, and 1920-pixel WebP variants. A
small image may have fewer variants when those sizes collapse to the same
width. The original client upload is not retained or served.

Object bytes are stored beneath workspace and immutable asset-version prefixes
in the configured S3-compatible bucket. The bundled Compose stack starts
SeaweedFS with its own `media-data` volume; a client can instead supply another
S3-compatible endpoint using `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_FORCE_PATH_STYLE`. The App
creates the configured bucket at startup and will not fall back to filesystem
storage. Use a unique production bucket and non-default credentials.

Canvas and Preview receive authenticated `/api/media/...` variant URLs scoped to
the active workspace. `/media/...` can return only a generated variant that is
referenced by a published revision, with an immutable cache header; a guessed
draft asset ID or a source-object key cannot expose the image. Published
revisions snapshot their asset manifest and reference rows. Uploading another
image never rewrites an already-published Picture. This increment intentionally
retains unused asset versions: deletion and garbage collection need explicit
revision-lifecycle rules first. A Picture marked non-decorative must have
non-whitespace alternative text before it can be published; the draft can stay
in progress while that text is being authored.

## Database migrations

The App runs checked-in Drizzle migrations before it starts. Applied migration
files are immutable: add a new numbered SQL file and journal entry for every
schema change. Project slugs are globally unique because public routes resolve
as `/p/{project-slug}`, independent of workspace ownership.

## Persistence and recovery

PostgreSQL stores workspace metadata, project drafts, immutable revisions, and
asset catalogues; the configured S3-compatible store holds normalized image
objects. Neither a same-VM PostgreSQL volume nor the same-VM media volume is a
backup. Before production, schedule encrypted PostgreSQL and object-store
backups outside the VM and regularly restore them into a clean instance.

The App verifies the configured bucket before it starts and creates it only
when S3 reports it is missing. An access, region, endpoint, or credential error
is surfaced instead of being misclassified as a missing bucket. The asset
catalogue indexes the workspace tray and public revision-reference lookup for
the intended moderate per-workspace project volume.
