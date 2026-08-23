CREATE TABLE assets (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE asset_versions (
  id text PRIMARY KEY,
  asset_id text NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  normalized_mime_type text NOT NULL,
  source_sha256 text NOT NULL,
  source_object_key text NOT NULL,
  byte_size integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE asset_variants (
  asset_version_id text NOT NULL REFERENCES asset_versions(id) ON DELETE CASCADE,
  width integer NOT NULL,
  height integer NOT NULL,
  byte_size integer NOT NULL,
  object_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asset_version_id, width)
);

CREATE TABLE project_revision_assets (
  project_revision_id text NOT NULL REFERENCES project_revisions(id) ON DELETE CASCADE,
  asset_version_id text NOT NULL REFERENCES asset_versions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_revision_id, asset_version_id)
);

CREATE INDEX asset_versions_workspace_status_created_at_index
  ON asset_versions (workspace_id, status, created_at);

CREATE INDEX project_revision_assets_asset_version_id_index
  ON project_revision_assets (asset_version_id);
