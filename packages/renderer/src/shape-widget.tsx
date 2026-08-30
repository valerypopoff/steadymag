import type { ReactElement } from "react";

import type { ResolvedWidget } from "@steadymag/document-model";

import { widgetPresentationStyle, widgetStickyDataAttributes, widgetViewportAnchorDataAttributes } from "./widget-presentation.js";

export const ShapeWidget = ({ widget }: { widget: Extract<ResolvedWidget, { type: "shape" }> }): ReactElement => (
  <div
    aria-hidden="true"
    className="sm-widget"
    {...widgetStickyDataAttributes(widget.viewportAnchor ? undefined : widget.stickyEdges, widget.geometry)}
    {...widgetViewportAnchorDataAttributes(widget.viewportAnchor)}
    data-widget-id={widget.id}
    id={widget.id}
    style={{
      ...widgetPresentationStyle(widget.geometry, widget.viewportAnchor ? undefined : widget.stickyEdges),
      background: widget.style.fill,
      borderRadius: widget.content.shape === "ellipse" ? "50%" : `${widget.style.borderRadius}px`
    }}
  />
);
