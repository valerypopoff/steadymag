import { Type, type Static } from "@sinclair/typebox";

import {
  CanvasSchema,
  GeometrySchema,
  LayoutNameSchema,
  PageBackgroundSchema,
  PageGuidesSchema,
  PageSchema,
  PictureContentSchema,
  PictureWidgetStyleSchema,
  ProjectColorLibrarySchema,
  ProjectFontLibrarySchema,
  ProjectLinkStyleLibrarySchema,
  ProjectTextStyleLibrarySchema,
  ProjectWidgetPresetLibrarySchema,
  ShapeContentSchema,
  ShapeWidgetStyleSchema,
  TextColorRangeSchema,
  TextContentSchema,
  TextDecorationSchema,
  TextDirectionSchema,
  TextListStyleSchema,
  TextMarkSchema,
  TextShadowSchema,
  TextTagSchema,
  TextTransformSchema,
  TextWidgetStyleSchema,
  WidgetAnimationSchema,
  WidgetCursorSchema,
  WidgetStickyEdgesSchema,
  WidgetViewportAnchorSchema,
  WidgetOverrideSchema,
  WidgetSchema
} from "./types.js";

const CommandIdSchema = Type.String({ minLength: 1 });
const LayoutGeometryPatchSchema = Type.Partial(Type.Object({
  x: Type.Number(),
  y: Type.Number(),
  width: Type.Number({ minimum: 1 }),
  height: Type.Number({ minimum: 1 }),
  rotation: Type.Number(),
  flipX: Type.Boolean(),
  flipY: Type.Boolean()
}), { minProperties: 1 });

export const TextStylePatchSchema = Type.Object({
  type: Type.Literal("text"),
  fontId: Type.Optional(CommandIdSchema),
  styleId: Type.Optional(Type.Union([CommandIdSchema, Type.Null()])),
  linkStyleId: Type.Optional(Type.Union([CommandIdSchema, Type.Null()])),
  fontWeight: Type.Optional(Type.Integer({ minimum: 100, maximum: 900 })),
  fontSize: Type.Optional(Type.Number({ minimum: 1 })),
  lineHeight: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  letterSpacing: Type.Optional(Type.Number()),
  color: Type.Optional(Type.String({ minLength: 1 })),
  textAlign: Type.Optional(Type.Union([Type.Literal("left"), Type.Literal("center"), Type.Literal("right"), Type.Literal("justify")])),
  textDirection: Type.Optional(TextDirectionSchema),
  sizing: Type.Optional(Type.Union([Type.Literal("auto"), Type.Literal("fixed")])),
  verticalAlign: Type.Optional(Type.Union([Type.Literal("top"), Type.Literal("bottom")])),
  tag: Type.Optional(TextTagSchema),
  fontStyle: Type.Optional(Type.Union([Type.Literal("normal"), Type.Literal("italic")])),
  textDecoration: Type.Optional(TextDecorationSchema),
  textTransform: Type.Optional(TextTransformSchema),
  columnCount: Type.Optional(Type.Integer({ minimum: 1, maximum: 12 })),
  columnGap: Type.Optional(Type.Number({ minimum: 0 })),
  // `null` is an explicit removal, distinct from an omitted patch field.
  textShadow: Type.Optional(Type.Union([TextShadowSchema, Type.Null()])),
  listStyle: Type.Optional(TextListStyleSchema),
  textOutline: Type.Optional(Type.Boolean()),
  textBoxColor: Type.Optional(Type.Union([
    Type.String({ pattern: "^#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$" }),
    Type.Null()
  ])),
  selectionEnabled: Type.Optional(Type.Boolean())
}, { minProperties: 2 });
export type TextStylePatch = Static<typeof TextStylePatchSchema>;

export const ShapeStylePatchSchema = Type.Object({
  type: Type.Literal("shape"),
  fill: Type.Optional(Type.String({ minLength: 1 })),
  borderRadius: Type.Optional(Type.Number({ minimum: 0 })),
  shape: Type.Optional(ShapeContentSchema.properties.shape)
}, { minProperties: 2 });
export type ShapeStylePatch = Static<typeof ShapeStylePatchSchema>;

export const PictureStylePatchSchema = Type.Object({
  type: Type.Literal("picture"),
  objectFit: Type.Optional(PictureWidgetStyleSchema.properties.objectFit),
  focalPoint: Type.Optional(PictureWidgetStyleSchema.properties.focalPoint)
}, { minProperties: 2 });
export type PictureStylePatch = Static<typeof PictureStylePatchSchema>;

export const CreateWidgetCommandSchema = Type.Object({
  kind: Type.Literal("create-widget"),
  pageId: CommandIdSchema,
  widget: WidgetSchema,
  // Internal inverse batches use this to return a deleted widget to its exact
  // authored array position. Normal creation leaves it undefined and appends.
  index: Type.Optional(Type.Integer({ minimum: 0 }))
});
export const DeleteWidgetCommandSchema = Type.Object({
  kind: Type.Literal("delete-widget"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema
});
export const ReorderWidgetsCommandSchema = Type.Object({
  kind: Type.Literal("reorder-widgets"),
  pageId: CommandIdSchema,
  layout: LayoutNameSchema,
  widgetIds: Type.Array(CommandIdSchema, { minItems: 1 })
});
export const SetWidgetVisibilityCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-visibility"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  layout: LayoutNameSchema,
  visible: Type.Boolean()
});
export const SetWidgetLockedCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-locked"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  locked: Type.Boolean()
});
export const SetWidgetDraggableCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-draggable"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  draggable: Type.Boolean()
});
export const SetWidgetAnimationCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-animation"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  animation: Type.Union([WidgetAnimationSchema, Type.Null()])
});
export const SetWidgetViewportAnchorCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-viewport-anchor"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  viewportAnchor: Type.Union([WidgetViewportAnchorSchema, Type.Null()])
});
export const SetWidgetAllPagesCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-all-pages"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  allPages: Type.Boolean()
});
export const SetWidgetAbovePagesCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-above-pages"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  abovePages: Type.Boolean()
});
/** Replaces the complete sparse sticky-edge set. A complete replacement keeps
 * opposite-edge exclusivity and undo semantics owned by one command. */
export const SetWidgetStickyEdgesCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-sticky-edges"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  layout: LayoutNameSchema,
  stickyEdges: Type.Union([WidgetStickyEdgesSchema, Type.Null()])
});
export const SetWidgetCursorCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-cursor"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  cursor: Type.Union([WidgetCursorSchema, Type.Null()])
});

/** Internal inverse that preserves the exact sparse Mobile visibility field. */
export const RestoreWidgetVisibilityCommandSchema = Type.Union([
  Type.Object({
    kind: Type.Literal("restore-widget-visibility"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    layout: Type.Literal("desktop"),
    visible: Type.Boolean()
  }),
  Type.Object({
    kind: Type.Literal("restore-widget-visibility"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    layout: Type.Literal("mobile"),
    mobileVisible: Type.Union([Type.Boolean(), Type.Null()])
  })
]);

/** Internal inverse that distinguishes omitted `locked` from explicit false. */
export const RestoreWidgetLockedCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-locked"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  locked: Type.Union([Type.Boolean(), Type.Null()])
});

/** Internal inverse that distinguishes omitted `draggable` from explicit false. */
export const RestoreWidgetDraggableCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-draggable"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  draggable: Type.Union([Type.Boolean(), Type.Null()])
});

/** Internal inverse that preserves omission versus a configured animation. */
export const RestoreWidgetAnimationCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-animation"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  animation: Type.Union([WidgetAnimationSchema, Type.Null()])
});
/** Internal inverse that restores exact sparse viewport-position presence. */
export const RestoreWidgetViewportAnchorCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-viewport-anchor"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  viewportAnchor: Type.Union([WidgetViewportAnchorSchema, Type.Null()])
});
/** Internal inverse that preserves exact sparse cross-page presence. */
export const RestoreWidgetAllPagesCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-all-pages"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  allPages: Type.Union([Type.Boolean(), Type.Null()])
});
/** Internal inverse restores both coupled sparse global-layer fields. */
export const RestoreWidgetAbovePagesCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-above-pages"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  abovePages: Type.Union([Type.Boolean(), Type.Null()]),
  allPages: Type.Union([Type.Boolean(), Type.Null()])
});
/** Internal inverse that preserves omitted sticky state rather than turning an
 * undo into an explicit empty edge configuration. */
export const RestoreWidgetStickyEdgesCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-sticky-edges"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  stickyEdges: Type.Union([WidgetStickyEdgesSchema, Type.Null()])
});
/** Internal inverse that restores exact sparse custom-cursor presence. */
export const RestoreWidgetCursorCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget-cursor"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  cursor: Type.Union([WidgetCursorSchema, Type.Null()])
});
export const CreatePageCommandSchema = Type.Object({
  kind: Type.Literal("create-page"),
  page: PageSchema,
  // See create-widget: a delete-page inverse restores the original page order.
  index: Type.Optional(Type.Integer({ minimum: 0 }))
});
export const SetPageDetailsCommandSchema = Type.Object({
  kind: Type.Literal("set-page-details"),
  pageId: CommandIdSchema,
  title: Type.String({ minLength: 1 }),
  slug: Type.String({ minLength: 1, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" })
});
export const DuplicatePageCommandSchema = Type.Object({
  kind: Type.Literal("duplicate-page"),
  pageId: CommandIdSchema,
  newPageId: CommandIdSchema,
  newWidgetIds: Type.Record(CommandIdSchema, CommandIdSchema)
});
export const DeletePageCommandSchema = Type.Object({
  kind: Type.Literal("delete-page"),
  pageId: CommandIdSchema
});
export const ReorderPagesCommandSchema = Type.Object({
  kind: Type.Literal("reorder-pages"),
  pageIds: Type.Array(CommandIdSchema, { minItems: 1 })
});
export const SetTextCommandSchema = Type.Object({
  kind: Type.Literal("set-text"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  text: Type.String(),
  colorRanges: Type.Optional(Type.Array(TextColorRangeSchema)),
  marks: Type.Optional(Type.Array(TextMarkSchema))
});
export const SetWidgetStyleCommandSchema = Type.Object({
  kind: Type.Literal("set-widget-style"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  patch: Type.Union([TextStylePatchSchema, ShapeStylePatchSchema, PictureStylePatchSchema])
});
export const SetPictureContentCommandSchema = Type.Object({
  kind: Type.Literal("set-picture-content"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  assetVersionId: Type.Optional(CommandIdSchema),
  alt: Type.Optional(Type.String()),
  decorative: Type.Optional(Type.Boolean())
}, { minProperties: 4 });
export const SetGeometryCommandSchema = Type.Object({
  kind: Type.Literal("set-geometry"),
  pageId: CommandIdSchema,
  widgetId: CommandIdSchema,
  layout: LayoutNameSchema,
  patch: LayoutGeometryPatchSchema
});
export const SetPageBackgroundCommandSchema = Type.Object({
  kind: Type.Literal("set-page-background"),
  pageId: CommandIdSchema,
  background: PageBackgroundSchema
});
export const SetPageLayoutCommandSchema = Type.Object({
  kind: Type.Literal("set-page-layout"),
  pageId: CommandIdSchema,
  layout: LayoutNameSchema,
  patch: Type.Partial(Type.Object({
    width: Type.Number({ minimum: 240 }),
    minHeight: Type.Number({ minimum: 240 })
  }), { minProperties: 1 })
});
export const SetPageGuidesCommandSchema = Type.Object({
  kind: Type.Literal("set-page-guides"),
  pageId: CommandIdSchema,
  patch: Type.Partial(PageGuidesSchema, { minProperties: 1 })
});
export const SetProjectColorLibraryCommandSchema = Type.Object({
  kind: Type.Literal("set-project-color-library"),
  colorLibrary: ProjectColorLibrarySchema
});
export const SetProjectFontLibraryCommandSchema = Type.Object({
  kind: Type.Literal("set-project-font-library"),
  fontLibrary: ProjectFontLibrarySchema
});
export const SetProjectTextStylesCommandSchema = Type.Object({
  kind: Type.Literal("set-project-text-styles"),
  textStyles: ProjectTextStyleLibrarySchema
});
export const SetProjectLinkStylesCommandSchema = Type.Object({
  kind: Type.Literal("set-project-link-styles"),
  linkStyles: ProjectLinkStyleLibrarySchema
});
export const SetProjectWidgetPresetsCommandSchema = Type.Object({
  kind: Type.Literal("set-project-widget-presets"),
  widgetPresets: ProjectWidgetPresetLibrarySchema
});
export const RestoreProjectFontLibraryCommandSchema = Type.Object({
  kind: Type.Literal("restore-project-font-library"),
  fontLibrary: Type.Union([ProjectFontLibrarySchema, Type.Null()])
});
/** Internal inverse preserving absence versus an explicit empty Link library. */
export const RestoreProjectLinkStylesCommandSchema = Type.Object({
  kind: Type.Literal("restore-project-link-styles"),
  linkStyles: Type.Union([ProjectLinkStyleLibrarySchema, Type.Null()])
});
/** Internal inverse that preserves the pre-preset sparse settings shape. */
export const RestoreProjectWidgetPresetsCommandSchema = Type.Object({
  kind: Type.Literal("restore-project-widget-presets"),
  widgetPresets: Type.Union([ProjectWidgetPresetLibrarySchema, Type.Null()])
});

/** Internal, scoped inverse for a deleted widget. This preserves every authored
 * field exactly; `create-widget` intentionally normalizes newly authored text
 * widgets against the local font catalogue. */
export const RestoreWidgetCommandSchema = Type.Object({
  kind: Type.Literal("restore-widget"),
  pageId: CommandIdSchema,
  widget: WidgetSchema,
  index: Type.Integer({ minimum: 0 })
});

/** Internal, narrow inverse for a geometry command; never a whole-document snapshot. */
export const RestoreGeometryCommandSchema = Type.Union([
  Type.Object({
    kind: Type.Literal("restore-geometry"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    layout: Type.Literal("desktop"),
    geometry: GeometrySchema,
    // New inverses snapshot coupled sticky distances too. Optional keeps
    // previously persisted narrow inverses valid.
    stickyEdges: Type.Optional(Type.Union([WidgetStickyEdgesSchema, Type.Null()]))
  }),
  Type.Object({
    kind: Type.Literal("restore-geometry"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    layout: Type.Literal("mobile"),
    mobileOverride: Type.Union([WidgetOverrideSchema, Type.Null()]),
    stickyEdges: Type.Optional(Type.Union([WidgetStickyEdgesSchema, Type.Null()]))
  })
]);

/** Internal, narrow inverse for a page-layout command. */
export const RestorePageLayoutCommandSchema = Type.Union([
  Type.Object({
    kind: Type.Literal("restore-page-layout"),
    pageId: CommandIdSchema,
    layout: Type.Literal("desktop"),
    canvas: CanvasSchema
  }),
  Type.Object({
    kind: Type.Literal("restore-page-layout"),
    pageId: CommandIdSchema,
    layout: Type.Literal("mobile"),
    mobileCanvasOverride: Type.Union([Type.Partial(CanvasSchema), Type.Null()])
  })
]);

/** Internal, narrow inverse for an authored widget style. */
export const RestoreWidgetStyleCommandSchema = Type.Union([
  Type.Object({
    kind: Type.Literal("restore-widget-style"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    restore: Type.Object({
      type: Type.Literal("text"),
      style: TextWidgetStyleSchema,
      tag: TextContentSchema.properties.tag
    })
  }),
  Type.Object({
    kind: Type.Literal("restore-widget-style"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    restore: Type.Object({
      type: Type.Literal("shape"),
      style: ShapeWidgetStyleSchema,
      shape: ShapeContentSchema.properties.shape
    })
  }),
  Type.Object({
    kind: Type.Literal("restore-widget-style"),
    pageId: CommandIdSchema,
    widgetId: CommandIdSchema,
    restore: Type.Object({
      type: Type.Literal("picture"),
      style: PictureWidgetStyleSchema
    })
  })
]);

export const CanonicalProjectCommandSchema = Type.Union([
  CreateWidgetCommandSchema,
  DeleteWidgetCommandSchema,
  ReorderWidgetsCommandSchema,
  SetWidgetVisibilityCommandSchema,
  SetWidgetLockedCommandSchema,
  SetWidgetDraggableCommandSchema,
  SetWidgetAnimationCommandSchema,
  SetWidgetViewportAnchorCommandSchema,
  SetWidgetAllPagesCommandSchema,
  SetWidgetAbovePagesCommandSchema,
  SetWidgetStickyEdgesCommandSchema,
  SetWidgetCursorCommandSchema,
  RestoreWidgetVisibilityCommandSchema,
  RestoreWidgetLockedCommandSchema,
  RestoreWidgetDraggableCommandSchema,
  RestoreWidgetAnimationCommandSchema,
  RestoreWidgetViewportAnchorCommandSchema,
  RestoreWidgetAllPagesCommandSchema,
  RestoreWidgetAbovePagesCommandSchema,
  RestoreWidgetStickyEdgesCommandSchema,
  RestoreWidgetCursorCommandSchema,
  CreatePageCommandSchema,
  SetPageDetailsCommandSchema,
  DuplicatePageCommandSchema,
  DeletePageCommandSchema,
  ReorderPagesCommandSchema,
  SetTextCommandSchema,
  SetWidgetStyleCommandSchema,
  SetPictureContentCommandSchema,
  SetGeometryCommandSchema,
  SetPageBackgroundCommandSchema,
  SetPageLayoutCommandSchema,
  SetPageGuidesCommandSchema,
  SetProjectColorLibraryCommandSchema,
  SetProjectFontLibraryCommandSchema,
  SetProjectTextStylesCommandSchema,
  SetProjectLinkStylesCommandSchema,
  SetProjectWidgetPresetsCommandSchema,
  RestoreProjectFontLibraryCommandSchema,
  RestoreProjectLinkStylesCommandSchema,
  RestoreProjectWidgetPresetsCommandSchema,
  RestoreWidgetCommandSchema,
  RestoreGeometryCommandSchema,
  RestorePageLayoutCommandSchema,
  RestoreWidgetStyleCommandSchema
]);
export type CanonicalProjectCommand = Static<typeof CanonicalProjectCommandSchema>;

/** Public command contract. Every accepted command has canonical semantics. */
export const ProjectCommandSchema = CanonicalProjectCommandSchema;
export type ProjectCommand = CanonicalProjectCommand;

/** Command payload only. HTTP expected-version envelopes stay owned by the App. */
export const ProjectCommandBatchSchema = Type.Array(ProjectCommandSchema, { minItems: 1 });
