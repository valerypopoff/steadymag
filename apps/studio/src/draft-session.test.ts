import { describe, expect, it } from "vitest";

import { applyCommands, type ProjectDocument } from "@steadymag/document-model";

import { DraftSession, type DraftPayload, type DraftSessionProject } from "./draft-session.js";

interface TestProject extends DraftSessionProject {
  name: string;
}

type Payload = DraftPayload<TestProject, Record<string, never>>;

const createDocument = (): ProjectDocument => ({
  schemaVersion: 6,
  id: "project-a-document",
  name: "Test project",
  slug: "test-project",
  settings: {
    language: "en",
    colorLibrary: Array.from({ length: 22 }, () => null),
    fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono"],
    textStyles: []
  },
  pages: [{
    id: "page-index",
    title: "Index",
    slug: "index",
    metadata: { title: "Index", description: "Draft-session fixture" },
    canvas: { width: 1024, minHeight: 720, background: "#ffffff" },
    background: { type: "color", color: "#ffffff" },
    guides: {
      scaleLayout: false,
      scaleLimit: 3600,
      showVertical: false,
      showHorizontal: false,
      showGrid: false,
      snap: false,
      showSizes: false,
      columns: 6,
      gutter: 20,
      margin: 20,
      horizontalStep: 32,
      gridColumns: 8,
      gridRowSize: 64
    },
    widgets: [{
      id: "home-title",
      name: "Title",
      type: "text",
      geometry: { x: 64, y: 80, width: 500, height: 100, rotation: 0, zIndex: 1, opacity: 1 },
      visible: true,
      layoutOverrides: {},
      content: { text: "Title", tag: "h1", language: "en" },
      style: {
        color: "#20212c",
        fontFamily: "Playfair Display, Georgia, serif",
        fontId: "playfair-display",
        fontSize: 72,
        lineHeight: 1,
        letterSpacing: 0,
        fontWeight: 400
      }
    }]
  }]
});

const project = (document: ProjectDocument, version = 0, id = "project-a"): TestProject => ({
  id,
  name: id,
  draftDocument: document,
  draftVersion: version
});

const payload = (document: ProjectDocument, version = 0, id = "project-a"): Payload => ({
  project: project(document, version, id),
  assets: {}
});

describe("DraftSession", () => {
  it("serializes commands at the authoritative version and records inverse batches", async () => {
    let current = createDocument();
    let version = 0;
    const expectedVersions: number[] = [];
    const commandKinds: string[] = [];
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(current, version, id),
        write: async ({ commands, expectedVersion, projectId }) => {
          expectedVersions.push(expectedVersion);
          commandKinds.push(...commands.map((command) => command.kind));
          current = applyCommands(current, commands);
          version += 1;
          return payload(current, version, projectId);
        }
      }
    });

    await session.load("project-a");
    const first = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "First" }]);
    const second = session.save([{ kind: "set-geometry", pageId: "page-index", widgetId: "home-title", layout: "desktop", patch: { x: 300 } }]);
    await expect(Promise.all([first, second])).resolves.toEqual([
      { changed: true, kind: "saved" },
      { changed: true, kind: "saved" }
    ]);

    expect(expectedVersions).toEqual([0, 1]);
    expect(session.snapshot.project?.draftVersion).toBe(2);
    expect(session.snapshot.canUndo).toBe(true);

    await expect(session.undo()).resolves.toEqual({ changed: true, kind: "saved" });
    expect(session.snapshot.project?.draftDocument.pages[0]?.widgets.find((widget) => widget.id === "home-title")?.geometry.x).toBe(64);
    await expect(session.redo()).resolves.toEqual({ changed: true, kind: "saved" });
    expect(session.snapshot.project?.draftDocument.pages[0]?.widgets.find((widget) => widget.id === "home-title")?.geometry.x).toBe(300);
    expect(commandKinds).not.toContain("restore-document");
  });

  it("drops redo history when a new command branches after undo", async () => {
    let current = createDocument();
    let version = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(current, version, id),
        write: async ({ commands, projectId }) => {
          current = applyCommands(current, commands);
          version += 1;
          return payload(current, version, projectId);
        }
      }
    });

    await session.load("project-a");
    await session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "First" }]);
    await session.undo();
    expect(session.snapshot.canRedo).toBe(true);
    await session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Branch" }]);
    expect(session.snapshot.canRedo).toBe(false);
  });

  it("prevents an old route's in-flight response from changing the new route", async () => {
    let resolveWrite: (() => void) | undefined;
    let signalWriteStarted: (() => void) | undefined;
    const writeStarted = new Promise<void>((resolve) => { signalWriteStarted = resolve; });
    const first = createDocument();
    const second = createDocument();
    second.id = "project-b-document";
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => id === "project-a" ? payload(first, 0, id) : payload(second, 0, id),
        write: ({ commands, projectId }) => new Promise<Payload>((resolve) => {
          signalWriteStarted?.();
          resolveWrite = () => resolve(payload(applyCommands(first, commands), 1, projectId));
        })
      }
    });

    await session.load("project-a");
    const write = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Old route" }]);
    await writeStarted;
    await session.load("project-b");
    resolveWrite?.();

    await expect(write).resolves.toEqual({ kind: "skipped" });
    expect(session.snapshot.project?.id).toBe("project-b");
    expect(session.snapshot.project?.draftDocument.id).toBe("project-b-document");
  });

  it("does not make a new route wait behind an old route's stale write", async () => {
    let resolveOldWrite: (() => void) | undefined;
    let signalOldWriteStarted: (() => void) | undefined;
    const oldWriteStarted = new Promise<void>((resolve) => { signalOldWriteStarted = resolve; });
    const first = createDocument();
    const second = createDocument();
    second.id = "project-b-document";
    const writeProjectIds: string[] = [];
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => id === "project-a" ? payload(first, 0, id) : payload(second, 0, id),
        write: ({ commands, projectId }) => {
          writeProjectIds.push(projectId);
          if (projectId === "project-a") {
            signalOldWriteStarted?.();
            return new Promise<Payload>((resolve) => {
              resolveOldWrite = () => resolve(payload(applyCommands(first, commands), 1, projectId));
            });
          }
          return Promise.resolve(payload(applyCommands(second, commands), 1, projectId));
        }
      }
    });

    await session.load("project-a");
    const oldWrite = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Old route" }]);
    await oldWriteStarted;

    await session.load("project-b");
    await expect(session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "New route" }]))
      .resolves.toEqual({ changed: true, kind: "saved" });
    expect(writeProjectIds).toEqual(["project-a", "project-b"]);
    expect(session.snapshot.pendingWrites).toBe(0);

    resolveOldWrite?.();
    await expect(oldWrite).resolves.toEqual({ kind: "skipped" });
    expect(session.snapshot.project?.id).toBe("project-b");
  });

  it("ignores an in-flight response after reloading the same project", async () => {
    let resolveWrite: (() => void) | undefined;
    let signalWriteStarted: (() => void) | undefined;
    const writeStarted = new Promise<void>((resolve) => { signalWriteStarted = resolve; });
    const initial = createDocument();
    const reloaded = createDocument();
    reloaded.name = "Reloaded current draft";
    let loadCalls = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(++loadCalls === 1 ? initial : reloaded, loadCalls - 1, id),
        write: ({ commands, projectId }) => new Promise<Payload>((resolve) => {
          signalWriteStarted?.();
          resolveWrite = () => resolve(payload(applyCommands(initial, commands), 1, projectId));
        })
      }
    });

    await session.load("project-a");
    const write = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Old response" }]);
    await writeStarted;
    await session.load("project-a");
    resolveWrite?.();

    await expect(write).resolves.toEqual({ kind: "skipped" });
    expect(session.snapshot.project?.draftDocument.name).toBe("Reloaded current draft");
  });

  it("ignores an in-flight failure after reloading the same project", async () => {
    let rejectWrite: ((reason: Error) => void) | undefined;
    let signalWriteStarted: (() => void) | undefined;
    const writeStarted = new Promise<void>((resolve) => { signalWriteStarted = resolve; });
    const initial = createDocument();
    const reloaded = createDocument();
    reloaded.name = "Newer reload wins";
    let loadCalls = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(++loadCalls === 1 ? initial : reloaded, loadCalls - 1, id),
        write: () => new Promise<Payload>((_resolve, reject) => {
          signalWriteStarted?.();
          rejectWrite = reject;
        })
      }
    });

    await session.load("project-a");
    const write = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Will reject" }]);
    await writeStarted;
    await session.load("project-a");
    rejectWrite?.(new Error("stale network failure"));

    await expect(write).resolves.toEqual({ kind: "skipped" });
    expect(loadCalls).toBe(2);
    expect(session.snapshot.project?.draftDocument.name).toBe("Newer reload wins");
  });

  it("reloads and clears history after a failed expected-version write", async () => {
    const latest = createDocument();
    latest.name = "Reloaded latest";
    let loadCalls = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => {
          loadCalls += 1;
          return payload(loadCalls === 1 ? createDocument() : latest, loadCalls - 1, id);
        },
        write: async () => { throw new Error("version conflict"); }
      }
    });

    await session.load("project-a");
    await expect(session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Will fail" }]))
      .resolves.toMatchObject({ kind: "failed", reloaded: true });
    expect(session.snapshot.project?.draftDocument.name).toBe("Reloaded latest");
    expect(session.snapshot.canUndo).toBe(false);
    expect(session.snapshot.canRedo).toBe(false);
  });

  it("refreshes an external draft revision without dropping the mounted project", async () => {
    const current = createDocument();
    const refreshed = createDocument();
    refreshed.name = "Global styles refreshed";
    let loadCalls = 0;
    const observedProjects: Array<string | null> = [];
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(++loadCalls === 1 ? current : refreshed, loadCalls - 1, id),
        write: async ({ commands, projectId }) => payload(applyCommands(current, commands), 1, projectId)
      }
    });

    await session.load("project-a");
    await session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Local history" }]);
    const unsubscribe = session.subscribe((snapshot) => observedProjects.push(snapshot.project?.id ?? null));
    await expect(session.refreshExternal("project-a")).resolves.toMatchObject({ kind: "loaded" });
    unsubscribe();

    expect(observedProjects).not.toContain(null);
    expect(session.snapshot.project?.draftDocument.name).toBe("Global styles refreshed");
    expect(session.snapshot.canUndo).toBe(false);
    expect(session.snapshot.canRedo).toBe(false);
  });

  it("cancels queued stale intents after a failed expected-version write", async () => {
    let writeCalls = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => payload(createDocument(), 0, id),
        write: async () => {
          writeCalls += 1;
          throw new Error("version conflict");
        }
      }
    });

    await session.load("project-a");
    const first = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "First" }]);
    const second = session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Second" }]);

    await expect(first).resolves.toMatchObject({ kind: "failed", reloaded: true });
    await expect(second).resolves.toEqual({ kind: "skipped" });
    expect(writeCalls).toBe(1);
  });

  it("keeps valid history when inverse derivation rejects before any request", async () => {
    let current = createDocument();
    let version = 0;
    let loadCalls = 0;
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async (id) => {
          loadCalls += 1;
          return payload(current, version, id);
        },
        write: async ({ commands, projectId }) => {
          current = applyCommands(current, commands);
          version += 1;
          return payload(current, version, projectId);
        }
      }
    });

    await session.load("project-a");
    await session.save([{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Saved" }]);
    await expect(session.save([{ kind: "set-text", pageId: "page-index", widgetId: "missing", text: "Invalid" }]))
      .resolves.toMatchObject({ kind: "failed", reloaded: false });

    expect(loadCalls).toBe(1);
    expect(session.snapshot.canUndo).toBe(true);
    await expect(session.undo()).resolves.toEqual({ changed: true, kind: "saved" });
  });

  it("rejects a transport payload for a different project", async () => {
    const session = new DraftSession<TestProject, Record<string, never>>({
      emptyAssets: {},
      transport: {
        load: async () => payload(createDocument(), 0, "project-b"),
        write: async () => payload(createDocument())
      }
    });

    await expect(session.load("project-a")).resolves.toMatchObject({ kind: "failed" });
    expect(session.snapshot.project).toBeNull();
  });
});
