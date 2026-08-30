import { Component, lazy, Suspense, type CSSProperties, type LazyExoticComponent, type ReactElement, type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from "react";

import type {
  AssetRenderContext,
  CanonicalProjectCommand,
  EditableGeometryProperty,
  Geometry,
  GeometryPatch,
  LayoutName,
  PageBackground,
  PageGuides,
  PictureWidget,
  PictureStylePatch,
  ProjectColorLibrary,
  ProjectDocument,
  ProjectLinkStyleLibrary,
  ProjectTextStyleLibrary,
  ProjectWidgetPresetLibrary,
  ProjectWidgetPreset,
  ResolvedPage,
  ShapeWidget,
  ShapeStylePatch,
  TextWidget,
  TextLinkDestination,
  TextMark,
  TextStyleDefinition,
  TextStylePatch,
  WidgetAnimation,
  WidgetStickyEdge,
  WidgetViewportAnchor,
  Widget
} from "@steadymag/document-model";
import { allTextStyles, recolorTextRange, setTextLink, textStylePatch, toggleTextMark } from "@steadymag/document-model";
import { resolvePageUnchecked, resolveWidget } from "@steadymag/document-model/resolve-page";
import { normalizeFontLibrary } from "@steadymag/font-catalog";

import { AssetTray, type AssetTrayMode } from "./asset-tray.js";
import { BackgroundPanel } from "./background-controls.js";
import type { CanvasEditorProps, TextCommit } from "./canvas-editor.js";
import { emptyCanvasSelection, normalizeCanvasSelection, type CanvasSelection } from "./canvas-selection.js";
import { createClientId } from "./client-id.js";
import { ApiError, api, messageFor } from "./client-api.js";
import { DevicesPanel } from "./devices-panel.js";
import { DraftSession, type DraftSessionSnapshot } from "./draft-session.js";
import { matchesLetterShortcut } from "./editor-shortcuts.js";
import { LayersPanel } from "./layers-panel.js";
import { useLayersController } from "./layers-controller.js";
import { useMediaController } from "./media-controller.js";
import { GuidesPanel as SharedGuidesPanel } from "./guides-panel.js";
import { ProjectSettingsPanel } from "./project-settings-panel.js";
import { SystemScreen } from "./system-screen.js";
import { PreviewControls } from "./preview-controls.js";
import { PagesPanel } from "./pages-panel.js";
import { usePagesController } from "./pages-controller.js";
import { TextContextControls as SharedTextContextControls } from "./text-controls.js";
import { WidgetPalettePanel } from "./widget-palette-panel.js";
import { WidgetPropertiesPanel } from "./widget-properties-panel.js";
import { makeWidget, makeWidgetFromPreset, nextWidgetZIndex, type NewWidgetType } from "./widget-factory.js";
import { normalizeHexColor } from "./color-control-model.js";

// The workspace library is the initial route. Canvas and its interaction
// modules load only after a project is opened, keeping navigation responsive.
const CanvasEditor: LazyExoticComponent<(props: CanvasEditorProps) => ReactElement> = lazy(async () => {
  const module = await import("./canvas-editor.js");
  return { default: module.CanvasEditor };
});

class CanvasLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  public state = { failed: false };

  public static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  public render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <section aria-label="Canvas unavailable" className="editor-canvas-loading" role="alert">
      <p>The editor canvas could not be loaded.</p>
      <button onClick={() => window.location.reload()} type="button">Reload editor</button>
    </section>;
  }
}
import { StudioDock } from "./studio-dock.js";
import { assetTrayTargetFor, initialStudioChromeState, reduceStudioChrome } from "./studio-chrome.js";
import {
  initialPreviewOptions,
  type EditorPanel,
  type PreviewDevice,
  type PreviewOptions
} from "./studio-types.js";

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

type StudioOperation = "asset-upload" | "authentication" | "publishing" | "session" | "workspace-styles" | "workspace-link-styles";

interface WorkspaceTextStyleLibrary {
  styles: ProjectTextStyleLibrary;
  version: number;
}

interface WorkspaceLinkStyleLibrary {
  styles: ProjectLinkStyleLibrary;
  version: number;
}

type WidgetStylePreview =
  | {
    pageId: string;
    patch: Omit<TextStylePatch, "type">;
    type: "text";
    widgetIds: readonly string[];
  }
  | {
    pageId: string;
    patch: Omit<ShapeStylePatch, "type">;
    type: "shape";
    widgetIds: readonly string[];
  };

/**
 * Keeps high-frequency visual feedback local to Canvas until one durable
 * command is accepted. The selection/type fence makes a preview incapable of
 * leaking onto a different widget family.
 */
const withWidgetStylePreview = (page: ResolvedPage, preview: WidgetStylePreview | null): ResolvedPage => {
  if (!preview || preview.pageId !== page.id) return page;
  const widgetIds = new Set(preview.widgetIds);
  if (preview.type === "text") {
    const { styleId: _styleId, linkStyleId: _linkStyleId, textBoxColor, textShadow, ...stylePatch } = preview.patch;
    return {
      ...page,
      widgets: page.widgets.map((widget) => {
        if (widget.type !== "text" || !widgetIds.has(widget.id)) return widget;
        const style: typeof widget.style = { ...widget.style, ...stylePatch };
        // Command patches use null as an explicit optional-field removal. A
        // resolved renderer widget must instead omit that property entirely.
        if (textShadow === null) delete style.textShadow;
        else if (textShadow !== undefined) style.textShadow = textShadow;
        if (textBoxColor === null) delete style.textBoxColor;
        else if (textBoxColor !== undefined) style.textBoxColor = textBoxColor;
        return { ...widget, style };
      })
    };
  }

  return {
    ...page,
    widgets: page.widgets.map((widget) => widget.type === "shape" && widgetIds.has(widget.id)
      ? { ...widget, style: { ...widget.style, ...preview.patch } }
      : widget)
  };
};

const textCommitKey = (pageId: string, widgetId: string): string => `${pageId}\u0000${widgetId}`;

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

const compatibleTypeForSelection = (
  selection: CanvasSelection,
  page: ProjectDocument["pages"][number] | null | undefined
): Widget["type"] | null => {
  const selected = selection.widgetIds.flatMap((widgetId) => {
    const widget = page?.widgets.find((candidate) => candidate.id === widgetId);
    return widget ? [widget] : [];
  });
  return selected.length === selection.widgetIds.length ? selectedWidgetType(selected) : null;
};

const isTextWidget = (widget: Widget): widget is TextWidget => widget.type === "text";
const isShapeWidget = (widget: Widget): widget is ShapeWidget => widget.type === "shape";
const isPictureWidget = (widget: Widget): widget is PictureWidget => widget.type === "picture";

/** Deleting a Link style must not leave a reusable Text preset that can never
 * be inserted again. Keep the preset's link destination marks and typography,
 * but fall it back to Default Link Style. */
const detachLinkStyleReferencesFromPresets = (
  presets: ProjectWidgetPresetLibrary,
  removedStyleIds: ReadonlySet<string>
): ProjectWidgetPresetLibrary => presets.map((preset) => {
  if (preset.widget.type !== "text" || !preset.widget.style.linkStyleId || !removedStyleIds.has(preset.widget.style.linkStyleId)) {
    return preset;
  }
  const widget = structuredClone(preset.widget);
  delete widget.style.linkStyleId;
  return { ...preset, widget };
});

export const StudioApp = () => {
  const [bootstrapAvailable, setBootstrapAvailable] = useState<boolean | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [project, setProject] = useState<StudioProject | null>(null);
  const [routeProjectId, setRouteProjectId] = useState<string | null>(() => projectIdFromPath(window.location.pathname));
  const [assets, setAssets] = useState<AssetRenderContext>({});
  const [workspaceTextStyles, setWorkspaceTextStyles] = useState<WorkspaceTextStyleLibrary>({ styles: [], version: 0 });
  const [workspaceLinkStyles, setWorkspaceLinkStyles] = useState<WorkspaceLinkStyleLibrary>({ styles: [], version: 0 });
  const workspaceTextStyleSaveInFlightRef = useRef(false);
  const workspaceLinkStyleSaveInFlightRef = useRef(false);
  const [layout, setLayout] = useState<LayoutName>("desktop");
  const [pageId, setPageId] = useState<string | null>(null);
  const [selection, setSelection] = useState<CanvasSelection>(emptyCanvasSelection);
  const widgetId = selection.primaryWidgetId;
  const selectedWidgetIds = selection.widgetIds;
  const [revealWidgetId, setRevealWidgetId] = useState<string | null>(null);
  const [chrome, dispatchChrome] = useReducer(reduceStudioChrome, undefined, initialStudioChromeState);
  const { editorPanel, previewPanel, surfaceMode, textControl } = chrome;
  const assetTrayTarget = assetTrayTargetFor(chrome);
  const backgroundAssetMode = chrome.assetTray?.kind === "slideshow" ? "slideshow" : null;
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
  const [previewOptions, setPreviewOptions] = useState<PreviewOptions>(initialPreviewOptions);
  const [backgroundPanelTab, setBackgroundPanelTab] = useState<PageBackground["type"] | null>(null);
  const [backgroundPreview, setBackgroundPreview] = useState<{ pageId: string; background: PageBackground } | null>(null);
  const [widgetStylePreview, setWidgetStylePreview] = useState<WidgetStylePreview | null>(null);
  const [publicViewerOrigin, setPublicViewerOrigin] = useState("http://viewer.localhost");
  const [notice, setNotice] = useState("Checking local instance…");
  const [activeOperations, setActiveOperations] = useState<ReadonlySet<StudioOperation>>(() => new Set());
  const authenticationInFlightRef = useRef(false);
  const publishInFlightRef = useRef(false);
  const activeOperationCountsRef = useRef<Partial<Record<StudioOperation, number>>>({});
  const projectRef = useRef<StudioProject | null>(null);
  const pageIdRef = useRef<string | null>(null);
  const layoutRef = useRef<LayoutName>(layout);
  const selectionRef = useRef<CanvasSelection>(selection);
  const pendingCanvasTextCommitsRef = useRef(new Map<string, TextCommit>());
  const textSelectionCaptureRef = useRef<((widgetId: string) => void) | null>(null);
  const draftSessionRef = useRef<DraftSession<StudioProject, AssetRenderContext> | null>(null);
  if (!draftSessionRef.current) {
    draftSessionRef.current = new DraftSession({
      emptyAssets: {},
      transport: {
        load: (projectId) => api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${projectId}/draft`),
        write: ({ commands, expectedVersion, projectId }) => api<{ project: StudioProject; assets: AssetRenderContext }>(`/api/projects/${projectId}/commands`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion, commands })
        })
      }
    });
  }
  const draftSession = draftSessionRef.current;
  const [draftSessionSnapshot, setDraftSessionSnapshot] = useState<DraftSessionSnapshot<StudioProject, AssetRenderContext>>(() => draftSession.snapshot);
  const busy = activeOperations.size > 0 || draftSessionSnapshot.loadingProjectId !== null || draftSessionSnapshot.pendingWrites > 0;
  layoutRef.current = layout;
  const setCanvasSelectionState = (nextSelection: CanvasSelection): void => {
    selectionRef.current = nextSelection;
    setSelection(nextSelection);
  };
  // Page changes invalidate a tray target even inside the same project. Widget
  // IDs are page-scoped, so retaining the old target could apply a selection to
  // a different page or leave an invisible picker waiting to reappear.
  const setCurrentPage = (nextPageId: string | null): void => {
    if (pageIdRef.current !== nextPageId) {
      dismissAssetTray();
      pendingCanvasTextCommitsRef.current.clear();
    }
    pageIdRef.current = nextPageId;
    setPageId(nextPageId);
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
  const usedTextStyleIds = useMemo(
    () => project?.draftDocument.pages.flatMap((candidate) => candidate.widgets.flatMap((candidateWidget) =>
      candidateWidget.type === "text" && candidateWidget.style.styleId ? [candidateWidget.style.styleId] : []
    )) ?? [],
    [project]
  );
  const resolvedPage = useMemo(() => {
    const resolved = project && page ? resolvePageUnchecked(project.draftDocument, page.slug, layout) : null;
    if (!resolved) return null;
    const withBackgroundPreview = backgroundPreview?.pageId === resolved.id
      ? { ...resolved, background: backgroundPreview.background }
      : resolved;
    return withWidgetStylePreview(withBackgroundPreview, widgetStylePreview);
  }, [project, page, layout, backgroundPreview, widgetStylePreview]);
  const resolvedWidget = useMemo(
    () => resolvedPage?.widgets.find((candidate) => candidate.id === widgetId) ?? null,
    [resolvedPage, widgetId]
  );

  const enterPreview = (): void => {
    // Canvas writes are deliberately serialized rather than applied
    // optimistically. Do not enter a renderer view between a command being
    // requested and its authoritative draft response.
    if (busy || draftSession.hasPendingWrites || pendingCanvasTextCommitsRef.current.size > 0) {
      setNotice("Wait for the current draft change to finish saving.");
      return;
    }
    setCanvasSelectionState(emptyCanvasSelection());
    layersController.reset();
    dismissAssetTray();
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
    setWidgetStylePreview(null);
    setPreviewDevice(layout === "mobile" ? "mobile" : "desktop");
    dispatchChrome({ type: "enter-preview" });
  };

  const exitPreview = (): void => {
    dispatchChrome({ type: "exit-preview" });
  };

  // A project route owns every item below. Resetting this set before a load or
  // route exit prevents a stale panel, selected widget, asset choice, or device
  // mode from being interpreted against another project's draft.
  const resetProjectTransientState = (): void => {
    pageIdRef.current = null;
    pendingCanvasTextCommitsRef.current.clear();
    setPageId(null);
    setCanvasSelectionState(emptyCanvasSelection());
    setRevealWidgetId(null);
    pagesController.reset();
    layersController.reset();
    mediaController.reset();
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
    setWidgetStylePreview(null);
    setLayout("desktop");
    setPreviewDevice("desktop");
    setPreviewOptions(initialPreviewOptions());
    dispatchChrome({ type: "reset" });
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
    if (!editorPanel && !previewPanel && assetTrayTarget === undefined && backgroundAssetMode === null) return;

    const closePanelOnPointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(".editor-floating-panel, .editor-dock, .editor-asset-tray, .preview-controls, .preview-floating-panel") ||
        isSelectedWidgetCanvasInteraction(event.target, selectedWidgetIds)
      ) return;
      mediaController.dismissAssetTray();
      dispatchChrome({ type: "dismiss-floating" });
    };

    document.addEventListener("pointerdown", closePanelOnPointerDown);
    return () => document.removeEventListener("pointerdown", closePanelOnPointerDown);
  }, [assetTrayTarget, backgroundAssetMode, editorPanel, previewPanel, selectedWidgetIds]);

  useEffect(() => draftSession.subscribe((snapshot) => {
    // Keep the ref synchronous for gestures whose completion happens before
    // React paints. The session remains the sole writer of this data.
    projectRef.current = snapshot.project;
    setProject(snapshot.project);
    setAssets(snapshot.assets);
    setDraftSessionSnapshot(snapshot);
  }), [draftSession]);

  useEffect(() => {
    if (!identity) return;
    if (!routeProjectId) {
      draftSession.clear();
      resetProjectTransientState();
      setNotice("Workspace ready.");
      return;
    }
    layersController.reset();
    void loadProject(routeProjectId);
  }, [draftSession, identity, routeProjectId]);

  useEffect(() => {
    const normalized = normalizeCanvasSelection(selection.widgetIds, page);
    const changed =
      normalized.primaryWidgetId !== selection.primaryWidgetId ||
      normalized.widgetIds.length !== selection.widgetIds.length;
    if (changed) {
      setCanvasSelectionState(normalized);
      dispatchChrome({
        type: "sync-selection",
        compatibleType: compatibleTypeForSelection(normalized, page),
        hasPrimary: normalized.primaryWidgetId !== null,
        primaryChanged: normalized.primaryWidgetId !== selection.primaryWidgetId
      });
    } else if (!normalized.primaryWidgetId) {
      dispatchChrome({ type: "sync-selection", compatibleType: null, hasPrimary: false });
    }
  }, [page, selection]);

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
      mediaController.dismissAssetTray();
      dispatchChrome({ type: "toggle-editor-panel", panel: panelForShortcut });
    };

    window.addEventListener("keydown", toggleDockPanelFromShortcut);
    return () => window.removeEventListener("keydown", toggleDockPanelFromShortcut);
  }, [identity, layout, project, routeProjectId, surfaceMode]);

  useEffect(() => {
    setBackgroundPanelTab(null);
    setBackgroundPreview(null);
    setWidgetStylePreview(null);
  }, [page?.id]);

  useEffect(() => {
    setWidgetStylePreview(null);
  }, [selectedWidgetIds.join("\u0000")]);

  useEffect(() => {
    // Preview values are UI-local. Closing their owner must not leave an
    // uncommitted style on Canvas if a browser cancels pointer capture during
    // the panel transition.
    if (editorPanel !== "background") setBackgroundPreview(null);
    if (editorPanel !== "inspector") {
      setWidgetStylePreview((current) => current?.type === "shape" ? null : current);
    }
  }, [editorPanel]);

  useEffect(() => {
    // These Text panels own a high-frequency local preview. Switching among
    // them keeps the same selected Text and must not clear a still-captured
    // gesture before its final durable command is handed to DraftSession.
    if (textControl !== "typography" && textControl !== "text-columns" && textControl !== "text-shadow") {
      setWidgetStylePreview((current) => current?.type === "text" ? null : current);
    }
  }, [textControl]);

  useEffect(() => {
    pageIdRef.current = pageId;
  }, [pageId]);

  const beginOperation = (operation: StudioOperation): void => {
    activeOperationCountsRef.current[operation] = (activeOperationCountsRef.current[operation] ?? 0) + 1;
    setActiveOperations(new Set(Object.entries(activeOperationCountsRef.current)
      .filter(([, count]) => count && count > 0)
      .map(([name]) => name as StudioOperation)));
  };

  const endOperation = (operation: StudioOperation): void => {
    const remaining = Math.max(0, (activeOperationCountsRef.current[operation] ?? 0) - 1);
    if (remaining === 0) delete activeOperationCountsRef.current[operation];
    else activeOperationCountsRef.current[operation] = remaining;
    setActiveOperations(new Set(Object.entries(activeOperationCountsRef.current)
      .filter(([, count]) => count && count > 0)
      .map(([name]) => name as StudioOperation)));
  };

  const refreshWorkspaceTextStyles = async (): Promise<WorkspaceTextStyleLibrary> => {
    const library = await api<WorkspaceTextStyleLibrary>("/api/workspace/text-styles");
    setWorkspaceTextStyles(library);
    return library;
  };

  const refreshWorkspaceLinkStyles = async (): Promise<WorkspaceLinkStyleLibrary> => {
    const library = await api<WorkspaceLinkStyleLibrary>("/api/workspace/link-styles");
    setWorkspaceLinkStyles(library);
    return library;
  };

  const initialise = async (): Promise<void> => {
    try {
      const status = await api<{ available: boolean }>("/api/bootstrap-available");
      setBootstrapAvailable(status.available);
      if (!status.available) {
        try {
          const [session, config, textStyles, linkStyles] = await Promise.all([
            api<{ identity: Identity }>("/api/session"),
            api<{ publicViewerOrigin: string }>("/api/config"),
            api<WorkspaceTextStyleLibrary>("/api/workspace/text-styles"),
            api<WorkspaceLinkStyleLibrary>("/api/workspace/link-styles")
          ]);
          setIdentity(session.identity);
          setPublicViewerOrigin(config.publicViewerOrigin);
          setWorkspaceTextStyles(textStyles);
          setWorkspaceLinkStyles(linkStyles);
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

  const loadProject = async (projectId: string): Promise<void> => {
    resetProjectTransientState();
    setNotice("Loading project…");
    const result = await draftSession.load(projectId);
    if (result.kind === "stale") return;
    if (result.kind === "loaded") {
      setCurrentPage(result.project.draftDocument.pages[0]?.id ?? null);
      setCanvasSelectionState(emptyCanvasSelection());
      setNotice("Draft loaded. Canvas and Preview share the public renderer.");
      return;
    }
    setNotice(messageFor(result.error));
    navigateHome();
  };

  const authenticate = async (mode: "bootstrap" | "login", form: HTMLFormElement): Promise<void> => {
    if (authenticationInFlightRef.current) return;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const workspaceName = String(data.get("workspaceName") ?? "SteadyMag workspace");
    authenticationInFlightRef.current = true;
    beginOperation("authentication");
    try {
      const result = await api<{ identity: Identity }>(`/api/${mode}`, {
        method: "POST",
        body: JSON.stringify(mode === "bootstrap" ? { email, password, workspaceName } : { email, password })
      });
      setBootstrapAvailable(false);
      setIdentity(result.identity);
      const [config, textStyles, linkStyles] = await Promise.all([
        api<{ publicViewerOrigin: string }>("/api/config"),
        api<WorkspaceTextStyleLibrary>("/api/workspace/text-styles"),
        api<WorkspaceLinkStyleLibrary>("/api/workspace/link-styles")
      ]);
      setPublicViewerOrigin(config.publicViewerOrigin);
      setWorkspaceTextStyles(textStyles);
      setWorkspaceLinkStyles(linkStyles);
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      authenticationInFlightRef.current = false;
      endOperation("authentication");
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
    beginOperation("session");
    try {
      await api("/api/logout", { method: "POST" });
      draftSession.clear();
      resetProjectTransientState();
      navigateHome();
      setIdentity(null);
      setBootstrapAvailable(false);
      setNotice("Signed out.");
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      endOperation("session");
    }
  };

  const saveCommands = (
    commands: readonly CanonicalProjectCommand[],
    options: { announce?: boolean; recordHistory?: boolean } = {}
  ): Promise<boolean> => {
    if (commands.length === 0) return Promise.resolve(true);
    const announce = options.announce ?? true;
    if (announce) setNotice("Saving typed command…");
    return draftSession.save(commands, options).then((result) => {
      if (result.kind === "saved") {
        const version = draftSession.snapshot.project?.draftVersion;
        if (announce) setNotice(result.changed && version !== undefined ? `Draft saved as version ${version}.` : "No draft change to save.");
        return true;
      }
      if (result.kind === "failed") {
        const failure = result.error instanceof ApiError && result.error.status === 409
          ? "Draft changed elsewhere."
          : messageFor(result.error);
        setNotice(result.reloaded ? `${failure} Latest draft reloaded.` : failure);
      }
      return false;
    });
  };

  // Canvas blur/gesture commits may be implementation-detail no-ops after a
  // contextual Text action has already saved the same document. They must not
  // replace that action's success feedback with "No draft change to save."
  const save = (command: CanonicalProjectCommand): Promise<boolean> => saveCommands([command], { announce: false });

  const pagesController = usePagesController({
    busy,
    currentPage: page,
    getCurrentPageId: () => pageIdRef.current,
    getPages: () => projectRef.current?.draftDocument.pages ?? [],
    onClearSelection: () => setCanvasSelectionState(emptyCanvasSelection()),
    onOpenPage: setCurrentPage,
    onNotice: setNotice,
    save
  });
  const {
    addPage,
    beginPageDrag,
    changePageDraft,
    deletePage,
    discardPageDraft,
    draggedPageId,
    duplicatePage,
    finishPageDrop,
    pageDrafts,
    savePageDetails
  } = pagesController;

  const applyCanvasSelection = (
    nextSelection: CanvasSelection,
    currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page
  ): void => {
    setCanvasSelectionState(nextSelection);
    dispatchChrome({
      type: "sync-selection",
      compatibleType: compatibleTypeForSelection(nextSelection, currentPage),
      hasPrimary: nextSelection.primaryWidgetId !== null,
      primaryChanged: nextSelection.primaryWidgetId !== widgetId
    });
  };

  const layersController = useLayersController({
    busy,
    getCurrentPage: () => projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? null,
    getLayout: () => layoutRef.current,
    getSelection: () => selectionRef.current,
    layout,
    page,
    onNotice: setNotice,
    onSelect: (targetWidgetId) => {
      const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page;
      applyCanvasSelection(normalizeCanvasSelection([targetWidgetId], currentPage), currentPage);
    },
    onSelectionChange: applyCanvasSelection,
    save
  });
  const {
    beginLayerDrag,
    cancelLayerDrag,
    continueLayerDrag,
    draggedLayerId,
    endLayerDrag,
    layerListRef,
    layerPointerDrag,
    layerWidgets,
    selectLayer,
    setLayerLocked,
    setLayerVisibility
  } = layersController;

  const mediaController = useMediaController({
    assetTrayIntent: chrome.assetTray,
    busy,
    getCurrentPageId: () => pageIdRef.current,
    getProjectId: () => projectRef.current?.id ?? null,
    layout,
    onBeginUpload: () => beginOperation("asset-upload"),
    onBackgroundTabChange: setBackgroundPanelTab,
    onCloseAssetTray: () => dispatchChrome({ type: "close-asset-tray" }),
    onEndUpload: () => endOperation("asset-upload"),
    onNotice: setNotice,
    onOpenAssetTray: (intent) => dispatchChrome({ type: "open-asset-tray", intent }),
    onPictureCreated: (picture) => {
      applyCanvasSelection({ widgetIds: [picture.id], primaryWidgetId: picture.id });
      setRevealWidgetId(picture.id);
    },
    page,
    projectId: project?.id ?? null,
    resolvedPage,
    save
  });
  const {
    assetLibrary,
    dismissAssetTray,
    loadVideoLibrary,
    openAssetTray: openAssetTrayIntent,
    selectImageAsset,
    uploadBackgroundImage,
    uploadBackgroundVideo,
    uploadImage,
    videoLibrary
  } = mediaController;

  const reloadDraft = async (targetProjectId: string): Promise<boolean> => {
    const result = await draftSession.reload(targetProjectId);
    return result.kind === "loaded";
  };

  const restoreDraftHistory = async (direction: "undo" | "redo"): Promise<boolean> => {
    const restored = direction === "undo" ? await draftSession.undo() : await draftSession.redo();
    if (restored.kind !== "saved") {
      if (restored.kind === "failed") setNotice(messageFor(restored.error));
      return false;
    }
    const document = draftSession.snapshot.project?.draftDocument;
    if (!document) return false;
    const nextPageId = document.pages.some((candidate) => candidate.id === pageIdRef.current)
      ? pageIdRef.current
      : document.pages[0]?.id ?? null;
    const nextPage = document.pages.find((candidate) => candidate.id === nextPageId) ?? null;
    setCurrentPage(nextPageId);
    const nextSelection = normalizeCanvasSelection(selection.widgetIds, nextPage);
    applyCanvasSelection(nextSelection, nextPage);
    setRevealWidgetId((current) => nextPage?.widgets.some((candidate) => candidate.id === current) ? current : null);
    setNotice(direction === "undo" ? "Undid the last draft edit." : "Redid the draft edit.");
    return true;
  };

  const recoverDraftAfterWriteFailure = async (error: unknown, conflictMessage: string, targetProjectId: string): Promise<void> => {
    if (projectRef.current?.id !== targetProjectId) return;
    const failure = error instanceof ApiError && error.status === 409 ? conflictMessage : messageFor(error);
    try {
      if (await reloadDraft(targetProjectId)) {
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

      const available = event.shiftKey ? draftSessionSnapshot.canRedo : draftSessionSnapshot.canUndo;
      if (!available || busy || draftSession.hasPendingWrites) return;
      event.preventDefault();
      void restoreDraftHistory(event.shiftKey ? "redo" : "undo");
    };

    window.addEventListener("keydown", handleUndoRedoShortcut);
    return () => window.removeEventListener("keydown", handleUndoRedoShortcut);
  }, [busy, draftSession, draftSessionSnapshot.canRedo, draftSessionSnapshot.canUndo, identity, project, routeProjectId, selection.widgetIds, surfaceMode]);

  const publish = async (): Promise<void> => {
    if (!project || publishInFlightRef.current || draftSession.hasPendingWrites) return;
    const targetProject = project;
    publishInFlightRef.current = true;
    beginOperation("publishing");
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
      publishInFlightRef.current = false;
      endOperation("publishing");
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
    const commands: CanonicalProjectCommand[] = copies.flatMap(({ copy, geometry }) => [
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
    if (!page || draftSession.hasPendingWrites) return;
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
        draftSession.hasPendingWrites ||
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

  const saveProjectTextStyles = async (nextStyles: ProjectTextStyleLibrary): Promise<boolean> => {
    if (!project || draftSession.hasPendingWrites) return false;
    const currentStyles = allTextStyles(
      project.draftDocument.settings.textStyles,
      normalizeFontLibrary(project.draftDocument.settings.fontLibrary)[0] ?? "roboto"
    );
    const nextById = new Map(nextStyles.map((style) => [style.id, style]));
    const changedIds = new Set(currentStyles
      .filter((style) => JSON.stringify(style) !== JSON.stringify(nextById.get(style.id)))
      .map((style) => style.id));
    for (const style of nextStyles) {
      if (!currentStyles.some((current) => current.id === style.id)) changedIds.add(style.id);
    }
    const commands: CanonicalProjectCommand[] = [{ kind: "set-project-text-styles", textStyles: nextStyles }];
    for (const targetPage of project.draftDocument.pages) {
      for (const targetWidget of targetPage.widgets) {
        if (targetWidget.type !== "text" || !targetWidget.style.styleId || !changedIds.has(targetWidget.style.styleId)) continue;
        const replacement = nextById.get(targetWidget.style.styleId);
        if (!replacement) {
          commands.push({
            kind: "set-widget-style",
            pageId: targetPage.id,
            widgetId: targetWidget.id,
            patch: { type: "text", styleId: null }
          });
          continue;
        }
        commands.push({
          kind: "set-widget-style",
          pageId: targetPage.id,
          widgetId: targetWidget.id,
          patch: { type: "text", ...textStylePatch(replacement) }
        }, {
          // A named-style colour is a whole-text choice; clear inline colour
          // overrides without invoking set-text's legacy mark-clearing
          // omission semantics.
          kind: "set-text",
          pageId: targetPage.id,
          widgetId: targetWidget.id,
          text: targetWidget.content.text,
          colorRanges: [],
          marks: targetWidget.content.marks ?? []
        });
      }
    }
    return saveCommands(commands);
  };

  const saveProjectLinkStyles = async (nextStyles: ProjectLinkStyleLibrary): Promise<boolean> => {
    if (!project || draftSession.hasPendingWrites) return false;
    const currentStyles = project.draftDocument.settings.linkStyles ?? [];
    const nextStyleIds = new Set(nextStyles.map((style) => style.id));
    const removedIds = new Set(currentStyles
      .filter((style) => !nextStyleIds.has(style.id))
      .map((style) => style.id));
    const commands: CanonicalProjectCommand[] = [{ kind: "set-project-link-styles", linkStyles: nextStyles }];
    if (removedIds.size > 0) {
      for (const targetPage of project.draftDocument.pages) {
        for (const targetWidget of targetPage.widgets) {
          if (targetWidget.type !== "text" || !targetWidget.style.linkStyleId || !removedIds.has(targetWidget.style.linkStyleId)) continue;
          commands.push({
            kind: "set-widget-style",
            pageId: targetPage.id,
            widgetId: targetWidget.id,
            patch: { type: "text", linkStyleId: null }
          });
        }
      }
    }
    const presets = project.draftDocument.settings.widgetPresets ?? [];
    const nextPresets = detachLinkStyleReferencesFromPresets(presets, removedIds);
    if (JSON.stringify(nextPresets) !== JSON.stringify(presets)) {
      commands.push({ kind: "set-project-widget-presets", widgetPresets: nextPresets });
    }
    return saveCommands(commands);
  };

  const saveWorkspaceTextStyles = async (styles: ProjectTextStyleLibrary): Promise<boolean> => {
    if (!project || busy || draftSession.hasPendingWrites || workspaceTextStyleSaveInFlightRef.current) return false;
    workspaceTextStyleSaveInFlightRef.current = true;
    beginOperation("workspace-styles");
    try {
      const saved = await api<WorkspaceTextStyleLibrary>("/api/workspace/text-styles", {
        method: "PUT",
        body: JSON.stringify({ expectedVersion: workspaceTextStyles.version, styles })
      });
      setWorkspaceTextStyles(saved);
      if (saved.version === workspaceTextStyles.version) {
        setNotice("Global Text styles are already up to date.");
        return true;
      }
      const reload = await draftSession.refreshExternal(project.id);
      if (reload.kind !== "loaded") {
        setNotice("Global Text styles were saved, but this project needs to be reopened to refresh.");
        return false;
      }
      setNotice("Global Text styles updated across this workspace.");
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          await refreshWorkspaceTextStyles();
        } catch {
          // The actionable conflict message is still more useful than a
          // secondary refresh failure; the next picker open will retry.
        }
      }
      setNotice(messageFor(error));
      return false;
    } finally {
      workspaceTextStyleSaveInFlightRef.current = false;
      endOperation("workspace-styles");
    }
  };

  const saveWorkspaceLinkStyles = async (styles: ProjectLinkStyleLibrary): Promise<boolean> => {
    if (!project || busy || draftSession.hasPendingWrites || workspaceLinkStyleSaveInFlightRef.current) return false;
    workspaceLinkStyleSaveInFlightRef.current = true;
    beginOperation("workspace-link-styles");
    try {
      const saved = await api<WorkspaceLinkStyleLibrary>("/api/workspace/link-styles", {
        method: "PUT",
        body: JSON.stringify({ expectedVersion: workspaceLinkStyles.version, styles })
      });
      setWorkspaceLinkStyles(saved);
      if (saved.version === workspaceLinkStyles.version) {
        setNotice("Global Link styles are already up to date.");
        return true;
      }
      const reload = await draftSession.refreshExternal(project.id);
      if (reload.kind !== "loaded") {
        setNotice("Global Link styles were saved, but this project needs to be reopened to refresh.");
        return false;
      }
      setNotice("Global Link styles updated across this workspace.");
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          await refreshWorkspaceLinkStyles();
        } catch {
          // The conflict message remains actionable if a refresh also fails.
        }
      }
      setNotice(messageFor(error));
      return false;
    } finally {
      workspaceLinkStyleSaveInFlightRef.current = false;
      endOperation("workspace-link-styles");
    }
  };

  const createWidget = async (type: NewWidgetType, pastedText?: string): Promise<string | null> => {
    if (!page || !resolvedPage || !project) return null;
    const widget = makeWidget({
      type,
      language: project.draftDocument.settings.language,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: nextWidgetZIndex(page.widgets, resolvedPage.widgets),
      ordinal: page.widgets.filter((candidate) => candidate.type === (type === "text" ? "text" : "shape")).length,
      ...(project.draftDocument.settings.fontLibrary
        ? { fontLibrary: project.draftDocument.settings.fontLibrary }
        : {})
    });
    if (type === "text" && pastedText !== undefined && widget.type === "text") {
      widget.content = { ...widget.content, text: pastedText, colorRanges: [] };
    }
    if (await save({ kind: "create-widget", pageId: page.id, widget })) {
      setCanvasSelectionState({ widgetIds: [widget.id], primaryWidgetId: widget.id });
      setRevealWidgetId(widget.id);
      dispatchChrome({
        type: "sync-selection",
        compatibleType: type === "text" ? "text" : "shape",
        hasPrimary: true,
        primaryChanged: true
      });
      setNotice(pastedText === undefined ? `${widget.name} added to the ${layout} layout.` : "Text pasted.");
      return widget.id;
    }
    return null;
  };

  const pasteTextAsWidget = async ({ pageId: targetPageId, text }: { pageId: string; text: string }): Promise<string | null> =>
    page?.id === targetPageId ? createWidget("text", text) : null;

  const createWidgetFromPreset = async (preset: ProjectWidgetPreset): Promise<string | null> => {
    if (!page || !resolvedPage) return null;
    const widget = makeWidgetFromPreset({
      preset,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: nextWidgetZIndex(page.widgets, resolvedPage.widgets),
      ordinal: page.widgets.filter((candidate) => candidate.type === preset.widget.type).length
    });
    if (!await save({ kind: "create-widget", pageId: page.id, widget })) return null;
    setCanvasSelectionState({ widgetIds: [widget.id], primaryWidgetId: widget.id });
    setRevealWidgetId(widget.id);
    dispatchChrome({
      type: "sync-selection",
      compatibleType: widget.type,
      hasPrimary: true,
      primaryChanged: true
    });
    setNotice(`${preset.name} preset added to the ${layout} layout.`);
    return widget.id;
  };

  /** Presets are visual snapshots, not a second linked-style mechanism. In
   * particular, remove a named-style reference so a later style edit/deletion
   * cannot unexpectedly change or invalidate a saved widget preset. */
  const saveTextPreset = async (rawName: string): Promise<boolean> => {
    if (!project || !widget || widget.type !== "text" || selectedTextWidgets.length !== 1) return false;
    const name = rawName.trim();
    if (!name) return false;
    const presets = project.draftDocument.settings.widgetPresets ?? [];
    if (presets.some((preset) => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setNotice("A preset with that name already exists.");
      return false;
    }
    const presetWidget = structuredClone(widget);
    delete presetWidget.style.styleId;
    const saved = await save({
      kind: "set-project-widget-presets",
      widgetPresets: [...presets, { id: `preset-${createClientId()}`, name, widget: presetWidget }]
    });
    if (!saved) return false;
    setNotice(`${name} preset saved.`);
    dispatchChrome({ type: "set-text-control", control: null });
    return true;
  };

  const clearWidgetStylePreview = (
    type: WidgetStylePreview["type"],
    targetPageId: string,
    targetWidgetIds: readonly string[]
  ): void => {
    setWidgetStylePreview((current) => current?.type === type &&
      current.pageId === targetPageId &&
      current.widgetIds.length === targetWidgetIds.length &&
      current.widgetIds.every((widgetId) => targetWidgetIds.includes(widgetId))
      ? null
      : current);
  };

  const previewTextStyle = (patch: Omit<TextStylePatch, "type"> | null): void => {
    if (!page || selectedTextWidgets.length === 0 || patch === null) {
      setWidgetStylePreview(null);
      return;
    }
    setWidgetStylePreview({ type: "text", pageId: page.id, patch, widgetIds: selectedTextWidgets.map((target) => target.id) });
  };

  const saveTextStyle = (patch: Omit<TextStylePatch, "type">): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    const targetPageId = page.id;
    const targetWidgetIds = selectedTextWidgets.map((target) => target.id);
    void saveCommands(targetWidgetIds.map((widgetId) => ({
      kind: "set-widget-style" as const,
      pageId: targetPageId,
      widgetId,
      patch: { type: "text" as const, ...patch }
    }))).then(() => {
      clearWidgetStylePreview("text", targetPageId, targetWidgetIds);
    });
  };

  const textValueForContentCommand = (targetPageId: string, target: TextWidget): Pick<TextCommit, "text" | "colorRanges" | "marks"> => {
    const pending = pendingCanvasTextCommitsRef.current.get(textCommitKey(targetPageId, target.id));
    return pending ?? {
      text: target.content.text,
      colorRanges: [...(target.content.colorRanges ?? [])],
      marks: [...(target.content.marks ?? [])]
    };
  };

  /** Reads the document which is authoritative when a pending editable-text
   * commit has settled, rather than a stale render captured when a popover
   * button was pressed. */
  const currentTextWidgetForContentCommand = (targetPageId: string, targetWidgetId: string): TextWidget | null => {
    const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === targetPageId);
    const currentWidget = currentPage?.widgets.find((candidate) => candidate.id === targetWidgetId);
    return currentWidget?.type === "text" ? currentWidget : null;
  };

  const setTextContentCommand = (
    targetPageId: string,
    targetWidgetId: string,
    value: Pick<TextCommit, "text" | "colorRanges" | "marks">
  ): CanonicalProjectCommand => ({
    kind: "set-text",
    pageId: targetPageId,
    widgetId: targetWidgetId,
    text: value.text,
    ...(value.colorRanges.length > 0 ? { colorRanges: value.colorRanges } : {}),
    ...(value.marks.length > 0 ? { marks: value.marks } : {})
  });

  /** Serialises a selection-based Text action behind the contentEditable blur
   * commit for the same widget. A zero-delay timer is not sufficient here:
   * the blur save can still be in flight and overwrite a newly created link,
   * mark, or colour range with its older DOM snapshot. */
  const saveTextContentCommands = (
    targetPageId: string,
    targetWidgetIds: readonly string[],
    commandsForCurrentDocument: () => readonly CanonicalProjectCommand[],
    onSaved?: () => void
  ): void => {
    const targetProjectId = projectRef.current?.id;
    const persist = (): void => {
      if (!targetProjectId || projectRef.current?.id !== targetProjectId || pageIdRef.current !== targetPageId) return;
      const commands = commandsForCurrentDocument();
      if (commands.length === 0) return;
      void saveCommands(commands).then(onSaved);
    };
    const persistWhenTextCommitsSettle = (): void => {
      if (targetWidgetIds.some((widgetId) => pendingCanvasTextCommitsRef.current.has(textCommitKey(targetPageId, widgetId)))) {
        window.setTimeout(persistWhenTextCommitsSettle, 12);
        return;
      }
      persist();
    };
    // The browser may dispatch the contentEditable blur after this control
    // action. Yield once so it can register its pending commit before the
    // barrier decides whether a write is safe.
    window.setTimeout(persistWhenTextCommitsSettle, 0);
  };

  const saveWholeTextColor = (color: string): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    const targetPageId = page.id;
    const targetWidgetIds = selectedTextWidgets.map((target) => target.id);
    // Base colour must win over every inline override. Keep the style update
    // and range reset in one authored command batch so the visible result and
    // its undo/redo inverse are never split across two history entries.
    saveTextContentCommands(targetPageId, targetWidgetIds, () => targetWidgetIds.flatMap((targetWidgetId) => {
      const target = currentTextWidgetForContentCommand(targetPageId, targetWidgetId);
      if (!target) return [];
      const value = textValueForContentCommand(targetPageId, target);
      return [
        {
          kind: "set-widget-style" as const,
          pageId: targetPageId,
          widgetId: target.id,
          patch: { type: "text" as const, color }
        },
        setTextContentCommand(targetPageId, target.id, { ...value, colorRanges: [] })
      ];
    }), () => {
      clearWidgetStylePreview("text", targetPageId, targetWidgetIds);
    });
  };

  const saveTextColor = (color: string, selection: { start: number; end: number } | null): void => {
    if (!page || !widget || widget.type !== "text") return;
    const targetPageId = page.id;
    const targetWidgetId = widget.id;
    if (!selection) {
      saveWholeTextColor(color);
      return;
    }

    saveTextContentCommands(targetPageId, [targetWidgetId], () => {
      const target = currentTextWidgetForContentCommand(targetPageId, targetWidgetId);
      if (!target) return [];
      const value = textValueForContentCommand(targetPageId, target);
      try {
        if (selection.start === 0 && selection.end === value.text.length) {
          return [
            {
              kind: "set-widget-style" as const,
              pageId: targetPageId,
              widgetId: targetWidgetId,
              patch: { type: "text" as const, color }
            },
            setTextContentCommand(targetPageId, targetWidgetId, { ...value, colorRanges: [] })
          ];
        }
        const baseColor = normalizeHexColor(target.style.color) ?? target.style.color.toLowerCase();
        const colorRanges = recolorTextRange(value.colorRanges, selection, color, value.text.length)
          .filter((range) => (normalizeHexColor(range.color) ?? range.color.toLowerCase()) !== baseColor);
        return [setTextContentCommand(targetPageId, targetWidgetId, { ...value, colorRanges })];
      } catch {
        // A range action must never widen into a whole-widget action. The user
        // can reselect after an intervening text change, rather than losing
        // unrelated inline formatting because offsets no longer match.
        setNotice("Text changed before its colour could be applied. Select the text again.");
        return [];
      }
    });
  };

  const applyNamedTextStyle = (style: TextStyleDefinition | null): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    if (style === null) {
      saveTextStyle({ styleId: null });
      return;
    }
    const targetPageId = page.id;
    const targetWidgetIds = selectedTextWidgets.map((target) => target.id);
    const patch = textStylePatch(style);
    saveTextContentCommands(targetPageId, targetWidgetIds, () => targetWidgetIds.flatMap((targetWidgetId) => {
      const target = currentTextWidgetForContentCommand(targetPageId, targetWidgetId);
      if (!target) return [];
      const value = textValueForContentCommand(targetPageId, target);
      return [{
        kind: "set-widget-style" as const,
        pageId: targetPageId,
        widgetId: target.id,
        patch: { type: "text" as const, ...patch }
      }, setTextContentCommand(targetPageId, target.id, {
        // Applying a named style is a whole-text colour operation. This uses
        // the same range-reset contract as choosing a base Text colour.
        ...value,
        colorRanges: []
      })];
    }), () => {
      clearWidgetStylePreview("text", targetPageId, targetWidgetIds);
    });
  };

  const saveInlineTextMark = (kind: Exclude<TextMark["kind"], "link">, selection: { start: number; end: number } | null): void => {
    if (!page || !widget || widget.type !== "text" || !selection) return;
    const targetPageId = page.id;
    const targetWidgetId = widget.id;
    saveTextContentCommands(targetPageId, [targetWidgetId], () => {
      const target = currentTextWidgetForContentCommand(targetPageId, targetWidgetId);
      if (!target) return [];
      const value = textValueForContentCommand(targetPageId, target);
      try {
        const marks = toggleTextMark(value.marks, selection, kind, value.text.length);
        return [setTextContentCommand(targetPageId, targetWidgetId, { ...value, marks })];
      } catch {
        setNotice("Text changed before formatting could be applied. Select the text again.");
        return [];
      }
    });
  };

  const saveInlineTextLink = (destination: TextLinkDestination, selection: { start: number; end: number } | null): void => {
    if (!page || !widget || widget.type !== "text" || !selection) return;
    const targetPageId = page.id;
    const targetWidgetId = widget.id;
    saveTextContentCommands(targetPageId, [targetWidgetId], () => {
      const target = currentTextWidgetForContentCommand(targetPageId, targetWidgetId);
      if (!target) return [];
      const value = textValueForContentCommand(targetPageId, target);
      try {
        const marks = setTextLink(value.marks, selection, destination, value.text.length);
        return [setTextContentCommand(targetPageId, targetWidgetId, { ...value, marks })];
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not update the text link.");
        return [];
      }
    });
  };

  const adoptTextFont = async (fontId: string, fontWeight: number): Promise<boolean> => {
    if (!page || !project || selectedTextWidgets.length === 0) return false;
    const currentLibrary = normalizeFontLibrary(project.draftDocument.settings.fontLibrary);
    const commands: CanonicalProjectCommand[] = [];
    if (!currentLibrary.includes(fontId)) {
      commands.push({ kind: "set-project-font-library", fontLibrary: [...currentLibrary, fontId] });
    }
    commands.push(...selectedTextWidgets.map((target) => ({
      kind: "set-widget-style" as const,
      pageId: page.id,
      widgetId: target.id,
      patch: { type: "text" as const, fontId, fontWeight }
    })));
    if (!await saveCommands(commands)) return false;
    try {
      await api<void>("/api/workspace/font-library", {
        method: "POST",
        body: JSON.stringify({ fontId })
      });
    } catch (error) {
      // The active project has already saved the selected face. Retaining it
      // for future blank projects is a convenience preference, not a reason
      // to undo a successful text change.
      setNotice(`Font applied, but could not remember it for new projects: ${messageFor(error)}`);
    }
    return true;
  };

  const previewShapeStyle = (patch: Omit<ShapeStylePatch, "type"> | null): void => {
    if (!page || selectedShapeWidgets.length === 0 || patch === null) {
      setWidgetStylePreview(null);
      return;
    }
    setWidgetStylePreview({ type: "shape", pageId: page.id, patch, widgetIds: selectedShapeWidgets.map((target) => target.id) });
  };

  const saveShapeStyle = (patch: Omit<ShapeStylePatch, "type">): void => {
    if (!page || selectedShapeWidgets.length === 0) return;
    const targetPageId = page.id;
    const targetWidgetIds = selectedShapeWidgets.map((target) => target.id);
    void saveCommands(targetWidgetIds.map((widgetId) => ({
      kind: "set-widget-style" as const,
      pageId: targetPageId,
      widgetId,
      patch: { type: "shape" as const, ...patch }
    }))).then(() => {
      clearWidgetStylePreview("shape", targetPageId, targetWidgetIds);
    });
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

  const saveTextObjectAlign = (alignment: "left" | "center" | "right"): void => {
    if (!page || !resolvedPage || selectedTextWidgets.length === 0) return;
    const selectedIds = new Set(selectedTextWidgets.map((target) => target.id));
    const patches = resolvedPage.widgets.flatMap((target) => {
      if (target.type !== "text" || !selectedIds.has(target.id)) return [];
      const x = alignment === "left"
        ? 0
        : alignment === "center"
          ? (resolvedPage.canvas.width - target.geometry.width) / 2
          : resolvedPage.canvas.width - target.geometry.width;
      return [{ pageId: page.id, layout, widgetId: target.id, patch: { x } }];
    });
    if (patches.length === selectedTextWidgets.length) void saveGeometryPatches(patches);
  };

  const saveTextDraggable = (draggable: boolean): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-draggable" as const,
      pageId: page.id,
      widgetId: target.id,
      draggable
    })));
  };

  const saveTextAnimation = (animation: WidgetAnimation | null): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-animation" as const,
      pageId: page.id,
      widgetId: target.id,
      animation
    })));
  };

  const saveTextViewportAnchor = (viewportAnchor: WidgetViewportAnchor | null): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-viewport-anchor" as const,
      pageId: page.id,
      widgetId: target.id,
      viewportAnchor
    })));
  };

  const saveTextAllPages = (allPages: boolean): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-all-pages" as const,
      pageId: page.id,
      widgetId: target.id,
      allPages
    })));
  };

  const saveTextAbovePages = (abovePages: boolean): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-above-pages" as const,
      pageId: page.id,
      widgetId: target.id,
      abovePages
    })));
  };

  const saveTextStickyEdge = (edge: WidgetStickyEdge, enabled: boolean): void => {
    if (!page || !resolvedPage || selectedTextWidgets.length === 0) return;
    const opposite = edge === "top" ? "bottom" : edge === "bottom" ? "top" : edge === "left" ? "right" : "left";
    const resolvedById = new Map(resolvedPage.widgets.map((candidate) => [candidate.id, candidate]));
    const commands = selectedTextWidgets.flatMap((target) => {
      const resolved = resolvedById.get(target.id);
      if (!resolved) return [];
      const next = { ...target.stickyEdges };
      if (enabled) {
        delete next[opposite];
        next[edge] = edge === "top"
          ? resolved.geometry.y
          : edge === "bottom"
            ? resolvedPage.canvas.minHeight - resolved.geometry.y - resolved.geometry.height
            : edge === "left"
              ? resolved.geometry.x
              : resolvedPage.canvas.width - resolved.geometry.x - resolved.geometry.width;
      } else {
        delete next[edge];
      }
      return [{
        kind: "set-widget-sticky-edges" as const,
        pageId: page.id,
        widgetId: target.id,
        layout,
        stickyEdges: Object.keys(next).length > 0 ? next : null
      }];
    });
    if (commands.length === selectedTextWidgets.length) void saveCommands(commands);
  };

  const saveTextCursor = (assetVersionId: string | null): void => {
    if (!page || selectedTextWidgets.length === 0) return;
    void saveCommands(selectedTextWidgets.map((target) => ({
      kind: "set-widget-cursor" as const,
      pageId: page.id,
      widgetId: target.id,
      cursor: assetVersionId ? { assetVersionId } : null
    })));
  };

  const uploadTextCursor = async (file: File | null): Promise<void> => {
    if (!file || !page || !project || selectedTextWidgets.length === 0) return;
    const targetProjectId = project.id;
    const targetPageId = page.id;
    const targetWidgetIds = selectedTextWidgets.map((target) => target.id);
    const asset = await uploadImage(file);
    if (!asset || projectRef.current?.id !== targetProjectId || pageIdRef.current !== targetPageId) return;
    const saved = await saveCommands(targetWidgetIds.map((widgetId) => ({
      kind: "set-widget-cursor" as const,
      pageId: targetPageId,
      widgetId,
      cursor: { assetVersionId: asset.assetVersionId }
    })));
    if (saved) setNotice("Custom cursor saved.");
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
  const togglePanel = (panel: Exclude<EditorPanel, null>): void => {
    dismissAssetTray();
    dispatchChrome({ type: "toggle-editor-panel", panel });
  };
  const selectWidgetIds = (candidateIds: readonly string[]): void => {
    // Gesture completion can immediately follow a draft write (for example,
    // Alt-drag creates copies and then selects them). Read the synchronously
    // refreshed project ref rather than the render snapshot, which can still
    // precede React's state update at that exact moment.
    const currentPage = projectRef.current?.draftDocument.pages.find((candidate) => candidate.id === pageIdRef.current) ?? page;
    applyCanvasSelection(normalizeCanvasSelection(candidateIds, currentPage), currentPage);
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
  const backgroundColorStyle = { "--background-color": backgroundColor } as CSSProperties;

  return (
    <main className={`editor-shell${surfaceMode === "preview" ? " is-preview-mode" : ""}`}>
      <div className="editor-visually-hidden">
        <span className="draft-state">{busy ? "Saving…" : `Draft v${project.draftVersion}`}</span>
        <p role="status">{notice}</p>
      </div>

      <section aria-label="Shared renderer canvas" className="canvas-column editor-canvas-column">
        {surfaceMode === "canvas" && (assetTrayTarget !== undefined || backgroundAssetMode !== null) && (
          <AssetTray
            assets={assetLibrary}
            busy={busy}
            mode={(backgroundAssetMode === "slideshow" ? "slideshow" : typeof assetTrayTarget === "string" ? "replace-picture" : "add-picture") satisfies AssetTrayMode}
            onClose={dismissAssetTray}
            onSelect={(asset) => void selectImageAsset(asset)}
            onUpload={(file) => void uploadImage(file)}
          />
        )}

        <section className="editor-canvas-surface">
          {surfaceMode === "canvas" ? (
            <CanvasLoadBoundary>
              <Suspense fallback={<div aria-label="Loading canvas" className="editor-canvas-loading">Loading canvas…</div>}>
                <CanvasEditor
                  assetUrlFor={privateAssetUrl}
                  assets={assets}
                  disabled={busy}
                  {...(project.draftDocument.settings.linkStyles ? { linkStyles: project.draftDocument.settings.linkStyles } : {})}
                  onCommit={saveGeometryPatches}
                  onDelete={deleteWidgets}
                  onDuplicate={duplicateWidgets}
                  onPasteText={pasteTextAsWidget}
                  onLayoutCommit={({ pageId: targetPageId, layout: targetLayout, minHeight }) =>
                    savePageLayout(targetPageId, targetLayout, { minHeight })
                  }
                  onTextCommit={({ pageId: targetPageId, widgetId: targetWidgetId, text, colorRanges, marks }) =>
                    save({ kind: "set-text", pageId: targetPageId, widgetId: targetWidgetId, text, colorRanges, marks })
                  }
                  onTextCommitPendingChange={({ commit, pending }) => {
                    if (commit.pageId !== pageIdRef.current) return;
                    const key = textCommitKey(commit.pageId, commit.widgetId);
                    if (pending) pendingCanvasTextCommitsRef.current.set(key, commit);
                    else pendingCanvasTextCommitsRef.current.delete(key);
                  }}
                  onTextSelectionChange={({ pageId: selectionPageId, widgetId: selectedTextWidgetId }) => {
                    if (selectionPageId !== pageIdRef.current || selectionRef.current.primaryWidgetId !== selectedTextWidgetId) return;
                    textSelectionCaptureRef.current?.(selectedTextWidgetId);
                  }}
                  onSelectionChange={({ pageId: selectionPageId, widgetIds: candidateIds }) => {
                    const currentPage = projectRef.current?.draftDocument.pages
                      .find((candidate) => candidate.id === pageIdRef.current) ?? null;
                    if (!currentPage || currentPage.id !== selectionPageId) return;
                    selectWidgetIds(candidateIds);
                  }}
                  page={resolvedPage}
                  revealWidgetId={revealWidgetId}
                  selectedWidgetIds={selectedWidgetIds}
                  videoUrlFor={privateVideoUrl}
                  zoom={1}
                />
              </Suspense>
            </CanvasLoadBoundary>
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

      <StudioDock
        busy={busy}
        editorPanel={editorPanel}
        onHome={navigateHome}
        onOpenPreview={enterPreview}
        onTogglePanel={togglePanel}
        pageCount={project.draftDocument.pages.length}
      />

      {editorPanel === "pages" && (
        <PagesPanel
          backgroundFor={pageBackgroundColor}
          busy={busy}
          draggedPageId={draggedPageId}
          onAdd={() => void addPage()}
          onBeginDrag={beginPageDrag}
          onChangeDraft={changePageDraft}
          onDelete={(id) => void deletePage(id)}
          onDiscardDraft={discardPageDraft}
          onDuplicate={(id) => void duplicatePage(id)}
          onEndDrag={pagesController.endPageDrag}
          onFinishDrop={(id, event) => void finishPageDrop(id, event)}
          onOpen={(id) => { setCurrentPage(id); setCanvasSelectionState(emptyCanvasSelection()); }}
          onSaveDetails={(id) => void savePageDetails(id)}
          pageDrafts={pageDrafts}
          pageId={page.id}
          pages={project.draftDocument.pages}
        />
      )}

      {editorPanel === "devices" && (
        <DevicesPanel
          desktopWidth={page.canvas.width}
          layout={layout}
          mobileWidth={page.mobileCanvasOverride?.width ?? 390}
          onLayoutChange={setLayout}
        />
      )}

      {editorPanel === "layers" && (
        <LayersPanel
          backgroundColorStyle={backgroundColorStyle}
          busy={busy}
          draggedLayerId={draggedLayerId}
          dragOffsetY={layerPointerDrag?.offsetY ?? null}
          layerListRef={layerListRef}
          layerWidgets={layerWidgets}
          layout={layout}
          onBeginDrag={beginLayerDrag}
          onCancelDrag={cancelLayerDrag}
          onContinueDrag={continueLayerDrag}
          onEndDrag={endLayerDrag}
          onOpenBackground={() => {
            dismissAssetTray();
            dispatchChrome({ type: "open-editor-panel", panel: "background" });
          }}
          onSelect={selectLayer}
          onSetLocked={(id, locked) => void setLayerLocked(id, locked)}
          onSetVisibility={(id, visible) => void setLayerVisibility(id, visible)}
          selectedWidgetIds={selectedWidgetIds}
        />
      )}

      {editorPanel === "background" && (
        <BackgroundPanel
          activeTab={activeBackgroundTab}
          background={page.background}
          baseColor={backgroundColor}
          backgroundColor={persistedBackgroundColor}
          backgroundColorStyle={backgroundColorStyle}
          busy={busy}
          colorLibrary={project.draftDocument.settings.colorLibrary}
          imagePreviewUrl={backgroundImagePreviewUrl}
          onCancelPreview={() => previewPageBackground(null)}
          onChange={savePageBackground}
          onChooseSlideshow={() => void openAssetTrayIntent({ kind: "slideshow" })}
          onColorChange={(color) => savePageBackground(backgroundWithColor(color))}
          onColorPreview={(color) => previewPageBackground(backgroundWithColor(color))}
          onLoadVideoLibrary={() => void loadVideoLibrary()}
          onPreview={previewPageBackground}
          onRemoveImage={() => {
            setBackgroundPanelTab("image");
            savePageBackground({ type: "color", color: backgroundColor });
          }}
          onSaveColorLibrary={saveProjectColorLibrary}
          onTabChange={setBackgroundPanelTab}
          onUploadImage={(file, mode) => void uploadBackgroundImage(file, mode)}
          onUploadVideo={(file) => void uploadBackgroundVideo(file)}
          onVideoChange={savePageBackground}
          videoLibrary={videoLibrary}
        />
      )}

      {editorPanel === "guides" && (
        <SharedGuidesPanel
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
        <WidgetPalettePanel
          busy={busy}
          onCreate={(type) => void createWidget(type)}
          onCreatePreset={(preset) => void createWidgetFromPreset(preset)}
          onOpenPicture={() => void openAssetTrayIntent({ kind: "add-picture" })}
          presets={project.draftDocument.settings.widgetPresets ?? []}
        />
      )}

      {editorPanel === "settings" && (
        <ProjectSettingsPanel
          busy={busy}
          layout={layout}
          name={project.name}
          onPublish={() => void publish()}
          publicViewerOrigin={publicViewerOrigin}
          published={Boolean(project.publishedRevisionId)}
          slug={project.slug}
        />
      )}

      {editorPanel === "inspector" && compatibleSelectedWidgetType !== "text" && widget?.type !== "text" && (
        <WidgetPropertiesPanel
          busy={busy}
          colorLibrary={project.draftDocument.settings.colorLibrary}
          draftVersion={project.draftVersion}
          layout={layout}
          onChoosePictureImage={() => {
            if (widget?.type === "picture") void openAssetTrayIntent({ kind: "replace-picture", widgetId: widget.id });
          }}
          onPreviewShapeStyle={previewShapeStyle}
          onSaveGeometry={saveInspectorGeometry}
          onSaveColorLibrary={saveProjectColorLibrary}
          onSavePictureContent={savePictureContent}
          onSavePictureStyle={savePictureStyle}
          onSaveShapeStyle={saveShapeStyle}
          resolvedWidget={resolvedWidget}
          selectedPictureCount={selectedPictureWidgets.length}
          selectedWidgetCount={selectedWidgets.length}
          widget={widget}
        />
      )}

      {surfaceMode === "canvas" && compatibleSelectedWidgetType === "text" && widget?.type === "text" && resolvedWidget && (
        <SharedTextContextControls
          activeControl={textControl}
          busy={busy}
          colorLibrary={project.draftDocument.settings.colorLibrary}
          draftVersion={project.draftVersion}
          fontLibrary={project.draftDocument.settings.fontLibrary}
          globalStyles={workspaceTextStyles.styles}
          globalLinkStyles={workspaceLinkStyles.styles}
          onAdoptFont={adoptTextFont}
          onApplyStyle={applyNamedTextStyle}
          onControlChange={(control) => dispatchChrome({ type: "set-text-control", control })}
          onSaveGeometry={saveTextGeometry}
          onSaveObjectAlign={saveTextObjectAlign}
          onSaveColorLibrary={saveProjectColorLibrary}
          onSaveAnimation={saveTextAnimation}
          onSaveCursor={saveTextCursor}
          onSaveDraggable={saveTextDraggable}
          onSaveAllPages={saveTextAllPages}
          onSaveAbovePages={saveTextAbovePages}
          onToggleStickyEdge={saveTextStickyEdge}
          onSavePreset={saveTextPreset}
          onSaveViewportAnchor={saveTextViewportAnchor}
          onUploadCursor={(file) => void uploadTextCursor(file)}
          onPreviewStyle={previewTextStyle}
          onSaveGlobalStyles={saveWorkspaceTextStyles}
          onSaveGlobalLinkStyles={saveWorkspaceLinkStyles}
          onSaveStyle={saveTextStyle}
          onSaveStyles={saveProjectTextStyles}
          onSaveLinkStyles={saveProjectLinkStyles}
          onSaveTextColor={saveTextColor}
          onSaveInlineTextMark={saveInlineTextMark}
          onSaveInlineTextLink={saveInlineTextLink}
          onTextSelectionCaptureChange={(capture) => {
            textSelectionCaptureRef.current = capture;
          }}
            linkPages={project.draftDocument.pages.map((candidate) => ({
              id: candidate.id,
              title: candidate.title,
              anchors: candidate.widgets
                .filter((candidateWidget) => candidateWidget.id !== widgetId)
                .map((candidateWidget) => ({
                  id: candidateWidget.id,
                  label: candidateWidget.type === "text"
                    ? candidateWidget.content.text.trim().replace(/\s+/g, " ").slice(0, 36) || "Text"
                    : candidateWidget.type === "shape"
                      ? candidateWidget.content.shape === "ellipse" ? "Ellipse" : "Rectangle"
                      : "Picture"
                }))
          }))}
          selectionCount={selectedTextWidgets.length}
          styles={project.draftDocument.settings.textStyles}
          linkStyles={project.draftDocument.settings.linkStyles ?? []}
          usedStyleIds={usedTextStyleIds}
          flipX={resolvedWidget.geometry.flipX ?? false}
          flipY={resolvedWidget.geometry.flipY ?? false}
          rotation={resolvedWidget.geometry.rotation}
          draggable={selectedTextWidgets.length > 0 && selectedTextWidgets.every((candidate) => candidate.draggable === true)}
          allPages={selectedTextWidgets.length > 0 && selectedTextWidgets.every((candidate) => candidate.allPages === true)}
          abovePages={selectedTextWidgets.length > 0 && selectedTextWidgets.every((candidate) => candidate.abovePages === true)}
          stickyEdges={selectedTextWidgets.length > 0 ? widget.stickyEdges : undefined}
          hasPendingCanvasTextCommit={pendingCanvasTextCommitsRef.current.has(textCommitKey(page.id, widget.id))}
          viewportAnchor={selectedTextWidgets.length > 0 && selectedTextWidgets.every((candidate) => candidate.viewportAnchor === widget.viewportAnchor) ? widget.viewportAnchor : undefined}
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
          onPanelChange={(panel) => dispatchChrome({ type: "set-preview-panel", panel })}
          onPublish={() => void publish()}
          onToggleOption={setPreviewOption}
          options={previewOptions}
          panel={previewPanel}
        />
      )}
    </main>
  );
};

const pageBackgroundColor = (background: PageBackground, fallback: string): string =>
  background.type === "color" ? background.color : background.type === "image" ? background.color ?? fallback : fallback;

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
