CREATE TABLE workspace_font_libraries (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  font_ids jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
