# SteadyMag: an open-source, self-hosted Readymag-compatible builder

## 1. Product definition

SteadyMag should be a self-hostable visual website editor for designers.  A user
creates a **project**, adds an ordered set of **pages**, and composes every page
from free-positioned **widgets** on a fixed design canvas.  They can make
independent desktop, tablet, and mobile arrangements; preview the resulting
site; and publish it to a platform URL or their own domain.

**The governing product principle:** SteadyMag succeeds only if a designer can
make an unmistakably art-directed, typography-led, interaction-rich site without
fighting a card/section/template system or writing code.  Publishing, teams,
forms, and integrations are valuable, but they do not substitute for design
freedom.  The first release must support sophisticated type, precise composition
and fluid motion; otherwise it is a conventional site builder with a different
canvas.

This is intentionally closer to a visual art-direction tool than to a
section-based site builder.  The interaction contract to preserve is:

* Position, overlap, stacking order, pixel measurements, rotation, fixed/sticky
  placement, and deliberate white space are all first-class.
* A widget is one semantic/content object across viewports.  Its content (for
  example, text, image source, video, or form fields) is shared by default;
  its geometry and most visual attributes can be overridden per viewport.
* A project is a small publishing system: it has pages, URLs, page hierarchy,
  viewer/navigation behavior, metadata, privacy, assets, collaborators, and a
  publishable revision.  It is not merely one canvas.
* The editor and public viewer use the same deterministic rendering engine, so
  preview must faithfully show published behavior.

### 1.1 What "design freedom" means in implementation terms

This must be treated as acceptance criteria, not product language:

* **No enforced sections, rows, columns, cards, or responsive template
  hierarchy.** They may exist as optional helpers, blocks, or starter assets,
  but any widget may be placed, overlapped, clipped, rotated, scaled, layered,
  and animated independently at an exact coordinate.
* **Typography is a primary design tool.** A designer can choose exact
  family/weight/style from an administrator-approved, free-to-use font
  catalogue that is imported and locally served; they can set a precise type
  scale, kerning/letter spacing, line height, alignment, columns, styles, inline
  link states, color, outline/shadow, and semantic heading role without leaving
  the canvas.  The font pipeline must not turn every project into a small choice
  of generic web-safe fonts or depend on third-party visitor requests.
* **Motion is compositional, not a preset-only flourish.** P0 must expose
  editable transform values, ordered steps, timing, delay, cubic-Bezier easing,
  and direct load/click/hover/viewport triggers.  The mature P1 system adds
  loop/reverse behavior, scroll progress, and cross-widget triggers.  A designer
  must be able to choreograph a page, not merely select "fade in" on a card.
* **Visual controls are continuously tunable.** Gradients, blur, opacity,
  border/radius, shadows, custom cursors, image crops, blend/stacking policy,
  fixed layers, page transitions, lightboxes, and draggable objects are direct
  canvas controls with an inspector value—not plugins or code-only escape hatches.
* **Responsive design preserves art direction.** Manual per-device composition,
  selective hiding/duplication, and desktop Scale Layout are first-class.  An
  auto-layout command may offer a useful first pass, but it may never replace
  the ability to compose every breakpoint independently.
* **The public result remains fast and real web content.** The design system
  must render semantic DOM, selectable/searchable text, responsive media, and
  GPU-friendly CSS/WAAPI transforms—never a screenshot, giant canvas, or an
  animation runtime that causes the design to stutter on ordinary hardware.

Every milestone review should include a small editorial/portfolio reference
composition with custom type, overlapping layers, a non-rectangular visual
rhythm, responsive art direction, and timed interactions.  If it cannot be
built without a custom-code widget, the milestone has not met the product goal.

One deliberate difference from conventional responsive site builders must be
made explicit: Readymag supports both **separate device layouts** and
**Scale Layout**.  Scale Layout proportionally scales the desktop composition
to the available desktop width; it is not CSS reflow and it does not apply to
tablet/mobile layouts.  SteadyMag must offer this as an opt-in, bounded
compatibility mode while making normal responsive authoring and accessible
output the preferred default.  Treating it as ordinary `max-width` CSS would
make many imported or carefully art-directed compositions look wrong.

Do not copy Readymag branding, templates, copy, hosted service, proprietary
assets, or source code.  The goal is behavioral compatibility for work users
expect from the product, with an open project format and self-hosted ownership.

## 2. Evidence-based feature map

Readymag's current public material describes a widget-based editor, selectable
desktop/tablet/mobile layouts, pages with nested URLs, editor layers and blocks,
preview/viewer controls, collaboration modes/comments, forms, code injection,
custom domains, analytics, exports, and an e-commerce integration surface.
The public editor/widget catalog is: Text, Picture, Slideshow, Video, Music,
Shape & Icon, Button, Hotspot, Google Maps, Form, Lottie, Shots, and Links.

Important behavior worth explicitly retaining rather than approximating away:

* Desktop is the baseline layout; tablet and mobile are optional layouts.  The
  nearest configured layout is selected at runtime.  Content stays synchronized
  across layouts, while geometry and selected visual properties may differ.
* Pages can be independent, linked/navigated with arrows, or stacked vertically.
  A project menu, page counter, sharing controls, navigation arrows, and a
  slide-in page transition are viewer settings rather than canvas widgets.
* Widgets can be grouped, locked, hidden, reordered in layers, selected in
  batches, and made full-width/full-height, screen-fixed, edge-sticky, global
  across pages, or above the page transition layer.
* Animation is a multi-step state sequence with load, click/tap, hover/hold,
  and scroll triggers.  It combines move, opacity, rotate, and scale, including
  delays, easing, looping, "once per user", and cross-widget triggers.
* Readymag uses an intentionally coarser real-time collaboration model than a
  document editor: collaborators can be layout-unlocked or layout-locked, and
  only one person may edit an individual page at a time.  SteadyMag retains the
  useful layout-locked content role, but does **not** mirror page locks or
  presence in this deployment profile: version-checked saves and visible
  conflicts are sufficient when simultaneous editing is explicitly out of scope.

### 2.1 Compatibility seams that must not be conflated

The words below sound similar but describe different product behavior.  Keep
them as separate user concepts and separate document fields:

| Reference behavior | What it actually means | SteadyMag implementation boundary |
| --- | --- | --- |
| Group | A transform/selection parent for widgets on a canvas. | Widget subtree with local transforms; it is not a reusable component. |
| Block | A temporary page-band editing mode that divides vertically separated content with spacers; blocks can be resized/duplicated. | Derived page regions plus persisted spacer geometry; it must not change the widget tree merely by being enabled. |
| Page template | A saved page inserted as an independent copy, optionally including global-page widgets. | Versioned page-document snapshot with asset/style dependency remapping. |
| Project template | A published project that others can preview/copy.  Each copy is independent. | Project snapshot/fork with attribution and licensing metadata, never a live linked clone. |
| On all pages / Above pages | A widget is globally present, optionally floating above navigation/page transitions. | Project-level widget instance with per-page visibility masks and a dedicated viewer render layer. |
| Scale Layout | Desktop canvas scales as a composition within a configurable upper bound. | Renderer-level coordinate transform for desktop only, not a breakpoint/layout override. |
| Device layout | Tablet/mobile overrides share widget content but may alter geometry/style/visibility. | Sparse per-layout override records with field-level inheritance. |

The inspector must expose which one a user is editing.  No action should make a
local copy, disconnect a global widget, flatten a group, or reset a device
override without a visible confirmation and reversible history entry.

This plan treats self-hosting, data portability, security, and accessibility as
product requirements, even where the reference service is tied to paid plans.

## 3. Architectural invariants to settle before UI work

These are foundations, not optional technical cleanup.  Every feature below
depends on them.

### 3.1 Project document model and public schema

Store projects as versioned, JSON-serializable documents.  A minimal shape is:

```text
Project
  id, workspaceId, name, cover, settings, viewerSettings, publishedRevisionId
  lifecycle { active | trashed | archived }, scaleLayout, domains[], publishTargets[]
  pages[] (ordered tree)
    id, title, slug, parentId, metadata, pageSettings
    layouts { desktop, tablet?, mobile? }  // sparse overrides, not copied documents
      canvas { width, heightMode, minHeight, grid, guides, background }
      widgetOverrides { widgetId -> layout-specific visual/geometry values }
    widgets[]                         // page-local widgets
      id, type, parentGroupId?, sharedContent, sharedBehavior, baseStyle
      visibility rules, breakpoint availability, metadata
  globalWidgets[], blocks/spacers, pageTemplates, assets, styleTokens,
  comments, revisions, publishRecords, redirects
```

Use stable UUIDs, schema migrations, an explicit `schemaVersion`, and a public
JSON Schema.  A renderer must tolerate unknown widget fields/types (show a safe
placeholder) so newer projects never silently lose data in an older deployment.
Keep shared properties and layout overrides separate; copying a mobile layout
must not duplicate, or later desynchronize, the widget's shared content.  Model
each override at a field path (for example `geometry.x` or `style.fontSize`),
not as a whole-widget replacement, otherwise changing one mobile property would
silently freeze every future desktop change.  Persist a layout-specific
visibility override so a purposeful mobile-only duplicate is possible.

Store editor UI state (selection, zoom, open panels) outside the project
document.  Store durable design intent (named groups, guides, block spacers,
style tokens, per-layout overrides) inside it.  This prevents an autosave or
collaboration event from publishing somebody's temporary editor state.

### 3.2 Renderer contract

Build one rendering package used by both editor preview and public delivery.
It resolves (a) selected device layout, (b) inherited/base values, (c)
layout-specific overrides, (d) global-page widgets, (e) z-order, (f) visibility,
and (g) animation/interactions.  Rendering must be deterministic from a project
revision and URL/device context, with no editor-only state embedded in output.

Prefer DOM/CSS/WAAPI for normal widgets and animations.  Do not render the site
as a single canvas: it would break selectable text, links, SEO, keyboard use,
media controls, responsive layout, and semantic exports.  Use canvas only for
editor overlays such as guides and selection rectangles if it improves speed.

The renderer needs two coordinate paths.  The normal path renders the selected
layout at its authored design width.  The optional desktop Scale Layout path
calculates a uniform scale from actual viewport width to the desktop reference
width, clamps it to a stored maximum design width, and applies it to the
composition, hit testing, fixed positioning, viewer controls, and animation
coordinates consistently.  It must never apply this transform to tablet/mobile
layouts, and it must offer a browser-zoom/accessibility warning rather than
pretend device zoom is fully predictable.

### 3.3 Safety boundaries

Separate the trusted editor application, public site renderer, asset service,
and user-supplied code/embed sandbox.  Uploaded files need type/size validation,
virus scanning hook points, content-addressed storage, private originals, and
derivative generation.  HTML/JS embeds must never execute in the editor's
origin; isolate them in a sandboxed iframe with a minimal allow-list and clear
their lifecycle on page/visibility changes when configured.  Project CSS must
be scoped to a public-render root unless an administrator explicitly enables a
less restrictive compatibility mode.

### 3.4 Self-hosted operational baseline

The chosen deployment profile is **one isolated instance per client**.  It needs
to support roughly 100 projects in a workspace, moderate public traffic, and
media stored on the same VM.  Do not introduce SaaS multi-tenancy, a shared
control plane, CRDT infrastructure, Redis, or a microservice mesh for this
profile.

Ship a production-ready Docker Compose deployment with persistent named/host
volumes, an environment reference, migrations, backup/restore procedures,
health/readiness endpoints, structured logs, and administrator bootstrap.  A
same-VM media volume is not a backup: schedule encrypted PostgreSQL dumps and
object-storage replication to an operator-controlled location outside that VM,
then test restoration into a clean Compose instance.  It must run these
services:

* **Caddy** for TLS, controlled custom-domain onboarding, and host/path routing;
* **App** for authenticated editing/control-plane requests and public
  host/path-to-published-revision resolution;
* **Worker** for non-blocking media derivatives, exports, cache warming, and
  cleanup jobs;
* **PostgreSQL** for all durable relational and document metadata; and
* **SeaweedFS in single-node S3 mode** on the same VM for private originals and
  public derivatives.

Media access goes through an S3-compatible storage interface from the start;
SeaweedFS is the default Compose implementation because it is Apache-2.0,
supports S3, and has a scale-out path.  The application must also accept another
operator-managed S3-compatible endpoint.  Do not make MinIO or any proprietary
cloud account a hard prerequisite.  Keep application services stateless outside
of PostgreSQL and object storage so the later Kubernetes move is a deployment
change, not an application rewrite: use an Ingress in place of Caddy, external
or StatefulSet PostgreSQL/object storage, and one migration Job.

### 3.5 Selected v1 technology stack and runtime boundaries

This is a **chosen v1 stack**, not an interchangeable library list.  Revisit it
only if a proof-of-concept fails the P0 design gate or a client constraint makes
it impossible.

| Concern | Selected technology / boundary | Reason for this deployment profile |
| --- | --- | --- |
| Language/build | TypeScript on the current Node.js LTS; `pnpm` workspaces | One language across editor, renderer, API and worker; broad Docker/native-media ecosystem. |
| Studio | React + Vite; DOM/CSS artboard; React session/history state | The editor is a complex client application, not a server-rendered marketing site. DOM/CSS preserves the browser behaviors designers are authoring. Zustand remains a future option only if measured subscription pressure justifies it. |
| Text | Bounded v5 text: plain text plus inline colour ranges | This is the implemented model. A small ProseMirror schema is conditional future work, requiring an approved rich-text need and versioned migration before installation. |
| Shared rendering | Presentation-only React renderer used by Canvas, Studio Preview, and public Viewer; content-hashed Viewer runtime for browser Scale Layout | Eliminates preview/published drift while keeping editable DOM and Studio interaction outside the renderer. |
| API | Fastify + TypeBox/JSON Schema | Typed, schema-validated HTTP APIs and a small extensible Node service. |
| Persistence | PostgreSQL + Drizzle migrations; JSONB project document plus relational metadata | PostgreSQL is available, gives durable revision/domain/form metadata, and avoids a second document database. |
| Asynchronous work | Separate Node worker using pg-boss | PostgreSQL-backed reliable jobs for media, export, and maintenance work; publishing itself is a short database transaction, so no queue is required to make a revision live. |
| Media | S3 storage adapter; SeaweedFS single-node default | Keeps media on the client VM now while retaining an S3/Kubernetes migration path. |
| Public delivery | Caddy → Fastify public routes; immutable published revisions and cacheable asset URLs | Published sites stay on the same VM, resolve custom domains safely, and never expose drafts. |
| Motion | Native CSS and Web Animations API (WAAPI), plus a typed scroll controller | Smooth compositor-friendly motion without a proprietary animation runtime or scroll-event layout loops. |
| Validation/testing | Vitest for document/renderer contracts; Playwright for editor gestures, visual regression, publish and viewer paths | The greatest risks are fidelity and interaction regressions, not CRUD endpoints. |

**Repository shape:** use one monorepo with `apps/studio`, `apps/app`, and
`apps/worker`, plus packages for `document-model`, `renderer`,
`editor-commands`, `widget-contracts`, and `test-fixtures`.  Add `plugin-sdk`
only if the P1.10 evidence gate is met.
The App uses separate browser origins and host-only cookies for Studio/API versus
public Viewer routes even though they share a process.  The Viewer receives only
an immutable published revision; it does not load draft documents or editor
code.  In P0, publishing snapshots the validated document, its asset manifest,
and its metadata, then atomically moves `publishedRevisionId`; the public route
server-renders that revision with the shared renderer.  Do **not** add a static
site compiler to P0.  P2 static export can compile the same immutable revision
without changing the document model.

**Editing and authorization model:** there is no real-time multi-user editing in
v1.  Autosave command batches carry an expected document revision; PostgreSQL
accepts them atomically or returns a visible conflict/reload path.  P0 needs
local accounts, Argon2id password hashes, secure HTTP-only sessions, and a
single workspace owner; invitations and role-specific editing arrive with P1
content-editing.  OIDC/SAML is P2; do not deploy an identity server or add
CRDT/WebSocket infrastructure prematurely.

**Font, code, and plugin boundary:** P0 fonts come only from an
administrator-approved catalogue of free-to-use providers such as Google Fonts.
At import time, download permitted WOFF2 files, record provider/license metadata,
store them in S3, and serve them from the client domain—never request fonts from
a third party at visitor runtime.  Do not accept arbitrary commercial/proprietary
font uploads in v1.  Owner-enabled project JavaScript and embeds execute only in
an isolated Viewer origin (including an owner-only Viewer preview), never in
the Studio/API origin.  Start plugins as client-side widgets/editor panels in a
sandboxed iframe with a capability manifest; defer server-side plugin execution
until a separate security design exists.

### 3.6 Scope-control rules

P0 is a design-and-publish proof, not a checklist for reference parity.  A P0
feature must directly enable the design-gate demo or make its self-hosted publish
path safe and recoverable.  Everything else stays at its stated phase.  Promote
a later feature only with a concrete client workflow, an updated document-model
contract, a threat-model review when it executes third-party code or handles
data, and an automated acceptance test.  This rule protects the freeform design
core from being delayed by collaboration, marketplace, or infrastructure work.

References: [Fastify](https://github.com/fastify/fastify),
[Drizzle PostgreSQL migrations](https://orm.drizzle.team/docs/get-started/postgresql-new),
[pg-boss](https://pgboss.io/), [SeaweedFS](https://github.com/seaweedfs/seaweedfs),
[ProseMirror](https://github.com/prosemirror/prosemirror).

## 4. Implementation order

The stages are ordered by dependency and user value.  Finish the exit criteria
of a stage before growing its surface area; it is better to have a small builder
that publishes accurately than a broad widget list with an unreliable document
model.

## P0 — viable visual publishing core

### P0.1 Instance, identity, and workspace ownership

Provide a self-hosted instance with local accounts, password reset, secure
sessions, and at least one workspace per user.  A workspace owns projects,
assets, and domains; an owner can transfer ownership and export all workspace
data.  Add administrator controls for registrations, storage quotas, allowed
embeds, instance branding, and audit-log retention.  P0 does not need team
invites or granular workspace roles; those belong with P1 content editing.
Each instance belongs to one client: model workspace ownership inside that
client boundary, but do not build cross-client tenancy, billing, or a shared
operator control plane.  Use secure HTTP-only sessions and Argon2id password
hashing in P0; OIDC/SAML belongs to P2 rather than forcing an identity service
into every initial Docker deployment.

**Done when:** a fresh Compose deployment can create an admin and a user, create
a workspace, persist a project and asset, restart all services, and recover the
same data from a documented backup.

### P0.2 Project dashboard and lifecycle

Create, rename, duplicate, archive, restore, soft-delete, and permanently delete
projects.  The dashboard needs thumbnails, modified/published timestamps,
search, and a clearly separate draft versus published state.  Deleted items move
to a trash area, can be restored with their route/domain relationships intact
for a configured retention period, and require an explicit irreversible deletion
action.  Include one level of **collections** as lightweight project folders:
the root add menu creates either a project or collection, selecting a collection
filters its projects, and a project can move into or out of one collection.
Do not add nested folders or a generic tree. Breadcrumb hierarchies and bulk
operations can wait until the stated roughly-100-project volume demonstrates a
need.

Start projects from blank or a local starter template.  Project duplication must
copy document data and referenced assets without sharing mutable page/widget
IDs.  Workspace transfer/fork is P2 client-handoff work: it needs a recipient
acceptance flow, license/secret checks, and an explicit domain-detachment plan.

**Compatibility details:** preserve a project cover/thumbnail, independent
projects under one account/workspace, and page/project-level settings.  Do not
make publish immediately overwrite the only editable copy: publish a named,
immutable revision and keep the draft editable.  A user should be able to turn a
project into a copyable template later; it must remain an ordinary project when
template mode is switched off.

### P0.3 Pages, routes, and project navigation model

Implement ordered pages with create, duplicate, delete, drag reorder, title,
slug, parent page, hidden/draft state, and per-page metadata.  Derive routes
from parent/slug relationships, validate collisions and reserved paths, and
redirect only when the owner elects to retain old slugs.  A page menu should be
manageable from the editor without leaving the canvas.  Use stable page IDs for
internal links so a Jump-to-Page link survives title/slug/order changes; resolve
the link to the current published route at render time.

The public viewer must initially support independent pages linked by widgets and
a configurable project menu.  Make the navigation strategy a project/viewer
setting from the start so vertical page stacking, next/previous arrows, page
counter, and transition effects can be added without rewriting routing.  Page
deletion must report inbound links, anchors, global navigation targets, and SEO
routes before allowing the destructive action; offer retarget, disable, or keep
redirect choices.

**Done when:** an editor can make a parent and child page, assign readable URLs,
reorder them, link between them, and publish a stable route tree.

**Implemented slice (2026-08-24; P0.3 is not complete):** The document model,
command API, and Pages panel now cover the independent-page lifecycle: append a
blank page, edit a non-empty title and collision-free lowercase slug, duplicate
the current page directly after its source with fresh page/widget IDs, reorder
the complete set by drag/drop, and delete every page except the last one. The
operation is server-validated and versioned with the ordinary draft command
queue, rather than held in Studio UI state. The panel exposes the title and
custom URL as real inline fields and keeps the selected page by stable ID after
reorder. Nested routes/parents, hidden/draft visibility, internal page-link
targets, inbound-link repair before deletion, redirects, and viewer navigation
remain required before this P0.3 milestone can be called complete.

### P0.4 Absolute-position canvas editor

Deliver the essential visual-editor loop: page selection; a pannable workspace
presented at an actual 100% scale around a bounded design canvas; direct select; multi-select;
marquee select; drag; resize handles; rotate; keyboard nudge; copy/paste;
duplicate; undo/redo; delete; lock; hide; and bring forward/send backward.
Expose x/y/width/height/rotation/opacity and z-index as precise editable values,
not merely pointer gestures.  The visible selection frame should be an editor
overlay, never a persisted widget.

Support a canvas grid, arbitrary guides, snapping to grid/guides/canvas edges
and nearby widget edges/centers, plus temporary snap suppression.  Persist the
grid and guides per layout.  Ship standard, discoverable editing shortcuts
first: undo/redo, group, duplicate, delete, stack ordering, keyboard nudge, and
numeric movement/resizing.  Add Readymag-specific single-key shortcuts only
after they pass an accessibility and browser-shortcut audit; the canvas must not
depend on memorizing an idiosyncratic keyboard grammar.

There is no real-time canvas protocol in P0.  Debounced autosave sends typed
command batches with the expected document revision; the server commits the
batch atomically or returns a visible conflict/reload path.  Keep uncommitted
selection, drag, zoom, and panel state local to the browser.  Do not add Yjs,
CRDTs, WebSockets, Redis, or hidden last-write-wins behavior to solve a problem
the chosen deployment profile does not have.

**Done when:** a user can reproduce a small editorial composition of overlapping
text, pictures, and buttons entirely with mouse and keyboard, then undo/redo
all operations without corrupted layout or selection state.

### P0.5 Layers, groups, and reusable placement rules

Provide a named layers panel ordered exactly as the viewer paints widgets.
Widgets can be renamed, selected, locked, hidden, grouped/ungrouped, and moved
by drag/drop in that panel.  A group is an editor/transform parent: moving,
rotating, aligning, locking, shadowing, and animating a group affects its
members while still allowing deliberate drilling into an individual member.

P0 exposes normal absolute placement and screen-fixed placement to an
edge/corner/center; that is enough for art-directed composition and fixed
navigation.  Keep the placement model extensible, but do not implement the
remaining semantics merely because the reference offers them.  P1 adds
page-edge sticky, full-width, full-page-height, global-on-all-pages, and
global-above-pages, including per-page visibility overrides and stable shared
IDs.

### P0.6 Assets and core widgets

Build an asset library with uploads, references/usage count, replace-in-place,
alt text, focal point, original/download policy, and safe deletion that reports
every project using the asset.  Generate responsive image derivatives
server-side.  Video ingest, transcoding, and poster generation belong to P1.
Maintain deterministic asset URLs per published revision or cache them with
explicit invalidation.

Start with these widgets:

* **Text** — rich text editing; selectable semantic text in the viewer; font
  family/weight/style/size/line height/letter spacing; color; paragraph
  alignment; inline links; lists; bold/italic/underline; text background;
  auto-height versus fixed box; text overflow policy; accessible heading and
  language roles.  The first release must include an administrator-managed
  catalogue of free-to-use providers (starting with Google Fonts), with each
  selected WOFF2 file imported, stored, subsetted where appropriate, and served
  locally from the client's own object storage.  Record provider/license
  metadata and reliable fallback stacks; do not permit arbitrary commercial or
  proprietary font uploads in v1.  Text styles should be named reusable
  presets, with project scope first and optional workspace-global scope later; a
  web-safe-only font picker is not P0-complete.
* **Picture** — image/SVG source, crop/focal point, object fit, opacity, corner
  radius, border, alt/decorative designation, click target, and a future-ready
  lightbox setting.  Preserve SVG vector output and sanitize it on upload.
* **Shape/Icon** — rectangle, ellipse, line, and a controlled SVG/icon library
  with fill, stroke, radius, gradients, shadow, and accessibility treatment.
* **Button/Link** — semantic `<a>` or `<button>` output, label, normal/hover/
  focus/active styles, and a central typed link picker (external URL, email,
  phone, stable page ID, same-page anchor, scroll-top, back).  Include a
  new-tab policy and validate unsafe URL schemes.  Text widgets need the same
  picker for both inline spans and whole-widget links.  Named link styles must
  have regular, hover, and `current route` states so a global navigation widget
  can visibly mark the active page.
* **Embed** — a deliberately restricted iframe/widget for maps and third-party
  embeds, with explicit sizing, title, loading policy, consent annotation, and
  sandbox permissions.  This is the safe initial replacement for arbitrary
  code injection.
* **Owner-approved custom code** — versioned project `<head>`, body-end, and
  scoped-CSS slots plus approved public JavaScript assets.  Execute it only in
  the published Viewer, never in the Studio/API origin; make owner enablement,
  CSP, allowed origins, and revision history mandatory.  P2 expands this into
  managed integration adapters; it must not become an unrestricted server-code
  escape hatch.

All widgets need common properties: name, geometry, rotation, opacity,
visibility, positioning mode, link, cursor, shadow, animation hooks, and a
per-layout override marker.  Add widget-type capability metadata so the editor
does not offer impossible controls (for example, a link inside a media player).

### P0.7 Art-direction styling and visual fidelity

Add color swatches/tokens, opacity, gradients, blur/shadow, borders, radius,
blend-mode policy, and per-page/layout background colors/images.  Project and
workspace tokens are references rather than copied colors: changing a token
offers a preview and updates all consumers atomically.  Add CSS custom
properties to generated output for easy inspection and a foundation for later
custom CSS.  Controls must retain exact authored values and offer direct
manipulation where useful (for example image crop/focal point and gradient stop
editing),
not normalize a composition into generic spacing/radius presets.

Implement the high-frequency visual controls before low-frequency business
features: background image/video/color, image fit/crop, SVG preservation,
opacity, stacked shadows, strokes, radius, gradients, blend modes when safely
supported, transform origin, clipping/overflow, and per-widget/custom project
cursors. The background-color control must preview continuously while the
designer drags its HSV color field or hue rail, visibly mark the
current hue on that rail, and commit a single durable value when the gesture
ends. An image background must preserve its selected solid colour beneath the
image and expose image opacity as a distinct direct control. Provide
hover/focus/current visual states and a fast eyedropper/color picker. These
settings are the designer's palette; hiding them behind code or plan upgrades
would break the core promise.

### P0.8 Responsive art direction and core motion

P0 includes Desktop, Tablet, and Mobile canvases, even though later milestones
add sophisticated auto-arrangement tools.  A designer must be able to manually
compose, hide, duplicate, resize, and restack every widget per layout, while
shared text/media content remains synchronized.  The renderer selects the
nearest enabled layout and the editor makes inheritance versus override obvious.
This is necessary to make an editorial desktop composition intentionally differ
from its phone version instead of merely shrinking it.

P0 also includes an editable motion system, not only canned animation presets.
For a widget or selected group, a designer can create an ordered sequence of
move, opacity, rotate, and scale steps; edit start/end values, duration, delay,
cubic-Bezier easing, and transform origin; and preview it on page load,
click/tap, hover/hold, or entering the viewport.  Support custom cursors and
custom hover/pointer states in P0.  Defer scroll-progress scrubbing, trigger
graphs, looping/reversing controls, lightboxes, draggable widgets, and page
transitions to P1, where they can be tested as interaction systems rather than
bolted onto the first viewer.  Every motion path needs a
`prefers-reduced-motion` fallback and CSS/WAAPI GPU-compositable output; no P0
animation may rely on a scroll event loop that forces layout on every frame.

**P0 design gate:** from a blank project, a designer can build a non-grid
landing/editorial page using an approved, locally served open-source display
font, overlapping/cropped media, custom type hierarchy, fixed navigation, a
deliberately different mobile composition, custom hover/pointer behavior, and a
multi-step click or viewport-entry animation—without code.  It must remain
smooth in the production viewer.

### P0.9 Preview, public viewer, and first publish

Preview uses the public renderer, not an editor approximation, with explicit
desktop/tablet/mobile viewport choices.  It needs a visible draft/published
indicator, a route picker, link navigation, and a return-to-edit action.

Publish validates and snapshots the document, referenced asset manifest, and
metadata into an immutable revision, then atomically updates
`publishedRevisionId`; the public route resolves host + path only against that
published revision.  The App server-renders it with the shared renderer.  A
best-effort Worker job may warm derivatives or invalidate caches, but it can
never delay or decide whether a revision becomes live.  Public rendering must
be cacheable but purge on publish/unpublish; a publish log records actor, time,
revision, URL, and result.  The viewer needs document title/description,
favicon, canonical URL, Open Graph image, robots choice, and a basic sitemap
generated from publishable pages.  Server-render the initial HTML so text and
metadata are crawlable without executing the editor app; P2 static export
compiles this same immutable revision.

Republish is explicit.  While a draft differs from its live revision, show the
revision/field state and offer **restore draft to last published** only after a
confirmation that names the discarded draft changes.  This action replaces the
draft from the immutable published revision; it never mutates the live revision.
Unpublish must stop public routes while retaining the draft, assets, history,
and reusable templates.  Provide direct preview/share links without leaking
private drafts into search indexes.

**P0 exit demo:** deploy locally; create a three-page, strongly art-directed
portfolio from blank with an approved locally served display font,
overlapping/cropped images, fixed global navigation, a custom cursor, and
multi-step interactions.  Make a purposefully different mobile composition;
publish it; view it on a second device; edit the draft; and publish a new
revision without breaking the old public asset URLs or degrading animation
smoothness.

## P1 — advanced design workflow and editorial interaction

### P1.1 Device layouts, Scale Layout, and arrangement acceleration

P0 already provides manual Desktop, Tablet, and Mobile art direction.  This
milestone hardens the model with defaults of 1024px, 768px, and 320px; documented
nearest-layout and orientation selection; individual field-level reset; desktop
ghost/keyhole comparison; and safe migration of old projects.  The mobile/tablet
layout starts from the desktop widget graph but stores only sparse overrides. The
public renderer must select the nearest enabled design layout rather than
interpolate arbitrary breakpoints, because that is a defining Readymag behavior.

Add the separate Desktop **Scale Layout** control: on/off, authored desktop
reference width, and `limit scale at` upper bound.  When enabled, scale every
desktop visual coordinate as one composition as the visitor's width changes;
when disabled, retain the authored width and clearly display the viable frame in
the editor.  It must not be inherited by mobile/tablet layouts or mutate their
coordinates.  Preview needs a scale-factor readout and test cases at the lower
and upper clamp boundaries.  Document this feature's art-direction trade-offs
(browser zoom, pointer coordinate conversion, embeds, and oversized text) and
surface an accessibility warning, rather than hiding it behind responsive CSS.

Provide three arrangement commands for a selection or page: **desktop layout**
(copy baseline geometry), **fit to mobile** (scale/fit placement to the mobile
frame), and **single column** (ordered flow with configurable margins, gaps, and
option to preserve groups).  Fixed widgets must remain exempt from automatic
single-column rearrangement.  A keyhole/ghost comparison mode shows desktop
placement while editing a smaller layout.  The inspector must label each
property as inherited, overridden, or content-shared so users know exactly what
will propagate.

### P1.2 Layout controls and advanced positioning

Add the advanced placement modes deliberately deferred from P0: page-edge sticky,
full-width, full-page-height, global-on-all-pages, and global-above-pages.
Define their viewer semantics before exposing them: screen-fixed elements remain
in the viewport while that page scrolls; page-edge elements pin to page
top/bottom or screen side as configured; full-width/height fill their chosen
bounds; global items are rendered once across route changes; above-pages items
float above stacked/transitioned pages.  Implement page min-height,
content-driven height, explicit height, overflow policy, and vertical scroll.

Add alignment/distribution, equal sizing, flip, multiple-object property
editing, mixed-value state, and precise nudge/resize shortcuts.  Group editing
must apply shared attributes to same-type widgets while retaining a safe mixed
state for conflicting values.

### P1.3 Typography depth and design-system workflow

Build on P0's approved open-font pipeline with managed provider collections,
per-family provider/license metadata, variable-font axis controls where the font
supports them, font preloading/subsetting diagnostics, and a visible
fallback-preview mode.  Typography must stay a direct design control as the
library grows: finding a font or editing a style cannot require an administrator
to change application code.

Extend text with columns, RTL direction, upper/lower/title transform, strike,
overline, outline, superscript/subscript, ligatures/OpenType features, list
styles, baseline shift, non-breaking spaces, hyphen handling, selection color,
and per-widget text shadows.  Support named text and list styles at project and
workspace scope.  Preserve semantic HTML and WCAG-compliant focus/contrast
warnings even for highly art-directed text.

### P1.4 Complete media/widget family

Add these distinct widget contracts rather than treating all media as images:

* **Slideshow/gallery:** ordered slides, independent crop and alt text, controls
  and keyboard navigation, autoplay/loop, multiple visual transitions, optional
  thumbnail controls, and link per slide.  It is a stateful viewer widget with
  an accessible fallback, not a stack of pictures.
* **Video:** uploaded MP4/WebM plus public YouTube/Vimeo URLs; poster, autoplay,
  loop, mute, controls, custom controls placement/style where self-hosted,
  click/hover/other-widget play-pause triggers, and responsive player settings.
  Respect browser autoplay restrictions and captions/tracks.
* **Audio/Music:** uploaded/remote audio, cover, play/pause, playlist/basic
  controls, loop/autoplay rules, and an accessible no-autoplay default.
* **Lottie:** `.lottie`/JSON upload or allowed remote source, frame range/crop,
  forward/reverse direction, speed, loop/count, poster/error state, and static
  accessible fallback.  Provide load, scroll-range, hover/hold, click/tap, and
  cursor/press-and-drag playback contracts as widget-specific state machines;
  do not try to force every Lottie behavior through the generic transform
  animation system.
* **Map:** provider-agnostic map widget rendered through a privacy-conscious
  embed/provider adapter; address/coordinates, zoom, marker, consent/lazy load,
  and a text alternative.  Do not hard-wire commercial Google Maps credentials.
* **Hotspot:** an invisible or styled target that can open a page/URL, lightbox,
  overlay, tooltip, or animation trigger.  It makes image-based interactive
  storytelling possible without contaminating the picture widget.
* **Shots:** a self-hosted frame-sequence player generated from a source video
  or an ordered JPEG/PNG sequence.  It maps mouse/touch movement, hover/hold,
  click/tap, or page scroll to a frame index, with device-specific trigger,
  axis, start delay, playback speed, loop, reset/resume, preload, frame cap,
  and memory budget.  Keep derived frames as managed assets; preserve the
  original only if retention policy allows it.  This is a core editorial
  interaction widget, not an external gallery integration.

### P1.5 Advanced interaction composition and motion runtime

P0 establishes the design-critical animation system; P1 makes it scalable across
a whole art-directed project.  Store every animation as typed data, not ad-hoc
style blobs, with a named target, ordered effects, loop boundary, persistent
initial/final state, and layout-specific override.  Let one widget carry multiple
independent animations and let a selected group receive a shared animation while
preserving local exceptions.

Add a timeline/step editor, visual cubic-Bezier curve editor, named presets that
remain editable, copy/paste animation, batch animation, and an interaction graph
view.  Add P0-deferred loop/reverse controls, selected-widget triggers, and
scroll-progress scrubbing with bounded start/end points.  Validate cross-widget
triggers: no unbounded feedback loops, explicit reset/replay semantics,
constrained trigger fan-out, and no triggers from unsupported native media
controls.  Add touch-safe hover substitutions and diagnostics that identify
layout-thrashing properties or too many concurrent animations.

Expand P0's custom cursors/draggable/lightbox into per-widget overrides,
constrained drag/snapback, keyboard-equivalent interactions, and device-specific
fallbacks.  These enhancements must remain an extension of the direct
designer-controlled P0 runtime, never a separate developer-only scripting API.

### P1.6 Viewer/navigation parity

Add per-layout viewer settings: independent-page navigation, stacked vertical
pages, optional next/previous and scroll-down arrows, optional slide-in page
transition, project menu with page previews, project info, page counter,
share-controls policy, control placement (top/bottom), progressive-image
placeholders, and custom cursors.  Ensure viewer controls do not interfere with
fixed/global page widgets and are keyboard accessible.

Implement deep links to page slug, anchor, and modal/lightbox state where
appropriate; browser back/forward must work.  Transition behavior needs reduced
motion support, loading/error state, and tests for stack/global-widget layering.

### P1.7 Page Blocks, reusable assets, and templates

Implement **Blocks** with Readymag's intended page-band behavior, not as a
synonym for components.  In Blocks mode, analyze the page's vertical widget
extents and show ordered content regions separated by adjustable spacers.  A
user can resize one or several spacers, insert a widget in a spacer to create a
new region, and duplicate a whole region.  Persist spacer/region boundaries and
their source widgets so the mode is predictable across reopening, layouts, and
collaborators.  It must respect fixed/global widgets, intentional overlapping
art direction, and widgets outside the visible frame; provide a manual boundary
editor when automatic segmentation is ambiguous.

Separately, offer **reusable assets**: a saved named widget selection, a saved
page, and a full project template.  Inserting any of them makes an independent
copy by default; it includes compatible assets, styles, layout overrides, a
preview image, and a dependency/license manifest, but never silently overwrites
project tokens, global widgets, domains, secret integrations, or settings.
For page templates with global widgets, give the explicit choice to include or
exclude those global widgets.  Do not introduce linked/synced components until
there is a visible update/rollback contract.

Provide blank, starter, and workspace templates.  Creating from a project
template must make a complete independent project copy, preserve author/license
attribution, record a source version, and replace variables/placeholder assets
through a reviewable workflow.  A shareable template needs both a preview URL
and a controlled copy/access URL; copy counts are non-essential analytics, not
a dependency.  Keep the public/community marketplace out of the critical path
until moderation, licensing, reporting, and versioning are sound.

Extend the P0 collection model here only when evidence justifies richer
organization: collection rename/archive, bulk archive/move, saved filters, or
other high-volume operations. Do not introduce arbitrary nested folders: search,
archive, and a single collection level are sufficient for the stated
roughly-100-project profile.

### P1.8 Forms and first-party data capture

Create a Form widget with a visual form builder: single/multiline text, number,
name, email, phone, dropdown, checkbox/radio, consent checkbox, hidden fields,
and multi-file upload; order fields by drag/drop and apply required/optional
rules, custom validation, labels, help text, validation messages, success/error
state, and vertical/horizontal/outlined/underlined visual styles.  Support an
after-submit message, internal page route, or approved external redirect.

Build spam protection with a honeypot, rate limits, configurable CAPTCHA
adapter, and abuse audit.  Submission storage, CSV export, email, webhook, and
optional Google Sheets/Drive, Dropbox, and Mailchimp adapters need destination
permissions and a field-mapping review.  The form endpoint must bind to
project/revision, enforce CSRF/origin checks, validate file type/size/count,
redact sensitive fields in logs, retry idempotently, and prevent open relay
behavior.  Only owners/admins may change external delivery credentials; a
layout-locked collaborator may edit fields/content but never exfiltrate data by
changing a destination.

Let workspace owners define retention, encryption, access roles, and consent
text.  The editor must show exactly which submission destinations receive which
fields; this is especially important for a self-hosted privacy-focused product.

### P1.9 Collaboration, comments, and safe editing modes

Add workspace roles (owner, admin, editor, content editor, viewer) and project
sharing/invites.  Mirror the useful Readymag distinction:

* **Layout unlocked:** full editor access according to workspace role.
* **Layout locked / content editor:** can edit existing text/media/link/code
  content and approved style presets/settings, but cannot reposition, resize,
  delete, reorder, or create layout widgets.

Comments attach to a page/widget/coordinate, support threads, mentions,
resolve/reopen, and revision context.  Use version-checked saves and clear
conflict recovery.  Do not add presence, edit leases, handoff controls, or a
simultaneous-editing protocol: the selected deployment profile explicitly does
not need real-time multi-user editing.

### P1.10 Evidence-gated sandboxed client plugin SDK

Build this only after two concrete client requirements cannot be met by a core
widget, safe Embed, or project code slot.  Deliver the first useful plugin
boundary without granting untrusted code server access.  A plugin package
declares a versioned manifest, requested capabilities, widget definitions,
inspector schema, Viewer renderer asset, editor panel/overlay asset, settings
schema, migration handler, and test fixtures.  The instance administrator
explicitly installs and approves every plugin; a project pins the plugin
package/version it needs and shows a clear fallback when it is missing.

Run third-party editor UI and client-side widget code in an isolated iframe with
an explicit message/capability bridge.  P1 capabilities are limited to documented
editor panels, widget configuration, project-scoped asset reads, and public
Viewer rendering.  They cannot read server secrets, issue arbitrary privileged
API calls, access another project, or execute in the Studio origin.  Defer
server-side plugin code, arbitrary outbound network access, and background jobs
to P3 after a separate sandbox/permission threat model is implemented.

## P2 — publishing, portability, integrations, and operations parity

### P2.1 Domains, TLS, privacy, and access control

Allow an administrator/workspace owner to map apex domains and subdomains with
DNS verification and explicit ownership checks.  Integrate automatic TLS through
the deployment's reverse proxy/certificate provider; issue certificates only for
the verified domain allowlist, never for arbitrary Host headers.  Show domain
state, verification requirements, expiry/error states, and unmap safely.  One
project may have a primary canonical domain plus explicit aliases/redirects.  Let a
workspace map an account/portfolio root domain and mount several published
projects beneath stable path prefixes; define collision, root-home-project, and
cross-project canonical rules.  This is distinct from mapping one domain
directly to one project, and it enables the portfolio/profile behavior that
Readymag exposes without coupling users to a hosted profile page.

Add project/site visibility modes: private draft, unlisted, public, password
protected (whole project or selected pages under one project secret), and
workspace-only preview.  Store password hashes, rate-limit attempts, avoid URL
slug disclosure before authentication, and offer a customizable access screen.
Support robots/noindex settings per project/page, cookie-consent integration,
and a configurable privacy/consent policy link.

Domain routing is an operator-facing responsibility in self-hosted deployments:
document wildcard versus explicit host routing, proxy trust headers, HTTP to
HTTPS policy, certificate issuance, local development domains, DNS-only versus
proxy troubleshooting, and what happens to a domain when a project is moved,
trashed, restored, or transferred.  Support internationalized domains after
normalization and make domain ownership checks independent of a third-party
Readymag service.

### P2.2 SEO, sharing, and audience measurement

Provide project defaults and per-page overrides for title, description,
canonical URL, Open Graph/Twitter metadata, social image, structured-data JSON
where the user intentionally supplies it, language, robots, and redirect rules.
Generate `sitemap.xml`, `robots.txt`, and correct status codes for unpublished
or moved pages.  Include an accessibility report for missing image alt text,
unlabeled interactive controls, bad heading order, insufficient contrast, and
autoplay motion.

Analytics must be opt-in and privacy transparent: a self-hosted aggregate
analytics adapter first, then optional compatible integrations for analytics/tag
managers through the code/integration permission model.  Track page views,
referrer, campaign parameters, device class, form conversion events, and custom
events without collecting personal data by default.  Let a site display consent
before non-essential tracking starts.

### P2.3 Expanded code injection and integration framework

P0 already provides owner-enabled public code slots and safe embed execution;
this stage adds governance and integration breadth without weakening the
Studio/Viewer origin boundary.  Maintain three clearly separate capabilities:

1. **Embed widget** for isolated third-party snippets/iframes (P0/P1),
2. **Project code slots** for approved `<head>`, opening-body, closing-body, and
   scoped CSS content, and
3. **Instance-managed integration adapters** for services such as booking,
   newsletter, analytics, maps, and commerce.

Only owners/admins can enable project code.  Sanitize or reject unsafe HTML
where it cannot be isolated, apply CSP/nonce/SRI policies where applicable,
show a code revision history, and let the instance administrator ban origins or
scripts.  Provide a preview-vs-published compatibility diagnostic and never run
third-party scripts in the editor application origin.

### P2.4 Imports, exports, and data ownership

Make data portability a headline self-hosted advantage:

* Export/import the complete project JSON, assets, font metadata, pages, and
  selected published revision in a documented archive format.
* Export a public project as static HTML/CSS/JS/assets that renders without the
  SteadyMag server; include route handling, URL rewrite instructions, license
  manifest, a crawlable static page representation, and a report of unsupported
  runtime features.  Per-page metadata, URLs, robots/sitemap, forms, dynamic
  embeds, and commerce must all have explicit export behavior; do not repeat
  the common export failure where only the first page's SEO tags survive.
* Export printable PDF/individual pages through a headless-browser pipeline.
  Define limitations explicitly: desktop layout is normally captured, motion is
  a static frame, and dynamic embeds/video are represented by poster/fallback.
* Add an instance backup command and a project migration CLI/API so operators
  can leave or upgrade deployments without data extraction work.  The backup
  command must produce encrypted PostgreSQL and object-storage backups outside
  the live VM, and its acceptance test is a restore into a clean instance.
* Provide a copyable `<iframe>` embed for a published project/page, with allowed
  parent-origin policy, automatic/declared height, `postMessage` contract,
  loading/accessibility title, sandbox/CSP guidance, and a graceful fallback
  link.  Treat this as a public delivery mode, not the unsafe Embed widget.

Import from Figma should come after stable widgets/styles: use a maintained
plugin/API to map text, images, shapes, frames, and basic effects into widgets;
show a conversion report for unsupported gradients, vector clipping, fonts,
complex effects, and auto-layout.  Never claim pixel-perfect import where the
source capability does not exist.

### P2.5 Version history and release workflow

Persist revision snapshots/deltas for every meaningful operation, show author,
time, change summary, source layout/page, and thumbnail, and let authorized
users either restore a prior draft as a new revision or fork the snapshot into a
separate project.  Capture recent continuous editing frequently, compact older
history by a documented retention schedule, and let self-hosted operators choose
retention/quotas rather than silently deleting recovery points.  Publish records
reference immutable revisions; allow compare/rollback without destroying the
current draft.  The P0 "restore draft to last published" command is a special,
fast path that resets from this immutable published revision and must also
create a recoverable pre-restore snapshot.

Add staging/production site targets or publish channels when workspace/domain
configuration requires them, alongside audit logs for publish, unpublish,
domain, access, code, restore, ownership-transfer, and template-copy changes.

### P2.6 Performance and reliability tooling

Build media optimization (responsive image sizes, modern format conversion,
lazy loading, media preloads only when justified), progressive image placeholders,
font subsetting, bundle splitting by widget type, and a performance report that
names heavy widgets/assets/animations per page.  Let users remove unused hidden
widgets/styles/fonts safely, after showing exactly what will be removed.

Expose editor diagnostics (render failures, unknown widget type, asset errors),
publish preflight checks, status/metrics endpoints, PostgreSQL-backed `pg-boss`
queues for media conversion and static build, retry/idempotency behavior, and
alert-friendly logs.  Test a slow object store, missing asset, hung embed, and
rollback while a previous revision remains available.

### P2.7 Organization identity, portfolio, and client handoff

Add OIDC and SAML SSO alongside local authentication, with organization/domain
allow-lists, JIT or administrator-controlled provisioning, role mapping,
deprovisioning, SCIM only when its lifecycle is fully supported, and a
break-glass local administrator.  Never implement SSO by sharing a generic
folder merely because users share an email domain; identity, workspace
membership, and access revocation must stay explicit and auditable.

Provide an optional public workspace/creator portfolio: name, bio, avatar,
public collections, selected published projects, a configurable home project,
and privacy-by-default.  It should be deployable under the workspace root
domain described in P2.1, without making every self-hosted installation expose
a people directory.  Couple this with safe agency/client handoff: recipient
acceptance, independent project copy or ownership transfer, entitlement and
license report, domain detachment checklist, published-site continuity plan,
and post-transfer access/audit controls.

## P3 — advanced and ecosystem capabilities

### P3.1 Commerce

Ship commerce as an adapter rather than hard-coding a payment processor into
the document.  A Product/Store widget should bind to a self-hosted catalog or a
provider adapter, allow designers to style product cards/collection/cart
surfaces, and delegate payment credentials/PCI scope to the compatible checkout.
Support product/variant/price/media sync, checkout links or embedded checkout,
success/cancel routes, order events, and inventory/error states.  Start with
Stripe Checkout or an open-commerce backend; expand only after tax, refunds,
privacy, and webhook security are operationally safe.

### P3.2 Not planned: true concurrent canvas editing

Do not implement CRDT/OT editing, collaborator cursors, presence, soft locks,
offline merge, or a conflict timeline for the stated per-client deployment
profile.  Reopen this decision only if a client changes the product requirement
to simultaneous editing of the same page and accepts the operational cost of a
realtime service, a tested operation model, and substantially broader conflict
testing.  Layout-locked content editing and version-checked saves remain the
supported collaboration model.

### P3.3 Public templates and community ecosystem

Offer optional instance-local template catalogs first.  A federated/central
marketplace is a separate product with author profiles, licensing, pricing or
external checkout policy, moderation, reports/takedowns, version compatibility,
security review for embedded code, attribution, and template updates.  Do not
bundle a cloud marketplace into the core self-hosted release.

### P3.4 Evidence-gated server extensibility SDK

Consider this only after the client-side SDK has proven insufficient for multiple
well-defined extensions and a separate threat model has been accepted.  A server
plugin may request explicitly granted storage, scheduled-job, webhook, or
allowlisted outbound-network capabilities; it never receives broad filesystem,
database, Docker, environment-secret, or cross-project access.  Define a
separate worker/process isolation strategy, resource limits, audit events, crash
containment, revocation/update behavior, and a compatibility test suite before
enabling it.  The instance administrator approves each plugin and capability
grant; projects retain the package/version and an explicit fallback for missing
plugins.

### P3.5 AI-assisted, never AI-dependent workflows

Optional local/provider-configured assistance can create alt-text drafts,
translate text, suggest accessible contrast, summarize performance issues,
generate SEO drafts, and propose responsive rearrangements.  All actions must
produce a reviewable diff, never send project content to an external provider
without explicit instance/user configuration, and never become required to edit
or render a project.

## 5. Cross-cutting quality requirements

### Fidelity tests

Maintain visual regression fixtures for each widget, viewport, positioning
mode, Scale Layout clamp, animation state, route/navigation behavior, and
export.  Fixtures should test the non-obvious interactions: a global-above-pages
menu during stacked page navigation, a fixed widget excluded from mobile
single-column flow, content edits propagating across layouts, property overrides
not leaking to desktop, a desktop Scale Layout transform that leaves mobile
untouched, a nested page URL rendered from an old published revision, Block-mode
spacer duplication without flattening groups, a Shots sequence under touch
playback, and a form delivery configuration that a content editor cannot alter.

### Accessibility and inclusive design

Generated sites must use semantic elements whenever a widget has semantic
meaning; every interactive item needs keyboard operation, visible focus, target
size, and text alternative.  Respect `prefers-reduced-motion`, honor user zoom,
avoid scroll-jacking by default, allow language and RTL metadata, warn instead
of silently repairing art direction, and make the editor itself keyboard
navigable.  The freedom to overlap elements must not produce an inaccessible
site by accident.

### Security

Use authorization checks for every project, asset, form submission, revision,
and domain operation; CSRF protection; secure cookies; upload validation;
encryption for secrets; CSP; SSRF controls for remote media/embed fetching;
rate limits; password hashing; audit logs; dependency scanning; and a supported
security-update policy.  Treat project code, embeds, webhooks, and plugins as
separate high-risk permission domains.  In P0, only workspace owners may enable
project code; scripts are versioned public assets or controlled slots, execute
only on the isolated Viewer origin, and are constrained by CSP, allowed origins,
and an audit trail.  Client plugins, if the P1 evidence gate is met, run behind
a capability bridge; server plugins remain disabled unless the P3 isolation
model is separately approved.

### Compatibility and migration policy

Version project JSON, widget definitions, static export manifests, and plugin
APIs.  Migrations must be reversible or snapshot before mutation; never drop a
widget/property merely because the current UI does not understand it.  Document
browser support and graceful fallbacks for unsupported motion/media APIs.  Test
static exports on a clean NGINX/Caddy fixture with direct navigation to every
nested route, CSP active, and no SteadyMag server reachable; "archive downloads"
is not an acceptable definition of export success.

## 6. Suggested milestone sequence

1. **Foundation:** P0.1 plus P0.3 document/routing model, renderer contract,
   Node/Fastify/React workspace, PostgreSQL migrations, SeaweedFS-compatible
   object storage, Caddy routing, pg-boss worker, and a bare public renderer.
2. **Designable core and publish:** P0.2, P0.4–P0.9 with Text/Picture/Shape/
   Button/Embed, approved-font importing and self-hosting, owner-approved
   public code, direct visual controls, manual multi-device art direction,
   editable motion, viewer/route semantics, and immutable published revisions.
   The P0 design gate and draft-to-live restore path belong here, before people
   rely on publishing.
3. **Advanced art-direction parity:** P1.1–P1.6: Scale Layout and arrangement
   acceleration, typographic depth, media (including frame sequences),
   layers/position modes, advanced interaction composition, and viewer
   navigation.
4. **Teams and real sites:** P1.7–P1.9 and P2.1–P2.2: page Blocks/templates,
   forms, roles, comments, domain/TLS, privacy, SEO, analytics, and the
   workspace portfolio routing model.  Start P1.10 only if its evidence gate is
   met; it is not a prerequisite for a usable self-hosted builder.
5. **Ownership and ecosystem:** P2.3–P2.7, then selected P3 work based on
   deployment demand: export/import/backup/version history/SSO first, commerce
   and the evidence-gated server-plugin/marketplace work last.  Concurrent
   editing is not on this deployment roadmap.

### 6.1 Next implementation increment — revision-to-render vertical slice

**Choose this next.** It is the smallest substantial implementation that proves
the product's non-negotiable architecture: a freeform document is resolved by
one renderer, a draft remains private, and publishing makes an immutable
revision publicly viewable.  It advances P0.1, P0.3, the architectural
invariants in 3.1–3.2, and P0.9 together.  A full canvas before this slice would
make it too easy to create editor-only layout semantics or a preview that drifts
from the published site.

**Target outcome:** a local workspace owner can sign in, open one seeded
two-page project, change a small typed command (text or geometry) at desktop or
mobile, preview the exact shared renderer, publish, and visit a public URL that
renders only the immutable published revision.  A later draft edit must not
alter that public URL until the next explicit publish.

**Build only this surface:**

1. **Runnable foundation.** Create the selected TypeScript/pnpm monorepo with
   `apps/studio`, `apps/app`, `packages/document-model`, `packages/renderer`,
   and `packages/test-fixtures`.  Start PostgreSQL and the App/Studio through
   Docker Compose; route separate local Studio/API and Viewer origins through
   Caddy so the security boundary is exercised from day one.  Add the initial
   Drizzle migration and local owner bootstrap/login.  Do not start SeaweedFS or
   the Worker yet: this slice has fixture-only assets and no asynchronous work.
2. **Document and resolver contract.** Implement a versioned JSON schema,
   migration hook, and pure resolver for an ordered two-page project, stable
   page IDs/slugs, desktop plus sparse mobile overrides, and only `Text`,
   `Shape`, and fixture `Picture` widgets.  Include z-order, visibility, basic
   geometry, semantic text, and a deliberately overlapping fixture.  The
   resolver must be independent of React and return a fully resolved page for a
   revision, route, and viewport.
3. **One renderer, two consumers.** Render that resolved page as semantic
   DOM/CSS from a shared React package in (a) a Studio preview iframe and (b)
   the server-rendered public Viewer.  The Studio may use a deliberately narrow
   property-panel harness (select widget; edit text, x/y/width/height, and the
   desktop/mobile override) rather than claiming P0.4's complete canvas.  Its
   purpose is to exercise the contract, not to ship the final authoring UX.
4. **Draft and publish API.** Persist a workspace, project draft, document
   revision number, and immutable published revision in PostgreSQL.  Implement
   version-checked typed-command saves, a visible `409` conflict response, and
   a short publish transaction that validates, snapshots the draft plus asset
   references/metadata, and atomically updates `publishedRevisionId`.  Add
   `GET` public route resolution by `/p/{project-slug}`; it must never read a
   draft or Studio bundle.
5. **Proof tests and demo.** Add unit tests for sparse override resolution,
   z-order, route lookup, and immutable snapshots; integration tests for the
   expected-revision conflict and publish transaction; and a Playwright journey
   that edits the harness, previews desktop/mobile, publishes, verifies the
   Viewer HTML/metadata, changes the draft again, and proves the live revision
   has not changed.  Persist/restart the Compose stack once during the demo.

**Exit evidence:** the checked-in fixture is visibly art-directed rather than a
card grid (overlapping text/shape/picture and a meaningfully different mobile
placement).  Its preview and public DOM/CSS match at the same viewport; a
published revision remains stable across a subsequent draft save and service
restart; and a direct public request contains readable text and metadata without
loading editor code.

**Explicit non-goals for this increment:** the full gesture canvas, asset
uploads/SeaweedFS, Worker jobs, rich-text editing, fonts, animation, all widget
types, custom code/embeds, domains, roles/comments, static export, and every
dashboard feature.  Those are not removed from the roadmap; they follow only
after this slice proves the durable document/renderer/publish seam.

**Implementation order inside the increment:** document schema and migration
→ pure resolver and fixtures → server/public renderer → draft/publish API →
property-panel harness → integration and browser proof.  If preview and public
output differ at any point, stop and repair the shared renderer contract before
adding canvas interactions.

**Implementation status (2026-08-23): complete for this increment only.** The
repository now contains the pnpm TypeScript workspace, PostgreSQL/Drizzle
migration, local owner bootstrap/login, shared React Viewer renderer, narrow
Studio property harness, expected-version command API, immutable publish
transaction, Docker Compose/Caddy delivery, unit contracts, and an optional
credentialed Playwright proof.  It was verified with a live Compose run:
mobile preview, publishing, stale-save `409`, public revision immutability, and
service-restart persistence all passed.  This does **not** mark the full P0.1,
P0.3, P0.4, or P0.9 feature sets complete; their remaining scope stays in the
roadmap.

**Hardening follow-up (2026-08-23): complete.** The slice now routes preview
assets through the same App asset URL used by the Viewer, while the Viewer
returns `404` for `/api/*` and `/health` rather than exposing the control plane.
Public project slugs are database-enforced globally unique, and the migration
journal records this as a follow-up migration rather than rewriting applied
history.  Bootstrap is serialized at the PostgreSQL transaction boundary;
command requests are schema-validated before mutation; document validation
rejects duplicate page/widget IDs; and resolved pages omit editor-only layout
overrides.  Studio reloads the authoritative draft after any failed write, and
the project list returns summaries rather than duplicate draft documents.  The
checks now include typecheck, 18 unit tests, migration/index inspection, and
live Studio/Viewer routing and malformed-command assertions.  This is still a
hardening pass on the narrow vertical slice, not completion of the full P0
design surface.

### 6.2 Next implementation increment — direct-manipulation freeform canvas core

**Choose this next.** The current property panel proves draft-to-render
correctness, but it cannot deliver the product's central promise: composing a
visually distinctive page directly on a freeform canvas.  Build direct
manipulation before adding a broad asset library, advanced typography, motion,
or dashboard work.  Those features become expensive and less useful if their
geometry can only be edited as form fields.

**Target outcome:** on either existing Desktop or Mobile layout, an owner can
select a Text, Shape, or Picture widget directly on the canvas; drag it, resize
it, rotate it, or nudge it with the keyboard; inspect precise values; save one
atomic command batch; preview it through the shared Viewer; and publish it
without a layout difference.  A failed or stale save must restore the
authoritative draft and never leave a misleading canvas state.

**Build only this surface:**

1. **Canonical coordinate and command contract.** Extend the versioned document
   command schema only for geometry already represented by the renderer:
   `x`, `y`, `width`, `height`, and `rotation`.  A pointer gesture produces a
   typed `set-geometry` batch with the current expected draft version; it never
   writes CSS pixels, DOM measurements, selection state, zoom, or handles into
   the project document.  Keep geometry in unscaled canvas coordinates, permit
   negative `x`/`y`, enforce positive dimensions, and retain sparse Mobile
   overrides so a Mobile gesture changes only the overridden fields.  Do not
   add an operation-log table, CRDT, websocket channel, or server-side drag
   session: the deployment has one editor at a time and already has optimistic
   version checks.

2. **Shared-renderer editing surface.** Replace the property-panel-only author
   flow with a Studio `CanvasEditor` that renders the same resolved page through
   `@steadymag/renderer`, then layers editor-only hit targets, selection frames,
   resize handles, and a rotation handle above it.  The overlay must be
   excluded from the Viewer package and from persisted data.  Use the same
   canvas dimensions and layout resolution as the preview route; zoom affects
   the editor viewport only, while pointer deltas are converted back to design
   coordinates before any command is built.  Keep a read-only iframe preview
   mode available as the independent public-renderer parity check.

3. **Pointer interaction model.** Implement Pointer Events with pointer capture
   rather than HTML drag-and-drop.  On pointer-down, snapshot the selected
   widget's resolved geometry; during a drag, update local transient geometry
   at animation-frame cadence; on pointer-up, send exactly one save only if the
   final geometry differs, while pointer-cancel restores the snapshot without a
   save.  A simple click selects; clicking empty canvas
   clears selection.  Eight resize handles preserve the opposite edge/corner;
   the rotation handle calculates degrees around the widget centre.  Clamp only
   the minimum width/height—not coordinates, rotation, or overlap—so the
   canvas remains genuinely freeform.  Escape cancels an in-progress gesture
   and restores its snapshot.

4. **Precision and keyboard controls.** Retain the inspector as the precise
   companion to direct manipulation, including numeric x/y/width/height and
   rotation fields.  Arrow keys nudge a selected widget by one design pixel;
   Shift+Arrow nudges by ten.  Keyboard events apply only while the canvas owns
   focus and never while an input, textarea, select, or content-editable target
   has focus.  Give each selection frame an accessible label and maintain
   visible focus without turning viewer widgets into buttons.  Defer delete,
   duplicate, multi-select, marquee, alignment, snapping, guides, groups,
   locking, and z-order controls to the immediately following canvas increment;
   they require stable single-selection transform semantics first.

5. **Save and conflict behaviour.** During a gesture, disable conflicting
   canvas commands but continue rendering the local transient geometry.  On
   success, replace the local draft with the server response.  On `409`, schema
   error, or network failure, discard the transient gesture, fetch the latest
   draft when possible, retain selection by stable widget ID if it still exists,
   and show a clear status message.  Never silently retry a pointer command
   against a new version.  The existing property-panel save path must call the
   same command builder and recovery helper, rather than becoming a second
   geometry implementation.

6. **Deliberate visual boundary.** This increment works with the fixture
   Picture asset and existing Text/Shape widget types.  It must not introduce
   uploads/S3 media processing, Google Font importing, rich text, animations,
   arbitrary custom code, or a generic component-grid/template system.  Its
   purpose is a trustworthy interaction foundation, not a fake complete editor.

**Data and package seams:**

| Seam | Responsibility |
|---|---|
| `packages/document-model` | Expanded geometry command validation/application, sparse-layout resolution, and deterministic no-op detection. |
| `packages/renderer` | Continue rendering only resolved document data; expose no editor state or pointer logic. |
| `apps/studio` | Canvas viewport, zoom/pointer-to-canvas conversion, transient gesture state, accessible overlay, inspector, and save/conflict presentation. |
| `apps/app` | Validate and atomically persist the existing typed command batch; retain expected-version conflict semantics. |

**Proof requirements:** unit-test coordinate conversion, all resize anchors,
rotation normalization, Escape/cancel behaviour, sparse Mobile writes, no-op
gesture suppression, and command validation.  Add browser coverage that drags,
resizes, rotates, and keyboard-nudges an overlapping widget at non-100% zoom;
assert the saved draft geometry, mobile/desktop isolation, preview DOM geometry,
and published Viewer geometry match.  Include a stale-version scenario proving
the canvas reverts to the authoritative draft.  Manual acceptance requires a
designer to make the fixture noticeably less grid-like by direct manipulation,
then publish and compare it with read-only preview at the same viewport.

**Exit evidence:** a direct canvas gesture is smooth, does not select text or
scroll the page unexpectedly, produces one persisted command batch rather than
per-move writes, survives an App restart after save, and yields the same widget
placement in Studio preview and the public Viewer.  This completes the
single-selection transform foundation of P0.4; it does not claim all of P0.4
or the P0 design gate complete.

**Implementation status (2026-08-23): complete for this increment.** The
Studio now has a shared-renderer Canvas mode and independent iframe Preview
mode. The Canvas supplies accessible Studio-only hit targets, a labelled
selection frame, eight resize handles, a rotation handle, fixed 100% presentation, precise
x/y/width/height/rotation fields, and Arrow/Shift+Arrow nudging. Gestures use
unscaled design coordinates, pointer capture plus stable window-level Pointer
Event completion, animation-frame transient rendering, exactly one typed
geometry command on changed pointer-up, and no write on Escape/cancel. Failed
or stale commands reload the authoritative draft; geometry no-ops do not create
a new draft version. Local draft-changing requests are serialized, persisted
rotation is canonicalized, the embedded Viewer CSS is isolated from Studio, and
canvas commands retain the page and layout where their gesture began. The
credentialed browser proof currently contains three end-to-end cases covering
immutable publishing, desktop/mobile Canvas parity, and stale-draft recovery.
Desktop writes update base geometry and Mobile writes stay sparse.

The proof now covers all resize anchors, rotated local-axis resizing, coordinate
conversion, rotation normalization, sparse Mobile geometry, no-op suppression,
Escape cancellation, actual-scale drag/nudge/resize/rotate, Preview DOM
geometry, published Viewer geometry, publish immutability, and stale-draft
recovery. The full P0.4 design surface remains intentionally unfinished:
multi-selection, marquee, snapping, guides, alignment, groups, locks, z-order,
delete, duplicate, the asset lifecycle, and motion are not implied by this
completion. Basic Text/Shape authoring and the bundled local-font catalogue are
instead completed by 6.3 below.

This paragraph records the original single-selection increment. The later 6.2a
slice below supersedes its deferral of multi-selection, marquee, delete, and
duplicate; the remaining listed capabilities are still roadmap work.

**Implementation order:** expand the pure command/geometry tests → implement
the pointer/coordinate utilities → render `CanvasEditor` and its overlay using
the shared renderer → integrate inspector and command recovery → add keyboard
support → add browser parity/conflict tests.  Do not add snapping or
multi-selection until these tests show that a single-widget transform has no
renderer drift.

### 6.2a Implementation increment — batch selection and destructive/copy gestures

**Implementation status (2026-08-26): complete for the first batch-selection
slice.** Canvas selection remains transient Studio state and never enters a
project document or published HTML. A blank-workspace pointer drag can start
anywhere in the Canvas workspace, including outside the page box, and makes a visible marquee; on release it selects
every widget whose rotated visual bounds overlap the marquee, including edge
contact. The page box stays a non-selectable layout guide with no Canvas-focus
border. Shift-marquee adds those IDs to the current selection. Selection order
keeps one primary widget for existing contextual controls, while all selected
widgets receive visible frames.

The supported batch transform contract is deliberately narrow and consistent
across Text, Shape, and Picture widgets: dragging moves every selected widget
by the same delta; holding Shift fixes the gesture to the first dominant
horizontal or vertical axis; Alt-drag creates copies; and Alt+Shift-drag creates
copies along that axis. The copied set is rendered transiently while dragging,
then persists through one expected-version command batch: each copy receives a
fresh client ID, a stack position above the existing page, and its active-layout
position. `Backspace` and `Delete` issue typed `delete-widget` commands for the
whole selected set. Arrow/Shift+Arrow also move the set in one batch. Editable
inputs and WYSIWYG text retain their native keyboard behavior and never trigger
widget deletion. A pending delete holds the same local Canvas mutation guard as
drag and duplicate gestures, so repeated keyboard presses cannot enqueue a
second stale delete batch.

The App validates `delete-widget` at its TypeBox boundary and the document
model rejects unknown widget IDs before producing a new draft. The Studio FIFO
write queue remains the sole persistence boundary, so a multi-move, duplicate,
or delete cannot partially commit against a stale version. Current intentional
boundary: batch resize, rotation, grouping, locks, alignment, layer-order
changes, copy/paste, and undo/redo remain later work; the selection frame
exposes resize/rotate controls only when exactly one widget is selected.

Compatible selections also batch their type-specific settings: all-Text
selections share typography, alignment, sizing, rotation, and flip changes;
all-Shape selections share fill, corner radius, and rectangle/ellipse changes;
and all-Picture selections share fit and focal point. The primary widget is
only the value source for the visible control. Text content, Picture source and
accessibility metadata, and generic geometry remain intentionally individual,
so a batch style edit cannot overwrite authored content or stack widgets on top
of each other.

**Proof requirements:** pure geometry tests cover axis locking and inclusive
rotated-bound marquee overlap; document-model tests cover targeted deletion
and unknown-ID rejection plus compatible style batches; browser proof exercises
marquee selection, shared Shape and Text settings, multi-object Shift movement,
Alt duplication, and both deletion keys without breaking text editing or
preview/published rendering.

### 6.3 Implementation increment — authorable text, shape, and self-hosted typography

**Implementation status (2026-08-23): complete for this increment.** The
completed Canvas can now make a new type-led composition rather than merely
transform fixture widgets: it creates Text, Rectangle, and Ellipse widgets;
persists typed content/style commands; and uses a renderer-owned, self-hosted
open-font catalogue. This deliberately remains ahead of image upload, rich
text, multi-selection, and motion so the design loop is expressive without
widening the runtime into an asset-processing platform.

**Target outcome:** an owner can add Text, Rectangle, or Ellipse widgets to the
current layout; edit text; select from a small administrator-approved collection
of locally served open fonts; directly set typographic and basic shape values;
then place the result with the existing Canvas. The read-only Preview and public
Viewer must render exactly the same local font faces, text styles, and shape
styles. No visitor request may go to Google Fonts or any other third-party font
host.

**Build only this surface:**

1. **Versioned authoring commands.** Extend `packages/document-model` with
   explicit, schema-validated commands for `create-widget`, `set-text`, and a
   discriminated `set-widget-style`. Keep `set-geometry` as the only geometry
   command and keep Mobile geometry sparse. A creation command carries a stable
   client-generated widget ID, complete valid initial widget data, and the
   current page ID; duplicate IDs, unknown page IDs, invalid styles, and widget
   type/style mismatches fail before persistence. Text style edits may change
   only font ID, allowed weight, size, line height, letter spacing, color,
   alignment, Text sizing mode (content-driven auto height or fixed clipped
   height), fixed-box vertical anchoring, and semantic tag. Shape style edits may change only fill and
   corner radius, with ellipse radius remaining a viewer concern. Do not create
   generic JSON-path patches or allow untyped CSS blobs. New Text widgets must
   name a catalogue font; the server canonicalizes their fallback family and
   accepts only hexadecimal Text colours and Shape fills. Existing legacy
   documents remain readable while new authoring cannot create a raw font/CSS
   escape hatch.

2. **Small local font catalogue.** Add a reviewed, instance-controlled starter
   catalogue of a few bundled open-licensed WOFF2 families, including a display
   face, a neutral sans, and a monospace face. Each catalogue record has an
   immutable ID, family name, supported weights/styles, provider, license name,
   license URL, and a content hash. The dependency manifests/lockfile and a
   licence manifest are checked into the repository; the locked Fontsource
   packages supply the WOFF2 files during Docker build. The App verifies each
   hash at startup and serves it from a stable local `/fonts/*` route; Docker
   and Caddy never proxy the request to a third party. Documents store catalogue
   IDs rather than arbitrary CSS family strings. The App accepts only IDs in the
   configured catalogue, while the document-model command keeps the contract
   structurally typed and portable. A later media/font-library increment may
   move the same catalogue records and files into S3-compatible storage, but it
   must preserve IDs and rendered output.

3. **Renderer-owned font and style output.** Move text family resolution into
   the shared renderer. It emits deterministic local `@font-face` declarations
   for the catalogue entries actually used by the resolved page, a safe fallback
   stack, and the selected weight/style. Apply text alignment, color, font size,
   line height, letter spacing, and semantic tag in the same component used by
   Canvas, Preview, and published HTML. Shapes keep their semantic viewer
   treatment while reflecting fill and radius. Studio must not maintain a second
   typography stylesheet or renderer-only interpretation.

4. **Canvas creation and selection behavior.** Add a compact Canvas toolbar:
   `Text`, `Rectangle`, and `Ellipse`. A new widget is created at the visible
   artboard centre in unscaled design coordinates, with deliberate, documented
   defaults (readable display text, nonzero dimensions, local catalogue font,
   color/fill, and a z-index above existing widgets). Consecutive creations use
   a small deterministic cascade so they remain selectable, never an invisible
   stack. Persist creation first; select the new widget only after the returned
   authoritative draft contains its ID. A failed or stale creation reloads the
   draft and leaves no phantom selection. The existing single-selection Canvas
   then handles movement, resize, rotation, and layout-specific geometry
   exactly as it does for fixture widgets.

5. **Focused authoring inspector.** Keep the text content editor but add
   controls for semantic tag, local font, available weight, size, line height,
   tracking, alignment, and color. Add shape type, fill, and corner-radius
   controls. Controls show inherited versus overridden Mobile geometry only;
   text content and visual styles remain shared across layouts in this
   increment. Validate numeric ranges locally for responsive feedback, then
   rely on the same server command validation for authority. Serialise all
   mutations through the existing write boundary, and disable conflicting
   controls only while their request is in flight—never by silently dropping a
   completed user edit.

6. **Deliberate exclusions.** Do not add image/SVG upload, S3 object storage,
   remote/provider font importing, custom font upload, rich-text spans, inline
   links, gradients, shadows, strokes, opacity/z-order controls, delete,
   duplicate, undo/redo, multi-select, snapping, animation, code, or embeds.
   These are real roadmap work, but combining them with the first authoring and
   self-hosted-font boundary would obscure failures and delay a usable design
   loop.

**Data and package seams:**

| Seam | Responsibility |
|---|---|
| `packages/document-model` | Widget/style command schemas, deterministic application, no-op detection, duplicate-ID validation, and document references to font catalogue IDs. |
| `packages/renderer` | The only font-ID-to-`@font-face`/CSS mapping and the same text/shape output in Canvas, Preview, and public pages. |
| `apps/app` | Local font catalogue policy, static font and license-notice routes, typed request validation, expected-version persistence, and public immutable-revision rendering. |
| `apps/studio` | Add-widget toolbar, authoritative selection after creation, focused style inspector, and existing command/conflict presentation. |
| `Docker/Caddy` | Package and serve font files from the self-hosted App path with long-lived immutable caching; never introduce an external font origin. |

**Proof requirements and completion evidence:** the command suite now covers
valid creation/style application, duplicate creation rejection, invalid
font-ID/weight rejection, sparse Mobile geometry, and no-op visual-style
suppression. An App route test proves Fastify preserves a numeric local-font
weight through request validation. Renderer tests assert only same-origin font
URLs. The credentialed browser suite runs against a newly bootstrapped isolated
Compose stack and covers immutable publishing, Desktop/Mobile Canvas parity,
stale-draft recovery, creation of Text and Shape widgets, text/style editing,
Preview CSS, published HTML, and the cached `/fonts/space-grotesk.woff2` route.
The stale recovery case exercises the shared mutation/reload boundary used by
creation and style writes, so a rejected authoring write cannot leave an
authoritative phantom selection.

**Exit evidence:** on a fresh local instance, a designer can turn the seeded
page into a visibly non-template, type-led composition with at least two local
font families and overlapping shapes, then see identical output in Canvas,
Preview, and the published Viewer. Network inspection contains no third-party
font request, and every authored change survives an App restart. This advances
P0.4, P0.6, and P0.7 but does not claim the P0 design gate complete: images,
responsive styling, motion, and the broader composition toolset remain
separate increments.

**Verified 2026-08-23:** `pnpm typecheck`, 24 unit tests, Docker production
image builds, and all four credentialed browser cases passed on a fresh,
isolated port-8081 Compose stack. The stack and its disposable PostgreSQL volume
were then removed; the ordinary local stack was not modified.

### 6.4 Next implementation increment — self-hosted raster images and Picture authoring

**Implementation status (2026-08-23): complete.** The P0 design gate now has a
real self-hosted raster-image seam: an owner can place local, cropped imagery
behind text and shapes without an external media host. The remaining P0 design
work is intentionally separate—responsive visual overrides, layers, richer
styling, SVG, motion, and general asset-library operations should not be folded
into this bounded media foundation.

**Target outcome:** an authenticated owner can upload one safe raster image,
choose it from a compact workspace tray, place it as a Picture widget, set
accessible alt/decorative treatment, `cover`/`contain`, and focal point, then
see the same locally served image in Canvas, Preview, and an immutable public
revision. Image bytes live in the client instance's S3-compatible store; neither
the editor nor a visitor contacts an external media host. A draft-only image is
not publicly retrievable, and a published revision continues to reference the
exact image version it published.

**Delivered contract:** document schema v2 migrates the former Picture
reference to an immutable asset-version ID and persists focal coordinates. The
App normalizes accepted JPEG/PNG/WebP uploads to WebP and records generated
variants in PostgreSQL, while SeaweedFS is the Compose S3 default. Studio has a
workspace image tray and explicit Picture controls; the shared renderer receives
an asset context plus a trust-specific URL resolver rather than acquiring media
itself. Draft variants are workspace-authenticated, public variants require a
published-revision reference, and each public revision snapshots its manifest.
Non-decorative Pictures must have non-whitespace alternative text at publish
time, while incomplete drafts remain editable.

**Build only this surface:**

1. **Versioned Picture reference and document migration.** Move the provisional
   `PictureWidget.content.assetRef` field to a stable `assetVersionId`, and add
   `style.focalPoint: { x, y }` with both values constrained to `[0, 1]`.
   Keep `alt`, `decorative`, `objectFit`, and radius; do not add arbitrary CSS,
   crop masks, filters, links, video, or SVG in this increment. Bump the
   document schema version and add a pure, idempotent migration before document
   validation/rendering. The seeded aurora must become a real managed seed asset
   created by the local seed/bootstrap path; remove the special-case fixture
   asset endpoint rather than retaining a parallel asset system. A missing or
   inaccessible legacy reference renders a safe, labelled editor placeholder
   and makes publishing fail with a precise asset error; it must never become a
   blind public URL.

2. **Small relational asset catalogue.** Add PostgreSQL metadata tables for a
   logical workspace asset, its immutable versions, generated variants, and the
   `(project_revision_id, asset_version_id)` publication references. An asset
   version records workspace ownership, its random stable ID, normalized MIME
   type, byte size, pixel dimensions, SHA-256 of the accepted normalized source,
   S3 object keys, readiness state, and creation time. `project_revisions` keeps
   an asset manifest snapshot with the image dimensions and variant IDs used by
   that revision, while the join rows make public-media authorization efficient
   and explicit. Physical objects may deduplicate by content hash *within a
   workspace*, but IDs and object keys must never allow cross-workspace media
   discovery. No replace-in-place, deletion, usage-count UI, original download,
   or asset-library folders yet; retaining an unused upload is safer than
   implementing premature garbage collection.

3. **One storage interface, local S3 default.** Add a narrow App-owned adapter
   with `put`, `get`, cleanup `remove`, and idempotent bucket setup.
   It receives endpoint, region, bucket, credentials, and path-style settings
   from documented environment variables and uses the S3 API rather than local
   filesystem paths. Extend Compose with one persistent, single-node SeaweedFS
   S3 service and a dedicated `media-data` volume; App waits for the bucket to
   be available on readiness, not by silently falling back to disk. An
   operator-provided S3-compatible endpoint remains equally supported. Keep all
   media work in the App process for this bounded upload flow—do not introduce
   pg-boss, Redis, a worker service, Kubernetes configuration, CDN setup, or a
   background garbage collector yet.

4. **Safe raster ingestion and deterministic variants.** Provide an
   authenticated multipart endpoint accepting one JPEG, PNG, or WebP file up to
   a documented bounded size and pixel count. Stream to a private temporary
   file; identify the image from decoded bytes rather than the
   filename or supplied MIME type; reject truncated, animated, oversized, or
   unsupported inputs. Normalize orientation and strip metadata, then generate
   a small WebP set (640, 1280, and 1920 CSS-pixel maxima, never upscaled) with
   `sharp` before marking the version ready. Write objects under a
   workspace/version-scoped S3 key and clean partial objects on every failure.
   This explicit upload-time work is bounded and keeps the first release
   immediately previewable. SVG requires a separate sanitizer/threat-model
   increment; GIF/animation, AVIF, HEIC, video ingest, transcodes, AI
   processing, and on-demand derivative jobs remain out of scope.

5. **Draft/public media resolution without renderer drift.** Extend the shared
   renderer input with a serializable asset-render context derived from the
   draft or immutable revision manifest. The renderer emits the same Picture
   markup, `srcset`, intrinsic dimensions, `sizes` based on resolved widget
   width, `object-fit`, and `object-position` on Canvas, Preview, and public
   Viewer; only the supplied URL resolver differs by trust context. Authenticated
   Canvas/Preview URLs use an App `/api/media/...` route that verifies workspace
   ownership. Public `/media/...` URLs stream only a generated WebP variant when
   the asset-version has a published-revision reference. Give public variants an
   immutable cache policy keyed by the version/variant ID; never expose a private
   original, use a live mutable "current asset" URL, or let the Studio emit its
   own image renderer. Caddy proxies both media route families to App.

6. **Typed authoring flow.** Add explicit `create-widget` defaults for a
   Picture only after the owner selects a ready asset. Add a narrow
   `set-picture-content` command for `assetVersionId`, alt text, and decorative
   state, plus a discriminated Picture style patch for `objectFit` and focal
   point. The document-model validates structural ranges; the project/asset
   service validates that every referenced version is ready and belongs to the
   workspace before the expected-version save proceeds. In Studio, an **Image**
   toolbar action opens a compact upload/select tray, shows upload/error state,
   and only creates/selects the Picture after the authoritative command result.
   The inspector has alt/decorative controls, fit, and two focal-point numeric
   controls in this increment. It may use the existing geometry handles to
   compose the image, but does not gain a visual cropper, drag-to-reposition
   interaction, bulk upload, or a general media manager.

7. **Publish and access invariants.** Before the existing publish transaction
   creates a revision, resolve every Picture reference against the owner
   workspace and require a `ready` asset version; build the immutable manifest
   and revision-reference rows in that same PostgreSQL transaction. A later
   upload cannot change the image used by an earlier revision, and a draft asset
   cannot leak merely because its opaque ID is guessed. Unpublish/delete and
   revision-history operations are not built here, so no asset object is removed
   during this increment. The existing font asset route remains independent;
   it is not migrated into the image store as incidental work.

**Data and runtime seams:**

| Seam | Responsibility |
|---|---|
| `packages/document-model` | Schema-v2 migration, typed Picture content/style commands, focal-point bounds, and structural no-op detection. It does not query storage or make ownership decisions. |
| `apps/app` asset service/repository | Multipart intake, decode/hash/variant processing, S3 keys, ownership/readiness checks, revision manifest/references, and authenticated/public streaming routes. |
| `packages/renderer` | One Picture element and CSS interpretation from a supplied immutable asset context; no database lookup and no host-specific image logic. |
| `apps/studio` | Upload/select tray, explicit Picture creation, accessible metadata controls, and the existing FIFO save/conflict boundary. |
| PostgreSQL + SeaweedFS + Caddy | Durable metadata and revision references, same-VM S3-compatible object storage, and proxying of authenticated/public media while keeping originals private. |

**Proof requirements:** unit-test the schema migration and commands; fake the
storage adapter to prove cleanup and workspace isolation; verify decoder-based
type rejection, byte/pixel limits, normalized metadata, derivative dimensions,
and no-op suppression. Integration tests must show that an unauthenticated
draft-media request is denied, a different workspace cannot read or attach the
version, and public media remains denied until a successful publish. After
publish, assert the public HTML has the expected local `srcset`, the WebP route
returns its immutable cache header, and the revision manifest still resolves
the original version after a newer image is uploaded. The isolated Compose
browser proof must upload a fixture JPEG/PNG, make a cover-cropped overlapping
Picture, set accessible alt/focal values, publish it, compare Canvas/Preview/
Viewer geometry and media URLs, and confirm that no external media request was
made.

**Exit evidence:** a fresh per-client Compose instance can bootstrap, upload an
image into its local SeaweedFS volume, arrange it behind overlapping locally
served typography and shapes, deliberately use a different Mobile geometry,
publish, restart App/PostgreSQL/SeaweedFS, and still render the same public
revision with the correct image and no visitor-visible original. That advances
P0.6 and P0.7 and removes the largest remaining media blocker in the P0 design
gate, while leaving responsive visual overrides, layers, SVG, richer styling,
motion, and general asset-library operations as separate testable increments.

**Verified completion (2026-08-23):** the document migration/command and asset
service tests cover normalized variants, EXIF dimensions, cleanup after metadata
failure (including an ambiguous post-write failure), workspace lookup rejection,
publish-time accessible text, and public-before-publish denial. The
credentialed isolated Compose browser proof covers upload, typed Picture
creation, alt/decorative state, fit/focal values, private Canvas/Preview media,
public immutable variant delivery, and the established freeform/publish cases.
After the proof published an uploaded variant, restarting its App container
still returned the public WebP with `public, max-age=31536000, immutable`.

### 6.5 Implementation increment — workspace system screen and editor shell

**Implementation status (2026-08-23): complete for this bounded increment.**
The authenticated root URL is now a project-oriented system screen instead of
implicitly opening the first database row. It gives the existing authoring core
a Readymag-like product workflow without pretending that visual placeholders
are finished editor features.

**Delivered workflow:** the fixed left rail keeps identity, the oversized
**+** action, workspace navigation, and logout separate from the library. The
add menu exposes the explicit **Add project** and **Add collection** actions.
A collection is one lightweight folder level, not a nested content tree. Its
card displays the project count and filters the project grid; each project can
move to another collection or back to the unfiled root. Creating a blank
project produces a valid versioned document with one Desktop/Mobile-aware Home
page and opens `/projects/{stable-id}`. Browser back/forward and direct editor
URLs use the same route state, and late draft responses cannot overwrite a
newer project route.

Project cards use authenticated, live draft previews from the shared renderer,
show Published/Unpublished state, and open the project-specific editor. This is
deliberately simpler than a thumbnail worker: at the stated project volume it
proves visual recognition without introducing a queue, screenshot service, or
duplicate render pipeline. Replace it with captured, revision-keyed thumbnails
only when loading/performance measurements justify that operational cost.

**Measured baseline (2026-08-27):** a clean 100-project workspace has 100 card
iframe elements, makes 48 preview-frame requests in the settled initial window
and 100 after a complete scroll traversal, and reached its loaded library status in 233 ms on
the documented local Playwright profile. The current iframe delivery is guarded
by the checked-in 100-project request, transfer, heap, long-task, status-ready,
and traversal budget; a profile writes its trace/report before failing a
regression. It remains evidence against premature thumbnail generation, not a
reason to build a duplicate render pipeline; see
[`developer-docs/performance-baseline.md`](developer-docs/performance-baseline.md).

**Regression infrastructure (2026-08-27):** the 16 functional browser scenarios
and a deterministic Studio-chrome visual suite are split by ownership seam.
They default to a dedicated disposable port-8081 stack, not the ordinary local
instance; a generated credential can be reused only for that exact local test
origin. See [`e2e/README.md`](e2e/README.md) and
[`developer-docs/testing-and-operations.md`](developer-docs/testing-and-operations.md).

The editor now presents the actual freeform authoring surface as the dominant
full-screen canvas with small floating controls. Bottom-left Pages, Devices,
Layers, and Widgets panels mirror the reference interaction model; bottom-right
controls expose vertical Guides and Project settings, while selecting a widget
opens its Inspector and the independent eye control opens Preview. These panels
are projections over the existing typed project document rather than a second
editor model.

**Editor ownership contract (hardened 2026-08-27):** one reducer owns mutually
exclusive editor/Preview chrome and typed asset-tray intent; one Canvas
interaction reducer owns transform, marquee, page-height, and text-edit
sessions. Pages, Layers, media requests, ordering, and widget construction have
focused controllers/factories. The `StudioApp` composition root connects those
features to the single versioned `DraftSession` writer instead of keeping
parallel flags, gesture refs, request generations, or per-panel writers.

**Dock/panel spatial contract (hardened 2026-08-24):** the four-tab left dock
and two-tab right dock use one shared 224px control-panel width. Every floating
panel uses that same exact width and the corresponding dock edge; its lower
diamond pointer is positioned at the center of the actual source tab (including
the Background panel's Layers origin). The vertical-lines control opens Guides;
the sliders open Project settings; selecting a widget opens its Inspector
directly. The obsolete cursor and Help dock controls are intentionally absent.
Pointer-down outside the dock, active floating panel, project-name control, or
active asset tray dismisses the panel. This is interaction chrome, not document
state, so it cannot affect the Canvas, Preview, or published page. The left
strip uses purpose-drawn page, desktop-device, stacked-layer, and add-widget
line marks instead of Unicode approximations, and pairs with the small circular
home button and subdued translucent-gray Readymag-style casing. The browser
suite measures this invariant for Pages, Devices, Layers, Widgets, Guides, and
Project settings, then proves that a Canvas click dismisses the transient panel.

**Selected-widget contextual-control contract:** Canvas selection is owned only
by Canvas interactions: another Canvas widget replaces it and blank Canvas
clears it. All dock buttons, floating settings panels, and their controls must
preserve the existing selection. Widget inspectors additionally treat
pointer-down on their own selected widget hit target or selection frame as a
continuation, never an outside click; clicking, moving, rotating, or resizing a
selected widget keeps its active settings widget open. Unrelated editor chrome
may replace or dismiss panels but never deselects Canvas widgets. This is
centralized through the stable Canvas `data-canvas-widget-id` /
`data-selected-widget-id` markers rather than reimplemented by individual Text,
Shape, Picture, or future widget panels.

- **Pages** lists and selects real ordered pages; it creates a blank page,
  saves title and custom-URL edits, duplicates, deletes whenever another page
  remains, and accepts drag reordering.
- **Devices** switches the real Desktop base layout and sparse Mobile override.
- **Layers** lists real widgets in front-to-back z-index order and selects them.
  Its actual widget row follows the pointer and reorders live as it crosses a
  row midpoint, then persists the complete active-layout stack atomically on
  release; no native drag-image ghost is used;
  text rows show their authored text rather than generic labels, clipping long
  labels under a short surface-matched fade rather than allowing panel overflow.
  Hover reveals controls without adding a row background; those controls persist
  active-layout visibility and a widget movement lock: locked widgets
  cannot Canvas-drag or Alt-drag-copy, but remain otherwise editable. Grouping,
  duplicate/delete actions, and explicit raise/lower controls remain roadmap
  work. The panel mirrors Canvas selection for Text, Shape, and Picture,
  including multi-selection, with a solid row highlight and remains open while
  its selected Canvas rows change.
- **Widgets** creates working Text, Picture, Rectangle, and Ellipse widgets.
  A saved creation becomes the Canvas selection and is brought into the current
  editor viewport, so a new Text widget cannot appear to be missing on a tall
  page. Studio uses a client-ID helper that prefers `crypto.randomUUID()` and
  generates an RFC 4122 v4 fallback when that browser method is absent, so local
  HTTP authoring cannot fail before the typed creation command is sent. Text
  starts with the Readymag-style auto-height rule: width and position are
  authored geometry, while height is measured from the rendered wrapped text in
  Canvas and only left/right width handles are exposed. Its Align popover can
  change the persisted sizing mode to Fixed size, restoring all height handles,
  clipping text that exceeds the stored box, and anchoring the text at its top or
  bottom edge. The shared renderer owns both modes so Canvas, Preview, and Viewer
  cannot drift. Its selected state has a centered right-edge Edit/Align/Rotate rail
  with local popovers and follows the general selected-widget contextual-control
  contract above. Rotate uses a direct degree field and quarter-turn
  actions plus persistent horizontal/vertical reflections. The centered degree
  field accepts three-digit values, previews on each valid input change, and
  supports a vertical pointer drag. Double-clicking the Canvas Text itself now
  turns that exact shared-renderer element into a plain-text WYSIWYG surface,
  retaining every widget-level typography, box, opacity, rotation, and reflection
  style while typing. Blur persists one `set-text` command and Escape restores
  the authoritative content. Paste and formatting shortcuts cannot introduce
  unmodelled HTML; richer inline structures remain conditional on the separate
  text-model decision and a versioned migration. Its whole authored box uses the native text cursor and receives direct
  clicks while editing, so the browser positions the caret at the click; a click
  outside Canvas text controls clears selection. The centered page box is a
  designer guide only, not a widget crop. Canvas computes a scrollable work
  area from the rotated visual bounds of every object, including symmetric
  horizontal and lower access, so designers can reach objects beside or below
  the page box. Upper overflow never creates an above-page scroll range: a
  tall page box is flush with the Canvas top edge at scroll origin. Preview and
  public Viewer instead use the page box (or an unscrollable
  viewport when it is shorter) as their document-scroll boundary: widgets can
  still paint outside the box if that area is physically visible, but they never
  expand viewer scrolling. A page box that fits the viewport is centered on both
  axes; a taller page is still horizontally centered and scrolls from its top.
  Scale layout continues to fit the page box itself;
  it does not use out-of-box objects to choose its scale.
  unavailable Video and Button entries are visibly disabled and labelled
  Planned rather than acting as dead controls.
- **Inspector** opens when a widget is selected and uses the working typed
  inspectors and geometry commands.
- **Project settings** exposes the real title, public route, publish state,
  layout, Publish action, and Viewer link. Code, Domain, and Export are visibly
  disabled until their security and delivery milestones exist.

**Data/API boundary:** migration `0003_project_collections` adds
workspace-owned collections and a nullable project collection foreign key with
`ON DELETE SET NULL`. Service ownership checks prevent attaching a project to a
collection from another workspace. Authenticated list/create collection,
list/create project, and move-project routes are small explicit operations;
there is no generic project patch or arbitrary JSON mutation. Unit and route
tests cover blank-project validity, cross-workspace rejection, collection
counts, summaries, creation, and moving back to no collection.

**Remaining P0.2 scope:** project rename, duplicate, archive/restore, trash and
permanent deletion; collection rename/delete; search; persisted thumbnail
capture; timestamps in the visible grid; and starter-template selection are not
complete. The system screen is therefore the working entry point and creation
foundation, not completion of the entire project-lifecycle milestone.

**Subsequent priority change:** the centered layout/background increment in 6.6
was pulled forward because it is part of the product's defining design surface.
The ordered page-lifecycle gate remains the next executable product increment
after 6.6.

**Verified 2026-08-23:** the full workspace builds and typechecks; all 35 unit
and API tests pass; and all six disposable Playwright journeys pass. The browser
proof covered the exact root add menu, collection creation/count/filter, blank
project creation and direct editor routing, the floating Widgets/Inspector/
Devices/Layers/Project-settings panels, existing geometry/conflict behavior,
local typography and image privacy, Preview, and immutable publishing. A manual
visual pass at the normal desktop viewport found no SteadyMag console errors.
The Windows `npm run dev` path was also started twice from a clean port state
and stopped with Ctrl+C; its launcher now terminates complete pnpm/Vite/tsx
process trees rather than leaving port-owning grandchildren behind.

### 6.6 Implementation increment — page backgrounds, centered layout box, and guides

**Implementation status (2026-08-24): complete for this bounded increment.**
This moves another defining Readymag behavior into the real document and
renderer contracts: designers compose over a viewport-wide art-directed
background while a visible, centered layout boundary defines the authoring
width and minimum height. It does not turn the editor into a rectangular
template builder—the box is a coordinate/reference boundary, and widgets
remain freely positioned, overlapped, rotated, and stacked inside it.

**Delivered authoring surface:** the Layers panel contains a persistent
**Background** layer. Its panel supports a hexadecimal color, a self-hosted
Picture, a timed self-hosted image Slideshow, and a self-hosted MP4 Video.
Picture and Slideshow reuse normalized immutable image versions; slideshow
frames can be added and removed and have a bounded interval. Picture's active
panel follows the compact reference control rather than exposing generic
cover/contain and focal-point form fields: it previews the selected image,
places an opacity control directly over it, and retains the underlying solid color.
The control follows direct opacity semantics (100% is fully visible). The color
surface is HSV, so its upper-right corner is the selected hue at full saturation
and value rather than an HSL-white value.
Its dark meta strip contains the real six-digit hex input beside the circular
swatch, not a passive label: a complete valid value updates the Canvas preview
immediately and Enter/blur commits one typed background command. Invalid input
or Escape restores the persisted color without an accidental mutation.
The opacity track is a complete retained-color-to-white gradient (not a
progress fill), and the Color-tab swatch always uses that retained color. The
empty Picture state is the compact drop/search card from the reference and opens
local upload directly rather than the saved-image tray; Layers
uses the same base color for its Background thumbnail. The panel is an
unscrolled Layers-anchored popover with a lower origin notch rather than a
generic scrolling inspector or a blue active-tab outline.
All floating editor panels now use the same dock-aligned width and source-tab
notch contract, while a click elsewhere closes the transient control surface.
Removing a Picture returns to the compact Picture source picker without changing
the selected media mode.
The stored fit/focal values remain renderer data until their direct-manipulation
design is specified. MP4 files are byte-signature checked, kept in the
same workspace/version-scoped S3 catalogue, and rendered muted, looping,
autoplaying, and inline. There is deliberately no synchronous video transcode,
poster extraction, audio control, or external media URL in this increment.

The Canvas displays the active page background across the whole editor
viewport. A thin centered page-layout box sits above it, with a blue diamond at
the bottom edge. Its delayed hover readout displays the current height in
pixels, switches to a numeric input on click, and stays long enough after
pointer leave to be reached without racing the chrome. Dragging that diamond
previews height locally and commits one layout-specific `set-page-layout`
command on pointer-up; Escape/pointer cancel does not save. The boundary itself
uses a neutral light-gray, gently rounded outline so it remains legible over any
color or media background without a heavy halo. Short artboards remain centered, while taller artboards anchor
at the scrollable editor's top edge and use their actual bottom edge as the
scroll endpoint—there is no editable space before or after the document.
Holding the height diamond at the lower editor edge continuously extends the
page and scrolls it with the handle, so a long layout can be made in one
gesture.
The background layer is fixed behind the entire editor viewport through that
scrolling range. Its compact dark color UI is a real in-panel
saturation/value surface and hue rail, not an invisible native color input
that opens a second browser popup. Its current hue has a visible, high-contrast
rail marker. Color gestures preview the Canvas at every pointer move and make
one durable background command on release. A Picture retains the currently
selected solid color as its base layer; the Picture settings panel is itself a
dimmed image preview with a centered numeric opacity scrubber and circular
remove action, which previews opacity over that color during drag and commits on
release. The compact borderless blue diamond floats above the lower layout edge, and its
short-layout geometry maps the visible lower edge one-to-one to pointer movement
so a designer does not need repeated drags. **Guides** in the bottom-right tool
dock opens a compact Readymag-style **Guides / Grid** panel whose **Width
centered** value controls the Desktop base width or Mobile sparse override. The
Guides tab controls the vertical column overlay (count, gutter, margin) and
horizontal row overlay (step); Grid controls its own columns and row size. The
lower Guides, Grid, Snap, and Sizes controls respectively toggle visible
guides, the grid, grid snapping for direct manipulation, and selected-widget
dimensions. These editor overlays are durable design intent but remain
Studio-only DOM. **Scale layout**, however, is a Viewer-facing page property:
it centers and scales the page until its width or height first fills the
available viewport, capped by `Limit scale at` for the longest rendered edge.
It is therefore shared by Canvas, Preview, and published Viewer output.

**Preview presentation shell:** the Canvas eye now enters a separate
non-editable, full-viewport authenticated Viewer surface. It clears selection,
floating editor panels, asset trays, guides, and all Canvas hit targets before
mounting the same `/api/preview` renderer output used by the project thumbnail
and owner Preview route. A compact Readymag-style action strip remains above
the page: Publish invokes the existing immutable-revision command; the eye
opens Desktop/Tablet/Mobile preview settings; Share & Submit offers Copy Link
only after a revision exists; and the pencil restores editing. The desktop,
tablet, and mobile frame selectors and Stack all pages vertically option change
the session-local preview presentation, while the remaining toggles establish
the viewer-settings UI. Persisting those toggles into public-viewer navigation,
branding, and progressive-media behavior remains P1 viewer-configuration work;
the preview page content itself already comes from the shared published-page
renderer rather than Canvas DOM.

**Persisted and rendering contract:** project schema v5 retains the discriminated
page background, bounded guide settings, and v4 project-scoped 22-slot nullable
color library. It adds persisted Guides/Grid controls: `scaleLayout`, a bounded
`scaleLimit`, grid visibility/columns/row size, snapping, and size readouts;
migration preserves valid v4 palettes while supplying the new defaults. The
command layer owns four narrow operations: `set-page-background`,
`set-page-layout`, `set-page-guides`, and `set-project-color-library`.
The App request schema mirrors those discriminators/ranges instead of accepting
an arbitrary page JSON patch. Every partial command schema must require at
least one editable field beyond its discriminator and routing fields, rejecting
empty style/content updates at the HTTP boundary. Desktop layout size changes update the base
Canvas; Mobile changes remain sparse overrides. Canvas, authenticated Preview,
and public Viewer all receive the same resolved background and immutable media
context from `@steadymag/renderer`; Canvas suppresses the nested Viewer backdrop
because it owns the viewport backdrop itself, so translucent images composite
once in every surface. Only the media URL resolver differs by trust boundary.
Older image-background documents gain their former Canvas color
and full opacity during migration. Studio draft operations are tied to their
initiating project ID, so a late save, recovery reload, or publish response
cannot overwrite a project opened through a newer route. The Studio busy state
is reference-counted across independent route loads, writes, publishing, and
media uploads, so an older completion cannot unlock controls while a newer
operation is active. Background uploads also capture their project/page before
awaiting the asset API and abandon their page mutation when navigation changes
that ownership. The workspace library similarly drops superseded refreshes and
invalidates outstanding reads on unmount.

The project color library deliberately persists physical slots rather than a
compact array: two large rows (four slots each) and two compact rows (seven
slots each) match the editor palette and let a designer move a saved color into
an otherwise empty prominent slot. A command rejects the wrong slot count,
non-six-digit colors, and duplicate colors after case normalization. The color
panel previews and applies a clicked swatch through the existing page-background
command, while an independent palette command saves additions, removal, and
drag/drop swaps. “Project” is functional now; “Global” remains visual-only
until a workspace-level token model, permissions, and cross-project update
semantics are specified.

The revision asset manifest now distinguishes image and video entries and
collects Picture-widget media plus page-background media. A background asset
must be ready, have the expected image/MP4 kind, and belong to the active
workspace before save/preview/publish resolution succeeds. Draft MP4 sources
are available only through the authenticated workspace route; public source
delivery requires a revision-reference row and uses an immutable version URL.
Historical image-only revision manifests are normalized when read so schema-v3
support does not break already-published Pictures.

**Proof requirements and evidence:** document tests cover v1/v2/v3/v4-to-v5
defaults, preserved v4 palette slots, all four authoring command families,
grid/scale bounds, and Desktop/Mobile size resolution. Renderer tests cover
viewport color, responsive background images/slides, focal position,
reduced-motion fallback, local video markup, the Canvas's one-backdrop
composition, and scale-layout document markup. Asset tests cover MP4 signature
rejection, workspace isolation, public-before-publish denial, manifest typing,
object cleanup, and public source access after a revision reference. The browser
journey changes color through the compact background picker, reveals and directly
edits height, proves the delayed height-readout cooldown, drags height, changes
centered width, toggles Guides/Grid/Snap/Sizes, verifies a scaled Canvas and
Preview, verifies Preview removes Canvas authoring chrome while exposing the
compact settings/share/edit controls, chooses image and slideshow backgrounds,
uploads an MP4, publishes, and proves the public revision uses the stored width
and authorized immutable video URL.

**Deliberate boundaries:** this is not the full P0.4 snapping system or P1.4
video widget. Grid snapping is intentionally a predictable nearest-grid step,
not yet snapping to arbitrary rulers, widget edges/centers, alignment
distribution, or a draggable guide system. Per-background layout overrides,
slideshow reordering/transitions, video transcoding/posters, and media
deletion/garbage collection remain separate increments. Page backgrounds are
currently shared across layouts, while centered width/height are layout-specific;
add responsive background overrides only with the general responsive-style
override contract so this feature does not invent a second inheritance system.

**Next executable gate:** complete the remaining safe routing core of P0.3:
add parent-page relationships and hidden/draft page state, resolve the resulting
nested route tree in Canvas/Preview/Viewer, and make page deletion surface and
repair inbound links before it becomes destructive. Preserve the now-shipped
typed title/slug/duplicate/reorder/delete commands as the only persistence seam;
do not widen motion, templates, or arbitrary layer operations until multi-page
routing and link integrity are authoritative in Canvas, Preview, and Viewer.

**Verified 2026-08-24:** the full workspace builds and typechecks; all 43 unit
and API tests pass. A fresh disposable Compose browser proof exercises the color
surface and hue rail while the pointer remains down, proves the rendered hue
marker, verifies the height diamond centre tracks the pointer during a drag,
and confirms Picture opacity visually changes before its one release-time
save. It then continues through centered-width editing, both guide overlays,
slideshow/video selection, publishing, and public media authorization. The
exact `steadymag-e2e-live-background` containers, network, and PostgreSQL/
SeaweedFS volumes used for that proof were removed afterward.

### 6.7 Implementation increment — typography workflow and project font adoption

**Implementation status (2026-08-29): complete for the bounded self-hosted
catalogue.** The Readymag-style Text rail now performs an observable fade-out,
swaps root/Edit actions only after the exit completes, and fades the submenu in.
The typography panel presents editable and scrub-able font size, pixel line
height, and tracking. A chain toggle preserves the current size/line-height
ratio in either edit direction; when unlinked, each control preserves the other
pixel metric while translating back to the canonical line-height multiplier.

The font-family action opens a dedicated, scrollable desktop-font panel.
Chromium's `queryLocalFonts()` capability is requested only from that explicit
designer action and only family/style metadata is retained. Desktop-only faces
are shown but cannot be authored, because a local desktop licence and the
visitor's available fonts are not publish-safe assumptions. Browsers without
the capability receive the same project-font panel without the local inventory.
The footer opens a portal-based Google-font library with search, category,
variable, and language filters; custom upload remains disabled under the P0
licensing boundary.

The reviewed instance catalogue is expanded from the starter three to ten
Google/OFL families through locked Fontsource packages. Each face remains
same-origin, hash-verified at App startup, licensed in the repository, and
emitted by the shared renderer only when used. Project adoption persists as an
ordered optional `settings.fontLibrary`; absent schema-v5 data resolves to the
original starter list. `set-project-font-library` and its scoped inverse join
font adoption plus selected-Text style changes into one command-history entry.
No Viewer request reaches Google Fonts.

**Evidence contract:** unit tests cover local metadata enumeration, linked and
unlinked metric conversion, unknown/duplicate library rejection, and exact
inverse-command round trips. Browser coverage observes both rail transition
phases, direct typography input, desktop-only rejection, adoption from the
Google-font modal, same-origin Canvas rendering, and existing WYSIWYG/Preview/
published parity. Runtime package hashes continue to be checked whenever the
App boots.

## 7. Deliberate early exclusions

Do not block the first self-hosted release on a public template marketplace,
payment platform, Figma import, real-time CRDT collaboration, arbitrary
unrestricted JavaScript or server-side plugins, commercial/proprietary font
licensing, or an AI feature.  Owner-approved public JavaScript, safe embeds, and
approved free-font providers are P0 requirements; unrestricted code is not.
Real-time concurrent editing is not merely deferred: it is out of scope unless
the client deployment profile changes.  The client plugin SDK is also
evidence-gated rather than presumed necessary.
The exclusions are valuable, but none is required to demonstrate the defining
workflow: art-direct a multi-page site on a freeform canvas, tune it for device
layouts, and publish it under the operator's own control.

## 8. Open-source landscape: closest products and why none is a drop-in Readymag replacement

**Research scope and conclusion (expanded second pass, checked 2026-08-16).**
This is not a list of only the usual Webflow alternatives.  It now covers visual
site builders, WordPress builders, multimedia-story publishers, CMSs with visual
or inline editing, static/Git CMSs, embedded-editor frameworks, and freeform
design tools.  The list intentionally includes mature products, newer projects,
and important near-misses so that an apparently missing competitor is not
mistaken for a missing category.

No assessed project is a drop-in, fully self-hosted Readymag equivalent that
combines freeform art direction, Readymag's device-layout semantics, its
editorial motion model, project/viewer publishing, and team/workspace operations
in one mature product.  The closest products solve substantial parts of the
problem, but all require a deliberate trade-off or a large compatibility layer.

"Closeness" below is qualitative and measures closeness to the intended
SteadyMag/Readymag product—not source-code quality, project health, popularity,
or general usefulness.  The weighting is deliberately design-led: freeform,
type-led composition and non-code interaction/motion count for roughly 60%; a
complete self-hosted public publishing lifecycle counts for roughly 40%.  A high
score does **not** mean a project is safe to fork: license, maturity, operational
fit, package boundaries, and the target's data model must each pass separately.

The main table contains products whose relevant core is under a recognized
open-source license, except where the row clearly marks a package/license caveat.
Section 8.12 records a deliberately excluded source-available product, because
"free to try" and "open source" are not interchangeable for this project.

### Cost and self-hosting status (checked 2026-08-16)

**Terminology:** “free” here means the relevant source/core can be used without
a license subscription; it never means that servers, domains, storage, outbound
email, proprietary fonts, AI APIs or operator time are free.  “Full” means the
operator can run the editor/data service and publish viewer themselves.  “Output
only” means the public site can be hosted independently, but the visual editor is
not a practical production self-host deployment.  A paid cloud tier or optional
commercial feature is called out so it cannot quietly become a product
dependency.

| Product | Free / paid status | Can it be self-hosted? |
| --- | --- | --- |
| **Instatic** | **Free OSS (MIT)**; no paid product tier is assumed in this plan. | **Full: yes.** Its own Bun service runs the editor, CMS, media, forms and publisher; operator supplies SQLite/PostgreSQL and infrastructure. |
| **Webstudio** | **Free AGPL Builder/core** and free cloud tier; **paid** Cloud Pro/Team features exist, and optional packages have separate terms. | **Output: yes; editor: limited.** Generated projects can self-host; the docs say production Builder self-hosting is difficult and not currently recommended. |
| **Silex** | **Free OSS (AGPL)**; project states all features/no premium tier. | **Full: yes.** Docker, Node or CapRover; normal infrastructure and any connected CMS remain the operator's responsibility. |
| **Pageflow** | **Free OSS (MIT)** source; vendor also sells a managed hosted service. | **Full: yes.** Requires operating a Rails environment; self-hosting is explicitly supported. |
| **Elementor (free core)** | **Free OSS (GPL-3.0)** core; **paid** Elementor Pro is needed for documented advanced motion and other features. | **Full, with WordPress: yes.** Self-host WordPress plus the free plugin; parity relying on Pro is no longer all-free. |
| **Brizy (free core)** | **Free OSS (GPL-3.0)** core; **paid** Brizy Local/Cloud Pro products add capabilities. | **Full, with WordPress: yes.** Free core runs as a WordPress plugin; its cloud offering is not required. |
| **Vvveb CMS / VvvebJs** | **Free OSS:** CMS is AGPL and standalone VvvebJs is Apache-2.0. | **Full: yes.** Run the CMS with its supported PHP/database stack; standalone builder needs an application around it. |
| **Webiny** | **Free OSS base** with package/directory license boundaries; AWS infrastructure costs and any commercial services are separate. | **Full, AWS-shaped: yes.** Deploys in the operator's AWS account using Lambda, DynamoDB, S3, CloudFront and Pulumi—not a simple portable server. |
| **GrapesJS** | **Free OSS (BSD-3-Clause)** framework; third-party plugins/support can differ. | **Framework, not product.** Host the application built around it; no ready-made self-hosted workspace/publisher exists. |
| **Plasmic** | Open-source source surface plus a commercial hosted platform; exact package/license and feature entitlement require a separate audit. | **Unclear as turnkey product.** Source can be studied/run, but no supported production self-host Studio path is relied on in this plan. |
| **Puck** | **Free OSS (MIT)** React library. | **Framework, not product.** The host application must provide users, storage, publishing and infrastructure. |
| **OpenPage** | **Free OSS (MIT)**; optional AI generation incurs the chosen model/API cost. | **Local/self-run editor: yes.** Output is standalone HTML; it is not a full multi-user server product. |
| **Microweber** | **Free OSS (MIT)** core; do not assume third-party services/extensions are free. | **Full: yes.** Run the Laravel CMS and its storage/database dependencies. |
| **Raytha** | **Free OSS (MIT)**. | **Full: yes.** Docker or .NET deployment with PostgreSQL/SQL Server and operator-provided storage/SMTP. |
| **Payload** | **Free OSS (MIT)** core; **paid** enterprise offerings include visual editing and support. | **Full for core CMS: yes.** Self-host Node/database; do not count the paid visual-editor capability as a free P0 dependency. |
| **TinaCMS** | **Free OSS (Apache-2.0)** core; TinaCloud has managed free/small-scale and paid service options. | **Yes, with assembly.** Self-host the data layer/auth/indexing and use a Git provider; this is not a one-container visual publisher. |
| **Decap CMS** | **Free OSS (MIT)**; external Git/hosting identity services may cost money. | **Yes, distributed.** The `/admin` app lives with the static site while content/workflow lives in Git; no central editor service is required. |
| **Publii** | **Free OSS (GPL-3.0)** desktop CMS. | **Editor: no shared server. Output: yes.** Authors work locally/offline, then publish static files to a host they control. |
| **WordPress Gutenberg** | **Free OSS (GPL)**; hosting, themes/plugins and managed services can be paid. | **Full, with WordPress: yes.** It is part of a self-hosted WordPress installation. |
| **Penpot** | **Free OSS (MPL-2.0)** core; do not base scope on any optional hosted/support service. | **Full for design files: yes.** It is self-hostable, but it does not publish public websites. |

This cost/deployment map applies name-for-name to the closeness comparison
immediately below.

| Product | Category | Closeness | Why it is close | Why it is not the target product |
| --- | --- | --- | --- | --- |
| **Instatic** | Self-hosted visual CMS | **Closest operational/design candidate: 7/10** | MIT; one self-hosted server with editor, content, media, roles, forms, plugins and publisher; real canvas, parallel breakpoint frames, live editing, reusable visual components, templates and clean static HTML/CSS output. | Its documented design center is components, tokens and responsive frames, not a proven Readymag-style absolute artboard plus typed motion system; it is very new (0.0.x release line), so its wide claimed feature set needs a hands-on parity spike before foundation choice. |
| **Webstudio** | Complete visual website builder | **Closest modern design-builder: 7/10** | Open-source core, extensive visual CSS control, custom breakpoints/tokens/states, exports and deployable sites, plus a real animation system. | CSS/component/breakpoint model rather than Readymag's fixed artboard with shared content + sparse device-layout overrides; production self-hosting of the Builder is documented as difficult/not recommended; optional animation package has a separate proprietary license. |
| **Silex** | Complete static-site visual builder | **Closest self-hostable/freeform-builder mission: 6/10** | AGPL, Docker/Node/CapRover self-hosting, static export, CMS connections, graphical stage with exact X/Y/size editing, mobile mode and custom fonts. | GrapesJS/HTML/CSS-oriented workflow with containers/sections; no evidenced Readymag-equivalent viewer model, per-widget animation choreography, project workspace/collaboration, or shared-content-per-layout model. |
| **Pageflow** | Multimedia storytelling publisher | **Closest editorial-storytelling alternative: 5/10** | MIT, self-hostable Rails application; inline composition of image, audio, video, embeds and rich media; responsive full-screen story presentation, media pipeline, accessibility aids and team publishing. | It is a constrained narrative format with opinionated responsive behavior—not a blank, free-positioned page designer.  Its own product says browser entries cannot be exported as a self-contained format, so it also misses the target's static-export goal. |
| **Elementor (free core)** | WordPress visual builder | **Capable design reference, constrained product fit: 5/10** | GPL-3.0, self-hostable with WordPress; direct widget styling/positioning, device-specific values, global styles, history, inline controls and a deep ecosystem. | Its structure is WordPress containers/sections/widgets, not an artboard document.  Its more ambitious motion effects are documented as Pro, and WordPress/theme/plugin coupling is a poor fit for a self-contained publishing platform. |
| **Brizy (free core)** | WordPress visual builder | **Elegant editor reference, constrained product fit: 4/10** | GPL-3.0; unusually direct contextual editing, global styling, desktop/mobile views, form/media widgets and an approachable visual editor. | Dragging still operates on rows, columns and pre-made blocks; cloud/pro products carry meaningful capability outside the GPL core.  It is a WordPress-page-builder experience, not a general freeform visual publisher. |
| **Vvveb CMS / VvvebJs** | Self-hosted CMS plus standalone builder | **Useful complete CMS alternative: 4/10** | AGPL CMS with simple PHP/database deployment; page builder can edit any element, includes page/template publishing, ecommerce, asset/theme tools, Google Fonts, and simple animation-on-scroll. | The authoring mental model is sections/components/Bootstrap templates and traditional CMS pages, not an artboard-first editorial composition engine.  "Edit anything" is not the same as purpose-built sleek typography/motion tools. |
| **Webiny** | AWS-self-hosted, developer-extensible CMS | **Strong operations reference: 4/10** | Open-source base with package-level license boundaries; visual page editor, asset management, drafts/review/audit workflow and native multi-tenancy in the operator's AWS account. | Explicitly a TypeScript framework built for teams to extend with code; pages render through a developer-owned Next.js frontend and deployment assumes AWS serverless services.  It has neither a freeform artboard nor a simple Docker-style self-host story. |
| **GrapesJS** | Web-builder framework | **Useful substrate, not product: 3/10 as-is; 6/10 as a foundation** | BSD-3-Clause framework with components, blocks, styles, layers, assets, storage, plugins, and export extensions; designed to embed into a CMS or custom builder. | It deliberately supplies editor primitives rather than user/workspace/project/publish/domain systems.  Its component/block/HTML model does not provide Readymag's document semantics, sleek editor UX, viewport model, or motion runtime by itself. |
| **Plasmic** | Open-source visual builder for React/codebases | **Powerful adjacent builder: 5/10** | Visual editing, code components, Figma import, data integrations, permissions, collaboration, high-quality code generation and deploy/export options. | Its center of gravity is React application/codebase integration, reusable components/variants/slots, and headless CMS workflows—not a lightweight self-hosted, fixed-artboard editorial publisher.  Treat its licensing/deployment surface as a separate audit before any reuse. |
| **Puck** | React editor framework | **Useful embedded-editor reference: 2/10 as-is; 5/10 as a foundation** | MIT React component with component configuration, drag/drop, viewports, permissions, history, plugins, and application-owned data. | It turns registered React components into editable content; it intentionally has no opinionated workspace, publishing, asset, freeform design, font, animation, or self-hosted product layer.  Its documented layouts emphasize CSS grid/flex. |
| **OpenPage** | JSON-first self-hosted site builder | **Good document/export reference: 3/10** | MIT visual editor with a typed, diffable JSON site document, a local self-host path and one-file HTML export.  It is a clean demonstration that a visual editor and portable document schema can share one source of truth. | It intentionally offers a finite catalogue of landing-page blocks, layout variants and theme tokens.  There is no freeform canvas, bespoke type system, project lifecycle, viewer model or motion runtime. |
| **Microweber** | Traditional self-hosted drag/drop CMS | **Useful conventional-CMS baseline: 3/10** | MIT Laravel CMS with live-editing, templates/modules, content, users, ecommerce and a visual editor. | A template/module website CMS rather than a designer's artboard; it does not show the responsive composition, typography or motion control needed to prevent the target becoming another square-template builder. |
| **Raytha** | Self-hosted .NET CMS | **Operations baseline: 3/10** | MIT, Docker/Postgres, page-builder widgets, RBAC, SSO, audit logs, revisions, asset storage and an automatically generated REST API. | The visual layer is a drag/drop widget system over Liquid templates.  It is valuable for operational completeness, not for art direction, media choreography or a novel public viewer. |
| **Payload** | Self-hosted TypeScript headless CMS | **Backend/preview reference: 2/10** | MIT, Node self-hosting, typed content, blocks, versions/drafts and iframe live preview. | It is a code-defined CMS/app framework; public visual editing is an enterprise feature and its normal layout builder is registered blocks.  It cannot supply a no-code Readymag-like canvas. |
| **TinaCMS** | Git-backed visual/inline CMS | **Git-editing reference: 2/10** | Apache-2.0, self-hostable backend, Markdown/MDX/JSON/YAML content, GraphQL and opt-in live preview. | Its purpose is editing developer-defined content in a repository, not visually composing pages.  Storage, preview and publishing assumptions are Git/framework-centric. |
| **Decap CMS** | Git-based static-site CMS | **Editorial-workflow reference: 1/10** | MIT single-page CMS for a static site, with config-defined content models and a branch/PR-based draft-review-publish workflow. | It offers forms for structured Git content, not an artboard or designer controls.  It is only relevant as a portability/review workflow reference. |
| **Publii** | Local desktop static CMS | **Offline/static reference: 1/10** | GPL-3.0 desktop CMS that creates static sites offline and deploys to ordinary hosts/SFTP/object storage. | It is theme/post configuration rather than visual page composition and has no shared self-hosted multi-user editor. |
| **WordPress Gutenberg** | Full CMS and block-editor platform | **Complete publishing stack, poor Readymag fit: 2/10** | Mature GPL publishing/revision/plugin ecosystem with a modular block editor, themes, media, permissions, and self-hosting. | Blocks compose document flow and themes; the primary UX is content/site management, not absolute positioned art direction.  Reaching Readymag-like output typically needs a custom theme and substantial custom blocks. |
| **Penpot** | Self-hosted collaborative design/prototyping tool | **Design reference, not site builder: 3/10** | MPL-2.0, production self-hosting, freeform vector design, collaboration, developer handoff, API/plugins, and strong design-tool ergonomics. | It makes design/prototype documents, not deployable multi-page public websites with SEO, routing, domains, forms, viewer settings, media runtime, or static export.  It is a source of interaction-model inspiration, not a product to fork for SteadyMag. |

### 8.1 Instatic — the new closest all-in-one self-hosted candidate, but still not Readymag parity

Instatic is MIT-licensed and deliberately combines a visual editor, CMS, media,
authentication/roles, forms, plugins and publisher in one self-hosted Bun server
backed by SQLite or PostgreSQL.  Its documentation describes a real canvas with
multiple breakpoint frames displayed side by side, an optional full-size live
editing mode, nested modules, reusable visual components with typed parameters
and slots, templates, a token system, static semantic HTML/CSS output, and a
plugin permission model.  Of every project assessed, that is the clearest
operational answer to “self-hosted visual publisher, not merely a library.”

It is nevertheless not safe to call it a Readymag replacement.  Its visible
model is a responsive component tree driven by type/spacing/color scales and
utility classes; Readymag parity requires deliberately divergent artboards,
designer-controlled typography at the individual object level, and a typed
motion/viewer grammar.  The public release line is still 0.0.x, so the extensive
README/docs capability list is evidence of direction, not proof of production
depth.  A candidate evaluation must build the P0 design-gate sample inside it
and test undo, nesting, cross-layout edits, output stability and degraded
publishing paths before adopting even its permissively licensed core.

**Reuse posture:** highest-priority hands-on comparison and potential MIT
reference/experiment; do not replace the target document contract with its tree
model until the art-direction proof proves it can carry it without escape hatches.

Sources: [Instatic repository and architecture](https://github.com/CoreBunch/Instatic),
[MIT license](https://raw.githubusercontent.com/corebunch/instatic/main/LICENSE),
[per-breakpoint canvas documentation](https://github.com/CoreBunch/Instatic/blob/main/docs/features/canvas-iframe-per-frame.md),
[current release list](https://github.com/CoreBunch/Instatic/releases).

### 8.2 Webstudio — closest modern capability set, but a different design model

Webstudio's core is AGPL-3.0-or-later and positions itself as an open-source
Webflow alternative.  Its visual style panel exposes CSS properties including
position, typography, gradients, filters, transforms, states, tokens, and raw
CSS; it supports breakpoint/condition-based responsive styles and animations
with keyframes, scroll/view triggers, multiple animations, and per-breakpoint
disablement.  That makes it the strongest existing match for **sleek visual
output** and a valuable benchmark for inspector provenance (local versus token
versus inherited breakpoint value) and animation debugging.

It is still architecturally different.  Its responsive changes cascade through
CSS media-query breakpoints, whereas the target plan uses discrete artboards
whose content is shared but whose geometry can diverge deliberately.  More
importantly for this project, Webstudio's own docs state that production
self-hosting of the Builder is difficult and currently not recommended, while
hosting generated sites is supported.  Its repository also marks an optional
animation SDK package as proprietary.  Therefore: benchmark it, learn from its
style/animation UX, optionally interoperate through static export, but do not
describe it as a ready-made self-hosted Readymag clone or copy its code without
an AGPL and package-by-package license review.

**Reuse posture:** product/UX reference first; protocol/import interoperability
second; source reuse only after an explicit licensing decision.

Sources: [core repository](https://github.com/webstudio-is/webstudio),
[self-hosting documentation](https://docs.webstudio.is/university/self-hosting),
[style panel](https://docs.webstudio.is/university/foundations/style-panel),
[responsive model](https://docs.webstudio.is/university/foundations/responsive-design),
[animation model](https://docs.webstudio.is/university/core-components/animation-group).

### 8.3 Silex — closest free/libre static-site builder and freeform reference

Silex is AGPL and offers Docker/Node/CapRover self-hosting, static HTML/CSS
output, CMS/GraphQL integrations, plugins, and SEO/project controls.  Its stage
documentation describes drag placement, exact X/Y and dimensions, layer-like
elements, custom fonts, mobile mode, and responsive/container/section helpers.
It is the closest assessed project to the user-facing promise of a free,
self-hosted visual builder that exports ordinary web assets and permits graphical
precision.

The gap is not small: current Silex is GrapesJS-based, so its core abstraction
is authored HTML/CSS/components and its documented workflow includes containers
and sections.  It does not demonstrate the target's device-layout inheritance,
artboard viewer/navigation controls, first-class multi-step animation/choreography,
global-above-page widgets, teams/roles/comments, or publish-revision model.  It
may be the fastest way to evaluate whether existing freeform tooling is adequate
for a smaller product, but bending it into full Readymag parity risks creating a
large fork of its editor and storage assumptions.

**Reuse posture:** strongest candidate for a time-boxed proof-of-concept or
static-export interoperability; not a drop-in platform.  AGPL makes a clean-room
feature/specification comparison safer than copying modules into a differently
licensed SteadyMag core.

Sources: [Silex repository and feature list](https://github.com/silexlabs/Silex),
[self-host/developer documentation](https://docs.silex.me/en/dev),
[stage and property model](https://github.com/silexlabs/Silex/wiki/Editor-UI),
[position/size workflow](https://github.com/silexlabs/Silex/wiki/Getting-Started-With-Silex-Website-Builder).

### 8.4 Vvveb CMS and VvvebJs — strongest all-in-one self-hosted CMS comparison

Vvveb CMS is an AGPL self-hosted CMS with PHP and MySQL/PostgreSQL/SQLite
deployment paths, visual page/template editing, ecommerce, custom fields, and a
plugin/theme ecosystem.  Its VvvebJs builder is available separately under
Apache-2.0; it offers components/blocks, assets, code editing, export, fonts,
widgets, and simple scroll animation.  Vvveb's own developer docs say its
builder can edit any element and place elements anywhere, which makes it an
important practical baseline for self-hosted publishing operations.

However, the product organizes user work as sections, components, blocks,
themes, and CMS templates.  It can create sophisticated sites in a capable
user's hands, but its first-order problem is conventional content/ecommerce
site management—not the art-directed page-as-composition workflow.  The target
should study its installation, database-backed CMS, ecommerce boundary, and
plain-HTML theme delivery; it should not let its Bootstrap/section vocabulary
pull SteadyMag back toward the square-template builder model users are avoiding.

**Reuse posture:** operational/self-hosting and CMS benchmark; VvvebJs is a
permissive reference for generic builder mechanics, but it is not a substitute
for the target document and renderer contracts.

Sources: [Vvveb overview](https://www.vvveb.com/docs/introduction),
[page-builder model](https://docs.vvveb.com/cat/page-builder),
[VvvebJs developer documentation](https://www.vvveb.com/developer/vvvebjs-page-builder),
[standalone VvvebJs repository](https://github.com/givanz/Vvvebjs).

### 8.5 Pageflow — the important multimedia-storytelling near-miss

Pageflow is an MIT-licensed Ruby on Rails publishing system, created for rich
digital storytelling.  It can be self-hosted and its inline editor combines
images, audio, video, text, infographics and embedded media.  Its published
story renderer includes responsive full-screen media, media conversion/quality
variants, 360-degree media support, localization and accessibility controls.
It is the strongest researched example of a mature open-source product that
shares Readymag's editorial, image-rich, interaction-conscious *output* rather
than merely sharing website-builder controls.

The creative freedom is still deliberately constrained: Pageflow's page types
and responsive behavior protect a narrative format instead of allowing arbitrary
composition.  Its own FAQ also says an entry cannot be exported as a
self-contained browser artifact because of its many formats/functions.  This is
useful evidence that multimedia publishing, responsive storytelling and portable
static output are individually tractable but must be designed together in
SteadyMag.  Borrow its media-pipeline and accessibility acceptance tests, not its
content format.

**Reuse posture:** best benchmark for long-form immersive storytelling, media
transcoding/variants and publish-quality viewer behavior; not an editor
foundation for arbitrary visual layout.

Sources: [Pageflow product and media behavior](https://www.pageflow.io/en/),
[self-hosting and export boundary](https://www.pageflow.io/en/pricing/),
[source repository](https://github.com/codevise/pageflow),
[MIT package license](https://rubygems.org/gems/pageflow/versions/17.0.4).

### 8.6 Elementor and Brizy — visually polished WordPress builders with a structural ceiling

Elementor's GPL-3.0 core is the most serious WordPress visual-builder benchmark.
Its editor exposes content/style/advanced controls close to the selected widget,
including positioning, layout, typography, transforms, responsiveness and
history.  The underlying API explicitly supports different values by device.
Its Pro product adds scrolling, mouse, parallax and entrance motion effects,
with reduced-motion support.  Brizy's GPL-3.0 core is another worthwhile editor
UX reference: contextual controls stay near the selected object, with global
styling, device views, media/forms and undo/redo.

These products prove that a direct editor can feel polished without requiring a
design tool, but they also expose the ceiling the target must avoid.  Their
document structures remain containers, rows, columns, widgets and pre-made
blocks inside a WordPress theme and plugin lifecycle.  Elementor's richer motion
is Pro; Brizy likewise has cloud/local Pro offerings.  Therefore neither meets
the project's requirement for an all-free, self-hostable product that gives a
designer unconstrained composition and motion as first-class primitives.

**Reuse posture:** study contextual inspector density, keyboard/history, global
styles and per-device-control affordances.  Do not import WordPress builder
semantics, let paid-tier boundaries quietly redefine scope, or model an artboard
as a stack of rows/columns.

Sources: [Elementor GPL core](https://github.com/elementor/elementor),
[Elementor widget controls](https://elementor.com/help/how-do-i-edit-elementor-widgets/),
[Elementor responsive-control API](https://developers.elementor.com/docs/editor-controls/responsive-control/),
[Elementor Pro motion boundary](https://elementor.com/help/motion-effects/),
[Brizy GPL core and editor model](https://github.com/ThemeFuse/Brizy).

### 8.7 Webiny — sophisticated self-hosted CMS operations, intentionally developer-first

Webiny is an open-source TypeScript content platform hosted inside the operator's
AWS account.  It provides a visual drag/drop Website Builder, file management,
draft/review/scheduled-publish workflows, audit trails and native multi-tenancy.
Its source's top-level license is MIT while named directories/packages carry
their own terms, so any reuse needs the same package-level review required for
Webstudio.  It represents perhaps the most complete researched answer to tenant
isolation, governed publishing and extensibility in a visual CMS.

It is not comparable as a designer tool.  Its website builder renders
developer-created React components through a Next.js SDK; its architecture is
explicitly AWS Lambda, DynamoDB, S3, CloudFront and Pulumi rather than a
portable, simple self-hosted deployment.  Treat it as a scale/governance
reference, not a way to avoid building the artboard renderer.

**Reuse posture:** study tenant boundaries, workflow/audit models and the
separation of content authoring from a public frontend.  Do not inherit its AWS
lock-in or code-defined element requirement unless enterprise multi-tenancy is a
chosen later product direction.

Sources: [Webiny repository and architecture](https://github.com/webiny/webiny-js),
[website-builder setup](https://www.webiny.com/learn/course/website-builder/setting-up-website-builder),
[top-level/package license notice](https://raw.githubusercontent.com/webiny/webiny-js/next/LICENSE).

### 8.8 GrapesJS — a mature editor toolkit, not an owned publishing system

GrapesJS is BSD-3-Clause and explicitly calls itself a multi-purpose web-builder
**framework**.  It provides the familiar primitives—components/blocks, style and
layer managers, code view, assets, local/remote storage, plugins, wrappers, and
an export plugin—and is designed to live inside a CMS or another application.
This makes it a plausible acceleration path for selection, drag/drop, asset
management, and HTML/CSS output, and explains why both Silex and many bespoke
builders build upon it.

Its scope is also the reason it cannot answer the product need alone.  A
SteadyMag implementation built on it would still need the entire project schema,
multi-layout inheritance and renderer, art-directed motion model, public viewer,
publish revisions, domain management, roles, comments, security isolation, and
deployment operations.  A framework integration is only worthwhile after a
spike proves its component/tree model can carry the target's freeform widgets
without constantly escaping to raw HTML/CSS.

**Reuse posture:** best permissive-license candidate for a narrowly bounded
editor spike; do not adopt it as an architectural decision before the project
document and renderer contract are tested.

Sources: [GrapesJS repository](https://github.com/GrapesJS/grapesjs),
[framework introduction](https://grapesjs.com/docs/),
[API/extension reference](https://grapesjs.com/docs/api/).

### 8.9 Plasmic and Puck — powerful React builder foundations, not visual publishers

Plasmic is an open-source visual builder aimed at React/codebase integration. It
offers code components, variants, slots, state/data integration, permissions,
collaboration, Figma import, code generation, and multi-workspace capability.
This is closer than a CMS to a developer-extensible visual platform, and is worth
studying for design-guardrail roles, component registration, data binding, and
production code generation.  Its central abstraction is nevertheless reusable
React components and application integration; that is a different optimization
from a designer starting with a blank artboard and publishing a self-contained
editorial project.  Its repository contains distinct license files, so evaluate
the exact intended deployment and package terms before treating it as a reusable
foundation.

Puck is the intentionally smaller MIT alternative: a React component that turns
application-defined components and fields into a drag/drop editor.  It supports
data ownership, history, plugins, permissions, iframe viewports, and flexible
grid/flex layouts, but its host application owns all storage, publication,
components, assets, and visual language.  That is excellent for embedding an
editor in an existing React product and poor as a shortcut to a Readymag clone.

**Reuse posture:** study Plasmic's codegen/guardrails and Puck's compact,
permissive embedding API.  Neither removes the need to implement SteadyMag's
freeform document/render/publish stack; use them only if React component authoring
becomes a product goal.

Sources: [Plasmic repository](https://github.com/plasmicapp/plasmic),
[Puck repository](https://github.com/puckeditor/puck),
[Puck capabilities](https://puckeditor.com/docs),
[Puck component API](https://puckeditor.com/docs/api-reference/components/puck).

### 8.10 CMS and static-site products — useful systems to learn from, not silent substitutes for the editor

The following projects were researched because they solve a legitimate part of
the target, but their visual layer is intentionally schema, template or
block-based.  They should be evaluated on that narrow merit rather than being
misrepresented as Readymag alternatives:

* **OpenPage (MIT)** is the clearest small example of a typed JSON document that
  is shared by a visual editor, an optional AI endpoint and a static HTML
  exporter.  Its 19 fixed landing-page block types and theme presets make it a
  schema/export reference, not a freeform-canvas candidate.
* **Microweber (MIT)** is a Laravel live-editing CMS with modules, templates,
  users and ecommerce.  It is a conventional full CMS visual builder; use it to
  check the minimum operator expectations, not to determine design semantics.
* **Raytha (MIT)** is a .NET/Docker CMS with widget pages, Liquid templates,
  RBAC, SSO, audit logs, revisions, storage adapters and a REST API.  It is a
  strong operational comparison whose page builder is clearly widget/template
  based.
* **Payload (MIT)** is a self-hosted TypeScript CMS/framework with code-defined
  blocks, versioned drafts and iframe live preview.  Its product distinguishes
  those useful preview capabilities from enterprise visual editing, confirming
  that preview is not equivalent to a no-code canvas.
* **TinaCMS (Apache-2.0)** and **Decap CMS (MIT)** are Git-oriented visual/inline
  CMSs.  Tina edits Markdown/MDX/JSON/YAML with GraphQL and live preview; Decap
  turns configured content forms into commits and, in editorial workflow mode,
  branches and pull requests.  They are useful portability/review models but
  not page-composition engines.
* **Publii (GPL-3.0)** is a local desktop static CMS that can work offline and
  publish to normal hosting targets.  It is a useful independence/offline
  benchmark, but a theme/post product rather than a team self-hosted editor.

**Design consequence:** keep the SteadyMag document model portable and typed,
but never confuse that requirement with a block catalogue.  Portability needs a
schema; art direction needs free geometry, type and motion semantics within that
schema.  The latter must remain P0.

Sources: [OpenPage repository](https://github.com/buildingopen/openpage),
[Microweber repository](https://github.com/microweber/microweber),
[Raytha repository](https://github.com/RaythaHQ/raytha),
[Payload self-hosting/licensing](https://payloadcms.com/get-started),
[Payload live preview](https://payloadcms.com/docs/live-preview),
[TinaCMS repository](https://github.com/tinacms/tinacms),
[Decap CMS repository](https://github.com/decaporg/decap-cms),
[Decap editorial workflow](https://decapcms.org/docs/editorial-workflows/),
[Publii repository](https://github.com/GetPublii/Publii).

### 8.11 Gutenberg and Penpot — useful boundary markers, not direct alternatives

WordPress Gutenberg is a mature GPL block-editor and publishing ecosystem.  Its
strength is modular content and extensibility: pages/posts consist of discrete
blocks with settings, stored in WordPress and extended through plugins/themes.
That makes it a useful comparison for revisions, media, permissions, and
ecosystem governance, but exactly the wrong default layout abstraction for this
product.  A Gutenberg-derived build would have to fight document-flow blocks and
theme conventions to reach artboard-first Readymag behavior.

Penpot is a self-hostable MPL-2.0 collaborative design/prototyping product.  It
is the most relevant reference for the *feel* of a professional freeform design
tool—precise selection, vector editing, collaboration, design files, and
handoff—but it intentionally stops before website publishing.  It has no
project-viewer routing/domain/SEO/form/media-runtime model, so it should guide
editor ergonomics and self-hosting expectations rather than define SteadyMag's
architecture.

**Reuse posture:** benchmark Gutenberg's complete CMS operations and Penpot's
designer UX; neither is an implementation shortcut for public Readymag-like
sites.

Sources: [Gutenberg handbook](https://developer.wordpress.org/block-editor/),
[Gutenberg repository](https://github.com/WordPress/gutenberg),
[Penpot repository](https://github.com/penpot/penpot),
[Penpot self-hosting](https://penpot.app/self-host).

### 8.12 Explicit exclusions and license boundary

**dotCMS is not in the open-source shortlist.** It is a credible functional
reference because it includes a visual editor and broad CMS operations, but new
releases are under Business Source License 1.1, not an OSI open-source license.
The vendor describes it as source-available, with free-use conditions and a
GPLv3 conversion after four years.  That fails the project's present
“open-source and self-hosted” foundation requirement, even though it may be
worth benchmarking its visual-editor and workflow UX.  **Cost/self-hosting:** it
can be self-hosted, but current BSL terms make free production use conditional
(for example, small organizations/qualifying use); other production use requires
a commercial license.  It must therefore be marked **conditional paid/source
available**, never “free OSS.”

**Mobirise is excluded pending a license map.** Its public repository calls
itself an open-source Bootstrap website builder, but the repository page did not
identify a conventional OSS license in this research pass and the commercial
product has paid extensions.  A public repository or a free download is not
sufficient evidence that it can be reused in this project.  Reassess only after
an explicit license for every intended code and theme/extension component is
available.  **Cost/self-hosting:** the desktop app has free and paid-extension
surfaces; it can publish output to a host the user controls, but it is not a
self-hosted multi-user editor service.

The same rule excludes proprietary products such as Readymag, Webflow, Framer,
Wix Studio and Builder.io from the foundation shortlist.  They remain valuable
UX/output benchmarks, but are neither source nor implementation dependencies.

Sources: [dotCMS BSL statement](https://www.dotcms.com/bsl),
[dotCMS license FAQ](https://www.dotcms.com/bsl-faq),
[Mobirise public repository](https://github.com/Mobirise/Mobirise).

### 8.13 Strategic implication and revised foundation decision

The larger research set strengthens, rather than weakens, the plan's focus.
There are mature systems for block/section building, rich media stories, React
component authoring, static-site output, CMS operation, Git review, governed
multi-tenant publishing and professional freeform design.  The apparent gap is
the **combination** of all of these in a self-hosted product whose primary
authoring abstraction is a high-fidelity artboard with designer typography,
intentional device-specific composition, and first-class motion/viewer behavior.

That gap is the product opportunity and the engineering risk.  Before committing
to a ground-up editor or a GrapesJS-based spike, build the P0 design gate from
this plan as a short, fixed proof of concept and compare it side-by-side with
**Instatic, Webstudio and Silex**.  Add Pageflow only as the media/viewer
reference; it cannot pass the blank-artboard test.  The same brief must require:
an intentionally irregular type-led composition, an overlapping media object,
an approved locally served open font, two deliberately different device layouts,
a multi-step or scroll-triggered motion sequence, keyboard-safe editing, a
public viewer link, and static export.  Measure both visual fidelity and the
degree of raw-code escape required.

Choose a foundation only if it preserves all of the following without raw-code
escape hatches: absolute composition, sparse per-layout overrides, approved
self-hosted type, typed multi-step animations, public viewer routing, static
export and durable project history.  Instatic is the first candidate that
deserves a practical evaluation rather than paper comparison; Webstudio is the
strongest visual UX benchmark but fails the current Builder self-hosting bar;
Silex and GrapesJS remain possible editor accelerators only if their tree models
survive the proof.  Otherwise retain the bespoke document and renderer
architecture specified above.  A technical and legal review is required before
incorporating any third-party source; the notes here are product/architecture
research, not license advice.

## 9. Primary research sources

The product behavior above was derived from Readymag's public site and help
documentation, checked 2026-08-16:

* https://readymag.com/
* https://help.readymag.com/hc/en-us/articles/360046274652-Quick-start-guide
* https://help.readymag.com/hc/en-us/categories/7778542446619-Editor-and-Widgets
* https://help.readymag.com/hc/en-us/articles/360022086071-Grid-and-Layout
* https://help.readymag.com/hc/en-us/articles/360053256071-Scale-Layout
* https://help.readymag.com/hc/en-us/articles/15149524826651-Designing-for-mobile-and-tablet-devices
* https://help.readymag.com/hc/en-us/articles/360020527292-Animation
* https://help.readymag.com/hc/en-us/articles/360020527132-Positioning-widgets
* https://help.readymag.com/hc/en-us/articles/360018140512-Blocks
* https://help.readymag.com/hc/en-us/articles/360020843811-Links
* https://help.readymag.com/hc/en-us/articles/360045455132-Shots
* https://help.readymag.com/hc/en-us/articles/360020793111-Form
* https://help.readymag.com/hc/en-us/articles/360029207812-Collaborating-on-projects
* https://help.readymag.com/hc/en-us/articles/360020844171-Adding-custom-code
* https://help.readymag.com/hc/en-us/articles/4403970232091-Mapping-a-domain
* https://help.readymag.com/hc/en-us/articles/360020588752-Viewer
* https://help.readymag.com/hc/en-us/articles/360018417451-Text
* https://help.readymag.com/hc/en-us/articles/360020588132-Publishing
* https://help.readymag.com/hc/en-us/articles/33666976895643-Version-history
* https://help.readymag.com/hc/en-us/articles/360020647452
* https://help.readymag.com/hc/en-us/articles/22293272164507-Single-Sign-On-SSO
