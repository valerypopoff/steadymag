# Canvas and layout

## Rendering and viewport contract

Canvas is a freeform authoring surface at 100% design scale. It places the
shared `ViewerPage` on a Studio work area and adds non-persisted handles,
selection frames, marquee, control rails, and guides. Geometry is always stored
unscaled in design pixels.

The page box is a softly rounded, neutral light-gray outline. It is a centered
composition guide, never a clipping mask or a selectable element. Widgets may
paint beyond it in every rendering mode.

The work area is calculated from the page box and the axis-aligned visual bounds
of rotated widgets:

- A short page box stays horizontally and vertically centered in Canvas,
  Preview, and public output.
- A tall editor page starts at the top of the scrollable artboard. Its work area
  allows horizontal and lower overflow needed to manipulate out-of-box
  objects, but never allows scrolling into an invented region above the page
  box.
- Preview/public output centers the page box horizontally at every height and
  permits scroll only until page-box bounds. An object beyond the box may be
  visible within an existing viewport but must not extend visitor scroll range.
- Canvas background covers the full editor viewport while the work area scrolls.

Use the pure helpers in `canvas-coordinates.ts`, `canvas-viewport.ts`, and
`layout-scale.ts` for these rules; avoid fixing viewport bugs with ad-hoc CSS
offsets.

## Selection and transform behaviour

Selection is Studio-only state and supports the following contract.

| Gesture/key | Effect |
| --- | --- |
| Click a widget | select it; click blank Canvas to clear |
| Shift + click a widget | toggle that widget into or out of the current selection |
| Drag blank Canvas, anywhere | rectangular marquee selects every widget whose rotated visual bounds intersect it, including edge contact |
| Shift + marquee | toggle every intersecting widget in the current selection: already-selected widgets are removed, and unselected widgets are added. Shift may be held before starting the marquee or pressed at any point while drawing it. |
| Drag selected widget(s) | move every selected unlocked widget; locked members remain selected but stay in place |
| Shift + drag an unselected widget | add it to the selection, then move that selection on the gesture's first dominant axis |
| Shift + drag a selected widget | remove it from the selection — including from a multi-selection — without beginning a transform |
| Alt + drag | duplicate then drag; fresh IDs and higher stack order |
| Alt + Shift + drag | duplicate and axis-lock |
| Backspace/Delete | delete selection, except while native editable content owns focus |
| Arrow key | nudge selection as implemented by Canvas keyboard controls |
| Ctrl/Cmd+C then Ctrl/Cmd+V | same-page, same-layout widget duplicate with a cascading 24px offset |
| plain-text paste onto Canvas | create one Text widget containing the pasted text |
| Ctrl/Cmd+Z | undo the most recent successful draft command batch in this Studio session |
| Ctrl/Cmd+Shift+Z | redo the most recently undone draft command batch in this Studio session |

One selected widget can resize/rotate. A multi-selection can move, copy,
delete, and nudge, but does not expose ambiguous resize or rotate handles. Auto
height Text exposes left/right width handles only; Fixed Text additionally has
height resize handles.

Canvas widget hit targets retain the standard pointer on hover. Hovering draws
only a thin, non-interactive boundary around the widget; it does not add resize
or rotation controls, alter selection, or change the pointer to a drag cursor.
The existing gesture still starts normally on pointer-down.

Every pointer gesture snapshots authoritative geometry, previews locally, and
submits a single `set-geometry` command batch only if it changed. The pure
`canvas-interaction.ts` reducer is the sole owner of the mutually exclusive
idle, transform, marquee, page-height, and text-edit sessions. It rejects stale
pointer IDs, records the owning page/layout on every session, and prevents a
second interaction from starting until the owner finishes or resets. Canvas
suppresses and resets an active session after a page/layout change; selection
reports also carry the originating page so a late async completion cannot
select widgets on another page. `canvas-gesture.ts` returns immutable transform geometry;
settled transient geometry/height exists only while the one async commit is in
flight. Every settled preview records the page ID and layout that created it;
Canvas ignores it after a page/layout switch, and an old request may clear only
its own matching preview. The DOM composition component translates browser
events and renders that state. Window-level Pointer Event listeners finish
captured gestures even when React renders during the gesture. Escape/pointer
cancellation restores the snapshot and returns the interaction reducer to idle.

Studio records up to 100 successful command batches per loaded project.
Undo/redo submits the corresponding inverse/forward command batch through the
normal version-checked writer, so Canvas, Preview, and a reload all agree. A
new successful mutation clears redo; loading another project or recovering a
stale/conflicted draft clears both histories. Native inputs and
the active WYSIWYG `contentEditable` surface retain browser undo/redo instead
of being intercepted by the Canvas shortcut.

A WYSIWYG edit may finish from an outside pointer or component cleanup before
its deferred commit enters `DraftSession`. Canvas announces that pending
interval synchronously, scopes its temporary text to the originating page, and
keeps it visible only on that page. Studio must not enter Preview until the
interval ends and the resulting draft queue is empty.

## Context controls and dismissal

Canvas selection changes only through explicit Canvas interactions: clicking a
different widget replaces the selection and clicking blank Canvas clears it.
Every dock button, floating settings panel, and control inside those panels
preserves the existing selection. When any widget has an open contextual
settings panel, interactions with that same widget (click, drag, rotate,
resize, or its selection frame) also keep that panel open. This is a general
editor policy, not a Text exception; unrelated editor chrome may replace or
close panels, but it never deselects Canvas widgets.

Canvas dock widgets are aligned to the dock width and use a notch pointing to
the source tab. Clicking elsewhere closes them. The primary dock shortcuts are
Pages **M**, Devices **D**, Layers **Q**, and Add widget **W**. The vertical
lines utility opens Guides/Grid/Layout, and project settings is a separate
utility. Its display controls also work by keyboard: Guides **H**, Grid **G**,
Snap **S**, and Sizes **X**. Tooltips label their controls and hotkeys. An open
panel suppresses the source button's tip, and editor buttons never use browser
focus outlines: the editor relies on the panel/pressed state instead. Preview
toggles with **P**. All letter shortcuts match both the produced character and
the physical Latin key, so they remain usable with a non-Latin keyboard layout;
they never intercept native editable fields. Persistent guide shortcuts reject
new input while a prior draft write is queued; the same synchronous guard backs
the Guides UI buttons. Preview opens only after those writes settle so its
renderer starts from the authoritative draft.

Layers is the front-to-back visual stack for the active layout. While dragging
one widget row, the real row follows the pointer vertically—there is no native
drag-image ghost. Crossing the upper or lower half of another row immediately
places it before or after that row respectively; the panel therefore shows the
proposed stack in both drag directions before release. Releasing persists one
atomic `reorder-widgets` command. That command gives the front row the highest
z-index and the final row the lowest. The Background row stays separate because
it is page-level, not a draggable widget. Text row labels are
the authored text collapsed to one line, with overflow clipped and a short
surface-matched end gradient that fades the label instead of showing an
ellipsis; they are not generic `Text` labels. Every widget row uses the same
glyph, colour, and shape identity as its add-widget palette entry. The fade
tracks normal, selected, and hovered row surfaces, so it never obscures the
layer actions. The row and palette use one shared widget-icon component; a
layer-drag session is transient and is discarded on project navigation or when
the author enters Preview.

Layers mirrors Canvas selection: every selected Text, Shape, or Picture row has
the same solid selection highlight, including a multi-widget selection. If
Layers is already open, selecting on Canvas keeps it open so the highlight
updates live; opening Layers after a selection renders the same state.

Hovering or focusing a widget layer row exposes visibility and lock toggles
without adding a hover background; only Canvas-selected rows use the solid
selection highlight. Visibility is resolved per active layout and removes the
widget from Canvas, Preview, and published output for that layout. Lock
prevents only Canvas pointer movement (including Alt-drag duplication); it does
not prevent selection, resize, rotation, text editing, keyboard nudge,
copy/paste, styling, or layer reordering.

## Artboard, guides, and page height

The central page-height diamond sits just above the lower page-box edge without
an extra drag border. Hover/drag reveals height in pixels; its readout remains
briefly available after leave so it can be clicked and directly edited. Pointer
movement maps one-to-one to height. Holding the pointer at the lower editor
edge continuously grows a page and follows it with scrolling.

`Width centered` is the page-box width: Desktop writes base canvas width and
Mobile writes the sparse mobile canvas width. Guides persist:

- Scale layout and scale limit;
- show/hide vertical guides, horizontal guides, grid, snapping, and sizes;
- columns, gutter, margin, horizontal step, grid columns, and grid row size.

Scale layout uses the common page-box fit rule—fill width or height, whichever
is reached first—at edit time, Preview, and public render. Guide/grid visuals
are editor chrome and never appear in Preview/public output.

## Primary files and tests

- Canvas interactions and overlays: `apps/studio/src/canvas-editor.tsx`
- Canvas pure contracts: `apps/studio/src/canvas-coordinates.ts`,
  `canvas-viewport.ts`, `canvas-interaction.ts`, `canvas-gesture.ts`,
  `canvas-height-controller.ts`, `canvas-clipboard.ts`, and their focused
  `*.test.ts` files
- Studio docks/shortcuts/settings: `apps/studio/src/studio-app.tsx`
- keyboard shortcut matching: `apps/studio/src/editor-shortcuts.ts` and
  `editor-shortcuts.test.ts`
- persisted geometry/guides: `packages/document-model/src/types.ts`,
  `commands.ts`, `layout-scale.ts`
- shared render geometry: `packages/renderer/src/viewer-page.tsx`
