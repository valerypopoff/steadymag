import type { ReactElement } from "react";

import type {
  EditableGeometryProperty,
  LayoutName,
  PictureStylePatch,
  PictureWidget,
  ProjectColorLibrary,
  ResolvedWidget,
  ShapeStylePatch,
  ShapeWidget,
  Widget
} from "@steadymag/document-model";
import { editableGeometryProperties } from "@steadymag/document-model/geometry";

import { FloatingPanel } from "./studio-primitives.js";
import { PictureInspector, ShapeInspector } from "./widget-inspectors.js";

/**
 * Generic Shape/Picture property surface. It owns no command construction so
 * the caller can apply compatible edits to the selected batch atomically.
 */
export const WidgetPropertiesPanel = ({
  busy,
  colorLibrary,
  draftVersion,
  layout,
  onChoosePictureImage,
  onPreviewShapeStyle,
  onSaveGeometry,
  onSaveColorLibrary,
  onSavePictureContent,
  onSavePictureStyle,
  onSaveShapeStyle,
  resolvedWidget,
  selectedPictureCount,
  selectedWidgetCount,
  widget
}: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  draftVersion: number;
  layout: LayoutName;
  onChoosePictureImage: () => void;
  onPreviewShapeStyle: (patch: Omit<ShapeStylePatch, "type"> | null) => void;
  onSaveGeometry: (property: EditableGeometryProperty, value: number) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSavePictureContent: (patch: { alt?: string; decorative?: boolean }) => void;
  onSavePictureStyle: (patch: Omit<PictureStylePatch, "type">) => void;
  onSaveShapeStyle: (patch: Omit<ShapeStylePatch, "type">) => void;
  resolvedWidget: ResolvedWidget | null | undefined;
  selectedPictureCount: number;
  selectedWidgetCount: number;
  widget: Widget | null | undefined;
}): ReactElement => <FloatingPanel ariaLabel="Widget properties" className="editor-panel-right panel-origin-inspector inspector-panel">
  <header><h2>{selectedWidgetCount > 1 ? `${selectedWidgetCount} ${widget?.type ?? "widget"}s` : widget?.name ?? "Properties"}</h2><span>{layout}</span></header>
  {widget && resolvedWidget ? (
    <section className="property-group">
      {widget.type === "shape" && <ShapeInspector
        busy={busy}
        colorLibrary={colorLibrary}
        onPreviewStyle={onPreviewShapeStyle}
        onSaveColorLibrary={onSaveColorLibrary}
        onSaveStyle={onSaveShapeStyle}
        widget={widget as ShapeWidget}
      />}
      {widget.type === "picture" && (
        <PictureInspector
          batch={selectedPictureCount > 1}
          busy={busy}
          draftVersion={draftVersion}
          onChooseImage={onChoosePictureImage}
          onSaveContent={onSavePictureContent}
          onSaveStyle={onSavePictureStyle}
          widget={widget as PictureWidget}
        />
      )}
      {selectedWidgetCount === 1 && <>
        <h3>Geometry</h3>
        <div className="geometry-grid">
          {editableGeometryProperties.map((property) => (
            <label key={property}>
              {property}
              <input
                defaultValue={resolvedWidget.geometry[property]}
                key={`${widget.id}-${layout}-${property}-${draftVersion}`}
                min={property === "width" || property === "height" ? 1 : undefined}
                onBlur={(event) => onSaveGeometry(property, Number(event.currentTarget.value))}
                step={property === "rotation" ? 1 : "any"}
                type="number"
              />
            </label>
          ))}
        </div>
      </>}
    </section>
  ) : <p className="no-selection">Select a widget on the canvas or in Layers to edit it.</p>}
</FloatingPanel>;
