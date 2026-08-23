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
  layoutOverrides: LayoutOverridesSchema
});

export const TextWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("text"),
    content: Type.Object({
      text: Type.String(),
      tag: Type.Union([Type.Literal("h1"), Type.Literal("h2"), Type.Literal("p")]),
      language: Type.Optional(Type.String())
    }),
    style: Type.Object({
      color: Type.String(),
      fontFamily: Type.String(),
      fontId: Type.Optional(Type.String({ minLength: 1 })),
      fontSize: Type.Number({ minimum: 1 }),
      lineHeight: Type.Number({ minimum: 0.5 }),
      letterSpacing: Type.Number(),
      // Keep numeric incoming values numeric when this schema is reused by Fastify/Ajv.
      // The string branch remains only for legacy documents without a catalogue font ID.
      fontWeight: Type.Union([Type.Number(), Type.String()]),
      textAlign: Type.Optional(Type.Union([
        Type.Literal("left"),
        Type.Literal("center"),
        Type.Literal("right"),
        Type.Literal("justify")
      ]))
    })
  })
]);

export const ShapeWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("shape"),
    content: Type.Object({
      shape: Type.Union([Type.Literal("rectangle"), Type.Literal("ellipse")])
    }),
    style: Type.Object({
      fill: Type.String(),
      borderRadius: Type.Number({ minimum: 0 })
    })
  })
]);

export const PictureWidgetSchema = Type.Intersect([
  BaseWidgetSchema,
  Type.Object({
    type: Type.Literal("picture"),
    content: Type.Object({
      assetVersionId: Type.String({ minLength: 1 }),
      alt: Type.String(),
      decorative: Type.Boolean()
    }),
    style: Type.Object({
      objectFit: Type.Union([Type.Literal("cover"), Type.Literal("contain")]),
      borderRadius: Type.Number({ minimum: 0 }),
      focalPoint: Type.Object({
        x: Type.Number({ minimum: 0, maximum: 1 }),
        y: Type.Number({ minimum: 0, maximum: 1 })
      })
    })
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
  widgets: Type.Array(WidgetSchema)
});
export type Page = Static<typeof PageSchema>;

export const ProjectDocumentSchema = Type.Object({
  schemaVersion: Type.Literal(2),
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  slug: SlugSchema,
  pages: Type.Array(PageSchema, { minItems: 1 }),
  settings: Type.Object({
    language: Type.String()
  })
});
export type ProjectDocument = Static<typeof ProjectDocumentSchema>;

export interface AssetVariant {
  width: number;
  height: number;
}

export interface PictureAssetManifestEntry {
  assetVersionId: string;
  width: number;
  height: number;
  variants: AssetVariant[];
}

export interface AssetManifest {
  images: PictureAssetManifestEntry[];
}

export type AssetRenderContext = Readonly<Record<string, PictureAssetManifestEntry>>;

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
  layout: LayoutName;
  widgets: ResolvedWidget[];
}
