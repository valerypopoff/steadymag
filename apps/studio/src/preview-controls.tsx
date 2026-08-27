import type { ReactElement } from "react";

import { PreviewEditIcon, PreviewSettingsIcon, PreviewShareIcon } from "./studio-icons.js";
import { EditorControlTip } from "./studio-primitives.js";
import type { PreviewDevice, PreviewOptions, PreviewPanel } from "./studio-types.js";

export const PreviewControls = ({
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
}): ReactElement => <>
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
    <button aria-pressed={options.stackPages} className="preview-stack-button" onClick={() => onToggleOption("stackPages", !options.stackPages)} type="button">Stack all pages vertically</button>
    <button aria-label="Navigation arrows" aria-pressed={options.navigationArrows} className="preview-navigation-button" onClick={() => onToggleOption("navigationArrows", !options.navigationArrows)} type="button"><span>Navigation<br />arrows</span></button>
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
}): ReactElement => <div className={`preview-toggle${variant ? ` is-${variant}` : ""}`}>
  <span>{label}</span>
  <button aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} role="switch" type="button"><i /></button>
</div>;
