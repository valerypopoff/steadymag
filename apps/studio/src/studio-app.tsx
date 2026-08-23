import { useEffect, useMemo, useRef, useState } from "react";

import type {
  AssetRenderContext,
  Canvas,
  EditableGeometryProperty,
  Geometry,
  GeometryPatch,
  LayoutName,
  PictureWidget,
  PictureStylePatch,
  ProjectCommand,
  ProjectDocument,
  ShapeWidget,
  ShapeStylePatch,
  TextWidget,
  TextStylePatch,
  Widget
} from "@steadymag/document-model";
import { editableGeometryProperties } from "@steadymag/document-model/geometry";
import { resolvePageUnchecked } from "@steadymag/document-model/resolve-page";
import { fontCatalog, getFont } from "@steadymag/font-catalog";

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
type NewWidgetType = "text" | "rectangle" | "ellipse";

interface ImageAsset {
  assetVersionId: string;
  width: number;
  height: number;
  variants: { width: number; height: number }[];
}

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
  const [assets, setAssets] = useState<AssetRenderContext>({});
  const [assetLibrary, setAssetLibrary] = useState<ImageAsset[]>([]);
  const [assetTrayTarget, setAssetTrayTarget] = useState<string | null | undefined>(undefined);
  const [layout, setLayout] = useState<LayoutName>("desktop");
  const [pageId, setPageId] = useState<string | null>(null);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("canvas");
  const [zoom, setZoom] = useState(0.75);
  const [publicViewerOrigin, setPublicViewerOrigin] = useState("http://viewer.localhost");
  const [notice, setNotice] = useState("Checking local instance…");
  const [busy, setBusy] = useState(false);
  const writeInFlightRef = useRef(false);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDraftWritesRef = useRef(0);
  const projectRef = useRef<StudioProject | null>(null);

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

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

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
    const [session, list, config] = await Promise.all([
      api<{ identity: Identity }>("/api/session"),
      api<{ projects: ProjectSummary[] }>("/api/projects"),
      api<{ publicViewerOrigin: string }>("/api/config")
    ]);
    const firstProject = list.projects[0];
    if (!firstProject) {
      throw new Error("The workspace has no project. Seed a project before opening Studio.");
    }
    const draft = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${firstProject.id}/draft`);
    setIdentity(session.identity);
    setPublicViewerOrigin(config.publicViewerOrigin);
    setProject(draft.project);
    setAssets(draft.assets);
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

  const save = (command: ProjectCommand): Promise<boolean> => {
    if (!projectRef.current) return Promise.resolve(false);
    pendingDraftWritesRef.current += 1;
    setBusy(true);

    const execute = async (): Promise<boolean> => {
      writeInFlightRef.current = true;
      try {
        const currentProject = projectRef.current;
        if (!currentProject) return false;
        setNotice("Saving typed command…");
        const result = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${currentProject.id}/commands`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: currentProject.draftVersion, commands: [command] })
        });
        projectRef.current = result.project;
        setProject(result.project);
        setAssets(result.assets);
        setNotice(result.project.draftVersion === currentProject.draftVersion
          ? "No draft change to save."
          : `Draft saved as version ${result.project.draftVersion}.`);
        return true;
      } catch (error) {
        await recoverDraftAfterWriteFailure(error, "Draft changed elsewhere.");
        return false;
      } finally {
        writeInFlightRef.current = false;
        pendingDraftWritesRef.current -= 1;
        if (pendingDraftWritesRef.current === 0) setBusy(false);
      }
    };

    const queued = writeQueueRef.current.then(execute, execute);
    writeQueueRef.current = queued.then(() => undefined, () => undefined);
    return queued;
  };

  const reloadDraft = async (): Promise<void> => {
    const currentProject = projectRef.current;
    if (!currentProject) return;
    const result = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${currentProject.id}/draft`);
    projectRef.current = result.project;
    setProject(result.project);
    setAssets(result.assets);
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
    if (!project || writeInFlightRef.current || pendingDraftWritesRef.current > 0) return;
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

  const createWidget = async (type: NewWidgetType): Promise<void> => {
    if (!page || !resolvedPage || !project) return;
    const widget = makeWidget({
      type,
      language: project.draftDocument.settings.language,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: Math.max(0, ...page.widgets.map((candidate) => candidate.geometry.zIndex)) + 1,
      ordinal: page.widgets.filter((candidate) => candidate.type === (type === "text" ? "text" : "shape")).length
    });
    if (await save({ kind: "create-widget", pageId: page.id, widget })) {
      setWidgetId(widget.id);
      setNotice(`${widget.name} added to the ${layout} layout.`);
    }
  };

  const openAssetTray = async (target: string | null): Promise<void> => {
    if (busy) return;
    setAssetTrayTarget(target);
    try {
      const result = await api<{ assets: ImageAsset[] }>("/api/assets/images");
      setAssetLibrary(result.assets);
    } catch (error) {
      setAssetTrayTarget(undefined);
      setNotice(messageFor(error));
    }
  };

  const uploadImage = async (file: File | null): Promise<void> => {
    if (!file || busy) return;
    setBusy(true);
    setNotice("Uploading and processing image…");
    try {
      const form = new FormData();
      form.set("image", file);
      const result = await api<{ asset: ImageAsset }>("/api/assets/images", { method: "POST", body: form });
      setAssetLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      setNotice("Image ready. Select it to place it on the canvas.");
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  };

  const selectImageAsset = async (asset: ImageAsset): Promise<void> => {
    if (!page || !resolvedPage || !project || assetTrayTarget === undefined) return;
    const target = assetTrayTarget;
    if (typeof target === "string") {
      if (await save({ kind: "set-picture-content", pageId: page.id, widgetId: target, assetVersionId: asset.assetVersionId })) {
        setAssetTrayTarget(undefined);
        setNotice("Picture source updated.");
      }
      return;
    }
    const picture = makePictureWidget({
      asset,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: Math.max(0, ...page.widgets.map((candidate) => candidate.geometry.zIndex)) + 1,
      ordinal: page.widgets.filter((candidate) => candidate.type === "picture").length
    });
    if (await save({ kind: "create-widget", pageId: page.id, widget: picture })) {
      setWidgetId(picture.id);
      setAssetTrayTarget(undefined);
      setNotice(`${picture.name} added to the ${layout} layout.`);
    }
  };

  const saveTextStyle = (patch: Omit<TextStylePatch, "type">): void => {
    if (!page || !widget || widget.type !== "text") return;
    void save({ kind: "set-widget-style", pageId: page.id, widgetId: widget.id, patch: { type: "text", ...patch } });
  };

  const saveShapeStyle = (patch: Omit<ShapeStylePatch, "type">): void => {
    if (!page || !widget || widget.type !== "shape") return;
    void save({ kind: "set-widget-style", pageId: page.id, widgetId: widget.id, patch: { type: "shape", ...patch } });
  };

  const savePictureStyle = (patch: Omit<PictureStylePatch, "type">): void => {
    if (!page || !widget || widget.type !== "picture") return;
    void save({ kind: "set-widget-style", pageId: page.id, widgetId: widget.id, patch: { type: "picture", ...patch } });
  };

  const savePictureContent = (patch: { assetVersionId?: string; alt?: string; decorative?: boolean }): void => {
    if (!page || !widget || widget.type !== "picture") return;
    void save({ kind: "set-picture-content", pageId: page.id, widgetId: widget.id, ...patch });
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
          <a className="button button-quiet" href={`${publicViewerOrigin}/p/${project.slug}`} rel="noreferrer" target="_blank">Open Viewer</a>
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
                <TextInspector
                  busy={busy}
                  draftVersion={project.draftVersion}
                  onSaveText={(text) => void save({ kind: "set-text", pageId: page.id, widgetId: widget.id, text })}
                  onSaveStyle={saveTextStyle}
                  widget={widget}
                />
              )}
              {widget.type === "shape" && <ShapeInspector busy={busy} onSaveStyle={saveShapeStyle} widget={widget} />}
              {widget.type === "picture" && (
                <PictureInspector
                  busy={busy}
                  draftVersion={project.draftVersion}
                  onChooseImage={() => void openAssetTray(widget.id)}
                  onSaveContent={savePictureContent}
                  onSaveStyle={savePictureStyle}
                  widget={widget}
                />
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
              <>
                <div aria-label="Add widget" className="add-widget-controls" role="group">
                  <button disabled={busy} onClick={() => void createWidget("text")} type="button">Text</button>
                  <button disabled={busy} onClick={() => void createWidget("rectangle")} type="button">Rectangle</button>
                  <button disabled={busy} onClick={() => void createWidget("ellipse")} type="button">Ellipse</button>
                  <button disabled={busy} onClick={() => void openAssetTray(null)} type="button">Image</button>
                </div>
                <div aria-label="Canvas zoom" className="zoom-controls" role="group">
                  <button aria-label="Zoom out" disabled={zoom <= 0.4} onClick={() => setZoom((current) => Math.max(0.4, Number((current - 0.1).toFixed(1))))} type="button">−</button>
                  <span>{Math.round(zoom * 100)}%</span>
                  <button aria-label="Zoom in" disabled={zoom >= 1.2} onClick={() => setZoom((current) => Math.min(1.2, Number((current + 0.1).toFixed(1))))} type="button">+</button>
                </div>
              </>
            )}
            <span className="canvas-layout-label">{layout} layout · {surfaceMode === "canvas" ? "Direct edit" : "Read-only Viewer"}</span>
          </header>
          {assetTrayTarget !== undefined && (
            <section aria-label="Image library" className="asset-tray">
              <div>
                <strong>{typeof assetTrayTarget === "string" ? "Replace Picture image" : "Add image"}</strong>
                <p>JPEG, PNG, or WebP up to 25 MB. Images are processed and stored on this instance.</p>
              </div>
              <label className="button button-quiet">
                Upload image
                <input accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { void uploadImage(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
              </label>
              <button className="button button-quiet" disabled={busy} onClick={() => setAssetTrayTarget(undefined)} type="button">Close</button>
              <div className="asset-tray-list">
                {assetLibrary.length === 0
                  ? <p>No ready images yet. Upload one to place it.</p>
                  : assetLibrary.map((asset) => (
                    <button disabled={busy} key={asset.assetVersionId} onClick={() => void selectImageAsset(asset)} type="button">
                      Use image {asset.width} × {asset.height}
                    </button>
                  ))}
              </div>
            </section>
          )}
          {surfaceMode === "canvas" ? (
            <CanvasEditor
              assetUrlFor={privateAssetUrl}
              assets={assets}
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

const TextInspector = ({
  busy,
  draftVersion,
  onSaveText,
  onSaveStyle,
  widget
}: {
  busy: boolean;
  draftVersion: number;
  onSaveText: (text: string) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const selectedFont = getFont(widget.style.fontId);
  const currentWeight = typeof widget.style.fontWeight === "number" ? widget.style.fontWeight : 400;
  const fontWeights = selectedFont?.weights ?? [currentWeight];

  return <>
    <label>
      Text content
      <textarea
        defaultValue={widget.content.text}
        disabled={busy}
        key={`${widget.id}-${draftVersion}`}
        onBlur={(event) => {
          if (event.currentTarget.value !== widget.content.text) onSaveText(event.currentTarget.value);
        }}
      />
    </label>
    <div className="style-grid">
      <label>
        Semantic tag
        <select disabled={busy} onChange={(event) => onSaveStyle({ tag: event.target.value as TextWidget["content"]["tag"] })} value={widget.content.tag}>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="p">Paragraph</option>
        </select>
      </label>
      <label>
        Font family
        <select
          disabled={busy}
          onChange={(event) => {
            const font = getFont(event.target.value);
            if (!font) return;
            const nextWeight = font.weights.some((weight) => weight === currentWeight) ? currentWeight : font.weights[0]!;
            onSaveStyle({ fontId: font.id, fontWeight: nextWeight });
          }}
          value={widget.style.fontId ?? ""}
        >
          <option disabled value="">Legacy fallback</option>
          {fontCatalog.map((font) => <option key={font.id} value={font.id}>{font.family}</option>)}
        </select>
      </label>
      <label>
        Font weight
        <select
          disabled={busy || !selectedFont}
          onChange={(event) => onSaveStyle({ fontWeight: Number(event.target.value) })}
          value={currentWeight}
        >
          {fontWeights.map((weight) => <option key={weight} value={weight}>{weight}</option>)}
        </select>
      </label>
      <label>
        Text color
        <input disabled={busy} onChange={(event) => onSaveStyle({ color: event.target.value })} type="color" value={widget.style.color} />
      </label>
      <label>
        Font size
        <input defaultValue={widget.style.fontSize} disabled={busy} key={`${widget.id}-font-size-${draftVersion}`} min={1} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.fontSize, (value) => onSaveStyle({ fontSize: value }))} step="any" type="number" />
      </label>
      <label>
        Line height
        <input defaultValue={widget.style.lineHeight} disabled={busy} key={`${widget.id}-line-height-${draftVersion}`} min={0.5} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.lineHeight, (value) => onSaveStyle({ lineHeight: value }))} step="any" type="number" />
      </label>
      <label>
        Letter spacing
        <input defaultValue={widget.style.letterSpacing} disabled={busy} key={`${widget.id}-letter-spacing-${draftVersion}`} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.letterSpacing, (value) => onSaveStyle({ letterSpacing: value }))} step="any" type="number" />
      </label>
      <label>
        Text align
        <select disabled={busy} onChange={(event) => onSaveStyle({ textAlign: event.target.value as NonNullable<TextWidget["style"]["textAlign"]> })} value={widget.style.textAlign ?? "left"}>
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
          <option value="justify">Justify</option>
        </select>
      </label>
    </div>
  </>;
};

const ShapeInspector = ({
  busy,
  onSaveStyle,
  widget
}: {
  busy: boolean;
  onSaveStyle: (patch: Omit<ShapeStylePatch, "type">) => void;
  widget: ShapeWidget;
}) => <div className="style-grid">
  <label>
    Shape type
    <select disabled={busy} onChange={(event) => onSaveStyle({ shape: event.target.value as ShapeWidget["content"]["shape"] })} value={widget.content.shape}>
      <option value="rectangle">Rectangle</option>
      <option value="ellipse">Ellipse</option>
    </select>
  </label>
  <label>
    Fill
    <input disabled={busy} onChange={(event) => onSaveStyle({ fill: event.target.value })} type="color" value={widget.style.fill} />
  </label>
  <label>
    Corner radius
    <input defaultValue={widget.style.borderRadius} disabled={busy} min={0} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.borderRadius, (value) => onSaveStyle({ borderRadius: value }))} step="any" type="number" />
  </label>
</div>;

const PictureInspector = ({
  busy,
  draftVersion,
  onChooseImage,
  onSaveContent,
  onSaveStyle,
  widget
}: {
  busy: boolean;
  draftVersion: number;
  onChooseImage: () => void;
  onSaveContent: (patch: { alt?: string; decorative?: boolean }) => void;
  onSaveStyle: (patch: Omit<PictureStylePatch, "type">) => void;
  widget: PictureWidget;
}) => <>
  <button className="button button-quiet" disabled={busy} onClick={onChooseImage} type="button">Choose image</button>
  <div className="style-grid">
    <label>
      Alternative text
      <input
        defaultValue={widget.content.alt}
        disabled={busy || widget.content.decorative}
        key={`${widget.id}-alt-${draftVersion}`}
        onBlur={(event) => {
          if (event.currentTarget.value !== widget.content.alt) onSaveContent({ alt: event.currentTarget.value });
        }}
        type="text"
      />
    </label>
    <label>
      Decorative image
      <input checked={widget.content.decorative} disabled={busy} onChange={(event) => onSaveContent({ decorative: event.currentTarget.checked })} type="checkbox" />
    </label>
    <label>
      Image fit
      <select disabled={busy} onChange={(event) => onSaveStyle({ objectFit: event.target.value as PictureWidget["style"]["objectFit"] })} value={widget.style.objectFit}>
        <option value="cover">Cover</option>
        <option value="contain">Contain</option>
      </select>
    </label>
    <label>
      Focal X
      <input defaultValue={widget.style.focalPoint.x} disabled={busy} key={`${widget.id}-focal-x-${draftVersion}`} max={1} min={0} onBlur={(event) => saveBoundedStyle(event.currentTarget.value, widget.style.focalPoint.x, (x) => onSaveStyle({ focalPoint: { ...widget.style.focalPoint, x } }))} step="0.01" type="number" />
    </label>
    <label>
      Focal Y
      <input defaultValue={widget.style.focalPoint.y} disabled={busy} key={`${widget.id}-focal-y-${draftVersion}`} max={1} min={0} onBlur={(event) => saveBoundedStyle(event.currentTarget.value, widget.style.focalPoint.y, (y) => onSaveStyle({ focalPoint: { ...widget.style.focalPoint, y } }))} step="0.01" type="number" />
    </label>
  </div>
</>;

const saveFiniteStyle = (
  rawValue: string,
  currentValue: number,
  save: (value: number) => void
): void => {
  const value = Number(rawValue);
  if (Number.isFinite(value) && value !== currentValue) save(value);
};

const saveBoundedStyle = (
  rawValue: string,
  currentValue: number,
  save: (value: number) => void
): void => {
  const value = Number(rawValue);
  if (Number.isFinite(value) && value >= 0 && value <= 1 && value !== currentValue) save(value);
};

const makeWidget = ({
  type,
  language,
  baseCanvas,
  layoutCanvas,
  layout,
  zIndex,
  ordinal
}: {
  type: NewWidgetType;
  language: string;
  baseCanvas: Canvas;
  layoutCanvas: Canvas;
  layout: LayoutName;
  zIndex: number;
  ordinal: number;
}): Widget => {
  const baseGeometry = centredGeometry(baseCanvas, type, zIndex, ordinal);
  const layoutGeometry = centredGeometry(layoutCanvas, type, zIndex, ordinal);
  const layoutOverrides = layout === "mobile" ? { mobile: sparseGeometry(baseGeometry, layoutGeometry) } : {};
  const id = `${type}-${crypto.randomUUID()}`;

  if (type === "text") {
    const font = fontCatalog[0];
    return {
      id,
      name: `Text ${ordinal + 1}`,
      type: "text",
      geometry: baseGeometry,
      visible: true,
      layoutOverrides,
      content: { text: "New headline", tag: "h1", language },
      style: {
        color: "#20212c",
        fontFamily: `${font.family}, ${font.fallback}`,
        fontId: font.id,
        fontSize: 72,
        lineHeight: 0.95,
        letterSpacing: -2,
        fontWeight: 400,
        textAlign: "left"
      }
    };
  }

  return {
    id,
    name: `${type === "rectangle" ? "Rectangle" : "Ellipse"} ${ordinal + 1}`,
    type: "shape",
    geometry: baseGeometry,
    visible: true,
    layoutOverrides,
    content: { shape: type === "rectangle" ? "rectangle" : "ellipse" },
    style: { fill: type === "rectangle" ? "#5e4fc4" : "#f8b864", borderRadius: type === "rectangle" ? 24 : 999 }
  };
};

const makePictureWidget = ({
  asset,
  baseCanvas,
  layoutCanvas,
  layout,
  zIndex,
  ordinal
}: {
  asset: ImageAsset;
  baseCanvas: Canvas;
  layoutCanvas: Canvas;
  layout: LayoutName;
  zIndex: number;
  ordinal: number;
}): PictureWidget => {
  const type: NewWidgetType = "rectangle";
  const baseGeometry = {
    ...centredGeometry(baseCanvas, type, zIndex, ordinal),
    width: Math.min(520, baseCanvas.width - 48),
    height: Math.min(420, baseCanvas.minHeight - 48)
  };
  const layoutGeometry = {
    ...centredGeometry(layoutCanvas, type, zIndex, ordinal),
    width: Math.min(520, layoutCanvas.width - 48),
    height: Math.min(420, layoutCanvas.minHeight - 48)
  };
  const layoutOverrides = layout === "mobile" ? { mobile: sparseGeometry(baseGeometry, layoutGeometry) } : {};
  return {
    id: `picture-${crypto.randomUUID()}`,
    name: `Image ${ordinal + 1}`,
    type: "picture",
    geometry: baseGeometry,
    visible: true,
    layoutOverrides,
    content: { assetVersionId: asset.assetVersionId, alt: "", decorative: true },
    style: { objectFit: "cover", borderRadius: 0, focalPoint: { x: 0.5, y: 0.5 } }
  };
};

const centredGeometry = (canvas: Canvas, type: NewWidgetType, zIndex: number, ordinal: number): Geometry => {
  const cascade = (ordinal % 5) * 24;
  const width = type === "text" ? Math.min(520, canvas.width - 48) : Math.min(260, canvas.width - 48);
  const height = type === "text" ? Math.min(160, canvas.minHeight - 48) : Math.min(260, canvas.minHeight - 48);
  return {
    x: Math.round((canvas.width - width) / 2 + cascade),
    y: Math.round((canvas.minHeight - height) / 2 + cascade),
    width,
    height,
    rotation: 0,
    zIndex,
    opacity: 1
  };
};

const sparseGeometry = (base: Geometry, layout: Geometry): Partial<Geometry> => ({
  ...(base.x === layout.x ? {} : { x: layout.x }),
  ...(base.y === layout.y ? {} : { y: layout.y }),
  ...(base.width === layout.width ? {} : { width: layout.width }),
  ...(base.height === layout.height ? {} : { height: layout.height }),
  ...(base.rotation === layout.rotation ? {} : { rotation: layout.rotation }),
  ...(base.zIndex === layout.zIndex ? {} : { zIndex: layout.zIndex }),
  ...(base.opacity === layout.opacity ? {} : { opacity: layout.opacity })
});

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
    ...(init?.body instanceof FormData
      ? (init.headers ? { headers: init.headers } : {})
      : { headers: { "content-type": "application/json", ...(init?.headers ?? {}) } })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new ApiError(response.status, payload.error ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as Value;
  return response.json() as Promise<Value>;
};

const privateAssetUrl = (asset: { assetVersionId: string }, width: number): string =>
  `/api/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;

const messageFor = (error: unknown): string => error instanceof Error ? error.message : "Unexpected client error";
