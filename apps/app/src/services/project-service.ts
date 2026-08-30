import { randomUUID } from "node:crypto";

import { Value } from "@sinclair/typebox/value";

import {
  applyCommands,
  assetRenderContextFromManifest,
  DocumentValidationError,
  allTextStyles,
  isReservedTextStyleId,
  isStandardTextStyleId,
  referencedAssetVersionIds,
  resolvePage,
  standardTextStyles,
  textStylePatch,
  validateProjectDocument,
  type AssetManifest,
  type AssetRenderContext,
  type LayoutName,
  type ProjectCommand,
  type ProjectDocument,
  type ProjectLinkStyle,
  type ProjectLinkStyleLibrary,
  ProjectLinkStyleLibrarySchema,
  type ProjectTextStyle,
  type ProjectTextStyleLibrary,
  type ProjectWidgetPresetLibrary,
  ProjectTextStyleLibrarySchema,
  type ResolvedPage
} from "@steadymag/document-model";
import { getFont, isFontId, normalizeFontLibrary, standardProjectFontLibrary, supportsFontWeight } from "@steadymag/font-catalog";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  collectionId: string | null;
  name: string;
  slug: string;
  draftDocument: ProjectDocument;
  draftVersion: number;
  publishedRevisionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectCollectionRecord {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublishedRevisionRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  document: ProjectDocument;
  revisionNumber: number;
  assetManifest: AssetManifest;
  metadata: Record<string, unknown>;
}

export interface WorkspaceTextStyleLibraryRecord {
  styles: ProjectTextStyleLibrary;
  version: number;
}

export interface WorkspaceLinkStyleLibraryRecord {
  styles: ProjectLinkStyleLibrary;
  version: number;
}

export interface WorkspaceStyleLibraries {
  textStyles: WorkspaceTextStyleLibraryRecord;
  linkStyles: WorkspaceLinkStyleLibraryRecord;
}

export interface AssetManifestResolver {
  buildManifest(workspaceId: string, document: ProjectDocument): Promise<AssetManifest>;
}

export interface ProjectRepository {
  create(project: ProjectRecord): Promise<ProjectRecord>;
  /**
   * Creates a project while holding the same workspace lock used by Global
   * Text-style propagation. The callback receives the library that was
   * current at that exact serialisation point.
   */
  createWithWorkspaceStyleLibraries(input: {
    workspaceId: string;
    create: (libraries: WorkspaceStyleLibraries) => ProjectRecord;
  }): Promise<ProjectRecord>;
  list(workspaceId: string): Promise<ProjectRecord[]>;
  get(workspaceId: string, projectId: string): Promise<ProjectRecord | null>;
  getWorkspaceFontLibrary(workspaceId: string): Promise<string[]>;
  rememberWorkspaceFont(workspaceId: string, fontId: string): Promise<void>;
  getWorkspaceTextStyleLibrary(workspaceId: string): Promise<WorkspaceTextStyleLibraryRecord>;
  getWorkspaceLinkStyleLibrary(workspaceId: string): Promise<WorkspaceLinkStyleLibraryRecord>;
  /**
   * Applies one workspace-style revision and its project materialisations under
   * the same workspace/project locks. `transformProject` must be pure: a
   * thrown validation error rolls the entire operation back.
   */
  synchronizeWorkspaceTextStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectTextStyleLibrary;
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceTextStyleLibraryRecord | null>;
  synchronizeWorkspaceLinkStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectLinkStyleLibrary;
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceLinkStyleLibraryRecord | null>;
  createCollection(collection: ProjectCollectionRecord): Promise<ProjectCollectionRecord>;
  listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]>;
  getCollection(workspaceId: string, collectionId: string): Promise<ProjectCollectionRecord | null>;
  moveToCollection(input: { workspaceId: string; projectId: string; collectionId: string | null }): Promise<ProjectRecord | null>;
  saveDraftIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    document: ProjectDocument;
  }): Promise<ProjectRecord | null>;
  publishIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    createdByUserId: string;
    document: ProjectDocument;
    assetManifest: AssetManifest;
    assetVersionIds: string[];
    metadata: Record<string, unknown>;
  }): Promise<PublishedRevisionRecord | null>;
  getPublished(projectSlug: string): Promise<PublishedRevisionRecord | null>;
}

export class ProjectNotFoundError extends Error {
  public constructor() {
    super("Project was not found in this workspace");
    this.name = "ProjectNotFoundError";
  }
}

export class ProjectCollectionNotFoundError extends Error {
  public constructor() {
    super("Collection was not found in this workspace");
    this.name = "ProjectCollectionNotFoundError";
  }
}

export class ProjectValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ProjectValidationError";
  }
}

export class DraftConflictError extends Error {
  public constructor(public readonly actualVersion: number) {
    super("Draft was changed by another save. Reload before retrying.");
    this.name = "DraftConflictError";
  }
}

export class WorkspaceTextStyleConflictError extends Error {
  public constructor() {
    super("Global Text styles changed elsewhere. Reload before retrying.");
    this.name = "WorkspaceTextStyleConflictError";
  }
}

export class WorkspaceLinkStyleConflictError extends Error {
  public constructor() {
    super("Global Link styles changed elsewhere. Reload before retrying.");
    this.name = "WorkspaceLinkStyleConflictError";
  }
}

export class ProjectService {
  public constructor(
    private readonly repository: ProjectRepository,
    private readonly assets: AssetManifestResolver
  ) {}

  public async createSeededProject(workspaceId: string, seedAssetVersionId?: string): Promise<ProjectRecord> {
    const id = randomUUID();
    const document = createFieldNotesDocument(seedAssetVersionId);
    document.id = id;
    const now = new Date();
    return this.repository.create({
      id,
      workspaceId,
      collectionId: null,
      name: document.name,
      slug: document.slug,
      draftDocument: document,
      draftVersion: 0,
      publishedRevisionId: null,
      createdAt: now,
      updatedAt: now
    });
  }

  public async createProject(input: {
    workspaceId: string;
    name: string;
    collectionId: string | null;
  }): Promise<ProjectRecord> {
    const name = normalizeLibraryName(input.name, "Project name");
    await this.assertCollection(input.workspaceId, input.collectionId);
    const rememberedFontIds = await this.repository.getWorkspaceFontLibrary(input.workspaceId);
    const id = randomUUID();
    const slug = `${slugify(name)}-${id.slice(0, 8)}`;
    const now = new Date();
    return this.repository.createWithWorkspaceStyleLibraries({
      workspaceId: input.workspaceId,
      create: (globalLibraries) => {
        const fontLibrary = initialBlankProjectFontLibrary(rememberedFontIds, globalLibraries.textStyles.styles);
        return {
          id,
          workspaceId: input.workspaceId,
          collectionId: input.collectionId,
          name,
          slug,
          draftDocument: createBlankDocument(id, name, slug, fontLibrary, globalLibraries.textStyles.styles, globalLibraries.linkStyles.styles),
          draftVersion: 0,
          publishedRevisionId: null,
          createdAt: now,
          updatedAt: now
        };
      }
    });
  }

  /**
   * This is a workspace preference, deliberately separate from the document
   * command stream. Only an explicit Google Fonts Library action invokes it;
   * importing or otherwise editing a project font library must not silently
   * change the defaults for later blank projects.
   */
  public async rememberWorkspaceFont(workspaceId: string, fontId: string): Promise<void> {
    if (!isFontId(fontId)) {
      throw new ProjectValidationError(`Unknown Google font id: ${fontId}`);
    }
    await this.repository.rememberWorkspaceFont(workspaceId, fontId);
  }

  public getWorkspaceTextStyles(workspaceId: string): Promise<WorkspaceTextStyleLibraryRecord> {
    return this.repository.getWorkspaceTextStyleLibrary(workspaceId);
  }

  public getWorkspaceLinkStyles(workspaceId: string): Promise<WorkspaceLinkStyleLibraryRecord> {
    return this.repository.getWorkspaceLinkStyleLibrary(workspaceId);
  }

  /**
   * A global Text style is deliberately materialised into every project
   * document. Published revisions and the shared Viewer therefore remain
   * self-contained, while this one workspace write still updates every linked
   * Text widget atomically.
   */
  public async saveWorkspaceTextStyles(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectTextStyleLibrary;
  }): Promise<WorkspaceTextStyleLibraryRecord> {
    const styles = normalizeWorkspaceTextStyles(input.styles);
    const current = await this.repository.getWorkspaceTextStyleLibrary(input.workspaceId);
    if (current.version !== input.expectedVersion) throw new WorkspaceTextStyleConflictError();

    let saved: WorkspaceTextStyleLibraryRecord | null;
    try {
      saved = await this.repository.synchronizeWorkspaceTextStyleLibrary({
        workspaceId: input.workspaceId,
        expectedVersion: input.expectedVersion,
        styles,
        transformProject: (project) => synchronizeProjectTextStyles(project.draftDocument, current.styles, styles)
      });
    } catch (error) {
      if (error instanceof DocumentValidationError) {
        throw new ProjectValidationError(`Global Text styles cannot be applied: ${error.message}`);
      }
      throw error;
    }
    if (!saved) throw new WorkspaceTextStyleConflictError();

    // A global style is already usable in a fresh project because its font is
    // included while the project and global library share one workspace lock.
    // Remembering the face also preserves it after the style is later removed,
    // but this convenience preference must not turn a committed global edit
    // into a false API failure.
    try {
      await Promise.all(styles.map((style) => this.repository.rememberWorkspaceFont(input.workspaceId, style.fontId)));
    } catch {
      // The durable Global-style transaction above remains authoritative.
    }
    return saved;
  }

  /** Link styles are materialised into project documents for renderer and
   * published-revision portability. Unlike Text styles they resolve at render
   * time, so only a removed style's widget references need rewriting. */
  public async saveWorkspaceLinkStyles(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectLinkStyleLibrary;
  }): Promise<WorkspaceLinkStyleLibraryRecord> {
    const styles = normalizeWorkspaceLinkStyles(input.styles);
    const current = await this.repository.getWorkspaceLinkStyleLibrary(input.workspaceId);
    if (current.version !== input.expectedVersion) throw new WorkspaceLinkStyleConflictError();

    let saved: WorkspaceLinkStyleLibraryRecord | null;
    try {
      saved = await this.repository.synchronizeWorkspaceLinkStyleLibrary({
        workspaceId: input.workspaceId,
        expectedVersion: input.expectedVersion,
        styles,
        transformProject: (project) => synchronizeProjectLinkStyles(project.draftDocument, current.styles, styles)
      });
    } catch (error) {
      if (error instanceof DocumentValidationError) {
        throw new ProjectValidationError(`Global Link styles cannot be applied: ${error.message}`);
      }
      throw error;
    }
    if (!saved) throw new WorkspaceLinkStyleConflictError();
    return saved;
  }

  public async createCollection(workspaceId: string, rawName: string): Promise<ProjectCollectionRecord> {
    const name = normalizeLibraryName(rawName, "Collection name");
    const now = new Date();
    return this.repository.createCollection({ id: randomUUID(), workspaceId, name, createdAt: now, updatedAt: now });
  }

  public listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]> {
    return this.repository.listCollections(workspaceId);
  }

  public async moveProjectToCollection(input: {
    workspaceId: string;
    projectId: string;
    collectionId: string | null;
  }): Promise<ProjectRecord> {
    await this.getDraft(input.workspaceId, input.projectId);
    await this.assertCollection(input.workspaceId, input.collectionId);
    const moved = await this.repository.moveToCollection(input);
    if (!moved) throw new ProjectNotFoundError();
    return moved;
  }

  public listProjects(workspaceId: string): Promise<ProjectRecord[]> {
    return this.repository.list(workspaceId);
  }

  private async assertCollection(workspaceId: string, collectionId: string | null): Promise<void> {
    if (collectionId === null) return;
    if (!await this.repository.getCollection(workspaceId, collectionId)) {
      throw new ProjectCollectionNotFoundError();
    }
  }

  public async getDraft(workspaceId: string, projectId: string): Promise<ProjectRecord> {
    const project = await this.repository.get(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError();
    }
    return project;
  }

  public async saveCommands(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    commands: readonly ProjectCommand[];
  }): Promise<ProjectRecord> {
    const current = await this.getDraft(input.workspaceId, input.projectId);
    if (current.draftVersion !== input.expectedVersion) {
      throw new DraftConflictError(current.draftVersion);
    }

    const nextDocument = applyCommands(current.draftDocument, input.commands);
    await this.assets.buildManifest(input.workspaceId, nextDocument);
    if (documentsAreEqual(current.draftDocument, nextDocument)) {
      return current;
    }
    const saved = await this.repository.saveDraftIfVersion({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.expectedVersion,
      document: nextDocument
    });
    if (!saved) {
      const latest = await this.getDraft(input.workspaceId, input.projectId);
      throw new DraftConflictError(latest.draftVersion);
    }
    return saved;
  }

  public async preview(input: {
    workspaceId: string;
    projectId: string;
    pageSlug: string;
    layout: LayoutName;
  }): Promise<{ project: ProjectRecord; page: ResolvedPage; assets: AssetRenderContext }> {
    const project = await this.getDraft(input.workspaceId, input.projectId);
    const manifest = await this.assets.buildManifest(input.workspaceId, project.draftDocument);
    return {
      project,
      page: resolvePage(project.draftDocument, input.pageSlug, input.layout),
      assets: assetRenderContextFromManifest(manifest)
    };
  }

  public async draftAssetContext(workspaceId: string, document: ProjectDocument): Promise<AssetRenderContext> {
    return assetRenderContextFromManifest(await this.assets.buildManifest(workspaceId, document));
  }

  public async publish(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    createdByUserId: string;
  }): Promise<PublishedRevisionRecord> {
    const current = await this.getDraft(input.workspaceId, input.projectId);
    if (current.draftVersion !== input.expectedVersion) {
      throw new DraftConflictError(current.draftVersion);
    }
    validateProjectDocument(current.draftDocument);
    validatePictureAccessibility(current.draftDocument);

    const assetManifest = await this.assets.buildManifest(input.workspaceId, current.draftDocument);
    const published = await this.repository.publishIfVersion({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.expectedVersion,
      createdByUserId: input.createdByUserId,
      document: current.draftDocument,
      assetManifest,
      assetVersionIds: referencedAssetVersionIds(current.draftDocument),
      metadata: buildPublishMetadata(current.draftDocument)
    });
    if (!published) {
      const latest = await this.getDraft(input.workspaceId, input.projectId);
      throw new DraftConflictError(latest.draftVersion);
    }
    return published;
  }

  public async resolvePublished(input: {
    projectSlug: string;
    pageSlug: string;
    layout: LayoutName;
  }): Promise<{ revision: PublishedRevisionRecord; page: ResolvedPage; assets: AssetRenderContext }> {
    const revision = await this.repository.getPublished(input.projectSlug);
    if (!revision) {
      throw new ProjectNotFoundError();
    }
    return {
      revision,
      page: resolvePage(revision.document, input.pageSlug, input.layout),
      assets: assetRenderContextFromManifest(revision.assetManifest)
    };
  }
}

const buildPublishMetadata = (document: ProjectDocument): Record<string, unknown> => ({
  pages: document.pages.map((page) => ({
    id: page.id,
    slug: page.slug,
    title: page.metadata.title,
    description: page.metadata.description
  }))
});

const documentsAreEqual = (left: ProjectDocument, right: ProjectDocument): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const validatePictureAccessibility = (document: ProjectDocument): void => {
  for (const page of document.pages) {
    for (const widget of page.widgets) {
      if (widget.type === "picture" && !widget.content.decorative && widget.content.alt.trim().length === 0) {
        throw new DocumentValidationError(`Picture ${widget.id} needs alternative text or must be decorative before publishing`);
      }
    }
  }
};

const normalizeLibraryName = (rawName: string, label: string): string => {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 100) {
    throw new ProjectValidationError(`${label} must contain between 1 and 100 characters`);
  }
  return name;
};

const slugify = (name: string): string => name
  .normalize("NFKD")
  .toLowerCase()
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "") || "project";

const initialBlankProjectFontLibrary = (
  rememberedFontIds: readonly string[],
  globalTextStyles: readonly ProjectTextStyle[] = []
): string[] => [
  ...standardProjectFontLibrary,
  ...normalizeFontLibrary([...rememberedFontIds, ...globalTextStyles.map((style) => style.fontId)])
    .filter((fontId) => fontId !== standardProjectFontLibrary[0])
];

const createBlankDocument = (
  id: string,
  name: string,
  slug: string,
  fontLibrary: readonly string[],
  globalTextStyles: readonly ProjectTextStyle[] = [],
  globalLinkStyles: readonly ProjectLinkStyle[] = []
): ProjectDocument => ({
  schemaVersion: 6,
  id,
  name,
  slug,
  settings: {
    language: "en",
    colorLibrary: Array.from({ length: 22 }, () => null),
    fontLibrary: [...fontLibrary],
    textStyles: mergeTextStyleLibraries(
      standardTextStyles(fontLibrary[0] ?? standardProjectFontLibrary[0]),
      globalTextStyles
    ),
    ...(globalLinkStyles.length > 0 ? { linkStyles: mergeLinkStyleLibraries([], globalLinkStyles) } : {})
  },
  pages: [{
    id: randomUUID(),
    title: "Home",
    slug: "index",
    metadata: { title: name, description: "" },
    canvas: { width: 1440, minHeight: 900, background: "#f2f0ec" },
    mobileCanvasOverride: { width: 390, minHeight: 760 },
    background: { type: "color", color: "#f2f0ec" },
    guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 },
    widgets: []
  }]
});

const normalizeWorkspaceTextStyles = (styles: ProjectTextStyleLibrary): ProjectTextStyleLibrary => {
  if (!Value.Check(ProjectTextStyleLibrarySchema, styles)) {
    throw new ProjectValidationError("Global Text style library is malformed");
  }
  const ids = new Set<string>();
  const authoredStandardIds = new Set(styles.filter((style) => isStandardTextStyleId(style.id)).map((style) => style.id));
  const names = new Set(standardTextStyles("roboto")
    .filter((style) => !authoredStandardIds.has(style.id))
    .map((style) => style.name.toLocaleLowerCase()));

  return styles.map((style) => {
    const id = style.id.trim();
    const name = style.name.trim();
    if (!id || !name) throw new ProjectValidationError("Global Text style id and name are required");
    if (isReservedTextStyleId(id) && !isStandardTextStyleId(id)) {
      throw new ProjectValidationError(`Unknown reserved global Text style id: ${id}`);
    }
    if (ids.has(id)) throw new ProjectValidationError(`Duplicate global Text style id: ${id}`);
    if (names.has(name.toLocaleLowerCase())) throw new ProjectValidationError(`Duplicate global Text style name: ${name}`);
    const font = getFont(style.fontId);
    if (!font || !supportsFontWeight(font, style.fontWeight)) {
      throw new ProjectValidationError(`Global Text style ${id} has an unsupported font or weight`);
    }
    if (!Number.isFinite(style.fontSize) || style.fontSize < 1 || !Number.isFinite(style.lineHeight) || style.lineHeight <= 0 || !Number.isFinite(style.letterSpacing)) {
      throw new ProjectValidationError(`Global Text style ${id} has invalid typography metrics`);
    }
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return { ...style, id, name };
  });
};

const mergeTextStyleLibraries = (
  base: readonly ProjectTextStyle[],
  globalStyles: readonly ProjectTextStyle[]
): ProjectTextStyleLibrary => {
  const globalIds = new Set(globalStyles.map((style) => style.id));
  const localStyles = base.filter((style) => !globalIds.has(style.id));
  const names = new Set(localStyles.map((style) => style.name.toLocaleLowerCase()));
  return [...localStyles, ...globalStyles.map((style) => {
    const name = uniqueMaterializedGlobalStyleName(style.name, names);
    names.add(name.toLocaleLowerCase());
    return { ...structuredClone(style), name };
  })];
};

/**
 * Project and Global scopes may legitimately contain a style with the same
 * label. The project document still needs a single unambiguous library for
 * command validation, so only the materialised global copy gets a stable
 * suffix. Its ID and all rendered typography remain exactly the global style.
 */
const uniqueMaterializedGlobalStyleName = (name: string, usedNames: ReadonlySet<string>): string => {
  if (!usedNames.has(name.toLocaleLowerCase())) return name;
  const base = `${name} (Global)`;
  if (!usedNames.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`.toLocaleLowerCase())) suffix += 1;
  return `${base} ${suffix}`;
};

const synchronizeProjectTextStyles = (
  document: ProjectDocument,
  previousGlobalStyles: readonly ProjectTextStyle[],
  nextGlobalStyles: readonly ProjectTextStyle[]
): ProjectDocument => {
  const previousGlobalIds = new Set(previousGlobalStyles.map((style) => style.id));
  const nextGlobalIds = new Set(nextGlobalStyles.map((style) => style.id));
  const nextStyles = mergeTextStyleLibraries(
    document.settings.textStyles.filter((style) => !previousGlobalIds.has(style.id) && !nextGlobalIds.has(style.id)),
    nextGlobalStyles
  );
  const currentEffectiveStyles = allTextStyles(
    document.settings.textStyles,
    normalizeFontLibrary(document.settings.fontLibrary)[0] ?? "roboto"
  );
  const nextEffectiveStyles = allTextStyles(
    nextStyles,
    normalizeFontLibrary(document.settings.fontLibrary)[0] ?? "roboto"
  );
  const nextById = new Map(nextEffectiveStyles.map((style) => [style.id, style]));
  const currentById = new Map(currentEffectiveStyles.map((style) => [style.id, style]));
  const changedIds = new Set([...currentById.keys(), ...nextById.keys()].filter((id) =>
    JSON.stringify(currentById.get(id)) !== JSON.stringify(nextById.get(id))
  ));
  const currentFontLibrary = normalizeFontLibrary(document.settings.fontLibrary);
  const nextFontLibrary = normalizeFontLibrary([
    ...currentFontLibrary,
    ...nextGlobalStyles.map((style) => style.fontId)
  ]);
  const commands: ProjectCommand[] = [
    ...(JSON.stringify(currentFontLibrary) === JSON.stringify(nextFontLibrary)
      ? []
      : [{ kind: "set-project-font-library" as const, fontLibrary: nextFontLibrary }]),
    { kind: "set-project-text-styles", textStyles: nextStyles }
  ];

  for (const page of document.pages) {
    for (const widget of page.widgets) {
      if (widget.type !== "text" || !widget.style.styleId || !changedIds.has(widget.style.styleId)) continue;
      const replacement = nextById.get(widget.style.styleId);
      if (!replacement) {
        commands.push({ kind: "set-widget-style", pageId: page.id, widgetId: widget.id, patch: { type: "text", styleId: null } });
        continue;
      }
      commands.push({
        kind: "set-widget-style",
        pageId: page.id,
        widgetId: widget.id,
        patch: { type: "text", ...textStylePatch(replacement) }
      }, {
        // A global style's base colour replaces only inline colour overrides.
        // Explicitly retain marks: omitted marks mean a legacy whole-text
        // replacement and intentionally clear links/emphasis.
        kind: "set-text",
        pageId: page.id,
        widgetId: widget.id,
        text: widget.content.text,
        colorRanges: [],
        marks: widget.content.marks ?? []
      });
    }
  }
  return applyCommands(document, commands);
};

const normalizeWorkspaceLinkStyles = (styles: ProjectLinkStyleLibrary): ProjectLinkStyleLibrary => {
  if (!Value.Check(ProjectLinkStyleLibrarySchema, styles)) {
    throw new ProjectValidationError("Global Link style library is malformed");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const colorPattern = /^#[\da-f]{6}$/i;
  return styles.map((style) => {
    const id = style.id.trim();
    const name = style.name.trim();
    if (!id || !name) throw new ProjectValidationError("Global Link style id and name are required");
    if (ids.has(id)) throw new ProjectValidationError(`Duplicate global Link style id: ${id}`);
    if (names.has(name.toLocaleLowerCase())) throw new ProjectValidationError(`Duplicate global Link style name: ${name}`);
    const normalizeState = (state: ProjectLinkStyle["normal"]) => {
      if (!colorPattern.test(state.color) || !colorPattern.test(state.underlineColor) ||
        !Number.isFinite(state.underlineWidth) || state.underlineWidth < 0 ||
        !Number.isFinite(state.padding) || state.padding < 0) {
        throw new ProjectValidationError(`Global Link style ${id} has invalid appearance values`);
      }
      return { ...state, color: state.color.toLowerCase(), underlineColor: state.underlineColor.toLowerCase() };
    };
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return { id, name, normal: normalizeState(style.normal), hover: normalizeState(style.hover) };
  });
};

const mergeLinkStyleLibraries = (
  base: readonly ProjectLinkStyle[],
  globalStyles: readonly ProjectLinkStyle[]
): ProjectLinkStyleLibrary => {
  const globalIds = new Set(globalStyles.map((style) => style.id));
  const localStyles = base.filter((style) => !globalIds.has(style.id));
  const names = new Set(localStyles.map((style) => style.name.toLocaleLowerCase()));
  return [...localStyles, ...globalStyles.map((style) => {
    const name = uniqueMaterializedGlobalLinkStyleName(style.name, names);
    names.add(name.toLocaleLowerCase());
    return { ...structuredClone(style), name };
  })];
};

const uniqueMaterializedGlobalLinkStyleName = (name: string, usedNames: ReadonlySet<string>): string => {
  if (!usedNames.has(name.toLocaleLowerCase())) return name;
  const base = `${name} (Global)`;
  if (!usedNames.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`.toLocaleLowerCase())) suffix += 1;
  return `${base} ${suffix}`;
};

const synchronizeProjectLinkStyles = (
  document: ProjectDocument,
  previousGlobalStyles: readonly ProjectLinkStyle[],
  nextGlobalStyles: readonly ProjectLinkStyle[]
): ProjectDocument => {
  const previousGlobalIds = new Set(previousGlobalStyles.map((style) => style.id));
  const nextGlobalIds = new Set(nextGlobalStyles.map((style) => style.id));
  const nextStyles = mergeLinkStyleLibraries(
    (document.settings.linkStyles ?? []).filter((style) => !previousGlobalIds.has(style.id) && !nextGlobalIds.has(style.id)),
    nextGlobalStyles
  );
  const commands: ProjectCommand[] = [{ kind: "set-project-link-styles", linkStyles: nextStyles }];
  for (const page of document.pages) {
    for (const widget of page.widgets) {
      if (widget.type !== "text" || widget.style.linkStyleId === undefined || !previousGlobalIds.has(widget.style.linkStyleId)) continue;
      if (nextGlobalIds.has(widget.style.linkStyleId)) continue;
      commands.push({
        kind: "set-widget-style",
        pageId: page.id,
        widgetId: widget.id,
        patch: { type: "text", linkStyleId: null }
      });
    }
  }
  const nextPresets = detachLinkStyleReferencesFromPresets(
    document.settings.widgetPresets ?? [],
    new Set([...previousGlobalIds].filter((id) => !nextGlobalIds.has(id)))
  );
  if (JSON.stringify(nextPresets) !== JSON.stringify(document.settings.widgetPresets ?? [])) {
    commands.push({ kind: "set-project-widget-presets", widgetPresets: nextPresets });
  }
  return applyCommands(document, commands);
};

const detachLinkStyleReferencesFromPresets = (
  presets: ProjectWidgetPresetLibrary,
  removedStyleIds: ReadonlySet<string>
): ProjectWidgetPresetLibrary => presets.map((preset) => {
  if (preset.widget.type !== "text" || !preset.widget.style.linkStyleId || !removedStyleIds.has(preset.widget.style.linkStyleId)) {
    return preset;
  }
  const widget = structuredClone(preset.widget);
  delete widget.style.linkStyleId;
  return { ...preset, widget };
});
