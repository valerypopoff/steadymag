import type { EditorPanel, PreviewPanel, SurfaceMode, TextControl } from "./studio-types.js";

export type AssetTrayIntent =
  | { kind: "add-picture" }
  | { kind: "replace-picture"; widgetId: string }
  | { kind: "slideshow" };

export interface StudioChromeState {
  assetTray: AssetTrayIntent | null;
  editorPanel: EditorPanel;
  previewPanel: PreviewPanel;
  surfaceMode: SurfaceMode;
  textControl: TextControl;
}

export type StudioChromeAction =
  | { type: "reset" }
  | { type: "enter-preview" }
  | { type: "exit-preview" }
  | { type: "dismiss-floating" }
  | { type: "close-asset-tray" }
  | { type: "open-asset-tray"; intent: AssetTrayIntent }
  | { type: "toggle-editor-panel"; panel: Exclude<EditorPanel, null> }
  | { type: "open-editor-panel"; panel: Exclude<EditorPanel, null> }
  | { type: "set-preview-panel"; panel: PreviewPanel }
  | { type: "set-text-control"; control: TextControl }
  | {
      type: "sync-selection";
      compatibleType: "picture" | "shape" | "text" | null;
      hasPrimary: boolean;
      primaryChanged?: boolean;
    };

export const initialStudioChromeState = (): StudioChromeState => ({
  assetTray: null,
  editorPanel: null,
  previewPanel: null,
  surfaceMode: "canvas",
  textControl: null
});

/**
 * Owns every valid combination of editor chrome. Components dispatch semantic
 * transitions instead of independently opening and closing overlapping UI.
 */
export const reduceStudioChrome = (
  state: StudioChromeState,
  action: StudioChromeAction
): StudioChromeState => {
  switch (action.type) {
    case "reset":
      return initialStudioChromeState();
    case "enter-preview":
      return { ...initialStudioChromeState(), surfaceMode: "preview" };
    case "exit-preview":
      return initialStudioChromeState();
    case "dismiss-floating":
      return normalizeStudioChrome({ ...state, assetTray: null, editorPanel: null, previewPanel: null });
    case "close-asset-tray":
      return normalizeStudioChrome({ ...state, assetTray: null });
    case "open-asset-tray":
      return normalizeStudioChrome({ ...state, assetTray: action.intent, previewPanel: null, surfaceMode: "canvas" });
    case "toggle-editor-panel":
      return normalizeStudioChrome({
        ...state,
        assetTray: null,
        editorPanel: state.editorPanel === action.panel ? null : action.panel,
        previewPanel: null,
        surfaceMode: "canvas"
      });
    case "open-editor-panel":
      return normalizeStudioChrome({
        ...state,
        assetTray: null,
        editorPanel: action.panel,
        previewPanel: null,
        surfaceMode: "canvas"
      });
    case "set-preview-panel":
      return normalizeStudioChrome({ ...state, previewPanel: action.panel });
    case "set-text-control":
      return normalizeStudioChrome({ ...state, textControl: action.control });
    case "sync-selection": {
      if (!action.hasPrimary) {
        return normalizeStudioChrome({
          ...state,
          editorPanel: state.editorPanel === "inspector" ? null : state.editorPanel,
          textControl: null
        });
      }
      if (action.compatibleType === "text") {
        return normalizeStudioChrome({
          ...state,
          editorPanel: state.editorPanel === "layers" ? "layers" : null,
          textControl: action.primaryChanged ? null : state.textControl
        });
      }
      if (!action.compatibleType) {
        return normalizeStudioChrome({
          ...state,
          editorPanel: state.editorPanel === "inspector" ? null : state.editorPanel,
          textControl: null
        });
      }
      return normalizeStudioChrome({
        ...state,
        editorPanel: state.editorPanel !== "layers" ? "inspector" : state.editorPanel,
        textControl: null
      });
    }
  }
};

export const assetTrayTargetFor = (state: StudioChromeState): string | null | undefined =>
  state.assetTray?.kind === "replace-picture"
    ? state.assetTray.widgetId
    : state.assetTray?.kind === "add-picture"
      ? null
      : undefined;

const normalizeStudioChrome = (state: StudioChromeState): StudioChromeState => state.surfaceMode === "preview"
  ? { ...state, assetTray: null, editorPanel: null, textControl: null }
  : { ...state, previewPanel: null };
