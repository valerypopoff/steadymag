import { useEffect, useMemo, useRef, useState } from "react";

import { api, messageFor } from "./client-api.js";

interface Identity {
  email: string;
  userId: string;
  workspaceId: string;
}

interface ProjectSummary {
  id: string;
  collectionId: string | null;
  name: string;
  slug: string;
  previewPageSlug: string;
  draftVersion: number;
  publishedRevisionId: string | null;
  updatedAt: string;
}

interface ProjectCollection {
  id: string;
  name: string;
  projectCount: number;
  updatedAt: string;
}

type CreateMode = "project" | "collection" | null;

export const SystemScreen = ({
  identity,
  onLogout,
  onOpenProject
}: {
  identity: Identity;
  onLogout: () => Promise<void>;
  onOpenProject: (projectId: string) => void;
}) => {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [collections, setCollections] = useState<ProjectCollection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [createMode, setCreateMode] = useState<CreateMode>(null);
  const [projectMenuId, setProjectMenuId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Loading workspace…");
  const libraryRequestRef = useRef(0);

  useEffect(() => {
    void reloadLibrary();
    return () => {
      libraryRequestRef.current += 1;
    };
  }, []);

  const selectedCollection = collections.find((collection) => collection.id === selectedCollectionId) ?? null;
  const visibleProjects = useMemo(
    () => selectedCollectionId === null ? projects : projects.filter((project) => project.collectionId === selectedCollectionId),
    [projects, selectedCollectionId]
  );

  const reloadLibrary = async (): Promise<void> => {
    const requestId = ++libraryRequestRef.current;
    try {
      const [projectResult, collectionResult] = await Promise.all([
        api<{ projects: ProjectSummary[] }>("/api/projects"),
        api<{ collections: ProjectCollection[] }>("/api/collections")
      ]);
      if (requestId !== libraryRequestRef.current) return;
      setProjects(projectResult.projects);
      setCollections(collectionResult.collections);
      setNotice(`${projectResult.projects.length} project${projectResult.projects.length === 1 ? "" : "s"} in this workspace.`);
    } catch (error) {
      if (requestId === libraryRequestRef.current) setNotice(messageFor(error));
    }
  };

  const createProject = async (form: HTMLFormElement): Promise<void> => {
    const data = new FormData(form);
    setBusy(true);
    try {
      const result = await api<{ project: ProjectSummary }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: String(data.get("name") ?? "Untitled project"),
          collectionId: String(data.get("collectionId") ?? "") || null
        })
      });
      setCreateMode(null);
      onOpenProject(result.project.id);
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  const createCollection = async (form: HTMLFormElement): Promise<void> => {
    const data = new FormData(form);
    setBusy(true);
    try {
      await api("/api/collections", {
        method: "POST",
        body: JSON.stringify({ name: String(data.get("name") ?? "New collection") })
      });
      setCreateMode(null);
      await reloadLibrary();
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  const moveProject = async (projectId: string, collectionId: string | null): Promise<void> => {
    setBusy(true);
    try {
      await api(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify({ collectionId }) });
      setProjectMenuId(null);
      await reloadLibrary();
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  const logout = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await onLogout();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="system-shell">
      <aside className="system-rail">
        <div className="system-rail-top">
          <span aria-label={`Signed in as ${identity.email}`} className="system-avatar">{identity.email.slice(0, 1).toUpperCase()}</span>
          <div className="system-add-wrap">
            <button
              aria-expanded={addMenuOpen}
              aria-label="Add"
              className="system-add-button"
              onClick={() => setAddMenuOpen((open) => !open)}
              type="button"
            >+</button>
            {addMenuOpen && (
              <div className="system-add-menu" role="menu">
                <button onClick={() => { setAddMenuOpen(false); setCreateMode("project"); }} role="menuitem" type="button">Add project</button>
                <button onClick={() => { setAddMenuOpen(false); setCreateMode("collection"); }} role="menuitem" type="button">Add collection</button>
              </div>
            )}
          </div>
        </div>
        <nav className="system-nav" aria-label="Workspace navigation">
          <span className="is-active">Projects</span>
          <span>Settings</span>
        </nav>
        <button className="system-logout" disabled={busy} onClick={() => void logout()} type="button">Log out</button>
      </aside>

      <section className="system-content">
        <header className="system-heading">
          <div>
            <p>STEADYMAG</p>
            <h1>Your projects</h1>
          </div>
          <p className="system-notice" role="status">{notice}</p>
        </header>

        <section className="library-section" aria-labelledby="collections-heading">
          <div className="library-section-heading">
            <h2 id="collections-heading"><span aria-hidden="true">▾</span> Collections</h2>
            {selectedCollection && <button onClick={() => setSelectedCollectionId(null)} type="button">Show all projects</button>}
          </div>
          {collections.length === 0 ? (
            <button className="empty-collection-card" onClick={() => setCreateMode("collection")} type="button">Create your first collection</button>
          ) : (
            <div className="collection-grid">
              {collections.map((collection) => (
                <button
                  aria-pressed={collection.id === selectedCollectionId}
                  className={collection.id === selectedCollectionId ? "collection-card is-selected" : "collection-card"}
                  key={collection.id}
                  onClick={() => setSelectedCollectionId(collection.id === selectedCollectionId ? null : collection.id)}
                  type="button"
                >
                  <small>{collection.projectCount} project{collection.projectCount === 1 ? "" : "s"}</small>
                  <strong>{collection.name}</strong>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="library-section" aria-labelledby="projects-heading">
          <div className="library-section-heading">
            <h2 id="projects-heading">{selectedCollection?.name ?? "Projects"}</h2>
            <span>{visibleProjects.length}</span>
          </div>
          {visibleProjects.length === 0 ? (
            <button className="empty-project-card" onClick={() => setCreateMode("project")} type="button">
              <span>+</span>
              Add a project here
            </button>
          ) : (
            <div className="project-grid">
              {visibleProjects.map((project) => (
                <article className="project-card" key={project.id}>
                  <div className="project-thumbnail">
                    <iframe
                      aria-hidden="true"
                      loading="lazy"
                      src={`/api/preview/${project.id}/${project.previewPageSlug}?layout=desktop&revision=${project.draftVersion}`}
                      tabIndex={-1}
                      title=""
                    />
                    <button aria-label={`Open ${project.name}`} onClick={() => onOpenProject(project.id)} type="button" />
                    <div className="project-card-menu-wrap">
                      <button
                        aria-expanded={projectMenuId === project.id}
                        aria-label={`Project actions for ${project.name}`}
                        className="project-card-menu-button"
                        onClick={() => setProjectMenuId((current) => current === project.id ? null : project.id)}
                        type="button"
                      >•••</button>
                      {projectMenuId === project.id && (
                        <div className="project-card-menu">
                          <label>
                            Move to collection
                            <select
                              disabled={busy}
                              onChange={(event) => void moveProject(project.id, event.target.value || null)}
                              value={project.collectionId ?? ""}
                            >
                              <option value="">No collection</option>
                              {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                            </select>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="project-card-meta">
                    <button onClick={() => onOpenProject(project.id)} type="button">{project.name}</button>
                    <span>{project.publishedRevisionId ? "Published" : "Unpublished"}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>

      <button aria-label="Help" className="system-help" type="button">?</button>

      {createMode && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCreateMode(null);
        }}>
          <section aria-labelledby="create-dialog-title" aria-modal="true" className="create-dialog" role="dialog">
            <button aria-label="Close" className="dialog-close" onClick={() => setCreateMode(null)} type="button">×</button>
            <p>NEW {createMode.toUpperCase()}</p>
            <h2 id="create-dialog-title">{createMode === "project" ? "Start a blank project" : "Create a collection"}</h2>
            <form onSubmit={(event) => {
              event.preventDefault();
              void (createMode === "project" ? createProject(event.currentTarget) : createCollection(event.currentTarget));
            }}>
              <label>
                Name
                <input autoFocus maxLength={100} name="name" placeholder={createMode === "project" ? "Untitled project" : "New collection"} required />
              </label>
              {createMode === "project" && (
                <label>
                  Collection
                  <select defaultValue={selectedCollectionId ?? ""} name="collectionId">
                    <option value="">No collection</option>
                    {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                  </select>
                </label>
              )}
              <button className="button button-primary" disabled={busy} type="submit">Create {createMode}</button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
};
