CREATE TABLE project_collections (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX project_collections_workspace_updated_at_index
  ON project_collections (workspace_id, updated_at);

ALTER TABLE projects
  ADD COLUMN collection_id text REFERENCES project_collections(id) ON DELETE SET NULL;

CREATE INDEX projects_workspace_collection_updated_at_index
  ON projects (workspace_id, collection_id, updated_at);
