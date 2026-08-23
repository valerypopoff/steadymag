import cookie from "@fastify/cookie";
import { Type } from "@sinclair/typebox";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import { DocumentValidationError, type LayoutName, type ProjectCommand } from "@steadymag/document-model";
import { renderViewerDocument } from "@steadymag/renderer";

import {
  AuthenticationError,
  AuthService,
  BootstrapUnavailableError,
  type SessionIdentity
} from "./services/auth-service.js";
import {
  DraftConflictError,
  ProjectNotFoundError,
  ProjectService
} from "./services/project-service.js";

const SESSION_COOKIE = "steadymag_session";

const BootstrapBody = Type.Object({
  email: Type.String(),
  password: Type.String(),
  workspaceName: Type.String()
});
const LoginBody = Type.Object({ email: Type.String(), password: Type.String() });
const GeometryPatch = Type.Partial(Type.Object({
  x: Type.Number(),
  y: Type.Number(),
  width: Type.Number({ minimum: 1 }),
  height: Type.Number({ minimum: 1 }),
  rotation: Type.Number()
}), { minProperties: 1 });
const SetTextCommandBody = Type.Object({
  kind: Type.Literal("set-text"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  text: Type.String()
});
const SetGeometryCommandBody = Type.Object({
  kind: Type.Literal("set-geometry"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  layout: Type.Union([Type.Literal("desktop"), Type.Literal("mobile")]),
  patch: GeometryPatch
});
const CommandsBody = Type.Object({
  expectedVersion: Type.Integer({ minimum: 0 }),
  commands: Type.Array(Type.Union([SetTextCommandBody, SetGeometryCommandBody]), { minItems: 1 })
});
const PublishBody = Type.Object({ expectedVersion: Type.Integer({ minimum: 0 }) });

export interface AppDependencies {
  auth: AuthService;
  projects: ProjectService;
  sessionSecret: string;
  cookieSecure: boolean;
  publicViewerOrigin: string;
}

export const createApp = async (dependencies: AppDependencies): Promise<FastifyInstance> => {
  const app = Fastify({ logger: true, trustProxy: true });
  await app.register(cookie, { secret: dependencies.sessionSecret });

  const getSession = async (request: FastifyRequest): Promise<SessionIdentity> => {
    const signedCookie = request.cookies[SESSION_COOKIE];
    if (!signedCookie) {
      throw new AuthenticationError("Sign in is required");
    }
    const unsigned = request.unsignCookie(signedCookie);
    if (!unsigned.valid || !unsigned.value) {
      throw new AuthenticationError("Your session is invalid; sign in again");
    }
    const identity = await dependencies.auth.getIdentity(unsigned.value);
    if (!identity) {
      throw new AuthenticationError("Your session is no longer valid");
    }
    return identity;
  };

  const setSession = (reply: FastifyReply, identity: SessionIdentity): void => {
    reply.setCookie(SESSION_COOKIE, identity.userId, {
      httpOnly: true,
      sameSite: "lax",
      secure: dependencies.cookieSecure,
      path: "/",
      signed: true,
      maxAge: 60 * 60 * 12
    });
  };

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/api/bootstrap-available", async () => ({ available: await dependencies.auth.canBootstrap() }));

  app.post("/api/bootstrap", { schema: { body: BootstrapBody } }, async (request, reply) => {
    const body = request.body as { email: string; password: string; workspaceName: string };
    const identity = await dependencies.auth.bootstrap(body);
    await dependencies.projects.createSeededProject(identity.workspaceId);
    setSession(reply, identity);
    return { identity };
  });

  app.post("/api/login", { schema: { body: LoginBody } }, async (request, reply) => {
    const identity = await dependencies.auth.login(request.body as { email: string; password: string });
    setSession(reply, identity);
    return { identity };
  });

  app.post("/api/logout", async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  app.get("/api/session", async (request) => ({ identity: await getSession(request) }));

  app.get("/api/projects", async (request) => {
    const identity = await getSession(request);
    const projects = await dependencies.projects.listProjects(identity.workspaceId);
    return {
      projects: projects.map(({ id, name, slug, draftVersion, publishedRevisionId }) => ({
        id,
        name,
        slug,
        draftVersion,
        publishedRevisionId
      }))
    };
  });

  app.get("/api/projects/:projectId/draft", async (request) => {
    const identity = await getSession(request);
    const { projectId } = request.params as { projectId: string };
    const project = await dependencies.projects.getDraft(identity.workspaceId, projectId);
    return { project };
  });

  app.post("/api/projects/:projectId/commands", { schema: { body: CommandsBody } }, async (request) => {
    const identity = await getSession(request);
    const { projectId } = request.params as { projectId: string };
    const body = request.body as { expectedVersion: number; commands: ProjectCommand[] };
    const project = await dependencies.projects.saveCommands({
      workspaceId: identity.workspaceId,
      projectId,
      expectedVersion: body.expectedVersion,
      commands: body.commands
    });
    return { project };
  });

  app.post("/api/projects/:projectId/publish", { schema: { body: PublishBody } }, async (request) => {
    const identity = await getSession(request);
    const { projectId } = request.params as { projectId: string };
    const body = request.body as { expectedVersion: number };
    const revision = await dependencies.projects.publish({
      workspaceId: identity.workspaceId,
      projectId,
      expectedVersion: body.expectedVersion,
      createdByUserId: identity.userId
    });
    return { revision };
  });

  app.get("/api/preview/:projectId/:pageSlug", async (request, reply) => {
    const identity = await getSession(request);
    const { projectId, pageSlug } = request.params as { projectId: string; pageSlug: string };
    const layout = normalizeLayout((request.query as { layout?: string }).layout);
    const { project, page } = await dependencies.projects.preview({
      workspaceId: identity.workspaceId,
      projectId,
      pageSlug,
      layout
    });
    return reply.type("text/html; charset=utf-8").send(renderViewerDocument({
      page,
      canonicalUrl: `http://studio.localhost/api/preview/${projectId}/${pageSlug}`,
      language: project.draftDocument.settings.language,
      preview: true
    }));
  });

  app.get("/p/:projectSlug", async (request, reply) => {
    const { projectSlug } = request.params as { projectSlug: string };
    const published = await dependencies.projects.resolvePublished({
      projectSlug,
      pageSlug: "index",
      layout: normalizeLayout((request.query as { layout?: string }).layout)
    });
    return reply.type("text/html; charset=utf-8").send(renderViewerDocument({
      page: published.page,
      canonicalUrl: `${dependencies.publicViewerOrigin}/p/${projectSlug}`,
      language: published.revision.document.settings.language
    }));
  });

  app.get("/p/:projectSlug/:pageSlug", async (request, reply) => {
    const { projectSlug, pageSlug } = request.params as { projectSlug: string; pageSlug: string };
    const published = await dependencies.projects.resolvePublished({
      projectSlug,
      pageSlug,
      layout: normalizeLayout((request.query as { layout?: string }).layout)
    });
    return reply.type("text/html; charset=utf-8").send(renderViewerDocument({
      page: published.page,
      canonicalUrl: `${dependencies.publicViewerOrigin}/p/${projectSlug}/${pageSlug}`,
      language: published.revision.document.settings.language
    }));
  });

  app.get("/assets/:assetRef.svg", async (request, reply) => {
    const { assetRef } = request.params as { assetRef: string };
    if (assetRef !== "fixture-aurora") {
      return reply.code(404).send({ error: "Unknown fixture asset" });
    }
    return reply.type("image/svg+xml").send(fixtureAuroraSvg());
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof DraftConflictError) {
      return reply.code(409).send({ error: error.message, actualVersion: error.actualVersion });
    }
    if (error instanceof ProjectNotFoundError) {
      return reply.code(404).send({ error: error.message });
    }
    if (error instanceof AuthenticationError) {
      return reply.code(401).send({ error: error.message });
    }
    if (error instanceof BootstrapUnavailableError) {
      return reply.code(409).send({ error: error.message });
    }
    if (error instanceof DocumentValidationError) {
      return reply.code(400).send({ error: error.message });
    }
    if (hasRequestValidation(error)) {
      return reply.code(400).send({ error: "Request validation failed" });
    }
    app.log.error(error);
    return reply.code(500).send({ error: "Unexpected server error" });
  });

  return app;
};

const normalizeLayout = (value: string | undefined): LayoutName => value === "mobile" ? "mobile" : "desktop";

const hasRequestValidation = (error: unknown): error is { validation: unknown } =>
  typeof error === "object" && error !== null && "validation" in error && Boolean(error.validation);

const fixtureAuroraSvg = (): string => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" role="img" aria-label="Abstract violet aurora">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#34234d"/><stop offset="0.48" stop-color="#846ecf"/><stop offset="1" stop-color="#f5a78c"/>
    </linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="42"/></filter>
  </defs>
  <rect width="800" height="900" fill="url(#sky)"/>
  <circle cx="155" cy="225" r="170" fill="#f8dbab" opacity=".65" filter="url(#blur)"/>
  <circle cx="620" cy="540" r="240" fill="#5741a0" opacity=".8" filter="url(#blur)"/>
  <path d="M0 700 C160 610 255 760 390 690 S650 610 800 730 V900 H0Z" fill="#171528" opacity=".8"/>
</svg>`;
