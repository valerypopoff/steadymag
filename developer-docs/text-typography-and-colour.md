# Text, typography, and colour

## Text rendering model

Text is rendered by the presentation-only `TextWidget` in Canvas, Preview, and public output. Its
stored base style includes local font choice, size, weight, line height,
letter-spacing, base colour, text alignment, sizing mode, vertical anchor,
opacity, and transform geometry. The renderer—not Studio—owns wrapping, Auto
height measurement behaviour, fixed clipping, rotation, and reflections.

Text starts with **Auto height**. The persisted geometry controls x/y/width;
visible height follows wrapped content. In **Fixed size**, the persisted height
is used, overflow clips, and text is anchored to the top or bottom. The Align
panel controls left/center/right/justify plus these modes and anchors. The
Rotate panel accepts a centered degree field, applies valid input immediately,
supports vertical dragging, quarter turns, and functional horizontal/vertical
flips.

When all selected Canvas widgets are Text, compatible style settings apply to
the whole selection in one command batch. Text content stays a single-widget
operation so bulk styling cannot overwrite authored words.

## Direct WYSIWYG editing

Double-clicking a Text widget replaces that visual output only at the Studio
composition seam with a native `contentEditable` adapter. The adapter preserves
all widget-level styles (font,
weight, sizing, alignment, wrapping, opacity, rotation, and flips), uses the
text cursor throughout the authored box, and lets browser placement put the
caret where the author clicked.

- Blur serializes text plus inline colour ranges and commits one `set-text`.
- Escape cancels editing and restores the authoritative content.
- Native clipboard is preserved while an editable Text owns focus.
- Rich clipboard HTML is flattened to text and native bold/italic/underline
  shortcuts are suppressed. The supported rich layer is persistent inline
  colour, not arbitrary nested mark-up.
- Moving/resizing/selecting the same widget must not dismiss its contextual
  control panel. Clicking elsewhere is the explicit dismissal action.

## Inline text colour

`TextColorRange` stores a non-empty, non-overlapping range in character-offset
space plus a canonical hexadecimal colour. Renderer output wraps ranges in
colour spans. DOM serialization is newline-aware, so line breaks and colour
offsets survive direct editing.

Applying a colour follows this priority:

1. If there is a live text selection inside the active editable Text, recolour
   only that range and preserve ranges on both sides.
2. Otherwise recolour the complete selected compatible Text widget(s).

Opening a setting button must preserve a live browser text selection; settings
controls should avoid stealing it before the colour action reads offsets. A
colour operation on an empty selection is a full-widget style operation.

`text-colors.ts` validates/compacts ranges and `recolorTextRange()` splits and
merges ranges without losing unrelated inline styling. Do not hand-roll these
operations in Studio.

## Shared colour picker and library

The page-background picker and Text colour picker are one reusable component
and must retain the same interaction rules:

- HSV saturation/value field, hue rail with a visible current-hue tick, and
  continuously previewed pointer updates. Its controls capture a drag pointer,
  so an outside release still commits the shown colour and cancellation restores
  the saved colour;
- editable six-digit hex field; a complete valid value previews immediately,
  Enter or blur commits, Escape/invalid values restore;
- project palette with 22 fixed nullable slots, enabling stable large and small
  colour circles and drag reordering;
- `+` saves the active colour, the four-circle trigger appears after the first
  saved colour, clicking a palette swatch applies it, and an occupied selected
  swatch can be removed.

Colour library changes use `set-project-color-library`, isolated from page
background/text style commands so the component remains reusable by future
widget controls.

## Local font catalogue

The catalogue provides reviewed local Playfair Display, Space Grotesk, and IBM
Plex Mono WOFF2 assets and corresponding license records. `fontId` is the
durable identifier; fallback family names are canonicalized by the command
layer. The App verifies asset hashes, serves same-origin font URLs, and the
renderer emits only the faces a page uses. No remote font provider is consulted
at render time.

## Source files

- static Text output and colour spans: `packages/renderer/src/text-widget.tsx`
- WYSIWYG DOM serialization, range offsets, paste, and caret placement:
  `apps/studio/src/editable-text.tsx`
- Text controls and selection bridging: `apps/studio/src/studio-app.tsx`
- shared colour parsing/HSV/palette-slot contract:
  `apps/studio/src/color-control-model.ts` and `color-control-model.test.ts`
- Canvas handles and Text gesture handling: `apps/studio/src/canvas-editor.tsx`
- persistent type/colour fields: `packages/document-model/src/types.ts`
- range logic: `packages/document-model/src/text-colors.ts`
- font catalogue/licences: `packages/font-catalog/src/index.ts`,
  `packages/font-catalog/LICENSES.md`
