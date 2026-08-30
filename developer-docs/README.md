# SteadyMag developer documentation

This directory is the implementation contract for the software that exists in
this repository. It is deliberately separate from [`../plan.md`](../plan.md):
the plan is a product roadmap, while these documents describe the behaviour a
change must preserve today.

## How to use this documentation

Before changing a feature, read the document for that feature class and trace
the listed code owners. Update that document in the same change whenever the
observable behaviour, data model, API, or operational requirement changes.
Do not document planned behaviour here as though it were implemented; add it to
`plan.md` until its code and verification exist.

The source of truth is the checked-in code, schema migrations, and tests. These
documents make that source navigable and state the user-facing contracts that
tests should protect. If they disagree, correct the document or code in the
same pull request and explain the intentional decision in the commit/PR.

## Documentation map

| Document | Owns | Principal implementation |
| --- | --- | --- |
| [Feature status](feature-status.md) | Implemented scope, boundaries, and acceptance probes | all packages |
| [Architecture and runtime](architecture-and-runtime.md) | service boundaries, request paths, Viewer runtime delivery, configuration, storage | `apps/app`, `apps/studio`, `packages/renderer`, `scripts/dev.mjs` |
| [Studio session and state](studio-session-and-state.md) | draft lifecycle, inverse history, selection and route/chrome invariants | `apps/studio/src/draft-session.ts`, `apps/studio/src/canvas-selection.ts`, `apps/studio/src/studio-app.tsx` |
| [Refactor ownership map](architecture-ownership.md) | staged ownership boundaries and handoff rules | refactor target modules |
| [Refactor decisions](decisions/README.md) | approved/deferred decisions that gate refactor phases | `refactor.md` D1–D5 |
| [Document model and commands](document-model-and-commands.md) | persisted schema, validation, migrations, command semantics | `packages/document-model` |
| [Workspace, pages, and publishing](workspace-pages-and-publishing.md) | library, collections, drafts, revisions, preview, public routes | `apps/studio/src/system-screen.tsx`, `apps/app/src/services/project-service.ts` |
| [Canvas and layout](canvas-and-layout.md) | freeform editing, geometry, selection, guides, docks, preview/editor viewport rules | `apps/studio/src/canvas-editor.tsx`, `apps/studio/src/canvas-*.ts` |
| [Studio primitives and panels](studio-primitives-and-panels.md) | exact editor chrome, panel boundary, dock, Pages/Layers/Guides/background/assets/Text/Preview panels, Devices, palette, project settings, inspectors | `apps/studio/src/studio-*.tsx`, `*-panel.tsx`, `asset-tray.tsx`, `text-controls.tsx` |
| [Text, typography, and colour](text-typography-and-colour.md) | WYSIWYG text, inline colour, type controls, shared colour picker/palette, bundled Google fonts | `packages/renderer/src/text-widget.tsx`, `apps/studio/src/editable-text.tsx`, `apps/studio/src/color-control-model.ts` |
| [Media and backgrounds](media-and-backgrounds.md) | image/video ingestion, asset authorization, background controls, accessibility | `apps/app/src/services/asset-service.ts`, `packages/renderer/src/page-background.tsx`, `packages/renderer/src/picture-widget.tsx` |
| [Testing and operations](testing-and-operations.md) | local workflow, test layers, deployment and recovery constraints | root scripts, Compose files, tests |
| [Workspace performance baseline](performance-baseline.md) | repeatable 100-project library evidence and safe profiling procedure | `scripts/profile-library.mjs`, `compose.profile.yaml` |

## Change checklist

1. Identify the durable command and data fields first. Studio-only state must
   not be added to a project document.
2. Preserve the shared rendering path: Canvas, authenticated Preview, and the
   public Viewer all resolve the document with `@steadymag/renderer`.
3. Add or adjust focused unit and/or browser coverage for behaviour changes.
4. Update the relevant document above, `README.md` when onboarding behaviour
   changes, `plan.md` only when roadmap status changes, and a decision record
   when a refactor gate or transition window changes.
5. Run the checks appropriate to the affected boundary. See
   [Testing and operations](testing-and-operations.md).

## Terminology

- **Project document** — versioned JSON draft/revision stored in PostgreSQL.
- **Page box / artboard** — the centered design guide defined by a page canvas;
  it does not clip widgets.
- **Canvas** — authoring surface; **Preview** — authenticated, non-editable
  draft rendering; **public Viewer** — immutable published revision rendering.
- **Base layout** — Desktop geometry and styling. **Mobile override** — sparse
  geometry/visibility override only; it never duplicates shared content.
- **Widget** — a persisted Text, Shape, or Picture element. A Studio selection,
  marquee, dock, and popover are ephemeral editor state, never document data.
