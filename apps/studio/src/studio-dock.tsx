import type { ReactElement } from "react";

import { EditorDockIcon, EditorPreviewIcon, EditorUtilityDockIcon } from "./studio-icons.js";
import { EditorControlTip } from "./studio-primitives.js";
import type { EditorPanel } from "./studio-types.js";

export const StudioDock = ({
  busy,
  editorPanel,
  onHome,
  onOpenPreview,
  onTogglePanel,
  pageCount
}: {
  busy: boolean;
  editorPanel: EditorPanel;
  onHome: () => void;
  onOpenPreview: () => void;
  onTogglePanel: (panel: Exclude<EditorPanel, null>) => void;
  pageCount: number;
}): ReactElement => <>
  <button aria-label="Back to projects" className="editor-home-button" onClick={onHome} type="button">S<EditorControlTip label="Projects" /></button>
  <nav aria-label="Editor panels" className="editor-dock editor-dock-left">
    <button aria-label="Pages" aria-pressed={editorPanel === "pages"} onClick={() => onTogglePanel("pages")} type="button"><EditorDockIcon name="pages" pageCount={pageCount} /><EditorControlTip label="Pages (M)" /></button>
    <button aria-label="Devices" aria-pressed={editorPanel === "devices"} onClick={() => onTogglePanel("devices")} type="button"><EditorDockIcon name="devices" /><EditorControlTip label="Devices (D)" /></button>
    <button aria-label="Layers" aria-pressed={editorPanel === "layers"} onClick={() => onTogglePanel("layers")} type="button"><EditorDockIcon name="layers" /><EditorControlTip label="Layers (Q)" /></button>
    <button aria-label="Widgets" aria-pressed={editorPanel === "widgets"} onClick={() => onTogglePanel("widgets")} type="button"><EditorDockIcon name="widgets" /><EditorControlTip label="Add widget (W)" /></button>
  </nav>
  <nav aria-label="Canvas tools" className="editor-dock editor-dock-right">
    <button aria-label="Guides" aria-pressed={editorPanel === "guides"} onClick={() => onTogglePanel("guides")} type="button"><EditorUtilityDockIcon name="guides" /><EditorControlTip label="Grid and Layout" /></button>
    <button aria-label="Project settings" aria-pressed={editorPanel === "settings"} onClick={() => onTogglePanel("settings")} type="button"><EditorUtilityDockIcon name="settings" /><EditorControlTip label="Project settings" /></button>
  </nav>
  <button aria-label="Preview" aria-pressed={false} className="editor-preview-button" disabled={busy} onClick={onOpenPreview} type="button"><EditorPreviewIcon /><EditorControlTip label="Preview (P)" /></button>
</>;
