import type { ReactElement } from "react";

import type { ResolvedWidget } from "@steadymag/document-model";

import { widgetPresentationStyle } from "./widget-presentation.js";

export const ShapeWidget = ({ widget }: { widget: Extract<ResolvedWidget, { type: "shape" }> }): ReactElement => (
  <div
    aria-hidden="true"
    className="sm-widget"
    data-widget-id={widget.id}
    style={{
      ...widgetPresentationStyle(widget.geometry),
      background: widget.style.fill,
      borderRadius: widget.content.shape === "ellipse" ? "50%" : `${widget.style.borderRadius}px`
    }}
  />
);
