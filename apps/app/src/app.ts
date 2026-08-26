import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import { Type } from "@sinclair/typebox";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import {
  DocumentValidationError,
  PageBackgroundSchema,
  PageGuidesSchema,
  PageSchema,
  ProjectColorLibrarySchema,
  ProjectDocumentSchema,
  TextColorRangeSchema,
  type LayoutName,
  type ProjectCommand,
  WidgetSchema
} from "@steadymag/document-model";
import { fontCatalog } from "@steadymag/font-catalog";
import { renderViewerDocument } from "@steadymag/renderer";

import {
  AuthenticationError,
  AuthService,
  BootstrapUnavailableError,
  type SessionIdentity
} from "./services/auth-service.js";
import {
  DraftConflictError,
  ProjectCollectionNotFoundError,
  ProjectNotFoundError,
  ProjectService,
  ProjectValidationError
} from "./services/project-service.js";
import { AssetService, AssetValidationError } from "./services/asset-service.js";

const SESSION_COOKIE = "steadymag_session";
const require = createRequire(import.meta.url);

const BootstrapBody = Type.Object({
  email: Type.String(),
  password: Type.String(),
  workspaceName: Type.String()
});
const LoginBody = Type.Object({ email: Type.String(), password: Type.String() });
const CreateProjectBody = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 100 }),
  collectionId: Type.Union([Type.String({ minLength: 1 }), Type.Null()])
});
const CreateCollectionBody = Type.Object({ name: Type.String({ minLength: 1, maxLength: 100 }) });
const MoveProjectBody = Type.Object({ collectionId: Type.Union([Type.String({ minLength: 1 }), Type.Null()]) });
const GeometryPatch = Type.Partial(Type.Object({
  x: Type.Number(),
  y: Type.Number(),
  width: Type.Number({ minimum: 1 }),
  height: Type.Number({ minimum: 1 }),
  rotation: Type.Number(),
  flipX: Type.Boolean(),
  flipY: Type.Boolean()
}), { minProperties: 1 });
const SetTextCommandBody = Type.Object({
  kind: Type.Literal("set-text"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  text: Type.String(),
  colorRanges: Type.Optional(Type.Array(TextColorRangeSchema))
});
const CreateWidgetCommandBody = Type.Object({
  kind: Type.Literal("create-widget"),
  pageId: Type.String({ minLength: 1 }),
  widget: WidgetSchema
});
const DeleteWidgetCommandBody = Type.Object({
  kind: Type.Literal("delete-widget"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 })
});
const ReorderWidgetsCommandBody = Type.Object({
  kind: Type.Literal("reorder-widgets"),
  pageId: Type.String({ minLength: 1 }),
  layout: Type.Union([Type.Literal("desktop"), Type.Literal("mobile")]),
  widgetIds: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 })
});
const SetWidgetVisibilityCommandBody = Type.Object({
  kind: Type.Literal("set-widget-visibility"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  layout: Type.Union([Type.Literal("desktop"), Type.Literal("mobile")]),
  visible: Type.Boolean()
});
const SetWidgetLockedCommandBody = Type.Object({
  kind: Type.Literal("set-widget-locked"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  locked: Type.Boolean()
});
const CreatePageCommandBody = Type.Object({
  kind: Type.Literal("create-page"),
  page: PageSchema
});
const SetPageDetailsCommandBody = Type.Object({
  kind: Type.Literal("set-page-details"),
  pageId: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  slug: Type.String({ minLength: 1, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" })
});
const DuplicatePageCommandBody = Type.Object({
  kind: Type.Literal("duplicate-page"),
  pageId: Type.String({ minLength: 1 }),
  newPageId: Type.String({ minLength: 1 }),
  newWidgetIds: Type.Record(Type.String({ minLength: 1 }), Type.String({ minLength: 1 }))
});
const DeletePageCommandBody = Type.Object({
  kind: Type.Literal("delete-page"),
  pageId: Type.String({ minLength: 1 })
});
const ReorderPagesCommandBody = Type.Object({
  kind: Type.Literal("reorder-pages"),
  pageIds: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 })
});
const TextStylePatchBody = Type.Object({
  type: Type.Literal("text"),
  fontId: Type.Optional(Type.String({ minLength: 1 })),
  fontWeight: Type.Optional(Type.Integer({ minimum: 100, maximum: 900 })),
  fontSize: Type.Optional(Type.Number({ minimum: 1 })),
  lineHeight: Type.Optional(Type.Number({ minimum: 0.5 })),
  letterSpacing: Type.Optional(Type.Number()),
  color: Type.Optional(Type.String({ minLength: 1 })),
  textAlign: Type.Optional(Type.Union([Type.Literal("left"), Type.Literal("center"), Type.Literal("right"), Type.Literal("justify")])),
  sizing: Type.Optional(Type.Union([Type.Literal("auto"), Type.Literal("fixed")])),
  verticalAlign: Type.Optional(Type.Union([Type.Literal("top"), Type.Literal("bottom")])),
  tag: Type.Optional(Type.Union([Type.Literal("h1"), Type.Literal("h2"), Type.Literal("p")]))
}, { minProperties: 2 });
const ShapeStylePatchBody = Type.Object({
  type: Type.Literal("shape"),
  fill: Type.Optional(Type.String({ minLength: 1 })),
  borderRadius: Type.Optional(Type.Number({ minimum: 0 })),
  shape: Type.Optional(Type.Union([Type.Literal("rectangle"), Type.Literal("ellipse")]))
}, { minProperties: 2 });
const PictureStylePatchBody = Type.Object({
  type: Type.Literal("picture"),
  objectFit: Type.Optional(Type.Union([Type.Literal("cover"), Type.Literal("contain")])),
  focalPoint: Type.Optional(Type.Object({
    x: Type.Number({ minimum: 0, maximum: 1 }),
    y: Type.Number({ minimum: 0, maximum: 1 })
  }))
}, { minProperties: 2 });
const SetWidgetStyleCommandBody = Type.Object({
  kind: Type.Literal("set-widget-style"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  patch: Type.Union([TextStylePatchBody, ShapeStylePatchBody, PictureStylePatchBody])
});
const SetPictureContentCommandBody = Type.Object({
  kind: Type.Literal("set-picture-content"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  assetVersionId: Type.Optional(Type.String({ minLength: 1 })),
  alt: Type.Optional(Type.String()),
  decorative: Type.Optional(Type.Boolean())
}, { minProperties: 4 });
const SetGeometryCommandBody = Type.Object({
  kind: Type.Literal("set-geometry"),
  pageId: Type.String({ minLength: 1 }),
  widgetId: Type.String({ minLength: 1 }),
  layout: Type.Union([Type.Literal("desktop"), Type.Literal("mobile")]),
  patch: GeometryPatch
});
const SetPageBackgroundCommandBody = Type.Object({
  kind: Type.Literal("set-page-background"),
  pageId: Type.String({ minLength: 1 }),
  background: PageBackgroundSchema
});
const SetPageLayoutCommandBody = Type.Object({
  kind: Type.Literal("set-page-layout"),
  pageId: Type.String({ minLength: 1 }),
  layout: Type.Union([Type.Literal("desktop"), Type.Literal("mobile")]),
  patch: Type.Partial(Type.Object({
    width: Type.Number({ minimum: 240 }),
    minHeight: Type.Number({ minimum: 240 })
  }), { minProperties: 1 })
});
const SetPageGuidesCommandBody = Type.Object({
  kind: Type.Literal("set-page-guides"),
  pageId: Type.String({ minLength: 1 }),
  patch: Type.Partial(PageGuidesSchema, { minProperties: 1 })
});
const SetProjectColorLibraryCommandBody = Type.Object({
  kind: Type.Literal("set-project-color-library"),
  colorLibrary: ProjectColorLibrarySchema
});
const RestoreDocumentCommandBody = Type.Object({
  kind: Type.Literal("restore-document"),
  document: ProjectDocumentSchema
});
const CommandsBody = Type.Object({
  expectedVersion: Type.Integer({ minimum: 0 }),
  commands: Type.Array(Type.Union([
    CreateWidgetCommandBody,
    DeleteWidgetCommandBody,
    ReorderWidgetsCommandBody,
    SetWidgetVisibilityCommandBody,
    SetWidgetLockedCommandBody,
    CreatePageCommandBody,
    SetPageDetailsCommandBody,
    DuplicatePageCommandBody,
    DeletePageCommandBody,
    ReorderPagesCommandBody,
    SetTextCommandBody,
    SetWidgetStyleCommandBody,
    SetPictureContentCommandBody,
    SetGeometryCommandBody,
    SetPageBackgroundCommandBody,
    SetPageLayoutCommandBody,
    SetPageGuidesCommandBody,
    SetProjectColorLibraryCommandBody,
    RestoreDocumentCommandBody
  ]), { minItems: 1 })
});
const PublishBody = Type.Object({ expectedVersion: Type.Integer({ minimum: 0 }) });

export interface AppDependencies {
  auth: AuthService;
  assets: AssetService;
  projects: ProjectService;
  sessionSecret: string;
  cookieSecure: boolean;
  publicViewerOrigin: string;
}

export const createApp = async (dependencies: AppDependencies): Promise<FastifyInstance> => {
  const app = Fastify({ logger: true, trustProxy: true });
  const fontAssets = await resolveFontAssets();
  const publicViewerOrigin = dependencies.publicViewerOrigin.replace(/\/+$/, "");
  await app.register(cookie, { secret: dependencies.sessionSecret });
  await app.register(multipart, { limits: { files: 1, fileSize: 25 * 1024 * 1024 } });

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

  app.get("/fonts/:fontId.woff2", async (request, reply) => {
    const { fontId } = request.params as { fontId: string };
    const asset = fontAssets.get(fontId);
    if (!asset) return reply.code(404).send({ error: "Unknown local font" });
    reply.header("cache-control", "public, max-age=31536000, immutable");
    return reply.type("font/woff2").send(createReadStream(asset.path));
  });

  app.get("/fonts/:fontId/license", async (request, reply) => {
    const { fontId } = request.params as { fontId: string };
    const asset = fontAssets.get(fontId);
    if (!asset) return reply.code(404).send({ error: "Unknown local font" });
    return {
      id: asset.font.id,
      family: asset.font.family,
      provider: asset.font.provider,
      license: asset.font.license,
      licenseUrl: asset.font.licenseUrl,
      sha256: asset.font.sha256
    };
  });

  app.get("/api/bootstrap-available", async () => ({ available: await dependencies.auth.canBootstrap() }));
  app.get("/api/config", async () => ({ publicViewerOrigin }));

  app.post("/api/bootstrap", { schema: { body: BootstrapBody } }, async (request, reply) => {
    const body = request.body as { email: string; password: string; workspaceName: string };
    await dependencies.assets.ensureStorage();
    const identity = await dependencies.auth.bootstrap(body);
    const seedAsset = await dependencies.assets.createSeedImage(identity.workspaceId, identity.userId);
    await dependencies.projects.createSeededProject(identity.workspaceId, seedAsset.assetVersionId);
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
      projects: projects.map(({ id, collectionId, name, slug, draftDocument, draftVersion, publishedRevisionId, updatedAt }) => ({
        id,
        collectionId,
        name,
        slug,
        previewPageSlug: draftDocument.pages[0]?.slug ?? "index",
        draftVersion,
        publishedRevisionId,
        updatedAt
      }))
    };
  });

  app.post("/api/projects", { schema: { body: CreateProjectBody } }, async (request, reply) => {
    const identity = await getSession(request);
    const body = request.body as { name: string; collectionId: string | null };
    const project = await dependencies.projects.createProject({ workspaceId: identity.workspaceId, ...body });
    return reply.code(201).send({ project });
  });

  app.patch("/api/projects/:projectId", { schema: { body: MoveProjectBody } }, async (request) => {
    const identity = await getSession(request);
    const { projectId } = request.params as { projectId: string };
    const { collectionId } = request.body as { collectionId: string | null };
    return {
      project: await dependencies.projects.moveProjectToCollection({ workspaceId: identity.workspaceId, projectId, collectionId })
    };
  });

  app.get("/api/collections", async (request) => {
    const identity = await getSession(request);
    const [collections, projects] = await Promise.all([
      dependencies.projects.listCollections(identity.workspaceId),
      dependencies.projects.listProjects(identity.workspaceId)
    ]);
    return {
      collections: collections.map((collection) => ({
        ...collection,
        projectCount: projects.filter((project) => project.collectionId === collection.id).length
      }))
    };
  });

  app.post("/api/collections", { schema: { body: CreateCollectionBody } }, async (request, reply) => {
    const identity = await getSession(request);
    const { name } = request.body as { name: string };
    const collection = await dependencies.projects.createCollection(identity.workspaceId, name);
    return reply.code(201).send({ collection });
  });

  app.get("/api/projects/:projectId/draft", async (request) => {
    const identity = await getSession(request);
    const { projectId } = request.params as { projectId: string };
    const project = await dependencies.projects.getDraft(identity.workspaceId, projectId);
    return { project, assets: await dependencies.projects.draftAssetContext(identity.workspaceId, project.draftDocument) };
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
    return { project, assets: await dependencies.projects.draftAssetContext(identity.workspaceId, project.draftDocument) };
  });

  app.get("/api/assets/images", async (request) => {
    const identity = await getSession(request);
    return { assets: await dependencies.assets.listReadyAssets(identity.workspaceId) };
  });

  app.post("/api/assets/images", async (request, reply) => {
    const identity = await getSession(request);
    const upload = await request.file();
    if (!upload) throw new AssetValidationError("Choose one JPEG, PNG, or WebP image to upload");
    const asset = await dependencies.assets.uploadRasterImage({
      workspaceId: identity.workspaceId,
      userId: identity.userId,
      file: upload.file
    });
    return reply.code(201).send({ asset: toAssetResponse(asset) });
  });

  app.get("/api/assets/videos", async (request) => {
    const identity = await getSession(request);
    return { assets: await dependencies.assets.listReadyVideos(identity.workspaceId) };
  });

  app.post("/api/assets/videos", async (request, reply) => {
    const identity = await getSession(request);
    const upload = await request.file();
    if (!upload) throw new AssetValidationError("Choose one MP4 video to upload");
    const asset = await dependencies.assets.uploadMp4Video({
      workspaceId: identity.workspaceId,
      userId: identity.userId,
      file: upload.file
    });
    return reply.code(201).send({ asset: toVideoAssetResponse(asset) });
  });

  app.get("/api/media/:assetVersionId/:width.webp", async (request, reply) => {
    const identity = await getSession(request);
    const { assetVersionId, width } = request.params as { assetVersionId: string; width: string };
    const media = await dependencies.assets.getPrivateVariant(identity.workspaceId, assetVersionId, parseVariantWidth(width));
    if (!media) return reply.code(404).send({ error: "Image variant was not found in this workspace" });
    reply.header("cache-control", "private, no-store");
    return reply.type("image/webp").send(media.body);
  });

  app.get("/api/media/:assetVersionId/source.mp4", async (request, reply) => {
    const identity = await getSession(request);
    const { assetVersionId } = request.params as { assetVersionId: string };
    const media = await dependencies.assets.getPrivateSource(identity.workspaceId, assetVersionId);
    if (!media) return reply.code(404).send({ error: "Video was not found in this workspace" });
    reply.header("cache-control", "private, no-store");
    return reply.type("video/mp4").send(media.body);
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
    const { project, page, assets } = await dependencies.projects.preview({
      workspaceId: identity.workspaceId,
      projectId,
      pageSlug,
      layout
    });
    return reply.type("text/html; charset=utf-8").send(renderViewerDocument({
      page,
      assets,
      assetUrlFor: privateAssetUrl,
      videoUrlFor: privateVideoUrl,
      canonicalUrl: `${requestOrigin(request)}/api/preview/${projectId}/${pageSlug}`,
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
      assets: published.assets,
      assetUrlFor: publicAssetUrl,
      videoUrlFor: publicVideoUrl,
      canonicalUrl: `${publicViewerOrigin}/p/${projectSlug}`,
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
      assets: published.assets,
      assetUrlFor: publicAssetUrl,
      videoUrlFor: publicVideoUrl,
      canonicalUrl: `${publicViewerOrigin}/p/${projectSlug}/${pageSlug}`,
      language: published.revision.document.settings.language
    }));
  });

  app.get("/media/:assetVersionId/:width.webp", async (request, reply) => {
    const { assetVersionId, width } = request.params as { assetVersionId: string; width: string };
    const media = await dependencies.assets.getPublicVariant(assetVersionId, parseVariantWidth(width));
    if (!media) return reply.code(404).send({ error: "Published image variant was not found" });
    reply.header("cache-control", "public, max-age=31536000, immutable");
    return reply.type("image/webp").send(media.body);
  });

  app.get("/media/:assetVersionId/source.mp4", async (request, reply) => {
    const { assetVersionId } = request.params as { assetVersionId: string };
    const media = await dependencies.assets.getPublicSource(assetVersionId);
    if (!media) return reply.code(404).send({ error: "Published video was not found" });
    reply.header("cache-control", "public, max-age=31536000, immutable");
    return reply.type("video/mp4").send(media.body);
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof DraftConflictError) {
      return reply.code(409).send({ error: error.message, actualVersion: error.actualVersion });
    }
    if (error instanceof ProjectNotFoundError) {
      return reply.code(404).send({ error: error.message });
    }
    if (error instanceof ProjectCollectionNotFoundError) {
      return reply.code(404).send({ error: error.message });
    }
    if (error instanceof ProjectValidationError) {
      return reply.code(400).send({ error: error.message });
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
    if (error instanceof AssetValidationError) {
      return reply.code(400).send({ error: error.message });
    }
    if (hasMultipartLimitError(error)) {
      return reply.code(400).send({ error: "Media upload exceeds the 25 MB limit" });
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

const requestOrigin = (request: FastifyRequest): string => `${request.protocol}://${request.headers.host ?? "localhost"}`;

const parseVariantWidth = (value: string): number => {
  const width = Number(value);
  if (!Number.isInteger(width) || width <= 0) throw new AssetValidationError("Image variant width is invalid");
  return width;
};

const publicAssetUrl = (asset: { assetVersionId: string }, width: number): string =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;

const privateAssetUrl = (asset: { assetVersionId: string }, width: number): string =>
  `/api/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;

const publicVideoUrl = (asset: { assetVersionId: string }): string =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/source.mp4`;

const privateVideoUrl = (asset: { assetVersionId: string }): string =>
  `/api/media/${encodeURIComponent(asset.assetVersionId)}/source.mp4`;

const toAssetResponse = (asset: { assetVersionId: string; width: number; height: number; variants: { width: number; height: number }[] }) => ({
  kind: "image" as const,
  assetVersionId: asset.assetVersionId,
  width: asset.width,
  height: asset.height,
  variants: asset.variants
});

const toVideoAssetResponse = (asset: { assetVersionId: string }) => ({
  kind: "video" as const,
  assetVersionId: asset.assetVersionId,
  mimeType: "video/mp4" as const
});

const hasRequestValidation = (error: unknown): error is { validation: unknown } =>
  typeof error === "object" && error !== null && "validation" in error && Boolean(error.validation);

const hasMultipartLimitError = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "code" in error &&
  (error as { code?: unknown }).code === "FST_REQ_FILE_TOO_LARGE";

const resolveFontAssets = async (): Promise<Map<string, { font: (typeof fontCatalog)[number]; path: string }>> => {
  const assets = await Promise.all(fontCatalog.map(async (font) => {
    const path = require.resolve(font.packageAsset);
    const sha256 = createHash("sha256").update(await readFile(path)).digest("hex");
    if (sha256 !== font.sha256) {
      throw new Error(`Font asset integrity check failed for ${font.id}`);
    }
    return [font.id, { font, path }] as const;
  }));
  return new Map(assets);
};
