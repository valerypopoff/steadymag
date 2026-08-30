import { useState } from "react";

import type { LayoutName, PageGuides } from "@steadymag/document-model";

import { saveFiniteStyle } from "./style-number.js";

export const GuidesPanel = ({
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
