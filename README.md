# SteadyMag

## Developer documentation

The detailed, implementation-backed feature contracts live in
[`developer-docs/`](developer-docs/README.md). Use that directory as the
maintainer source of truth for existing behaviour; [`plan.md`](plan.md) is the
separate product roadmap and may describe work that is not yet implemented.

SteadyMag is an open-source, self-hosted freeform visual publisher. This first
implementation slice proves the critical seam: a typed project draft is rendered
by the same package in the Studio preview and the public Viewer, while publish
creates an immutable revision.

## Current scope

The current slice includes local owner bootstrap/login, an authenticated
workspace system screen, PostgreSQL-backed projects and single-level project
collections, desktop/mobile sparse overrides, a direct-manipulation Canvas,
server-rendered public pages, atomic immutable publish, a small self-hosted font
catalogue, and an S3-compatible raster-image catalogue. The root Studio URL is
the project library. Its large **+** menu creates a blank project or collection,
collection cards filter the library, project menus move projects between
collections, and a project card opens its stable `/projects/{id}` editor route.
Project cards show authenticated live draft previews rather than stale fixture
art.

Each page now owns a viewport-wide background independently of its centered
layout box. Backgrounds can be a hexadecimal colour, a locally stored image, a
timed image slideshow, or a locally stored MP4 video. An image background
retains its solid base colour and has independent image opacity, so an
art-directed colour remains visible beneath it. When a Picture is selected, its
Background tab is an image-backed control card: the opacity value and
scrubber sit directly over the dimmed image, a centered circular action removes
it, and the media-mode strip stays below. Its opacity value uses the direct
meaning—**100%** leaves the image fully visible—and the Color-tab swatch
uses the retained solid base color; the scrubber track is a complete base-color-to-white
gradient rather than a progress fill. The color field uses HSV so its upper-right
corner is the pure hue rather than white. The empty Picture state is a compact drop/search
card that opens local upload directly rather than the saved-image tray, while Layers displays the real base-color thumbnail for Background. It never internally scrolls, and its lower
notch is aligned with the Layers dock control that opened it. Removing an image
keeps the Picture mode active and returns to its compact source picker. It intentionally
does not substitute a generic Fit/Focal inspector for that reference interaction. The layout box
remains centered over that background; its width is layout-specific, its height
can be dragged from the blue bottom diamond, and its optional vertical-column and
horizontal-row guides are editor overlays that never enter published HTML.
The Color panel also has a durable project-scoped palette: saving the current
color exposes its four-circle library control, and its 22 fixed slots are shown
as two large and two compact rows. Clicking a saved swatch applies it to the
page background; dragging swaps it with another occupied slot or moves it into
an empty one. The first release visibly reserves the adjacent **Global** label
without pretending it is workspace data—workspace-wide tokens need their own
permission and sharing model.
Canvas reuses the Viewer widget renderer without nesting a second page backdrop,
so translucent image backgrounds composite once, exactly as they do in Preview
and published output.
Draft operations capture the project that initiated them; if an author navigates
away before a response arrives, that stale response cannot update or reload the
newly opened project. Concurrent load, save, publish, and media operations use
a reference-counted busy guard, so an earlier completion cannot prematurely
re-enable controls while a newer operation is still running. The workspace
library also ignores superseded refresh responses and releases its request
ownership on unmount.

The editor keeps the design canvas dominant and exposes floating Pages,
Devices, Layers, Widgets, Inspector, project settings, and Preview controls.
It opens a project with no floating panel, so a reload returns directly to the
Canvas; each panel opens only through its dock control.
The left dock deliberately uses drawn page, desktop-device, stacked-layer, and
add-widget marks rather than text glyphs, with the compact rounded gray strip
and circular home control proportioned to the Readymag reference controls. Its
page mark always displays the current document page count, including after page
creation, duplication, deletion, or reordering.
Every dock, utility, Preview, and contextual selection button has a
Readymag-style hover/focus label with a small source-pointing notch. An active
control suppresses its own label while the corresponding panel is visible, and
editor buttons intentionally do not show browser focus outlines. The Canvas
dock labels make the active shortcuts explicit: **Pages (M)**, **Devices (D)**,
**Layers (Q)**, **Add widget (W)**, and **Preview (P)**. Those shortcuts toggle
their respective Canvas panels; within Canvas or Preview, `P` enters the
published-style Preview and returns to Canvas as **Edit (P)**. They are deliberately ignored while an
input, select, textarea, or direct WYSIWYG text surface owns the keyboard.
Every floating panel shares the exact width and horizontal edge of the dock that
opened it. Its small lower pointer is derived from the source tab rather than
being decorative, and a pointer-down anywhere outside a dock, panel, project
or open asset tray dismisses the active panel. This keeps the controls
compact and predictable without intercepting direct Canvas manipulation.

The Layers panel is a durable active-layout stack manager: rows can be
reordered, use the same type glyph and colour identity as the Widget palette,
and expose hover actions for layout-aware visibility and a widget-level movement
lock. A lock blocks only pointer movement and Alt-drag duplication, preserving
selection, resize, rotation, keyboard nudge, WYSIWYG editing, style changes,
copying, and layer reordering. Its short-lived pointer drag state is cleared on
project switches and when entering Preview, so a stale reorder can never carry
into another editor context.
The secondary dock keeps only drawn vertical-guide and slider/settings marks,
plus a separate eye-shaped Preview control rather than text glyphs. Selecting
a widget opens its properties directly, so it does not need a persistent dock
tab. The Canvas is
intentionally fixed at an actual **100%** scale with no zoom controller or
visible project/draft-status chrome; draft notices remain available to assistive
technology and automated checks. The working controls are backed by the
existing document/API contract: select one or many widgets, marquee-select,
drag, Shift-constrained drag, Alt-drag copy, platform Copy/Paste, eight-handle resize, rotate,
Arrow/Shift+Arrow nudge, Backspace/Delete, Desktop/Mobile
geometry, Text/Rectangle/Ellipse/Picture creation and inspection, local image
upload, Preview, and immutable Publish. The Pages and Layers panels provide
ordered project navigation and visual stack editing: add a blank page, edit its
visible title and custom URL in place, duplicate it with fresh page and widget
IDs, drag pages into a new order, delete any page except the final remaining
one, and drag Layers rows to persist the active layout's z-index order. Text
layer rows use their actual authored text, so stack entries remain
distinguishable. Page changes and layer ordering are versioned typed commands,
so they survive reload and publish; neither panel is a client-only list. Page
hierarchy, inbound-link repair, and layer grouping remain explicit planned work.
Pictures support
local JPEG/PNG/WebP upload, accessible alt/decorative treatment,
`cover`/`contain`, and numeric focal point.
Text controls retain a compact root rail (**Edit**, **Align**, **Rotate**).
**Edit** replaces that rail with its Typography, Align, and Color submenu;
the root rail fades out before the submenu fades in so the navigation change is
visually legible without presenting two actionable rails at once.
Typography reuses the existing type metrics, Align reuses the same resizing and
alignment panel available from the root rail, and Color reuses the shared
project-palette picker used by page backgrounds. Applying a text color changes
every selected Text widget when no character range is selected. When a direct
WYSIWYG selection exists inside the active Text widget, its durable,
non-overlapping inline color ranges are updated instead; Canvas, Preview, and
published Viewer render those ranges consistently. Every root and submenu
Text settings action preserves that native WYSIWYG range while its panel opens,
so selecting a word stays selected until the author actually clicks elsewhere,
and opening the picker never falls back to a whole-element color change.
Whole-text edits without a range intentionally clear prior inline ranges because there is no safe offset
mapping for an external text replacement.
Direct WYSIWYG persistence also preserves browser-created line breaks (`Enter`,
`<br>`, and block-line markup) in the same character space used for those
inline color ranges, so a multi-line edit cannot shift a later selected range.
The Background layer opens the page background controls, while the Guides tool
uses Readymag-style **Guides** and **Grid** tabs. **Width centered** is the
actual page-box width for the active layout; columns/gutter/margin/row step and
grid columns/row size are persisted page settings. The page box is a centered
designer guide, not a widget crop: widgets may intentionally extend beyond it.
Canvas calculates a scrollable work area from the rotated visual bounds of all
widgets, with reachable horizontal and lower space so an editor can reach and
manipulate objects beside or below the guide. Upper overflow deliberately does
not create a pre-page scroll range: at scroll origin, a tall page box is flush
with the Canvas top edge. Preview and public Viewer keep the page box as their
scroll boundary: an outside widget may paint when it is already in the physical
viewport, but it never enlarges the document's horizontal or vertical scroll
range. A page box no taller than the viewport therefore has no document scroll
and is centered on both axes; a taller page remains horizontally centered while
its top-to-bottom document scroll is preserved.

Its lower Guides, Grid, Snap, and Sizes controls respectively show the guide overlay, show the grid,
snap direct manipulation to that grid, and show selection dimensions. **Scale
layout** uses the available viewport's first limiting edge—width or height—to
fit the page box, capped by the saved `Limit scale at` longest rendered edge.
The same authored scale setting runs in Canvas, owner Preview, and the public
Viewer; guides/grid/editor measurements remain Studio-only. Its visual switch
leaves the native checkbox as the pointer target, so mouse and keyboard input
share the same persisted change path. Background media
uses the same shared renderer and immutable revision manifest in Canvas,
Preview, and Viewer.

Preview is a distinct, non-editable surface rather than an inset editor frame:
the eye mounts the authenticated shared Viewer edge-to-edge, removes Canvas
selection and authoring chrome, and leaves only a compact bottom action strip
for Publish, preview settings, Share & Submit, and returning to edit. Those
action controls share the editor dock's 56px height; the Preview settings,
Share & Submit, and Edit circles match the eye control's 56px circular form.
Desktop, Tablet, and Mobile controls change the local preview frame; stacking
all pages vertically is also functional there. These preview controls do not
yet define published viewer configuration, so the public Viewer remains
governed by the typed document renderer and the selected page/layout.

It intentionally does **not** yet include project rename/duplicate/archive/
trash, collection rename/delete, search, captured thumbnail jobs, nested page
hierarchy or link-repair UI, direct numeric/raise-lower layer controls,
widget-edge/ruler
snapping, arbitrary draggable guides, visual
cropping, custom-font uploads, animation, embeds, domains, teams, static export,
or media deletion.

## Run locally

1. Copy `.env.example` to `.env` and replace the development secrets.
2. Run `docker compose up --build`.
3. Open `http://studio.localhost`, bootstrap the first owner, then open the
   seeded project from the root project library. The live Viewer is available
   at `http://viewer.localhost/p/field-notes` after publishing.

The Caddy configuration deliberately keeps the Studio/API origin
(`studio.localhost`) separate from the public Viewer origin
(`viewer.localhost`). Studio proxies its authenticated preview HTML and draft
media through the App, so Canvas, Preview, and published pages use the same
shared renderer with context-appropriate media URLs. The public Viewer routes
only published pages and public variants; control-plane paths return `404`, and
the Viewer never reads drafts.
For Scale Layout, static Viewer HTML loads a content-hashed, same-origin runtime
artifact that applies the renderer's shared scale calculation on initial load
and resize; it contains no Studio controls or draft access.
Studio's hashed build assets instead use `/studio-assets/*`; keeping that
namespace separate from `/media/*` prevents the authenticated Studio bundle
from colliding with project media at the reverse proxy.

This checked-in Caddyfile is a **local-development** configuration: it serves
plain HTTP for the reserved `.localhost` hosts so the Studio can be tried
without DNS or certificates. `Caddy.Dockerfile` bakes that configuration into
the Compose image, so use `docker compose up --build` after changing proxy
routes. Before exposing an instance, configure Caddy for
the verified production domains and HTTPS, set `COOKIE_SECURE=true`, set
`PUBLIC_VIEWER_ORIGIN` to the canonical public URL, and use strong non-default
database/session secrets. Do not copy the local verification credentials or
development defaults into a real client instance. Studio reads the configured
public Viewer origin from the App, so its **Open Viewer** link follows the
deployment setting rather than assuming the local hostname.

## Development commands

```powershell
pnpm install
npm run dev
pnpm typecheck
pnpm test:unit
pnpm build
pnpm build:report
pnpm test:e2e
```

## Host development with `npm run dev`

`npm run dev` is the fast local-authoring path. It starts an isolated
PostgreSQL and SeaweedFS pair in Docker, applies checked-in migrations, then
runs the App at `http://localhost:3000` and the Vite Studio with hot reload at
`http://localhost:5173`. The public Viewer for the seeded project is served by
the App at `http://localhost:3000/p/field-notes`; Caddy and the `.localhost`
origins are deliberately not involved in this mode.

Install dependencies once with `pnpm install`, make sure Docker Desktop is
running, then use the exact command below. On first use, bootstrap an owner in
Studio; this also creates the seeded project and its local media asset. After
sign-in, `http://localhost:5173/` stays on the project library; clicking a
project opens its editor without a full-page reload.

```powershell
npm run dev
```

The development services use loopback-only host ports `55432` (PostgreSQL) and
`58333` (SeaweedFS S3), keeping the normal PostgreSQL and S3 ports free. Their
credentials and the App/Viewer defaults are safe local-only values. To override
them—for example, to point at an existing disposable database—copy
`.env.development.example` to `.env.development` and edit that ignored file.
If `APP_PORT` changes, the launcher automatically keeps the Studio proxy and
Viewer link on that same App origin.
Stop the App and Studio with `Ctrl+C`; the launcher terminates their complete
process trees on Windows so `tsx watch` or Vite cannot retain the development
ports. Their persistent development containers can be stopped later without
deleting their persistent data:

```powershell
npm run dev:stop
```

`docker compose up --build` remains the production-like local verification
path: it runs the whole stack behind Caddy at `studio.localhost` and
`viewer.localhost`.

`pnpm test:e2e` targets the dedicated disposable Studio and Viewer origins on
port 8081 by default. It accepts `STEADYMAG_E2E_BASE_URL` and
`STEADYMAG_E2E_VIEWER_BASE_URL` only when a different test stack is intended.
On a fresh local or `.localhost` disposable stack it bootstraps a one-run local
owner automatically. Its ignored generated credentials are reused for later
runs against that exact local target. If the target already has an owner and no
matching generated credentials exist, provide credentials only through the shell
environment, never a tracked file:

```powershell
$env:STEADYMAG_E2E_EMAIL = "owner@example.test"
$env:STEADYMAG_E2E_PASSWORD = "your-local-test-password"
pnpm test:e2e
```

For an intentionally empty non-local test target, require an explicit one-run
acknowledgement before the suite can bootstrap its first owner:

```powershell
$env:STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP = "true"
pnpm test:e2e
```

Do not use this acknowledgement for production or a shared workspace.

The suite creates a normal project for each scenario from the untouched seed and
creates published revisions, so run it only against disposable local development
data.
For a clean proof without touching the normal local stack, combine
[`compose.yaml`](compose.yaml) with [`compose.e2e.yaml`](compose.e2e.yaml) under
a different project name. It exposes the isolated Studio and Viewer at port
8081 and creates separate disposable PostgreSQL and SeaweedFS volumes:

```powershell
$env:PUBLIC_VIEWER_ORIGIN = "http://viewer.localhost:8081"
docker compose -p steadymag-e2e -f compose.yaml -f compose.e2e.yaml up -d --build
```

The first browser run bootstraps this fresh stack itself. The default browser
origins already point to port 8081, so run the suite directly:

```powershell
pnpm test:e2e
```

Remove only that temporary stack afterward with the same `-p` and `-f`
arguments followed by `down -v`; it does not target the normal local instance.
The 100-project library budget, baseline, and separate safe profiling stack are
described in [`developer-docs/performance-baseline.md`](developer-docs/performance-baseline.md).

## Canvas interaction contract

Canvas geometry is stored only as typed, unscaled document fields (`x`, `y`,
`width`, `height`, and `rotation`). The Studio resolves the selected layout and
renders it through the same `@steadymag/renderer` `ViewerPage` used by Preview
and the public Viewer; selection frames and handles are Studio-only overlay
elements and never enter a project document or published HTML. The Viewer CSS
is scoped to its `.sm-viewer` root when embedded in Studio, while the public
document adds its own page reset. Stored rotation is canonicalized to
`[0, 360)`.

Canvas work-area sizing is a pure geometry step: it unions the page box with
the axis-aligned visual bounds of every rotated widget before applying the
current zoom, then exposes horizontal and lower (but not upper) overflow to the
editor scroll range. It therefore remains deterministic and independent of
React or browser layout measurement; DOM measurement is used only for
auto-height text.

All local mutations run through one FIFO write boundary. A short burst of
completed inspector actions is queued in order and each command uses the latest
authoritative draft version returned by the previous write; it is never silently
dropped. Canvas commands retain the page and layout where the gesture began, so
a rapid gesture, inspector action, or surface switch cannot race a stale draft
version or write geometry into a newly selected layout.

The App validates every command at the HTTP boundary. A partial command must
include at least one actual editable field beyond its discriminator and routing
fields, so empty style or picture-content updates cannot enter the write queue.

Each pointer gesture snapshots the selected widget geometries, renders
transient movement locally, and submits one expected-version batch of
`set-geometry` commands only on a changed pointer-up. Pointer capture begins on
the handle, while stable window-level Pointer Event listeners complete the
active gesture so a selection render cannot drop move/up events. Escape or
`pointercancel` discards transient geometry without saving. A failed write
reloads the authoritative draft instead of retrying a stale gesture. Studio serializes local
draft-changing requests so a rapid click, keypress, or publish action cannot
send a second command against an outdated version. Those window-level handlers
resolve the live page, selection callback, and snap settings through refs, so a
page change cannot complete or constrain a gesture against an earlier render.
Desktop writes update base
geometry; Mobile writes remain sparse overrides.

Canvas selection is ephemeral Studio UI state, never document data. A plain
drag on blank Canvas workspace—even outside the page box—creates a marquee and
selects every widget whose rotated visual bounds overlap it, including edge
contact; Shift adds marquee results to the current selection. The page box is
only a layout guide and Canvas focus never adds a selection border to it.
Platform **Ctrl/Cmd+C** copies the selected Canvas widgets into a same-page,
same-layout object clipboard; **Ctrl/Cmd+V** duplicates them with a 24px
cascading offset and selects the new copies. A normal `text/plain` clipboard
paste instead creates and selects a new Text widget containing that text. The
Canvas leaves browser copy/paste untouched while an input or direct WYSIWYG
text surface owns focus, so ordinary text editing keeps native clipboard
behavior.
Shift-dragging one or many selected widgets locks their first
dominant axis for the entire gesture. Alt-drag duplicates the selected widgets;
Alt+Shift-drag performs the same duplicate along that locked axis. The duplicate
is previewed during the gesture, receives fresh client IDs and higher stack
positions, and is created plus positioned through one atomic command batch.
Backspace and Delete remove every selected widget through typed
`delete-widget` commands. Text editing fields and all other editable targets
retain their native deletion behavior. Multi-selections intentionally expose
move/copy/delete and keyboard nudge only; resize/rotation continue to require
one selected widget so their transform affordances stay unambiguous. Canvas
holds a local mutation guard while a delete batch is pending, so a repeated
Backspace/Delete press cannot enqueue a stale second deletion.

Contextual type settings are a compatible-selection operation: when every
selected widget has the same type, its visible style controls write the chosen
value to every selected widget through one expected-version command batch. That
includes Text typography, alignment, sizing, and its rotate/flip controls;
Shape fill, radius, and shape; and Picture fit/focal point. The primary widget
supplies the displayed current value. Text content, Picture source/alt text,
and generic x/y/size geometry remain single-widget operations because applying
those values blindly would overwrite authored content or collapse a layout.

The floating Widgets panel creates Text, Rectangle, and Ellipse widgets at the artboard centre with
a small deterministic cascade and a z-index above the existing page. Each
saved creation is selected and scrolled into view, so adding Text remains
visible even when the artboard is taller than the editor viewport. Its Image
action is labelled **Picture** and opens the workspace image tray; uploading does not create a Picture until
a ready asset is explicitly selected. Creation is persisted before the new
widget is selected. Client-authored page and widget IDs prefer browser
`crypto.randomUUID()` but fall back to a locally generated RFC 4122 v4 value in
contexts where that convenience method is unavailable, so an HTTP dev session
cannot make the creation controls fail. Text starts in Auto height: its stored
geometry owns placement and width, while Canvas, Preview, and the public Viewer
derive its visible height from the wrapped text. Its selection then has only
left/right width handles. Align can switch it to Fixed size, which restores
height handles, clips overflow at the stored height, and anchors text at the top
or bottom of the box. Selected Text uses a compact, vertically centered right-edge rail for
**Edit**, **Align**, and **Rotate**. Each action opens its matching local
popover rather than the generic widget inspector; Edit retains text-content and
semantic-tag access behind its text-edit action, Align controls the viewer text
alignment, and Rotate uses the compact Readymag-style degree field with working
quarter-turn, horizontal-flip, and vertical-flip actions. Reflections are typed
layout geometry, so they render consistently in Canvas, Preview, and the
published Viewer. Its centered degree field is wide enough for three-digit
angles, applies valid values on each input event, and supports a vertical
pointer drag with the standard north/south-resize cursor. Shape
controls edit rectangle/ellipse, fill, and corner radius. Shared
text and style values do not gain Mobile overrides in this increment—only
geometry does. Candidate/alignment snapping, arbitrary draggable guides,
groups and additional raise/lower z-order controls remain distinct future transform-layer
increments rather than hidden behavior in this foundation.

Browser regression coverage exercises shared Shape and Text settings across
marquee-selected compatible widgets, including Text rotation, so a later change
cannot silently fall back to updating only the primary selection.

**Selected-widget control continuity is a general editor rule.** Once any
widget's contextual settings are open, a click, drag, rotation, or resize on
that same widget or its selection frame continues the current edit and leaves
the settings open. Selecting a different widget, clicking blank Canvas, or
clicking unrelated editor chrome is an intentional context change and dismisses
the old controls. Canvas hit targets and selection frames carry stable widget
IDs specifically so future widget inspectors use this policy automatically.

The page-height diamond follows the same gesture discipline: hovering or
dragging reveals the current pixel height, and the readout can be clicked for
direct numeric entry. It remains available for a short cooldown after pointer
leave so the input is practical to reach. The compact borderless blue handle
sits above the lower edge; for a short, centered artboard its lower edge follows
the pointer one-to-one, then taller layouts use the normal scrollable-canvas
geometry. Holding it against the lower editor edge continuously grows the
layout and scrolls with the handle, so an author can extend a tall page in one
gesture. Dragging previews a transient layout height and sends one
layout-specific command on pointer-up; Escape or pointer cancellation restores
the authoritative height. The artboard boundary uses a neutral light-gray,
gently rounded outline that remains visible over light, dark, or media
backgrounds without a heavy halo. A short artboard remains centered; once it exceeds the
available editor height, it anchors exactly at the top of the scrollable canvas
so no off-page design area appears above it. The page background remains fixed
behind the full editor viewport while scrolling. **Width centered** writes
Desktop base width or the sparse Mobile width override. The color panel is an
in-editor HSV color picker rather than a browser-native color
popover: its hue rail has a high-contrast current-hue marker and it previews on
every pointer movement, then persists one command on release. Its compact
six-digit RGB hexadecimal value is an editable inline field, paired with a
draggable checkerboard transparency handle and 0–100 numeric field; values
below 100% persist as RGBA hexadecimal. Valid values preview as soon as they
are complete and commit on Enter or focus loss; invalid input and Escape restore
the persisted value. Picture settings
use the same preview-before-commit rule for image opacity over the retained
solid base colour.
Saved project colors use fixed nullable slots so that their large/compact palette
positions survive a reload, not an ephemeral picker-only order. The `+` action
adds the active HSV color, the four-circle trigger opens the palette once it has
a value, and the selected saved swatch can be removed. `set-project-color-library`
is a narrow validated command; it is deliberately separate from page background
commands so every future widget inspector can reuse the same palette.
The column/row guide projection is stored as durable page design intent but is
rendered only by Studio, so Preview and published output contain the composition
without editor chrome.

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

Text sizing is a stored, renderer-owned choice. New Text widgets start in
**Auto height**, where their height follows their content and the Canvas exposes
only west/east width handles. **Fixed size** preserves the authored geometry
height, clips overflowing text, exposes the normal height resize handles, and
can anchor the text at the top or bottom of that box. The shared Viewer renders
both modes, so Canvas, Preview, and a published page use the same layout rule.

Text content is edited directly on the Canvas: double-clicking a Text widget
temporarily turns that exact shared Viewer element into a plain-text editing
surface. It keeps the authored font, weight, size, line height, tracking, color,
alignment, wrapping, sizing mode, opacity, rotation, and reflections while the
author types. Blur commits one typed `set-text` command; Escape cancels. Rich
clipboard markup and browser bold/italic shortcuts are flattened or suppressed
because inline rich-text spans require a future explicit text-model decision,
but no existing widget-level style is discarded by direct editing. While active,
the entire authored text box has a native text cursor and receives direct clicks,
so the browser places the caret at the clicked position rather than treating it
as a Canvas-selection action.

## Self-hosted media assets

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

Background images and slideshow frames reuse the same normalized image
versions. Background video accepts one MP4 up to 25 MB, verifies an ISO base
media `ftyp` signature from the bytes, stores the immutable source under its
workspace asset-version prefix, and serves it only from authenticated draft or
published-revision-authorized routes. Video is emitted muted, looping,
autoplaying, and inline with `cover`/`contain`; the App does not transcode it, so
authors must supply a browser-compatible MP4. A production transcoding/poster
worker remains a later media milestone rather than hidden synchronous work.

## Database migrations

The App runs checked-in Drizzle migrations before it starts. Applied migration
files are immutable: add a new numbered SQL file and journal entry for every
schema change. Project slugs are globally unique because public routes resolve
as `/p/{project-slug}`, independent of workspace ownership.

## Persistence and recovery

PostgreSQL stores workspace metadata, project drafts, immutable revisions, and
asset catalogues; the configured S3-compatible store holds normalized image and MP4
objects. Neither a same-VM PostgreSQL volume nor the same-VM media volume is a
backup. Before production, schedule encrypted PostgreSQL and object-store
backups outside the VM and regularly restore them into a clean instance.

The App verifies the configured bucket before it starts and creates it only
when S3 reports it is missing. An access, region, endpoint, or credential error
is surfaced instead of being misclassified as a missing bucket. The asset
catalogue indexes the workspace tray and public revision-reference lookup for
the intended moderate per-workspace project volume.
