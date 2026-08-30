import { describe, expect, it } from "vitest";

import { initialStudioChromeState, reduceStudioChrome } from "./studio-chrome.js";

describe("Studio chrome state", () => {
  it("makes Preview exclusive with editor panels, contextual controls, and asset trays", () => {
    const editing = {
      ...initialStudioChromeState(),
      assetTray: { kind: "replace-picture" as const, widgetId: "picture-a" },
      editorPanel: "layers" as const,
      textControl: "align" as const
    };

    expect(reduceStudioChrome(editing, { type: "enter-preview" })).toEqual({
      assetTray: null,
      editorPanel: null,
      previewPanel: null,
      surfaceMode: "preview",
      textControl: null
    });
  });

  it("replaces asset intent atomically instead of allowing Picture and slideshow targets to coexist", () => {
    const picture = reduceStudioChrome(initialStudioChromeState(), {
      type: "open-asset-tray",
      intent: { kind: "replace-picture", widgetId: "picture-a" }
    });
    const slideshow = reduceStudioChrome(picture, {
      type: "open-asset-tray",
      intent: { kind: "slideshow" }
    });

    expect(slideshow.assetTray).toEqual({ kind: "slideshow" });
  });

  it("keeps Layers open while synchronizing Canvas selection and closes an incompatible inspector", () => {
    const layers = reduceStudioChrome(initialStudioChromeState(), { type: "open-editor-panel", panel: "layers" });
    expect(reduceStudioChrome(layers, { type: "sync-selection", compatibleType: "text", hasPrimary: true }).editorPanel)
      .toBe("layers");

    const inspector = reduceStudioChrome(initialStudioChromeState(), { type: "open-editor-panel", panel: "inspector" });
    expect(reduceStudioChrome(inspector, { type: "sync-selection", compatibleType: null, hasPrimary: false }).editorPanel)
      .toBeNull();
    expect(reduceStudioChrome(inspector, { type: "sync-selection", compatibleType: null, hasPrimary: true }).editorPanel)
      .toBeNull();
  });

  it("keeps a text control for a continuation gesture and closes it for a new primary", () => {
    const open = reduceStudioChrome(initialStudioChromeState(), { type: "set-text-control", control: "align" });
    const continued = reduceStudioChrome(open, {
      type: "sync-selection",
      compatibleType: "text",
      hasPrimary: true,
      primaryChanged: false
    });
    expect(continued.textControl).toBe("align");

    const changed = reduceStudioChrome(continued, {
      type: "sync-selection",
      compatibleType: "text",
      hasPrimary: true,
      primaryChanged: true
    });
    expect(changed.textControl).toBeNull();
  });

  it("normalizes Preview-only panels when returning to Canvas", () => {
    const preview = reduceStudioChrome(
      reduceStudioChrome(initialStudioChromeState(), { type: "enter-preview" }),
      { type: "set-preview-panel", panel: "settings" }
    );
    expect(preview.previewPanel).toBe("settings");
    expect(reduceStudioChrome(preview, { type: "exit-preview" })).toEqual(initialStudioChromeState());
  });
});
