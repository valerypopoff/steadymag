import type { ReactElement } from "react";

import type { Widget } from "@steadymag/document-model";

import type { EditorDockIconName, EditorUtilityDockIconName } from "./studio-types.js";

export const EditorDockIcon = ({ name, pageCount = 1 }: { name: EditorDockIconName; pageCount?: number }): ReactElement => {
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

export const EditorUtilityDockIcon = ({ name }: { name: EditorUtilityDockIconName }): ReactElement => {
  if (name === "guides") {
    return <svg aria-hidden="true" className="editor-utility-dock-icon" viewBox="0 0 32 32"><path d="M8 4v24M16 4v24M24 4v24" /></svg>;
  }
  return <svg aria-hidden="true" className="editor-utility-dock-icon" viewBox="0 0 32 32"><path d="M6 8h20M6 16h20M6 24h20" /><circle cx="12" cy="8" r="2.2" /><circle cx="21" cy="16" r="2.2" /><circle cx="15" cy="24" r="2.2" /></svg>;
};

export const EditorPreviewIcon = (): ReactElement => <svg aria-hidden="true" className="editor-preview-icon" viewBox="0 0 36 36"><path d="M3.5 18s5.4-9 14.5-9 14.5 9 14.5 9-5.4 9-14.5 9S3.5 18 3.5 18Z" /><circle cx="18" cy="18" r="5.5" /></svg>;

export type WidgetIconKind = "text" | "picture" | "rectangle" | "ellipse";

export const widgetIconKind = (widget: Widget): WidgetIconKind => {
  if (widget.type === "text") return "text";
  if (widget.type === "picture") return "picture";
  const shape = widget.content.shape;
  return shape === "ellipse" ? "ellipse" : "rectangle";
};

export const WidgetTypeIcon = ({ className, kind }: { className: string; kind: WidgetIconKind }): ReactElement => {
  const icon = {
    text: { className: "text-symbol", symbol: "T" },
    picture: { className: "picture-symbol", symbol: "▧" },
    rectangle: { className: "shape-symbol", symbol: "■" },
    ellipse: { className: "ellipse-symbol", symbol: "●" }
  }[kind];
  return <span aria-hidden="true" className={`${className} ${icon.className}`}>{icon.symbol}</span>;
};

export const PreviewSettingsIcon = (): ReactElement => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="m12.7 4.8 14.6 0 7.3 7.3v15.8l-7.3 7.3H12.7l-7.3-7.3V12.1l7.3-7.3Z" /><path d="M10.2 20s3.6-5.5 9.8-5.5 9.8 5.5 9.8 5.5-3.6 5.5-9.8 5.5-9.8-5.5-9.8-5.5Z" /><circle cx="20" cy="20" r="3.1" /></svg>;
export const PreviewShareIcon = (): ReactElement => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="M20 30V5" /><path d="m11.5 13.5L20 5l8.5 8.5" /><path d="M8 19.5v13h24v-13" /></svg>;
export const PreviewEditIcon = (): ReactElement => <svg aria-hidden="true" className="preview-control-icon" viewBox="0 0 40 40"><path d="m9 31 4.2-10.1L27.1 7l5.9 5.9-13.9 13.9L9 31Z" /><path d="m23.5 10.6 5.9 5.9" /></svg>;
export const LayerVisibilityIcon = ({ visible }: { visible: boolean }): ReactElement => <svg aria-hidden="true" className="layer-action-icon" viewBox="0 0 24 24">
  <path d="M2.7 12s3.4-5.6 9.3-5.6 9.3 5.6 9.3 5.6-3.4 5.6-9.3 5.6S2.7 12 2.7 12Z" />
  <circle cx="12" cy="12" r="2.9" />
  {!visible && <path d="m4.1 4.1 15.8 15.8" />}
</svg>;
export const LayerLockIcon = ({ locked }: { locked: boolean }): ReactElement => <svg aria-hidden="true" className="layer-action-icon" viewBox="0 0 24 24">
  <rect height="10.4" rx="1.6" width="12.2" x="5.9" y="10.3" />
  <path d={locked ? "M8.6 10.3V7.6a3.4 3.4 0 0 1 6.8 0v2.7" : "M8.6 10.3V7.6a3.4 3.4 0 0 1 6.2-1.9"} />
</svg>;
