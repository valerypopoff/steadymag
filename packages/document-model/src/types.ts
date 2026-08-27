import { Type, type Static } from "@sinclair/typebox";

export const LayoutNameSchema = Type.Union([
  Type.Literal("desktop"),
  Type.Literal("mobile")
]);
export type LayoutName = Static<typeof LayoutNameSchema>;

const SlugSchema = Type.String({
  minLength: 1,
  pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$"
});

export const GeometrySchema = Type.Object({
  x: Type.Number(),
  y: Type.Number(),
  width: Type.Number({ minimum: 1 }),
  height: Type.Number({ minimum: 1 }),
  rotation: Type.Number(),
  // Optional so existing schema-v5 documents keep validating. Resolution makes
  // both values concrete false defaults for renderers and editor gestures.
  flipX: Type.Optional(Type.Boolean()),
  flipY: Type.Optional(Type.Boolean()),
  zIndex: Type.Integer(),
  opacity: Type.Number({ minimum: 0, maximum: 1 })
});
export type Geometry = Static<typeof GeometrySchema>;

export const WidgetOverrideSchema = Type.Partial(
  Type.Intersect([
    GeometrySchema,
    Type.Object({ visible: Type.Boolean() })
  ])
);
export type WidgetOverride = Static<typeof WidgetOverrideSchema>;

const LayoutOverridesSchema = Type.Partial(
  Type.Object({
    mobile: WidgetOverrideSchema
  })
);

const BaseWidgetSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  geometry: GeometrySchema,
  visible: Type.Boolean(),
  // Optional so every existing document retains its unlocked behaviour. A
  // locked widget remains fully editable; the Canvas only blocks pointer moves.
  locked: Type.Optional(Type.Boolean()),
  layoutOverrides: LayoutOverridesSchema
});

/** A persisted colour override for one contiguous section of a Text widget. */
export const TextColorRangeSchema = Type.Object({
  start: Type.Integer({ minimum: 0 }),
  end: Type.Integer({ minimum: 1 }),
  color: Type.String({ pattern: "^#[0-9A-Fa-f]{6}$" })
});
export type TextColorRange = Static<typeof TextColorRangeSchema>;

export const TextTagSchema = Type.Union([Type.Literal("h1"), Type.Literal("h2"), Type.Literal("p")]);
export const TextContentSchema = Type.Object({
  text: Type.String(),
  // An omitted value means every character inherits style.color. Keeping this
  // additive preserves existing schema-v5 documents unchanged.
  colorRanges: Type.Optional(Type.Array(TextColorRangeSchema)),
  tag: TextTagSchema,
  language: Type.Optional(Type.String())
});
export const TextWidgetStyleSchema = Type.Object({
  color: Type.String(),
  fontFamily: Type.String(),
  fontId: Type.Optional(Type.String({ minLength: 1 })),
  fontSize: Type.Number({ minimum: 1 }),
  lineHeight: Type.Number({ minimum: 0.5 }),
  letterSpacing: Type.Number(),
  // Keep numeric incoming values numeric when this schema is reused by Fastify/Ajv.
  // The string branch remains only for legacy documents without a catalogue font ID.
  fontWeight: Type.Union([Type.Number(), Type.String()]),
  // Optional defaults preserve existing documents: text used auto height and
  // top alignment before the Readymag-style resizing modes were exposed.
  sizing: Type.Optional(Type.Union([Type.Literal("auto"), Type.Literal("fixed")])),
  verticalAlign: Type.Optional(Type.Union([Type.Literal("top"), Type.Literal("bottom")])),
  textAlign: Type.Optional(Type.Union([
    Type.Literal("left"),
    Type.Literal("center"),
    Type.Literal("right"),
    Type.Literal("justify")
  ]))
});

export const TextWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("text"),
    content: TextContentSchema,
    style: TextWidgetStyleSchema
  })
]);

export const ShapeKindSchema = Type.Union([Type.Literal("rectangle"), Type.Literal("ellipse")]);
export const ShapeContentSchema = Type.Object({ shape: ShapeKindSchema });
export const ShapeWidgetStyleSchema = Type.Object({
  fill: Type.String(),
  borderRadius: Type.Number({ minimum: 0 })
});

export const ShapeWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("shape"),
    content: ShapeContentSchema,
    style: ShapeWidgetStyleSchema
  })
]);

export const BackgroundFitSchema = Type.Union([Type.Literal("cover"), Type.Literal("contain")]);
export const FocalPointSchema = Type.Object({
  x: Type.Number({ minimum: 0, maximum: 1 }),
  y: Type.Number({ minimum: 0, maximum: 1 })
});
export const PictureContentSchema = Type.Object({
  assetVersionId: Type.String({ minLength: 1 }),
  alt: Type.String(),
  decorative: Type.Boolean()
});
export const PictureWidgetStyleSchema = Type.Object({
  objectFit: BackgroundFitSchema,
  borderRadius: Type.Number({ minimum: 0 }),
  focalPoint: FocalPointSchema
});

export const PictureWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("picture"),
    content: PictureContentSchema,
    style: PictureWidgetStyleSchema
  })
]);

export const WidgetSchema = Type.Union([
  TextWidgetSchema,
  ShapeWidgetSchema,
  PictureWidgetSchema
]);

export type TextWidget = Static<typeof TextWidgetSchema>;
export type ShapeWidget = Static<typeof ShapeWidgetSchema>;
export type PictureWidget = Static<typeof PictureWidgetSchema>;
export type Widget = TextWidget | ShapeWidget | PictureWidget;

export const CanvasSchema = Type.Object({
  width: Type.Number({ minimum: 1 }),
  minHeight: Type.Number({ minimum: 1 }),
  background: Type.String()
});
export type Canvas = Static<typeof CanvasSchema>;

export const PageBackgroundSchema = Type.Union([
  Type.Object({
    type: Type.Literal("color"),
    color: Type.String()
  }),
  Type.Object({
    type: Type.Literal("image"),
    assetVersionId: Type.String({ minLength: 1 }),
    fit: BackgroundFitSchema,
    focalPoint: FocalPointSchema,
    // Optional so schema-v3 image backgrounds remain valid; new image choices
    // always persist both values and therefore retain their solid base layer.
    color: Type.Optional(Type.String()),
    opacity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 }))
  }),
  Type.Object({
    type: Type.Literal("slideshow"),
    assetVersionIds: Type.Array(Type.String({ minLength: 1 }), { minItems: 1, maxItems: 20 }),
    fit: BackgroundFitSchema,
    focalPoint: FocalPointSchema,
    intervalMs: Type.Integer({ minimum: 1_000, maximum: 60_000 })
  }),
  Type.Object({
    type: Type.Literal("video"),
    assetVersionId: Type.String({ minLength: 1 }),
    fit: BackgroundFitSchema
  })
]);
export type PageBackground = Static<typeof PageBackgroundSchema>;

export const PageGuidesSchema = Type.Object({
  scaleLayout: Type.Boolean(),
  scaleLimit: Type.Number({ minimum: 240, maximum: 20_000 }),
  showVertical: Type.Boolean(),
  showHorizontal: Type.Boolean(),
  showGrid: Type.Boolean(),
  snap: Type.Boolean(),
  showSizes: Type.Boolean(),
  columns: Type.Integer({ minimum: 1, maximum: 24 }),
  gutter: Type.Number({ minimum: 0, maximum: 200 }),
  margin: Type.Number({ minimum: 0, maximum: 1_000 }),
  horizontalStep: Type.Number({ minimum: 4, maximum: 500 }),
  gridColumns: Type.Integer({ minimum: 1, maximum: 96 }),
  gridRowSize: Type.Number({ minimum: 4, maximum: 1_000 })
});
export type PageGuides = Static<typeof PageGuidesSchema>;

/**
 * Project colours are deliberately stored as fixed slots rather than a compact
 * list. That makes dragging a swatch into an empty prominent slot durable
 * without inventing a second, picker-local ordering format.
 */
export const projectColorLibrarySlotCount = 22;
const ProjectColorSchema = Type.String({ pattern: "^#[0-9a-fA-F]{6}$" });
export const ProjectColorLibrarySchema = Type.Array(
  Type.Union([ProjectColorSchema, Type.Null()]),
  { minItems: projectColorLibrarySlotCount, maxItems: projectColorLibrarySlotCount }
);
export type ProjectColorLibrary = Static<typeof ProjectColorLibrarySchema>;

export const PageSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  slug: SlugSchema,
  metadata: Type.Object({
    title: Type.String(),
    description: Type.String()
  }),
  canvas: CanvasSchema,
  mobileCanvasOverride: Type.Optional(Type.Partial(CanvasSchema)),
  background: PageBackgroundSchema,
  guides: PageGuidesSchema,
  widgets: Type.Array(WidgetSchema)
});
export type Page = Static<typeof PageSchema>;

export const ProjectDocumentSchema = Type.Object({
  schemaVersion: Type.Literal(5),
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  slug: SlugSchema,
  pages: Type.Array(PageSchema, { minItems: 1 }),
  settings: Type.Object({
    language: Type.String(),
    colorLibrary: ProjectColorLibrarySchema
  })
});
export type ProjectDocument = Static<typeof ProjectDocumentSchema>;

export interface AssetVariant {
  width: number;
  height: number;
}

export interface PictureAssetManifestEntry {
  kind: "image";
  assetVersionId: string;
  width: number;
  height: number;
  variants: AssetVariant[];
}

export interface VideoAssetManifestEntry {
  kind: "video";
  assetVersionId: string;
  mimeType: "video/mp4";
}

export type MediaAssetManifestEntry = PictureAssetManifestEntry | VideoAssetManifestEntry;

export interface AssetManifest {
  images: PictureAssetManifestEntry[];
  videos: VideoAssetManifestEntry[];
}

export type AssetRenderContext = Readonly<Record<string, MediaAssetManifestEntry>>;

export interface ResolvedWidgetBase {
  id: string;
  name: string;
  type: Widget["type"];
  geometry: Geometry;
  visible: boolean;
}

export type ResolvedWidget =
  | (ResolvedWidgetBase & Omit<TextWidget, "geometry" | "visible" | "layoutOverrides" | "id" | "name">)
  | (ResolvedWidgetBase & Omit<ShapeWidget, "geometry" | "visible" | "layoutOverrides" | "id" | "name">)
  | (ResolvedWidgetBase & Omit<PictureWidget, "geometry" | "visible" | "layoutOverrides" | "id" | "name">);

export interface ResolvedPage {
  id: string;
  title: string;
  slug: string;
  metadata: Page["metadata"];
  canvas: Canvas;
  background: PageBackground;
  guides: PageGuides;
  layout: LayoutName;
  widgets: ResolvedWidget[];
}
