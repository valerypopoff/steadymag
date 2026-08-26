import { type CSSProperties, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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
  ProjectColorLibrary,
  ProjectDocument,
  ShapeWidget,
  TextColorRange,
  ShapeStylePatch,
  TextWidget,
  TextStylePatch,
  Widget
} from "@steadymag/document-model";
import { recolorTextRange } from "@steadymag/document-model";
import { editableGeometryProperties } from "@steadymag/document-model/geometry";
import { resolvePageUnchecked, resolveWidget } from "@steadymag/document-model/resolve-page";
import { fontCatalog, getFont } from "@steadymag/font-catalog";
import { textEditorOffsetBefore } from "@steadymag/renderer";

import { CanvasEditor } from "./canvas-editor.js";
import { createClientId } from "./client-id.js";
import { ApiError, api, messageFor } from "./client-api.js";
import { matchesLetterShortcut } from "./editor-shortcuts.js";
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
type PreviewPanel = "settings" | "share" | null;
type PreviewDevice = "desktop" | "tablet" | "mobile";
type NewWidgetType = "text" | "rectangle" | "ellipse";
type TextControl = "edit-menu" | "typography" | "edit-align" | "text-color" | "align" | "rotate" | null;
type EditorPanel = "pages" | "devices" | "layers" | "widgets" | "background" | "guides" | "settings" | "inspector" | null;
type EditorDockIconName = "pages" | "devices" | "layers" | "widgets";
type EditorUtilityDockIconName = "guides" | "settings";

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

interface TextSelectionRange {
  start: number;
  end: number;
}

interface LayerPointerDrag {
  clientY: number;
  grabOffsetY: number;
  id: string;
  moved: boolean;
  offsetY: number;
  pointerId: number;
  startY: number;
}

interface DraftHistoryEntry {
  after: ProjectDocument;
  before: ProjectDocument;
}

interface PreviewOptions {
  buttonsOnTop: boolean;
  customCursor: boolean;
  navigationArrows: boolean;
  pageCounter: boolean;
  progressiveImages: boolean;
  projectMenu: boolean;
  readymagBranding: boolean;
  shareButton: boolean;
  stackPages: boolean;
}

const initialPreviewOptions = (): PreviewOptions => ({
  buttonsOnTop: false,
  customCursor: false,
  navigationArrows: false,
  pageCounter: false,
  progressiveImages: false,
  projectMenu: false,
  readymagBranding: true,
  shareButton: false,
  stackPages: false
});

// Palette slots are deliberately physical positions. New colors start in the
// compact rows, leaving the larger slots available for deliberate promotion.
const projectColorLibrarySmallSlots = Array.from({ length: 14 }, (_, index) => index);
const projectColorLibraryLargeSlots = Array.from({ length: 8 }, (_, index) => index + projectColorLibrarySmallSlots.length);
const draftHistoryLimit = 100;

// Contextual controls belong to the current selection. A pointer-down on any
// selected widget (or its selection frame) continues the same edit instead of
// being treated as an outside click that dismisses its settings panel.
const isSelectedWidgetCanvasInteraction = (target: Element, selectedWidgetIds: readonly string[]): boolean => {
  if (selectedWidgetIds.length === 0) return false;
  const canvasTarget = target.closest<HTMLElement>("[data-canvas-widget-id], [data-selected-widget-id]");
  const widgetId = canvasTarget?.dataset.canvasWidgetId ?? canvasTarget?.dataset.selectedWidgetId;
  return widgetId !== undefined && selectedWidgetIds.includes(widgetId);
};

// Canvas-level shortcuts are intentionally dormant while a native field or the
// direct WYSIWYG text surface owns the keyboard. This keeps navigation
// shortcuts discoverable without turning ordinary content entry into commands.
const isEditableKeyboardTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  const editable = target.closest<HTMLElement>("input, textarea, select, [contenteditable]");
  return editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement || editable instanceof HTMLSelectElement || editable?.isContentEditable === true;
};

const selectedWidgetType = (widgets: readonly Widget[]): Widget["type"] | null => {
  const first = widgets[0];
  return first && widgets.every((widget) => widget.type === first.type) ? first.type : null;
};

const isTextWidget = (widget: Widget): widget is TextWidget => widget.type === "text";
const isShapeWidget = (widget: Widget): widget is ShapeWidget => widget.type === "shape";
const isPictureWidget = (widget: Widget): widget is PictureWidget => widget.type === "picture";

const EditorDockIcon = ({ name, pageCount = 1 }: { name: EditorDockIconName; pageCount?: number }) => {
  if (name === "pages") {
    return <span aria-hidden="true" className="editor-dock-icon editor-dock-icon-pages"><span className={pageCount > 9 ? "is-compact" : undefined}>{pageCount}</span></span>;
  }

  if (name === "devices") {
    return <svg aria-hidden="true" className="editor-dock-icon" viewBox="0 0 32 32"><rect height="14" rx="1.5" width="19" x="6.5" y="5.5" /><path d="M3.5 24.5h25" /></svg>;
  }

  if (name === "layers") {
    return <svg aria-hidden="true" className="editor-dock-icon" viewBox="0 0 32 32"><path d="m16 3.5 12 7-12 7-12-7 12-7Z" /><path d="m4 16 12 7 12-7M4 21.5l12 7 12-7" /></svg>;
  }

  return <svg aria-hidden="true" className="editor-dock-icon" viewBox="0 0 32 32"><path d="M16 3.5v25M3.5 16h25" /></svg>;
};

const EditorUtilityDockIcon = ({ name }: { name: EditorUtilityDockIconName }) => {
  if (name === "guides") {
    return <svg aria-hidden="true" className="editor-utility-dock-icon" viewBox="0 0 32 32"><path d="M8 4v24M16 4v24M24 4v24" /></svg>;
  }
  return <svg aria-hidden="true" className="editor-utility-dock-icon" viewBox="0 0 32 32"><path d="M6 8h20M6 16h20M6 24h20" /><circle cx="12" cy="8" r="2.2" /><circle cx="21" cy="16" r="2.2" /><circle cx="15" cy="24" r="2.2" /></svg>;
};

const EditorPreviewIcon = () => <svg aria-hidden="true" className="editor-preview-icon" viewBox="0 0 36 36"><path d="M3.5 18s5.4-9 14.5-9 14.5 9 14.5 9-5.4 9-14.5 9S3.5 18 3.5 18Z" /><circle cx="18" cy="18" r="5.5" /></svg>;

const EditorControlTip = ({ label, position = "top" }: { label: string; position?: "top" | "left" }) =>
  <span aria-hidden="true" className={`editor-control-tip editor-control-tip-${position}`}>{label}</span>;

type WidgetIconKind = "text" | "picture" | "rectangle" | "ellipse";

const WidgetTypeIcon = ({ className, kind }: { className: string; kind: WidgetIconKind }) => {
  const icon = {
    text: { className: "text-symbol", symbol: "T" },
    picture: { className: "picture-symbol", symbol: "▧" },
    rectangle: { className: "shape-symbol", symbol: "■" },
    ellipse: { className: "ellipse-symbol", symbol: "●" }
  }[kind];
  return <span aria-hidden="true" className={`${className} ${icon.className}`}>{icon.symbol}</span>;
};

const PreviewSettingsIcon = () => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="m12.7 4.8 14.6 0 7.3 7.3v15.8l-7.3 7.3H12.7l-7.3-7.3V12.1l7.3-7.3Z" /><path d="M10.2 20s3.6-5.5 9.8-5.5 9.8 5.5 9.8 5.5-3.6 5.5-9.8 5.5-9.8-5.5-9.8-5.5Z" /><circle cx="20" cy="20" r="3.1" /></svg>;
const PreviewShareIcon = () => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="M20 30V5" /><path d="m11.5 13.5L20 5l8.5 8.5" /><path d="M8 19.5v13h24v-13" /></svg>;
const PreviewEditIcon = () => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="m9 31 4.2-10.1L27.1 7l5.9 5.9-13.9 13.9L9 31Z" /><path d="m23.5 10.6 5.9 5.9" /></svg>;
const LayerVisibilityIcon = ({ visible }: { visible: boolean }) => <svg aria-hidden="true" className="layer-action-icon" viewBox="0 0 24 24">
  <path d="M2.7 12s3.4-5.6 9.3-5.6 9.3 5.6 9.3 5.6-3.4 5.6-9.3 5.6S2.7 12 2.7 12Z" />
  <circle cx="12" cy="12" r="2.9" />
  {!visible && <path d="m4.1 4.1 15.8 15.8" />}
</svg>;
const LayerLockIcon = ({ locked }: { locked: boolean }) => <svg aria-hidden="true" className="layer-action-icon" viewBox="0 0 24 24">
  <rect height="10.4" rx="1.6" width="12.2" x="5.9" y="10.3" />
  <path d={locked ? "M8.6 10.3V7.6a3.4 3.4 0 0 1 6.8 0v2.7" : "M8.6 10.3V7.6a3.4 3.4 0 0 1 6.2-1.9"} />
</svg>;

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
  const [selectedWidgetIds, setSelectedWidgetIds] = useState<string[]>([]);
  const [revealWidgetId, setRevealWidgetId] = useState<string | null>(null);
  const [textControl, setTextControl] = useState<TextControl>(null);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("canvas");
  const [previewPanel, setPreviewPanel] = useState<PreviewPanel>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
  const [previewOptions, setPreviewOptions] = useState<PreviewOptions>(initialPreviewOptions);
  const [editorPanel, setEditorPanel] = useState<EditorPanel>(null);
  const [pageDrafts, setPageDrafts] = useState<Record<string, { title: string; slug: string }>>({});
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [layerDragOrder, setLayerDragOrder] = useState<string[] | null>(null);
  const [layerPointerDrag, setLayerPointerDrag] = useState<LayerPointerDrag | null>(null);
  const [backgroundPanelTab, setBackgroundPanelTab] = useState<PageBackground["type"] | null>(null);
  const [backgroundPreview, setBackgroundPreview] = useState<BackgroundPreview | null>(null);
  const [publicViewerOrigin, setPublicViewerOrigin] = useState("http://viewer.localhost");
  const [notice, setNotice] = useState("Checking local instance…");
  const [busy, setBusy] = useState(false);
  const writeInFlightRef = useRef(false);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDraftWritesRef = useRef(0);
  const busyOperationsRef = useRef(0);
  const projectRef = useRef<StudioProject | null>(null);
  const pageIdRef = useRef<string | null>(null);
  const projectLoadRequestRef = useRef(0);
  const redoHistoryRef = useRef<DraftHistoryEntry[]>([]);
  const undoHistoryRef = useRef<DraftHistoryEntry[]>([]);
  const layerDragOrderRef = useRef<string[] | null>(null);
  const layerListRef = useRef<HTMLDivElement>(null);
  const layerPointerDragRef = useRef<LayerPointerDrag | null>(null);
  const suppressLayerSelectRef = useRef<string | null>(null);
  const clearLayerDrag = (): void => {
    layerDragOrderRef.current = null;
    layerPointerDragRef.current = null;
    suppressLayerSelectRef.current = null;
    setDraggedLayerId(null);
    setLayerDragOrder(null);
    setLayerPointerDrag(null);
  };
  const clearDraftHistory = (): void => {
    undoHistoryRef.current = [];
    redoHistoryRef.current = [];
  };
  const recordDraftHistory = (before: ProjectDocument, after: ProjectDocument): void => {
    if (sameProjectDocument(before, after)) return;
    undoHistoryRef.current.push({ before: structuredClone(before), after: structuredClone(after) });
    if (undoHistoryRef.current.length > draftHistoryLimit) undoHistoryRef.current.shift();
    redoHistoryRef.current = [];
  };

  const page = useMemo(
    () => project?.draftDocument.pages.find((candidate) => candidate.id === pageId) ?? project?.draftDocument.pages[0] ?? null,
    [project, pageId]
  );
  const widget = useMemo<Widget | null>(
    () => page?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [page, widgetId]
  );
  const selectedWidgets = useMemo(
    () => page?.widgets.filter((candidate) => selectedWidgetIds.includes(candidate.id)) ?? [],
    [page, selectedWidgetIds]
  );
  const compatibleSelectedWidgetType = useMemo(
    () => selectedWidgets.length === selectedWidgetIds.length ? selectedWidgetType(selectedWidgets) : null,
    [selectedWidgetIds.length, selectedWidgets]
  );
  const selectedTextWidgets = compatibleSelectedWidgetType === "text" ? selectedWidgets.filter(isTextWidget) : [];
  const selectedShapeWidgets = compatibleSelectedWidgetType === "shape" ? selectedWidgets.filter(isShapeWidget) : [];
  const selectedPictureWidgets = compatibleSelectedWidgetType === "picture" ? selectedWidgets.filter(isPictureWidget) : [];
  const resolvedPage = useMemo(() => {
    const resolved = project && page ? resolvePageUnchecked(project.draftDocument, page.slug, layout) : null;
    return resolved && backgroundPreview?.pageId === resolved.id
      ? { ...resolved, background: backgroundPreview.background }
      : resolved;
  }, [project, page, layout, backgroundPreview]);
  const layerWidgets = useMemo(() => {
    const orderedWidgets = page ? orderWidgetsForLayerPanel(page.widgets, layout) : [];
    if (!layerDragOrder || layerDragOrder.length !== orderedWidgets.length) return orderedWidgets;
    const widgetsById = new Map(orderedWidgets.map((candidate) => [candidate.id, candidate]));
    const draggedOrderWidgets = layerDragOrder.flatMap((candidateId) => {
      const candidate = widgetsById.get(candidateId);
      return candidate ? [candidate] : [];
    });
    return draggedOrderWidgets.length === orderedWidgets.length ? draggedOrderWidgets : orderedWidgets;
  }, [layerDragOrder, layout, page]);
  const syncLayerPointerDragPosition = (): void => {
    const drag = layerPointerDragRef.current;
    const layerList = layerListRef.current;
    if (!drag || !layerList) return;
    const source = layerList.querySelector<HTMLElement>(`[data-layer-id="${drag.id}"]`);
    if (!source) return;
    const untransformedTop = source.getBoundingClientRect().top - drag.offsetY;
    const offsetY = drag.clientY - drag.grabOffsetY - untransformedTop;
    if (Math.abs(offsetY - drag.offsetY) < .1) return;
    const nextDrag = { ...drag, offsetY };
    layerPointerDragRef.current = nextDrag;
    setLayerPointerDrag(nextDrag);
  };
  useLayoutEffect(() => {
    syncLayerPointerDragPosition();
  }, [layerDragOrder, layerPointerDrag?.clientY]);
  const resolvedWidget = useMemo(
    () => resolvedPage?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [resolvedPage, widgetId]
  );

  const enterPreview = (): void => {
    // Canvas writes are deliberately serialized rather than applied
    // optimistically. Do not enter a renderer view between a command being
    // requested and its authoritative draft response.
    if (busy || writeInFlightRef.current || pendingDraftWritesRef.current > 0) {
      setNotice("Wait for the current draft change to finish saving.");
      return;
    }
    setWidgetId(null);
    setSelectedWidgetIds([]);
    clearLayerDrag();
    setEditorPanel(null);
    setAssetTrayTarget(undefined);
    setBackgroundAssetMode(null);
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
    setPreviewPanel(null);
    setPreviewDevice(layout === "mobile" ? "mobile" : "desktop");
    setSurfaceMode("preview");
  };

  const exitPreview = (): void => {
    setPreviewPanel(null);
    setSurfaceMode("canvas");
  };

  useEffect(() => {
    void initialise();
  }, []);

  useEffect(() => {
    const onPopState = (): void => setRouteProjectId(projectIdFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!editorPanel && !previewPanel) return;

    const closePanelOnPointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(".editor-floating-panel, .editor-dock, .editor-asset-tray, .preview-controls, .preview-floating-panel") ||
        isSelectedWidgetCanvasInteraction(event.target, selectedWidgetIds)
      ) return;
      setEditorPanel(null);
      setPreviewPanel(null);
    };

    document.addEventListener("pointerdown", closePanelOnPointerDown);
    return () => document.removeEventListener("pointerdown", closePanelOnPointerDown);
  }, [editorPanel, previewPanel, selectedWidgetIds]);

  useEffect(() => {
    if (!identity) return;
    if (!routeProjectId) {
      projectLoadRequestRef.current += 1;
      projectRef.current = null;
      setProject(null);
      setAssets({});
      setPageId(null);
      setWidgetId(null);
      setSelectedWidgetIds([]);
      setRevealWidgetId(null);
      setPageDrafts({});
      setDraggedPageId(null);
      clearLayerDrag();
      clearDraftHistory();
      setPreviewPanel(null);
      setPreviewOptions(initialPreviewOptions());
      setNotice("Workspace ready.");
      return;
    }
    const requestId = ++projectLoadRequestRef.current;
    clearLayerDrag();
    clearDraftHistory();
    void loadProject(routeProjectId, requestId);
  }, [identity, routeProjectId]);

  useEffect(() => {
    const validSelection = selectedWidgetIds.filter((candidateId) => page?.widgets.some((candidate) => candidate.id === candidateId));
    if (validSelection.length !== selectedWidgetIds.length) setSelectedWidgetIds(validSelection);
    const primaryWidgetId = validSelection.at(-1) ?? null;
    if (widgetId !== primaryWidgetId) setWidgetId(primaryWidgetId);
    if (!primaryWidgetId) setTextControl(null);
  }, [page, selectedWidgetIds, widgetId]);

  useEffect(() => {
    const toggleDockPanelFromShortcut = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !identity ||
        !routeProjectId ||
        !project ||
        isEditableKeyboardTarget(event.target)
      ) return;

      if (matchesLetterShortcut(event, "p")) {
        if (surfaceMode !== "canvas" && surfaceMode !== "preview") return;
        event.preventDefault();
        if (surfaceMode === "canvas") enterPreview();
        else exitPreview();
        return;
      }

      if (surfaceMode !== "canvas") return;
      const panel = (["m", "d", "q", "w"] as const)
        .find((shortcut) => matchesLetterShortcut(event, shortcut));
      const panelForShortcut = panel ? ({ m: "pages", d: "devices", q: "layers", w: "widgets" } as const)[panel] : undefined;
      if (!panelForShortcut) return;
      event.preventDefault();
      setEditorPanel((current) => current === panelForShortcut ? null : panelForShortcut);
    };

    window.addEventListener("keydown", toggleDockPanelFromShortcut);
    return () => window.removeEventListener("keydown", toggleDockPanelFromShortcut);
  }, [identity, layout, project, routeProjectId, surfaceMode]);

  useEffect(() => {
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
  }, [page?.id]);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    pageIdRef.current = pageId;
  }, [pageId]);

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
      setSelectedWidgetIds([]);
      setRevealWidgetId(null);
      setPageDrafts({});
      setDraggedPageId(null);
      clearLayerDrag();
      clearDraftHistory();
      setLayout("desktop");
      setSurfaceMode("canvas");
      setPreviewPanel(null);
      setPreviewDevice("desktop");
      setPreviewOptions(initialPreviewOptions());
      setEditorPanel(null);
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

  const saveCommands = (
    commands: readonly ProjectCommand[],
    options: { recordHistory?: boolean } = {}
  ): Promise<boolean> => {
    if (commands.length === 0) return Promise.resolve(true);
    const targetProjectId = projectRef.current?.id;
    if (!targetProjectId) return Promise.resolve(false);
    const recordHistory = options.recordHistory !== false;
    pendingDraftWritesRef.current += 1;
    beginBusy();

    const execute = async (): Promise<boolean> => {
      writeInFlightRef.current = true;
      try {
        const currentProject = projectRef.current;
        if (!currentProject || currentProject.id !== targetProjectId) return false;
        const beforeDocument = structuredClone(currentProject.draftDocument);
        setNotice("Saving typed command…");
        const result = await api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${currentProject.id}/commands`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: currentProject.draftVersion, commands })
        });
        if (projectRef.current?.id !== targetProjectId) return false;
        projectRef.current = result.project;
        setProject(result.project);
        setAssets(result.assets);
        if (recordHistory) recordDraftHistory(beforeDocument, result.project.draftDocument);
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

  const save = (command: ProjectCommand): Promise<boolean> => saveCommands([command]);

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

  const restoreDraftHistory = async (direction: "undo" | "redo"): Promise<boolean> => {
    if (writeInFlightRef.current || pendingDraftWritesRef.current > 0) return false;
    const source = direction === "undo" ? undoHistoryRef.current : redoHistoryRef.current;
    const destination = direction === "undo" ? redoHistoryRef.current : undoHistoryRef.current;
    const entry = source.at(-1);
    const currentProject = projectRef.current;
    if (!entry || !currentProject) return false;

    const document = direction === "undo" ? entry.before : entry.after;
    if (sameProjectDocument(document, currentProject.draftDocument)) {
      clearDraftHistory();
      return false;
    }

    const restored = await saveCommands([{
      kind: "restore-document",
      document: structuredClone(document)
    }], { recordHistory: false });
    if (!restored) return false;

    source.pop();
    destination.push(entry);
    const nextPageId = document.pages.some((candidate) => candidate.id === pageIdRef.current)
      ? pageIdRef.current
      : document.pages[0]?.id ?? null;
    const nextPage = document.pages.find((candidate) => candidate.id === nextPageId) ?? null;
    const nextSelection = selectedWidgetIds.filter((candidateId) => nextPage?.widgets.some((candidate) => candidate.id === candidateId));
    pageIdRef.current = nextPageId;
    setPageId(nextPageId);
    setSelectedWidgetIds(nextSelection);
    setWidgetId(nextSelection.at(-1) ?? null);
    setRevealWidgetId((current) => nextPage?.widgets.some((candidate) => candidate.id === current) ? current : null);
    if (nextSelection.length === 0) setTextControl(null);
    setNotice(direction === "undo" ? "Undid the last draft edit." : "Redid the draft edit.");
    return true;
  };

  const recoverDraftAfterWriteFailure = async (error: unknown, conflictMessage: string, targetProjectId: string): Promise<void> => {
    if (projectRef.current?.id !== targetProjectId) return;
    const failure = error instanceof ApiError && error.status === 409 ? conflictMessage : messageFor(error);
    try {
      if (await reloadDraft(targetProjectId)) {
        clearDraftHistory();
        setNotice(`${failure} Latest draft reloaded.`);
      }
    } catch {
      if (projectRef.current?.id === targetProjectId) setNotice(failure);
    }
  };

  useEffect(() => {
    const handleUndoRedoShortcut = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        (!event.ctrlKey && !event.metaKey) ||
        !matchesLetterShortcut(event, "z") ||
        !identity ||
        !routeProjectId ||
        !project ||
        surfaceMode !== "canvas" ||
        isEditableKeyboardTarget(event.target)
      ) return;

      const source = event.shiftKey ? redoHistoryRef.current : undoHistoryRef.current;
      if (source.length === 0 || busy || writeInFlightRef.current || pendingDraftWritesRef.current > 0) return;
      event.preventDefault();
      void restoreDraftHistory(event.shiftKey ? "redo" : "undo");
    };

    window.addEventListener("keydown", handleUndoRedoShortcut);
    return () => window.removeEventListener("keydown", handleUndoRedoShortcut);
  }, [busy, identity, project, routeProjectId, selectedWidgetIds, surfaceMode]);

  const changePageDraft = (targetPageId: string, patch: Partial<{ title: string; slug: string }>): void => {
    const source = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === targetPageId);
    if (!source) return;
    setPageDrafts((current) => ({
      ...current,
      [targetPageId]: { title: current[targetPageId]?.title ?? source.title, slug: current[targetPageId]?.slug ?? source.slug, ...patch }
    }));
  };

  const discardPageDraft = (targetPageId: string): void => {
    setPageDrafts((current) => {
      if (!(targetPageId in current)) return current;
      const next = { ...current };
      delete next[targetPageId];
      return next;
    });
  };

  const savePageDetails = async (targetPageId: string): Promise<void> => {
    const source = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === targetPageId);
    const draft = pageDrafts[targetPageId];
    if (!source || !draft) return;
    const title = draft.title.trim();
    const slug = draft.slug.trim().replace(/^\/+/, "");
    if (!title) {
      setNotice("A page title is required.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      setNotice("Custom URL uses lowercase letters, numbers, and hyphens.");
      return;
    }
    if (source.title === title && source.slug === slug) {
      discardPageDraft(targetPageId);
      return;
    }
    if (await save({ kind: "set-page-details", pageId: targetPageId, title, slug })) {
      discardPageDraft(targetPageId);
      setNotice("Page title and URL saved.");
    }
  };

  const addPage = async (): Promise<void> => {
    if (!project || !page) return;
    const pages = project.draftDocument.pages;
    const title = nextPageTitle(pages.map((candidate) => candidate.title));
    const slug = nextPageSlug(pages.map((candidate) => candidate.slug));
    const createdPage = {
      id: createClientId(),
      title,
      slug,
      metadata: { title, description: "" },
      canvas: structuredClone(page.canvas),
      ...(page.mobileCanvasOverride ? { mobileCanvasOverride: structuredClone(page.mobileCanvasOverride) } : {}),
      background: structuredClone(page.background),
      guides: structuredClone(page.guides),
      widgets: []
    };
    if (await save({ kind: "create-page", page: createdPage })) {
      if (pageIdRef.current === page.id) {
        setPageId(createdPage.id);
        setWidgetId(null);
        setSelectedWidgetIds([]);
      }
      setNotice("Blank page added.");
    }
  };

  const duplicatePage = async (sourcePageId: string): Promise<void> => {
    const source = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === sourcePageId);
    if (!source) return;
    const newPageId = createClientId();
    const newWidgetIds = Object.fromEntries(source.widgets.map((widget) => [widget.id, createClientId()]));
    if (await save({ kind: "duplicate-page", pageId: sourcePageId, newPageId, newWidgetIds })) {
      if (pageIdRef.current === sourcePageId) {
        setPageId(newPageId);
        setWidgetId(null);
        setSelectedWidgetIds([]);
      }
      setNotice("Page duplicated.");
    }
  };

  const deletePage = async (targetPageId: string): Promise<void> => {
    const pages = projectRef.current?.draftDocument.pages ?? [];
    if (pages.length <= 1) {
      setNotice("The last page cannot be deleted.");
      return;
    }
    const index = pages.findIndex((candidate) => candidate.id === targetPageId);
    if (index < 0) return;
    const replacement = pages[index + 1] ?? pages[index - 1];
    if (await save({ kind: "delete-page", pageId: targetPageId })) {
      if (pageIdRef.current === targetPageId) {
        setPageId(replacement!.id);
        setWidgetId(null);
        setSelectedWidgetIds([]);
      }
      discardPageDraft(targetPageId);
      setNotice("Page deleted.");
    }
  };

  const beginPageDrag = (targetPageId: string, event: ReactDragEvent<HTMLElement>): void => {
    if (busy) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", targetPageId);
    setDraggedPageId(targetPageId);
  };

  const finishPageDrop = async (targetPageId: string, event: ReactDragEvent<HTMLElement>): Promise<void> => {
    event.preventDefault();
    const sourcePageId = draggedPageId ?? event.dataTransfer.getData("text/plain");
    setDraggedPageId(null);
    if (!sourcePageId || sourcePageId === targetPageId) return;
    const currentPages = projectRef.current?.draftDocument.pages;
    if (!currentPages) return;
    const pageIds = moveIdRelativeToTarget(currentPages.map((candidate) => candidate.id), sourcePageId, targetPageId, "before");
    if (pageIds.length !== currentPages.length) return;
    if (await save({ kind: "reorder-pages", pageIds })) setNotice("Page order saved.");
  };

  const beginLayerDrag = (targetWidgetId: string, event: ReactPointerEvent<HTMLDivElement>): void => {
    if (busy || event.button !== 0 || (event.target instanceof Element && event.target.closest(".layer-panel-actions"))) return;
    const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page;
    const widgetIds = currentPage ? orderWidgetsForLayerPanel(currentPage.widgets, layout).map((candidate) => candidate.id) : [];
    if (!widgetIds.includes(targetWidgetId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const drag: LayerPointerDrag = {
      clientY: event.clientY,
      grabOffsetY: event.clientY - bounds.top,
      id: targetWidgetId,
      moved: false,
      offsetY: 0,
      pointerId: event.pointerId,
      startY: event.clientY
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    layerDragOrderRef.current = widgetIds;
    layerPointerDragRef.current = drag;
    setLayerDragOrder(widgetIds);
    setLayerPointerDrag(drag);
    setDraggedLayerId(targetWidgetId);
  };

  const previewLayerDrop = (sourceWidgetId: string, clientY: number): void => {
    const currentOrder = layerDragOrderRef.current;
    const layerList = layerListRef.current;
    if (!currentOrder || !layerList) return;
    const candidates = [...layerList.querySelectorAll<HTMLElement>(".layer-panel-row")]
      .flatMap((element) => {
        const widgetId = element.dataset.layerId;
        return widgetId && widgetId !== sourceWidgetId ? [{ element, widgetId }] : [];
      });
    if (candidates.length === 0) return;
    const target = candidates.find(({ element }) => {
      const bounds = element.getBoundingClientRect();
      return clientY >= bounds.top && clientY <= bounds.bottom;
    }) ?? (clientY < candidates[0]!.element.getBoundingClientRect().top
      ? candidates[0]!
      : clientY > candidates.at(-1)!.element.getBoundingClientRect().bottom
        ? candidates.at(-1)!
        : null);
    if (!target) return;

    const targetBounds = target.element.getBoundingClientRect();
    const position = clientY < targetBounds.top + targetBounds.height / 2 ? "before" : "after";
    const nextOrder = moveIdRelativeToTarget(currentOrder, sourceWidgetId, target.widgetId, position);
    if (sameIdOrder(nextOrder, currentOrder)) return;
    layerDragOrderRef.current = nextOrder;
    setLayerDragOrder(nextOrder);
  };

  const continueLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved || Math.abs(event.clientY - drag.startY) >= 4;
    if (!moved) return;
    event.preventDefault();
    const nextDrag = { ...drag, clientY: event.clientY, moved };
    layerPointerDragRef.current = nextDrag;
    setLayerPointerDrag(nextDrag);
    previewLayerDrop(drag.id, event.clientY);
  };

  const persistLayerDrag = async (widgetIds: readonly string[]): Promise<void> => {
    const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page;
    const persistedOrder = currentPage ? orderWidgetsForLayerPanel(currentPage.widgets, layout).map((candidate) => candidate.id) : [];
    if (!currentPage || widgetIds.length !== currentPage.widgets.length || sameIdOrder(widgetIds, persistedOrder)) {
      setLayerDragOrder(null);
      return;
    }

    const saved = await save({ kind: "reorder-widgets", pageId: currentPage.id, layout, widgetIds: [...widgetIds] });
    setLayerDragOrder(null);
    if (saved) {
      setNotice("Layer order saved.");
    }
  };

  const endLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const widgetIds = layerDragOrderRef.current ?? layerWidgets.map((candidate) => candidate.id);
    layerPointerDragRef.current = null;
    layerDragOrderRef.current = null;
    setLayerPointerDrag(null);
    setDraggedLayerId(null);
    if (!drag.moved) {
      setLayerDragOrder(null);
      return;
    }
    event.preventDefault();
    suppressLayerSelectRef.current = drag.id;
    window.setTimeout(() => {
      if (suppressLayerSelectRef.current === drag.id) suppressLayerSelectRef.current = null;
    }, 0);
    void persistLayerDrag(widgetIds);
  };

  const cancelLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    clearLayerDrag();
  };

  const selectLayer = (targetWidgetId: string): void => {
    if (suppressLayerSelectRef.current === targetWidgetId) {
      suppressLayerSelectRef.current = null;
      return;
    }
    selectWidget(targetWidgetId);
  };

  const setLayerVisibility = async (targetWidgetId: string, visible: boolean): Promise<void> => {
    if (!page) return;
    if (await save({ kind: "set-widget-visibility", pageId: page.id, widgetId: targetWidgetId, layout, visible })) {
      if (!visible && selectedWidgetIds.includes(targetWidgetId)) {
        const nextSelection = selectedWidgetIds.filter((candidateId) => candidateId !== targetWidgetId);
        setSelectedWidgetIds(nextSelection);
        setWidgetId(nextSelection.at(-1) ?? null);
        if (nextSelection.length === 0) setTextControl(null);
      }
      setNotice(visible ? "Layer shown." : "Layer hidden.");
    }
  };

  const setLayerLocked = async (targetWidgetId: string, locked: boolean): Promise<void> => {
    if (!page) return;
    if (await save({ kind: "set-widget-locked", pageId: page.id, widgetId: targetWidgetId, locked })) {
      setNotice(locked ? "Layer locked." : "Layer unlocked.");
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

  const saveGeometryPatches = async (commits: readonly {
    pageId: string;
    layout: LayoutName;
    widgetId: string;
    patch: GeometryPatch;
  }[]): Promise<boolean> => saveCommands(commits.map((commit) => ({ kind: "set-geometry", ...commit })));

  const deleteWidgets = async ({ pageId: targetPageId, widgetIds }: { pageId: string; widgetIds: readonly string[] }): Promise<boolean> => {
    const targetPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === targetPageId);
    if (!targetPage) return false;
    const existingIds = widgetIds.filter((widgetId) => targetPage.widgets.some((widget) => widget.id === widgetId));
    if (existingIds.length === 0) return true;
    const deleted = await saveCommands(existingIds.map((widgetId) => ({ kind: "delete-widget", pageId: targetPageId, widgetId })));
    if (deleted) setNotice(`${existingIds.length === 1 ? "Widget" : "Widgets"} deleted.`);
    return deleted;
  };

  const duplicateWidgets = async ({
    pageId: targetPageId,
    layout: targetLayout,
    geometries
  }: {
    pageId: string;
    layout: LayoutName;
    geometries: Readonly<Record<string, Geometry>>;
  }): Promise<readonly string[] | null> => {
    const currentProject = projectRef.current;
    const targetPage = currentProject?.draftDocument.pages.find((candidate) => candidate.id === targetPageId);
    if (!currentProject || !targetPage) return null;
    const sourceWidgets = targetPage.widgets.filter((widget) => geometries[widget.id] !== undefined);
    if (sourceWidgets.length === 0) return [];

    const resolvedTargetPage = resolvePageUnchecked(currentProject.draftDocument, targetPage.slug, targetLayout);
    const currentZIndex = Math.max(0, ...resolvedTargetPage.widgets.map((widget) => widget.geometry.zIndex));
    const copies = sourceWidgets.map((source, index) => {
      const copy = structuredClone(source);
      const zIndex = currentZIndex + index + 1;
      copy.id = `${source.type}-copy-${createClientId()}`;
      copy.name = `${source.name} copy`;
      copy.geometry.zIndex = zIndex;
      if (copy.layoutOverrides.mobile) copy.layoutOverrides.mobile.zIndex = zIndex;
      return { copy, geometry: geometries[source.id]! };
    });
    const commands: ProjectCommand[] = copies.flatMap(({ copy, geometry }) => [
      { kind: "create-widget", pageId: targetPageId, widget: copy },
      { kind: "set-geometry", pageId: targetPageId, widgetId: copy.id, layout: targetLayout, patch: { x: geometry.x, y: geometry.y } }
    ]);
    const duplicated = await saveCommands(commands);
    if (!duplicated) return null;
    setNotice(`${copies.length === 1 ? "Widget" : "Widgets"} duplicated.`);
    return copies.map(({ copy }) => copy.id);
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
    // Buttons are visually disabled by `busy`, but this synchronous guard is
    // the actual write boundary: two events can arrive before React paints the
    // disabled state. Each guide mutation must therefore use the latest draft.
    if (!page || writeInFlightRef.current || pendingDraftWritesRef.current > 0) return;
    void save({ kind: "set-page-guides", pageId: page.id, patch });
  };

  useEffect(() => {
    const handleGuideShortcut = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        busy ||
        writeInFlightRef.current ||
        pendingDraftWritesRef.current > 0 ||
        !identity ||
        !routeProjectId ||
        !project ||
        !page ||
        surfaceMode !== "canvas" ||
        isEditableKeyboardTarget(event.target)
      ) return;

      const visibleGuides = page.guides.showVertical || page.guides.showHorizontal;
      const patch = matchesLetterShortcut(event, "h")
        ? { showVertical: !visibleGuides, showHorizontal: !visibleGuides }
        : matchesLetterShortcut(event, "g")
          ? { showGrid: !page.guides.showGrid }
          : matchesLetterShortcut(event, "s")
            ? { snap: !page.guides.snap }
            : matchesLetterShortcut(event, "x")
              ? { showSizes: !page.guides.showSizes }
              : null;
      if (!patch) return;
      event.preventDefault();
      savePageGuides(patch);
    };

    window.addEventListener("keydown", handleGuideShortcut);
    return () => window.removeEventListener("keydown", handleGuideShortcut);
  }, [busy, identity, page, project, routeProjectId, savePageGuides, surfaceMode]);

  const saveProjectColorLibrary = (colorLibrary: ProjectColorLibrary): void => {
    void save({ kind: "set-project-color-library", colorLibrary });
  };

  const createWidget = async (type: NewWidgetType, pastedText?: string): Promise<string | null> => {
    if (!page || !resolvedPage || !project) return null;
    const widget = makeWidget({
      type,
      language: project.draftDocument.settings.language,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: Math.max(0, ...page.widgets.map((candidate) => candidate.geometry.zIndex)) + 1,
      ordinal: page.widgets.filter((candidate) => candidate.type === (type === "text" ? "text" : "shape")).length
    });
    if (type === "text" && pastedText !== undefined && widget.type === "text") {
      widget.content = { ...widget.content, text: pastedText, colorRanges: [] };
    }
    if (await save({ kind: "create-widget", pageId: page.id, widget })) {
      setWidgetId(widget.id);
      setSelectedWidgetIds([widget.id]);
      setRevealWidgetId(widget.id);
      setEditorPanel(type === "text" ? null : "inspector");
      setTextControl(null);
      setNotice(pastedText === undefined ? `${widget.name} added to the ${layout} layout.` : "Text pasted.");
      return widget.id;
    }
    return null;
  };

  const pasteTextAsWidget = async ({ pageId: targetPageId, text }: { pageId: string; text: string }): Promise<string | null> =>
    page?.id === targetPageId ? createWidget("text", text) : null;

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
      setSelectedWidgetIds([picture.id]);
      setRevealWidgetId(picture.id);
      setEditorPanel("inspector");
      setAssetTrayTarget(undefined);
      setNotice(`${picture.name} added to the ${layout} layout.`);
    }
  };

  const saveTextStyle = (patch: Omit<TextStylePatch, "type">): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-style" as const,
      pageId: page.id,
      widgetId: target.id,
      patch: { type: "text" as const, ...patch }
    })));
  };

  const saveShapeStyle = (patch: Omit<ShapeStylePatch, "type">): void => {
    if (!page || selectedShapeWidgets.length === 0) return;
    void saveCommands(selectedShapeWidgets.map((target) => ({
      kind: "set-widget-style" as const,
      pageId: page.id,
      widgetId: target.id,
      patch: { type: "shape" as const, ...patch }
    })));
  };

  const savePictureStyle = (patch: Omit<PictureStylePatch, "type">): void => {
    if (!page || selectedPictureWidgets.length === 0) return;
    void saveCommands(selectedPictureWidgets.map((target) => ({
      kind: "set-widget-style" as const,
      pageId: page.id,
      widgetId: target.id,
      patch: { type: "picture" as const, ...patch }
    })));
  };

  const savePictureContent = (patch: { assetVersionId?: string; alt?: string; decorative?: boolean }): void => {
    if (!page || selectedPictureWidgets.length !== 1 || !widget || widget.type !== "picture") return;
    void save({ kind: "set-picture-content", pageId: page.id, widgetId: widget.id, ...patch });
  };

  const saveInspectorGeometry = (property: EditableGeometryProperty, value: number): void => {
    if (!page || selectedWidgets.length !== 1 || !widget || !resolvedWidget || !Number.isFinite(value)) {
      setNotice("Geometry must be a finite number.");
      return;
    }
    if (value === resolvedWidget.geometry[property]) return;
    void saveGeometryPatch(page.id, layout, widget.id, { [property]: value });
  };

  const saveTextGeometry = (patch: GeometryPatch): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveGeometryPatches(selectedTextWidgets.map((target) => ({
      pageId: page.id,
      layout,
      widgetId: target.id,
      patch
    })));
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

  const previewLayout: LayoutName = previewDevice === "mobile" ? "mobile" : "desktop";
  const previewUrlFor = (candidate: ProjectDocument["pages"][number]): string =>
    `/api/preview/${project.id}/${candidate.slug}?layout=${previewLayout}&revision=${project.draftVersion}`;
  const previewPages = previewOptions.stackPages ? project.draftDocument.pages : [page];
  const setPreviewOption = (key: keyof PreviewOptions, value: boolean): void => {
    setPreviewOptions((current) => ({ ...current, [key]: value }));
  };
  const copyPreviewLink = async (): Promise<void> => {
    if (!project.publishedRevisionId || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(`${publicViewerOrigin}/p/${project.slug}`);
      setNotice("Published link copied.");
    } catch {
      setNotice("Could not copy the published link.");
    }
  };
  const togglePanel = (panel: Exclude<EditorPanel, null>): void => setEditorPanel((current) => current === panel ? null : panel);
  const selectWidgetIds = (candidateIds: readonly string[]): void => {
    // Gesture completion can immediately follow a draft write (for example,
    // Alt-drag creates copies and then selects them). Read the synchronously
    // refreshed project ref rather than the render snapshot, which can still
    // precede React's state update at that exact moment.
    const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page;
    const validIds = [...new Set(candidateIds)].filter((candidateId) => currentPage?.widgets.some((candidate) => candidate.id === candidateId));
    const selectedWidgetId = validIds.at(-1) ?? null;
    setSelectedWidgetIds(validIds);
    setWidgetId(selectedWidgetId);
    const selected = validIds.flatMap((candidateId) => {
      const candidate = currentPage?.widgets.find((widget) => widget.id === candidateId);
      return candidate ? [candidate] : [];
    });
    const type = selected.length === validIds.length ? selectedWidgetType(selected) : null;
    if (type === "text") {
      // Layers is a selection-aware utility panel. Keep it open when an
      // author selects on Canvas so every selected row can stay visible and
      // highlighted; ordinary Text selection still clears other panels.
      setEditorPanel((current) => current === "layers" ? current : null);
      // Canvas movement and resize gestures reselect their target on pointer-down.
      // Keep the active text popover for the same target: it is a continuation
      // of that text edit, not an outside click. Selecting another text still
      // starts a fresh contextual editing session.
      if (selectedWidgetId !== widgetId) setTextControl(null);
      return;
    }
    setTextControl(null);
    if (type && selectedWidgetId) setEditorPanel((current) => current === "layers" ? current : "inspector");
    else setEditorPanel((current) => current === "inspector" ? null : current);
  };
  const selectWidget = (selectedWidgetId: string | null): void => selectWidgetIds(selectedWidgetId ? [selectedWidgetId] : []);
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
    <main className={`editor-shell${surfaceMode === "preview" ? " is-preview-mode" : ""}`}>
      <div className="editor-visually-hidden">
        <span className="draft-state">{busy ? "Saving…" : `Draft v${project.draftVersion}`}</span>
        <p role="status">{notice}</p>
      </div>

      <section aria-label="Shared renderer canvas" className="canvas-column editor-canvas-column">
        {surfaceMode === "canvas" && (assetTrayTarget !== undefined || backgroundAssetMode !== null) && (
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
              onCommit={saveGeometryPatches}
              onDelete={deleteWidgets}
              onDuplicate={duplicateWidgets}
              onPasteText={pasteTextAsWidget}
              onLayoutCommit={({ pageId: targetPageId, layout: targetLayout, minHeight }) =>
                savePageLayout(targetPageId, targetLayout, { minHeight })
              }
              onTextCommit={({ pageId: targetPageId, widgetId: targetWidgetId, text, colorRanges }) =>
                save({ kind: "set-text", pageId: targetPageId, widgetId: targetWidgetId, text, colorRanges })
              }
              onSelectionChange={selectWidgetIds}
              page={resolvedPage}
              revealWidgetId={revealWidgetId}
              selectedWidgetIds={selectedWidgetIds}
              videoUrlFor={privateVideoUrl}
              zoom={1}
            />
          ) : (
            <div aria-label="Published-page preview" className={`preview-surface is-${previewDevice}${previewOptions.stackPages ? " is-stacked" : ""}`}>
              {previewPages.map((candidate) => (
                <iframe
                  key={`${candidate.id}-${previewUrlFor(candidate)}`}
                  src={previewUrlFor(candidate)}
                  title={candidate.id === page.id ? "Shared Viewer preview" : `Shared Viewer preview: ${candidate.title}`}
                />
              ))}
            </div>
          )}
        </section>
      </section>

      <button aria-label="Back to projects" className="editor-home-button" onClick={navigateHome} type="button">S<EditorControlTip label="Projects" /></button>

      <nav aria-label="Editor panels" className="editor-dock editor-dock-left">
        <button aria-label="Pages" aria-pressed={editorPanel === "pages"} onClick={() => togglePanel("pages")} type="button"><EditorDockIcon name="pages" pageCount={project.draftDocument.pages.length} /><EditorControlTip label="Pages (M)" /></button>
        <button aria-label="Devices" aria-pressed={editorPanel === "devices"} onClick={() => togglePanel("devices")} type="button"><EditorDockIcon name="devices" /><EditorControlTip label="Devices (D)" /></button>
        <button aria-label="Layers" aria-pressed={editorPanel === "layers"} onClick={() => togglePanel("layers")} type="button"><EditorDockIcon name="layers" /><EditorControlTip label="Layers (Q)" /></button>
        <button aria-label="Widgets" aria-pressed={editorPanel === "widgets"} onClick={() => togglePanel("widgets")} type="button"><EditorDockIcon name="widgets" /><EditorControlTip label="Add widget (W)" /></button>
      </nav>

      <nav aria-label="Canvas tools" className="editor-dock editor-dock-right">
        <button aria-label="Guides" aria-pressed={editorPanel === "guides"} onClick={() => { setSurfaceMode("canvas"); togglePanel("guides"); }} type="button"><EditorUtilityDockIcon name="guides" /><EditorControlTip label="Grid and Layout" /></button>
        <button aria-label="Project settings" aria-pressed={editorPanel === "settings"} onClick={() => togglePanel("settings")} type="button"><EditorUtilityDockIcon name="settings" /><EditorControlTip label="Project settings" /></button>
      </nav>
      <button
        aria-label="Preview"
        aria-pressed={false}
        className="editor-preview-button"
        disabled={busy}
        onClick={enterPreview}
        type="button"
      ><EditorPreviewIcon /><EditorControlTip label="Preview (P)" /></button>

      {editorPanel === "pages" && (
        <aside aria-label="Pages" className="editor-floating-panel editor-panel-left panel-origin-pages pages-panel">
          <header className="pages-panel-heading">
            <h2>Pages</h2>
            <span aria-hidden="true" className="pages-panel-heading-tools"><i>←</i><i>→</i><b>■</b><b>▪</b></span>
          </header>
          <div className="page-panel-list">
            {project.draftDocument.pages.map((candidate, index) => {
              const selected = candidate.id === page.id;
              const draft = pageDrafts[candidate.id] ?? { title: candidate.title, slug: candidate.slug };
              return <article
                aria-label={`Page ${index + 1}: ${candidate.title}`}
                aria-roledescription="Draggable page"
                className={`page-panel-card${selected ? " is-selected" : ""}${draggedPageId === candidate.id ? " is-dragging" : ""}`}
                draggable={!busy}
                key={candidate.id}
                onDragEnd={() => setDraggedPageId(null)}
                onDragOver={(event) => event.preventDefault()}
                onDragStart={(event) => beginPageDrag(candidate.id, event)}
                onDrop={(event) => void finishPageDrop(candidate.id, event)}
              >
                <button
                  aria-label={`Open ${candidate.title}`}
                  aria-pressed={selected}
                  className="page-panel-thumbnail"
                  onClick={() => { setPageId(candidate.id); setWidgetId(null); setSelectedWidgetIds([]); }}
                  style={{ background: pageBackgroundColor(candidate.background, candidate.canvas.background) }}
                  type="button"
                >
                  <span>{index + 1}</span>
                </button>
                {selected && <div className="page-panel-actions">
                  <button aria-label="Duplicate page" disabled={busy} onClick={() => void duplicatePage(candidate.id)} type="button"><span className="page-duplicate-icon" /></button>
                  <button aria-label="Delete page" disabled={busy || project.draftDocument.pages.length === 1} onClick={() => void deletePage(candidate.id)} type="button">×</button>
                </div>}
                <div className="page-panel-fields">
                  <label>
                    <span>{index + 1}. <em>Page title</em></span>
                    <input
                      aria-label={`Page title for page ${index + 1}`}
                      disabled={busy}
                      onBlur={(event) => {
                        if (event.relatedTarget instanceof HTMLInputElement && event.currentTarget.closest(".page-panel-fields")?.contains(event.relatedTarget)) return;
                        void savePageDetails(candidate.id);
                      }}
                      onChange={(event) => changePageDraft(candidate.id, { title: event.currentTarget.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") { discardPageDraft(candidate.id); event.currentTarget.blur(); }
                      }}
                      value={draft.title}
                    />
                  </label>
                  <label className="page-panel-url-field">
                    <span>/</span>
                    <input
                      aria-label={`Custom URL for page ${index + 1}`}
                      disabled={busy}
                      onBlur={(event) => {
                        if (event.relatedTarget instanceof HTMLInputElement && event.currentTarget.closest(".page-panel-fields")?.contains(event.relatedTarget)) return;
                        void savePageDetails(candidate.id);
                      }}
                      onChange={(event) => changePageDraft(candidate.id, { slug: event.currentTarget.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") { discardPageDraft(candidate.id); event.currentTarget.blur(); }
                      }}
                      value={draft.slug}
                    />
                  </label>
                </div>
              </article>;
            })}
          </div>
          <footer className="page-panel-footer">
            <button aria-label="Add page" disabled={busy} onClick={() => void addPage()} type="button">+</button>
            <p>Drag pages to reorder</p>
          </footer>
        </aside>
      )}

      {editorPanel === "devices" && (
        <aside aria-label="Devices" className="editor-floating-panel editor-panel-left panel-origin-devices devices-panel">
          <header><h2>Devices</h2><span>D</span></header>
          <button aria-label="Desktop" aria-pressed={layout === "desktop"} onClick={() => setLayout("desktop")} type="button"><small>{page.canvas.width}</small><span>▱</span><strong>Primary</strong></button>
          <button aria-label="Mobile" aria-pressed={layout === "mobile"} onClick={() => setLayout("mobile")} type="button"><small>{page.mobileCanvasOverride?.width ?? 390}</small><span>▯</span><strong>Mobile</strong></button>
          <p>Each device keeps sparse geometry overrides while sharing content.</p>
        </aside>
      )}

      {editorPanel === "layers" && (
        <aside aria-label="Layers" className="editor-floating-panel editor-panel-left is-dark panel-origin-layers layers-panel">
          <header><h2>Layers</h2><span>•••</span></header>
          <div className="layer-panel-list">
            <div className="layer-panel-widget-list" ref={layerListRef}>
              {layerWidgets.map((candidate) => {
                const label = layerLabelFor(candidate);
                const visible = resolveWidget(candidate, layout).visible;
                const locked = candidate.locked === true;
                const selected = selectedWidgetIds.includes(candidate.id);
                return (
                  <div
                    aria-roledescription="Draggable layer"
                    className={`layer-panel-row${draggedLayerId === candidate.id ? " is-dragging" : ""}${visible ? "" : " is-hidden"}${selected ? " is-selected" : ""}`}
                    data-layer-id={candidate.id}
                    key={candidate.id}
                    onPointerCancel={cancelLayerDrag}
                    onPointerDown={(event) => beginLayerDrag(candidate.id, event)}
                    onPointerMove={continueLayerDrag}
                    onPointerUp={endLayerDrag}
                    style={draggedLayerId === candidate.id && layerPointerDrag
                      ? { transform: `translateY(${layerPointerDrag.offsetY}px)` }
                      : undefined}
                  >
                    <button
                      aria-label={`Layer: ${label}`}
                      aria-pressed={selected}
                      className="layer-panel-select"
                      onClick={() => selectLayer(candidate.id)}
                      type="button"
                    >
                      <WidgetTypeIcon className="layer-icon" kind={widgetIconKind(candidate)} />
                      <strong title={label}>{label}</strong>
                    </button>
                    <div aria-label={`Layer controls for ${label}`} className="layer-panel-actions">
                      <button
                        aria-label={`${visible ? "Hide" : "Show"} ${label}`}
                        aria-pressed={visible}
                        className="layer-panel-action layer-visibility-action"
                        disabled={busy}
                        onClick={() => void setLayerVisibility(candidate.id, !visible)}
                        type="button"
                      ><LayerVisibilityIcon visible={visible} /></button>
                      <button
                        aria-label={`${locked ? "Unlock" : "Lock"} ${label}`}
                        aria-pressed={locked}
                        className="layer-panel-action layer-lock-action"
                        disabled={busy}
                        onClick={() => void setLayerLocked(candidate.id, !locked)}
                        type="button"
                      ><LayerLockIcon locked={locked} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button aria-label="Background" className="background-layer-row" onClick={() => setEditorPanel("background")} type="button">
              <span aria-hidden="true" className="layer-icon is-background" style={backgroundColorStyle} />
              <strong>Background</strong>
            </button>
          </div>
        </aside>
      )}

      {editorPanel === "background" && (
        <aside aria-label="Page background" className="editor-floating-panel editor-panel-left is-dark panel-origin-layers background-panel">
          <div className="background-picker-body">
            {activeBackgroundTab === "color" && <ColorPicker
              busy={busy}
              color={persistedBackgroundColor}
              colorLibrary={project.draftDocument.settings.colorLibrary}
              onCancel={() => previewPageBackground(null)}
              onChange={(color) => savePageBackground(backgroundWithColor(color))}
              onPreview={(color) => previewPageBackground(backgroundWithColor(color))}
              onSaveColorLibrary={saveProjectColorLibrary}
              subject="page"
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
        <aside aria-label="Widgets" className="editor-floating-panel editor-panel-left is-dark panel-origin-widgets widgets-panel">
          <header><h2>Widgets</h2></header>
          <div className="widget-palette">
            <button aria-label="Text" disabled={busy} onClick={() => void createWidget("text")} type="button"><WidgetTypeIcon className="widget-symbol" kind="text" /><strong>Text</strong></button>
            <button aria-label="Picture" disabled={busy} onClick={() => void openAssetTray(null)} type="button"><WidgetTypeIcon className="widget-symbol" kind="picture" /><strong>Picture</strong></button>
            <button aria-label="Rectangle" disabled={busy} onClick={() => void createWidget("rectangle")} type="button"><WidgetTypeIcon className="widget-symbol" kind="rectangle" /><strong>Rectangle</strong></button>
            <button aria-label="Ellipse" disabled={busy} onClick={() => void createWidget("ellipse")} type="button"><WidgetTypeIcon className="widget-symbol" kind="ellipse" /><strong>Ellipse</strong></button>
            <button aria-label="Video" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">▶</span><strong>Video</strong></button>
            <button aria-label="Button" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">↗</span><strong>Button</strong></button>
          </div>
          <h3>Presets</h3>
          <p>Reusable presets arrive with the richer styling milestone.</p>
        </aside>
      )}

      {editorPanel === "settings" && (
        <aside aria-label="Project settings" className="editor-floating-panel editor-panel-right panel-origin-settings project-settings-panel">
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

      {editorPanel === "inspector" && compatibleSelectedWidgetType !== "text" && widget?.type !== "text" && (
        <aside aria-label="Widget properties" className="editor-floating-panel editor-panel-right panel-origin-inspector inspector-panel">
          <header><h2>{selectedWidgets.length > 1 ? `${selectedWidgets.length} ${widget?.type ?? "widget"}s` : widget?.name ?? "Properties"}</h2><span>{layout}</span></header>
          {widget && resolvedWidget ? (
            <section className="property-group">
              {widget.type === "shape" && <ShapeInspector busy={busy} onSaveStyle={saveShapeStyle} widget={widget} />}
              {widget.type === "picture" && (
                <PictureInspector
                  batch={selectedPictureWidgets.length > 1}
                  busy={busy}
                  draftVersion={project.draftVersion}
                  onChooseImage={() => void openAssetTray(widget.id)}
                  onSaveContent={savePictureContent}
                  onSaveStyle={savePictureStyle}
                  widget={widget}
                />
              )}
              {selectedWidgets.length === 1 && <>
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
              </>}
            </section>
          ) : <p className="no-selection">Select a widget on the canvas or in Layers to edit it.</p>}
        </aside>
      )}

      {surfaceMode === "canvas" && compatibleSelectedWidgetType === "text" && widget?.type === "text" && resolvedWidget && (
        <TextContextControls
          activeControl={textControl}
          busy={busy}
          colorLibrary={project.draftDocument.settings.colorLibrary}
          draftVersion={project.draftVersion}
          onControlChange={setTextControl}
          onSaveGeometry={saveTextGeometry}
          onSaveColorLibrary={saveProjectColorLibrary}
          onSaveStyle={saveTextStyle}
          onSaveTextColorRanges={(colorRanges) => void save({ kind: "set-text", pageId: page.id, widgetId: widget.id, text: widget.content.text, colorRanges })}
          selectionCount={selectedTextWidgets.length}
          flipX={resolvedWidget.geometry.flipX ?? false}
          flipY={resolvedWidget.geometry.flipY ?? false}
          rotation={resolvedWidget.geometry.rotation}
          widget={widget}
        />
      )}

      {surfaceMode === "preview" && (
        <PreviewControls
          busy={busy}
          canShare={Boolean(project.publishedRevisionId)}
          device={previewDevice}
          onCopyLink={() => void copyPreviewLink()}
          onDeviceChange={setPreviewDevice}
          onEdit={exitPreview}
          onPanelChange={setPreviewPanel}
          onPublish={() => void publish()}
          onToggleOption={setPreviewOption}
          options={previewOptions}
          panel={previewPanel}
        />
      )}
    </main>
  );
};

const PreviewControls = ({
  busy,
  canShare,
  device,
  onCopyLink,
  onDeviceChange,
  onEdit,
  onPanelChange,
  onPublish,
  onToggleOption,
  options,
  panel
}: {
  busy: boolean;
  canShare: boolean;
  device: PreviewDevice;
  onCopyLink: () => void;
  onDeviceChange: (device: PreviewDevice) => void;
  onEdit: () => void;
  onPanelChange: (panel: PreviewPanel) => void;
  onPublish: () => void;
  onToggleOption: (key: keyof PreviewOptions, value: boolean) => void;
  options: PreviewOptions;
  panel: PreviewPanel;
}) => <>
  <nav aria-label="Preview controls" className={`preview-controls${options.buttonsOnTop ? " is-on-top" : ""}`}>
    <button aria-label="Publish preview" className="preview-publish-button" disabled={busy} onClick={onPublish} type="button">Publish<EditorControlTip label="Publish" /></button>
    <button
      aria-label="Preview settings"
      aria-pressed={panel === "settings"}
      className="preview-round-button"
      onClick={() => onPanelChange(panel === "settings" ? null : "settings")}
      type="button"
    ><PreviewSettingsIcon /><EditorControlTip label="Viewer settings" /></button>
    <button
      aria-label="Share and submit"
      aria-pressed={panel === "share"}
      className="preview-round-button"
      onClick={() => onPanelChange(panel === "share" ? null : "share")}
      type="button"
    ><PreviewShareIcon /><EditorControlTip label="Share & Submit" /></button>
    <button aria-label="Edit project" className="preview-round-button" onClick={onEdit} type="button"><PreviewEditIcon /><EditorControlTip label="Edit (P)" /></button>
  </nav>

  {panel === "settings" && <aside aria-label="Preview settings" className={`preview-floating-panel preview-settings-panel${options.buttonsOnTop ? " is-controls-on-top" : ""}`}>
    <header><h2>Desktop</h2></header>
    <button
      aria-pressed={options.stackPages}
      className="preview-stack-button"
      onClick={() => onToggleOption("stackPages", !options.stackPages)}
      type="button"
    >Stack all pages vertically</button>
    <button
      aria-label="Navigation arrows"
      aria-pressed={options.navigationArrows}
      className="preview-navigation-button"
      onClick={() => onToggleOption("navigationArrows", !options.navigationArrows)}
      type="button"
    ><span>Navigation<br />arrows</span></button>
    <div className="preview-toggle-list">
      <PreviewToggle checked={options.projectMenu} label="Project menu" onChange={(checked) => onToggleOption("projectMenu", checked)} />
      <PreviewToggle checked={options.shareButton} label="Share button" onChange={(checked) => onToggleOption("shareButton", checked)} />
      <PreviewToggle checked={options.pageCounter} label="Page counter" onChange={(checked) => onToggleOption("pageCounter", checked)} />
      <PreviewToggle checked={options.buttonsOnTop} label="Buttons on top" onChange={(checked) => onToggleOption("buttonsOnTop", checked)} />
      <PreviewToggle checked={options.readymagBranding} label="SteadyMag branding" onChange={(checked) => onToggleOption("readymagBranding", checked)} variant="brand" />
      <span aria-hidden="true" className="preview-settings-divider" />
      <PreviewToggle checked={options.customCursor} label="Use custom cursor" onChange={(checked) => onToggleOption("customCursor", checked)} />
      <PreviewToggle checked={options.progressiveImages} label="Progressive images" onChange={(checked) => onToggleOption("progressiveImages", checked)} />
    </div>
    <footer aria-label="Preview device" className="preview-device-tabs">
      <button aria-pressed={device === "desktop"} onClick={() => onDeviceChange("desktop")} type="button">Desktop</button>
      <button aria-pressed={device === "tablet"} onClick={() => onDeviceChange("tablet")} type="button">Tablet</button>
      <button aria-pressed={device === "mobile"} onClick={() => onDeviceChange("mobile")} type="button">Mobile</button>
    </footer>
  </aside>}

  {panel === "share" && <aside aria-label="Share and submit" className={`preview-floating-panel preview-share-panel${options.buttonsOnTop ? " is-controls-on-top" : ""}`}>
    <header><h2>Share &amp; Submit</h2></header>
    <p>To share your project or submit to Examples, it has to be published.</p>
    <button disabled={!canShare} onClick={onCopyLink} type="button">Copy Link</button>
    <button disabled type="button">Examples</button>
    <div aria-hidden="true" className="preview-share-divider" />
    <h2>Export</h2>
  </aside>}
</>;

const PreviewToggle = ({
  checked,
  label,
  onChange,
  variant
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  variant?: "brand";
}) => <div className={`preview-toggle${variant ? ` is-${variant}` : ""}`}>
  <span>{label}</span>
  <button aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} role="switch" type="button"><i /></button>
</div>;

/** Shared Readymag-style color control for page, text, and future widget colors. */
const ColorPicker = ({
  busy,
  color,
  colorLibrary: persistedColorLibrary,
  onCancel,
  onChange,
  onPreview,
  onSaveColorLibrary,
  subject
}: {
  busy: boolean;
  color: string;
  colorLibrary: ProjectColorLibrary;
  onCancel: () => void;
  onChange: (color: string) => void;
  onPreview: (color: string) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  subject: "page" | "text";
}) => {
  const dragModeRef = useRef<"surface" | "hue" | null>(null);
  const hexEditingRef = useRef(false);
  const draggedColorSlotRef = useRef<number | null>(null);
  const pickerRef = useRef(colorPickerPosition(color));
  const [picker, setPicker] = useState(pickerRef.current);
  const [hexValue, setHexValue] = useState(hexValueForColor(color));
  const [colorLibrary, setColorLibrary] = useState<ProjectColorLibrary>(() => [...persistedColorLibrary]);
  const [isColorLibraryOpen, setColorLibraryOpen] = useState(false);
  const [selectedColorSlot, setSelectedColorSlot] = useState<number | null>(null);

  useEffect(() => {
    if (dragModeRef.current) return;
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    setPicker(next);
    if (!hexEditingRef.current) setHexValue(hexValueForColor(color));
  }, [color]);

  useEffect(() => {
    setColorLibrary([...persistedColorLibrary]);
  }, [persistedColorLibrary]);

  const persistColorLibrary = (next: ProjectColorLibrary): void => {
    setColorLibrary([...next]);
    onSaveColorLibrary(next);
  };

  const setPickerValue = (next: { hue: number; saturation: number; value: number }): void => {
    pickerRef.current = next;
    setPicker(next);
    const nextColor = colorFromHsv(next);
    if (!hexEditingRef.current) setHexValue(hexValueForColor(nextColor));
    onPreview(nextColor);
  };

  const resetHexInput = (): void => {
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    setPicker(next);
    setHexValue(hexValueForColor(color));
    onCancel();
  };

  const finishHexEdit = (): void => {
    if (!hexEditingRef.current) return;
    hexEditingRef.current = false;
    const nextColor = colorFromHexInput(hexValue);
    if (!nextColor) {
      resetHexInput();
      return;
    }

    const next = colorPickerPosition(nextColor);
    pickerRef.current = next;
    setPicker(next);
    setHexValue(hexValueForColor(nextColor));
    if (nextColor.toLowerCase() !== color.toLowerCase()) onChange(nextColor);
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

  const savePickerColor = (): void => {
    const nextColor = colorFromHsv(pickerRef.current).toLowerCase();
    const existingSlot = colorLibrary.findIndex((candidate) => candidate === nextColor);
    if (existingSlot >= 0) {
      setColorLibraryOpen(true);
      return;
    }
    const emptySlot = [...projectColorLibrarySmallSlots, ...projectColorLibraryLargeSlots]
      .find((slot) => colorLibrary[slot] === null);
    if (emptySlot === undefined) return;
    const nextLibrary = [...colorLibrary];
    nextLibrary[emptySlot] = nextColor;
    persistColorLibrary(nextLibrary);
    setColorLibraryOpen(true);
  };

  const applyLibraryColor = (slot: number): void => {
    const nextColor = colorLibrary[slot];
    if (!nextColor) return;
    const next = colorPickerPosition(nextColor);
    pickerRef.current = next;
    setPicker(next);
    setHexValue(hexValueForColor(nextColor));
    setSelectedColorSlot(slot);
    onPreview(nextColor);
    if (nextColor.toLowerCase() !== color.toLowerCase()) onChange(nextColor);
  };

  const removeSelectedLibraryColor = (): void => {
    if (selectedColorSlot === null || colorLibrary[selectedColorSlot] === null) return;
    const nextLibrary = [...colorLibrary];
    nextLibrary[selectedColorSlot] = null;
    persistColorLibrary(nextLibrary);
    setSelectedColorSlot(null);
    if (nextLibrary.every((candidate) => candidate === null)) setColorLibraryOpen(false);
  };

  const beginColorLibraryDrag = (slot: number, event: ReactDragEvent<HTMLButtonElement>): void => {
    if (busy || colorLibrary[slot] === null) return;
    draggedColorSlotRef.current = slot;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(slot));
  };

  const finishColorLibraryDrop = (slot: number, event: ReactDragEvent<HTMLElement>): void => {
    event.preventDefault();
    const sourceSlot = draggedColorSlotRef.current;
    draggedColorSlotRef.current = null;
    if (busy || sourceSlot === null || sourceSlot === slot || colorLibrary[sourceSlot] === null) return;
    const nextLibrary = [...colorLibrary];
    [nextLibrary[sourceSlot], nextLibrary[slot]] = [nextLibrary[slot]!, nextLibrary[sourceSlot]!];
    persistColorLibrary(nextLibrary);
    setSelectedColorSlot((current) => current === sourceSlot ? slot : current === slot ? sourceSlot : current);
  };

  const colorLibrarySlot = (slot: number, size: "large" | "small") => {
    const savedColor = colorLibrary[slot];
    if (!savedColor) return <span
      aria-hidden="true"
      className={`background-color-library-slot is-${size}`}
      key={slot}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => finishColorLibraryDrop(slot, event)}
    />;
    return <button
      aria-label={`Apply saved color ${savedColor.toUpperCase()}`}
      className={`background-color-library-slot is-${size}${selectedColorSlot === slot ? " is-selected" : ""}`}
      draggable={!busy}
      key={slot}
      onClick={() => applyLibraryColor(slot)}
      onDragEnd={() => { draggedColorSlotRef.current = null; }}
      onDragOver={(event) => event.preventDefault()}
      onDragStart={(event) => beginColorLibraryDrag(slot, event)}
      onDrop={(event) => finishColorLibraryDrop(slot, event)}
      style={{ "--library-color": savedColor } as CSSProperties}
      type="button"
    />;
  };

  const pickerColor = colorFromHsv(picker);
  const pickerStyle = {
    "--background-color": pickerColor,
    "--background-color-hue": `${picker.hue}deg`,
    "--background-color-hue-x": `${picker.hue / 3.6}%`,
    "--background-color-x": `${picker.saturation}%`,
    "--background-color-y": `${100 - picker.value}%`
  } as CSSProperties;

  const hasSavedColors = colorLibrary.some((candidate) => candidate !== null);
  const hasSelectedLibraryColor = selectedColorSlot !== null && colorLibrary[selectedColorSlot] !== null;

  return <section className="background-color-picker" style={pickerStyle}>
    {isColorLibraryOpen && hasSavedColors && <section aria-label="Project color library" className="background-color-library">
      <div className="background-color-library-large-slots">
        {projectColorLibraryLargeSlots.map((slot) => colorLibrarySlot(slot, "large"))}
      </div>
      <div className="background-color-library-small-slots">
        {projectColorLibrarySmallSlots.map((slot) => colorLibrarySlot(slot, "small"))}
      </div>
      <div className="background-color-library-scope"><strong>Project</strong><span>Global</span></div>
    </section>}
    <button
      aria-label={`Choose ${subject} color`}
      className="background-color-surface"
      disabled={busy}
      onPointerCancel={cancelDrag}
      onPointerDown={(event) => beginDrag("surface", event)}
      onPointerMove={(event) => continueDrag("surface", event)}
      onPointerUp={(event) => finishDrag("surface", event)}
      type="button"
    />
    <div className="background-color-meta">
      {hasSavedColors ? <button
        aria-expanded={isColorLibraryOpen}
        aria-label="Open project color library"
        className="background-color-library-toggle"
        disabled={busy}
        onClick={() => setColorLibraryOpen((current) => !current)}
        type="button"
      ><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></button>
        : <span aria-hidden="true" className="background-color-swatch" />}
      <input
        aria-label={`${subject === "page" ? "Page" : "Text"} color value`}
        autoCapitalize="characters"
        className="background-color-hex"
        disabled={busy}
        inputMode="text"
        maxLength={7}
        onBlur={finishHexEdit}
        onChange={(event) => {
          const nextValue = event.currentTarget.value.replace(/\s/g, "").toUpperCase();
          setHexValue(nextValue);
          const nextColor = colorFromHexInput(nextValue);
          if (!nextColor) return;
          const nextPicker = colorPickerPosition(nextColor);
          pickerRef.current = nextPicker;
          setPicker(nextPicker);
          onPreview(nextColor);
        }}
        onFocus={(event) => {
          hexEditingRef.current = true;
          event.currentTarget.select();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finishHexEdit();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            hexEditingRef.current = false;
            resetHexInput();
            event.currentTarget.blur();
          }
        }}
        pattern="#[0-9A-Fa-f]{6}|[0-9A-Fa-f]{6}"
        spellCheck={false}
        type="text"
        value={hexValue}
      />
      {hasSelectedLibraryColor ? <button aria-label="Remove selected project color" className="background-color-delete" disabled={busy} onClick={removeSelectedLibraryColor} type="button" />
        : <button aria-label="Save color to project library" className="background-color-add" disabled={busy || colorLibrary.every((candidate) => candidate !== null) && !colorLibrary.includes(pickerColor.toLowerCase())} onClick={savePickerColor} type="button">+</button>}
    </div>
    <button
      aria-label={`Choose ${subject} hue`}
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
}) => {
  const [tab, setTab] = useState<"guides" | "grid">("guides");
  const guidesVisible = guides.showVertical || guides.showHorizontal;

  const saveGuideNumber = (
    rawValue: string,
    fallback: number,
    patch: (value: number) => Partial<PageGuides>,
    minimum: number,
    maximum: number,
    integer = false
  ): void => saveFiniteStyle(rawValue, fallback, (value) => {
    const bounded = Math.min(maximum, Math.max(minimum, integer ? Math.round(value) : value));
    onGuidesChange(patch(bounded));
  });

  return <aside aria-label="Guides" className="editor-floating-panel editor-panel-right panel-origin-guides guides-panel">
    <header className="guides-panel-header">
      <div aria-label="Guides and grid tabs" className="guides-panel-tabs" role="tablist">
        <button aria-selected={tab === "guides"} onClick={() => setTab("guides")} role="tab" type="button">Guides</button>
        <button aria-selected={tab === "grid"} onClick={() => setTab("grid")} role="tab" type="button">Grid</button>
      </div>
      <span aria-hidden="true" className="guides-panel-menu">• <i /> <i /></span>
    </header>

    <section className="guides-scale-section">
      <label className="guide-scale-toggle">
        <span>Scale layout</span>
        <input aria-label="Scale layout" checked={guides.scaleLayout} disabled={busy} onChange={(event) => onGuidesChange({ scaleLayout: event.currentTarget.checked })} type="checkbox" />
        <i aria-hidden="true" />
      </label>
      <label className={`guide-line-field${guides.scaleLayout ? "" : " is-disabled"}`}>
        <span>Limit scale at</span>
        <input aria-label="Limit scale at" defaultValue={guides.scaleLimit} disabled={busy || !guides.scaleLayout} key={`scale-limit-${draftVersion}`} max={20_000} min={240} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.scaleLimit, (scaleLimit) => ({ scaleLimit }), 240, 20_000)} type="number" />
      </label>
      <label className="guide-line-field guide-width-centered-field">
        <span>Width centered</span>
        <input aria-label="Width centered" defaultValue={width} disabled={busy} key={`${layout}-${draftVersion}-width`} min={240} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, width, (value) => onLayoutChange({ width: Math.max(240, value) }))} type="number" />
      </label>
    </section>

    {tab === "guides" ? <section aria-label="Guide settings" className="guide-settings guide-settings-guides">
      <label className="guide-primary-number">
        <span aria-hidden="true" className="guide-columns-mark" />
        <input aria-label="Guide columns" defaultValue={guides.columns} disabled={busy} key={`columns-${draftVersion}`} max={24} min={1} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.columns, (columns) => ({ columns }), 1, 24, true)} type="number" />
      </label>
      <div className="guide-secondary-numbers">
        <label><span>Gutter</span><i aria-hidden="true" className="guide-gutter-mark" /><input aria-label="Guide gutter" defaultValue={guides.gutter} disabled={busy} key={`gutter-${draftVersion}`} max={200} min={0} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.gutter, (gutter) => ({ gutter }), 0, 200)} type="number" /></label>
        <label><span>Margin</span><i aria-hidden="true" className="guide-margin-mark" /><input aria-label="Guide margin" defaultValue={guides.margin} disabled={busy} key={`margin-${draftVersion}`} max={1000} min={0} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.margin, (margin) => ({ margin }), 0, 1_000)} type="number" /></label>
        <label><span>Row step</span><i aria-hidden="true" className="guide-row-mark" /><input aria-label="Horizontal guide row step" defaultValue={guides.horizontalStep} disabled={busy} key={`step-${draftVersion}`} max={500} min={4} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.horizontalStep, (horizontalStep) => ({ horizontalStep }), 4, 500)} type="number" /></label>
      </div>
      <div className="guide-axis-toggles">
        <button aria-pressed={guides.showVertical} disabled={busy} onClick={() => onGuidesChange({ showVertical: !guides.showVertical })} type="button">Vertical</button>
        <button aria-pressed={guides.showHorizontal} disabled={busy} onClick={() => onGuidesChange({ showHorizontal: !guides.showHorizontal })} type="button">Horizontal</button>
      </div>
    </section> : <section aria-label="Grid settings" className="guide-settings guide-settings-grid">
      <label className="guide-grid-number">
        <span aria-hidden="true" className="guide-grid-columns-mark" />
        <input aria-label="Grid columns" defaultValue={guides.gridColumns} disabled={busy} key={`grid-columns-${draftVersion}`} max={96} min={1} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.gridColumns, (gridColumns) => ({ gridColumns }), 1, 96, true)} type="number" />
      </label>
      <label className="guide-grid-number">
        <span aria-hidden="true" className="guide-grid-rows-mark" />
        <input aria-label="Grid row size" defaultValue={guides.gridRowSize} disabled={busy} key={`grid-size-${draftVersion}`} max={1_000} min={4} onBlur={(event) => saveGuideNumber(event.currentTarget.value, guides.gridRowSize, (gridRowSize) => ({ gridRowSize }), 4, 1_000)} type="number" />
      </label>
    </section>}

    <nav aria-label="Guide display controls" className="guide-shortcut-grid">
      <button aria-pressed={guidesVisible} disabled={busy} onClick={() => onGuidesChange({ showVertical: !guidesVisible, showHorizontal: !guidesVisible })} type="button"><strong>Guides</strong><kbd>H</kbd></button>
      <button aria-pressed={guides.showGrid} disabled={busy} onClick={() => onGuidesChange({ showGrid: !guides.showGrid })} type="button"><strong>Grid</strong><kbd>G</kbd></button>
      <button aria-pressed={guides.snap} disabled={busy} onClick={() => onGuidesChange({ snap: !guides.snap })} type="button"><strong>Snap</strong><kbd>S</kbd></button>
      <button aria-pressed={guides.showSizes} disabled={busy} onClick={() => onGuidesChange({ showSizes: !guides.showSizes })} type="button"><strong>Sizes</strong><kbd>X</kbd></button>
    </nav>
  </aside>;
};

const TextContextControls = ({
  activeControl,
  busy,
  colorLibrary,
  draftVersion,
  onControlChange,
  onSaveGeometry,
  onSaveColorLibrary,
  onSaveStyle,
  onSaveTextColorRanges,
  selectionCount,
  flipX,
  flipY,
  rotation,
  widget
}: {
  activeControl: TextControl;
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  draftVersion: number;
  onControlChange: (control: TextControl) => void;
  onSaveGeometry: (patch: GeometryPatch) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveTextColorRanges: (colorRanges: TextColorRange[]) => void;
  selectionCount: number;
  flipX: boolean;
  flipY: boolean;
  rotation: number;
  widget: TextWidget;
}) => {
  const toggle = (control: Exclude<TextControl, null>): void => onControlChange(activeControl === control ? null : control);
  const colorSelectionRef = useRef<TextSelectionRange | null>(null);
  const isEditingSubmenu = activeControl === "edit-menu" || activeControl === "typography" || activeControl === "edit-align" || activeControl === "text-color";

  useEffect(() => { colorSelectionRef.current = null; }, [widget.id]);

  const captureTextSelection = (): void => {
    // Always replace the saved range, including with null. A collapsed caret
    // must not reuse an old word selection after the author has clicked back
    // into the same Text widget.
    colorSelectionRef.current = textSelectionRangeFor(widget.id);
  };

  // The complete rail belongs to the active WYSIWYG session. Preventing its
  // buttons from taking focus keeps the browser's live selection highlighted;
  // opening a settings panel is not an outside click or a text-edit commit.
  const preserveTextSelectionOnPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    event.preventDefault();
    captureTextSelection();
  };

  const openEditControl = (control: "typography" | "edit-align" | "text-color"): void => {
    onControlChange(activeControl === control ? "edit-menu" : control);
  };

  return <aside aria-label="Text controls" className="text-context-controls">
    {activeControl === "typography" && <TypographyPopover busy={busy} draftVersion={draftVersion} onSaveStyle={onSaveStyle} widget={widget} />}
    {(activeControl === "align" || activeControl === "edit-align") && <TextAlignPopover busy={busy} onSaveStyle={onSaveStyle} widget={widget} />}
    {activeControl === "text-color" && <TextColorPopover
      busy={busy}
      colorLibrary={colorLibrary}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveStyle={onSaveStyle}
      onSaveTextColorRanges={onSaveTextColorRanges}
      selection={colorSelectionRef.current}
      widget={widget}
    />}
    {activeControl === "rotate" && <TextRotatePopover busy={busy} flipX={flipX} flipY={flipY} onSaveGeometry={onSaveGeometry} rotation={rotation} />}
    <nav aria-label="Text control actions" className="text-context-rail">
      {isEditingSubmenu ? <>
        <button aria-label="Typography" aria-pressed={activeControl === "typography"} disabled={busy} onClick={() => openEditControl("typography")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextTypographyIcon /><EditorControlTip label="Typography" position="left" /></button>
        <button aria-label="Align" aria-pressed={activeControl === "edit-align"} disabled={busy} onClick={() => openEditControl("edit-align")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextAlignIcon /><EditorControlTip label="Align" position="left" /></button>
        <button aria-label="Color" aria-pressed={activeControl === "text-color"} disabled={busy} onClick={() => openEditControl("text-color")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextColorIcon color={widget.style.color} /><EditorControlTip label="Color" position="left" /></button>
      </> : <>
        <button aria-label="Edit" aria-pressed={false} disabled={busy} onClick={() => onControlChange("edit-menu")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextEditIcon /><EditorControlTip label="Edit" position="left" /></button>
        <button aria-label="Align" aria-pressed={activeControl === "align"} disabled={busy} onClick={() => toggle("align")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextAlignIcon /><EditorControlTip label="Align" position="left" /></button>
        <button aria-label="Rotate" aria-pressed={activeControl === "rotate"} disabled={busy} onClick={() => toggle("rotate")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextRotateIcon /><EditorControlTip label="Rotate" position="left" /></button>
      </>}
    </nav>
  </aside>;
};

const TextEditIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 18 10.6 6h2.8L17 18M9 13.3h6" /></svg>;
const TextTypographyIcon = () => <span aria-hidden="true" className="text-typography-icon">T</span>;
const TextAlignIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h14M5 11h14M5 15h14M5 19h14" /></svg>;
const TextRotateIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18.4 9A7.2 7.2 0 1 0 19 15" /><path d="m18.4 4.8.1 4.4-4.4.1" /></svg>;
const TextColorIcon = ({ color }: { color: string }) => <span aria-hidden="true" className="text-color-icon" style={{ "--text-color-icon": color } as CSSProperties} />;

const TypographyPopover = ({
  busy,
  draftVersion,
  onSaveStyle,
  widget
}: {
  busy: boolean;
  draftVersion: number;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const selectedFont = getFont(widget.style.fontId);
  const currentWeight = typeof widget.style.fontWeight === "number" ? widget.style.fontWeight : 400;
  const fontWeights = selectedFont?.weights ?? [currentWeight];

  return <section aria-label="Text typography controls" className="text-control-popover text-edit-popover">
    <button className="text-control-select" disabled type="button">No style <span>⌄</span></button>
    <label className="text-control-select">
      <span className="editor-visually-hidden">Font family</span>
      <select
        aria-label="Font family"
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
    <label className="text-control-weight">
      <span>Weight</span>
      <select aria-label="Font weight" disabled={busy || !selectedFont} onChange={(event) => onSaveStyle({ fontWeight: Number(event.target.value) })} value={currentWeight}>
        {fontWeights.map((weight) => <option key={weight} value={weight}>{weight}</option>)}
      </select>
    </label>
    <div className="text-edit-metrics">
      <label>
        <span className="editor-visually-hidden">Font size</span>
        <input defaultValue={widget.style.fontSize} disabled={busy} key={`${widget.id}-font-size-${draftVersion}`} min={1} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.fontSize, (value) => onSaveStyle({ fontSize: value }))} type="number" />
      </label>
      <label>
        <span className="editor-visually-hidden">Line height</span>
        <input defaultValue={widget.style.lineHeight} disabled={busy} key={`${widget.id}-line-height-${draftVersion}`} min={0.5} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.lineHeight, (value) => onSaveStyle({ lineHeight: value }))} step="any" type="number" />
      </label>
      <label className="text-letter-spacing">
        <span>a</span>
        <input aria-label="Letter spacing" defaultValue={widget.style.letterSpacing} disabled={busy} key={`${widget.id}-letter-spacing-${draftVersion}`} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.letterSpacing, (value) => onSaveStyle({ letterSpacing: value }))} step="any" type="number" />
        <span>b</span>
      </label>
    </div>
  </section>;
};

const TextColorPopover = ({
  busy,
  colorLibrary,
  onSaveColorLibrary,
  onSaveStyle,
  onSaveTextColorRanges,
  selection,
  widget
}: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveTextColorRanges: (colorRanges: TextColorRange[]) => void;
  selection: TextSelectionRange | null;
  widget: TextWidget;
}) => {
  const applyColor = (color: string): void => {
    if (!selection) {
      onSaveStyle({ color });
      return;
    }
    try {
      onSaveTextColorRanges(recolorTextRange(widget.content.colorRanges, selection, color, widget.content.text.length));
    } catch {
      // The source text can change as direct editing commits. Falling back to
      // the element color is deterministic and never leaves an invalid range.
      onSaveStyle({ color });
    }
  };

  return <section aria-label="Text color controls" className="text-control-popover text-color-popover">
    <ColorPicker
      busy={busy}
      color={widget.style.color}
      colorLibrary={colorLibrary}
      onCancel={() => undefined}
      onChange={applyColor}
      onPreview={() => undefined}
      onSaveColorLibrary={onSaveColorLibrary}
      subject="text"
    />
  </section>;
};

const TextAlignPopover = ({ busy, onSaveStyle, widget }: {
  busy: boolean;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const fixedHeight = widget.style.sizing === "fixed";
  const verticalAlign = widget.style.verticalAlign ?? "top";

  return <section aria-label="Text alignment controls" className="text-control-popover text-align-popover">
    <h2>Align</h2>
    <nav aria-label="Text alignment">
      {(["left", "center", "right", "justify"] as const).map((alignment) => (
        <button aria-label={`Align ${alignment}`} aria-pressed={(widget.style.textAlign ?? "left") === alignment} disabled={busy} key={alignment} onClick={() => onSaveStyle({ textAlign: alignment })} type="button"><TextAlignmentMark alignment={alignment} /></button>
      ))}
    </nav>
    <div className="text-control-divider" />
    <h3>Resizing</h3>
    <nav aria-label="Text resizing" className="text-resizing-options">
      <button aria-label="Automatic text height" aria-pressed={!fixedHeight} disabled={busy} onClick={() => onSaveStyle({ sizing: "auto" })} type="button"><TextAutoHeightIcon /></button>
      <button aria-label="Fixed text height" aria-pressed={fixedHeight} disabled={busy} onClick={() => onSaveStyle({ sizing: "fixed" })} type="button"><TextFixedHeightIcon /></button>
      {fixedHeight && <span aria-label="Fixed text vertical alignment" className="text-vertical-align-options">
        <button aria-label="Stick text to top" aria-pressed={verticalAlign === "top"} disabled={busy} onClick={() => onSaveStyle({ verticalAlign: "top" })} type="button"><TextVerticalAlignIcon edge="top" /></button>
        <button aria-label="Stick text to bottom" aria-pressed={verticalAlign === "bottom"} disabled={busy} onClick={() => onSaveStyle({ verticalAlign: "bottom" })} type="button"><TextVerticalAlignIcon edge="bottom" /></button>
      </span>}
    </nav>
  </section>;
};

const TextAlignmentMark = ({ alignment }: { alignment: NonNullable<TextWidget["style"]["textAlign"]> }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={alignment === "left" ? "M4 6h16M4 10h11M4 14h16M4 18h9" : alignment === "center" ? "M4 6h16M7 10h10M4 14h16M6 18h12" : alignment === "right" ? "M4 6h16M9 10h11M4 14h16M11 18h9" : "M4 6h16M4 10h16M4 14h16M4 18h16"} /></svg>;
const TextAutoHeightIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M4 12h12M4 17h16" /></svg>;
const TextFixedHeightIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><rect height="11" rx=".5" width="12" x="6" y="6.5" /></svg>;
const TextVerticalAlignIcon = ({ edge }: { edge: "top" | "bottom" }) => <svg aria-hidden="true" viewBox="0 0 18 18"><path d={edge === "top" ? "M9 14V4m0 0-3 3m3-3 3 3" : "M9 4v10m0 0-3-3m3 3 3-3"} /></svg>;

const TextRotatePopover = ({
  busy,
  flipX,
  flipY,
  onSaveGeometry,
  rotation
}: {
  busy: boolean;
  flipX: boolean;
  flipY: boolean;
  onSaveGeometry: (patch: GeometryPatch) => void;
  rotation: number;
}) => {
  const [value, setValue] = useState(String(Math.round(rotation)));
  const inputRef = useRef<HTMLInputElement>(null);
  const interactionRef = useRef<{ pointerId: number; startY: number; startRotation: number; dragging: boolean } | null>(null);
  const editingRef = useRef(false);
  const valueRef = useRef(value);

  const setRotationValue = (nextValue: string): void => {
    valueRef.current = nextValue;
    setValue(nextValue);
  };

  useEffect(() => {
    if (!editingRef.current && !interactionRef.current?.dragging) setRotationValue(String(Math.round(rotation)));
  }, [rotation]);

  const commit = (): void => {
    const nextRotation = Number(valueRef.current);
    if (!Number.isFinite(nextRotation)) {
      setRotationValue(String(Math.round(rotation)));
      return;
    }
    if (nextRotation !== rotation) onSaveGeometry({ rotation: nextRotation });
  };
  const applyRotation = (rawValue: string): void => {
    setRotationValue(rawValue);
    const nextRotation = Number(rawValue);
    if (Number.isFinite(nextRotation) && nextRotation !== rotation) onSaveGeometry({ rotation: nextRotation });
  };
  const quarterTurn = (degrees: number): void => {
    const nextRotation = rotation + degrees;
    setRotationValue(String(nextRotation));
    onSaveGeometry({ rotation: nextRotation });
  };
  const visualRotation = value.trim().length > 0 ? value : "0";
  const digitWidth = [...visualRotation].reduce((total, character) => total + (character === "-" ? 13 : character === "." ? 10 : 22), 0);
  const inputWidth = Math.max(34, digitWidth + 10);
  const degreeOffset = Math.round(digitWidth / 2 + 2);

  return <section aria-label="Text rotation controls" className="text-control-popover text-rotate-popover">
    <h2>Rotate</h2>
    <label className="text-rotation-value" style={{ "--rotation-degree-offset": `${degreeOffset}px`, "--rotation-input-width": `${inputWidth}px` } as CSSProperties}>
      <span className="editor-visually-hidden">Rotation degrees</span>
      <input
        aria-label="Rotation degrees"
        inputMode="decimal"
        onBlur={() => {
          editingRef.current = false;
          commit();
        }}
        onChange={(event) => applyRotation(event.currentTarget.value)}
        onFocus={() => {
          editingRef.current = true;
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setRotationValue(String(Math.round(rotation)));
            event.currentTarget.blur();
          }
        }}
        onPointerDown={(event) => {
          interactionRef.current = { pointerId: event.pointerId, startY: event.clientY, startRotation: Number(valueRef.current) || rotation, dragging: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const interaction = interactionRef.current;
          if (!interaction || interaction.pointerId !== event.pointerId) return;
          const delta = interaction.startY - event.clientY;
          if (!interaction.dragging && Math.abs(delta) < 3) return;
          interaction.dragging = true;
          event.preventDefault();
          applyRotation(String(Math.round(interaction.startRotation + delta)));
        }}
        onPointerUp={(event) => {
          const interaction = interactionRef.current;
          if (!interaction || interaction.pointerId !== event.pointerId) return;
          interactionRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          if (interaction.dragging) {
            event.preventDefault();
            inputRef.current?.blur();
          }
        }}
        onPointerCancel={(event) => {
          if (interactionRef.current?.pointerId !== event.pointerId) return;
          interactionRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        ref={inputRef}
        type="text"
        value={value}
      />
      <span aria-hidden="true">°</span>
    </label>
    <nav aria-label="Rotation actions" className="text-rotate-actions">
      <button aria-label="Rotate counterclockwise 90 degrees" disabled={busy} onClick={() => quarterTurn(-90)} type="button"><QuarterTurnIcon direction="counterclockwise" /></button>
      <button aria-label="Flip horizontal" aria-pressed={flipX} disabled={busy} onClick={() => onSaveGeometry({ flipX: !flipX })} type="button"><FlipHorizontalIcon /></button>
      <button aria-label="Flip vertical" aria-pressed={flipY} disabled={busy} onClick={() => onSaveGeometry({ flipY: !flipY })} type="button"><FlipVerticalIcon /></button>
      <button aria-label="Rotate clockwise 90 degrees" disabled={busy} onClick={() => quarterTurn(90)} type="button"><QuarterTurnIcon direction="clockwise" /></button>
    </nav>
  </section>;
};

const QuarterTurnIcon = ({ direction }: { direction: "clockwise" | "counterclockwise" }) => <svg aria-hidden="true" viewBox="0 0 28 28">
  <path d={direction === "clockwise" ? "M8 11a8 8 0 0 1 12 1m0 0-4-1m4 1-1-4" : "M20 11a8 8 0 0 0-12 1m0 0 4-1m-4 1 1-4"} />
  <rect fill="currentColor" height="10" rx="1" stroke="none" width="12" x="8" y="16" />
</svg>;

const FlipHorizontalIcon = () => <svg aria-hidden="true" viewBox="0 0 28 28"><path d="M14 7v14" /><path d="m5 22 8-14v14Z" fill="currentColor" stroke="none" /><path d="m23 22-8-14v14Z" fill="#bbb" stroke="none" /></svg>;
const FlipVerticalIcon = () => <svg aria-hidden="true" viewBox="0 0 28 28"><path d="M7 14h14" /><path d="m22 5-14 8h14Z" fill="#bbb" stroke="none" /><path d="m22 23-14-8h14Z" fill="currentColor" stroke="none" /></svg>;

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
  batch,
  busy,
  draftVersion,
  onChooseImage,
  onSaveContent,
  onSaveStyle,
  widget
}: {
  batch: boolean;
  busy: boolean;
  draftVersion: number;
  onChooseImage: () => void;
  onSaveContent: (patch: { alt?: string; decorative?: boolean }) => void;
  onSaveStyle: (patch: Omit<PictureStylePatch, "type">) => void;
  widget: PictureWidget;
}) => <>
  {!batch && <button className="button button-quiet" disabled={busy} onClick={onChooseImage} type="button">Choose image</button>}
  <div className="style-grid">
    {!batch && <>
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
    </>}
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

/** Returns a stable character range only when the browser selection belongs to one Text widget. */
const textSelectionRangeFor = (widgetId: string): TextSelectionRange | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const root = Array.from(document.querySelectorAll<HTMLElement>(".sm-text[data-widget-id]")).find((element) => element.dataset.widgetId === widgetId);
  if (!root) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = textEditorOffsetBefore(root, range.startContainer, range.startOffset);
  const end = textEditorOffsetBefore(root, range.endContainer, range.endOffset);
  if (start === null || end === null) return null;
  return start < end ? { start, end } : end < start ? { start: end, end: start } : null;
};

const nextPageTitle = (titles: readonly string[]): string => {
  const occupied = new Set(titles);
  let number = titles.length + 1;
  let title = `Page ${number}`;
  while (occupied.has(title)) title = `Page ${++number}`;
  return title;
};

const nextPageSlug = (slugs: readonly string[]): string => {
  const occupied = new Set(slugs);
  let number = slugs.length + 1;
  let slug = `page-${number}`;
  while (occupied.has(slug)) slug = `page-${++number}`;
  return slug;
};

const moveIdRelativeToTarget = (
  ids: readonly string[],
  sourceId: string,
  targetId: string,
  position: "before" | "after"
): string[] => {
  if (sourceId === targetId) return [...ids];
  const sourceIndex = ids.indexOf(sourceId);
  const targetIndex = ids.indexOf(targetId);
  if (sourceIndex < 0 || targetIndex < 0) return [];
  const reordered = [...ids];
  reordered.splice(sourceIndex, 1);
  const targetIndexAfterRemoval = reordered.indexOf(targetId);
  reordered.splice(targetIndexAfterRemoval + (position === "after" ? 1 : 0), 0, sourceId);
  return reordered;
};

const sameIdOrder = (left: readonly string[], right: readonly string[]): boolean => left.length === right.length
  && left.every((candidate, index) => candidate === right[index]);

const sameProjectDocument = (left: ProjectDocument, right: ProjectDocument): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const orderWidgetsForLayerPanel = (widgets: readonly Widget[], layout: LayoutName): Widget[] => widgets
  .map((widget, sourceIndex) => ({ widget, sourceIndex, zIndex: resolveWidget(widget, layout).geometry.zIndex }))
  .sort((left, right) => right.zIndex - left.zIndex || left.sourceIndex - right.sourceIndex)
  .map(({ widget }) => widget);

const widgetIconKind = (widget: Widget): WidgetIconKind => {
  if (widget.type === "text" || widget.type === "picture") return widget.type;
  return widget.content.shape;
};

const layerLabelFor = (widget: Widget): string => {
  if (widget.type !== "text") return widget.name;
  const content = widget.content.text.replace(/\s+/g, " ").trim();
  return content || "Text";
};

const colorFromHexInput = (value: string): string | null => {
  const normalized = value.trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(normalized) ? `#${normalized.toLowerCase()}` : null;
};

const hexValueForColor = (color: string): string => colorFromHexInput(color)?.slice(1).toUpperCase() ?? "000000";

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
  const id = `${type}-${createClientId()}`;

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
        textAlign: "left",
        sizing: "auto",
        verticalAlign: "top"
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
    id: `picture-${createClientId()}`,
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
