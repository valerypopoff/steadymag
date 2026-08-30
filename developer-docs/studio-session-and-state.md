# Studio session and state

`apps/studio/src/draft-session.ts` is the only owner of a loaded project draft,
its asset render context, route-load generation, generation-scoped FIFO command writer, conflict
recovery, and undo/redo history. `studio-app.tsx` renders the session snapshot
and composes focused UI controllers; it must not add another write queue,
project version ref, history stack, or independent chrome flags.

## DraftSession contract

- `load(projectId)` invalidates older loads and queued writes before clearing
  the previous project. Only the matching load generation can become current.
- `save(commands)` captures a target project ID, requested base version, and
  write generation, then waits its turn in that generation's FIFO. A route
  change starts a separate FIFO, so an uncancellable stale request cannot delay
  the active project's save or Preview availability; stale queue bookkeeping
  is detached on the generation change. It derives the
  forward/inverse entry from the current authoritative document and sends that
  current version as `expectedVersion`.
- A success replaces the project and asset context atomically from the server
  payload. The history entry records `baseVersion` for diagnostics, but replay
  always uses the latest accepted version from the FIFO.
- A failed write increments the write generation, reloads the same project,
  clears undo/redo, and makes all queued commands from the failed generation
  return `skipped`. A route change makes both in-flight and queued old-route
  responses unable to change the current project. The same generation check is
  made on both write responses and write failures, which also rejects an old
  result if the author reloaded the *same* project while that write was in
  flight. Every load and write payload must identify the requested project
  before it is accepted.
- Inverse derivation happens locally before a network request. If it fails, the
  session reports that failed action without clearing valid history, cancelling
  later writes, or reloading a draft that was never changed.
- Undo sends the stored inverse batch and redo sends the stored forward batch.
  The shared command union no longer contains `restore-document`; any new
  history operation must have a scoped inverse contract.

## Explicit Studio state invariants

- `CanvasSelection` is `{ widgetIds, primaryWidgetId }`. IDs are unique and
  valid for the active page; the primary ID is the last selected ID or `null`
  when empty. All Canvas, Layers, deletion, copy, and route-reset transitions
  use this state. `StudioApp` updates the rendered state and its synchronous
  selection ref through one setter. Async controllers must read that ref after
  a save rather than applying a side effect to the selection captured when the
  request began. Canvas selection reports include their owning page ID;
  `StudioApp` rejects a duplicate, paste, delete, or pointer completion from a
  page that is no longer active.
- `studio-chrome.ts` owns the single valid combination of Canvas/Preview mode,
  one dock/inspector panel, one Text contextual control, one Preview panel, and
  one typed asset-tray intent. Callers dispatch semantic transitions; they do
  not close one flag and open another with separate `setState` calls. Preview
  excludes editor panels/trays, a Picture add/replace intent excludes a
  slideshow intent, and selection synchronization preserves Layers plus a
  same-primary Text control while clearing incompatible inspector state.
- A project route owns its selected page/widgets, reveal target, unsaved page
  fields, layer drag, media tray/library, background preview, layout, editor
  panel, text control, and Preview options. `resetProjectTransientState()`
  clears them before a new project load or a return to the workspace.
- Image-tray intent is mutually exclusive: a Picture add/replace target and a
  background-slideshow target cannot coexist. Every tray open, close, page
  change, route reset, and asset upload advances its library-request
  generation. A late image/video list or upload response therefore cannot
  repopulate a dismissed tray, overwrite a newer library result, or apply UI
  state to another page/project. Background upload may finish server-side after
  navigation, but it must not enqueue a page-background command once its
  originating page is no longer active.
- `pages-controller.ts`, `layers-controller.ts`, and `media-controller.ts` own
  their feature-local drafts, drag state, request generations, validation, and
  command intent. `studio-app.tsx` supplies the one `DraftSession.save` adapter
  and composes their outputs. Widget construction is centralized in
  `widget-factory.ts`; front-to-back ordering is centralized in
  `studio-ordering.ts`.
- Draft loading/saving is derived from `DraftSessionSnapshot`; other exclusive
  operations are named `authentication`, `session`, `asset-upload`, and
  `publishing`. `pendingWrites` counts only the active route generation, so
  Preview is blocked by that draft's writes but not a stale request from a
  prior route. Canvas also reports the synchronous pre-queue window of a
  deferred WYSIWYG commit. Preview remains in edit mode during that window and
  while the resulting draft write is queued, so it cannot mount a Viewer from
  the pre-edit draft.
- Any async controller effect that changes transient UI after persistence must
  capture the owning project/page/layout when it starts and re-check the live
  route/layout before it applies that effect. Layers uses this rule for
  reorder notices, visibility-driven selection removal, and lock notices;
  media request generations apply the equivalent rule to trays and uploads.
- The outside-pointer dismissal policy must preserve a panel for an interaction
  on a selected Canvas widget, its selection frame, a floating panel, dock,
  asset tray, or Preview control. Only a true Canvas/outside interaction may
  dismiss it.

## Required tests

- `draft-session.test.ts` covers FIFO version sequencing, inverse undo/redo,
  redo branching, conflict recovery/queued-write cancellation, a route switch
  that does not wait for an old in-flight write, a same-project reload during
  an in-flight success or failure, local inverse failure, and transport
  project-ID validation.
- `canvas-selection.test.ts` covers the primary-selection invariant.
- `studio-chrome.test.ts`, `canvas-interaction.test.ts`, and
  `studio-ordering.test.ts` cover mutually exclusive chrome/gesture ownership
  (including page/layout rejection) and deterministic ordering independently
  from React markup.
- Browser tests remain responsible for DOM-only behavior such as WYSIWYG text
  range preservation, panel dismissal (including child asset trays), drag/resize,
  and Preview blocking, including the deferred text-commit window before the
  command enters `DraftSession`.
