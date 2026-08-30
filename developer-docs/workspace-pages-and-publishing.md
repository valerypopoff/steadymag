# Workspace, pages, drafts, and publishing

## Library model

The Studio root route is the system/library screen. It shows one workspace’s
collections and ungrouped projects. The large add control can create a project
or a collection. A collection is one flat folder level; it does not contain
subcollections. Project names and collection names are trimmed/normalized and
must be 1–100 characters.

`ProjectService.createProject()` creates a blank version-5 document, a globally
unique public project slug, and exactly one Home page (`index`). Its initial
font library is **Roboto** plus the workspace’s previously remembered explicit
Google Fonts Library choices, in adoption order. That remembered list is a
workspace preference—not a project command—so importing, undoing, or editing a
document cannot silently alter future blank-project defaults. `createSeededProject()`
is development/bootstrap support, not a second document format.

Project cards may render a draft preview but must not introduce a second cached
document source. Library changes route through the App’s project/collection
endpoints, which enforce workspace ownership.

## Page management contract

Pages are an ordered, flat list. In the Pages dock, page title and custom URL
slug are editable fields. A selected page offers duplicate and delete; the
final remaining page is not deletable. Pages can be dragged to reorder. A
duplicated page gets a new page ID and fresh widget IDs so later commands cannot
modify the source page accidentally.

The dock’s count means the actual current draft page count. It is not a static
label and must update after add, duplicate, and delete.

Page metadata is stored separately from its editable title/slug and feeds
publish metadata. The implementation has no page hierarchy, redirects, or
automatic link repair: a slug change is a deliberate route change.

## Draft lifecycle

```text
Studio UI -> typed command batch + expected draftVersion
          -> ProjectService.saveCommands()
          -> applyCommands(current document)
          -> validate referenced assets
          -> repository save-if-version
          -> accepted draft + incremented version, or conflict
```

Studio serializes all document writes. A short burst of completed interactions
is preserved in order, each command is based on the newest accepted version,
and a conflict reloads authoritative state. Do not bypass this queue with a
feature-local `fetch`; doing so can silently reintroduce stale draft overwrites.

Editor panel state, selection, active tab, and popovers are transient client
state. They may be restored by Studio for convenience, but they are not part of
the project draft and must never force document saves.

## Preview versus publication

| Mode | Document source | Editing | Media access | Intended use |
| --- | --- | --- | --- | --- |
| Canvas | current authenticated draft | enabled, Studio overlays | authenticated `/api/media` | authoring |
| Preview | current authenticated draft | disabled | authenticated `/api/media` | inspect current draft |
| Public Viewer | immutable published revision | disabled | published-only `/media` | visitor-facing route |

Preview and public Viewer share the renderer but have deliberately different
document sources. Preview never implicitly publishes; publish never serves a
live draft.

## Publication contract

`ProjectService.publish()` checks that the caller’s expected draft version is
current, validates the document, requires a non-decorative Picture to have
non-whitespace alt text, builds an asset manifest, and passes the document,
manifest, references, and page metadata to `publishIfVersion()`.

The repository creates a new immutable revision. Later saves create a newer
draft only. A public request resolves project slug and page slug against the
stored revision, so replacing or deleting a draft asset cannot mutate an
already-published page.

Project slugs are global because public routes are `/p/:projectSlug` and
`/p/:projectSlug/:pageSlug`, independent of workspace IDs.

## Code ownership

- library UI: `apps/studio/src/system-screen.tsx`
- Studio route/state/docks/publish controls: `apps/studio/src/studio-app.tsx`
- request boundary: `apps/app/src/app.ts`
- service lifecycle/validation: `apps/app/src/services/project-service.ts`
- PostgreSQL repository/schema: `apps/app/src/db/project-repository.ts`,
  `apps/app/src/db/schema.ts`
