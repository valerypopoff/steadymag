# Document model and commands

## Design rules

`@steadymag/document-model` is the only durable document authority. Documents
are schema version **5**. They contain portable authoring intent, never React
selection, viewport position, popover state, network state, or DOM measurements.
All editing reaches persistence through typed commands and validated migrations.

Desktop is the base layout. Mobile contains only sparse `layoutOverrides.mobile`
geometry and `visible` state. `locked` is widget-level authoring state, so it
applies to both layouts. Shared Text content/style, Picture content, Shape
style, pages, backgrounds, and project settings are intentionally not copied
into a mobile document branch.

## Persisted shape

```text
ProjectDocument
  schemaVersion, id, name, slug
  settings: language, colorLibrary[22 nullable slots]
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
  ranges, semantic tag (`h1`, `h2`, or `p`), language, type style, alignment,
  sizing (`auto` or `fixed`), and vertical anchor (`top` or `bottom`).
- **Shape** is `rectangle` or `ellipse`, with hexadecimal fill and corner
  radius.
- **Picture** references one immutable image asset version and records alt text
  or decorative status, object fit, radius, and focal point.

### Page-level intent

The canvas contains width, minimum height, and a retained base colour. The
background union adds image/slideshow/video variants. Guides store scale,
vertical/horizontal/grid/snap/size visibility plus column, gutter, margin, and
grid cadence. Project colour slots are fixed nullable positions, preserving
palette order across reloads.

## Commands

Commands are discriminated unions applied by `applyCommands()`. Important
families are:

| Family | Purpose |
| --- | --- |
| `set-text`, `create-widget`, `delete-widget`, `reorder-widgets` | Text/content lifecycle and widget creation/deletion; complete active-layout visual stack order |
| `set-widget-visibility`, `set-widget-locked` | active-layout visibility and widget-level movement lock |
| `set-widget-style`, `set-picture-content`, `set-geometry` | compatible styling, Picture metadata/source, base/mobile geometry |
| `create-page`, `set-page-details`, `duplicate-page`, `delete-page`, `reorder-pages` | flat page lifecycle |
| `set-page-background`, `set-page-layout`, `set-guides` | canvas/background/guides changes |
| `set-project-color-library` | exact 22-slot shared palette mutation |
| `restore-document` | version-checked replacement with a validated snapshot of the same project document |

`set-geometry` has page/layout routing and only accepts meaningful editable
patches. Desktop writes base geometry; Mobile writes sparse overrides. `set-text`
without ranges clears stale inline ranges. Deleting the final page is rejected.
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

`restore-document` is the persistence primitive for Studio's session-local
undo/redo. It accepts a complete, schema-valid snapshot only when its document
ID matches the current draft. It still flows through the ordinary expected
draft-version check, asset-manifest validation, and no-op detection; it is not
a bypass around the typed command service.

The HTTP boundary validates the full command before calling the service, and
the service applies it to the current versioned draft. A no-op result does not
advance the draft version.

## Validation and resolution

Validation rejects malformed colours, invalid dimensions/geometry, empty
meaningless patches, non-existent page/widget targets, unsafe text-colour
ranges, invalid background unions, and asset references inconsistent with their
use. `TextColorRange` offsets are integer character offsets in the stored text,
must be non-empty and non-overlapping, and are compacted when neighbouring
ranges share a colour.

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
- command application: `packages/document-model/src/commands.ts`
- migration: `packages/document-model/src/migration.ts`
- page resolution: `packages/document-model/src/resolve-page.ts`
- geometry: `packages/document-model/src/geometry.ts`
- inline colour operations: `packages/document-model/src/text-colors.ts`
- layout scale: `packages/document-model/src/layout-scale.ts`
