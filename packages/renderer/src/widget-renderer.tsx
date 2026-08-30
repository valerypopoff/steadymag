import type { ReactElement } from "react";

import { linkStyleForId, type AssetRenderContext, type ProjectLinkStyleLibrary, type ResolvedWidget } from "@steadymag/document-model";

import { PictureWidget } from "./picture-widget.js";
import { ShapeWidget } from "./shape-widget.js";
import { TextWidget } from "./text-widget.js";
import type { AssetUrlFor, TextLinkHrefFor } from "./viewer-types.js";

export const ViewerWidget = ({
  widget,
  assets,
  assetUrlFor,
  linkStyles,
  textLinkHrefFor
}: {
  widget: ResolvedWidget;
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
  linkStyles?: ProjectLinkStyleLibrary;
  textLinkHrefFor?: TextLinkHrefFor;
}): ReactElement => {
  if (widget.type === "text") {
    const cursorAsset = widget.cursor ? assets[widget.cursor.assetVersionId] : undefined;
    const cursorUrl = cursorAsset?.kind === "image" && cursorAsset.variants.length > 0
      ? assetUrlFor(cursorAsset, cursorAsset.variants[0]!.width)
      : undefined;
    return <TextWidget {...(cursorUrl ? { cursorUrl } : {})} {...(textLinkHrefFor ? { linkHrefFor: textLinkHrefFor } : {})} linkStyle={linkStyleForId(widget.style.linkStyleId, linkStyles)} widget={widget} />;
  }
  if (widget.type === "shape") return <ShapeWidget widget={widget} />;
  return <PictureWidget assetUrlFor={assetUrlFor} assets={assets} widget={widget} />;
};
