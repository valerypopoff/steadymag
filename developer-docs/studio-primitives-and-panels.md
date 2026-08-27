# Studio primitives and panels

## Ownership rule

`StudioApp` owns route/session state, selected panel state, and all callbacks
that submit draft commands. Presentation modules receive explicit values and
callbacks; they must never call the API, construct durable commands, or create
a second source of selection/panel state.

## Shared primitives

- `studio-types.ts` owns editor panel, preview, and contextual-control unions.
- `studio-icons.tsx` owns the exact dock, viewer, Layer, and widget glyphs.
  Layers and the Widgets palette use `WidgetTypeIcon`/`widgetIconKind` so their
  visual identities cannot drift.
- `studio-primitives.tsx` owns `EditorControlTip` and `FloatingPanel`. The
  latter always supplies the base panel class; callers provide only the
  established position/origin variant classes, preserving panel width, notch,
  z-index, and dismissal classification.
- `studio-dock.tsx` owns the editor home/dock/Preview chrome. It emits semantic
  panel intents only; the caller decides what opening a panel means.
- `style-number.ts` and `color-control-model.ts` own reusable numeric and HSV,
  hex, palette-slot validation. Parents own semantic persistence and preview.

## Feature modules

- `pages-panel.tsx` renders page order, selected-page actions, and editable
  title/slug fields. The caller owns page commands and drag persistence.
- `layers-panel.tsx` renders active-layout ordering, selection mirrors, and
  visibility/lock controls. It only reports drag and toggle intent; `StudioApp`
  owns the reorder and widget commands.
- `preview-controls.tsx` owns Preview control/settings/share presentation.
- `widget-inspectors.tsx` owns Shape/Picture inspector controls. Batch command
  construction remains in `StudioApp`.

When adding a panel, first decide whether it is a reusable primitive or a
feature module. Keep only feature-specific markup/styles in the feature module;
do not turn the floating-panel primitive into a conditional megacomponent.

## Verification

Panel extraction must preserve the existing CSS class contract and pass the
Studio unit suite, workspace typecheck, and relevant browser interaction tests.
Test interactions through callbacks as well as rendering: opening a panel must
not deselect Canvas objects, and only an explicit Canvas/outside interaction
may close it.
