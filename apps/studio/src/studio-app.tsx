import { useEffect, useMemo, useRef, useState } from "react";

import type {
  EditableGeometryProperty,
  GeometryPatch,
  LayoutName,
  ProjectCommand,
  ProjectDocument,
  Widget
} from "@steadymag/document-model";
import { editableGeometryProperties } from "@steadymag/document-model/geometry";
import { resolvePageUnchecked } from "@steadymag/document-model/resolve-page";

import { CanvasEditor } from "./canvas-editor.js";

interface Identity {
  email: string;
  userId: string;
  workspaceId: string;
}

interface StudioProject {
  id: string;
  name: string;
  slug: string;
  draftDocument: ProjectDocument;
  draftVersion: number;
  publishedRevisionId: string | null;
}

interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  draftVersion: number;
  publishedRevisionId: string | null;
}

type SurfaceMode = "canvas" | "preview";

class ApiError extends Error {
  public constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export const StudioApp = () => {
  const [bootstrapAvailable, setBootstrapAvailable] = useState<boolean | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [project, setProject] = useState<StudioProject | null>(null);
  const [layout, setLayout] = useState<LayoutName>("desktop");
  const [pageId, setPageId] = useState<string | null>(null);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("canvas");
  const [zoom, setZoom] = useState(0.75);
  const [notice, setNotice] = useState("Checking local instance…");
  const [busy, setBusy] = useState(false);
  const writeInFlightRef = useRef(false);

  const page = useMemo(
    () => project?.draftDocument.pages.find((candidate) => candidate.id === pageId) ?? project?.draftDocument.pages[0] ?? null,
    [project, pageId]
  );
  const widget = useMemo<Widget | null>(
    () => page?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [page, widgetId]
  );
  const resolvedPage = useMemo(
    () => project && page ? resolvePageUnchecked(project.draftDocument, page.slug, layout) : null,
    [project, page, layout]
  );
  const resolvedWidget = useMemo(
    () => resolvedPage?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [resolvedPage, widgetId]
  );

  useEffect(() => {
    void initialise();
  }, []);

  useEffect(() => {
    if (widgetId && !page?.widgets.some((candidate) => candidate.id === widgetId)) {
      setWidgetId(null);
    }
  }, [page, widgetId]);

  const initialise = async (): Promise<void> => {
    try {
      const status = await api<{ available: boolean }>("/api/bootstrap-available");
      setBootstrapAvailable(status.available);
      if (!status.available) {
        try {
          await loadStudio();
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) {
            throw error;
          }
          setNotice("Sign in to the local owner workspace.");
        }
      } else {
        setNotice("Bootstrap the first local owner to begin.");
      }
    } catch (error) {
      setNotice(messageFor(error));
    }
  };

  const loadStudio = async (): Promise<void> => {
    const session = await api<{ identity: Identity }>("/api/session");
    const list = await api<{ projects: ProjectSummary[] }>("/api/projects");
    const firstProject = list.projects[0];
    if (!firstProject) {
      throw new Error("The workspace has no project. Seed a project before opening Studio.");
    }
    const draft = await api<{ project: StudioProject }>(`/api/projects/${firstProject.id}/draft`);
    setIdentity(session.identity);
    setProject(draft.project);
    setPageId(draft.project.draftDocument.pages[0]?.id ?? null);
    setWidgetId(draft.project.draftDocument.pages[0]?.widgets[0]?.id ?? null);
    setNotice("Draft loaded. The canvas and Preview both use the shared Viewer renderer.");
  };

  const authenticate = async (mode: "bootstrap" | "login", form: HTMLFormElement): Promise<void> => {
    if (writeInFlightRef.current) return;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const workspaceName = String(data.get("workspaceName") ?? "SteadyMag workspace");
    writeInFlightRef.current = true;
    setBusy(true);
    try {
      await api(`/api/${mode}`, {
        method: "POST",
        body: JSON.stringify(mode === "bootstrap" ? { email, password, workspaceName } : { email, password })
      });
      setBootstrapAvailable(false);
      await loadStudio();
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      writeInFlightRef.current = false;
      setBusy(false);
    }
  };

  const save = async (command: ProjectCommand): Promise<boolean> => {
    if (!project || writeInFlightRef.current) return false;
    writeInFlightRef.current = true;
    setBusy(true);
    setNotice("Saving typed command…");
    try {
      const result = await api<{ project: StudioProject }>(`/api/projects/${project.id}/commands`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: project.draftVersion, commands: [command] })
      });
      setProject(result.project);
      setNotice(result.project.draftVersion === project.draftVersion
        ? "No geometry change to save."
        : `Draft saved as version ${result.project.draftVersion}.`);
      return true;
    } catch (error) {
      await recoverDraftAfterWriteFailure(error, "Draft changed elsewhere.");
      return false;
    } finally {
      writeInFlightRef.current = false;
      setBusy(false);
    }
  };

  const reloadDraft = async (): Promise<void> => {
    if (!project) return;
    const result = await api<{ project: StudioProject }>(`/api/projects/${project.id}/draft`);
    setProject(result.project);
  };

  const recoverDraftAfterWriteFailure = async (error: unknown, conflictMessage: string): Promise<void> => {
    const failure = error instanceof ApiError && error.status === 409 ? conflictMessage : messageFor(error);
    try {
      await reloadDraft();
      setNotice(`${failure} Latest draft reloaded.`);
    } catch {
      setNotice(failure);
    }
  };

  const publish = async (): Promise<void> => {
    if (!project || writeInFlightRef.current) return;
    writeInFlightRef.current = true;
    setBusy(true);
    try {
      const result = await api<{ revision: { revisionNumber: number } }>(`/api/projects/${project.id}/publish`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: project.draftVersion })
      });
      setNotice(`Published immutable revision ${result.revision.revisionNumber}.`);
      await reloadDraft();
    } catch (error) {
      await recoverDraftAfterWriteFailure(error, "Publish stopped because the draft changed.");
    } finally {
      writeInFlightRef.current = false;
      setBusy(false);
    }
  };

  const saveGeometryPatch = async (
    targetPageId: string,
    targetLayout: LayoutName,
    targetWidgetId: string,
    patch: GeometryPatch
  ): Promise<boolean> => {
    return save({ kind: "set-geometry", pageId: targetPageId, widgetId: targetWidgetId, layout: targetLayout, patch });
  };

  const saveInspectorGeometry = (property: EditableGeometryProperty, value: number): void => {
    if (!page || !widget || !resolvedWidget || !Number.isFinite(value)) {
      setNotice("Geometry must be a finite number.");
      return;
    }
    if (value === resolvedWidget.geometry[property]) return;
    void saveGeometryPatch(page.id, layout, widget.id, { [property]: value });
  };

  if (bootstrapAvailable === null) {
    return <main className="auth-shell"><p>{notice}</p></main>;
  }

  if (!identity || !project || !page || !resolvedPage) {
    return <AuthScreen bootstrap={bootstrapAvailable} busy={busy} notice={notice} onSubmit={authenticate} />;
  }

  const previewUrl = `/api/preview/${project.id}/${page.slug}?layout=${layout}&revision=${project.draftVersion}`;

  return (
    <main className="studio-shell">
      <header className="studio-topbar">
        <div>
          <span className="eyebrow">STEADYMAG / FREEFORM CANVAS</span>
          <h1>{project.name}</h1>
        </div>
        <div className="topbar-actions">
          <span className="draft-state">Draft v{project.draftVersion}</span>
          <button className="button button-primary" disabled={busy} onClick={() => void publish()}>Publish revision</button>
          <a className="button button-quiet" href={`http://viewer.localhost/p/${project.slug}`} rel="noreferrer" target="_blank">Open Viewer</a>
        </div>
      </header>

      <section className="studio-layout">
        <aside aria-label="Canvas properties" className="inspector">
          <p className="eyebrow">OWNER: {identity.email}</p>
          <label>
            Page
            <select value={page.id} onChange={(event) => { setPageId(event.target.value); setWidgetId(null); }}>
              {project.draftDocument.pages.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
            </select>
          </label>
          <label>
            Layout
            <select value={layout} onChange={(event) => setLayout(event.target.value as LayoutName)}>
              <option value="desktop">Desktop</option>
              <option value="mobile">Mobile</option>
            </select>
          </label>
          <div aria-label="Widgets" className="widget-list">
            {page.widgets.map((candidate) => (
              <button
                aria-pressed={candidate.id === widgetId}
                className={`widget-row ${candidate.id === widgetId ? "is-selected" : ""}`}
                key={candidate.id}
                onClick={() => setWidgetId(candidate.id)}
              >
                <span>{candidate.name}</span><small>{candidate.type}</small>
              </button>
            ))}
          </div>

          {widget && resolvedWidget ? (
            <section className="property-group">
              <h2>{widget.name}</h2>
              {widget.type === "text" && (
                <label>
                  Text content
                  <textarea
                    defaultValue={widget.content.text}
                    key={`${widget.id}-${project.draftVersion}`}
                    onBlur={(event) => {
                      if (event.currentTarget.value !== widget.content.text) {
                        void save({ kind: "set-text", pageId: page.id, widgetId: widget.id, text: event.currentTarget.value });
                      }
                    }}
                  />
                </label>
              )}
              <div className="geometry-grid">
                {editableGeometryProperties.map((property) => (
                  <label key={property}>
                    {property}
                    <input
                      defaultValue={resolvedWidget.geometry[property]}
                      key={`${widget.id}-${layout}-${property}-${project.draftVersion}`}
                      min={property === "width" || property === "height" ? 1 : undefined}
                      onBlur={(event) => saveInspectorGeometry(property, Number(event.currentTarget.value))}
                      step={property === "rotation" ? 1 : "any"}
                      type="number"
                    />
                  </label>
                ))}
              </div>
            </section>
          ) : <p className="no-selection">Select a widget on the canvas to inspect precise values.</p>}
          <p className="notice" role="status">{notice}</p>
        </aside>

        <section aria-label="Shared renderer canvas" className="canvas-column">
          <header className="canvas-toolbar">
            <div aria-label="Canvas surface" className="surface-switch" role="group">
              <button aria-pressed={surfaceMode === "canvas"} className={surfaceMode === "canvas" ? "is-active" : ""} onClick={() => setSurfaceMode("canvas")} type="button">Canvas</button>
              <button aria-pressed={surfaceMode === "preview"} className={surfaceMode === "preview" ? "is-active" : ""} onClick={() => setSurfaceMode("preview")} type="button">Preview</button>
            </div>
            {surfaceMode === "canvas" && (
              <div aria-label="Canvas zoom" className="zoom-controls" role="group">
                <button aria-label="Zoom out" disabled={zoom <= 0.4} onClick={() => setZoom((current) => Math.max(0.4, Number((current - 0.1).toFixed(1))))} type="button">−</button>
                <span>{Math.round(zoom * 100)}%</span>
                <button aria-label="Zoom in" disabled={zoom >= 1.2} onClick={() => setZoom((current) => Math.min(1.2, Number((current + 0.1).toFixed(1))))} type="button">+</button>
              </div>
            )}
            <span className="canvas-layout-label">{layout} layout · {surfaceMode === "canvas" ? "Direct edit" : "Read-only Viewer"}</span>
          </header>
          {surfaceMode === "canvas" ? (
            <CanvasEditor
              disabled={busy}
              onCommit={({ pageId: targetPageId, layout: targetLayout, widgetId: targetWidgetId, patch }) =>
                saveGeometryPatch(targetPageId, targetLayout, targetWidgetId, patch)
              }
              onSelect={setWidgetId}
              page={resolvedPage}
              selectedWidgetId={widgetId}
              zoom={zoom}
            />
          ) : (
            <div className={`preview-column is-${layout}`}>
              <iframe key={previewUrl} src={previewUrl} title="Shared Viewer preview" />
            </div>
          )}
        </section>
      </section>
    </main>
  );
};

const AuthScreen = ({
  bootstrap,
  busy,
  notice,
  onSubmit
}: {
  bootstrap: boolean;
  busy: boolean;
  notice: string;
  onSubmit: (mode: "bootstrap" | "login", form: HTMLFormElement) => Promise<void>;
}) => (
  <main className="auth-shell">
    <section className="auth-card">
      <span className="eyebrow">STEADYMAG / LOCAL OWNER</span>
      <h1>{bootstrap ? "Bootstrap this instance" : "Sign in"}</h1>
      <p>{notice}</p>
      <form onSubmit={(event) => { event.preventDefault(); void onSubmit(bootstrap ? "bootstrap" : "login", event.currentTarget); }}>
        {bootstrap && <label>Workspace name<input defaultValue="SteadyMag workspace" minLength={2} name="workspaceName" required /></label>}
        <label>Email<input autoComplete="email" name="email" required type="email" /></label>
        <label>Password<input autoComplete={bootstrap ? "new-password" : "current-password"} minLength={12} name="password" required type="password" /></label>
        <button className="button button-primary" disabled={busy} type="submit">{bootstrap ? "Create owner" : "Sign in"}</button>
      </form>
    </section>
  </main>
);

const api = async <Value,>(path: string, init?: RequestInit): Promise<Value> => {
  const response = await fetch(path, {
    credentials: "include",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) }
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new ApiError(response.status, payload.error ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as Value;
  return response.json() as Promise<Value>;
};

const messageFor = (error: unknown): string => error instanceof Error ? error.message : "Unexpected client error";
