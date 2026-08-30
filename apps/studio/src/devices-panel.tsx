import type { ReactElement } from "react";

import type { LayoutName } from "@steadymag/document-model";

import { FloatingPanel } from "./studio-primitives.js";

/** Presentation-only device switcher; sparse layout persistence stays in StudioApp. */
export const DevicesPanel = ({
  desktopWidth,
  layout,
  mobileWidth,
  onLayoutChange
}: {
  desktopWidth: number;
  layout: LayoutName;
  mobileWidth: number;
  onLayoutChange: (layout: LayoutName) => void;
}): ReactElement => <FloatingPanel ariaLabel="Devices" className="editor-panel-left panel-origin-devices devices-panel">
  <header><h2>Devices</h2><span>D</span></header>
  <button aria-label="Desktop" aria-pressed={layout === "desktop"} onClick={() => onLayoutChange("desktop")} type="button"><small>{desktopWidth}</small><span>▱</span><strong>Primary</strong></button>
  <button aria-label="Mobile" aria-pressed={layout === "mobile"} onClick={() => onLayoutChange("mobile")} type="button"><small>{mobileWidth}</small><span>▯</span><strong>Mobile</strong></button>
  <p>Each device keeps sparse geometry overrides while sharing content.</p>
</FloatingPanel>;
