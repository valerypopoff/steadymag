import { type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { isWidgetAnimationPreset, normalizeTextLinkHref, widgetAnimationActions, type GeometryPatch, type ProjectColorLibrary, type ProjectFontLibrary, type ProjectLinkStyleLibrary, type ProjectTextStyleLibrary, type TextDecoration, type TextLinkDestination, type TextMark, type TextShadow, type TextStyleDefinition, type TextStylePatch, type TextWidget, type WidgetAnimation, type WidgetAnimationAction, type WidgetAnimationPreset, type WidgetAnimationTrigger, type WidgetStickyEdge, type WidgetStickyEdges, type WidgetViewportAnchor } from "@steadymag/document-model";
import { getFont, supportsFontOpenTypeFeature, type FontOpenTypeFeature } from "@steadymag/font-catalog";

import { ColorPicker } from "./color-picker.js";
import { insertTextAtActiveEditorSelection, restoreTextSelectionRange, textEditorOffsetBefore } from "./editable-text.js";
import { NumberScrubber } from "./number-scrubber.js";
import { LinkStyleLibraryPopover } from "./link-style-controls.js";
import { EditorControlTip } from "./studio-primitives.js";
import { readymagGlyphPalette, textSpaceGlyphs } from "./text-glyphs.js";
import type { TextControl } from "./studio-types.js";
import { TypographyPopover } from "./typography-controls.js";
import { textEmphasisWeights } from "./typography-values.js";

interface TextSelectionRange {
  start: number;
  end: number;
}

type TextLinkKind = "website" | "page" | "email" | "phone" | "anchor" | "scroll-top" | "go-back";

interface TextLinkAnchor {
  id: string;
  label: string;
}

interface TextLinkPage {
  id: string;
  title: string;
  anchors: readonly TextLinkAnchor[];
}

const TEXT_CONTROL_RAIL_FADE_MS = 220;
const GLYPH_GRID_COLUMNS = 6;
const GLYPH_GRID_ROW_HEIGHT = 27;
const GLYPH_GRID_OVERSCAN_ROWS = 6;

type TextControlRail = "root" | "edit";
type TextControlRailTransition = "idle" | "fading-out" | "fading-in";

export const TextContextControls = ({
  activeControl,
  busy,
  colorLibrary,
  draftVersion,
  fontLibrary,
  globalStyles,
  globalLinkStyles,
  onAdoptFont,
  onApplyStyle,
  onControlChange,
  onPreviewStyle,
  onSaveGeometry,
  onSaveObjectAlign,
  onSaveColorLibrary,
  onSaveAnimation,
  onSaveCursor,
  onSaveDraggable,
  onSaveAllPages,
  onSaveAbovePages,
  onToggleStickyEdge,
  onSavePreset,
  onUploadCursor,
  onSaveViewportAnchor,
  onSaveGlobalStyles,
  onSaveGlobalLinkStyles,
  onSaveStyle,
  onSaveStyles,
  onSaveLinkStyles,
  onSaveTextColor,
  onSaveInlineTextMark,
  onSaveInlineTextLink,
  onTextSelectionCaptureChange,
  linkPages,
  selectionCount,
  styles,
  linkStyles,
  usedStyleIds,
  flipX,
  flipY,
  rotation,
  draggable,
  allPages,
  abovePages,
  stickyEdges,
  hasPendingCanvasTextCommit,
  viewportAnchor,
  widget
}: {
  activeControl: TextControl;
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  draftVersion: number;
  fontLibrary: ProjectFontLibrary | undefined;
  globalStyles: ProjectTextStyleLibrary;
  globalLinkStyles: ProjectLinkStyleLibrary;
  onAdoptFont: (fontId: string, fontWeight: number) => Promise<boolean>;
  onApplyStyle: (style: TextStyleDefinition | null) => void;
  onControlChange: (control: TextControl) => void;
  onPreviewStyle: (patch: Omit<TextStylePatch, "type"> | null) => void;
  onSaveGeometry: (patch: GeometryPatch) => void;
  onSaveObjectAlign: (alignment: "left" | "center" | "right") => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveAnimation: (animation: WidgetAnimation | null) => void;
  onSaveCursor: (assetVersionId: string | null) => void;
  onSaveDraggable: (draggable: boolean) => void;
  onSaveAllPages: (allPages: boolean) => void;
  onSaveAbovePages: (abovePages: boolean) => void;
  onToggleStickyEdge: (edge: WidgetStickyEdge, enabled: boolean) => void;
  onSavePreset: (name: string) => Promise<boolean>;
  onUploadCursor: (file: File | null) => void;
  onSaveViewportAnchor: (anchor: WidgetViewportAnchor | null) => void;
  onSaveGlobalStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  onSaveGlobalLinkStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  onSaveLinkStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSaveTextColor: (color: string, selection: TextSelectionRange | null) => void;
  onSaveInlineTextMark: (kind: Exclude<TextMark["kind"], "link">, selection: TextSelectionRange | null) => void;
  onSaveInlineTextLink: (destination: TextLinkDestination, selection: TextSelectionRange | null) => void;
  onTextSelectionCaptureChange: (capture: ((widgetId: string) => void) | null) => void;
  linkPages: readonly TextLinkPage[];
  selectionCount: number;
  styles: ProjectTextStyleLibrary;
  linkStyles: ProjectLinkStyleLibrary;
  usedStyleIds: readonly string[];
  flipX: boolean;
  flipY: boolean;
  rotation: number;
  draggable: boolean;
  allPages: boolean;
  abovePages: boolean;
  stickyEdges: WidgetStickyEdges | undefined;
  hasPendingCanvasTextCommit: boolean;
  viewportAnchor: WidgetViewportAnchor | undefined;
  widget: TextWidget;
}) => {
  const toggle = (control: Exclude<TextControl, null>): void => onControlChange(activeControl === control ? null : control);
  const isEditingSubmenu = activeControl === "edit-menu" || activeControl === "typography" || activeControl === "edit-align" || activeControl === "text-advanced" || activeControl === "text-insert" || activeControl === "text-link" || activeControl === "text-columns" || activeControl === "text-color" || activeControl === "text-shadow";
  const desiredRail: TextControlRail = isEditingSubmenu ? "edit" : "root";
  const [displayedRail, setDisplayedRail] = useState<TextControlRail>(desiredRail);
  const [railTransition, setRailTransition] = useState<TextControlRailTransition>("idle");
  const displayedRailRef = useRef(displayedRail);
  const textSelectionRef = useRef<TextSelectionRange | null>(null);
  // A model update can briefly collapse the native range before the shared
  // renderer has replaced its marked text nodes. Keep the control-captured
  // range through that one restoration window; a later genuine caret capture
  // still clears it normally.
  const retainingTextSelectionRef = useRef(false);

  useEffect(() => {
    let enterTimer: number | undefined;

    if (desiredRail === displayedRailRef.current) {
      setRailTransition("idle");
      return undefined;
    }

    setRailTransition("fading-out");
    const exitTimer = window.setTimeout(() => {
      displayedRailRef.current = desiredRail;
      setDisplayedRail(desiredRail);
      setRailTransition("fading-in");
      enterTimer = window.setTimeout(() => setRailTransition("idle"), TEXT_CONTROL_RAIL_FADE_MS);
    }, TEXT_CONTROL_RAIL_FADE_MS);

    return () => {
      window.clearTimeout(exitTimer);
      if (enterTimer !== undefined) window.clearTimeout(enterTimer);
    };
  }, [desiredRail]);

  useEffect(() => {
    textSelectionRef.current = null;
    retainingTextSelectionRef.current = false;
  }, [widget.id]);

  useEffect(() => {
    if (activeControl !== "text-color" && activeControl !== "text-advanced" && activeControl !== "text-link") return undefined;
    const selection = textSelectionRef.current;
    if (!selection) return undefined;
    // A saved colour range replaces text nodes/spans in the shared renderer.
    // Restore the same logical range only after that DOM update is committed.
    const frame = window.requestAnimationFrame(() => {
      const root = textRootForWidget(widget.id);
      if (root) restoreTextSelectionRange(root, selection);
      retainingTextSelectionRef.current = false;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [draftVersion, widget.id]);

  const captureTextSelection = (retainThroughRender = false): TextSelectionRange | null => {
    const selection = textSelectionRangeFor(widget.id);
    if (selection || hasCollapsedTextSelectionFor(widget.id)) {
      // A range or caret in this Text supersedes the prior range. Focus already
      // inside a Color control is outside the Text, so it intentionally keeps
      // the range captured by the first color action for repeated changes.
      if (selection) {
        textSelectionRef.current = selection;
        retainingTextSelectionRef.current = retainThroughRender;
      } else if (!retainingTextSelectionRef.current) {
        textSelectionRef.current = null;
      }
    }
    return selection;
  };

  // Canvas invokes this synchronously from the actual contentEditable's
  // `select` event. A ref handoff avoids rerendering the entire Studio for
  // ordinary caret movement while keeping the latest range ready for a panel
  // action that would otherwise collapse browser Selection.
  useEffect(() => {
    const capture = (editingWidgetId: string): void => {
      if (editingWidgetId === widget.id) captureTextSelection();
    };
    onTextSelectionCaptureChange(capture);
    return () => onTextSelectionCaptureChange(null);
  }, [onTextSelectionCaptureChange, widget.id]);

  // The rail belongs to the active WYSIWYG session. Its buttons do not take
  // focus, so opening a settings control preserves the browser text range.
  const preserveTextSelectionOnPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, retainThroughRender = false): void => {
    event.stopPropagation();
    event.preventDefault();
    captureTextSelection(retainThroughRender);
  };

  const openEditControl = (control: "typography" | "edit-align" | "text-advanced" | "text-insert" | "text-link" | "text-columns" | "text-color" | "text-shadow"): void => {
    onControlChange(activeControl === control ? "edit-menu" : control);
  };
  // Directly read a still-live browser range at action time. Once a picker
  // takes focus, its native range is gone, so preserve the last range captured
  // from this Text as the intentional fallback for repeated edits.
  const currentTextSelection = (): TextSelectionRange | null => textSelectionRangeFor(widget.id) ?? textSelectionRef.current;

  return <aside aria-label="Text controls" className="text-context-controls">
    {activeControl === "typography" && <TypographyPopover
      busy={busy}
      colorLibrary={colorLibrary}
      draftVersion={draftVersion}
      fontLibrary={fontLibrary}
      globalStyles={globalStyles}
      onAdoptFont={onAdoptFont}
      onApplyStyle={onApplyStyle}
      onPreviewStyle={onPreviewStyle}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveGlobalStyles={onSaveGlobalStyles}
      onSaveStyle={onSaveStyle}
      onSaveStyles={onSaveStyles}
      styles={styles}
      usedStyleIds={usedStyleIds}
      widget={widget}
    />}
    {(activeControl === "align" || activeControl === "edit-align") && <TextAlignPopover busy={busy} onSaveStyle={onSaveStyle} widget={widget} />}
    {activeControl === "text-advanced" && <TextAdvancedPopover
      busy={busy}
      captureTextSelection={() => captureTextSelection(true)}
      colorLibrary={colorLibrary}
      getSelection={currentTextSelection}
      onPreviewStyle={onPreviewStyle}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveStyle={onSaveStyle}
      onSaveTextMark={onSaveInlineTextMark}
      widget={widget}
    />}
    {activeControl === "text-insert" && <TextInsertPopover widgetId={widget.id} />}
    {activeControl === "text-link" && <TextLinkPopover
      busy={busy && !hasPendingCanvasTextCommit}
      getSelection={currentTextSelection}
      globalLinkStyles={globalLinkStyles}
      linkPages={linkPages}
      linkStyles={linkStyles}
      onSaveGlobalLinkStyles={onSaveGlobalLinkStyles}
      onSaveLinkStyles={onSaveLinkStyles}
      onSaveStyle={onSaveStyle}
      onSaveTextLink={onSaveInlineTextLink}
      selection={currentTextSelection()}
      widget={widget}
    />}
    {activeControl === "text-columns" && <TextColumnsPopover busy={busy} draftVersion={draftVersion} onPreviewStyle={onPreviewStyle} onSaveStyle={onSaveStyle} widget={widget} />}
    {activeControl === "text-color" && <TextColorPopover
      busy={busy}
      captureTextSelection={() => captureTextSelection(true)}
      colorLibrary={colorLibrary}
      getSelection={currentTextSelection}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveTextColor={onSaveTextColor}
      widget={widget}
    />}
    {activeControl === "text-shadow" && <TextShadowPopover
      busy={busy}
      colorLibrary={colorLibrary}
      draftVersion={draftVersion}
      onPreviewStyle={onPreviewStyle}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveStyle={onSaveStyle}
      widget={widget}
    />}
    {activeControl === "text-animation" && <TextAnimationPopover animation={widget.animation} busy={busy} onSaveAnimation={onSaveAnimation} />}
    {activeControl === "custom-cursor" && <TextCursorPopover assetVersionId={widget.cursor?.assetVersionId} busy={busy} onSaveCursor={onSaveCursor} onUploadCursor={onUploadCursor} />}
    {activeControl === "position" && <TextPositionPopover allPages={allPages} abovePages={abovePages} anchor={viewportAnchor} busy={busy} onSaveAbovePages={onSaveAbovePages} onSaveAllPages={onSaveAllPages} onSaveViewportAnchor={onSaveViewportAnchor} onToggleStickyEdge={onToggleStickyEdge} stickyEdges={stickyEdges} />}
    {activeControl === "text-preset" && <TextPresetPopover busy={busy} onSavePreset={onSavePreset} />}
    {activeControl === "rotate" && <TextRotatePopover busy={busy} flipX={flipX} flipY={flipY} onSaveGeometry={onSaveGeometry} rotation={rotation} />}
    {activeControl === "object-align" && <TextObjectAlignPopover busy={busy} onSaveObjectAlign={onSaveObjectAlign} />}
    <nav
      aria-label="Text control actions"
      aria-busy={railTransition !== "idle"}
      className={"text-context-rail is-" + railTransition}
      data-displayed-rail={displayedRail}
      data-transition-phase={railTransition}
    >
      {displayedRail === "edit" ? <>
        <button aria-label="Typography" aria-pressed={activeControl === "typography"} disabled={busy} onClick={() => openEditControl("typography")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextTypographyIcon /><EditorControlTip label="Typography" position="left" /></button>
        <button aria-label="Align" aria-pressed={activeControl === "edit-align"} disabled={busy} onClick={() => openEditControl("edit-align")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextAlignIcon /><EditorControlTip label="Align" position="left" /></button>
        <button aria-label="Advanced typography" aria-pressed={activeControl === "text-advanced"} disabled={busy} onClick={() => openEditControl("text-advanced")} onPointerDown={(event) => preserveTextSelectionOnPointerDown(event, true)} type="button"><TextAdvancedIcon /><EditorControlTip label="Advanced typography" position="left" /></button>
        <button aria-label="Insert glyph" aria-pressed={activeControl === "text-insert"} disabled={busy} onClick={() => openEditControl("text-insert")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextInsertIcon /><EditorControlTip label="Insert" position="left" /></button>
        <button aria-label="Link" aria-pressed={activeControl === "text-link"} disabled={busy} onClick={() => openEditControl("text-link")} onPointerDown={(event) => preserveTextSelectionOnPointerDown(event, true)} type="button"><TextLinkIcon /><EditorControlTip label="Link" position="left" /></button>
        <button aria-label="Columns" aria-pressed={activeControl === "text-columns"} disabled={busy} onClick={() => openEditControl("text-columns")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextColumnsIcon /><EditorControlTip label="Columns" position="left" /></button>
        <button aria-label="Color" aria-pressed={activeControl === "text-color"} disabled={busy} onClick={() => openEditControl("text-color")} onPointerDown={(event) => preserveTextSelectionOnPointerDown(event, true)} type="button"><TextColorIcon color={widget.style.color} /><EditorControlTip label="Color" position="left" /></button>
        <button aria-label="Shadow" aria-pressed={activeControl === "text-shadow"} disabled={busy} onClick={() => openEditControl("text-shadow")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextShadowIcon /><EditorControlTip label="Shadow" position="left" /></button>
      </> : <>
        <button aria-label="Edit" aria-pressed={false} disabled={busy} onClick={() => onControlChange("edit-menu")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextEditIcon /><EditorControlTip label="Edit" position="left" /></button>
        <button aria-label="Align" aria-pressed={activeControl === "align"} disabled={busy} onClick={() => toggle("align")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextAlignIcon /><EditorControlTip label="Align" position="left" /></button>
        <button aria-label="Rotate" aria-pressed={activeControl === "rotate"} disabled={busy} onClick={() => toggle("rotate")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextRotateIcon /><EditorControlTip label="Rotate" position="left" /></button>
        <span aria-hidden="true" className="text-context-rail-gap" />
        <button aria-label="Animation" aria-pressed={activeControl === "text-animation"} disabled={busy} onClick={() => toggle("text-animation")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextAnimationIcon /><EditorControlTip label="Animation" position="left" /></button>
        <button aria-label="Custom cursor" aria-pressed={activeControl === "custom-cursor" || widget.cursor !== undefined} disabled={busy} onClick={() => toggle("custom-cursor")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextCursorIcon /><EditorControlTip label="Custom cursor" position="left" /></button>
        <button aria-label={draggable ? "Make non-draggable" : "Make draggable"} aria-pressed={draggable} disabled={busy} onClick={() => onSaveDraggable(!draggable)} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextDraggableIcon /><EditorControlTip label={draggable ? "Make non-draggable" : "Make draggable"} position="left" /></button>
        <span aria-hidden="true" className="text-context-rail-gap" />
        <button aria-label="Align selected widgets" aria-pressed={activeControl === "object-align"} disabled={busy} onClick={() => toggle("object-align")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextObjectAlignIcon /><EditorControlTip label="Align" position="left" /></button>
        <button aria-label="Position" aria-pressed={activeControl === "position" || viewportAnchor !== undefined} disabled={busy} onClick={() => toggle("position")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextPositionIcon /><EditorControlTip label="Position" position="left" /></button>
        <button aria-label="Save to presets" aria-pressed={activeControl === "text-preset"} disabled={busy || selectionCount !== 1} onClick={() => toggle("text-preset")} onPointerDown={preserveTextSelectionOnPointerDown} type="button"><TextPresetIcon /><EditorControlTip label="Save to presets" position="left" /></button>
      </>}
    </nav>
  </aside>;
};

const TextEditIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 18 10.6 6h2.8L17 18M9 13.3h6" /></svg>;
const TextTypographyIcon = () => <span aria-hidden="true" className="text-typography-icon">T</span>;
const TextAlignIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h14M5 11h14M5 15h14M5 19h14" /></svg>;
const TextAdvancedIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 5h10v14H7z" /><path d="m10 9 4 6m0-6-4 6" /></svg>;
const TextInsertIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 5h12v14H6z" /><path d="M9 9h6m-6 3h6m-6 3h4" /></svg>;
const TextLinkIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9.4 14.6 14.6 9.4" /><path d="M7.3 16.7 5.8 18.2a3 3 0 0 1-4.2-4.2l3-3a3 3 0 0 1 4.2 0" /><path d="m16.7 7.3 1.5-1.5a3 3 0 0 1 4.2 4.2l-3 3a3 3 0 0 1-4.2 0" /></svg>;
const TextColumnsIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5v14M12 5v14M19 5v14" /><path d="M7.5 7h2.5m-2.5 4h2.5m-2.5 4h2.5m4-8h2.5m-2.5 4h2.5m-2.5 4h2.5" /></svg>;
const TextShadowIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 5h8m-4 0v14" /><path d="M11 9h6m-3 0v10" opacity=".48" /></svg>;
const TextRotateIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18.4 9A7.2 7.2 0 1 0 19 15" /><path d="m18.4 4.8.1 4.4-4.4.1" /></svg>;
const TextAnimationIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 5v14" /><path d="M11 8.5 16.5 12 11 15.5Z" fill="currentColor" stroke="none" /><path d="M18.5 6.5v11" opacity=".55" /></svg>;
const TextCursorIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 4 11 7-5 1.4L11.3 18Z" /><path d="m13 13 4.1 5" /></svg>;
const TextDraggableIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 11V5.8a1.4 1.4 0 0 1 2.8 0V10" /><path d="M11.8 10V4.5a1.4 1.4 0 0 1 2.8 0V10" /><path d="M14.6 10V6.3a1.4 1.4 0 0 1 2.8 0v6.2" /><path d="M9 10 7.4 8.8a1.55 1.55 0 0 0-2 2.35l4.1 4.2a4.4 4.4 0 0 0 3.15 1.3h1.65a3.1 3.1 0 0 0 3.1-3.1V10" /></svg>;
const TextObjectAlignIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5v14M9 8h8M9 12h5M9 16h9" /></svg>;
const TextPositionIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5h5M5 5v5M19 5h-5M19 5v5M5 19h5M5 19v-5M19 19h-5M19 19v-5" /><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" /></svg>;
const TextPresetIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /><rect height="12" rx="1.5" width="12" x="6" y="6" opacity=".55" /></svg>;
const TextColorIcon = ({ color }: { color: string }) => <span aria-hidden="true" className="text-color-icon" style={{ "--text-color-icon": color } as CSSProperties} />;

const TextColorPopover = ({
  busy,
  captureTextSelection,
  colorLibrary,
  getSelection,
  onSaveColorLibrary,
  onSaveTextColor,
  widget
}: {
  busy: boolean;
  captureTextSelection: () => TextSelectionRange | null;
  colorLibrary: ProjectColorLibrary;
  getSelection: () => TextSelectionRange | null;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveTextColor: (color: string, selection: TextSelectionRange | null) => void;
  widget: TextWidget;
}) => {
  const applyColor = (color: string): void => onSaveTextColor(color, getSelection());

  return <section aria-label="Text color controls" className="text-control-popover text-color-popover" onPointerDownCapture={captureTextSelection}>
    <ColorPicker
      // A Canvas text blur is intentionally deferred so this field receives
      // the click that caused it. Keep the active color control interactive
      // while that text command is in flight; DraftSession serializes both
      // intents and Studio fences the resulting command to its source text.
      busy={false}
      color={widget.style.color}
      colorLibrary={colorLibrary}
      // Palette edits are separate whole-library writes. Unlike a range-color
      // choice, they have no dependency on the pending text hand-off, so keep
      // them fenced until the session is idle rather than allowing a stale
      // picker-local palette snapshot to overwrite a queued palette update.
      libraryBusy={busy}
      // Text colour has no local Canvas preview. Its range is restored only
      // after a durable Text update; cancellation must not resurrect a range
      // after the author explicitly clicks another Canvas target.
      onCancel={() => undefined}
      onChange={applyColor}
      onPreview={() => undefined}
      onSaveColorLibrary={onSaveColorLibrary}
      subject="text"
    />
  </section>;
};

const TextAlignPopover = ({ busy, onSaveStyle, widget }: {
  busy: boolean;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const fixedHeight = widget.style.sizing === "fixed";
  const verticalAlign = widget.style.verticalAlign ?? "top";
  const textDirection = widget.style.textDirection ?? "ltr";
  const [writingOpen, setWritingOpen] = useState(false);

  useEffect(() => setWritingOpen(false), [widget.id]);

  return <section aria-label="Text alignment controls" className="text-control-popover text-align-popover">
    <h2>Align</h2>
    <nav aria-label="Text alignment">
      {(["left", "center", "right", "justify"] as const).map((alignment) => (
        <button aria-label={`Align ${alignment}`} aria-pressed={(widget.style.textAlign ?? "left") === alignment} disabled={busy} key={alignment} onClick={() => onSaveStyle({ textAlign: alignment })} type="button"><TextAlignmentMark alignment={alignment} /></button>
      ))}
    </nav>
    <div className="text-control-divider" />
    <h3>Resizing</h3>
    <nav aria-label="Text resizing" className="text-resizing-options">
      <button aria-label="Automatic text height" aria-pressed={!fixedHeight} disabled={busy} onClick={() => onSaveStyle({ sizing: "auto" })} type="button"><TextAutoHeightIcon /></button>
      <button aria-label="Fixed text height" aria-pressed={fixedHeight} disabled={busy} onClick={() => onSaveStyle({ sizing: "fixed" })} type="button"><TextFixedHeightIcon /></button>
      {fixedHeight && <span aria-label="Fixed text vertical alignment" className="text-vertical-align-options">
        <button aria-label="Stick text to top" aria-pressed={verticalAlign === "top"} disabled={busy} onClick={() => onSaveStyle({ verticalAlign: "top" })} type="button"><TextVerticalAlignIcon edge="top" /></button>
        <button aria-label="Stick text to bottom" aria-pressed={verticalAlign === "bottom"} disabled={busy} onClick={() => onSaveStyle({ verticalAlign: "bottom" })} type="button"><TextVerticalAlignIcon edge="bottom" /></button>
        </span>}
    </nav>
    <div className="text-control-divider" />
    <div className="text-writing-direction">
      <h3>Writing</h3>
      <button aria-expanded={writingOpen} aria-haspopup="menu" aria-label="Text writing direction" disabled={busy} onClick={() => setWritingOpen((open) => !open)} type="button">{textDirection.toUpperCase()}</button>
      {writingOpen && <nav aria-label="Text writing directions" role="menu">
        <button aria-checked={textDirection === "ltr"} disabled={busy} onClick={() => { setWritingOpen(false); onSaveStyle({ textDirection: "ltr" }); }} role="menuitemradio" type="button">LTR</button>
        <button aria-checked={textDirection === "rtl"} disabled={busy} onClick={() => { setWritingOpen(false); onSaveStyle({ textDirection: "rtl" }); }} role="menuitemradio" type="button">RTL</button>
      </nav>}
    </div>
    </section>;
  };

/** Root-object alignment deliberately edits Canvas geometry, unlike the Text
 * alignment panel above which changes paragraph flow inside the box. */
const TextObjectAlignPopover = ({ busy, onSaveObjectAlign }: {
  busy: boolean;
  onSaveObjectAlign: (alignment: "left" | "center" | "right") => void;
}) => <section aria-label="Text object alignment controls" className="text-control-popover text-object-align-popover">
  <h2>Align</h2>
  <nav aria-label="Canvas object alignment">
    <button aria-label="Align selected widgets left" disabled={busy} onClick={() => onSaveObjectAlign("left")} type="button"><TextObjectAlignmentMark alignment="left" /></button>
    <button aria-label="Align selected widgets center" disabled={busy} onClick={() => onSaveObjectAlign("center")} type="button"><TextObjectAlignmentMark alignment="center" /></button>
    <button aria-label="Align selected widgets right" disabled={busy} onClick={() => onSaveObjectAlign("right")} type="button"><TextObjectAlignmentMark alignment="right" /></button>
  </nav>
</section>;

const TextObjectAlignmentMark = ({ alignment }: { alignment: "left" | "center" | "right" }) => <svg aria-hidden="true" viewBox="0 0 28 24">
  <path d={alignment === "left" ? "M5 3v18M9 6h14M9 12h10M9 18h17" : alignment === "center" ? "M14 3v18M6 6h16M9 12h10M5 18h18" : "M23 3v18M5 6h14M9 12h10M2 18h17"} />
</svg>;

const TextAdvancedPopover = ({ busy, captureTextSelection, colorLibrary, getSelection, onPreviewStyle, onSaveColorLibrary, onSaveStyle, onSaveTextMark, widget }: {
  busy: boolean;
  captureTextSelection: () => TextSelectionRange | null;
  colorLibrary: ProjectColorLibrary;
  getSelection: () => TextSelectionRange | null;
  onPreviewStyle: (patch: Omit<TextStylePatch, "type"> | null) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveTextMark: (kind: Exclude<TextMark["kind"], "link">, selection: TextSelectionRange | null) => void;
  widget: TextWidget;
}) => {
  const transform = widget.style.textTransform ?? "none";
  const decoration = widget.style.textDecoration ?? "none";
  const weight = typeof widget.style.fontWeight === "number" ? widget.style.fontWeight : Number(widget.style.fontWeight) || 400;
  const font = getFont(widget.style.fontId);
  const { boldWeight, canToggleBold, normalWeight } = textEmphasisWeights(font);
  const bold = weight >= 600;
  const selection = getSelection();
  // Readymag's feature controls act on the active range, or on the whole Text
  // widget when it is selected but not being edited. Unlike a collapsed caret,
  // the latter has an unambiguous persistent representation in our mark model.
  const featureSelection = selection ?? (widget.content.text.length > 0
    ? { start: 0, end: widget.content.text.length }
    : null);
  const selectionAtPointerDownRef = useRef<TextSelectionRange | null>(null);
  // The initial popover render can predate the rail pointer-down that captures
  // the native range. Use this current-render value for affordances, but always
  // resolve the selection again at activation time before changing content.
  // This is the same contract used by transform and decoration actions below:
  // a live range wins, otherwise a selected (non-editing) Text gets the
  // whole-widget fallback.
  const featureSelectionAtActivation = (): TextSelectionRange | null => selectionAtPointerDownRef.current ?? getSelection() ?? (widget.content.text.length > 0
    ? { start: 0, end: widget.content.text.length }
    : null);
  const [boxColorOpen, setBoxColorOpen] = useState(false);
  const boxColor = widget.style.textBoxColor ?? "#ffffff";
  const toggleTransform = (next: Exclude<TextMark["kind"], "link"> & ("uppercase" | "capitalize" | "lowercase")): void =>
    applyInlineOrStyle(next, () => onSaveStyle({ textTransform: transform === next ? "none" : next }));
  const hasMarkOver = (range: TextSelectionRange | null, kind: Exclude<TextMark["kind"], "link">): boolean => Boolean(range && widget.content.marks?.some((mark) =>
    mark.kind === kind && mark.start <= range.start && mark.end >= range.end
  ));
  const applyInlineOrStyle = (kind: Exclude<TextMark["kind"], "link">, fallback: () => void): void => {
    // Pointer-down stores the range in a ref without forcing an immediate
    // render. Read it at activation time rather than from the popover render
    // that preceded the rail click, otherwise the first formatting click can
    // incorrectly fall back to a whole-widget style update.
    const activeSelection = selectionAtPointerDownRef.current ?? getSelection();
    if (activeSelection) onSaveTextMark(kind, activeSelection);
    else fallback();
  };

  // Unlike Link's editable field, every advanced action is a selection command.
  // Keeping focus in the contentEditable prevents its blur handler from ending
  // the edit session before the preserved range can be rendered again.
  return <section aria-label="Text advanced typography controls" className="text-control-popover text-advanced-popover" onPointerDownCapture={(event) => {
    // Advanced mark buttons must leave the native selection focused. The Box
    // Color input deliberately remains focusable so its typed hex/opacity
    // controls retain the shared picker contract.
    // Clicking controls can collapse Selection before their click handler
    // runs. Store the event-time range locally, rather than relying on a
    // subsequent render or a browser focus side effect.
    selectionAtPointerDownRef.current = captureTextSelection();
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }}>
    <h2>Transform</h2>
    <nav aria-label="Text transform" className="text-advanced-options text-transform-options">
      <button aria-label="Toggle uppercase" aria-pressed={selection ? hasMarkOver(selection, "uppercase") : transform === "uppercase"} disabled={busy} onClick={() => toggleTransform("uppercase")} type="button">AB</button>
      <button aria-label="Toggle capitalize" aria-pressed={selection ? hasMarkOver(selection, "capitalize") : transform === "capitalize"} disabled={busy} onClick={() => toggleTransform("capitalize")} type="button">Ab</button>
      <button aria-label="Toggle lowercase" aria-pressed={selection ? hasMarkOver(selection, "lowercase") : transform === "lowercase"} disabled={busy} onClick={() => toggleTransform("lowercase")} type="button">ab</button>
      <button aria-label="Toggle bold" aria-pressed={selection ? hasMarkOver(selection, "bold") : bold} disabled={busy || (!selection && !canToggleBold)} onClick={() => applyInlineOrStyle("bold", () => onSaveStyle({ fontWeight: bold ? normalWeight : boldWeight }))} type="button"><strong>B</strong></button>
      <button aria-label="Toggle italic" aria-pressed={selection ? hasMarkOver(selection, "italic") : (widget.style.fontStyle ?? "normal") === "italic"} disabled={busy} onClick={() => applyInlineOrStyle("italic", () => onSaveStyle({ fontStyle: (widget.style.fontStyle ?? "normal") === "italic" ? "normal" : "italic" }))} type="button"><em>I</em></button>
    </nav>
    <div className="text-control-divider" />
    <h3>Decoration</h3>
    <nav aria-label="Text decoration" className="text-advanced-options text-decoration-options">
      <button aria-label="Toggle underline" aria-pressed={selection ? hasMarkOver(selection, "underline") : hasTextDecoration(decoration, "underline")} disabled={busy} onClick={() => applyInlineOrStyle("underline", () => onSaveStyle({ textDecoration: toggleTextDecoration(decoration, "underline") }))} type="button"><u>U</u></button>
      <button aria-label="Toggle strikethrough" aria-pressed={selection ? hasMarkOver(selection, "line-through") : hasTextDecoration(decoration, "line-through")} disabled={busy} onClick={() => applyInlineOrStyle("line-through", () => onSaveStyle({ textDecoration: toggleTextDecoration(decoration, "line-through") }))} type="button"><s>S</s></button>
      <button aria-label="Toggle overline" aria-pressed={selection ? hasMarkOver(selection, "overline") : hasTextDecoration(decoration, "overline")} disabled={busy} onClick={() => applyInlineOrStyle("overline", () => onSaveStyle({ textDecoration: toggleTextDecoration(decoration, "overline") }))} type="button"><span className="text-overline-mark">U</span></button>
    </nav>
    <div className="text-control-divider" />
    <h3>Features</h3>
    <nav aria-label="Text features" className="text-advanced-options text-feature-options">
      <button aria-label="Toggle superscript" aria-pressed={hasMarkOver(featureSelection, "superscript")} disabled={busy || !featureSelection} onClick={() => {
        const activeSelection = featureSelectionAtActivation();
        if (activeSelection) onSaveTextMark("superscript", activeSelection);
      }} type="button">A¹</button>
      <button aria-label="Toggle subscript" aria-pressed={hasMarkOver(featureSelection, "subscript")} disabled={busy || !featureSelection} onClick={() => {
        const activeSelection = featureSelectionAtActivation();
        if (activeSelection) onSaveTextMark("subscript", activeSelection);
      }} type="button">A₁</button>
      <OpenTypeFeatureButton busy={busy} feature="fractions" featureSelection={featureSelection} getFeatureSelection={featureSelectionAtActivation} fontAvailable={supportsFontOpenTypeFeature(font, "fractions")} hasFeatureMark={hasMarkOver} label="Fractions" onSaveTextMark={onSaveTextMark}>½</OpenTypeFeatureButton>
      <button aria-label="Toggle small caps" aria-pressed={hasMarkOver(featureSelection, "small-caps")} disabled={busy || !featureSelection} onClick={() => {
        const activeSelection = featureSelectionAtActivation();
        if (activeSelection) onSaveTextMark("small-caps", activeSelection);
      }} type="button">AB</button>
      <OpenTypeFeatureButton busy={busy} feature="ligatures" featureSelection={featureSelection} getFeatureSelection={featureSelectionAtActivation} fontAvailable={supportsFontOpenTypeFeature(font, "ligatures")} hasFeatureMark={hasMarkOver} label="Ligatures" onSaveTextMark={onSaveTextMark}>æ</OpenTypeFeatureButton>
      <OpenTypeFeatureButton busy={busy} feature="stylistic-set-1" featureSelection={featureSelection} getFeatureSelection={featureSelectionAtActivation} fontAvailable={supportsFontOpenTypeFeature(font, "stylistic-set-1")} hasFeatureMark={hasMarkOver} label="Stylistic sets" onSaveTextMark={onSaveTextMark}>aa</OpenTypeFeatureButton>
    </nav>
    <div className="text-control-divider" />
    <div aria-label="Advanced Text presentation" className="text-advanced-presentation">
      <label>List
        <button aria-label="Toggle text list" aria-pressed={widget.style.listStyle === "unordered"} disabled={busy} onClick={() => onSaveStyle({ listStyle: widget.style.listStyle === "unordered" ? "none" : "unordered" })} role="switch" type="button"><i /></button>
      </label>
      <label>Outline
        <button aria-label="Toggle text outline" aria-pressed={Boolean(widget.style.textOutline)} disabled={busy} onClick={() => onSaveStyle({ textOutline: !widget.style.textOutline })} role="switch" type="button"><i /></button>
      </label>
      <label>Box Color
        <button aria-expanded={boxColorOpen} aria-label="Text box color" className="text-box-color-swatch" disabled={busy} onClick={() => setBoxColorOpen((current) => !current)} style={{ "--text-box-color": boxColor } as CSSProperties} type="button" />
      </label>
      <label>Selection
        <button aria-label="Toggle visitor text selection" aria-pressed={Boolean(widget.style.selectionEnabled)} disabled={busy} onClick={() => onSaveStyle({ selectionEnabled: !widget.style.selectionEnabled })} role="switch" type="button"><i /></button>
      </label>
    </div>
    {boxColorOpen && <div className="text-box-color-picker">
      <ColorPicker
        busy={busy}
        color={boxColor}
        colorLibrary={colorLibrary}
        onCancel={() => onPreviewStyle(null)}
        onChange={(textBoxColor) => onSaveStyle({ textBoxColor })}
        onPreview={(textBoxColor) => onPreviewStyle({ textBoxColor })}
        onSaveColorLibrary={onSaveColorLibrary}
        subject="text"
      />
    </div>}
  </section>;
};

const OpenTypeFeatureButton = ({
  busy,
  children,
  feature,
  featureSelection,
  getFeatureSelection,
  fontAvailable,
  hasFeatureMark,
  label,
  onSaveTextMark
}: {
  busy: boolean;
  children: string;
  feature: FontOpenTypeFeature;
  featureSelection: TextSelectionRange | null;
  getFeatureSelection: () => TextSelectionRange | null;
  fontAvailable: boolean;
  hasFeatureMark: (range: TextSelectionRange | null, kind: Exclude<TextMark["kind"], "link">) => boolean;
  label: string;
  onSaveTextMark: (kind: Exclude<TextMark["kind"], "link">, selection: TextSelectionRange | null) => void;
}) => <span aria-label={fontAvailable ? undefined : `Font doesn't support ${label}`} className="text-open-type-feature">
  <button
    aria-label={`Toggle ${label.toLowerCase()}`}
    aria-pressed={hasFeatureMark(featureSelection, feature)}
    disabled={busy || !featureSelection || !fontAvailable}
    onClick={() => {
      const activeSelection = getFeatureSelection();
      if (activeSelection) onSaveTextMark(feature, activeSelection);
    }}
    type="button"
  >{children}</button>
</span>;

const TextInsertPopover = ({ widgetId }: { widgetId: string }) => {
  const glyphGridRef = useRef<HTMLElement>(null);
  const [glyphScrollTop, setGlyphScrollTop] = useState(0);
  const [glyphViewportHeight, setGlyphViewportHeight] = useState(396);
  const rowCount = Math.ceil(readymagGlyphPalette.length / GLYPH_GRID_COLUMNS);
  const firstVisibleRow = Math.max(0, Math.floor(glyphScrollTop / GLYPH_GRID_ROW_HEIGHT) - GLYPH_GRID_OVERSCAN_ROWS);
  const lastVisibleRow = Math.min(
    rowCount,
    Math.ceil((glyphScrollTop + glyphViewportHeight) / GLYPH_GRID_ROW_HEIGHT) + GLYPH_GRID_OVERSCAN_ROWS
  );
  const firstGlyphIndex = firstVisibleRow * GLYPH_GRID_COLUMNS;
  const visibleGlyphs = readymagGlyphPalette.slice(firstGlyphIndex, lastVisibleRow * GLYPH_GRID_COLUMNS);

  useEffect(() => {
    const grid = glyphGridRef.current;
    if (!grid) return undefined;
    const updateViewport = (): void => setGlyphViewportHeight(Math.max(grid.clientHeight, GLYPH_GRID_ROW_HEIGHT));
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  return <section aria-label="Insert glyph" className="text-control-popover text-insert-popover">
    <h2>Insert</h2>
    <p aria-hidden="true" className="text-insert-glyph-heading">Glyph</p>
    <nav
      aria-label="Glyph palette"
      className="text-insert-glyph-grid"
      data-glyph-count={readymagGlyphPalette.length}
      onScroll={(event) => setGlyphScrollTop(event.currentTarget.scrollTop)}
      ref={glyphGridRef}
    >
      <div className="text-insert-glyph-grid-sizer" style={{ height: rowCount * GLYPH_GRID_ROW_HEIGHT }}>
        <div className="text-insert-glyph-grid-content" style={{ transform: `translateY(${firstVisibleRow * GLYPH_GRID_ROW_HEIGHT}px)` }}>
          {visibleGlyphs.map((glyph, relativeIndex) => {
            const index = firstGlyphIndex + relativeIndex;
            return <button
              aria-label={`Insert ${glyph}`}
              key={`${glyph}-${index}`}
              onClick={() => insertTextAtActiveEditorSelection(widgetId, glyph)}
              onPointerDown={(event) => event.preventDefault()}
              type="button"
            >{glyph}</button>;
          })}
        </div>
      </div>
    </nav>
    <nav aria-label="Text spaces" className="text-insert-spaces">
      {textSpaceGlyphs.map(({ glyph, label }) => <button
        aria-label={`Insert ${label}`}
        key={label}
        onClick={() => insertTextAtActiveEditorSelection(widgetId, glyph)}
        onPointerDown={(event) => event.preventDefault()}
        type="button"
      >{label}</button>)}
    </nav>
  </section>;
};

const TextLinkPopover = ({
  busy,
  getSelection,
  globalLinkStyles,
  linkPages,
  linkStyles,
  onSaveGlobalLinkStyles,
  onSaveLinkStyles,
  onSaveStyle,
  onSaveTextLink,
  selection,
  widget
}: {
  busy: boolean;
  getSelection: () => TextSelectionRange | null;
  globalLinkStyles: ProjectLinkStyleLibrary;
  linkPages: readonly TextLinkPage[];
  linkStyles: ProjectLinkStyleLibrary;
  onSaveGlobalLinkStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSaveLinkStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveTextLink: (destination: TextLinkDestination, selection: TextSelectionRange | null) => void;
  selection: TextSelectionRange | null;
  widget: TextWidget;
}) => {
  // The destination field replaces browser Selection when it takes focus.
  // Retain the opening range, then keep it fresh while the author changes a
  // range with Link already open.
  const selectionRef = useRef(selection);
  const [explicitKind, setExplicitKind] = useState<TextLinkKind | null>(null);
  const [value, setValue] = useState("");
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [kindMenuOpen, setKindMenuOpen] = useState(false);
  const [anchorMenuOpen, setAnchorMenuOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ pageId: string; widgetId: string } | null>(null);
  const [styleLibraryOpen, setStyleLibraryOpen] = useState(false);
  const dirtyRef = useRef(false);
  const kind = explicitKind ?? "website";
  const captureSelection = useCallback((): void => {
    const currentSelection = getSelection();
    if (currentSelection) selectionRef.current = currentSelection;
  }, [getSelection]);
  useLayoutEffect(() => {
    document.addEventListener("selectionchange", captureSelection);
    document.addEventListener("keyup", captureSelection);
    captureSelection();
    return () => {
      document.removeEventListener("selectionchange", captureSelection);
      document.removeEventListener("keyup", captureSelection);
    };
  }, [captureSelection]);
  const anchors = linkPages.flatMap((page) => page.anchors.map((candidate) => ({ ...candidate, pageId: page.id, pageTitle: page.title })));
  const selectedAnchor = (anchor && anchors.find((candidate) => candidate.pageId === anchor.pageId && candidate.id === anchor.widgetId)) ?? null;
  const placeholder = explicitKind === null
    ? "URL, page number..."
    : kind === "website" ? "Website URL"
      : kind === "page" ? "Type page number"
        : kind === "email" ? "Email"
          : kind === "phone" ? "Phone number"
            : "Anchor";
  const destinationFor = (): TextLinkDestination | null => {
    const trimmed = value.trim();
    if (kind === "scroll-top") return { type: "scroll-top" };
    if (kind === "go-back") return { type: "go-back" };
    if (kind === "anchor") return anchor ? { type: "anchor", ...anchor } : null;
    if (!trimmed) return "";
    if (kind === "page" || explicitKind === null && /^[1-9]\d*$/.test(trimmed)) {
      if (!/^[1-9]\d*$/.test(trimmed)) return null;
      const page = linkPages[Number(trimmed) - 1];
      return page ? { type: "page", pageId: page.id } : null;
    }
    if (kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? `mailto:${trimmed}` : null;
    if (kind === "phone") return /^\+?[\d(). -]{6,}$/.test(trimmed) ? `tel:${trimmed.replace(/[(). -]/g, "")}` : null;
    if (explicitKind === null && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
    if (explicitKind === null && /^\+?[\d(). -]{6,}$/.test(trimmed)) return `tel:${trimmed.replace(/[(). -]/g, "")}`;
    return normalizeTextLinkHref(trimmed);
  };
  const apply = (): void => {
    if (!dirtyRef.current && kind !== "scroll-top" && kind !== "go-back") return;
    const destination = destinationFor();
    if (destination === null) {
      setValidationMessage(kind === "anchor"
        ? "Choose an anchor."
        : explicitKind === null
          ? `Enter a safe URL or a page number from 1 to ${linkPages.length}.`
          : kind === "page"
            ? `Enter a page number from 1 to ${linkPages.length}.`
          : "Enter a valid link destination.");
      return;
    }
    setValidationMessage(null);
    dirtyRef.current = false;
    onSaveTextLink(destination, selectionRef.current);
  };
  const chooseKind = (nextKind: TextLinkKind): void => {
    setKindMenuOpen(false);
    setAnchorMenuOpen(false);
    setValidationMessage(null);
    setExplicitKind(nextKind);
    if (nextKind === "scroll-top" || nextKind === "go-back") {
      // These destination kinds have no free-form payload. Applying them on
      // selection mirrors Readymag and prevents an action link from being
      // mistaken for a blank-field unlink.
      dirtyRef.current = false;
      onSaveTextLink({ type: nextKind }, selectionRef.current);
    }
  };
  const shouldRetainInputFocus = (next: EventTarget | null): boolean =>
    next instanceof Element && Boolean(next.closest(".text-link-popover"));
  if (styleLibraryOpen) return <LinkStyleLibraryPopover
    busy={busy}
    globalStyles={globalLinkStyles}
    onBack={() => setStyleLibraryOpen(false)}
    onSaveGlobalStyles={onSaveGlobalLinkStyles}
    onSaveStyles={onSaveLinkStyles}
    onSelectStyle={(linkStyleId) => onSaveStyle({ linkStyleId })}
    styles={linkStyles}
    widget={widget}
  />;
  return <section
    aria-label="Text link controls"
    className="text-control-popover text-link-popover"
    onFocusCapture={captureSelection}
    onPointerDownCapture={captureSelection}
  >
    <header className="text-link-heading"><h2>Link</h2><button aria-label="Open Link styles" disabled={busy} onClick={() => setStyleLibraryOpen(true)} onPointerDown={(event) => event.preventDefault()} type="button">Styles</button></header>
    {kind === "anchor" ? <div className="text-link-anchor-row">
      <button
        aria-expanded={anchorMenuOpen}
        aria-label="Choose link anchor"
        className="text-link-anchor-picker"
        disabled={busy}
        onClick={() => setAnchorMenuOpen((open) => !open)}
        onPointerDown={(event) => event.preventDefault()}
        type="button"
      ><TextLinkAnchorIcon /></button>
      <input aria-label="Link destination" disabled={busy} placeholder={placeholder} readOnly value={selectedAnchor ? `${selectedAnchor.pageTitle}: ${selectedAnchor.label}` : ""} />
      {anchorMenuOpen && <nav aria-label="Link anchors" className="text-link-anchor-menu">
        {anchors.length > 0 ? anchors.map((candidate) => <button
          aria-checked={anchor?.pageId === candidate.pageId && anchor.widgetId === candidate.id}
          disabled={busy}
          key={`${candidate.pageId}\u0000${candidate.id}`}
          onClick={() => {
            setAnchor({ pageId: candidate.pageId, widgetId: candidate.id });
            dirtyRef.current = false;
            setAnchorMenuOpen(false);
            onSaveTextLink({ type: "anchor", pageId: candidate.pageId, widgetId: candidate.id }, selectionRef.current);
          }}
          onPointerDown={(event) => event.preventDefault()}
          role="menuitemradio"
          type="button"
        ><span>{candidate.label}</span>{candidate.label !== candidate.pageTitle && <small>{candidate.pageTitle}</small>}</button>) : <p>No anchors on this project.</p>}
      </nav>}
    </div> : kind === "scroll-top" || kind === "go-back" ? <p className="text-link-action">{kind === "scroll-top" ? "Scroll to top" : "Go back"}</p> : <div className="text-link-input-row">
      <input
        aria-invalid={validationMessage ? true : undefined}
        aria-label="Link destination"
        disabled={busy}
        onBlur={(event) => {
          if (!shouldRetainInputFocus(event.relatedTarget)) apply();
        }}
        onChange={(event) => {
          dirtyRef.current = true;
          setValue(event.target.value);
          setValidationMessage(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          } else if (event.key === "Escape") {
            dirtyRef.current = false;
            setValidationMessage(null);
            setValue("");
          }
        }}
        placeholder={placeholder}
        value={value}
      />
      <button
        aria-expanded={kindMenuOpen}
        aria-label="Link type"
        className="text-link-kind-toggle"
        disabled={busy}
        onClick={() => setKindMenuOpen((open) => !open)}
        onPointerDown={(event) => event.preventDefault()}
        type="button"
      ><TextLinkTypeIcon /></button>
    </div>}
    {(kind === "anchor" || kind === "scroll-top" || kind === "go-back") && <button
      aria-expanded={kindMenuOpen}
      aria-label="Link type"
      className="text-link-kind-toggle text-link-kind-toggle-standalone"
      disabled={busy}
      onClick={() => setKindMenuOpen((open) => !open)}
      onPointerDown={(event) => event.preventDefault()}
      type="button"
    ><TextLinkTypeIcon /></button>}
    {kindMenuOpen && <nav aria-label="Link types" className="text-link-kind-menu">
      {([
        ["website", "Website URL"],
        ["page", "Type page number"],
        ["email", "Email"],
        ["phone", "Phone number"],
        ["anchor", "Anchor"],
        ["scroll-top", "Scroll to top"],
        ["go-back", "Go back"]
      ] as const).map(([candidate, label]) => <button
        aria-checked={kind === candidate}
        disabled={busy}
        key={candidate}
        onClick={() => chooseKind(candidate)}
        onPointerDown={(event) => event.preventDefault()}
        role="menuitemradio"
        type="button"
      >{label}</button>)}
    </nav>}
    {validationMessage && <p className="text-link-validation" role="alert">{validationMessage}</p>}
  </section>;
};

const TextLinkTypeIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7.5 9.5 4.5 5 4.5-5" /></svg>;
const TextLinkAnchorIcon = () => <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4.5 1 7 .03 3.5 6L11.5 15l-7-.03-3.5-6L4.5 1Z" /><circle cx="8" cy="8" r="3" /></svg>;

const textShadowEqual = (left: TextShadow, right: TextShadow): boolean =>
  left.color.toLowerCase() === right.color.toLowerCase() &&
  left.offsetX === right.offsetX &&
  left.offsetY === right.offsetY &&
  left.blur === right.blur &&
  Boolean(left.showOnHover) === Boolean(right.showOnHover) &&
  Boolean(left.moveOnHover) === Boolean(right.moveOnHover) &&
  Boolean(left.moveOnScroll) === Boolean(right.moveOnScroll);

const defaultTextShadow = (): TextShadow => ({ color: "#000000", offsetX: 0, offsetY: 0, blur: 0 });

const TextColumnsPopover = ({ busy, draftVersion, onPreviewStyle, onSaveStyle, widget }: {
  busy: boolean;
  draftVersion: number;
  onPreviewStyle: (patch: Omit<TextStylePatch, "type"> | null) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const columnCountRef = useRef(widget.style.columnCount ?? 1);
  const columnGapRef = useRef(widget.style.columnGap ?? 0);
  const persistedColumnsRef = useRef({ count: widget.style.columnCount ?? 1, gap: widget.style.columnGap ?? 0 });
  const [columnCount, setColumnCount] = useState(columnCountRef.current);
  const [columnGap, setColumnGap] = useState(columnGapRef.current);

  useEffect(() => {
    const persisted = { count: widget.style.columnCount ?? 1, gap: widget.style.columnGap ?? 0 };
    persistedColumnsRef.current = persisted;
    columnCountRef.current = persisted.count;
    columnGapRef.current = persisted.gap;
    setColumnCount(columnCountRef.current);
    setColumnGap(columnGapRef.current);
  }, [draftVersion, widget.id]);

  const changeColumnCount = (next: number): void => {
    const count = Math.min(12, Math.max(1, Math.round(next)));
    columnCountRef.current = count;
    setColumnCount(count);
    onPreviewStyle({ columnCount: count });
  };
  const changeColumnGap = (next: number): void => {
    const gap = Math.max(0, Math.round(next));
    columnGapRef.current = gap;
    setColumnGap(gap);
    onPreviewStyle({ columnGap: gap });
  };
  const cancelPreview = (): void => {
    columnCountRef.current = persistedColumnsRef.current.count;
    columnGapRef.current = persistedColumnsRef.current.gap;
    setColumnCount(columnCountRef.current);
    setColumnGap(columnGapRef.current);
    onPreviewStyle(null);
  };
  const commitColumnCount = (): void => {
    if (columnCountRef.current === persistedColumnsRef.current.count) {
      onPreviewStyle(null);
      return;
    }
    onSaveStyle({ columnCount: columnCountRef.current });
  };
  const commitColumnGap = (): void => {
    if (columnGapRef.current === persistedColumnsRef.current.gap) {
      onPreviewStyle(null);
      return;
    }
    onSaveStyle({ columnGap: columnGapRef.current });
  };

  return <section aria-label="Text columns controls" className="text-control-popover text-columns-popover">
    <h2>Columns</h2>
    <label aria-label="Column count" className="text-columns-field text-columns-count-field">
      <ColumnCountRuler count={columnCount} />
      <NumberScrubber
        ariaLabel="Text column count"
        axis="vertical"
        disabled={busy}
        dragPixelsPerUnit={6}
        max={12}
        min={1}
        onCancel={cancelPreview}
        onCommit={commitColumnCount}
        onValueChange={changeColumnCount}
        precision={0}
        value={columnCount}
      />
    </label>
    <label className="text-columns-field">
      <span>Gap</span>
      <NumberScrubber
        ariaLabel="Text column gap"
        axis="horizontal"
        disabled={busy}
        dragPixelsPerUnit={3}
        min={0}
        onCancel={cancelPreview}
        onCommit={commitColumnGap}
        onValueChange={changeColumnGap}
        precision={0}
        value={columnGap}
      />
    </label>
  </section>;
};

const ColumnCountRuler = ({ count }: { count: number }) => <span aria-hidden="true" className="text-column-count-ruler">
  {Array.from({ length: 12 }, (_, index) => <i className={index < count ? "is-active" : undefined} key={index} />)}
</span>;

const TextShadowPopover = ({ busy, colorLibrary, draftVersion, onPreviewStyle, onSaveColorLibrary, onSaveStyle, widget }: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  draftVersion: number;
  onPreviewStyle: (patch: Omit<TextStylePatch, "type"> | null) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  widget: TextWidget;
}) => {
  const shadowRef = useRef<TextShadow>(widget.style.textShadow ?? defaultTextShadow());
  const persistedShadowRef = useRef<TextShadow | undefined>(widget.style.textShadow);
  const [shadow, setShadow] = useState(shadowRef.current);
  const [colorOpen, setColorOpen] = useState(false);
  const enabled = widget.style.textShadow !== undefined;

  useEffect(() => {
    persistedShadowRef.current = widget.style.textShadow;
    shadowRef.current = persistedShadowRef.current ?? defaultTextShadow();
    setShadow(shadowRef.current);
    setColorOpen(false);
  }, [draftVersion, widget.id]);

  const changeShadow = (next: TextShadow): void => {
    shadowRef.current = next;
    setShadow(next);
    onPreviewStyle({ textShadow: next });
  };
  const cancelPreview = (): void => {
    const next = persistedShadowRef.current ?? defaultTextShadow();
    shadowRef.current = next;
    setShadow(next);
    onPreviewStyle(null);
  };
  const commitShadow = (): void => {
    const persisted = persistedShadowRef.current;
    if (persisted && textShadowEqual(shadowRef.current, persisted)) {
      onPreviewStyle(null);
      return;
    }
    onSaveStyle({ textShadow: shadowRef.current });
  };
  const toggleShadow = (): void => {
    if (enabled) {
      setColorOpen(false);
      onPreviewStyle(null);
      onSaveStyle({ textShadow: null });
      return;
    }
    const next = shadowRef.current;
    onPreviewStyle({ textShadow: next });
    onSaveStyle({ textShadow: next });
  };
  const toggleBehavior = (behavior: "showOnHover" | "moveOnHover" | "moveOnScroll"): void => {
    const next = { ...shadowRef.current, [behavior]: !shadowRef.current[behavior] };
    shadowRef.current = next;
    setShadow(next);
    onPreviewStyle({ textShadow: next });
    onSaveStyle({ textShadow: next });
  };

  return <section aria-label="Text shadow controls" className="text-control-popover text-shadow-popover">
    <header>
      <h2>Shadow</h2>
      <label> {enabled ? "On" : "Off"}
        <button
          aria-label={enabled ? "Disable text shadow" : "Enable text shadow"}
          aria-pressed={enabled}
          disabled={busy}
          onClick={toggleShadow}
          type="button"
        ><i /></button>
      </label>
    </header>
    <TextShadowPositionControl
      disabled={busy || !enabled}
      offsetX={shadow.offsetX}
      offsetY={shadow.offsetY}
      onCancel={cancelPreview}
      onCommit={commitShadow}
      onPreview={(offsetX, offsetY) => changeShadow({ ...shadowRef.current, offsetX, offsetY })}
    />
    <div className="text-shadow-metrics">
      <label><span>X offset</span><NumberScrubber ariaLabel="Text shadow horizontal offset" axis="horizontal" disabled={busy || !enabled} dragPixelsPerUnit={2} onCancel={cancelPreview} onCommit={commitShadow} onValueChange={(offsetX) => changeShadow({ ...shadowRef.current, offsetX })} precision={0} value={shadow.offsetX} /></label>
      <label><span>Y offset</span><NumberScrubber ariaLabel="Text shadow vertical offset" axis="vertical" disabled={busy || !enabled} dragPixelsPerUnit={2} onCancel={cancelPreview} onCommit={commitShadow} onValueChange={(offsetY) => changeShadow({ ...shadowRef.current, offsetY })} precision={0} value={shadow.offsetY} /></label>
      <label><span>Blur</span><NumberScrubber ariaLabel="Text shadow blur" axis="horizontal" disabled={busy || !enabled} dragPixelsPerUnit={2} min={0} onCancel={cancelPreview} onCommit={commitShadow} onValueChange={(blur) => changeShadow({ ...shadowRef.current, blur })} precision={0} value={shadow.blur} /></label>
    </div>
    <div className="text-shadow-color">
      <span>Color</span>
      <button aria-expanded={colorOpen} aria-label="Text shadow color" disabled={busy || !enabled} onClick={() => setColorOpen((current) => !current)} style={{ "--text-shadow-color": shadow.color } as CSSProperties} type="button" />
    </div>
    <div className="text-shadow-behaviors">
      <ShadowBehaviorControl checked={Boolean(shadow.showOnHover)} disabled={busy || !enabled} label="Show on hover" onChange={() => toggleBehavior("showOnHover")} />
      <ShadowBehaviorControl checked={Boolean(shadow.moveOnHover)} disabled={busy || !enabled} label="Move on hover" onChange={() => toggleBehavior("moveOnHover")} />
      <ShadowBehaviorControl checked={Boolean(shadow.moveOnScroll)} disabled={busy || !enabled} label="Move on scroll" onChange={() => toggleBehavior("moveOnScroll")} />
    </div>
    {enabled && colorOpen && <div className="text-shadow-color-picker">
        <ColorPicker
          busy={busy}
          color={shadow.color}
          colorLibrary={colorLibrary}
          onCancel={cancelPreview}
          onChange={commitShadow}
          onPreview={(color) => changeShadow({ ...shadowRef.current, color })}
          onSaveColorLibrary={onSaveColorLibrary}
          subject="text-shadow"
        />
      </div>}
  </section>;
};

const SHADOW_POSITION_MAX_OFFSET = 50;

const TextShadowPositionControl = ({ disabled, offsetX, offsetY, onCancel, onCommit, onPreview }: {
  disabled: boolean;
  offsetX: number;
  offsetY: number;
  onCancel: () => void;
  onCommit: () => void;
  onPreview: (offsetX: number, offsetY: number) => void;
}) => {
  const interactionRef = useRef<{ pointerId: number } | null>(null);
  const positionForPointer = (element: HTMLButtonElement, clientX: number, clientY: number): void => {
    const bounds = element.getBoundingClientRect();
    const radius = Math.max(1, bounds.width / 2 - 10);
    const clamp = (value: number): number => Math.max(-1, Math.min(1, value));
    onPreview(
      Math.round(clamp((clientX - (bounds.left + bounds.width / 2)) / radius) * SHADOW_POSITION_MAX_OFFSET),
      Math.round(clamp((clientY - (bounds.top + bounds.height / 2)) / radius) * SHADOW_POSITION_MAX_OFFSET)
    );
  };
  const percent = (value: number): number => Math.max(-1, Math.min(1, value / SHADOW_POSITION_MAX_OFFSET)) * 100;

  return <button
    aria-label="Set text shadow offset"
    className="text-shadow-position-control"
    disabled={disabled}
    onPointerCancel={(event) => {
      if (interactionRef.current?.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      onCancel();
    }}
    onPointerDown={(event) => {
      event.preventDefault();
      interactionRef.current = { pointerId: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId);
      positionForPointer(event.currentTarget, event.clientX, event.clientY);
    }}
    onPointerMove={(event) => {
      if (interactionRef.current?.pointerId !== event.pointerId) return;
      positionForPointer(event.currentTarget, event.clientX, event.clientY);
    }}
    onPointerUp={(event) => {
      if (interactionRef.current?.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      onCommit();
    }}
    style={{ "--text-shadow-position-x": `${percent(offsetX)}%`, "--text-shadow-position-y": `${percent(offsetY)}%` } as CSSProperties}
    type="button"
  ><i /></button>;
};

const ShadowBehaviorControl = ({ checked, disabled, label, onChange }: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: () => void;
}) => <label>{label}
  <button aria-label={`Toggle ${label.toLowerCase()}`} aria-pressed={checked} disabled={disabled} onClick={onChange} role="switch" type="button"><i /></button>
</label>;

const textAnimationTriggers: readonly { label: string; value: WidgetAnimationTrigger }[] = [
  { label: "Load", value: "load" },
  { label: "Scroll", value: "scroll" },
  { label: "Hover", value: "hover" },
  { label: "Click", value: "click" }
];

const textAnimationPresets: readonly { label: string; value: WidgetAnimationPreset }[] = [
  { label: "Fade&Scale", value: "fade-scale" },
  { label: "Fade In", value: "fade-in" },
  { label: "Scale Big", value: "scale-big" },
  { label: "Move&Fade", value: "move-fade" },
  { label: "Pulse", value: "pulse" },
  { label: "Rotate", value: "rotate" }
];

const textAnimationActions: readonly { action: WidgetAnimationAction; label: string }[] = [
  { label: "Move", action: { kind: "move", x: 0, y: 28 } },
  { label: "Opacity", action: { kind: "opacity", opacity: 0 } },
  { label: "Rotate", action: { kind: "rotate", degrees: -16 } },
  { label: "Scale", action: { kind: "scale", percent: 84 } }
];

const animationDraftFor = (animation: WidgetAnimation | undefined): { trigger: WidgetAnimationTrigger; actions: WidgetAnimationAction[] } => ({
  trigger: animation?.trigger ?? "load",
  actions: animation ? widgetAnimationActions(animation).map((action) => ({ ...action })) : []
});

/** A portable action timeline which retains the fast preset path for existing
 * documents. Adding/editing an action upgrades that one animation to the
 * explicit form; actions always animate back to authored geometry. */
const TextAnimationPopover = ({ animation, busy, onSaveAnimation }: {
  animation: WidgetAnimation | undefined;
  busy: boolean;
  onSaveAnimation: (animation: WidgetAnimation | null) => void;
}) => {
  const [draft, setDraft] = useState(() => animationDraftFor(animation));
  const draftRef = useRef(draft);

  useEffect(() => {
    const next = animationDraftFor(animation);
    draftRef.current = next;
    setDraft(next);
  }, [animation]);

  const replaceDraft = (next: { trigger: WidgetAnimationTrigger; actions: WidgetAnimationAction[] }, save = false): void => {
    draftRef.current = next;
    setDraft(next);
    if (save && next.actions.length > 0) onSaveAnimation(next);
  };
  const commitDraft = (): void => {
    if (draftRef.current.actions.length > 0) onSaveAnimation(draftRef.current);
  };
  const cancelDraft = (): void => {
    const next = animationDraftFor(animation);
    draftRef.current = next;
    setDraft(next);
  };
  const updateAction = (index: number, action: WidgetAnimationAction): void => {
    const next = { ...draftRef.current, actions: draftRef.current.actions.map((current, currentIndex) => currentIndex === index ? action : current) };
    replaceDraft(next);
  };
  const addAction = (action: WidgetAnimationAction): void => {
    const next = { ...draftRef.current, actions: [...draftRef.current.actions, { ...action }] };
    replaceDraft(next, true);
  };
  const removeAction = (index: number): void => {
    const next = { ...draftRef.current, actions: draftRef.current.actions.filter((_, currentIndex) => currentIndex !== index) };
    if (next.actions.length === 0) {
      draftRef.current = next;
      setDraft(next);
      onSaveAnimation(null);
      return;
    }
    replaceDraft(next, true);
  };

  return <section aria-label="Text animation controls" className="text-control-popover text-animation-popover">
    <h2>Animation</h2>
    <p>Animate on</p>
    <nav aria-label="Text animation trigger" className="text-animation-triggers">
      {textAnimationTriggers.map((candidate) => <button
        aria-pressed={draft.trigger === candidate.value}
        disabled={busy}
        key={candidate.value}
        onClick={() => replaceDraft({ ...draftRef.current, trigger: candidate.value }, true)}
        type="button"
      >{candidate.label}</button>)}
    </nav>
    <div className="text-animation-divider" />
    <p>Actions run in order</p>
    {draft.actions.length > 0 && <ol aria-label="Animation actions" className="text-animation-actions">
      {draft.actions.map((action, index) => <li key={`${action.kind}-${index}`}>
        <div><strong>{index + 1}. {action.kind}</strong><button aria-label={`Remove ${action.kind} action`} disabled={busy} onClick={() => removeAction(index)} type="button">×</button></div>
        {action.kind === "move" && <span className="text-animation-action-fields">
          <label>X<NumberScrubber ariaLabel="Animation move horizontal offset" axis="horizontal" disabled={busy} dragPixelsPerUnit={3} max={2_000} min={-2_000} onCancel={cancelDraft} onCommit={commitDraft} onValueChange={(x) => updateAction(index, { ...action, x })} precision={0} value={action.x} /></label>
          <label>Y<NumberScrubber ariaLabel="Animation move vertical offset" axis="vertical" disabled={busy} dragPixelsPerUnit={3} max={2_000} min={-2_000} onCancel={cancelDraft} onCommit={commitDraft} onValueChange={(y) => updateAction(index, { ...action, y })} precision={0} value={action.y} /></label>
        </span>}
        {action.kind === "opacity" && <label className="text-animation-action-fields">Start %<NumberScrubber ariaLabel="Animation starting opacity" axis="vertical" disabled={busy} dragPixelsPerUnit={3} max={100} min={0} onCancel={cancelDraft} onCommit={commitDraft} onValueChange={(opacity) => updateAction(index, { ...action, opacity })} precision={0} value={action.opacity} /></label>}
        {action.kind === "rotate" && <label className="text-animation-action-fields">Start °<NumberScrubber ariaLabel="Animation starting rotation" axis="horizontal" disabled={busy} dragPixelsPerUnit={3} max={3_600} min={-3_600} onCancel={cancelDraft} onCommit={commitDraft} onValueChange={(degrees) => updateAction(index, { ...action, degrees })} precision={0} value={action.degrees} /></label>}
        {action.kind === "scale" && <label className="text-animation-action-fields">Start %<NumberScrubber ariaLabel="Animation starting scale" axis="vertical" disabled={busy} dragPixelsPerUnit={3} max={1_000} min={1} onCancel={cancelDraft} onCommit={commitDraft} onValueChange={(percent) => updateAction(index, { ...action, percent })} precision={0} value={action.percent} /></label>}
      </li>)}
    </ol>}
    <nav aria-label="Add animation action" className="text-animation-action-options">
      {textAnimationActions.map((candidate) => <button disabled={busy || draft.actions.length >= 32} key={candidate.label} onClick={() => addAction(candidate.action)} type="button">+ {candidate.label}</button>)}
    </nav>
    <div className="text-animation-divider" />
    <p>Use a preset</p>
    <nav aria-label="Text animation presets" className="text-animation-presets">
      {textAnimationPresets.map((candidate) => <button
        aria-pressed={Boolean(animation && isWidgetAnimationPreset(animation) && animation.trigger === draft.trigger && animation.preset === candidate.value)}
        disabled={busy}
        key={candidate.value}
        onClick={() => onSaveAnimation({ preset: candidate.value, trigger: draftRef.current.trigger })}
        type="button"
      >{candidate.label}<span aria-hidden="true">+</span></button>)}
    </nav>
    {animation && <button className="text-animation-clear" disabled={busy} onClick={() => onSaveAnimation(null)} type="button">Clear animation</button>}
  </section>;
};

/** A custom cursor is an ordinary project image, uploaded through the same
 * durable asset pipeline as pictures. The file control never keeps browser
 * local state: a completed upload immediately saves its asset reference. */
const TextCursorPopover = ({ assetVersionId, busy, onSaveCursor, onUploadCursor }: {
  assetVersionId: string | undefined;
  busy: boolean;
  onSaveCursor: (assetVersionId: string | null) => void;
  onUploadCursor: (file: File | null) => void;
}) => {
  const upload = (event: ChangeEvent<HTMLInputElement>): void => {
    onUploadCursor(event.currentTarget.files?.[0] ?? null);
    event.currentTarget.value = "";
  };

  return <section aria-label="Text custom cursor controls" className="text-control-popover text-cursor-popover">
    <h2>Custom cursor</h2>
    <p>On widget hover</p>
    <label className="text-cursor-upload">
      Choose file
      <input accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload} type="file" />
    </label>
    {assetVersionId && <button className="text-cursor-clear" disabled={busy} onClick={() => onSaveCursor(null)} type="button">Use standard cursor</button>}
  </section>;
};

/** Widget presets retain the selected Text snapshot; the palette always gives
 * the later insertion a fresh id and an initial Canvas placement. */
const TextPresetPopover = ({ busy, onSavePreset }: {
  busy: boolean;
  onSavePreset: (name: string) => Promise<boolean>;
}) => {
  const [name, setName] = useState("Text preset");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const save = async (): Promise<void> => {
    const nextName = name.trim();
    if (!nextName || busy || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onSavePreset(nextName);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return <section aria-label="Save Text preset" className="text-control-popover text-preset-popover">
    <h2>Save to presets</h2>
    <label>Name<input aria-label="Preset name" disabled={busy || saving} maxLength={80} onChange={(event) => setName(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} value={name} /></label>
    <button disabled={busy || saving || name.trim().length === 0} onClick={() => void save()} type="button">Save preset</button>
  </section>;
};

const viewportAnchors: readonly { label: string; value: WidgetViewportAnchor }[] = [
  { label: "Top left", value: "top-left" },
  { label: "Top center", value: "top-center" },
  { label: "Top right", value: "top-right" },
  { label: "Center left", value: "center-left" },
  { label: "Center", value: "center" },
  { label: "Center right", value: "center-right" },
  { label: "Bottom left", value: "bottom-left" },
  { label: "Bottom center", value: "bottom-center" },
  { label: "Bottom right", value: "bottom-right" }
];

/** The screen-position grid is a durable Viewer mode, not a Canvas geometry
 * edit. That keeps a fixed widget edit-friendly while making Scale Layout
 * irrelevant to its visitor-facing anchor. */
const stickyEdgeButtons: readonly { edge: WidgetStickyEdge; label: string }[] = [
  { edge: "top", label: "Sticky top" },
  { edge: "left", label: "Sticky left" },
  { edge: "right", label: "Sticky right" },
  { edge: "bottom", label: "Sticky bottom" }
];

const TextPositionPopover = ({ allPages, abovePages, anchor, busy, onSaveAbovePages, onSaveAllPages, onSaveViewportAnchor, onToggleStickyEdge, stickyEdges }: {
  allPages: boolean;
  abovePages: boolean;
  anchor: WidgetViewportAnchor | undefined;
  busy: boolean;
  onSaveAbovePages: (abovePages: boolean) => void;
  onSaveAllPages: (allPages: boolean) => void;
  onSaveViewportAnchor: (anchor: WidgetViewportAnchor | null) => void;
  onToggleStickyEdge: (edge: WidgetStickyEdge, enabled: boolean) => void;
  stickyEdges: WidgetStickyEdges | undefined;
}) => <section aria-label="Text position controls" className="text-control-popover text-position-popover">
  <h2>Position</h2>
  <p>Fix on screen</p>
  <nav aria-label="Fixed screen position" className="text-position-grid">
    {viewportAnchors.map((candidate) => <button
      aria-label={candidate.label}
      aria-pressed={anchor === candidate.value}
      disabled={busy}
      key={candidate.value}
      onClick={() => onSaveViewportAnchor(candidate.value)}
      type="button"
    ><i /></button>)}
  </nav>
  {anchor && <button className="text-position-clear" disabled={busy} onClick={() => onSaveViewportAnchor(null)} type="button">Unfix from screen</button>}
  <button aria-checked={allPages} className="text-position-toggle" disabled={busy} onClick={() => onSaveAllPages(!allPages)} role="switch" type="button">
    <span>On all pages</span><i aria-hidden="true" />
  </button>
  <button aria-checked={abovePages} className="text-position-toggle" disabled={busy} onClick={() => onSaveAbovePages(!abovePages)} role="switch" type="button">
    <span>Above pages</span><i aria-hidden="true" />
  </button>
  <p className="text-sticky-edge-label">Stick to page edges</p>
  <nav aria-label="Sticky page edges" className="text-sticky-edge-grid">
    {stickyEdgeButtons.map(({ edge, label }) => <button
      aria-label={label}
      aria-pressed={stickyEdges?.[edge] !== undefined}
      className={`is-${edge}`}
      disabled={busy || anchor !== undefined}
      key={edge}
      onClick={() => onToggleStickyEdge(edge, stickyEdges?.[edge] === undefined)}
      type="button"
    ><i /></button>)}
  </nav>
</section>;

const decorationOrder = ["underline", "overline", "line-through"] as const;
type DecorationLine = typeof decorationOrder[number];

const hasTextDecoration = (value: TextDecoration, line: DecorationLine): boolean => value.split(" ").includes(line);

const toggleTextDecoration = (value: TextDecoration, line: DecorationLine): TextDecoration => {
  const active = new Set(value === "none" ? [] : value.split(" "));
  if (active.has(line)) active.delete(line);
  else active.add(line);
  const next = decorationOrder.filter((candidate) => active.has(candidate)).join(" ");
  return (next || "none") as TextDecoration;
};

const TextAlignmentMark = ({ alignment }: { alignment: NonNullable<TextWidget["style"]["textAlign"]> }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={alignment === "left" ? "M4 6h16M4 10h11M4 14h16M4 18h9" : alignment === "center" ? "M4 6h16M7 10h10M4 14h16M6 18h12" : alignment === "right" ? "M4 6h16M9 10h11M4 14h16M11 18h9" : "M4 6h16M4 10h16M4 14h16M4 18h16"} /></svg>;
const TextAutoHeightIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M4 12h12M4 17h16" /></svg>;
const TextFixedHeightIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><rect height="11" rx=".5" width="12" x="6" y="6.5" /></svg>;
const TextVerticalAlignIcon = ({ edge }: { edge: "top" | "bottom" }) => <svg aria-hidden="true" viewBox="0 0 18 18"><path d={edge === "top" ? "M9 14V4m0 0-3 3m3-3 3 3" : "M9 4v10m0 0-3-3m3 3 3-3"} /></svg>;

const TextRotatePopover = ({
  busy,
  flipX,
  flipY,
  onSaveGeometry,
  rotation
}: {
  busy: boolean;
  flipX: boolean;
  flipY: boolean;
  onSaveGeometry: (patch: GeometryPatch) => void;
  rotation: number;
}) => {
  const [value, setValue] = useState(String(Math.round(rotation)));
  const inputRef = useRef<HTMLInputElement>(null);
  const interactionRef = useRef<{ pointerId: number; startY: number; startRotation: number; dragging: boolean } | null>(null);
  const editingRef = useRef(false);
  const valueRef = useRef(value);

  const setRotationValue = (nextValue: string): void => {
    valueRef.current = nextValue;
    setValue(nextValue);
  };

  useEffect(() => {
    if (!editingRef.current && !interactionRef.current?.dragging) setRotationValue(String(Math.round(rotation)));
  }, [rotation]);

  const commit = (): void => {
    const nextRotation = Number(valueRef.current);
    if (!Number.isFinite(nextRotation)) {
      setRotationValue(String(Math.round(rotation)));
      return;
    }
    if (nextRotation !== rotation) onSaveGeometry({ rotation: nextRotation });
  };
  const applyRotation = (rawValue: string): void => {
    setRotationValue(rawValue);
    const nextRotation = Number(rawValue);
    if (Number.isFinite(nextRotation) && nextRotation !== rotation) onSaveGeometry({ rotation: nextRotation });
  };
  const quarterTurn = (degrees: number): void => {
    const nextRotation = rotation + degrees;
    setRotationValue(String(nextRotation));
    onSaveGeometry({ rotation: nextRotation });
  };
  const visualRotation = value.trim().length > 0 ? value : "0";
  const digitWidth = [...visualRotation].reduce((total, character) => total + (character === "-" ? 13 : character === "." ? 10 : 22), 0);
  const inputWidth = Math.max(34, digitWidth + 10);
  const degreeOffset = Math.round(digitWidth / 2 + 2);

  return <section aria-label="Text rotation controls" className="text-control-popover text-rotate-popover">
    <h2>Rotate</h2>
    <label className="text-rotation-value" style={{ "--rotation-degree-offset": `${degreeOffset}px`, "--rotation-input-width": `${inputWidth}px` } as CSSProperties}>
      <span className="editor-visually-hidden">Rotation degrees</span>
      <input
        aria-label="Rotation degrees"
        inputMode="decimal"
        onBlur={() => {
          editingRef.current = false;
          commit();
        }}
        onChange={(event) => applyRotation(event.currentTarget.value)}
        onFocus={() => {
          editingRef.current = true;
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setRotationValue(String(Math.round(rotation)));
            event.currentTarget.blur();
          }
        }}
        onPointerDown={(event) => {
          interactionRef.current = { pointerId: event.pointerId, startY: event.clientY, startRotation: Number(valueRef.current) || rotation, dragging: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const interaction = interactionRef.current;
          if (!interaction || interaction.pointerId !== event.pointerId) return;
          const delta = interaction.startY - event.clientY;
          if (!interaction.dragging && Math.abs(delta) < 3) return;
          interaction.dragging = true;
          event.preventDefault();
          applyRotation(String(Math.round(interaction.startRotation + delta)));
        }}
        onPointerUp={(event) => {
          const interaction = interactionRef.current;
          if (!interaction || interaction.pointerId !== event.pointerId) return;
          interactionRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          if (interaction.dragging) {
            event.preventDefault();
            inputRef.current?.blur();
          }
        }}
        onPointerCancel={(event) => {
          if (interactionRef.current?.pointerId !== event.pointerId) return;
          interactionRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        ref={inputRef}
        type="text"
        value={value}
      />
      <span aria-hidden="true">°</span>
    </label>
    <nav aria-label="Rotation actions" className="text-rotate-actions">
      <button aria-label="Rotate counterclockwise 90 degrees" disabled={busy} onClick={() => quarterTurn(-90)} type="button"><QuarterTurnIcon direction="counterclockwise" /></button>
      <button aria-label="Flip horizontal" aria-pressed={flipX} disabled={busy} onClick={() => onSaveGeometry({ flipX: !flipX })} type="button"><FlipHorizontalIcon /></button>
      <button aria-label="Flip vertical" aria-pressed={flipY} disabled={busy} onClick={() => onSaveGeometry({ flipY: !flipY })} type="button"><FlipVerticalIcon /></button>
      <button aria-label="Rotate clockwise 90 degrees" disabled={busy} onClick={() => quarterTurn(90)} type="button"><QuarterTurnIcon direction="clockwise" /></button>
    </nav>
  </section>;
};

const QuarterTurnIcon = ({ direction }: { direction: "clockwise" | "counterclockwise" }) => <svg aria-hidden="true" viewBox="0 0 28 28">
  <path d={direction === "clockwise" ? "M8 11a8 8 0 0 1 12 1m0 0-4-1m4 1-1-4" : "M20 11a8 8 0 0 0-12 1m0 0 4-1m-4 1 1-4"} />
  <rect fill="currentColor" height="10" rx="1" stroke="none" width="12" x="8" y="16" />
</svg>;

const FlipHorizontalIcon = () => <svg aria-hidden="true" viewBox="0 0 28 28"><path d="M14 7v14" /><path d="m5 22 8-14v14Z" fill="currentColor" stroke="none" /><path d="m23 22-8-14v14Z" fill="#bbb" stroke="none" /></svg>;
const FlipVerticalIcon = () => <svg aria-hidden="true" viewBox="0 0 28 28"><path d="M7 14h14" /><path d="m22 5-14 8h14Z" fill="#bbb" stroke="none" /><path d="m22 23-14-8h14Z" fill="currentColor" stroke="none" /></svg>;

/** Returns a stable range only when the browser selection belongs to one Text widget. */
const textSelectionRangeFor = (widgetId: string): TextSelectionRange | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const root = textRootForWidget(widgetId);
  if (!root) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = textEditorOffsetBefore(root, range.startContainer, range.startOffset);
  const end = textEditorOffsetBefore(root, range.endContainer, range.endOffset);
  if (start === null || end === null) return null;
  return start < end ? { start, end } : end < start ? { start: end, end: start } : null;
};

const hasCollapsedTextSelectionFor = (widgetId: string): boolean => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
  const root = textRootForWidget(widgetId);
  if (!root) return false;
  const range = selection.getRangeAt(0);
  return root.contains(range.startContainer) && root.contains(range.endContainer);
};

/** While Canvas is editing, its static presentation and contentEditable can
 * briefly coexist for the same widget. Native selection only belongs to the
 * editable surface, so it must win over the ordinary rendered fallback. */
const textRootForWidget = (widgetId: string): HTMLElement | undefined => {
  const selector = `.sm-text[data-widget-id="${CSS.escape(widgetId)}"]`;
  const roots = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return roots.find((element) => element.dataset.textEditing === "true") ?? roots[0];
};
