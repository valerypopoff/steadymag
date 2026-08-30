# Studio primitives and panels

## Ownership rule

`StudioApp` is the route/session composition root. `studio-chrome.ts` owns
panel/mode/tray transitions; feature controllers own feature-local state and
construct their durable command intents; `StudioApp` supplies the sole
`DraftSession` save boundary. Presentation modules receive explicit values and
callbacks and must never call the API or create a second selection/chrome
source. Shared primitives never construct durable commands.

## Shared primitives

- `studio-types.ts` owns editor panel, preview, and contextual-control unions.
- `studio-chrome.ts` is the reducer for mutually exclusive editor/Preview
  chrome and typed asset-tray intent.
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
  RGB-hex, integer-opacity, and palette-slot validation. `color-picker.tsx` owns the shared rendered
  picker UI for page backgrounds, Text, and Shape fills; parents own semantic
  persistence and scoped preview. A captured colour gesture previews
  continuously, commits its displayed value on release, and restores both the
  picker markers and editable RGB/opacity fields on pointer cancel or owner unmount.
  Palette mutations are separately fenceable from direct colour choice so the
  deferred Text edit hand-off stays responsive without allowing stale complete
  palette writes to race.

## Feature modules

- `pages-panel.tsx` renders page order, selected-page actions, and editable
  title/slug fields. `pages-controller.ts` owns drafts, validation, creation,
  duplication/deletion, and reorder persistence.
- `layers-panel.tsx` renders active-layout ordering, selection mirrors, and
  visibility/lock controls. `layers-controller.ts` owns pointer drag preview,
  front-to-back ordering, selection side effects, and the reorder/visibility/
  lock commands; `studio-ordering.ts` contains the pure ordering rules.
- `preview-controls.tsx` owns Preview control/settings/share presentation.
- `widget-inspectors.tsx` owns Shape/Picture inspector controls. Shape fill
  reuses the shared picker rather than a native browser input; batch command
  construction and Canvas preview fences remain in `StudioApp`.
- `guides-panel.tsx` owns the Guides/Grid presentation and reports layout or
  guide patches to its caller.
- `background-controls.tsx` owns page-colour, media-source, opacity,
  slideshow, and video-panel presentation; it reuses `color-picker.tsx` and
  never owns asset or document writes.
- `asset-tray.tsx` owns the workspace image-library presentation and file-input
  reset behavior. It reports a selected asset ID or upload `File`;
  `media-controller.ts` owns request-generation cancellation, media libraries,
  uploads, and the typed decision to add/replace a Picture or update a
  slideshow. `widget-factory.ts` owns default Text/Shape/Picture construction
  and calculates a new widget's frontmost z-index across both the stored base
  widgets and the resolved active-layout widgets. A sparse Mobile override can
  therefore never cause a newly added Text or Picture to appear behind the
  existing active stack.
- `devices-panel.tsx` owns Desktop/Mobile device choices and reports a layout
  intent only.
- `widget-palette-panel.tsx` owns the supported-widget palette and reports a
  typed creation intent or the request to open the image tray.
- `project-settings-panel.tsx` owns project metadata/publish presentation; it
  reports publishing through an explicit callback and cannot mutate a project.
- `widget-properties-panel.tsx` owns generic Shape/Picture property markup. It
  accepts a resolved widget for display and reports style/content/geometry
  patches; selection-compatible batch command construction stays in
  `StudioApp`.
- `text-controls.tsx` owns the contextual Text rail, its two-phase fade between
  root and Edit actions, selection bridging, and align/colour/rotation panels.
  `typography-controls.tsx` owns metric scrubbing, the project-font picker, and
  the portal-based instance Google-font library. It presents only portable,
  adopted bundled Google fonts; browser system fonts are not queried. The
  Library adoption callback remains explicit so `StudioApp` can both save the
  compatible selection style batch and remember that Google face for later
  blank projects. `text-style-controls.tsx` owns the project Text-style list,
  filter/context menus, and create/edit form; it reports definitions only.
  `StudioApp` owns the project-wide propagation batch for linked Text widgets.
  `number-scrubber.tsx` owns shared editable-number and pointer-scrubbing
  mechanics, while `typography-values.ts` owns the multiplier/pixel conversion
  rules.

When adding a panel, first decide whether it is a reusable primitive or a
feature module. Keep feature-specific markup with the feature module and do not
turn the floating-panel primitive into a conditional megacomponent. Until a
complete selector migration has screenshot proof, existing visual selectors
remain once in `styles.css`; do not duplicate or partially override them from a
feature module.

## Verification

Panel extraction must preserve the existing CSS class contract and pass the
Studio unit suite, workspace typecheck, and relevant browser interaction tests.
Test interactions through callbacks as well as rendering: opening a panel must
not deselect Canvas objects, and only an explicit Canvas/outside interaction
may close it.
