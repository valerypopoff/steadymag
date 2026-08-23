import { describe, expect, it } from "vitest";

import type { AuthService, SessionIdentity } from "./services/auth-service.js";
import type { ProjectService } from "./services/project-service.js";
import { createApp } from "./app.js";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";
import type { ProjectCommand } from "@steadymag/document-model";
import type { AssetService } from "./services/asset-service.js";

const identity: SessionIdentity = {
  userId: "owner-1",
  workspaceId: "workspace-1",
  email: "owner@example.test"
};

describe("App command request validation", () => {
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
    } finally {
      await app.close();
    }
  });
});
