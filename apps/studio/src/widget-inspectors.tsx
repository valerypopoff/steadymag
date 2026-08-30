import type { ReactElement } from "react";

import type { PictureStylePatch, PictureWidget, ProjectColorLibrary, ShapeStylePatch, ShapeWidget } from "@steadymag/document-model";

import { ColorPicker } from "./color-picker.js";
import { saveBoundedStyle, saveFiniteStyle } from "./style-number.js";

export const ShapeInspector = ({
  busy,
  colorLibrary,
  onPreviewStyle,
  onSaveColorLibrary,
  onSaveStyle,
  widget
}: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  onPreviewStyle: (patch: Omit<ShapeStylePatch, "type"> | null) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveStyle: (patch: Omit<ShapeStylePatch, "type">) => void;
  widget: ShapeWidget;
}): ReactElement => <>
  <div className="style-grid">
    <label>
      Shape type
      <select disabled={busy} onChange={(event) => onSaveStyle({ shape: event.target.value as ShapeWidget["content"]["shape"] })} value={widget.content.shape}>
        <option value="rectangle">Rectangle</option>
        <option value="ellipse">Ellipse</option>
      </select>
    </label>
    <label>
      Corner radius
      <input defaultValue={widget.style.borderRadius} disabled={busy} min={0} onBlur={(event) => saveFiniteStyle(event.currentTarget.value, widget.style.borderRadius, (value) => onSaveStyle({ borderRadius: value }))} step="any" type="number" />
    </label>
  </div>
  <section aria-label="Shape fill color controls" className="shape-fill-control">
    <h3>Fill</h3>
    <ColorPicker
      busy={busy}
      color={widget.style.fill}
      colorLibrary={colorLibrary}
      onCancel={() => onPreviewStyle(null)}
      onChange={(fill) => onSaveStyle({ fill })}
      onPreview={(fill) => onPreviewStyle({ fill })}
      onSaveColorLibrary={onSaveColorLibrary}
      subject="shape"
    />
  </section>
</>;

export const PictureInspector = ({
  batch,
  busy,
  draftVersion,
  onChooseImage,
  onSaveContent,
  onSaveStyle,
  widget
}: {
  batch: boolean;
  busy: boolean;
  draftVersion: number;
  onChooseImage: () => void;
  onSaveContent: (patch: { alt?: string; decorative?: boolean }) => void;
  onSaveStyle: (patch: Omit<PictureStylePatch, "type">) => void;
  widget: PictureWidget;
}): ReactElement => <>
  {!batch && <button className="button button-quiet" disabled={busy} onClick={onChooseImage} type="button">Choose image</button>}
  <div className="style-grid">
    {!batch && <>
      <label>
        Alternative text
        <input
          defaultValue={widget.content.alt}
          disabled={busy || widget.content.decorative}
          key={`${widget.id}-alt-${draftVersion}`}
          onBlur={(event) => {
            if (event.currentTarget.value !== widget.content.alt) onSaveContent({ alt: event.currentTarget.value });
          }}
          type="text"
        />
      </label>
      <label>
        Decorative image
        <input checked={widget.content.decorative} disabled={busy} onChange={(event) => onSaveContent({ decorative: event.currentTarget.checked })} type="checkbox" />
      </label>
    </>}
    <label>
      Image fit
      <select disabled={busy} onChange={(event) => onSaveStyle({ objectFit: event.target.value as PictureWidget["style"]["objectFit"] })} value={widget.style.objectFit}>
        <option value="cover">Cover</option>
        <option value="contain">Contain</option>
      </select>
    </label>
    <label>
      Focal X
      <input defaultValue={widget.style.focalPoint.x} disabled={busy} key={`${widget.id}-focal-x-${draftVersion}`} max={1} min={0} onBlur={(event) => saveBoundedStyle(event.currentTarget.value, widget.style.focalPoint.x, (x) => onSaveStyle({ focalPoint: { ...widget.style.focalPoint, x } }))} step="0.01" type="number" />
    </label>
    <label>
      Focal Y
      <input defaultValue={widget.style.focalPoint.y} disabled={busy} key={`${widget.id}-focal-y-${draftVersion}`} max={1} min={0} onBlur={(event) => saveBoundedStyle(event.currentTarget.value, widget.style.focalPoint.y, (y) => onSaveStyle({ focalPoint: { ...widget.style.focalPoint, y } }))} step="0.01" type="number" />
    </label>
  </div>
</>;
