# Feature status and acceptance contracts

This is the concise inventory of what a maintainer may rely on today. The
roadmap in [`../plan.md`](../plan.md) contains broader Readymag-parity work and
must not be used to imply that an unlisted feature is available.

## Implemented product slice

### Workspace and projects

- A self-hosted instance has a locally bootstrapped owner/session and one
  workspace. The root Studio route is a project library, not an editor.
- Projects can be created at the root or in a one-level collection. Collections
  are folders of projects; moving a project preserves its document and history.
- Library cards use the current draft preview. Opening a project enters the
  Studio without a full browser reload.
- Each project begins with one `index` page. Pages can be added, renamed,
  re-slugged, duplicated, reordered, and deleted except for the final page.

### Freeform authoring

- The Desktop artboard is a centered width/height guide, not a clipping region.
  Widgets may be positioned outside it and remain rendered in Canvas, Preview,
  and published output.
- Text, rectangle/ellipse Shape, and Picture widgets are creatable. Geometry
  includes position, width, height, rotation, opacity, reflections, and sparse
  mobile overrides.
- Text supports direct WYSIWYG editing, project-adopted reviewed Google Fonts
  served by the instance, a permission-gated desktop font discovery list,
  linked/unlinked size and pixel line-height scrubbing, tracking, Auto height and
  Fixed-size clipping modes, alignment and LTR/RTL writing direction, rotation/flip, persistent inline
  colour ranges, selection-scoped links/emphasis/decoration, and Readymag-style
  Website URL/page-number/email/phone/anchor/scroll-top/go-back link targets,
  superscript/subscript/small caps plus font-aware OpenType fractions,
  ligatures, and first stylistic set, a broad glyph Insert palette, semantic
  unordered lists, outline, box colour, and opt-in public Text selection. Text
  also supports durable 1–12 column flow with a pixel gap
  and a glyph shadow with colour, x/y offsets, blur, plus optional show/move on
  hover and move on scroll behavior; Canvas, Preview, and public Viewer all
  share the renderer path. Root Text controls also persist a Readymag-style
  visitor **Make draggable** mode: it moves only the visitor's rendered copy,
  never the authored geometry. The root **Animation** menu has the six
  portable Readymag presets (Fade&Scale, Fade In, Scale Big, Move&Fade, Pulse,
  Rotate) across Load/Scroll/Hover/Click triggers. Its **Position** menu
  persists all nine Fix on screen anchors and renders them in an unscaled
  visitor viewport overlay. Its four **Stick to page edges** controls persist
  paired-axis-safe edge distances: top/bottom stay Canvas-relative while
  left/right are screen-relative and scroll vertically with the Canvas, even
  under Scale Layout. **Custom cursor** stores an uploaded project image
  and applies it only while the visitor hovers the configured Text widget.
  **Save to presets** stores a standalone Text snapshot and the Widgets palette
  inserts a fresh independently editable copy. See [Text, typography, and
  colour](text-typography-and-colour.md).
- Selection supports click, Shift-click and Shift-marquee toggling, edge-touch
  marquee intersection, multi-widget movement/nudge/delete/copy, axis locking,
  and alt-drag copies.
  Dock and floating settings interactions preserve it; only a Canvas
  interaction can replace or clear it. Hovering a Canvas element keeps the
  standard pointer and exposes only a non-interactive boundary outline.
- The loaded `DraftSession` supports Ctrl/Cmd+Z undo and Ctrl/Cmd+Shift+Z redo
  for successful draft command batches through reverse-order scoped inverses.
  It never writes a complete document snapshot. Native text-entry controls
  retain browser history; project switches and conflict recovery reset session
  history and cancel queued stale intents rather than replaying them.
- Selection is atomic: its primary widget is always a selected widget or null.
  Route changes reset project-scoped selection, panels, asset choices, preview
  mode, device mode, and unsaved page fields before another project's draft is
  accepted. Canvas and Layers derive from the same selection state.
- The Layers panel lists the actual stack front-to-back. Widget rows reorder
  live as the actual row follows the pointer and crosses another row's midpoint
  in either direction; release persists one normalized z-index order for the
  active device layout. Text rows use authored text content rather than generic names;
  long labels are clipped and fade at the right edge without an ellipsis.
  Every Canvas-selected Text, Shape, or Picture has a matching
  solid-highlighted Layers row; Layers stays open during Canvas selection so
  multi-selection updates live.
  Hover controls appear without changing the row background and persist
  active-layout visibility plus a widget movement lock; lock blocks Canvas
  drag/Alt-drag only, preserving all other editing. Each row reuses the
  corresponding Widgets-palette glyph and colour identity.
- All editor setting controls expose their documented tooltip and shortcut
  without browser focus rings. An active control hides its own tooltip while
  its associated panel is open. Letter shortcuts work from both their produced
  character and their physical Latin key, so alternate keyboard layouts remain
  supported; native editable fields retain their own keystrokes.
- The page-height diamond supports hover readout, direct numeric input,
  pointer drag, and continuous lower-edge growth. The page box stays centered
  while it fits and is top anchored once it exceeds the editor viewport.
- Guides/Grid persists design intent. Scale layout applies the same fit rule in
  Canvas, Preview, and public rendering.

### Backgrounds and media

- Each page background is a solid colour, image-over-solid, image slideshow, or
  MP4 video. Image opacity is over its retained solid base.
- Authenticated JPEG/PNG/WebP uploads are normalized to WebP variants. MP4 is
  stored as an immutable source after lightweight container validation.
- Published revisions snapshot an asset manifest; public media is available
  only when a published revision references it. Draft media remains scoped to
  the authenticated workspace.
- The HSV colour picker previews continuously, has editable RGB hexadecimal and
  0–100 transparency fields plus a draggable checkerboard opacity handle, and
  shares a durable project palette across page backgrounds, Text colour, and
  Shape fills. Its preview is scoped to the owning page/selection and is
  discarded when that owner closes, so a cancelled picker gesture cannot leave
  an unsaved Canvas colour behind.

### Viewing and publishing

- Canvas uses Studio-only selection and controls. Preview disables editing and
  renders the settled, authoritative draft through the same shared renderer as
  the public Viewer; it cannot be opened midway through a queued draft write or
  during the deferred WYSIWYG handoff that immediately precedes that write.
- Static Viewer documents use the renderer's content-hashed browser runtime for
  Scale Layout. The App serves only the manifest-selected asset with immutable
  cache and same-origin CSP policy; the shared pure scale rule remains the
  single source for Canvas, Preview, and public Viewer calculations.
- Publication creates an immutable revision with an asset manifest. Public URLs
  resolve only that revision; a later draft change cannot alter it.
- Public/Preview scrolling is limited by the page box. Editor scrolling reaches
  the left, right, and lower extents of out-of-box widgets but never creates an
  off-artboard region above the page box.

## Intentional limits and non-features

The following are not hidden support promises. Add the necessary model,
commands, renderer, UI, and tests before presenting any of them as supported.

- No real-time multi-user editing, comments, roles beyond the local owner, or
  per-workspace collaboration workflow.
- No tablet-specific layout, page hierarchy, redirects, reusable components,
  grouping, direct numeric/raise-lower z-order controls, arbitrary
  guides, animation timeline,
  custom JavaScript/plugin API, forms/e-commerce/maps, or embedding workflow.
- No user-uploaded or third-party runtime font loading. The expanded Google/
  Fontsource catalogue is local, hash-verified, and reviewed. Desktop-only fonts
  are discoverable but cannot be applied until a matching instance face is
  adopted.
- No media deletion/garbage collection, image crop editor, video transcoding,
  poster generation, or adaptive video encoding.
- No arbitrary rich-text tree, paragraph/list model, arbitrary OpenType feature
  selector, or rich clipboard preservation. WYSIWYG uses a bounded flat range model for
  colours, links, and documented inline marks; pasted rich markup is flattened
  to plain text and native browser bold/italic/underline formatting is
  intentionally suppressed.
- No text-column rules/balancing beyond native CSS flow, selection-scoped
  lists, or general OpenType features beyond the individually
  capability-gated fractions, ligatures, and first stylistic set controls.
- Preview viewer configuration is local Studio UI; public viewer settings are
  not yet persisted as project configuration.

## Fast acceptance probes

Use these after related changes in addition to automated checks.

| Area | Probe |
| --- | --- |
| Draft safety | Make two quick Canvas edits; each persists in order, and a stale response reloads rather than overwrites the newer draft. |
| Rendering parity | Put a rotated widget outside the artboard; it paints in Canvas, Preview, and public output, while public scroll range still ends at page-box bounds. |
| Text | Double-click Text, edit in the middle, colour one selected word, blur, reload, Preview, and publish; the selection-only colour must survive. Open Typography, apply H2, create and edit a custom project Text style, then confirm linked Text updates. Scrub size vertically, unlink and edit line height, scrub tracking horizontally, verify a mocked desktop-only font is absent, adopt Roboto from Library, and verify Canvas/public CSS remains same-origin. |
| Selection | Start a marquee outside the artboard and only touch a widget edge; it must select. Shift-marquee an already-selected member to remove it, then repeat to add it back. Shift-drag, Alt-drag, and Delete/Backspace must retain their documented semantics. Use a synthetic non-Latin `KeyQ`/`KeyS` event to confirm physical dock and guide shortcuts still work. |
| Layers | Drag the lowest Layers row onto the top row, reload, Preview, and publish; the rendered overlap order and active-layout z-indexes must match the panel. Toggle visibility in each layout and lock a row; hidden widgets do not render, while locked widgets cannot Canvas-drag but can still resize/rotate/edit. |
| Background | Change hue/value while dragging and choose image opacity; Canvas/Preview show the retained solid base correctly. |
| Pages | Attempt to delete the only page; it must be rejected. Duplicate/reorder a page then publish and navigate both public URLs. |
| Media privacy | An authenticated draft asset must load through `/api/media`; an unreferenced or draft-only `/media` request must not become public. |
