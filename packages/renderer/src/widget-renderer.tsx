import type { ReactElement } from "react";

import type { AssetRenderContext, ResolvedWidget } from "@steadymag/document-model";

import { PictureWidget } from "./picture-widget.js";
import { ShapeWidget } from "./shape-widget.js";
import { TextWidget } from "./text-widget.js";
import type { AssetUrlFor } from "./viewer-types.js";

export const ViewerWidget = ({
  widget,
  assets,
  assetUrlFor
}: {
  widget: ResolvedWidget;
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
}): ReactElement => {
  if (widget.type === "text") return <TextWidget widget={widget} />;
  if (widget.type === "shape") return <ShapeWidget widget={widget} />;
  return <PictureWidget assetUrlFor={assetUrlFor} assets={assets} widget={widget} />;
};
