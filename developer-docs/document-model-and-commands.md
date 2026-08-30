# Document model and commands

## Design rules

`@steadymag/document-model` is the only durable document authority. Documents
are schema version **6**. They contain portable authoring intent, never React
selection, viewport position, popover state, network state, or DOM measurements.
All editing reaches persistence through typed commands and validated migrations.

Desktop is the base layout. Mobile contains only sparse `layoutOverrides.mobile`
geometry and `visible` state. `locked`, visitor dragging, animation, fixed
viewport anchoring, and custom cursor references are widget-level intent, so
they apply to both layouts. Shared Text content/style, Picture content, Shape
style, pages, backgrounds, and project settings are intentionally not copied
into a mobile document branch.

## Persisted shape

```text
ProjectDocument
  schemaVersion, id, name, slug
  settings: language, colorLibrary[22 nullable slots], fontLibrary?[fontId], widgetPresets?[snapshot]
  pages[1..n]
    id, title, slug, metadata
    canvas: width, minHeight, background
    mobileCanvasOverride? (width/minHeight)
    background: color | image | slideshow | video
    guides
    widgets
      Text | Shape | Picture
```

All widgets share geometry: `x`, `y`, `width`, `height`, `rotation`, optional
`flipX`, `flipY`, `zIndex`, and `opacity`. Rotation is canonicalized to
`[0, 360)`. Widget source order is not a substitute for `zIndex`.

### Widget content and style

- **Text** has plain character content, optional non-overlapping inline colour
  ranges (`#RRGGBB` or `#RRGGBBAA`), optional flat inline marks (emphasis,
  decoration, super/subscript, small-caps, and safe external/contact or
  structural links), semantic tag (`h1`, `h2`, or `p`),
  language, type style, alignment, sizing (`auto` or `fixed`), vertical
  anchor (`top` or `bottom`), optional multi-column count/gap, and an optional
  glyph shadow (hexadecimal colour, x/y offsets, blur), and optional direct
  Advanced Typography presentation: unordered-list rows, 1px outline,
  hexadecimal box colour, and public-viewer selection. Omitting columns means
  one column; omitting a shadow means no glyph shadow; omitting each Advanced
  effect means normal Text presentation.
- **Shape** is `rectangle` or `ellipse`, with hexadecimal fill and corner
  radius. Durable base colours accept the CSS hex forms already supported by
  the command validator (`#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`); the shared
  editor picker canonicalizes shorthand for display, exposes integer opacity,
  and emits long-form RGBA when the visible value is below 100%. Project
  palette slots stay opaque six-digit RGB tokens.
- **Picture** references one immutable image asset version and records alt text
  or decorative status, object fit, radius, and focal point.

### Page-level intent

The canvas contains width, minimum height, and a retained base colour. The
background union adds image/slideshow/video variants. Guides store scale,
vertical/horizontal/grid/snap/size visibility plus column, gutter, margin, and
grid cadence. Project colour slots are fixed nullable positions, preserving
palette order across reloads.

## Commands

`command-schema.ts` is the single TypeBox source for the wire command union.
It exports `ProjectCommandSchema`, the schema-derived `ProjectCommand` type,
and `ProjectCommandBatchSchema`. The App owns only the
`expectedVersion` HTTP envelope around that batch. `assertProjectCommand()` is
available for boundary adapters; `applyCommands()` retains its command-specific
semantic validation and error messages for direct model callers.

Commands are discriminated unions applied by `applyCommands()`. Important
families are:

| Family | Purpose |
| --- | --- |
| `set-text`, `create-widget`, `delete-widget`, `reorder-widgets` | Text/content lifecycle and widget creation/deletion; complete active-layout visual stack order |
| `set-widget-visibility`, `set-widget-locked`, `set-widget-draggable`, `set-widget-animation`, `set-widget-viewport-anchor`, `set-widget-all-pages`, `set-widget-above-pages`, `set-widget-cursor` | active-layout visibility, widget-level movement lock, and shared Viewer interaction/presentation intent; animations accept either a legacy preset or a bounded ordered action timeline |
| `set-widget-style`, `set-picture-content`, `set-geometry` | compatible styling, Picture metadata/source, base/mobile geometry |
| `create-page`, `set-page-details`, `duplicate-page`, `delete-page`, `reorder-pages` | flat page lifecycle |
| `set-page-background`, `set-page-layout`, `set-page-guides` | canvas/background/guides changes |
| `set-project-color-library` | exact 22-slot shared palette mutation |
| `set-project-font-library`, `restore-project-font-library` | ordered project-font adoption and the scoped inverse that preserves an omitted legacy library |
| `set-project-text-styles` | durable project Text-style library update |
| `set-project-link-styles`, `restore-project-link-styles` | durable Project Link-style library update and its exact sparse-library inverse |
| `set-project-widget-presets` | ordered reusable widget-snapshot library update (up to 100 unique named snapshots) |
| `restore-widget`, `restore-geometry`, `restore-page-layout`, `restore-widget-style`, `restore-widget-visibility`, `restore-widget-locked`, `restore-widget-draggable`, `restore-widget-animation`, `restore-widget-viewport-anchor`, `restore-widget-all-pages`, `restore-widget-above-pages`, `restore-widget-cursor`, `restore-project-link-styles`, `restore-project-widget-presets` | internal, scoped inverse operations used only by command history |

`set-geometry` has page/layout routing and only accepts meaningful editable
patches. Desktop writes base geometry; Mobile writes sparse overrides. `set-text`
without ranges or marks clears stale inline offsets. Deleting the final page is rejected.
An `allPages` widget retains one source record but is composed into every Viewer
page, so validation requires its widget id to be unique across the entire
document. Command batches validate their final document, allowing an imported
collision to be removed in the same atomic write that enables `allPages`.
Duplicating pages and Canvas copies must obtain fresh page/widget IDs; never
reuse an ID in a new persistent object.

`reorder-widgets` receives every widget ID exactly once in front-to-back order.
It assigns descending, unique z-indexes atomically rather than accepting an
ambiguous individual z-index edit. Desktop updates base geometry. Mobile updates
only its sparse z-index overrides and removes an override that becomes identical
to the base value.

`set-widget-visibility` follows the same base/sparse rule: Desktop changes the
base visible state, while Mobile writes only a divergent `visible` override and
removes it when it matches base. `set-widget-locked` stores a durable widget
flag; omitted means unlocked for existing documents. Lock is intentionally not
a general edit prohibition: it only blocks direct Canvas movement and Alt-drag
duplication.

`deriveInverseCommandBatch(source, commands)` produces a completed gesture's
forward batch and reverse-order inverse batch. Each inverse is captured from
the document immediately before its corresponding forward command. The law is
`applyCommands(applyCommands(source, forward), inverse) === source` after
normalization. Deletion inverses preserve the exact widget array position;
`restore-widget` exists because a new Text widget is deliberately normalized
against the bundled Google font catalogue, whereas restoring an existing widget must be
byte-for-byte faithful to its authored state. A layer reorder restores each
widget's prior geometry/override rather than replaying the prior visual order:
reordering intentionally normalizes z-indexes, so visual order alone cannot
recover arbitrary authored z-index values or an explicitly present Mobile
override.

Visibility and lock history preserve representation as well as behavior:
`restore-widget-visibility` keeps an explicitly present Mobile `visible` value
when one exists, and `restore-widget-locked` distinguishes an omitted unlocked
state from an explicit `locked: false`. This lets legal older documents
round-trip exactly without widening an inverse into a document snapshot.

The same sparse preservation rule applies to Text root interaction controls.
`draggable: false`, a removed animation, an unfixed viewport anchor, and a
removed custom cursor must undo to their prior omitted or explicit forms rather
than widening an old document with default state. `cursor.assetVersionId` is a
normal project-image reference; `referencedAssetVersionIds()` retains it in
Preview and publication manifests so Viewer never depends on a Studio URL.

Sticky edge placement follows the same command law. `set-widget-sticky-edges`
replaces a validated sparse `stickyEdges` record (or removes it with `null`) in
the active layout; removal first materializes the resolved x/y there so an
unstick cannot jump back to stale pre-sticky coordinates. `restore-widget-sticky-edges`
restores exact omission or values. A geometry inverse also snapshots sticky edges because moving a sticky box updates its
durable edge distance; restoring only x/y would otherwise make Undo appear to
succeed while the resolver immediately snapped the box back. Opposite edges on
one axis are rejected at both document-validation and command-application
boundaries.

Font-library history has the same representation rule. Older schema-v5
documents may omit `settings.fontLibrary`; `restore-project-font-library` uses
`null` to remove the field again rather than turning an undo into an explicit
default. Authored lists reject unknown or duplicate catalogue IDs. The effective
library also constrains every persisted `Text.style.fontId`: a known font still
cannot be used before adoption or removed while it is in use. Studio treats an
absent list as the original three starter faces, then materializes an ordered
list on first adoption. Workspace-level remembered Google Library choices are
not document data and are never recorded in this command history; they are used
only when the App creates a future blank project.

Widget presets are saved visual snapshots. Their embedded widget identity is
source metadata only: palette insertion clones its content and style, assigns a
fresh widget ID and z-index, and starts it at a safe central placement. A saved
Text preset deliberately drops `styleId`, freezing its current direct values
instead of creating a hidden named-style dependency. Presets are not rendered
document content, so an image referenced only by a preset is excluded from the
published asset manifest until an inserted widget uses it. The preset library
has its own scoped inverse; absent libraries round-trip as absent rather than
being widened to `[]`. When a valid legacy Text source lacks `fontId`, saving
it as a preset canonicalizes a compatible adopted font ID, because the preset
will later be inserted through the strict new-Text creation path.

`restore-document` is retired and absent from the shared command schema and
model. The App rejects it at the HTTP boundary. New feature code must define a
scoped inverse instead of adding another snapshot writer. Isolated E2E projects
are seeded exclusively with the current canonical command families, so tests do
not keep a historical writer alive by accident.

The HTTP boundary validates the full command before calling the service, and
the service applies it to the current versioned draft. A no-op result does not
advance the draft version.

## Validation and resolution

Validation rejects malformed colours, invalid dimensions/geometry, empty
meaningless patches, non-existent page/widget targets, unsafe text-colour
ranges, invalid background unions, and asset references inconsistent with their
use. `TextColorRange` offsets are integer character offsets in the stored text,
must be non-empty and non-overlapping, and are compacted when neighbouring
ranges share a colour. `TextMark` uses the same offsets. Different mark kinds
may overlap, but one kind cannot overlap itself; equal adjacent marks compact.
Links are restricted to safe portable `href` destination forms and bare domains
are canonicalized to `https://…`. A link may instead contain a structural
page/anchor target with stable document IDs, or the semantic `scroll-top` and
`go-back` target. Cross-reference validation requires each page target to exist
and each anchor widget to exist on its stated page. As a result, a command that
would delete an incoming link target is rejected rather than committing a
dangling link that Viewer could not resolve.

Text column count is an integer from 1 through 12, its gap is finite and
non-negative, and `textShadow` validates its hexadecimal colour, finite x/y
offsets, non-negative finite blur, plus optional `showOnHover`,
`moveOnHover`, and `moveOnScroll` booleans. False behavior flags are omitted
during command normalization, preserving the original static shape for older
documents. `textShadow: null` is the explicit command-patch removal form.
These fields use the same `set-widget-style` and `restore-widget-style` history
path as the rest of the Text style, so a drag or behavior-toggle commits as one
inverse-command history entry rather than editor-only state.

Font-weight validation is capability-based, not a generic numeric range: a
variable catalogue face accepts each integer inside its declared `cssWeight`
interval, while a static face accepts only values in its packaged `weights`
array. The catalog's `supportsFontWeight()` helper is the one shared rule for
command application and full-document validation; do not duplicate a slider
or dropdown-specific check in the model.

`resolvePage(document, pageSlug, layout)` merges the selected page base fields
with the requested sparse layout override. Renderer input is a resolved page
plus a render-safe asset context; it should not need to know about command
history or database records.

Use `referencedAssetVersionIds()` to determine the complete asset dependency
set. Publishing converts those durable references into an immutable manifest.

## Migration rules

`packages/document-model/src/migration.ts` migrates earlier valid documents to
the current schema before normal validation. A new durable field requires:

1. types and schema validation;
2. migration/default strategy for historical documents;
3. command shape and command validation;
4. resolution and renderer behaviour;
5. API tests and focused UI coverage;
6. documentation updates here and in the feature document it affects.

Database migrations live in `apps/app/src/db/migrations`. Never edit an applied
SQL migration; create a new numbered migration and journal entry.

## Key source files

- types and validation: `packages/document-model/src/types.ts`
- shared command schemas: `packages/document-model/src/command-schema.ts`
- command application: `packages/document-model/src/commands.ts`
- inverse command batches: `packages/document-model/src/command-history.ts`
- migration: `packages/document-model/src/migration.ts`
- page resolution: `packages/document-model/src/resolve-page.ts`
- geometry: `packages/document-model/src/geometry.ts`
- inline colour operations: `packages/document-model/src/text-colors.ts`
- inline mark operations: `packages/document-model/src/text-marks.ts`
- layout scale: `packages/document-model/src/layout-scale.ts`
