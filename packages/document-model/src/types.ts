import { Type, type Static } from "@sinclair/typebox";

export const LayoutNameSchema = Type.Union([
  Type.Literal("desktop"),
  Type.Literal("mobile")
]);
export type LayoutName = Static<typeof LayoutNameSchema>;

export const WidgetAnimationTriggerSchema = Type.Union([
  Type.Literal("load"),
  Type.Literal("scroll"),
  Type.Literal("hover"),
  Type.Literal("click")
]);
export type WidgetAnimationTrigger = Static<typeof WidgetAnimationTriggerSchema>;

export const WidgetAnimationPresetSchema = Type.Union([
  Type.Literal("fade-scale"),
  Type.Literal("fade-in"),
  Type.Literal("scale-big"),
  Type.Literal("move-fade"),
  Type.Literal("pulse"),
  Type.Literal("rotate")
]);
export type WidgetAnimationPreset = Static<typeof WidgetAnimationPresetSchema>;

/**
 * The first persisted animation format.  It stays valid so projects created
 * before the action editor remain portable; the Studio upgrades it to a
 * timeline the next time an author changes it.
 */
export const WidgetAnimationPresetAnimationSchema = Type.Object({
  trigger: WidgetAnimationTriggerSchema,
  preset: WidgetAnimationPresetSchema
}, { additionalProperties: false });
export type WidgetAnimationPresetAnimation = Static<typeof WidgetAnimationPresetAnimationSchema>;

/** A single transient state which always returns to the authored widget. */
export const WidgetAnimationActionSchema = Type.Union([
  Type.Object({ kind: Type.Literal("move"), x: Type.Number({ minimum: -2_000, maximum: 2_000 }), y: Type.Number({ minimum: -2_000, maximum: 2_000 }) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal("opacity"), opacity: Type.Number({ minimum: 0, maximum: 100 }) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal("rotate"), degrees: Type.Number({ minimum: -3_600, maximum: 3_600 }) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal("scale"), percent: Type.Number({ minimum: 1, maximum: 1_000 }) }, { additionalProperties: false })
]);
export type WidgetAnimationAction = Static<typeof WidgetAnimationActionSchema>;

/** Ordered actions form a small, deterministic animation timeline. */
export const WidgetAnimationTimelineSchema = Type.Object({
  trigger: WidgetAnimationTriggerSchema,
  actions: Type.Array(WidgetAnimationActionSchema, { minItems: 1, maxItems: 32 })
}, { additionalProperties: false });
export type WidgetAnimationTimeline = Static<typeof WidgetAnimationTimelineSchema>;

/**
 * Animation accepts both the original one-click presets and the later action
 * timeline.  The union is deliberately persisted at the same widget field so
 * command history, presets, duplication, and publishing all retain one source
 * of truth instead of maintaining a parallel Studio-only animation state.
 */
export const WidgetAnimationSchema = Type.Union([
  WidgetAnimationPresetAnimationSchema,
  WidgetAnimationTimelineSchema
]);
export type WidgetAnimation = Static<typeof WidgetAnimationSchema>;

export const isWidgetAnimationPreset = (animation: WidgetAnimation): animation is WidgetAnimationPresetAnimation =>
  "preset" in animation;

/** The editable equivalent of a legacy preset, used only when an author opts
 * into changing it.  Every mapped action ends at the widget's own authored
 * opacity/transform, so the temporary animation cannot become saved geometry. */
export const widgetAnimationActions = (animation: WidgetAnimation): readonly WidgetAnimationAction[] => {
  if (!isWidgetAnimationPreset(animation)) return animation.actions;
  switch (animation.preset) {
    case "fade-scale": return [{ kind: "opacity", opacity: 0 }, { kind: "scale", percent: 84 }];
    case "fade-in": return [{ kind: "opacity", opacity: 0 }];
    case "scale-big": return [{ kind: "scale", percent: 128 }];
    case "move-fade": return [{ kind: "opacity", opacity: 0 }, { kind: "move", x: 0, y: 28 }];
    case "pulse": return [{ kind: "scale", percent: 110 }];
    case "rotate": return [{ kind: "rotate", degrees: -16 }];
  }
};

/** The nine viewport anchors exposed by Readymag's root Position control.
 * Unlike ordinary geometry, this is a visitor-facing placement mode: the
 * shared Viewer renders the widget in a viewport overlay while Studio keeps
 * its ordinary authored x/y geometry available for editing. */
export const WidgetViewportAnchorSchema = Type.Union([
  Type.Literal("top-left"),
  Type.Literal("top-center"),
  Type.Literal("top-right"),
  Type.Literal("center-left"),
  Type.Literal("center"),
  Type.Literal("center-right"),
  Type.Literal("bottom-left"),
  Type.Literal("bottom-center"),
  Type.Literal("bottom-right")
]);
export type WidgetViewportAnchor = Static<typeof WidgetViewportAnchorSchema>;

/**
 * A sticky edge stores the authored distance from that edge in canvas units.
 * It is deliberately a widget-level property, like a viewport anchor: the
 * behaviour transfers between layouts while each layout may still override
 * the ordinary editable geometry.
 */
export const WidgetStickyEdgeSchema = Type.Union([
  Type.Literal("top"),
  Type.Literal("right"),
  Type.Literal("bottom"),
  Type.Literal("left")
]);
export type WidgetStickyEdge = Static<typeof WidgetStickyEdgeSchema>;

/** At most one edge on each axis is authored by the command layer. The schema
 * allows a sparse partial object so existing documents remain unaffected and
 * imported documents can retain a valid edge distance without a fake default.
 */
export const WidgetStickyEdgesSchema = Type.Partial(Type.Object({
  top: Type.Number(),
  right: Type.Number(),
  bottom: Type.Number(),
  left: Type.Number()
}, { additionalProperties: false }), { minProperties: 1 });
export type WidgetStickyEdges = Static<typeof WidgetStickyEdgesSchema>;

/** A project image used as the visitor cursor while hovering one widget. */
export const WidgetCursorSchema = Type.Object({
  assetVersionId: Type.String({ minLength: 1 })
});
export type WidgetCursor = Static<typeof WidgetCursorSchema>;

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
  // Visitor dragging is an interaction choice, separate from the Studio-only
  // movement lock above. Omission preserves the static behavior of older
  // documents, and the shared Viewer runtime owns the temporary drag offset.
  draggable: Type.Optional(Type.Boolean()),
  // The root Animation control is intentionally widget-scoped. Omission keeps
  // existing documents static and lets the renderer skip its runtime entirely.
  animation: Type.Optional(WidgetAnimationSchema),
  // A viewport anchor makes the shared Viewer draw this widget in its fixed
  // overlay. Studio deliberately retains x/y geometry for predictable editing.
  viewportAnchor: Type.Optional(WidgetViewportAnchorSchema),
  // The source widget remains authored on its own page and is additionally
  // composed into every other page by the shared Viewer. Omission keeps the
  // local-only behavior of existing documents.
  allPages: Type.Optional(Type.Boolean()),
  // Above Pages is a stronger global-layer intent. It is valid only for an
  // all-pages source and renders over each page's ordinary Canvas subtree.
  // Omission retains the normal per-page z-index ordering.
  abovePages: Type.Optional(Type.Boolean()),
  // Sticky edges retain a distance in authored canvas units. Top/bottom stay
  // page-relative; left/right are promoted to the Viewer’s screen-edge layer.
  stickyEdges: Type.Optional(WidgetStickyEdgesSchema),
  // The custom-cursor image is owned by the existing project asset pipeline;
  // storing an asset id avoids unportable browser-local cursor data.
  cursor: Type.Optional(WidgetCursorSchema),
  layoutOverrides: LayoutOverridesSchema
});

/** A persisted colour override for one contiguous section of a Text widget. */
export const TextColorRangeSchema = Type.Object({
  start: Type.Integer({ minimum: 0 }),
  end: Type.Integer({ minimum: 1 }),
  // Inline ranges use canonical long-form hexadecimal colour. Keeping RGB and
  // RGBA only avoids shorthand-equivalence ambiguity when adjacent ranges are
  // compacted while still allowing the shared picker’s transparency control.
  color: Type.String({ pattern: "^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$" })
});
export type TextColorRange = Static<typeof TextColorRangeSchema>;

/** A bounded inline text treatment. These ranges deliberately remain flat:
 * different kinds may overlap (for example, a bold blue link), while a kind
 * never overlaps itself. That gives the renderer and native editable adapter a
 * stable character-offset contract without introducing a general rich-text
 * tree. */
export const TextMarkKindSchema = Type.Union([
  Type.Literal("bold"),
  Type.Literal("italic"),
  Type.Literal("underline"),
  Type.Literal("line-through"),
  Type.Literal("overline"),
  Type.Literal("superscript"),
  Type.Literal("subscript"),
  Type.Literal("small-caps"),
  Type.Literal("fractions"),
  Type.Literal("ligatures"),
  Type.Literal("stylistic-set-1"),
  Type.Literal("uppercase"),
  Type.Literal("capitalize"),
  Type.Literal("lowercase"),
  Type.Literal("link")
]);
export type TextMarkKind = Static<typeof TextMarkKindSchema>;

const TextMarkBoundsSchema = {
  start: Type.Integer({ minimum: 0 }),
  end: Type.Integer({ minimum: 1 })
};

/** A structural Text-link target whose meaning must survive page renames and
 * reordering. Ordinary external/contact destinations continue to use the
 * compact `href` link mark below for compatibility with existing documents. */
export const TextLinkTargetSchema = Type.Union([
  Type.Object({ type: Type.Literal("page"), pageId: Type.String({ minLength: 1 }) }),
  Type.Object({ type: Type.Literal("anchor"), pageId: Type.String({ minLength: 1 }), widgetId: Type.String({ minLength: 1 }) }),
  Type.Object({ type: Type.Literal("scroll-top") }),
  Type.Object({ type: Type.Literal("go-back") })
]);
export type TextLinkTarget = Static<typeof TextLinkTargetSchema>;

export const TextMarkSchema = Type.Union([
  ...(["bold", "italic", "underline", "line-through", "overline", "superscript", "subscript", "small-caps", "fractions", "ligatures", "stylistic-set-1", "uppercase", "capitalize", "lowercase"] as const)
    .map((kind) => Type.Object({ ...TextMarkBoundsSchema, kind: Type.Literal(kind) })),
  Type.Object({ ...TextMarkBoundsSchema, kind: Type.Literal("link"), href: Type.String({ minLength: 1 }) }),
  Type.Object({ ...TextMarkBoundsSchema, kind: Type.Literal("link"), target: TextLinkTargetSchema })
]);
export type TextMark = Static<typeof TextMarkSchema>;

export const TextTagSchema = Type.Union([Type.Literal("h1"), Type.Literal("h2"), Type.Literal("p")]);
/** CSS's stable text-decoration line combinations, kept canonical so Text
 * styles, direct widget edits, and Viewer output agree exactly. */
export const TextDecorationSchema = Type.Union([
  Type.Literal("none"),
  Type.Literal("underline"),
  Type.Literal("overline"),
  Type.Literal("line-through"),
  Type.Literal("underline overline"),
  Type.Literal("underline line-through"),
  Type.Literal("overline line-through"),
  Type.Literal("underline overline line-through")
]);
export type TextDecoration = Static<typeof TextDecorationSchema>;

/** The inline progression direction for a Text widget. Omission preserves the
 * historic left-to-right browser default without rewriting existing documents. */
export const TextDirectionSchema = Type.Union([Type.Literal("ltr"), Type.Literal("rtl")]);
export type TextDirection = Static<typeof TextDirectionSchema>;

/** Readymag's transform controls map directly to CSS text-transform values. */
export const TextTransformSchema = Type.Union([
  Type.Literal("none"),
  Type.Literal("uppercase"),
  Type.Literal("capitalize"),
  Type.Literal("lowercase")
]);
export type TextTransform = Static<typeof TextTransformSchema>;

/** A durable text-only shadow. Widget geometry opacity remains responsible for
 * whole-object translucency; this value belongs to the authored glyph paint.
 * Interaction booleans intentionally omit their false state so old documents
 * retain the original static shadow behavior. */
export const TextShadowSchema = Type.Object({
  color: Type.String({ pattern: "^#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$" }),
  offsetX: Type.Number(),
  offsetY: Type.Number(),
  blur: Type.Number({ minimum: 0 }),
  showOnHover: Type.Optional(Type.Boolean()),
  moveOnHover: Type.Optional(Type.Boolean()),
  moveOnScroll: Type.Optional(Type.Boolean())
});
export type TextShadow = Static<typeof TextShadowSchema>;

/** The Readymag Advanced Typography list toggle currently creates a bulleted
 * list. Keep a discriminated value rather than a boolean so ordered lists can
 * become a compatible additive option later. */
export const TextListStyleSchema = Type.Union([
  Type.Literal("none"),
  Type.Literal("unordered")
]);
export type TextListStyle = Static<typeof TextListStyleSchema>;

export const TextContentSchema = Type.Object({
  text: Type.String(),
  // An omitted value means every character inherits style.color. Keeping this
  // additive preserves existing schema-v5 documents unchanged.
  colorRanges: Type.Optional(Type.Array(TextColorRangeSchema)),
  // Selection-level emphasis and links use the same character-offset space as
  // colours. Omission keeps existing documents as unmarked plain text.
  marks: Type.Optional(Type.Array(TextMarkSchema)),
  tag: TextTagSchema,
  language: Type.Optional(Type.String())
});
export const TextWidgetStyleSchema = Type.Object({
  color: Type.String(),
  fontFamily: Type.String(),
  fontId: Type.Optional(Type.String({ minLength: 1 })),
  /** A named project or built-in text style. Omission represents “No style”. */
  styleId: Type.Optional(Type.String({ minLength: 1 })),
  /** A project or workspace Link-style definition. Omission uses the durable
   * Default Link Style whenever this Text contains an inline link. */
  linkStyleId: Type.Optional(Type.String({ minLength: 1 })),
  fontSize: Type.Number({ minimum: 1 }),
  // Typography exposes pixel line height, so its 1px lower bound can become
  // smaller than 0.01em for large type. CSS requires this multiplier to be
  // strictly positive, but must not impose an arbitrary em-sized floor.
  lineHeight: Type.Number({ exclusiveMinimum: 0 }),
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
  ])),
  textDirection: Type.Optional(TextDirectionSchema),
  fontStyle: Type.Optional(Type.Union([Type.Literal("normal"), Type.Literal("italic")])),
  textDecoration: Type.Optional(TextDecorationSchema),
  textTransform: Type.Optional(TextTransformSchema),
  // Omission preserves existing one-column Text. A number of columns and its
  // gap are independent so Readymag's two controls do not overwrite each
  // other during a fast scrub.
  columnCount: Type.Optional(Type.Integer({ minimum: 1, maximum: 12 })),
  columnGap: Type.Optional(Type.Number({ minimum: 0 })),
  textShadow: Type.Optional(TextShadowSchema),
  // Advanced Typography presentation options belong to a Text widget, not a
  // named Text style. They can therefore coexist with a linked style without
  // redefining the style for every use.
  listStyle: Type.Optional(TextListStyleSchema),
  textOutline: Type.Optional(Type.Boolean()),
  textBoxColor: Type.Optional(Type.String({ pattern: "^#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$" })),
  selectionEnabled: Type.Optional(Type.Boolean())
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

export const ProjectFontLibrarySchema = Type.Array(Type.String({ minLength: 1 }), { uniqueItems: true });
export type ProjectFontLibrary = Static<typeof ProjectFontLibrarySchema>;

/** A project-authored Text style. Built-in styles are an editor/runtime
 * catalogue, so only project styles are stored in a document. */
export const ProjectTextStyleSchema = Type.Object({
  id: Type.String({ minLength: 1, maxLength: 120 }),
  name: Type.String({ minLength: 1, maxLength: 80 }),
  fontId: Type.String({ minLength: 1 }),
  fontWeight: Type.Integer({ minimum: 100, maximum: 900 }),
  fontSize: Type.Number({ minimum: 1 }),
  lineHeight: Type.Number({ exclusiveMinimum: 0 }),
  letterSpacing: Type.Number(),
  color: Type.String({ minLength: 1 }),
  tag: TextTagSchema,
  textAlign: Type.Union([
    Type.Literal("left"), Type.Literal("center"), Type.Literal("right"), Type.Literal("justify")
  ]),
  fontStyle: Type.Union([Type.Literal("normal"), Type.Literal("italic")]),
  textDecoration: TextDecorationSchema,
  textTransform: TextTransformSchema
});
export type ProjectTextStyle = Static<typeof ProjectTextStyleSchema>;
export const ProjectTextStyleLibrarySchema = Type.Array(ProjectTextStyleSchema, { maxItems: 100 });
export type ProjectTextStyleLibrary = Static<typeof ProjectTextStyleLibrarySchema>;

/** Readymag-style link appearance. Normal and hover states stay together so a
 * style can be applied consistently in Canvas, Preview, and public Viewer. */
export const LinkStyleStateSchema = Type.Object({
  color: Type.String({ minLength: 1 }),
  underline: Type.Boolean(),
  underlineColor: Type.String({ minLength: 1 }),
  underlineWidth: Type.Number({ minimum: 0 }),
  padding: Type.Number({ minimum: 0 })
});
export type LinkStyleState = Static<typeof LinkStyleStateSchema>;

export const ProjectLinkStyleSchema = Type.Object({
  id: Type.String({ minLength: 1, maxLength: 120 }),
  name: Type.String({ minLength: 1, maxLength: 80 }),
  normal: LinkStyleStateSchema,
  hover: LinkStyleStateSchema
});
export type ProjectLinkStyle = Static<typeof ProjectLinkStyleSchema>;
export const ProjectLinkStyleLibrarySchema = Type.Array(ProjectLinkStyleSchema, { maxItems: 100 });
export type ProjectLinkStyleLibrary = Static<typeof ProjectLinkStyleLibrarySchema>;

/** A portable widget snapshot that can be inserted again through the normal
 * create-widget command. Its embedded id is only source metadata; insertion
 * always assigns a fresh runtime widget id. */
export const ProjectWidgetPresetSchema = Type.Object({
  id: Type.String({ minLength: 1, maxLength: 120 }),
  name: Type.String({ minLength: 1, maxLength: 80 }),
  widget: WidgetSchema
});
export type ProjectWidgetPreset = Static<typeof ProjectWidgetPresetSchema>;
export const ProjectWidgetPresetLibrarySchema = Type.Array(ProjectWidgetPresetSchema, { maxItems: 100 });
export type ProjectWidgetPresetLibrary = Static<typeof ProjectWidgetPresetLibrarySchema>;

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
  schemaVersion: Type.Literal(6),
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  slug: SlugSchema,
  pages: Type.Array(PageSchema, { minItems: 1 }),
  settings: Type.Object({
    language: Type.String(),
    colorLibrary: ProjectColorLibrarySchema,
    // Optional for already-persisted schema-v5 documents. Studio treats a
    // missing value as the original three-font starter library and the first
    // authored library change materializes the explicit list.
    fontLibrary: Type.Optional(ProjectFontLibrarySchema),
    textStyles: ProjectTextStyleLibrarySchema,
    // Optional keeps documents written before Link styles schema-compatible;
    // renderer helpers supply Default Link Style until an authored library is
    // persisted.
    linkStyles: Type.Optional(ProjectLinkStyleLibrarySchema),
    // Optional to keep schema-v6 documents written before reusable widget
    // presets valid without an unrelated migration.
    widgetPresets: Type.Optional(ProjectWidgetPresetLibrarySchema)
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
