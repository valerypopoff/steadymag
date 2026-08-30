export type SurfaceMode = "canvas" | "preview";
export type PreviewPanel = "settings" | "share" | null;
export type PreviewDevice = "desktop" | "tablet" | "mobile";
export type TextControl = "edit-menu" | "typography" | "edit-align" | "text-advanced" | "text-insert" | "text-link" | "text-columns" | "text-color" | "text-shadow" | "text-animation" | "custom-cursor" | "position" | "text-preset" | "align" | "object-align" | "rotate" | null;
export type EditorPanel = "pages" | "devices" | "layers" | "widgets" | "background" | "guides" | "settings" | "inspector" | null;
export type EditorDockIconName = "pages" | "devices" | "layers" | "widgets";
export type EditorUtilityDockIconName = "guides" | "settings";

export interface PreviewOptions {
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

export const initialPreviewOptions = (): PreviewOptions => ({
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
