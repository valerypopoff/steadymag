import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.userId] })]
);

/** Explicit Google Fonts Library choices reused by later blank projects. */
export const workspaceFontLibraries = pgTable("workspace_font_libraries", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  fontIds: jsonb("font_ids").$type<string[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

/** Workspace-wide Text styles are materialised into each project document. */
export const workspaceTextStyleLibraries = pgTable("workspace_text_style_libraries", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  styles: jsonb("styles").$type<unknown[]>().notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

/** Workspace-wide Link styles are materialised into every project document. */
export const workspaceLinkStyleLibraries = pgTable("workspace_link_style_libraries", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  styles: jsonb("styles").$type<unknown[]>().notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const projectCollections = pgTable(
  "project_collections",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("project_collections_workspace_updated_at_index").on(table.workspaceId, table.updatedAt)]
);

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    collectionId: text("collection_id").references(() => projectCollections.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    draftDocument: jsonb("draft_document").notNull(),
    draftVersion: integer("draft_version").notNull().default(0),
    publishedRevisionId: text("published_revision_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("projects_slug_unique").on(table.slug),
    index("projects_workspace_collection_updated_at_index").on(table.workspaceId, table.collectionId, table.updatedAt)
  ]
);

export const projectRevisions = pgTable(
  "project_revisions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    revisionNumber: integer("revision_number").notNull(),
    document: jsonb("document").notNull(),
    assetManifest: jsonb("asset_manifest").notNull(),
    metadata: jsonb("metadata").notNull(),
    createdByUserId: text("created_by_user_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex("project_revisions_project_number_unique").on(table.projectId, table.revisionNumber)]
);

export const assets = pgTable("assets", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  createdByUserId: text("created_by_user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const assetVersions = pgTable(
  "asset_versions",
  {
    id: text("id").primaryKey(),
    assetId: text("asset_id").notNull().references(() => assets.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    normalizedMimeType: text("normalized_mime_type").notNull(),
    sourceSha256: text("source_sha256").notNull(),
    sourceObjectKey: text("source_object_key").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("asset_versions_workspace_status_created_at_index").on(table.workspaceId, table.status, table.createdAt)]
);

export const assetVariants = pgTable(
  "asset_variants",
  {
    assetVersionId: text("asset_version_id").notNull().references(() => assetVersions.id, { onDelete: "cascade" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    byteSize: integer("byte_size").notNull(),
    objectKey: text("object_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ columns: [table.assetVersionId, table.width] })]
);

export const projectRevisionAssets = pgTable(
  "project_revision_assets",
  {
    projectRevisionId: text("project_revision_id").notNull().references(() => projectRevisions.id, { onDelete: "cascade" }),
    assetVersionId: text("asset_version_id").notNull().references(() => assetVersions.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({ columns: [table.projectRevisionId, table.assetVersionId] }),
    index("project_revision_assets_asset_version_id_index").on(table.assetVersionId)
  ]
);
