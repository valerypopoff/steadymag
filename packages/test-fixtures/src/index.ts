import type { ProjectDocument } from "@steadymag/document-model";

export const createFieldNotesDocument = (seedAssetVersionId = "seed-aurora-v1"): ProjectDocument => ({
  schemaVersion: 6,
  id: "project-field-notes",
  name: "Field Notes",
  slug: "field-notes",
  settings: {
    language: "en",
    colorLibrary: Array.from({ length: 22 }, () => null),
    fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono"],
    textStyles: []
  },
  pages: [
    {
      id: "page-index",
      title: "Field notes",
      slug: "index",
      metadata: {
        title: "Field Notes — a study in weather",
        description: "A small editorial study about the weather, light, and a familiar walk."
      },
      canvas: { width: 1440, minHeight: 940, background: "#f0eee7" },
      background: { type: "color", color: "#f0eee7" },
      guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 },
      mobileCanvasOverride: { width: 390, minHeight: 760 },
      widgets: [
        {
          id: "home-field",
          name: "Aurora field",
          type: "picture",
          geometry: { x: 700, y: 88, width: 588, height: 670, rotation: -4, zIndex: 1, opacity: 1 },
          visible: true,
          layoutOverrides: {
            mobile: { x: 74, y: 310, width: 276, height: 326, rotation: 3 }
          },
          content: { assetVersionId: seedAssetVersionId, alt: "Abstract violet aurora over a field", decorative: false },
          style: { objectFit: "cover", borderRadius: 160, focalPoint: { x: 0.5, y: 0.5 } }
        },
        {
          id: "home-orb",
          name: "Sun disc",
          type: "shape",
          geometry: { x: 1052, y: 40, width: 240, height: 240, rotation: 0, zIndex: 2, opacity: 0.92 },
          visible: true,
          layoutOverrides: { mobile: { x: 205, y: 246, width: 136, height: 136 } },
          content: { shape: "ellipse" },
          style: { fill: "#f8b864", borderRadius: 999 }
        },
        {
          id: "home-title",
          name: "Editorial title",
          type: "text",
          geometry: { x: 64, y: 150, width: 640, height: 250, rotation: 0, zIndex: 3, opacity: 1 },
          visible: true,
          layoutOverrides: { mobile: { x: 24, y: 74, width: 300, height: 160 } },
          content: { text: "Field notes", tag: "h1", language: "en" },
          style: {
            color: "#20212c",
            fontFamily: "Georgia, serif",
            fontId: "playfair-display",
            fontSize: 132,
            lineHeight: 0.9,
            letterSpacing: -6,
            fontWeight: 400
          }
        },
        {
          id: "home-note",
          name: "Introductory note",
          type: "text",
          geometry: { x: 68, y: 474, width: 380, height: 132, rotation: 0, zIndex: 4, opacity: 1 },
          visible: true,
          layoutOverrides: { mobile: { x: 28, y: 652, width: 294, height: 80 } },
          content: { text: "An editorial study in passing light, wet grass, and the route home.", tag: "p", language: "en" },
          style: {
            color: "#2d2c37",
            fontFamily: "Arial, sans-serif",
            fontId: "space-grotesk",
            fontSize: 20,
            lineHeight: 1.35,
            letterSpacing: -0.2,
            fontWeight: 400
          }
        }
      ]
    },
    {
      id: "page-after-rain",
      title: "After rain",
      slug: "after-rain",
      metadata: {
        title: "After rain — Field Notes",
        description: "A second page in the Field Notes editorial fixture."
      },
      canvas: { width: 1440, minHeight: 760, background: "#222334" },
      background: { type: "color", color: "#222334" },
      guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 },
      mobileCanvasOverride: { width: 390, minHeight: 620 },
      widgets: [
        {
          id: "rain-title",
          name: "After rain heading",
          type: "text",
          geometry: { x: 90, y: 120, width: 700, height: 180, rotation: 0, zIndex: 1, opacity: 1 },
          visible: true,
          layoutOverrides: { mobile: { x: 28, y: 88, width: 300, height: 100 } },
          content: { text: "After rain", tag: "h1", language: "en" },
          style: {
            color: "#f0eee7",
            fontFamily: "Georgia, serif",
            fontId: "playfair-display",
            fontSize: 112,
            lineHeight: 0.92,
            letterSpacing: -5,
            fontWeight: 400
          }
        },
        {
          id: "rain-shape",
          name: "Violet plane",
          type: "shape",
          geometry: { x: 840, y: 180, width: 410, height: 360, rotation: -12, zIndex: 0, opacity: 1 },
          visible: true,
          layoutOverrides: { mobile: { x: 98, y: 266, width: 224, height: 224, rotation: -8 } },
          content: { shape: "rectangle" },
          style: { fill: "#9b86e9", borderRadius: 36 }
        }
      ]
    }
  ]
});
