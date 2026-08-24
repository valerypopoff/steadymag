import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";

import type {
  AssetRenderContext,
  Canvas,
  EditableGeometryProperty,
  Geometry,
  GeometryPatch,
  LayoutName,
  PageBackground,
  PageGuides,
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
import { ApiError, api, messageFor } from "./client-api.js";
import { SystemScreen } from "./system-screen.js";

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

type SurfaceMode = "canvas" | "preview";
type NewWidgetType = "text" | "rectangle" | "ellipse";
type EditorPanel = "pages" | "devices" | "layers" | "widgets" | "background" | "guides" | "settings" | "inspector" | null;

interface ImageAsset {
  kind: "image";
  assetVersionId: string;
  width: number;
  height: number;
  variants: { width: number; height: number }[];
}

interface VideoAsset {
  kind: "video";
  assetVersionId: string;
  mimeType: "video/mp4";
}

interface BackgroundPreview {
  pageId: string;
  background: PageBackground;
}

export const StudioApp = () => {
  const [bootstrapAvailable, setBootstrapAvailable] = useState<boolean | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [project, setProject] = useState<StudioProject | null>(null);
  const [routeProjectId, setRouteProjectId] = useState<string | null>(() => projectIdFromPath(window.location.pathname));
  const [assets, setAssets] = useState<AssetRenderContext>({});
  const [assetLibrary, setAssetLibrary] = useState<ImageAsset[]>([]);
  const [assetTrayTarget, setAssetTrayTarget] = useState<string | null | undefined>(undefined);
  const [backgroundAssetMode, setBackgroundAssetMode] = useState<"slideshow" | null>(null);
  const [videoLibrary, setVideoLibrary] = useState<VideoAsset[]>([]);
  const [layout, setLayout] = useState<LayoutName>("desktop");
  const [pageId, setPageId] = useState<string | null>(null);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("canvas");
  const [editorPanel, setEditorPanel] = useState<EditorPanel>("pages");
  const [backgroundPanelTab, setBackgroundPanelTab] = useState<PageBackground["type"] | null>(null);
  const [backgroundPreview, setBackgroundPreview] = useState<BackgroundPreview | null>(null);
  const [zoom, setZoom] = useState(0.75);
  const [publicViewerOrigin, setPublicViewerOrigin] = useState("http://viewer.localhost");
  const [notice, setNotice] = useState("Checking local instance…");
  const [busy, setBusy] = useState(false);
  const writeInFlightRef = useRef(false);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDraftWritesRef = useRef(0);
  const busyOperationsRef = useRef(0);
  const projectRef = useRef<StudioProject | null>(null);
  const projectLoadRequestRef = useRef(0);

  const page = useMemo(
    () => project?.draftDocument.pages.find((candidate) => candidate.id === pageId) ?? project?.draftDocument.pages[0] ?? null,
    [project, pageId]
  );
  const widget = useMemo<Widget | null>(
    () => page?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [page, widgetId]
  );
  const resolvedPage = useMemo(() => {
    const resolved = project && page ? resolvePageUnchecked(project.draftDocument, page.slug, layout) : null;
    return resolved && backgroundPreview?.pageId === resolved.id
      ? { ...resolved, background: backgroundPreview.background }
      : resolved;
  }, [project, page, layout, backgroundPreview]);
  const resolvedWidget = useMemo(
    () => resolvedPage?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [resolvedPage, widgetId]
  );

  useEffect(() => {
    void initialise();
  }, []);

  useEffect(() => {
    const onPopState = (): void => setRouteProjectId(projectIdFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!identity) return;
    if (!routeProjectId) {
      projectLoadRequestRef.current += 1;
      projectRef.current = null;
      setProject(null);
      setAssets({});
      setPageId(null);
      setWidgetId(null);
      setNotice("Workspace ready.");
      return;
    }
    const requestId = ++projectLoadRequestRef.current;
    void loadProject(routeProjectId, requestId);
  }, [identity, routeProjectId]);

  useEffect(() => {
    if (widgetId && !page?.widgets.some((candidate) => candidate.id === widgetId)) {
      setWidgetId(null);
    }
  }, [page, widgetId]);

  useEffect(() => {
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
  }, [page?.id]);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const beginBusy = (): void => {
    busyOperationsRef.current += 1;
    setBusy(true);
  };

  const endBusy = (): void => {
    busyOperationsRef.current = Math.max(0, busyOperationsRef.current - 1);
    if (busyOperationsRef.current === 0) setBusy(false);
  };

  const initialise = async (): Promise<void> => {
    try {
      const status = await api<{ available: boolean }>("/api/bootstrap-available");
      setBootstrapAvailable(status.available);
      if (!status.available) {
        try {
          const [session, config] = await Promise.all([
            api<{ identity: Identity }>("/api/session"),
            api<{ publicViewerOrigin: string }>("/api/config")
          ]);
          setIdentity(session.identity);
          setPublicViewerOrigin(config.publicViewerOrigin);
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

  const loadProject = async (projectId: string, requestId: number): Promise<void> => {
    beginBusy();
    setNotice("Loading project…");
    try {
      const draft = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${projectId}/draft`);
      if (requestId !== projectLoadRequestRef.current) return;
      projectRef.current = draft.project;
      setProject(draft.project);
      setAssets(draft.assets);
      setPageId(draft.project.draftDocument.pages[0]?.id ?? null);
      setWidgetId(null);
      setLayout("desktop");
      setSurfaceMode("canvas");
      setEditorPanel("pages");
      setNotice("Draft loaded. Canvas and Preview share the public renderer.");
    } catch (error) {
      if (requestId !== projectLoadRequestRef.current) return;
      setNotice(messageFor(error));
      navigateHome();
    } finally {
      endBusy();
    }
  };

  const authenticate = async (mode: "bootstrap" | "login", form: HTMLFormElement): Promise<void> => {
    if (writeInFlightRef.current) return;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const workspaceName = String(data.get("workspaceName") ?? "SteadyMag workspace");
    writeInFlightRef.current = true;
    beginBusy();
    try {
      const result = await api<{ identity: Identity }>(`/api/${mode}`, {
        method: "POST",
        body: JSON.stringify(mode === "bootstrap" ? { email, password, workspaceName } : { email, password })
      });
      setBootstrapAvailable(false);
      setIdentity(result.identity);
      const config = await api<{ publicViewerOrigin: string }>("/api/config");
      setPublicViewerOrigin(config.publicViewerOrigin);
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      writeInFlightRef.current = false;
      endBusy();
    }
  };

  const navigateHome = (): void => {
    window.history.pushState({}, "", "/");
    setRouteProjectId(null);
  };

  const navigateToProject = (projectId: string): void => {
    window.history.pushState({}, "", `/projects/${encodeURIComponent(projectId)}`);
    setRouteProjectId(projectId);
  };

  const logout = async (): Promise<void> => {
    beginBusy();
    try {
      await api("/api/logout", { method: "POST" });
      navigateHome();
      setIdentity(null);
      setBootstrapAvailable(false);
      setNotice("Signed out.");
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      endBusy();
    }
  };

  const save = (command: ProjectCommand): Promise<boolean> => {
    const targetProjectId = projectRef.current?.id;
    if (!targetProjectId) return Promise.resolve(false);
    pendingDraftWritesRef.current += 1;
    beginBusy();

    const execute = async (): Promise<boolean> => {
      writeInFlightRef.current = true;
      try {
        const currentProject = projectRef.current;
        if (!currentProject || currentProject.id !== targetProjectId) return false;
        setNotice("Saving typed command…");
        const result = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${currentProject.id}/commands`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: currentProject.draftVersion, commands: [command] })
        });
        if (projectRef.current?.id !== targetProjectId) return false;
        projectRef.current = result.project;
        setProject(result.project);
        setAssets(result.assets);
        setNotice(result.project.draftVersion === currentProject.draftVersion
          ? "No draft change to save."
          : `Draft saved as version ${result.project.draftVersion}.`);
        return true;
      } catch (error) {
        await recoverDraftAfterWriteFailure(error, "Draft changed elsewhere.", targetProjectId);
        return false;
      } finally {
        writeInFlightRef.current = false;
        pendingDraftWritesRef.current -= 1;
        endBusy();
      }
    };

    const queued = writeQueueRef.current.then(execute, execute);
    writeQueueRef.current = queued.then(() => undefined, () => undefined);
    return queued;
  };

  const reloadDraft = async (targetProjectId: string): Promise<boolean> => {
    const currentProject = projectRef.current;
    if (!currentProject || currentProject.id !== targetProjectId) return false;
    const result = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${currentProject.id}/draft`);
    if (projectRef.current?.id !== targetProjectId) return false;
    projectRef.current = result.project;
    setProject(result.project);
    setAssets(result.assets);
    return true;
  };

  const recoverDraftAfterWriteFailure = async (error: unknown, conflictMessage: string, targetProjectId: string): Promise<void> => {
    if (projectRef.current?.id !== targetProjectId) return;
    const failure = error instanceof ApiError && error.status === 409 ? conflictMessage : messageFor(error);
    try {
      if (await reloadDraft(targetProjectId)) setNotice(`${failure} Latest draft reloaded.`);
    } catch {
      if (projectRef.current?.id === targetProjectId) setNotice(failure);
    }
  };

  const publish = async (): Promise<void> => {
    if (!project || writeInFlightRef.current || pendingDraftWritesRef.current > 0) return;
    const targetProject = project;
    writeInFlightRef.current = true;
    beginBusy();
    try {
      const result = await api<{ revision: { revisionNumber: number } }>(`/api/projects/${targetProject.id}/publish`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: targetProject.draftVersion })
      });
      if (projectRef.current?.id !== targetProject.id) return;
      setNotice(`Published immutable revision ${result.revision.revisionNumber}.`);
      await reloadDraft(targetProject.id);
    } catch (error) {
      await recoverDraftAfterWriteFailure(error, "Publish stopped because the draft changed.", targetProject.id);
    } finally {
      writeInFlightRef.current = false;
      endBusy();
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

  const savePageLayout = async (targetPageId: string, targetLayout: LayoutName, patch: { width?: number; minHeight?: number }): Promise<boolean> =>
    save({ kind: "set-page-layout", pageId: targetPageId, layout: targetLayout, patch });

  const previewPageBackground = (background: PageBackground | null): void => {
    if (!page) return;
    setBackgroundPreview(background ? { pageId: page.id, background } : null);
  };

  const savePageBackground = (background: PageBackground): void => {
    if (!page) return;
    const targetPageId = page.id;
    setBackgroundPreview({ pageId: targetPageId, background });
    void save({ kind: "set-page-background", pageId: targetPageId, background }).finally(() => {
      setBackgroundPreview((current) => current?.pageId === targetPageId ? null : current);
    });
  };

  const savePageGuides = (patch: Partial<PageGuides>): void => {
    if (!page) return;
    void save({ kind: "set-page-guides", pageId: page.id, patch });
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
      setEditorPanel("inspector");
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

  const openBackgroundAssetTray = async (): Promise<void> => {
    if (busy) return;
    setBackgroundAssetMode("slideshow");
    try {
      const result = await api<{ assets: ImageAsset[] }>("/api/assets/images");
      setAssetLibrary(result.assets);
    } catch (error) {
      setBackgroundAssetMode(null);
      setNotice(messageFor(error));
    }
  };

  const loadVideoLibrary = async (): Promise<void> => {
    try {
      const result = await api<{ assets: VideoAsset[] }>("/api/assets/videos");
      setVideoLibrary(result.assets);
    } catch (error) {
      setNotice(messageFor(error));
    }
  };

  const uploadImage = async (file: File | null): Promise<void> => {
    if (!file || busy) return;
    beginBusy();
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
      endBusy();
    }
  };

  const backgroundForImageAsset = (
    targetPage: ProjectDocument["pages"][number],
    mode: "image" | "slideshow",
    assetVersionId: string
  ): PageBackground => {
    if (mode === "image") {
      const existing = targetPage.background.type === "image" ? targetPage.background : null;
      return {
        type: "image",
        assetVersionId,
        fit: existing?.fit ?? "cover",
        focalPoint: existing?.focalPoint ?? { x: 0.5, y: 0.5 },
        color: pageBackgroundColor(targetPage.background, targetPage.canvas.background),
        opacity: existing?.opacity ?? 1
      };
    }
    return {
      type: "slideshow",
      assetVersionIds: targetPage.background.type === "slideshow"
        ? [...new Set([...targetPage.background.assetVersionIds, assetVersionId])]
        : [assetVersionId],
      fit: "cover",
      focalPoint: { x: 0.5, y: 0.5 },
      intervalMs: targetPage.background.type === "slideshow" ? targetPage.background.intervalMs : 5_000
    };
  };

  const uploadBackgroundImage = async (file: File | null, mode: "image" | "slideshow"): Promise<void> => {
    if (!file || busy || !page) return;
    const targetProjectId = projectRef.current?.id;
    const targetPage = page;
    if (!targetProjectId) return;
    beginBusy();
    setNotice(mode === "image" ? "Uploading background picture…" : "Uploading slideshow picture…");
    try {
      const form = new FormData();
      form.set("image", file);
      const result = await api<{ asset: ImageAsset }>("/api/assets/images", { method: "POST", body: form });
      if (projectRef.current?.id !== targetProjectId) return;
      setAssetLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      const background = backgroundForImageAsset(targetPage, mode, result.asset.assetVersionId);
      if (await save({ kind: "set-page-background", pageId: targetPage.id, background })) {
        setBackgroundPanelTab(mode);
        setNotice(mode === "image" ? "Image background saved." : "Image added to the background slideshow.");
      }
    } catch (error) {
      if (projectRef.current?.id === targetProjectId) setNotice(messageFor(error));
    } finally {
      endBusy();
    }
  };

  const uploadBackgroundVideo = async (file: File | null): Promise<void> => {
    if (!file || busy || !page) return;
    const targetProjectId = projectRef.current?.id;
    const targetPage = page;
    if (!targetProjectId) return;
    beginBusy();
    setNotice("Uploading MP4 background…");
    try {
      const form = new FormData();
      form.set("video", file);
      const result = await api<{ asset: VideoAsset }>("/api/assets/videos", { method: "POST", body: form });
      if (projectRef.current?.id !== targetProjectId) return;
      setVideoLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      const saved = await save({ kind: "set-page-background", pageId: targetPage.id, background: { type: "video", assetVersionId: result.asset.assetVersionId, fit: "cover" } });
      if (saved) setNotice("Video background saved.");
      if (saved) setBackgroundPanelTab(null);
    } catch (error) {
      if (projectRef.current?.id === targetProjectId) setNotice(messageFor(error));
    } finally {
      endBusy();
    }
  };

  const selectImageAsset = async (asset: ImageAsset): Promise<void> => {
    if (!page || !resolvedPage || !project) return;
    if (backgroundAssetMode) {
      const background = backgroundForImageAsset(page, backgroundAssetMode, asset.assetVersionId);
      if (await save({ kind: "set-page-background", pageId: page.id, background })) {
        setBackgroundAssetMode(null);
        setBackgroundPanelTab(background.type);
        setNotice(background.type === "image" ? "Image background saved." : "Image added to the background slideshow.");
      }
      return;
    }
    if (assetTrayTarget === undefined) return;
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
      setEditorPanel("inspector");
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

  if (!identity) {
    return <AuthScreen bootstrap={bootstrapAvailable} busy={busy} notice={notice} onSubmit={authenticate} />;
  }

  if (!routeProjectId) {
    return <SystemScreen identity={identity} onLogout={logout} onOpenProject={navigateToProject} />;
  }

  if (!project || project.id !== routeProjectId || !page || !resolvedPage) {
    return <main className="editor-loading"><span className="system-avatar">S</span><p>{notice}</p></main>;
  }

  const previewUrl = `/api/preview/${project.id}/${page.slug}?layout=${layout}&revision=${project.draftVersion}`;
  const togglePanel = (panel: Exclude<EditorPanel, null>): void => setEditorPanel((current) => current === panel ? null : panel);
  const selectWidget = (selectedWidgetId: string | null): void => {
    setWidgetId(selectedWidgetId);
    if (selectedWidgetId) setEditorPanel("inspector");
  };
  const activeBackgroundTab = backgroundPanelTab ?? page.background.type;
  const persistedBackgroundColor = pageBackgroundColor(page.background, page.canvas.background);
  const visibleBackground = backgroundPreview?.pageId === page.id ? backgroundPreview.background : page.background;
  const backgroundColor = pageBackgroundColor(visibleBackground, page.canvas.background);
  const backgroundWithColor = (color: string): PageBackground => page.background.type === "image"
    ? { ...page.background, color }
    : { type: "color", color };
  const currentBackgroundImage = page.background.type === "image" ? assets[page.background.assetVersionId] : undefined;
  const backgroundImagePreviewUrl = currentBackgroundImage?.kind === "image"
    ? privateAssetUrl(currentBackgroundImage, currentBackgroundImage.variants.at(-1)?.width ?? currentBackgroundImage.width)
    : undefined;
  const videoBackground = page.background.type === "video" ? page.background : null;
  const backgroundColorStyle = { "--background-color": backgroundColor } as CSSProperties;

  return (
    <main className="editor-shell">
      <header className="editor-statusbar">
        <button className="editor-project-name" onClick={() => togglePanel("settings")} type="button">
          <strong>{project.name}</strong>
          <span className="draft-state">{busy ? "Saving…" : `Draft v${project.draftVersion}`}</span>
        </button>
        <p role="status">{notice}</p>
      </header>

      <section aria-label="Shared renderer canvas" className="canvas-column editor-canvas-column">
        <div aria-label="Canvas zoom" className="editor-zoom-controls" role="group">
          <button aria-label="Zoom out" disabled={zoom <= 0.4} onClick={() => setZoom((current) => Math.max(0.4, Number((current - 0.1).toFixed(1))))} type="button">−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button aria-label="Zoom in" disabled={zoom >= 1.2} onClick={() => setZoom((current) => Math.min(1.2, Number((current + 0.1).toFixed(1))))} type="button">+</button>
        </div>

        {(assetTrayTarget !== undefined || backgroundAssetMode !== null) && (
          <section aria-label="Image library" className="asset-tray editor-asset-tray">
            <div>
              <strong>{backgroundAssetMode === "slideshow" ? "Add slideshow image" : typeof assetTrayTarget === "string" ? "Replace image" : "Add picture"}</strong>
              <p>JPEG, PNG, or WebP · processed and stored on this instance.</p>
            </div>
            <label className="button button-quiet">
              Upload image
              <input accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { void uploadImage(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
            </label>
            <button className="button button-quiet" disabled={busy} onClick={() => { setAssetTrayTarget(undefined); setBackgroundAssetMode(null); }} type="button">Close</button>
            <div className="asset-tray-list">
              {assetLibrary.length === 0
                ? <p>No ready images yet.</p>
                : assetLibrary.map((asset) => (
                  <button aria-label={`Use image ${asset.width} × ${asset.height}`} disabled={busy} key={asset.assetVersionId} onClick={() => void selectImageAsset(asset)} type="button">
                    {asset.width} × {asset.height}
                  </button>
                ))}
            </div>
          </section>
        )}

        <section className="editor-canvas-surface">
          {surfaceMode === "canvas" ? (
            <CanvasEditor
              assetUrlFor={privateAssetUrl}
              assets={assets}
              disabled={busy}
              onCommit={({ pageId: targetPageId, layout: targetLayout, widgetId: targetWidgetId, patch }) =>
                saveGeometryPatch(targetPageId, targetLayout, targetWidgetId, patch)
              }
              onLayoutCommit={({ pageId: targetPageId, layout: targetLayout, minHeight }) =>
                savePageLayout(targetPageId, targetLayout, { minHeight })
              }
              onSelect={selectWidget}
              page={resolvedPage}
              selectedWidgetId={widgetId}
              videoUrlFor={privateVideoUrl}
              zoom={zoom}
            />
          ) : (
            <div className={`preview-column is-${layout}`}>
              <iframe key={previewUrl} src={previewUrl} title="Shared Viewer preview" />
            </div>
          )}
        </section>
      </section>

      <button aria-label="Back to projects" className="editor-home-button" onClick={navigateHome} type="button">S</button>

      <nav aria-label="Editor panels" className="editor-dock editor-dock-left">
        <button aria-label="Pages" aria-pressed={editorPanel === "pages"} onClick={() => togglePanel("pages")} type="button"><span>1</span></button>
        <button aria-label="Devices" aria-pressed={editorPanel === "devices"} onClick={() => togglePanel("devices")} type="button"><span className="device-glyph">▱</span></button>
        <button aria-label="Layers" aria-pressed={editorPanel === "layers"} onClick={() => togglePanel("layers")} type="button"><span>◇</span></button>
        <button aria-label="Widgets" aria-pressed={editorPanel === "widgets"} onClick={() => togglePanel("widgets")} type="button"><span>＋</span></button>
      </nav>

      <nav aria-label="Canvas tools" className="editor-dock editor-dock-right">
        <button aria-label="Guides" aria-pressed={editorPanel === "guides"} onClick={() => { setSurfaceMode("canvas"); togglePanel("guides"); }} type="button"><span>⌁</span></button>
        <button aria-label="Properties" aria-pressed={editorPanel === "inspector"} onClick={() => togglePanel("inspector")} type="button"><span>☷</span></button>
        <button aria-label="Project settings" aria-pressed={editorPanel === "settings"} onClick={() => togglePanel("settings")} type="button"><span>≋</span></button>
        <button aria-label="Help" onClick={() => setNotice("Choose a panel, add a widget, then drag or resize it directly on the canvas.")} type="button"><span>?</span></button>
      </nav>
      <button
        aria-label={surfaceMode === "preview" ? "Return to canvas" : "Preview"}
        aria-pressed={surfaceMode === "preview"}
        className="editor-preview-button"
        onClick={() => setSurfaceMode((mode) => mode === "canvas" ? "preview" : "canvas")}
        type="button"
      >◉</button>

      {editorPanel === "pages" && (
        <aside aria-label="Pages" className="editor-floating-panel editor-panel-left pages-panel">
          <header><h2>Pages</h2><span>{project.draftDocument.pages.length}</span></header>
          <div className="page-panel-list">
            {project.draftDocument.pages.map((candidate, index) => (
              <button
                aria-pressed={candidate.id === page.id}
                className={candidate.id === page.id ? "is-selected" : ""}
                key={candidate.id}
                onClick={() => { setPageId(candidate.id); setWidgetId(null); }}
                type="button"
              >
                <span style={{ background: pageBackgroundColor(candidate.background, candidate.canvas.background) }}><b>{index + 1}</b></span>
                <strong>{candidate.title}</strong>
                <small>/{candidate.slug}</small>
              </button>
            ))}
          </div>
          <p>Page creation and reordering are planned next.</p>
        </aside>
      )}

      {editorPanel === "devices" && (
        <aside aria-label="Devices" className="editor-floating-panel editor-panel-left devices-panel">
          <header><h2>Devices</h2><span>D</span></header>
          <button aria-label="Desktop" aria-pressed={layout === "desktop"} onClick={() => setLayout("desktop")} type="button"><small>{page.canvas.width}</small><span>▱</span><strong>Primary</strong></button>
          <button aria-label="Mobile" aria-pressed={layout === "mobile"} onClick={() => setLayout("mobile")} type="button"><small>{page.mobileCanvasOverride?.width ?? 390}</small><span>▯</span><strong>Mobile</strong></button>
          <p>Each device keeps sparse geometry overrides while sharing content.</p>
        </aside>
      )}

      {editorPanel === "layers" && (
        <aside aria-label="Layers" className="editor-floating-panel editor-panel-left is-dark layers-panel">
          <header><h2>Layers</h2><span>•••</span></header>
          <div className="layer-panel-list">
            {[...page.widgets].sort((left, right) => right.geometry.zIndex - left.geometry.zIndex).map((candidate) => (
              <button
                aria-pressed={candidate.id === widgetId}
                key={candidate.id}
                onClick={() => selectWidget(candidate.id)}
                type="button"
              >
                <span className={`layer-icon is-${candidate.type}`}>{candidate.type === "text" ? "T" : candidate.type === "picture" ? "▧" : "●"}</span>
                <strong>{candidate.name}</strong>
              </button>
            ))}
            <button aria-label="Background" className="background-layer-row" onClick={() => setEditorPanel("background")} type="button">
              <span aria-hidden="true" className="layer-icon is-background" style={backgroundColorStyle} />
              <strong>Background</strong>
            </button>
          </div>
        </aside>
      )}

      {editorPanel === "background" && (
        <aside aria-label="Page background" className="editor-floating-panel editor-panel-left is-dark background-panel">
          <div className="background-picker-body">
            {activeBackgroundTab === "color" && <BackgroundColorPicker
              busy={busy}
              color={persistedBackgroundColor}
              onCancel={() => previewPageBackground(null)}
              onChange={(color) => savePageBackground(backgroundWithColor(color))}
              onPreview={(color) => previewPageBackground(backgroundWithColor(color))}
            />}

            {activeBackgroundTab === "image" && (page.background.type === "image"
              ? <BackgroundImageControls
                background={page.background}
                baseColor={backgroundColor}
                busy={busy}
                onChange={savePageBackground}
                onUpload={(file) => void uploadBackgroundImage(file, "image")}
                onPreview={previewPageBackground}
                onRemove={() => {
                  setBackgroundPanelTab("image");
                  savePageBackground({ type: "color", color: backgroundColor });
                }}
                previewUrl={backgroundImagePreviewUrl}
              />
              : <BackgroundMediaPicker mode="image" busy={busy} onUpload={(file) => void uploadBackgroundImage(file, "image")} />
            )}

            {activeBackgroundTab === "slideshow" && (page.background.type === "slideshow"
              ? <SlideshowControls background={page.background} busy={busy} onChange={savePageBackground} onChoose={() => void openBackgroundAssetTray()} />
              : <BackgroundMediaPicker mode="slideshow" busy={busy} onChoose={() => void openBackgroundAssetTray()} onUpload={(file) => void uploadBackgroundImage(file, "slideshow")} />
            )}

            {activeBackgroundTab === "video" && <>
              <BackgroundMediaPicker mode="video" busy={busy} onChoose={() => void loadVideoLibrary()} onUpload={(file) => void uploadBackgroundVideo(file)} />
              {videoBackground && <section className="background-controls">
                <label>Fit<select disabled={busy} onChange={(event) => savePageBackground({ ...videoBackground, fit: event.target.value as "cover" | "contain" })} value={videoBackground.fit}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
              </section>}
              {videoLibrary.length > 0 && <section className="background-video-library">
                {videoLibrary.map((asset) => <button className="button button-quiet" disabled={busy} key={asset.assetVersionId} onClick={() => savePageBackground({ type: "video", assetVersionId: asset.assetVersionId, fit: "cover" })} type="button">Use saved video</button>)}
              </section>}
            </>}
          </div>
          <div className="background-tabs" role="tablist">
            <button aria-label="Color" aria-selected={activeBackgroundTab === "color"} onClick={() => setBackgroundPanelTab("color")} role="tab" title="Color" type="button"><span aria-hidden="true" className="background-mode-color" style={backgroundColorStyle} /></button>
            <button aria-label="Picture" aria-selected={activeBackgroundTab === "image"} onClick={() => setBackgroundPanelTab("image")} role="tab" title="Picture" type="button"><span aria-hidden="true" className="background-mode-picture" /></button>
            <button aria-label="Slideshow" aria-selected={activeBackgroundTab === "slideshow"} onClick={() => setBackgroundPanelTab("slideshow")} role="tab" title="Slideshow" type="button"><span aria-hidden="true" className="background-mode-slideshow" /></button>
            <button aria-label="Video" aria-selected={activeBackgroundTab === "video"} onClick={() => { setBackgroundPanelTab("video"); void loadVideoLibrary(); }} role="tab" title="Video" type="button"><span aria-hidden="true" className="background-mode-video" /></button>
          </div>
        </aside>
      )}

      {editorPanel === "guides" && (
        <GuidesPanel
          busy={busy}
          draftVersion={project.draftVersion}
          guides={page.guides}
          layout={layout}
          onLayoutChange={(patch) => void savePageLayout(page.id, layout, patch)}
          onGuidesChange={savePageGuides}
          width={resolvedPage.canvas.width}
        />
      )}

      {editorPanel === "widgets" && (
        <aside aria-label="Widgets" className="editor-floating-panel editor-panel-left is-dark widgets-panel">
          <header><h2>Widgets</h2></header>
          <div className="widget-palette">
            <button aria-label="Text" disabled={busy} onClick={() => void createWidget("text")} type="button"><span className="widget-symbol text-symbol">T</span><strong>Text</strong></button>
            <button aria-label="Picture" disabled={busy} onClick={() => void openAssetTray(null)} type="button"><span className="widget-symbol picture-symbol">▧</span><strong>Picture</strong></button>
            <button aria-label="Rectangle" disabled={busy} onClick={() => void createWidget("rectangle")} type="button"><span className="widget-symbol shape-symbol">■</span><strong>Rectangle</strong></button>
            <button aria-label="Ellipse" disabled={busy} onClick={() => void createWidget("ellipse")} type="button"><span className="widget-symbol ellipse-symbol">●</span><strong>Ellipse</strong></button>
            <button aria-label="Video" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">▶</span><strong>Video</strong></button>
            <button aria-label="Button" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">↗</span><strong>Button</strong></button>
          </div>
          <h3>Presets</h3>
          <p>Reusable presets arrive with the richer styling milestone.</p>
        </aside>
      )}

      {editorPanel === "settings" && (
        <aside aria-label="Project settings" className="editor-floating-panel editor-panel-right project-settings-panel">
          <header><h2>Project settings</h2></header>
          <dl>
            <div><dt>Title</dt><dd>{project.name}</dd></div>
            <div><dt>URL</dt><dd>{publicViewerOrigin.replace(/^https?:\/\//, "")}/p/{project.slug}</dd></div>
            <div><dt>Status</dt><dd>{project.publishedRevisionId ? "Published" : "Unpublished"}</dd></div>
            <div><dt>Layout</dt><dd>{layout}</dd></div>
          </dl>
          <div className="settings-spacer" />
          <button className="settings-row" disabled type="button">Code <span>Planned</span></button>
          <button className="settings-row" disabled type="button">Domain <span>Planned</span></button>
          <button className="settings-row" disabled type="button">Export <span>Planned</span></button>
          <button className="button publish-button" disabled={busy} onClick={() => void publish()} type="button">Publish revision</button>
          <a className="button button-quiet" href={`${publicViewerOrigin}/p/${project.slug}`} rel="noreferrer" target="_blank">Open Viewer</a>
        </aside>
      )}

      {editorPanel === "inspector" && (
        <aside aria-label="Widget properties" className="editor-floating-panel editor-panel-right inspector-panel">
          <header><h2>{widget?.name ?? "Properties"}</h2><span>{layout}</span></header>
          {widget && resolvedWidget ? (
            <section className="property-group">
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
              <h3>Geometry</h3>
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
          ) : <p className="no-selection">Select a widget on the canvas or in Layers to edit it.</p>}
        </aside>
      )}
    </main>
  );
};

const BackgroundColorPicker = ({
  busy,
  color,
  onCancel,
  onChange,
  onPreview
}: {
  busy: boolean;
  color: string;
  onCancel: () => void;
  onChange: (color: string) => void;
  onPreview: (color: string) => void;
}) => {
  const dragModeRef = useRef<"surface" | "hue" | null>(null);
  const pickerRef = useRef(colorPickerPosition(color));
  const [picker, setPicker] = useState(pickerRef.current);

  useEffect(() => {
    if (dragModeRef.current) return;
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    setPicker(next);
  }, [color]);

  const setPickerValue = (next: { hue: number; saturation: number; value: number }): void => {
    pickerRef.current = next;
    setPicker(next);
    onPreview(colorFromHsv(next));
  };

  const updateSurface = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const saturation = clampPercentage((event.clientX - bounds.left) / bounds.width * 100);
    const value = clampPercentage((1 - (event.clientY - bounds.top) / bounds.height) * 100);
    setPickerValue({ ...pickerRef.current, saturation, value });
  };

  const updateHue = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const hue = Math.round(clampPercentage((event.clientX - bounds.left) / bounds.width * 100) * 3.6) % 360;
    setPickerValue({ ...pickerRef.current, hue });
  };

  const beginDrag = (mode: "surface" | "hue", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (busy) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragModeRef.current = mode;
    if (mode === "surface") updateSurface(event);
    else updateHue(event);
  };

  const continueDrag = (mode: "surface" | "hue", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragModeRef.current !== mode) return;
    if (mode === "surface") updateSurface(event);
    else updateHue(event);
  };

  const finishDrag = (mode: "surface" | "hue", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragModeRef.current !== mode) return;
    if (mode === "surface") updateSurface(event);
    else updateHue(event);
    dragModeRef.current = null;
    const nextColor = colorFromHsv(pickerRef.current);
    if (nextColor.toLowerCase() !== color.toLowerCase()) onChange(nextColor);
  };

  const cancelDrag = (): void => {
    dragModeRef.current = null;
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    setPicker(next);
    onCancel();
  };

  const pickerColor = colorFromHsv(picker);
  const pickerStyle = {
    "--background-color": pickerColor,
    "--background-color-hue": `${picker.hue}deg`,
    "--background-color-hue-x": `${picker.hue / 3.6}%`,
    "--background-color-x": `${picker.saturation}%`,
    "--background-color-y": `${100 - picker.value}%`
  } as CSSProperties;

  return <section className="background-color-picker" style={pickerStyle}>
    <button
      aria-label="Choose page color"
      className="background-color-surface"
      disabled={busy}
      onPointerCancel={cancelDrag}
      onPointerDown={(event) => beginDrag("surface", event)}
      onPointerMove={(event) => continueDrag("surface", event)}
      onPointerUp={(event) => finishDrag("surface", event)}
      type="button"
    />
    <div className="background-color-meta">
      <span aria-hidden="true" className="background-color-swatch" />
      <span aria-label="Page color value" className="background-color-hex">{pickerColor.slice(1).toUpperCase()}</span>
      <span aria-hidden="true" className="background-color-add">+</span>
    </div>
    <button
      aria-label="Choose page hue"
      className="background-hue-rail"
      disabled={busy}
      onPointerCancel={cancelDrag}
      onPointerDown={(event) => beginDrag("hue", event)}
      onPointerMove={(event) => continueDrag("hue", event)}
      onPointerUp={(event) => finishDrag("hue", event)}
      type="button"
    />
  </section>;
};

const BackgroundMediaPicker = ({
  busy,
  mode,
  onChoose,
  onUpload
}: {
  busy: boolean;
  mode: "image" | "slideshow" | "video";
  onChoose?: () => void;
  onUpload: (file: File | null) => void;
}) => {
  const isVideo = mode === "video";
  const isPicture = mode === "image";
  const title = mode === "image" ? "Picture" : mode === "slideshow" ? "Slideshow" : "Background video";
  const uploadLabel = isVideo ? "Upload MP4" : "Upload image";
  return <section
    aria-label={`${title} background source`}
    className="background-media-picker"
    onDragOver={(event) => event.preventDefault()}
    onDrop={(event) => {
      event.preventDefault();
      onUpload(event.dataTransfer.files.item(0));
    }}
  >
    <h3>{title}</h3>
    <p>Drop file here</p>
    {isPicture ? <span aria-label="Search or paste URL" className="background-media-search">Search or paste URL</span> : <>
      <span aria-hidden="true" className="background-media-icon">{isVideo ? "▶" : "▧"}</span>
      <div className="background-media-actions"><button className="button button-quiet" disabled={busy || !onChoose} onClick={onChoose} type="button">Choose saved</button></div>
    </>}
    <label className="background-media-upload">
      <input aria-label={uploadLabel} accept={isVideo ? "video/mp4" : "image/jpeg,image/png,image/webp"} disabled={busy} onChange={(event) => { onUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
    </label>
  </section>;
};

const BackgroundImageControls = ({
  background,
  baseColor,
  busy,
  onChange,
  onUpload,
  onPreview,
  onRemove,
  previewUrl
}: {
  background: Extract<PageBackground, { type: "image" }>;
  baseColor: string;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onUpload: (file: File | null) => void;
  onPreview: (background: PageBackground | null) => void;
  onRemove: () => void;
  previewUrl: string | undefined;
}) => <section
  aria-label="Selected background picture"
  className="background-image-controls"
  style={{ backgroundImage: previewUrl ? `linear-gradient(rgb(27 27 27 / 55%), rgb(27 27 27 / 55%)), url("${previewUrl}")` : undefined }}
>
  <label aria-label="Replace picture" className="background-image-replace">
    <input accept="image/jpeg,image/png,image/webp" aria-label="Replace picture" disabled={busy} onChange={(event) => { onUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
  </label>
  <BackgroundOpacityControl background={background} baseColor={baseColor} busy={busy} onChange={onChange} onPreview={onPreview} />
  <button aria-label="Remove background picture" className="background-image-remove" disabled={busy} onClick={(event) => { event.stopPropagation(); onRemove(); }} title="Remove picture" type="button">×</button>
</section>;

const BackgroundOpacityControl = ({
  background,
  baseColor,
  busy,
  onChange,
  onPreview
}: {
  background: Extract<PageBackground, { type: "image" }>;
  baseColor: string;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onPreview: (background: PageBackground | null) => void;
}) => {
  const draggingRef = useRef(false);
  const opacityRef = useRef(Math.round((background.opacity ?? 1) * 100));
  const [opacity, setOpacity] = useState(opacityRef.current);

  useEffect(() => {
    if (draggingRef.current) return;
    const next = Math.round((background.opacity ?? 1) * 100);
    opacityRef.current = next;
    setOpacity(next);
  }, [background.opacity]);

  const updatePreview = (next: number): void => {
    const bounded = Math.min(100, Math.max(0, next));
    opacityRef.current = bounded;
    setOpacity(bounded);
    onPreview({ ...background, opacity: bounded / 100 });
  };

  const commit = (): void => onChange({ ...background, opacity: opacityRef.current / 100 });

  const controlStyle = {
    "--background-opacity-color": baseColor
  } as CSSProperties;

  return <label className="background-image-opacity-control" style={controlStyle}>
    <span aria-hidden="true">{opacity}</span>
    <input
      aria-label="Background image opacity"
      disabled={busy}
      max={100}
      min={0}
      onChange={(event) => {
        const next = Number(event.currentTarget.value);
        if (draggingRef.current) updatePreview(next);
        else {
          opacityRef.current = next;
          setOpacity(next);
          onChange({ ...background, opacity: next / 100 });
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
        opacityRef.current = Math.round((background.opacity ?? 1) * 100);
        setOpacity(opacityRef.current);
        onPreview(null);
      }}
      onPointerDown={() => { draggingRef.current = true; }}
      onPointerUp={() => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        commit();
      }}
      step={1}
      type="range"
      value={opacity}
    />
  </label>;
};

const SlideshowControls = ({
  background,
  busy,
  onChange,
  onChoose
}: {
  background: Extract<PageBackground, { type: "slideshow" }>;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onChoose: () => void;
}) => <section className="background-controls">
  <button className="button button-quiet" disabled={busy || background.assetVersionIds.length >= 20} onClick={onChoose} type="button">Add picture</button>
  <label>Seconds per image<input disabled={busy} max={60} min={1} onChange={(event) => onChange({ ...background, intervalMs: Number(event.target.value) * 1_000 })} type="number" value={background.intervalMs / 1_000} /></label>
  <label>Fit<select disabled={busy} onChange={(event) => onChange({ ...background, fit: event.target.value as "cover" | "contain" })} value={background.fit}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
  <ol className="slideshow-list">
    {background.assetVersionIds.map((id, index) => <li key={id}><span>Image {index + 1}</span><button disabled={busy || background.assetVersionIds.length === 1} onClick={() => onChange({ ...background, assetVersionIds: background.assetVersionIds.filter((candidate) => candidate !== id) })} type="button">Remove</button></li>)}
  </ol>
</section>;

const GuidesPanel = ({
  busy,
  draftVersion,
  guides,
  layout,
  onGuidesChange,
  onLayoutChange,
  width
}: {
  busy: boolean;
  draftVersion: number;
  guides: PageGuides;
  layout: LayoutName;
  onGuidesChange: (patch: Partial<PageGuides>) => void;
  onLayoutChange: (patch: { width?: number; minHeight?: number }) => void;
  width: number;
}) => <aside aria-label="Guides" className="editor-floating-panel editor-panel-right guides-panel">
  <header><h2>Guides</h2><span>{layout}</span></header>
  <label className="guide-width-field">Width centered<input defaultValue={width} disabled={busy} key={`${layout}-${draftVersion}-width`} min={240} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, width, (value) => onLayoutChange({ width: value }))} type="number" /></label>
  <div className="guide-toggle-grid">
    <button aria-pressed={guides.showVertical} disabled={busy} onClick={() => onGuidesChange({ showVertical: !guides.showVertical })} type="button"><strong>Vertical</strong><span>Columns</span></button>
    <button aria-pressed={guides.showHorizontal} disabled={busy} onClick={() => onGuidesChange({ showHorizontal: !guides.showHorizontal })} type="button"><strong>Horizontal</strong><span>Rows</span></button>
  </div>
  <div className="style-grid">
    <label>Columns<input defaultValue={guides.columns} disabled={busy} key={`columns-${draftVersion}`} max={24} min={1} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, guides.columns, (value) => onGuidesChange({ columns: Math.round(value) }))} type="number" /></label>
    <label>Gutter<input defaultValue={guides.gutter} disabled={busy} key={`gutter-${draftVersion}`} max={200} min={0} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, guides.gutter, (value) => onGuidesChange({ gutter: value }))} type="number" /></label>
    <label>Margin<input defaultValue={guides.margin} disabled={busy} key={`margin-${draftVersion}`} max={1000} min={0} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, guides.margin, (value) => onGuidesChange({ margin: value }))} type="number" /></label>
    <label>Row step<input defaultValue={guides.horizontalStep} disabled={busy} key={`step-${draftVersion}`} max={500} min={4} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, guides.horizontalStep, (value) => onGuidesChange({ horizontalStep: value }))} type="number" /></label>
  </div>
</aside>;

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

const pageBackgroundColor = (background: PageBackground, fallback: string): string =>
  background.type === "color" ? background.color : background.type === "image" ? background.color ?? fallback : fallback;

const colorPickerPosition = (color: string): { hue: number; saturation: number; value: number } => {
  const normalized = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : "000000";
  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  if (delta === 0) return { hue: 0, saturation: 0, value: Math.round(maximum * 100) };
  const saturation = delta / maximum;
  const hue = maximum === red
    ? 60 * (((green - blue) / delta) % 6)
    : maximum === green
      ? 60 * ((blue - red) / delta + 2)
      : 60 * ((red - green) / delta + 4);
  return {
    hue: Math.round((hue + 360) % 360),
    saturation: Math.round(saturation * 100),
    value: Math.round(maximum * 100)
  };
};

const colorFromHsv = ({ hue, saturation, value }: { hue: number; saturation: number; value: number }): string => {
  const chroma = value / 100 * saturation / 100;
  const hueSegment = ((hue % 360) + 360) % 360 / 60;
  const secondary = chroma * (1 - Math.abs(hueSegment % 2 - 1));
  const [red, green, blue] = hueSegment < 1 ? [chroma, secondary, 0]
    : hueSegment < 2 ? [secondary, chroma, 0]
      : hueSegment < 3 ? [0, chroma, secondary]
        : hueSegment < 4 ? [0, secondary, chroma]
          : hueSegment < 5 ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const match = value / 100 - chroma;
  return `#${[red, green, blue].map((channel) => Math.round((channel + match) * 255).toString(16).padStart(2, "0")).join("")}`;
};

const clampPercentage = (value: number): number => Math.round(Math.min(100, Math.max(0, value)));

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

const privateAssetUrl = (asset: { assetVersionId: string }, width: number): string =>
  `/api/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;

const privateVideoUrl = (asset: { assetVersionId: string }): string =>
  `/api/media/${encodeURIComponent(asset.assetVersionId)}/source.mp4`;

const projectIdFromPath = (pathname: string): string | null => {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
};
