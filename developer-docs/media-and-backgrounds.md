# Media and backgrounds

## Asset lifecycle

Media belongs to an authenticated workspace and is versioned immutably. The
Studio first uploads/chooses an asset from the workspace tray, then a command
references its `assetVersionId` from a Picture or page background. Replacing an
asset creates/references a different version; it never rewrites published bytes.

`AssetService.buildManifest()` resolves every referenced asset, verifies that it
is ready in the same workspace, and checks that its normalized type matches its
use. Publishing snapshots this manifest and explicit revision references. There
is intentionally no delete or garbage-collection workflow yet, because release
of an asset must first account for immutable revision retention.

## Image ingestion

The authenticated image upload API accepts JPEG, PNG, and WebP, one file at a
time, up to **25 MB** and **40 megapixels**. The App decodes bytes, rejects
unsupported/animated content, applies EXIF orientation, strips source metadata
by normalizing to WebP, and saves non-upscaled 640, 1280, and 1920px WebP
variants (duplicates collapse for small originals). The original client upload
is not retained or served.

Object keys are under a workspace/asset-version prefix in S3-compatible storage.
Draft Canvas/Preview receives authenticated `/api/media` URLs. Public `/media`
variant URLs are allowed only if a published revision references that asset
version; guessed draft asset IDs and raw object keys are not public APIs.

## Video ingestion

Background video accepts MP4 up to **25 MB**. The service validates a base-media
`ftyp` signature, stores an immutable source, and renders it muted, looping,
autoplaying, and inline. It supports cover/contain but does not transcode,
produce a poster, or normalize codec compatibility. Authors must supply a
browser-compatible MP4. Source delivery has the same draft/private and
published/public authorization split as image delivery.

## Background contract

Every page always has a solid base colour. The background type is one of:

| Type | Durable fields | Rendering rules |
| --- | --- | --- |
| `color` | `color` | solid colour over the full page/viewport background |
| `image` | asset, fit, focal x/y, optional retained colour, opacity | image overlays the retained base; 100% opacity means fully visible image |
| `slideshow` | 1–20 image assets, fit, focal x/y, interval | frames reuse normalized image assets |
| `video` | MP4 asset, fit | muted loop/autoplay inline background |

The background picker has solid, picture, slideshow, and video tabs. Before an
image is selected, Picture exposes a compact upload/select surface rather than
a modal. After selection it provides replace, opacity, and remove controls.
`fit` and focal point remain validated durable/rendered image fields, but the
selected-image editor does not yet expose controls for changing them; they are
future authoring scope, not an incomplete panel extraction. Removing an image
returns to the retained solid base. The
opacity control visually interpolates from the chosen background colour to
white and updates the visible background while dragged. Its pointer interaction
captures the active pointer: releasing outside the narrow range control commits
the displayed opacity, while a browser cancellation restores the authoritative
saved opacity and clears the preview.

Background UI is editor chrome, but its durable values must produce the same
Canvas/Preview/public output. The page box outline must remain legible on bright
or dark colour/media backgrounds and may not affect published composition.

## Picture accessibility

Picture widgets carry either meaningful alternative text or a decorative flag.
Drafts may be incomplete, but publishing rejects a non-decorative Picture with
blank alt text. Background images are non-content decoration and do not use
Picture alt fields.

## Source files

- normalization, validation, manifests, and storage lookup:
  `apps/app/src/services/asset-service.ts`
- asset repository/schema: `apps/app/src/db/asset-repository.ts`,
  `apps/app/src/db/schema.ts`
- object-storage adapter: `apps/app/src/storage/object-storage.ts`
- HTTP authorization/streaming: `apps/app/src/app.ts`
- picker UI: `apps/studio/src/background-controls.tsx` and
  `apps/studio/src/color-picker.tsx`; workspace image-tray presentation:
  `apps/studio/src/asset-tray.tsx`. These modules report values/files through
  callbacks only; asset authorization, upload, and document writes remain in
  `StudioApp` and the App boundary.
- shared background/Picture rendering: `packages/renderer/src/page-background.tsx`
  and `packages/renderer/src/picture-widget.tsx`
