import type { ReactElement } from "react";

import type { LayoutName } from "@steadymag/document-model";

import { FloatingPanel } from "./studio-primitives.js";

/** Project metadata presentation. Publishing remains a caller-owned operation. */
export const ProjectSettingsPanel = ({
  busy,
  layout,
  name,
  onPublish,
  publicViewerOrigin,
  published,
  slug
}: {
  busy: boolean;
  layout: LayoutName;
  name: string;
  onPublish: () => void;
  publicViewerOrigin: string;
  published: boolean;
  slug: string;
}): ReactElement => <FloatingPanel ariaLabel="Project settings" className="editor-panel-right panel-origin-settings project-settings-panel">
  <header><h2>Project settings</h2></header>
  <dl>
    <div><dt>Title</dt><dd>{name}</dd></div>
    <div><dt>URL</dt><dd>{publicViewerOrigin.replace(/^https?:\/\//, "")}/p/{slug}</dd></div>
    <div><dt>Status</dt><dd>{published ? "Published" : "Unpublished"}</dd></div>
    <div><dt>Layout</dt><dd>{layout}</dd></div>
  </dl>
  <div className="settings-spacer" />
  <button className="settings-row" disabled type="button">Code <span>Planned</span></button>
  <button className="settings-row" disabled type="button">Domain <span>Planned</span></button>
  <button className="settings-row" disabled type="button">Export <span>Planned</span></button>
  <button className="button publish-button" disabled={busy} onClick={onPublish} type="button">Publish revision</button>
  <a className="button button-quiet" href={`${publicViewerOrigin}/p/${slug}`} rel="noreferrer" target="_blank">Open Viewer</a>
</FloatingPanel>;
