# Architecture and runtime

## Component boundaries

| Component | Responsibility | Must not own |
| --- | --- | --- |
| `apps/studio` | React authoring UI, transient selection/gestures/popovers; `DraftSession` owns loading, the serialized draft mutation client, recovery, and session history | document validation, public rendering semantics, direct database access |
| `apps/app` | Fastify HTTP boundary, sessions, PostgreSQL repositories, draft conflicts, immutable publishing, media authorization | Canvas interaction state or Studio-only chrome |
| `packages/document-model` | schema v6 types, migration, validation, command application, page/layout resolution, geometry/text-colour/style utilities | React/HTTP/database knowledge |
| `packages/renderer` | deterministic resolved-page HTML/CSS for Canvas, Preview, and public Viewer | persistence, authentication, selection/handles |
| `packages/font-catalog` | reviewed bundled Google font metadata and locked asset licensing | runtime font discovery or remote requests |

The key parity rule is: Studio composes its authoring overlays around a
`ViewerCanvas` and shared static widgets; it uses the Studio text adapter only
for the actively edited Text widget. It does not reimplement the published
page. Any presentational change that must be visible in Canvas, Preview, and
public output belongs in the shared renderer or resolved document model.

## Viewer runtime delivery

`packages/renderer` is presentation-only. `ViewerPage` composes the page shell,
background, dispatcher, and Text/Shape/Picture output; `ViewerDocument` emits
the static public document. Studio supplies authoring overlays and its
`editable-text.tsx` adapter at the composition seam, so no `contentEditable`,
DOM selection, clipboard, pointer, or persistence behavior reaches Preview or
public Viewer markup.

When Desktop Scale Layout is enabled, the renderer build writes a manifest for
the content-hashed browser entry in `packages/renderer/dist/static/`. At App
startup `viewer-runtime-asset.ts` resolves exactly that manifest entry. The App
then renders a same-origin module URL, serves only that exact file from
`/viewer-runtime/:assetName` with `application/javascript` and one-year
immutable caching, and sets a Viewer CSP that permits same-origin scripts only.
Missing runtime assets make Scale Layout rendering fail closed with a diagnostic
instead of falling back to a second inline formula. The runtime applies the
shared `layoutScaleFor()` rule synchronously on initial markup and coalesces
future resize updates with `requestAnimationFrame`.

The runtime build enforces one self-contained browser entry. This matches the
App's deliberately narrow serving policy: a future runtime dependency cannot
silently emit a second chunk that has no manifest-registered public route.

The Studio Vite development server proxies `/viewer-runtime/*` alongside its
existing App routes. Authenticated Preview HTML is served through that Vite
origin during `npm run dev`, so this proxy preserves the same-origin module URL
and prevents Scale Layout Preview from receiving the Studio HTML fallback.

## Request and mutation flow

1. Studio discovers configuration/session and loads a project draft.
2. UI intent becomes schema-derived canonical `ProjectCommand` values.
   `DraftSession` queues draft-changing requests in one FIFO boundary per
   active route generation and sends
   the version returned by the prior accepted request as `expectedVersion`.
   Its history stores forward/inverse command batches, never document snapshots.
3. The App validates the wire command, loads the workspace-owned draft, applies
   it via `@steadymag/document-model`, validates all referenced assets, and
   saves only if the draft version still matches.
4. A save increments the draft version. A mismatch returns a conflict and
   `DraftSession` reloads the authoritative draft, clears history, and cancels
   queued intents based on the failed version instead of retrying them.
5. Publish validates the draft/accessibility, snapshots the document plus asset
   manifest into a new immutable revision, and makes that revision public.

Gestures have local transient geometry for smoothness but submit one changed
pointer-up command batch. Escape and pointer cancellation discard it. Never
make every `pointermove` a network write.

## API surface

Private routes require the current session: bootstrap/login/logout/session;
project and collection list/create/move; draft read and command save; asset
list/upload; authenticated draft media; draft Preview; publish; and explicit
Google Fonts Library registration for the workspace’s later blank projects.

Public routes are intentionally narrow:

| Route family | Behaviour |
| --- | --- |
| `/p/:projectSlug` and `/p/:projectSlug/:pageSlug` | resolve immutable published revision and render public Viewer |
| `/media/:assetVersionId/:width.webp` | serve only a normalized image variant referenced by a published revision |
| `/media/:assetVersionId/source.mp4` | serve only a published-revision-authorized MP4 source |
| `/fonts/:fontId.woff2` and `/fonts/:fontId/license` | serve reviewed local catalogue files/licensing |

The private equivalents live under `/api/media/...`, scoped to an authenticated
workspace. Do not turn public project/media handlers into draft fallbacks.

## Runtime topology

The production-like Compose topology is Studio, App, PostgreSQL, a
S3-compatible SeaweedFS instance, and Caddy. The browser communicates with
Studio and App using configured origins; the App owns all persistence and media
authorization. The public Viewer is served by the App for this implementation.

`npm run dev` is intentionally simpler: it starts loopback PostgreSQL and
SeaweedFS, migrates, starts App at `http://localhost:3000`, and starts Vite
Studio at `http://localhost:5173`. It does not depend on Caddy or `.localhost`
hostnames. See [Testing and operations](testing-and-operations.md).

## Configuration and safety

- PostgreSQL is required. Drizzle migrations run before App start; applied SQL
  migration files are immutable.
- S3-compatible object storage is required. At startup the App verifies or
  creates the configured bucket and fails loudly for endpoint/region/credential
  problems; it never silently switches to filesystem storage.
- Production object storage values are `S3_ENDPOINT`, `S3_REGION`,
  `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and
  `S3_FORCE_PATH_STYLE` as appropriate for the provider.
- The App verifies bundled Google font SHA-256 values at startup. Renderer font URLs are
  same-origin; no runtime request is made to Google Fonts or another provider.
- The local bootstrap flow is for a fresh self-hosted instance. Do not expose a
  fresh instance publicly until an owner is created and normal deployment
  access controls are in place.

## Code navigation

- HTTP route wiring: `apps/app/src/app.ts`
- session/bootstrap behaviour: `apps/app/src/services/auth-service.ts`
- project lifecycle: `apps/app/src/services/project-service.ts`
- storage adapter: `apps/app/src/storage/object-storage.ts`
- client API: `apps/studio/src/client-api.ts`
- draft lifecycle, FIFO queue, recovery, and history:
  `apps/studio/src/draft-session.ts`
- Studio composition and chrome: `apps/studio/src/studio-app.tsx`
- shared visual output: `packages/renderer/src/viewer-page.tsx` and
  `packages/renderer/src/viewer-document.tsx`
- Viewer scale artifact and route: `packages/renderer/src/viewer-runtime.ts`,
  `packages/renderer/viewer-runtime.vite.config.ts`, and
  `apps/app/src/viewer-runtime-asset.ts`
