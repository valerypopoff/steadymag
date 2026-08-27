/**
 * Named coordinate spaces keep Canvas pointer math auditable:
 *
 * - client pixels are supplied by Pointer Events;
 * - scaled design pixels are the rendered stage rectangle;
 * - design pixels are the durable document geometry.
 *
 * Geometry is always persisted in design pixels. No caller should divide by a
 * Canvas scale factor itself; use this adapter at the DOM boundary.
 */
export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasViewportSize {
  height: number;
  width: number;
}

export const designPointFromClient = (
  client: CanvasPoint,
  stageBounds: Pick<DOMRect, "left" | "top">,
  designScale: number
): CanvasPoint => ({
  x: (client.x - stageBounds.left) / designScale,
  y: (client.y - stageBounds.top) / designScale
});

/** The scaled size of a durable design-pixel measurement. */
export const scaledDesignLength = (designPixels: number, designScale: number): number =>
  designPixels * designScale;
