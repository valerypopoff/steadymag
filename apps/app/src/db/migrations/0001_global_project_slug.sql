ALTER TABLE projects DROP CONSTRAINT projects_workspace_slug_unique;
CREATE UNIQUE INDEX projects_slug_unique ON projects (slug);
