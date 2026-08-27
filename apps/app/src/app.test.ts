import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

import type { AuthService, SessionIdentity } from "./services/auth-service.js";
import type { ProjectService } from "./services/project-service.js";
import { createApp } from "./app.js";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";
import { resolvePage, type ProjectCommand } from "@steadymag/document-model";
import type { AssetService } from "./services/asset-service.js";

const identity: SessionIdentity = {
  userId: "owner-1",
  workspaceId: "workspace-1",
  email: "owner@example.test"
};

describe("App command request validation", () => {
  it("serves the hashed Viewer runtime immutably and links it only for Scale Layout pages", async () => {
    const document = createFieldNotesDocument();
    document.pages[0]!.guides.scaleLayout = true;
    const runtime = {
      fileName: "viewer-runtime-test.js",
      filePath: fileURLToPath(new URL("./app.ts", import.meta.url)),
      url: "/viewer-runtime/viewer-runtime-test.js"
    };
    const app = await createApp({
      auth: {} as AuthService,
      assets: {} as AssetService,
      projects: {
        resolvePublished: async () => ({
          page: resolvePage(document, "index", "desktop"),
          assets: {},
          revision: { document }
        })
      } as unknown as ProjectService,
      sessionSecret: "test-session-secret",
      cookieSecure: false,
      publicViewerOrigin: "http://viewer.localhost",
      viewerRuntime: runtime
    });

    try {
      const viewer = await app.inject({ method: "GET", url: "/p/field-notes" });
      expect(viewer.statusCode).toBe(200);
      expect(viewer.headers["content-security-policy"]).toContain("script-src 'self'");
      expect(viewer.body).toContain('<script type="module" src="/viewer-runtime/viewer-runtime-test.js"></script>');

      const asset = await app.inject({ method: "GET", url: "/viewer-runtime/viewer-runtime-test.js" });
      expect(asset.statusCode).toBe(200);
      expect(asset.headers["content-type"]).toContain("application/javascript");
      expect(asset.headers["cache-control"]).toBe("public, max-age=31536000, immutable");

      const missing = await app.inject({ method: "GET", url: "/viewer-runtime/not-the-manifest-asset.js" });
      expect(missing.statusCode).toBe(404);
    } finally {
      await app.close();
    }

    const missingRuntimeApp = await createApp({
      auth: {} as AuthService,
      assets: {} as AssetService,
      projects: {
        resolvePublished: async () => ({
          page: resolvePage(document, "index", "desktop"),
          assets: {},
          revision: { document }
        })
      } as unknown as ProjectService,
      sessionSecret: "test-session-secret",
      cookieSecure: false,
      publicViewerOrigin: "http://viewer.localhost"
    });
    try {
      const unavailable = await missingRuntimeApp.inject({ method: "GET", url: "/p/field-notes" });
      expect(unavailable.statusCode).toBe(503);
      expect(unavailable.json().error).toContain("missing its content-hashed runtime asset");
    } finally {
      await missingRuntimeApp.close();
    }
  });

  it("exposes the authenticated workspace library and collection mutations", async () => {
    const document = createFieldNotesDocument();
    const now = new Date("2026-08-23T10:00:00.000Z");
    const collection = {
      id: "collection-1",
      workspaceId: identity.workspaceId,
      name: "Campaigns",
      createdAt: now,
      updatedAt: now
    };
    const project = {
      id: "project-1",
      workspaceId: identity.workspaceId,
      collectionId: collection.id,
      name: "Field Notes",
      slug: "field-notes",
      draftDocument: document,
      draftVersion: 3,
      publishedRevisionId: null,
      createdAt: now,
      updatedAt: now
    };
    let createInput: unknown;
    let moveInput: unknown;
    const app = await createApp({
      auth: {
        canBootstrap: async () => false,
        login: async () => identity,
        getIdentity: async (userId: string) => userId === identity.userId ? identity : null
      } as unknown as AuthService,
      assets: {
        listReadyAssets: async () => [],
        getPrivateVariant: async () => null,
        getPublicVariant: async () => null
      } as unknown as AssetService,
      projects: {
        listProjects: async () => [project],
        listCollections: async () => [collection],
        createCollection: async () => collection,
        createProject: async (input: unknown) => {
          createInput = input;
          return project;
        },
        moveProjectToCollection: async (input: unknown) => {
          moveInput = input;
          return project;
        }
      } as unknown as ProjectService,
      sessionSecret: "test-session-secret",
      cookieSecure: false,
      publicViewerOrigin: "http://viewer.localhost"
    });

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/login",
        payload: { email: identity.email, password: "not-used-by-the-test" }
      });
      const cookie = login.headers["set-cookie"]!;

      const projects = await app.inject({ method: "GET", url: "/api/projects", headers: { cookie } });
      expect(projects.statusCode).toBe(200);
      expect(projects.json()).toMatchObject({
        projects: [{ id: project.id, collectionId: collection.id, previewPageSlug: document.pages[0]!.slug }]
      });

      const collections = await app.inject({ method: "GET", url: "/api/collections", headers: { cookie } });
      expect(collections.statusCode).toBe(200);
      expect(collections.json()).toMatchObject({ collections: [{ id: collection.id, projectCount: 1 }] });

      const createdCollection = await app.inject({
        method: "POST",
        url: "/api/collections",
        headers: { cookie },
        payload: { name: collection.name }
      });
      expect(createdCollection.statusCode).toBe(201);

      const createdProject = await app.inject({
        method: "POST",
        url: "/api/projects",
        headers: { cookie },
        payload: { name: project.name, collectionId: collection.id }
      });
      expect(createdProject.statusCode).toBe(201);
      expect(createInput).toEqual({ workspaceId: identity.workspaceId, name: project.name, collectionId: collection.id });

      const movedProject = await app.inject({
        method: "PATCH",
        url: `/api/projects/${project.id}`,
        headers: { cookie },
        payload: { collectionId: null }
      });
      expect(movedProject.statusCode).toBe(200);
      expect(moveInput).toEqual({ workspaceId: identity.workspaceId, projectId: project.id, collectionId: null });
    } finally {
      await app.close();
    }
  });

  it("keeps a numeric local-font weight numeric when a widget is created", async () => {
    let receivedCommands: ProjectCommand[] | undefined;
    const app = await createApp({
      auth: {
        canBootstrap: async () => false,
        login: async () => identity,
        getIdentity: async (userId: string) => userId === identity.userId ? identity : null
      } as unknown as AuthService,
      assets: {
        listReadyAssets: async () => [],
        getPrivateVariant: async () => null,
        getPublicVariant: async () => null
      } as unknown as AssetService,
      projects: {
        draftAssetContext: async () => ({}),
        saveCommands: async (input: { commands: ProjectCommand[] }) => {
          receivedCommands = input.commands;
          return { id: "project-1", draftVersion: 1 };
        }
      } as unknown as ProjectService,
      sessionSecret: "test-session-secret",
      cookieSecure: false,
      publicViewerOrigin: "http://viewer.localhost"
    });

    try {
      const config = await app.inject({ method: "GET", url: "/api/config" });
      expect(config.json()).toEqual({ publicViewerOrigin: "http://viewer.localhost" });

      const login = await app.inject({
        method: "POST",
        url: "/api/login",
        payload: { email: identity.email, password: "not-used-by-the-test" }
      });
      const document = createFieldNotesDocument();
      const source = structuredClone(document.pages[0]!.widgets.find((widget) => widget.type === "text")!);
      if (source.type !== "text") throw new Error("Fixture must contain a text widget");
      source.id = "new-local-font-text";
      source.name = "New local font text";
      source.style.fontId = "playfair-display";
      source.style.fontWeight = 400;

      const response = await app.inject({
        method: "POST",
        url: "/api/projects/project-1/commands",
        headers: { cookie: login.headers["set-cookie"]! },
        payload: {
          expectedVersion: 0,
          commands: [{ kind: "create-widget", pageId: "page-index", widget: source }]
        }
      });

      expect(response.statusCode).toBe(200);
      const command = receivedCommands?.[0];
      expect(command?.kind).toBe("create-widget");
      expect(command?.kind === "create-widget" && typeof command.widget.style.fontWeight).toBe("number");
      expect(command?.kind === "create-widget" && command.widget.style.fontWeight).toBe(400);

      const pageCommandResponse = await app.inject({
        method: "POST",
        url: "/api/projects/project-1/commands",
        headers: { cookie: login.headers["set-cookie"]! },
        payload: {
          expectedVersion: 1,
          commands: [{
            kind: "set-page-background",
            pageId: "page-index",
            background: { type: "color", color: "#e55f64" }
          }, {
            kind: "set-page-layout",
            pageId: "page-index",
            layout: "desktop",
            patch: { width: 1_200, minHeight: 860 }
          }, {
            kind: "set-page-guides",
            pageId: "page-index",
            patch: { scaleLayout: true, showVertical: true, showGrid: true, columns: 8, gridColumns: 10, gridRowSize: 48 }
          }, {
            kind: "set-project-color-library",
            colorLibrary: ["#227a8c", ...Array.from({ length: 21 }, () => null)]
          }, {
            kind: "set-widget-style",
            pageId: "page-index",
            widgetId: "home-title",
            patch: { type: "text", sizing: "fixed", verticalAlign: "bottom" }
          }]
        }
      });
      expect(pageCommandResponse.statusCode).toBe(200);
      expect(receivedCommands).toMatchObject([
        { kind: "set-page-background", background: { type: "color", color: "#e55f64" } },
        { kind: "set-page-layout", patch: { width: 1_200, minHeight: 860 } },
        { kind: "set-page-guides", patch: { scaleLayout: true, showVertical: true, showGrid: true, columns: 8, gridColumns: 10, gridRowSize: 48 } },
        { kind: "set-project-color-library", colorLibrary: ["#227a8c", ...Array.from({ length: 21 }, () => null)] },
        { kind: "set-widget-style", widgetId: "home-title", patch: { type: "text", sizing: "fixed", verticalAlign: "bottom" } }
      ]);

      const pageLifecycleResponse = await app.inject({
        method: "POST",
        url: "/api/projects/project-1/commands",
        headers: { cookie: login.headers["set-cookie"]! },
        payload: {
          expectedVersion: 2,
          commands: [{
            kind: "set-page-details",
            pageId: "page-index",
            title: "Updated page",
            slug: "updated-page"
          }, {
            kind: "duplicate-page",
            pageId: "page-index",
            newPageId: "page-copy",
            newWidgetIds: { "home-title": "home-title-copy" }
          }, {
            kind: "reorder-pages",
            pageIds: ["page-copy", "page-index"]
          }, {
            kind: "delete-page",
            pageId: "page-copy"
          }, {
            kind: "delete-widget",
            pageId: "page-index",
            widgetId: "home-note"
          }, {
            kind: "reorder-widgets",
            pageId: "page-index",
            layout: "desktop",
            widgetIds: ["home-title", "home-note"]
          }, {
            kind: "set-widget-visibility",
            pageId: "page-index",
            widgetId: "home-title",
            layout: "mobile",
            visible: false
          }, {
            kind: "set-widget-locked",
            pageId: "page-index",
            widgetId: "home-title",
            locked: true
          }]
        }
      });
      expect(pageLifecycleResponse.statusCode).toBe(200);
      expect(receivedCommands).toMatchObject([
        { kind: "set-page-details", title: "Updated page", slug: "updated-page" },
        { kind: "duplicate-page", newPageId: "page-copy", newWidgetIds: { "home-title": "home-title-copy" } },
        { kind: "reorder-pages", pageIds: ["page-copy", "page-index"] },
        { kind: "delete-page", pageId: "page-copy" },
        { kind: "delete-widget", pageId: "page-index", widgetId: "home-note" },
        { kind: "reorder-widgets", layout: "desktop", widgetIds: ["home-title", "home-note"] },
        { kind: "set-widget-visibility", widgetId: "home-title", layout: "mobile", visible: false },
        { kind: "set-widget-locked", widgetId: "home-title", locked: true }
      ]);

      const snapshot = structuredClone(document);
      snapshot.pages[0]!.widgets = snapshot.pages[0]!.widgets.filter((widget) => widget.id !== "home-note");
      const restoreResponse = await app.inject({
        method: "POST",
        url: "/api/projects/project-1/commands",
        headers: { cookie: login.headers["set-cookie"]! },
        payload: {
          expectedVersion: 3,
          commands: [{ kind: "restore-document", document: snapshot }]
        }
      });
      expect(restoreResponse.statusCode).toBe(200);
      expect(receivedCommands).toMatchObject([{ kind: "restore-document", document: { id: snapshot.id, pages: snapshot.pages } }]);

      const emptyTextStyleResponse = await app.inject({
        method: "POST",
        url: "/api/projects/project-1/commands",
        headers: { cookie: login.headers["set-cookie"]! },
        payload: {
          expectedVersion: 3,
          commands: [{
            kind: "set-widget-style",
            pageId: "page-index",
            widgetId: "home-title",
            patch: { type: "text" }
          }]
        }
      });
      expect(emptyTextStyleResponse.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
