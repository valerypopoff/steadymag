import type { ReactElement } from "react";

import type { ProjectWidgetPreset } from "@steadymag/document-model";

import { WidgetTypeIcon } from "./studio-icons.js";
import { FloatingPanel } from "./studio-primitives.js";

export type WidgetPaletteCreation = "ellipse" | "rectangle" | "text";

/** The palette reports user intent only; Canvas/widget commands remain caller-owned. */
export const WidgetPalettePanel = ({
  busy,
  onCreate,
  onCreatePreset,
  onOpenPicture,
  presets
}: {
  busy: boolean;
  onCreate: (type: WidgetPaletteCreation) => void;
  onCreatePreset: (preset: ProjectWidgetPreset) => void;
  onOpenPicture: () => void;
  presets: readonly ProjectWidgetPreset[];
}): ReactElement => <FloatingPanel ariaLabel="Widgets" className="editor-panel-left is-dark panel-origin-widgets widgets-panel">
  <header><h2>Widgets</h2></header>
  <div className="widget-palette">
    <button aria-label="Text" disabled={busy} onClick={() => onCreate("text")} type="button"><WidgetTypeIcon className="widget-symbol" kind="text" /><strong>Text</strong></button>
    <button aria-label="Picture" disabled={busy} onClick={onOpenPicture} type="button"><WidgetTypeIcon className="widget-symbol" kind="picture" /><strong>Picture</strong></button>
    <button aria-label="Rectangle" disabled={busy} onClick={() => onCreate("rectangle")} type="button"><WidgetTypeIcon className="widget-symbol" kind="rectangle" /><strong>Rectangle</strong></button>
    <button aria-label="Ellipse" disabled={busy} onClick={() => onCreate("ellipse")} type="button"><WidgetTypeIcon className="widget-symbol" kind="ellipse" /><strong>Ellipse</strong></button>
    <button aria-label="Video" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">▶</span><strong>Video</strong></button>
    <button aria-label="Button" disabled title="Planned" type="button"><span className="widget-symbol disabled-symbol">↗</span><strong>Button</strong></button>
  </div>
  <h3>Presets</h3>
  {presets.length === 0
    ? <p>No saved presets yet.</p>
    : <div className="widget-palette-presets">{presets.map((preset) => <button disabled={busy} key={preset.id} onClick={() => onCreatePreset(preset)} type="button">
      <WidgetTypeIcon className="widget-symbol" kind={preset.widget.type === "shape" ? preset.widget.content.shape : preset.widget.type} />
      <strong>{preset.name}</strong>
    </button>)}</div>}
</FloatingPanel>;
