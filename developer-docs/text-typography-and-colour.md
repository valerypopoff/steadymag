# Text, typography, and colour

## Text rendering model

Text is rendered by the presentation-only `TextWidget` in Canvas, Preview, and public output. Its
stored base style includes bundled Google font choice, size, weight, line height,
letter-spacing, base colour, text alignment, writing direction, sizing mode, vertical anchor,
opacity, and transform geometry. The renderer—not Studio—owns wrapping, Auto
height measurement behaviour, fixed clipping, rotation, and reflections.

Text starts with **Auto height**. The persisted geometry controls x/y/width;
visible height follows wrapped content. In **Fixed size**, the persisted height
is used, overflow clips, and text is anchored to the top or bottom. The Align
panel controls left/center/right/justify plus these modes and anchors. Its
alignment row uses quiet line icons with a blue active icon; only the resizing
modes use the larger filled circular buttons. The separate root **Align**
control positions each selected Text box against the canvas's left edge,
horizontal center, or right edge by issuing ordinary layout-scoped geometry
patches. It does not alter paragraph alignment or introduce an alignment state
outside geometry. The Rotate panel accepts a
centered degree field, applies valid input immediately,
supports vertical dragging, quarter turns, and functional horizontal/vertical
flips.

Outside Edit mode, the root Text rail also exposes Readymag-style **Make
draggable**. It is a durable widget interaction choice, separate from the
Studio Layers movement lock: a saved Text widget gains a hand control in
Preview and the public Viewer, while Studio continues to own authoring moves.
The Viewer runtime applies a visitor-local CSS translate during the drag rather
than mutating document geometry, so a published visitor interaction cannot
change the draft or publication. The transient translate respects Scale Layout
by converting screen-pointer movement back into authored-canvas units.

The adjacent **Position** control has the same durable Viewer boundary. Its
nine **Fix on screen** anchors persist as `viewportAnchor`; Canvas continues to
show and edit the authored x/y geometry, while Preview and public Viewer place
the widget in an unscaled fixed overlay. This is intentionally not a fragile
CSS override within the Canvas: it remains viewport-relative when Scale Layout
transforms the page. **On all pages** is a separate sparse `allPages` intent:
the widget keeps one source page and its resolved widget is composed on every
other Viewer page, rather than being copied into page documents. Document
validation requires an all-pages source id to be globally unique, preserving
valid HTML anchors and link destinations across that composition; a single
atomic command batch may enable the intent while deleting a legacy collision.
Shared widgets
participate in runtime loading and font-face collection, so an animated or
non-default-font source remains fully functional on its destination pages.

**Above pages** is a stronger global-layer control. Enabling it atomically
enables **On all pages** and renders the Text source in a Canvas-relative layer
above every ordinary page widget; disabling it retains the independently chosen
On-all-pages state. The command inverse restores both sparse fields together,
so Undo does not accidentally leave a formerly local widget global.

The four **Stick to page edges** controls persist a sparse `stickyEdges` record
of authored canvas distances. One edge can be active on each axis (top or
bottom, plus left or right); choosing an opposite edge replaces the previous
one so a widget never has an ambiguous stretch rule. Top and bottom remain
Canvas-relative and therefore follow page-height changes. Left and right keep
the widget on the visitor's screen edge while it continues to scroll vertically
with the Canvas. The shared Viewer runtime measures the rendered Canvas after
Scale Layout, so screen offsets and the widget’s vertical position stay in the
same coordinate system without turning Studio selection or geometry gestures
into browser-local state. Studio resolves the same distances for its Canvas,
and geometry edits update the attached edge distance before creating the normal
inverse command, preserving undo/redo exactly. All-pages sources re-resolve
their distances against each destination page, rather than retaining the source
page's right/bottom geometry.
When **Fix on screen** is selected, it takes visitor-facing precedence and the
sticky values remain dormant until the widget is unfixed; this prevents a fixed
overlay from inheriting conflicting right/bottom CSS while preserving the
author's previous sticky choice.

**Save to presets** stores the one selected Text widget as a named, durable
visual snapshot. The Widgets palette can create a fresh placed instance from
that snapshot later; it never reuses the saved widget ID or turns it into a
linked component. Named Text styles are resolved into the saved direct values,
so changing or deleting a style later cannot change a preset unexpectedly.

The root **Custom cursor** control uploads a JPEG, PNG, or WebP through the
existing project-image pipeline and stores only its durable asset-version id.
The asset collector includes that id in Preview and publication manifests;
Viewer then applies it as a CSS cursor only over the configured Text widget.
Clearing the setting deletes the sparse reference and restores the browser's
standard cursor. It never depends on a font, browser-local file path, or a
Studio-only preview URL.

The adjacent root **Animation** control stores either a one-click portable
Readymag-inspired preset or an ordered action timeline per Text widget. It
supports the visible **Fade&Scale**, **Fade In**, **Scale Big**, **Move&Fade**,
**Pulse**, and **Rotate** presets on **Load**, **Scroll**, **Hover**, or
**Click**. Authors can also combine up to 32 ordered **Move**, **Opacity**,
**Rotate**, and **Scale** start states, each with bounded numeric controls.
Adding or editing an action upgrades only that animation to the explicit
timeline; old preset documents remain valid and continue using the compact CSS
path. Load/Scroll run once per rendered page; Hover and Click replay (without
intercepting an inline link). Timeline actions use individual transform
properties, never the authored `transform`, so rotation, flips, opacity, and a
visitor drag offset are restored after every transient frame. The Viewer also
revalidates serialized action data and honours reduced-motion preferences.

When all selected Canvas widgets are Text, compatible style settings apply to
the whole selection in one command batch. Text content stays a single-widget
operation so bulk styling cannot overwrite authored words.

When a named Text style is active, the Typography header retains that style as
the current target even after a direct metric edit detaches the widget's
`styleId`. **Reset selection to style** reapplies the stored definition; **Update
style** promotes the current Text typography into its project-scoped definition
and then relinks the selected Text. This mirrors Readymag's explicit
reset/update affordance without weakening the document-model invariant that an
ordinary direct edit detaches a stale style reference. Workspace-global styles
remain editable through the Global style panel, whose save flow refreshes every
affected project atomically.

## Direct WYSIWYG editing

Double-clicking a Text widget replaces that visual output only at the Studio
composition seam with a native `contentEditable` adapter. The adapter preserves
all widget-level styles (font,
weight, sizing, alignment, wrapping, opacity, rotation, and flips), uses the
text cursor throughout the authored box, and lets browser placement put the
caret where the author clicked. The browser's native `contentEditable` focus
outline is suppressed: Canvas keeps its single rectangular selection frame,
while native caret and text-range highlighting remain visible inside it.

- Blur serializes text plus inline colour ranges and flat inline marks and
  commits one `set-text`.
- Escape cancels editing and restores the authoritative content.
- Native clipboard is preserved while an editable Text owns focus.
- Rich clipboard HTML is flattened to text and native bold/italic/underline
  shortcuts are suppressed. The supported rich layer is a bounded flat range
  model, not arbitrary nested mark-up.
- Moving/resizing/selecting the same widget must not dismiss its contextual
  control panel. Clicking elsewhere is the explicit dismissal action.

## Inline text colour

`TextColorRange` stores a non-empty, non-overlapping range in character-offset
space plus a canonical long-form RGB or RGBA hexadecimal colour. Renderer output wraps ranges in
colour spans. DOM serialization is newline-aware, so line breaks and colour
offsets survive direct editing.

Applying a colour follows this priority:

1. If there is a live text selection inside the active editable Text, recolour
   only that range and preserve ranges on both sides.
2. Otherwise recolour the complete selected compatible Text widget(s), clearing
   every inline colour range so the new base colour applies to every character.

Opening a setting button must preserve a live browser text selection; settings
controls should avoid stealing it before the colour action reads offsets. A
colour operation on an empty (or whole-text) selection is an atomic batch: it
sets the base style and removes the text's inline ranges in the same history
entry. This also applies to every compatible Text widget in a canvas
multi-selection.

`TextContextControls` only captures the browser range and forwards the colour
intent. Studio owns the choice between a range command and the atomic full-text
batch. An unresolved/stale range is rejected instead of widening into a
whole-widget recolour.
While the Color popover remains open, every color-control pointer action
recaptures the browser selection before focus can leave the editable Text. A
non-empty range recolours only that range; a caret has no range, so the next
colour action is whole-widget again. Repeated color interactions while the
popover owns focus retain the most recently captured range.
When a Color-field focus blurs a Text that has unsaved typing, Canvas exposes
that exact serialized text/range value as a pending commit. Studio builds the
colour command from this value and queues it after Canvas's deferred text
commit, so the text write cannot erase a range colour and the colour command
cannot restore an older text snapshot. Pending editor values are keyed to their
page/widget and are discarded on page or project changes, so a deferred colour
intent cannot be replayed against a different draft.
After a successful range-color update replaces renderer text nodes, the saved
offset range is restored as the browser selection. The author can therefore
choose another colour for the same words without reselecting them.
An explicit Canvas/widget selection gesture clears that retained native range;
settings controls do not. This prevents a later whole-text Color action from
accidentally targeting words selected during an earlier edit.
When moving focus from `contentEditable` into an inline Color, Link, or
Advanced control schedules a blur commit, the requested inline command waits
for that specific page/widget commit to settle before it enters the draft
FIFO. This prevents an older DOM snapshot from racing a newer link, mark, or
colour intent and guarantees that the visible final save status belongs to the
author's requested formatting action. Implementation-detail Canvas blur
commits stay silent when they are no-ops, so they cannot overwrite a
contextual action's successful save notice.
The active Color popover remains interactive while the originating Canvas text
commit is pending. Both intents enter the draft FIFO in order, preventing that
necessary focus hand-off from disabling the color field before it can commit.
Applying the widget's base colour to a range is also a range action: it removes
that range's redundant inline override so the characters inherit the base
colour rather than carrying equivalent span markup.
The root Text rail remains mounted while it fades out, then the Edit submenu is
mounted and faded in. This sequence makes the navigation change legible without
overlapping two actionable rails.

`text-colors.ts` validates/compacts ranges and `recolorTextRange()` splits and
merges ranges without losing unrelated inline styling. Do not hand-roll these
operations in Studio.

## Inline marks, links, and glyphs

Text also stores optional flat `marks` alongside `colorRanges`. Each mark has
non-empty character offsets and is one of bold, italic, underline,
line-through, overline, superscript, subscript, small-caps, fractions,
ligatures, first stylistic set, uppercase, capitalize, lowercase, or link. Different
kinds may overlap—so a linked word can also be bold and coloured—but marks of
the same kind cannot overlap. Superscript/subscript and the three transform
marks are mutually exclusive within a character. Adjacent equal marks are
compacted. Links accept either a safe external/contact `href` (`https`,
`http`, `mailto`, `tel`, root-relative, or hash; bare domains normalize to
`https://…`) or a durable structural target. The Readymag-style Link panel is
the compact one-field surface, with a selector for **Website URL**, **Type page
number**, **Email**, **Phone number**, **Anchor**, **Scroll to top**, and **Go
back**. Its initial combined field accepts a URL/bare domain, email, phone, or
one-based page number; choosing a destination type then parses the field only
as that type. Page numbers map to the current page order, contact values become
`mailto:` or `tel:`, and a Website URL/bare domain maps to a safe portable
`href`. The Anchor picker exposes every other widget in the project as a
durable page/widget target;
its labels are authoring aids only, while persistence uses opaque IDs. Scroll to
top and Go back apply their semantic action immediately because they have no
free-form payload. Other values commit on Enter or a dirty-field blur; simply
opening/closing the panel never removes an existing link, while an empty edited
field is the explicit unlink action. Full-document validation rejects missing
page/anchor targets. This is validated in `text-marks.ts` and again when a
document is loaded. A page field never quietly turns `2nd` into page 2.

The shared renderer segments Text at both colour and mark boundaries, then
emits stable `data-sm-text-*` attributes. Studio's native editable adapter
round-trips those attributes back to the same offsets, so a direct edit cannot
erase an unrelated link or emphasis mark. `set-text` has one deliberate
replacement contract: omitted ranges/marks are cleared because a legacy
whole-text write has no trustworthy offset mapping. Any Studio command that
changes base colour, named style, selection colour, link, or inline emphasis
therefore supplies the untouched mark payload explicitly. Inverse-command
history captures both fields.

The Edit rail exposes **Insert** (a scrollable, virtualized Readymag-style glyph
table for printable Latin/Greek/Cyrillic scripts, punctuation, technical
symbols, kana, and presentation forms, plus explicit
normal/no-break/narrow-no-break spaces), **Link**, and Advanced Typography.
A non-empty browser selection gets a flat mark; without a text range, the three
feature controls use the complete selected Text widget so their outcome is
always persistent and unambiguous. Transform, bold/italic, and decoration keep
their existing widget-level fallback behavior when there is no text range. The
OpenType controls are explicitly capability-gated by the exact bundled
Fontsource face: unsupported controls are visibly disabled rather than
serializing an inert mark. The model retains any existing feature mark when a
Text widget switches to a face that lacks it, so switching back cannot destroy
authored intent. The current bounded controls are diagonal fractions,
common ligatures, and stylistic set 1; this is not a general OpenType feature
editor. The Text control rail captures and restores
the logical selection
after a model update for Color and Advanced controls, allowing repeated
formatting without reselecting words. Advanced controls recapture the native
range on their own pointer-down, so a range selected after the panel opened
cannot fall back to the whole Text widget. Link synchronously captures native
selection changes while its popover is open, and also captures the next focus
or pointer interaction before the destination field can replace browser
Selection. It then stores that range as the popover's immutable target. This
lets an author select words after opening Link without the destination field
collapsing, discarding, or widening that selection. A control-captured range
also survives the one browser frame in
which a renderer update replaces marked text nodes; an actual later caret
capture still clears it. Link remains interactive during the originating
Canvas blur hand-off, so Enter cannot be disabled before the captured range is
queued behind that commit. Insert writes through the active native range and dispatches
its ordinary input event; Canvas remains the sole owner of the resulting
draft/commit.

The editable Text surface also forwards its native `select` event through
Canvas to the active Text controls. That updates only the controls' retained
range ref—rather than rerendering `StudioApp` for ordinary caret movement—so a
keyboard or mouse range chosen after an Edit panel opens is available to its
very next action. The control's pointer-down capture remains the final guard
when a button click would otherwise collapse the browser selection.

The shared Viewer converts structural page/anchor IDs into the current public
route at render time. An authenticated Preview instead resolves them to its own
draft preview route with the active layout, so clicking a link cannot jump from
the draft into a stale published revision. Scroll-to-top has a static anchor
fallback and gains smooth scrolling when the runtime is present; go-back is a
semantic runtime action, never a guessed history URL. The shared Viewer
predicate therefore loads the content-hashed runtime for Scale Layout, go-back,
interactive shadows, draggable Text, or a Text animation, and the App uses
that same predicate before it renders HTML. This
keeps Canvas safe to author with a structural target and keeps destinations
correct after a page slug changes.

## Live-audit follow-up: Link styles

The signed-in Readymag editor was rechecked on 2026-08-30. For a linked Text
block, its **Link** control exposes a separate **Project / Global** Link-style
library. A style has independently editable **Link** and **Hover** states,
each containing text colour, underline, underline colour, underline width, and
padding; the initial library contains `Default Link Style`. The link panel also
owns the active-link's colour affordance.

SteadyMag now models that separation explicitly. A Text mark still owns only
its durable destination (URL/page/contact/anchor/scroll/back), while its Text
widget may own an optional `linkStyleId`. `settings.linkStyles` stores up to
100 named Project Link styles; omission is compatible with existing documents
and resolves through the stable `standard:default-link` fallback. Updating
`linkStyleId` is intentionally not a typography mutation, so it never detaches
the Text from `styleId`.

`set-project-link-styles` is the authoring command and its narrow
`restore-project-link-styles` inverse distinguishes an omitted legacy library
from an explicit empty one. Removing a local style clears every affected
`linkStyleId` in the same command batch. The Global tab is backed by the
versioned `workspace_link_style_libraries` table and its `GET`/`PUT`
`/api/workspace/link-styles` contract. Global changes use the existing
workspace-first/project-second lock order, materialise the definitions into
each project, and detach only references to a deleted Global style. A fresh
project reads Text and Link Global libraries under that same workspace lock.
The same removal transaction clears stale references in reusable Text widget
presets, so a later preset insertion cannot fail document validation.

The shared renderer calls `linkStyleForId` for every Text widget and emits one
inline CSS-variable contract for each link. The Viewer stylesheet then provides
native normal/hover colour, underline, width, and padding behavior. Canvas,
editable Text, authenticated Preview, and published Viewer therefore render
the exact same link DOM and appearance without Studio-only CSS. The Link panel
keeps its destination picker and adds a **Styles** route with Project/Global
tabs, default/custom style application, create/edit, duplicate, move-to-Global,
and removal workflows. Its editor separately exposes **Link** and **Hover**
states; numeric underline width and padding use the shared draggable/typeable
number primitive.

## Shared colour picker and library

The page-background picker, Text colour picker, and Shape-fill inspector are
one reusable component and must retain the same interaction rules:

- HSV saturation/value field, hue rail with a visible current-hue tick, and
  continuously previewed pointer updates. Its controls capture a drag pointer,
  so an outside release still commits the shown colour and cancellation restores
  the saved colour;
- editable six-digit RGB hex field; a complete valid value previews immediately,
  Enter or blur commits, Escape/invalid values restore. Merely focusing then
  blurring an unchanged field is a no-op; it must never recolour a retained
  Text range or add history. A user edit or palette click is the explicit
  colour choice for the current range or whole widget. The field expands a durable shorthand colour for
  display;
- checkerboard transparency rail with a pointer-captured circular handle and a
  real 0–100 numeric field. It previews pointer/type changes, commits once on
  release/Enter/blur, and cancels on Escape/pointer cancellation. `100` stores
  compact opaque RGB; lower values store `#RRGGBBAA` for a Text base, selected
  Text range, Shape fill, or page colour. Opacity-only edits preserve the
  exact authored RGB channels rather than round-tripping through the
  whole-number HSV marker coordinates. The 184px picker keeps the handle and
  its readout aligned and inset from both rail ends, so neither is clipped;
- project palette with 22 fixed nullable slots, enabling stable large and small
  colour circles and drag reordering;
- `+` saves the active colour, the four-circle trigger appears after the first
  saved colour, clicking a palette swatch applies it, and an occupied selected
  swatch can be removed.

Colour library changes use `set-project-color-library`, isolated from page
background/text style commands so the component remains reusable by future
widget controls. A Text range colour choice remains interactive during the
deferred Canvas text hand-off, but palette mutations are independently fenced
until the draft session is idle: each one writes the complete ordered palette,
so allowing a stale local palette snapshot to race another palette write could
discard a swatch change.

Page and Shape HSV/hex updates are local previews until a release, Enter, or
blur commits one durable command. A preview is scoped to its page plus its
selected widget IDs and is cleared on selection/panel/control changes. This
prevents a pointer-captured picker that is dismissed by docking elsewhere from
leaving an unsaved colour visible on Canvas. Shape fill therefore has the same
live preview, cancellation, palette, batch-application, and undo/redo behavior
as a page base colour; it does not use a native browser colour input.
Text has no local style preview: its logical range is restored only after a
durable Text update. Cancelling its control therefore cannot revive a range
after the author has explicitly clicked another Canvas target.

## Bundled Google font catalogue

The instance catalogue provides reviewed Google Fonts through locked Fontsource
packages. It includes the three starter faces plus Roboto, Open Sans,
Montserrat, Noto Sans, Raleway, Poppins, and Lato. Every record carries provider,
OFL licence, category, languages, available weights, variable/static status,
package asset, and SHA-256. `fontId` is the durable identifier; fallback family
names are canonicalized by the command layer. The App verifies every asset hash,
serves same-origin font and licence URLs, and the renderer emits only the faces a
page uses. Preview and public Viewer never contact Google or another font host.

`settings.fontLibrary` is the ordered, project-adopted subset. It is optional on
older schema-v5 values; absence resolves to the original three starter fonts.
Every persisted `Text.style.fontId` must belong to that effective subset. This
prevents a direct command from referencing a known instance font that was never
adopted, and prevents removing a font that a Text widget still uses.
`set-project-font-library` persists adoption and has a representation-preserving
inverse. Adopting from the Studio modal and applying the face to the compatible
Text selection is one command batch, so one user gesture has one undo entry.

The font-family panel contains only the current project’s adopted bundled Google
faces. It never enumerates desktop fonts, because a locally installed face is
not automatically portable or licensable for publication. The Library is the
only place to browse the reviewed Google catalogue; choosing **Adopt font** (or
**Use font**) there applies the face to the selected Text widgets and records it
in the workspace’s remembered Library. This preference is deliberately outside
the document command history: importing a document, undoing a command, or using
another existing project font does not change the defaults for later projects.

`ProjectService.createProject()` starts every blank document with **Roboto** as
the standard bundled Google font, followed by the workspace’s remembered
Library choices in adoption order. Thus an empty workspace always has one usable
face, and a later blank project reuses the Google faces explicitly chosen from
Library in any earlier project in that workspace. Invalid or duplicate stored
IDs are ignored defensively. Custom font upload remains deliberately disabled.

## Typography control contract

The typography panel presents font size and computed pixel line height even
though the document stores line height as a multiplier. The conversion boundary
is `pixelLineHeight = fontSize * lineHeight`; renderer storage is never changed
to a second unit. The multiplier is strictly positive, matching the one-pixel
minimum exposed by the pixel control even for very large type.

- Font size and pixel line height are always whole CSS pixels. Direct input,
  scrubbing, and every derived upper-chain update round to the nearest pixel
  within the inclusive **1–999 px** range. Vertical scrubbing uses two pointer
  pixels for each metric unit so these large values remain controllable. The
  document still stores line height as a
  multiplier, recalculated from those two rounded visible values, so the
  Canvas, saved draft, and displayed controls cannot disagree.
- Enabling the upper chain captures the currently visible font-size/line-height
  ratio. With the chain active, changing font size changes pixel line height by
  that ratio; changing pixel line height changes font size by the inverse. A
  derived result is rounded before becoming the chain's next visible ratio.
- With the chain inactive, changing one metric preserves the other's current
  pixel value and recalculates the persisted multiplier when necessary.
- The metric ruler is a separate central bar. Its two dots are positioned from
  the exact same 1–100 scale coordinate as their adjacent font-size and pixel
  line-height values, within an inset active track that leaves a clear gap from
  both lock buttons at the scale endpoints. When the upper lock is active, a
  single SVG path with round endpoints joins the dots without seams and both
  values are blue. Metric positions update without easing during direct input
  and scrubbing, so their displayed numbers, dots, and connector remain in
  sync with fast pointer movement. The upper round lock
  touches the bar's top edge; its left and right glyphs identify Font size and
  Line height.
- The lower round lock touches the bar's bottom edge and links nonzero letter
  spacing to font size. While active, every font-size change (including one
  caused by the upper line-height lock) scales tracking proportionally and
  previews/persists it in the same style patch. It is disabled at zero spacing;
  active linked values are blue.
- Font size and line height accept direct input and vertical scrubbing. Letter
  spacing accepts direct input and horizontal scrubbing. Valid metric and
  weight edits immediately preview on every input/pointer update in the
  selected Canvas text; the one resulting command persists on release or
  blur/Enter, so fast adjustment neither waits on the network nor creates a
  history entry per pixel. Escape, pointer cancellation, and invalid input
  restore the authoritative value. Font-size and line-height numbers move on
  a visual 1–100 ruler: 1 is the lower endpoint, 100 the upper endpoint, and
  larger values remain at the upper endpoint while preserving their true value.
- New Text widgets start with **0 px** letter spacing. Existing authored
  widgets and fixtures retain their own tracking; this is a creation default,
  not a migration that silently changes an established composition.
- A variable face exposes a continuous one-unit Weight runner across its declared
  CSS range, with immediate preview while it is dragged. A static face instead
  shows a conventional named-weight dropdown (Normal, Medium, Bold, and so on)
  containing only its packaged weights. This capability is shared with document
  validation: intermediate values are valid only for variable faces. The large
  Google-font library filters the instance catalogue by search, category,
  variable status, and language, offers functional grid and list presentations,
  then adopts/uses the selected face. It
  registers every catalogue face only while open; Typography otherwise registers
  the active/project-adopted faces. Escape and an outside click close the modal.
- Style, font-family, and static font-variant fields use one shared left label
  inset, so their text baselines remain aligned regardless of control type.

## Advanced Text formatting

Readymag’s Advanced Typography rail is a direct Text-widget control rather
than a second style-editor abstraction. Its core Transform and Decoration
controls apply one canonical `set-widget-style` command to every compatible
Canvas selection, which deliberately detaches a named style just like a direct
font, alignment, or colour change.

- Transform supports **uppercase**, **capitalize**, and **lowercase**; clicking
  the active transform returns it to `none`.
- Bold chooses 700 only when the current bundled face supports it, otherwise
  its highest available weight, and returns to that face's supported normal
  weight when toggled off. Faces with only one packaged weight disable the
  ineffective control. The Text-style editor shares this same capability rule;
  italic toggles independently.
- Underline, overline, and strikethrough compose in deterministic CSS order,
  so any combination renders and survives undo/redo, Studio Canvas, Preview,
  and the published Viewer.
- `TextDecorationSchema` and `TextTransformSchema` are shared by document
  styles and command patches. Do not introduce one-off UI strings: the model
  remains the validation and renderer contract.

The presentation section below these selected-text controls is deliberately
widget-scoped: it is not part of a named Text style. **List** turns newline
separated Text into semantic unordered-list rows while retaining the original
absolute colour/mark offsets; **Outline** uses the shared renderer's 1px
current-colour stroke; **Box Color** uses the common HSV/opacity picker and
stores an optional hexadecimal background; and **Selection** enables native
copying in the published Viewer. Viewer Text is non-selectable by default to
match Readymag, while the whole Studio Canvas deliberately overrides that one
presentation rule: a retained logical range must survive a text-control commit
even if the native contentEditable has just blurred. Canvas hit targets still
own ordinary pointer selection, and the editable adapter owns caret placement.
Toggling any option is a single `set-widget-style` command and its inverse
restores property omission, not a synthetic false/transparent equivalent.

## Columns and glyph shadow

The Text Edit rail includes durable **Columns** and **Shadow** controls. They
are direct widget presentation effects rather than named Text-style definition
properties, so an edit deliberately detaches a linked named style just like any
other direct Text styling action.

- Columns stores an optional count (1–12) and non-negative pixel gap. One
  column is the preserved default. Its compact Readymag-style panel expresses
  count with a 12-step ruler and exposes the raw gap number (the stored unit is
  pixels). Count and gap preview independently while their values are scrubbed,
  then each settled gesture writes one canonical `set-widget-style` command.
  Fixed-height multi-column text clips and flows sequentially in the authored
  box; single-column Fixed Text retains its top/bottom flex anchoring.
- Align includes the persisted Writing direction control. `ltr` remains
  omitted as the legacy/browser default; `rtl` is an explicit widget property
  applied as both semantic `dir` markup and CSS `direction` by the shared Text
  renderer. It is a direct widget presentation property rather than a named
  Text-style field, so it behaves correctly for mixed-direction layouts without
  changing a project-wide style definition. The small direction menu closes
  when the selected Text changes, so a prior widget's transient choice cannot
  appear against the next one, and respects the same queued-draft busy state as
  every other Text setting.
- Shadow stores a hexadecimal text-paint colour, finite x/y pixel offsets, a
  non-negative blur, and optional **Show on hover**, **Move on hover**, and
  **Move on scroll** behaviors. Its control follows Readymag's disabled-state
  contract: all settings remain visible while Shadow is Off, but are inert
  until the main switch is enabled. The large position circle is a direct
  two-axis X/Y offset scrubber; it previews while dragged and writes the same
  local shadow object on release as the numeric fields. X/Y/blur inputs and
  the Color picker retain the shared HSV,
  opacity, and project-palette behavior. Disabling the control writes
  `textShadow: null`, which removes the durable shadow rather than encoding a
  visually equivalent transparent value.
- `TextWidget` is the shared Canvas/Preview/Viewer renderer. It owns the CSS
  multi-column and `text-shadow` output, so a saved value has no Studio-only
  rendering path and participates in published output and undo/redo. The
    renderer's small document-owned interaction module applies the three dynamic
    variants in Canvas, Preview, and public Viewer. Pointer motion travels at
    most 12 px from the authored offset and scroll motion derives from current
    viewport position rather than accumulating deltas, so a long visit cannot
    drift the shadow. It clears hover-only paint when the pointer leaves the
    document and captures the eligible Text nodes once per rendered page, so it
    does not query the entire document for every pointer frame. It subscribes to
    both the Viewer window and Studio's scrollable Canvas shell, making Move on
    scroll visible while authoring as well as in Preview/public output. The
    module loads only for pages that use Scale Layout, go-back links, an
    interactive shadow, or draggable Text; static effects remain CSS-only.

## Project and Global Text styles

The first Typography control opens the project Text-style picker instead of a
passive label. **No style** is the default for a new Text widget. Every project
also has editable copies of the always-available H1, H2, Text, and Caption
starting styles; a v5 document receives those copies during its v6 migration
using the project’s active starter font.

- `settings.textStyles` is the durable ordered library. Each definition owns a
  name, adopted font and supported numeric weight, whole-pixel font size and
  pixel-derived line-height multiplier, tracking, colour, HTML tag, alignment,
  and uppercase/italic/underline/strikethrough presentation fields. A Text
  widget can hold an optional `styleId`; absence means **No style**.
- The **Global** tab is a durable, versioned workspace library. A global style
  is materialised into every existing project in one locked transaction and is
  included in every subsequently created project. This keeps draft/published
  documents and the Viewer self-contained while a global edit still reapplies
  the changed definition to every linked Text widget across the workspace. The
  current Studio draft refreshes in place after that external workspace write,
  preserving Canvas selection and its panel while clearing local undo/redo
  history instead of allowing inverses derived from an obsolete document
  version.
- New-project creation takes the same workspace lock before reading that
  library, so it cannot race a propagation and be born with a stale style
  set. Re-saving an identical library is a true no-op: it neither increments
  the workspace revision nor rewrites project drafts or clears local history.
- A row’s overflow menu is contextual: **Edit**, **Duplicate**, **Move to
  Global**, and **Delete**. Duplicates get a deterministic `copy`, `copy 2`,
  … name and fresh ID. Moving preserves the original ID so existing links stay
  valid. Deleting a linked non-standard style detaches it but preserves each
  widget’s current resolved presentation; deleting a global style performs the
  same safe detachment throughout every project.
- The `standard:` namespace is reserved for exactly H1, H2, Text, and Caption;
  custom styles use ordinary project IDs. Applying a non-null `styleId` through
  the canonical command resolves the stored definition as authoritative, so a
  link can never point at hand-assembled, divergent typography fields. Style
  names are unique across the effective list, including starter styles still
  supplied as a runtime fallback for older documents.
- Selecting a style applies its complete Text patch to every compatible Canvas
  selection and clears inline colour ranges in the same command batch, so the
  chosen style colour applies to the whole text while existing inline marks are
  retained. A direct per-widget typography,
  alignment, decoration, or base-colour edit removes that link deliberately.
- New custom styles and edits use the same local number scrubber contract as
  Typography: values are editable text fields and draggable controls. Size and
  pixel line height are bounded to 1–999; tracking supports fractional values.
  The style title is directly editable, and the colour circle opens the shared
  HSV/opacity/palette picker before the editor is saved.
- Changing a saved project style atomically replaces the library and reapplies
  that style to every linked Text widget on every project page. It clears their
  inline colour overrides but explicitly retains offset-safe inline marks.
  Built-in starter
  styles remain available even in an older document until its next style save.
  A v5 development/pre-release library is retained only when it already meets
  the v6 structural, font, and reserved-ID rules; otherwise migration restores
  the safe standard set rather than creating an unloadable project.
- `set-project-text-styles` is a canonical project command with a narrow
  inverse, so creating, editing, deleting, and bulk cleanup participate in
  Ctrl/Cmd undo and redo without whole-document history snapshots. Validation
  rejects duplicate IDs/names, invalid metrics/colours, unsupported font
  weights, unadopted style fonts, and stale widget style links.

The root Text rail remains mounted for a 220 ms fade-out before the Edit submenu
mounts and fades in for 220 ms. The transition has no overlapping actionable
rails. Its circular actions are 30 px (the 10%
increase from the original 27 px), with proportionally scaled glyphs. Browser
coverage samples opacity in both fade phases rather than merely waiting for the
final submenu.

## Source files

- static Text output and colour spans: `packages/renderer/src/text-widget.tsx`
- visitor-local Text drag behavior: `packages/renderer/src/text-draggable-effects.ts`
- portable Text preset animation runtime: `packages/renderer/src/text-animation-effects.ts`
- WYSIWYG DOM serialization, range offsets, paste, and caret placement:
  `apps/studio/src/editable-text.tsx`
- Text control rail/panels and selection bridging:
  `apps/studio/src/text-controls.tsx`
- typography metrics, project-font picker, and Google-font adoption UI:
  `apps/studio/src/typography-controls.tsx` and
  `apps/studio/src/typography-values.ts`
- reusable typed-input and pointer-scrubbing primitive:
  `apps/studio/src/number-scrubber.tsx`
- Text-style picker and style editor: `apps/studio/src/text-style-controls.tsx`
- shared colour parsing/HSV/palette-slot contract:
  `apps/studio/src/color-control-model.ts` and `color-control-model.test.ts`
- shared rendered colour picker/palette UI: `apps/studio/src/color-picker.tsx`;
  Shape inspector integration: `apps/studio/src/widget-inspectors.tsx`
- Canvas handles and Text gesture handling: `apps/studio/src/canvas-editor.tsx`
- pending-text/colour command ordering: `apps/studio/src/studio-app.tsx`
- workspace-global style persistence and propagation:
  `apps/app/src/services/project-service.ts`,
  `apps/app/src/db/project-repository.ts`, and
  `apps/app/src/db/migrations/0005_workspace_text_style_library.sql`
- persistent type/colour/style fields and project-style helpers:
  `packages/document-model/src/types.ts` and
  `packages/document-model/src/text-styles.ts`
- range logic: `packages/document-model/src/text-colors.ts`
- font catalogue/licences: `packages/font-catalog/src/index.ts`,
  `packages/font-catalog/LICENSES.md`
