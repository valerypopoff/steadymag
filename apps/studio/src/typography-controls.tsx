import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  fontCatalog,
  fontFaceCss,
  getFont,
  normalizeFontLibrary,
  supportsFontWeight,
  variableFontWeightRange,
  type FontCatalogEntry,
  type FontCategory
} from "@steadymag/font-catalog";
import { allTextStyles, type ProjectColorLibrary, type ProjectTextStyleLibrary, type TextStyleDefinition, type TextStylePatch, type TextWidget } from "@steadymag/document-model";

import { TextStylePopover } from "./text-style-controls.js";
import { NumberScrubber } from "./number-scrubber.js";
import { MAX_TYPOGRAPHY_METRIC, linkedFontSize, linkedLetterSpacing, linkedLineHeightPixels, roundTypographyMetric, typographyMetricPatch, typographyScaleProgress } from "./typography-values.js";

const TYPOGRAPHY_RULER_TOP = 42;
const TYPOGRAPHY_RULER_HEIGHT = 108;
const TYPOGRAPHY_RULER_END_INSET = 16;
const TYPOGRAPHY_VALUE_HEIGHT = 38;
const TYPOGRAPHY_DOT_SIZE = 14;
const TYPOGRAPHY_DOT_DISTANCE = 18;
const TYPOGRAPHY_METRICS_WIDTH = 136;
const TYPOGRAPHY_FONT_SIZE_DOT_X = TYPOGRAPHY_METRICS_WIDTH / 2 - TYPOGRAPHY_DOT_DISTANCE / 2;
const TYPOGRAPHY_LINE_HEIGHT_DOT_X = TYPOGRAPHY_METRICS_WIDTH / 2 + TYPOGRAPHY_DOT_DISTANCE / 2;

const fontWeightLabel = (weight: number): string => {
  if (weight <= 100) return "Thin";
  if (weight <= 200) return "Extra Light";
  if (weight <= 300) return "Light";
  if (weight <= 400) return "Normal";
  if (weight <= 500) return "Medium";
  if (weight <= 600) return "Semi Bold";
  if (weight <= 700) return "Bold";
  if (weight <= 800) return "Extra Bold";
  return "Black";
};

const typographyMetricPositionForScaleProgress = (scaleProgress: number): number =>
  TYPOGRAPHY_RULER_TOP + TYPOGRAPHY_RULER_END_INSET
  + (1 - scaleProgress) * (TYPOGRAPHY_RULER_HEIGHT - TYPOGRAPHY_RULER_END_INSET * 2);

const typographyMetricPosition = (value: number): number =>
  typographyMetricPositionForScaleProgress(typographyScaleProgress(value));

const typographyMetricDotStyle = (value: number): { top: string } => ({
  top: `${typographyMetricPosition(value) - TYPOGRAPHY_DOT_SIZE / 2}px`
});

const typographyMetricNumberStyle = (value: number): { top: string } => ({
  top: `${typographyMetricPosition(value) - TYPOGRAPHY_VALUE_HEIGHT / 2}px`
});

const LinkedMetricShape = ({ fontSize, lineHeightPixels }: { fontSize: number; lineHeightPixels: number }) => {
  const fontSizeY = typographyMetricPosition(fontSize);
  const lineHeightY = typographyMetricPosition(lineHeightPixels);

  return <svg
    aria-hidden="true"
    className="text-metric-linked-shape"
    data-typography-connection="font-size-line-height"
    viewBox={`0 0 ${TYPOGRAPHY_METRICS_WIDTH} 227`}
  >
    <path d={`M ${TYPOGRAPHY_FONT_SIZE_DOT_X} ${fontSizeY} L ${TYPOGRAPHY_LINE_HEIGHT_DOT_X} ${lineHeightY}`} />
    <circle cx={TYPOGRAPHY_FONT_SIZE_DOT_X} cy={fontSizeY} data-typography-dot="font-size" r={TYPOGRAPHY_DOT_SIZE / 2} />
    <circle cx={TYPOGRAPHY_LINE_HEIGHT_DOT_X} cy={lineHeightY} data-typography-dot="line-height" r={TYPOGRAPHY_DOT_SIZE / 2} />
  </svg>;
};

const visibleTypographyMetrics = (style: TextWidget["style"]) => ({
  fontSize: roundTypographyMetric(style.fontSize),
  letterSpacing: style.letterSpacing,
  lineHeightPixels: roundTypographyMetric(style.fontSize * style.lineHeight)
});

export const TypographyPopover = ({
  busy,
  colorLibrary,
  draftVersion,
  fontLibrary,
  globalStyles,
  onAdoptFont,
  onApplyStyle,
  onPreviewStyle,
  onSaveColorLibrary,
  onSaveGlobalStyles,
  onSaveStyle,
  onSaveStyles,
  styles,
  usedStyleIds,
  widget
}: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  draftVersion: number;
  fontLibrary: readonly string[] | undefined;
  globalStyles: ProjectTextStyleLibrary;
  onAdoptFont: (fontId: string, fontWeight: number) => Promise<boolean>;
  onApplyStyle: (style: TextStyleDefinition | null) => void;
  onPreviewStyle: (patch: Omit<TextStylePatch, "type"> | null) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveGlobalStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  onSaveStyle: (patch: Omit<TextStylePatch, "type">) => void;
  onSaveStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  styles: ProjectTextStyleLibrary;
  usedStyleIds: readonly string[];
  widget: TextWidget;
}) => {
  const initialMetrics = visibleTypographyMetrics(widget.style);
  const [view, setView] = useState<"metrics" | "fonts" | "styles">("metrics");
  // Readymag keeps a style target visible while an author makes a direct
  // tweak, so they can either reset that Text back to its named style or
  // deliberately promote the tweak into the style. A direct style command
  // removes `styleId` by design, therefore the target cannot be derived from
  // the current widget alone after the first edit.
  const [styleTargetId, setStyleTargetId] = useState<string | null>(widget.style.styleId ?? null);
  const [linked, setLinked] = useState(true);
  const [letterSpacingLinked, setLetterSpacingLinked] = useState(false);
  const [fontSize, setFontSize] = useState(initialMetrics.fontSize);
  const [lineHeightPixels, setLineHeightPixels] = useState(initialMetrics.lineHeightPixels);
  const [letterSpacing, setLetterSpacing] = useState(widget.style.letterSpacing);
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [librarySelection, setLibrarySelection] = useState(widget.style.fontId ?? fontCatalog[0]!.id);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedFont = getFont(widget.style.fontId);
  const adoptedFontIds = normalizeFontLibrary(fontLibrary);
  const adoptedFonts = adoptedFontIds.map((fontId) => getFont(fontId)).filter((font): font is FontCatalogEntry => Boolean(font));
  const availableTextStyles = allTextStyles(styles, adoptedFontIds[0] ?? widget.style.fontId ?? "roboto");
  const selectedTextStyle = availableTextStyles.find((style) => style.id === widget.style.styleId);
  const styleTarget = availableTextStyles.find((style) => style.id === styleTargetId);
  const loadedFontIds = libraryOpen
    ? fontCatalog.map((font) => font.id)
    : [...new Set([...adoptedFontIds, ...(widget.style.fontId ? [widget.style.fontId] : [])])];
  const currentWeight = typeof widget.style.fontWeight === "number" ? widget.style.fontWeight : 400;
  const [weight, setWeight] = useState(currentWeight);
  const metricsRef = useRef(initialMetrics);
  const weightRef = useRef(currentWeight);
  const lastCommittedWeightRef = useRef<number | null>(null);
  const selectedWidgetIdRef = useRef(widget.id);
  const styleTargetWidgetIdRef = useRef(widget.id);
  const linkedRatioRef = useRef(initialMetrics.lineHeightPixels / initialMetrics.fontSize);
  const metricsPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const selectedWidgetChanged = selectedWidgetIdRef.current !== widget.id;
    const metricsPanelOwnsFocus = metricsPanelRef.current?.contains(document.activeElement) ?? false;
    if (!selectedWidgetChanged && metricsPanelOwnsFocus) return;
    const metrics = visibleTypographyMetrics(widget.style);
    metricsRef.current = metrics;
    setFontSize(metrics.fontSize);
    setLineHeightPixels(metrics.lineHeightPixels);
    setLetterSpacing(metrics.letterSpacing);
    setWeight(currentWeight);
    weightRef.current = currentWeight;
    lastCommittedWeightRef.current = null;
    if (selectedWidgetChanged) {
      linkedRatioRef.current = metrics.lineHeightPixels / metrics.fontSize;
      setLetterSpacingLinked(false);
    } else if (linked) {
      linkedRatioRef.current = metrics.lineHeightPixels / metrics.fontSize;
    }
    if (metrics.letterSpacing === 0) setLetterSpacingLinked(false);
    selectedWidgetIdRef.current = widget.id;
  }, [currentWeight, draftVersion, widget.id, widget.style.fontSize, widget.style.letterSpacing, widget.style.lineHeight]);

  useEffect(() => {
    if (styleTargetWidgetIdRef.current !== widget.id) {
      styleTargetWidgetIdRef.current = widget.id;
      setStyleTargetId(widget.style.styleId ?? null);
      return;
    }
    if (widget.style.styleId) setStyleTargetId(widget.style.styleId);
  }, [widget.id, widget.style.styleId]);

  useEffect(() => {
    if (!fontMenuOpen) return undefined;
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setFontMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [fontMenuOpen]);

  const openFontPicker = (): void => setView("fonts");
  const applyStyle = (style: TextStyleDefinition | null): void => {
    setStyleTargetId(style?.id ?? null);
    onApplyStyle(style);
  };
  const resetSelectionToStyle = (): void => {
    if (styleTarget) applyStyle(styleTarget);
  };
  const updateStyleFromSelection = async (): Promise<void> => {
    if (!styleTarget || busy || globalStyles.some((style) => style.id === styleTarget.id)) return;
    const next: TextStyleDefinition = {
      ...styleTarget,
      color: widget.style.color,
      fontId: widget.style.fontId ?? styleTarget.fontId,
      fontSize: widget.style.fontSize,
      fontStyle: widget.style.fontStyle ?? "normal",
      fontWeight: typeof widget.style.fontWeight === "number" ? widget.style.fontWeight : styleTarget.fontWeight,
      letterSpacing: widget.style.letterSpacing,
      lineHeight: widget.style.lineHeight,
      tag: widget.content.tag,
      textAlign: widget.style.textAlign ?? "left",
      textDecoration: widget.style.textDecoration ?? "none",
      textTransform: widget.style.textTransform ?? "none"
    };
    const nextStyles = styles.some((style) => style.id === next.id)
      ? styles.map((style) => style.id === next.id ? next : style)
      : [...styles, next];
    if (await onSaveStyles(nextStyles)) applyStyle(next);
  };

  const applyFont = (font: FontCatalogEntry): void => {
    const nextWeight = supportsFontWeight(font, currentWeight) ? currentWeight : font.weights[0]!;
    onSaveStyle({ fontId: font.id, fontWeight: nextWeight });
    setView("metrics");
  };

  const toggleMetricLink = (): void => {
    if (!linked) {
      const metrics = metricsRef.current;
      linkedRatioRef.current = metrics.lineHeightPixels / metrics.fontSize;
    }
    setLinked((current) => !current);
  };
  const withLinkedLetterSpacing = (patch: Omit<TextStylePatch, "type">, nextLetterSpacing: number): Omit<TextStylePatch, "type"> =>
    letterSpacingLinked ? { ...patch, letterSpacing: nextLetterSpacing } : patch;
  const changeFontSize = (next: number): void => {
    const current = metricsRef.current;
    const fontSize = roundTypographyMetric(next);
    const lineHeightPixels = linked
      ? roundTypographyMetric(linkedLineHeightPixels(fontSize, linkedRatioRef.current))
      : roundTypographyMetric(current.lineHeightPixels);
    const nextLetterSpacing = letterSpacingLinked
      ? linkedLetterSpacing(fontSize, current.fontSize, current.letterSpacing)
      : current.letterSpacing;
    metricsRef.current = { ...current, fontSize, lineHeightPixels, letterSpacing: nextLetterSpacing };
    if (linked) linkedRatioRef.current = lineHeightPixels / fontSize;
    setFontSize(fontSize);
    setLineHeightPixels(lineHeightPixels);
    setLetterSpacing(nextLetterSpacing);
    onPreviewStyle(withLinkedLetterSpacing(typographyMetricPatch({ fontSize, lineHeightPixels }), nextLetterSpacing));
  };
  const commitFontSize = (): void => {
    const metrics = metricsRef.current;
    onSaveStyle(withLinkedLetterSpacing(
      typographyMetricPatch(metrics),
      metrics.letterSpacing
    ));
  };
  const changeLineHeight = (next: number): void => {
    const current = metricsRef.current;
    const lineHeightPixels = roundTypographyMetric(next);
    const nextFontSize = linked
      ? roundTypographyMetric(linkedFontSize(lineHeightPixels, linkedRatioRef.current))
      : roundTypographyMetric(current.fontSize);
    const nextLetterSpacing = letterSpacingLinked
      ? linkedLetterSpacing(nextFontSize, current.fontSize, current.letterSpacing)
      : current.letterSpacing;
    metricsRef.current = { ...current, fontSize: nextFontSize, lineHeightPixels, letterSpacing: nextLetterSpacing };
    if (linked) linkedRatioRef.current = lineHeightPixels / nextFontSize;
    setFontSize(nextFontSize);
    setLineHeightPixels(lineHeightPixels);
    setLetterSpacing(nextLetterSpacing);
    onPreviewStyle(withLinkedLetterSpacing(typographyMetricPatch({ fontSize: nextFontSize, lineHeightPixels }), nextLetterSpacing));
  };
  const commitLineHeight = (): void => {
    const metrics = metricsRef.current;
    onSaveStyle(withLinkedLetterSpacing(
      typographyMetricPatch(metrics),
      metrics.letterSpacing
    ));
  };
  const changeLetterSpacing = (next: number): void => {
    metricsRef.current = { ...metricsRef.current, letterSpacing: next };
    setLetterSpacing(next);
    if (next === 0) setLetterSpacingLinked(false);
    onPreviewStyle({ letterSpacing: next });
  };
  const cancelMetricPreview = (): void => {
    const metrics = visibleTypographyMetrics(widget.style);
    metricsRef.current = metrics;
    if (linked) linkedRatioRef.current = metrics.lineHeightPixels / metrics.fontSize;
    setFontSize(metrics.fontSize);
    setLineHeightPixels(metrics.lineHeightPixels);
    setLetterSpacing(metrics.letterSpacing);
    onPreviewStyle(null);
  };

  const fontWeights = selectedFont?.weights ?? [currentWeight];
  const variableWeightRange = selectedFont ? variableFontWeightRange(selectedFont) : undefined;
  const weightMinimum = variableWeightRange?.[0] ?? fontWeights[0] ?? currentWeight;
  const weightMaximum = variableWeightRange?.[1] ?? fontWeights.at(-1) ?? currentWeight;
  const changeWeight = (next: number): void => {
    weightRef.current = next;
    setWeight(next);
    onPreviewStyle({ fontWeight: next });
  };
  const commitWeight = (): void => {
    const next = weightRef.current;
    if (next === currentWeight || lastCommittedWeightRef.current === next) return;
    lastCommittedWeightRef.current = next;
    onSaveStyle({ fontWeight: next });
  };
  const cancelWeightPreview = (): void => {
    weightRef.current = currentWeight;
    lastCommittedWeightRef.current = null;
    setWeight(currentWeight);
    onPreviewStyle(null);
  };

  return <>
    <style>{fontFaceCss(loadedFontIds)}</style>
    {view === "metrics" ? <section aria-label="Text typography controls" className="text-control-popover text-typography-popover">
      {styleTarget && <header className="text-typography-style-actions">
        <button aria-label="Open text styles" className="text-typography-style-name" disabled={busy} onClick={() => setView("styles")} type="button">{styleTarget.name}</button>
        <button aria-label="Reset selection to style" disabled={busy} onClick={resetSelectionToStyle} type="button"><StyleResetIcon /></button>
        <button aria-label="Update style" disabled={busy || globalStyles.some((style) => style.id === styleTarget.id)} onClick={() => void updateStyleFromSelection()} type="button"><StyleUpdateIcon /></button>
        <button aria-label="Edit style" disabled={busy} onClick={() => setView("styles")} type="button"><StyleEditIcon /></button>
      </header>}
      <button aria-haspopup="dialog" className="text-control-select text-style-trigger" disabled={busy} onClick={() => setView("styles")} type="button">
        <span>{selectedTextStyle?.name ?? "No style"}</span><ChevronDown />
      </button>
      <button aria-haspopup="dialog" className="text-control-select text-font-family-trigger" disabled={busy} onClick={openFontPicker} type="button">
        <span>{selectedFont?.family ?? "Legacy fallback"}</span><ChevronDown />
      </button>
      {variableWeightRange ? <label className="text-control-weight">
        <span>Weight</span><span className="text-control-weight-value">{weight}</span>
        <input
          aria-label="Font weight"
          disabled={busy || weightMinimum === weightMaximum}
          max={weightMaximum}
          min={weightMinimum}
          onBlur={commitWeight}
          onChange={(event) => changeWeight(Number(event.currentTarget.value))}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            cancelWeightPreview();
            event.currentTarget.blur();
          }}
          onPointerCancel={cancelWeightPreview}
          onPointerUp={commitWeight}
          step={1}
          type="range"
          value={Math.min(weightMaximum, Math.max(weightMinimum, weight))}
        />
      </label> : <label className="text-control-weight text-control-weight-discrete">
        <select
          aria-label="Font weight"
          disabled={busy || fontWeights.length === 1}
          onChange={(event) => {
            changeWeight(Number(event.currentTarget.value));
            commitWeight();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            cancelWeightPreview();
            event.currentTarget.blur();
          }}
          value={fontWeights.includes(weight) ? weight : fontWeights[0]}
        >
          {fontWeights.map((candidate) => <option key={candidate} value={candidate}>{fontWeightLabel(candidate)}</option>)}
        </select>
      </label>}
      <div className={`text-typography-metrics${linked ? " is-metric-linked" : ""}${letterSpacingLinked ? " is-letter-spacing-linked" : ""}`} ref={metricsPanelRef}>
        <button
          aria-label={linked ? "Unlock font size and line height" : "Lock font size and line height"}
          aria-pressed={linked}
          className="text-metric-lock text-metric-lock-top"
          disabled={busy}
          onClick={toggleMetricLink}
          type="button"
        ><ChainIcon /></button>
        <span aria-hidden="true" className="text-metric-icon text-metric-icon-font-size" data-typography-metric-icon="font-size"><FontSizeIcon /></span>
        <span aria-hidden="true" className="text-metric-icon text-metric-icon-line-height" data-typography-metric-icon="line-height"><LineHeightIcon /></span>
        <span aria-hidden="true" className="text-metric-scale" />
        {linked ? <LinkedMetricShape fontSize={fontSize} lineHeightPixels={lineHeightPixels} /> : <>
          <span aria-hidden="true" className="text-metric-scale-dot text-metric-scale-dot-font-size" data-typography-dot="font-size" style={typographyMetricDotStyle(fontSize)} />
          <span aria-hidden="true" className="text-metric-scale-dot text-metric-scale-dot-line-height" data-typography-dot="line-height" style={typographyMetricDotStyle(lineHeightPixels)} />
        </>}
        <NumberScrubber
          ariaLabel="Font size"
          axis="vertical"
          disabled={busy}
          dragPixelsPerUnit={2}
          max={MAX_TYPOGRAPHY_METRIC}
          min={1}
          onCancel={cancelMetricPreview}
          onCommit={commitFontSize}
          onValueChange={changeFontSize}
          precision={0}
          inputStyle={typographyMetricNumberStyle(fontSize)}
          value={fontSize}
        />
        <NumberScrubber
          ariaLabel="Line height"
          axis="vertical"
          disabled={busy}
          dragPixelsPerUnit={2}
          max={MAX_TYPOGRAPHY_METRIC}
          min={1}
          onCancel={cancelMetricPreview}
          onCommit={commitLineHeight}
          onValueChange={changeLineHeight}
          precision={0}
          inputStyle={typographyMetricNumberStyle(lineHeightPixels)}
          value={lineHeightPixels}
        />
        <button
          aria-label={letterSpacingLinked ? "Unlock tracking from font size" : "Lock tracking to font size"}
          aria-pressed={letterSpacingLinked}
          className="text-metric-lock text-metric-lock-bottom"
          disabled={busy || letterSpacing === 0}
          onClick={() => setLetterSpacingLinked((current) => !current)}
          type="button"
        ><ChainIcon /></button>
        <label className="text-letter-spacing-control">
          <span aria-hidden="true">a</span>
          <NumberScrubber
            ariaLabel="Letter spacing"
            axis="horizontal"
            disabled={busy}
            onCancel={cancelMetricPreview}
            onCommit={() => onSaveStyle({ letterSpacing: metricsRef.current.letterSpacing })}
            onValueChange={changeLetterSpacing}
            precision={2}
            value={letterSpacing}
          />
          <span aria-hidden="true">b</span>
        </label>
      </div>
    </section> : view === "fonts" ? <section aria-label="Font family controls" className="text-control-popover text-font-picker">
      <header>
        <button aria-label="Back to typography" onClick={() => setView("metrics")} type="button"><BackIcon /></button>
        <div ref={menuRef}>
          <button aria-expanded={fontMenuOpen} aria-haspopup="menu" aria-label="Font options" onClick={() => setFontMenuOpen((open) => !open)} type="button">•••</button>
          {fontMenuOpen && <div aria-label="Font options" className="text-font-options-menu" role="menu">
            <button onClick={() => { setFontMenuOpen(false); setLibraryOpen(true); }} role="menuitem" type="button">Manage Google Fonts</button>
          </div>}
        </div>
      </header>
      <FontFamilyList
        adoptedFonts={adoptedFonts}
        currentFontId={widget.style.fontId}
        onApply={applyFont}
      />
      <footer>
        <button onClick={() => setLibraryOpen(true)} type="button">Library</button>
        <span aria-hidden="true" />
        <button aria-label="Custom font upload is not enabled on this instance" disabled type="button">Upload</button>
      </footer>
    </section> : <TextStylePopover
      busy={busy}
      colorLibrary={colorLibrary}
      fontLibrary={fontLibrary}
      globalStyles={globalStyles}
      onApplyStyle={applyStyle}
      onBack={() => setView("metrics")}
      onSaveColorLibrary={onSaveColorLibrary}
      onSaveGlobalStyles={onSaveGlobalStyles}
      onSaveStyles={onSaveStyles}
      styles={styles}
      usedStyleIds={usedStyleIds}
      widget={widget}
    />}
    {libraryOpen && <GoogleFontLibrary
      adoptedFontIds={adoptedFontIds}
      initialFontId={librarySelection}
      onAdopt={async (font) => {
        const nextWeight = supportsFontWeight(font, currentWeight) ? currentWeight : font.weights[0]!;
        if (!await onAdoptFont(font.id, nextWeight)) return false;
        setLibraryOpen(false);
        setView("metrics");
        return true;
      }}
      onClose={() => setLibraryOpen(false)}
    />}
  </>;
};

const FontFamilyList = ({ adoptedFonts, currentFontId, onApply }: {
  adoptedFonts: FontCatalogEntry[];
  currentFontId: string | undefined;
  onApply: (font: FontCatalogEntry) => void;
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const rowKey = adoptedFonts.map((font) => font.id).join("|");
  useLayoutEffect(() => {
    const list = listRef.current;
    const selected = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !selected) return;
    const selectedCenter = selected.offsetTop + selected.offsetHeight / 2;
    list.scrollTop = Math.max(0, Math.min(
      selectedCenter - list.clientHeight / 2,
      list.scrollHeight - list.clientHeight
    ));
  }, [currentFontId, rowKey]);

  return <div className="text-font-list" ref={listRef} role="listbox" aria-label="Project fonts">
    {adoptedFonts.map((font) => {
      return <button
        aria-label={`Use ${font.family}`}
        aria-selected={font.id === currentFontId}
        key={font.id}
        onClick={() => onApply(font)}
        role="option"
        style={{ fontFamily: `"${font.cssFamily}", ${font.fallback}` }}
        type="button"
      >
        <span>{font.family}</span>
      </button>;
    })}
  </div>;
};

const GoogleFontLibrary = ({ adoptedFontIds, initialFontId, onAdopt, onClose }: {
  adoptedFontIds: readonly string[];
  initialFontId: string;
  onAdopt: (font: FontCatalogEntry) => Promise<boolean>;
  onClose: () => void;
}) => {
  const [selectedFontId, setSelectedFontId] = useState(getFont(initialFontId)?.id ?? fontCatalog[0]!.id);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<FontCategory | "all">("all");
  const [displayMode, setDisplayMode] = useState<"grid" | "list">("grid");
  const [variableOnly, setVariableOnly] = useState(false);
  const [language, setLanguage] = useState("All languages");
  const [adopting, setAdopting] = useState(false);
  const selected = getFont(selectedFontId) ?? fontCatalog[0]!;
  const languages = [...new Set(fontCatalog.flatMap((font) => font.languages))].sort();
  const filtered = fontCatalog.filter((font) => {
    if (search && !font.family.toLocaleLowerCase().includes(search.toLocaleLowerCase())) return false;
    if (category !== "all" && font.category !== category) return false;
    if (variableOnly && !font.variable) return false;
    if (language !== "All languages" && !font.languages.includes(language)) return false;
    return true;
  });

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const adoptSelected = async (): Promise<void> => {
    if (adopting) return;
    setAdopting(true);
    try {
      await onAdopt(selected);
    } finally {
      setAdopting(false);
    }
  };

  return createPortal(<div aria-label="Google Fonts library" aria-modal="true" className="font-library-backdrop" onPointerDown={adopting ? undefined : onClose} role="dialog">
    <section className="font-library-modal" onPointerDown={(event) => event.stopPropagation()}>
      <aside className="font-library-toolbar">
        <button aria-label="Search fonts" className="is-search" onClick={() => document.getElementById("font-library-search")?.focus()} type="button"><SearchIcon /></button>
        <button aria-label="Grid view" aria-pressed={displayMode === "grid"} onClick={() => setDisplayMode("grid")} type="button"><GridIcon /></button>
        <button aria-label="List view" aria-pressed={displayMode === "list"} onClick={() => setDisplayMode("list")} type="button"><ListIcon /></button>
        <span aria-hidden="true" className="font-library-size-large">A</span>
        <span aria-hidden="true" className="font-library-size-dot" />
        <span aria-hidden="true" className="font-library-size-small">A</span>
      </aside>
      <main>
        <label className="font-library-search">
          <SearchIcon /><input id="font-library-search" onChange={(event) => setSearch(event.currentTarget.value)} placeholder="Search Google Fonts" value={search} />
        </label>
        <div aria-label="Available Google Fonts" className={`font-library-grid is-${displayMode}`}>
          {filtered.map((font) => <button
            aria-label={font.family}
            aria-pressed={selected.id === font.id}
            className={selected.id === font.id ? "is-selected" : ""}
            key={font.id}
            onClick={() => setSelectedFontId(font.id)}
            style={{ fontFamily: `"${font.cssFamily}", ${font.fallback}` }}
            type="button"
          ><strong>Ag</strong><span>{font.family}</span>{adoptedFontIds.includes(font.id) && <small>Adopted</small>}</button>)}
        </div>
      </main>
      <aside className="font-library-filters">
        <header><GoogleFontsMark /><button aria-label="Close font library" disabled={adopting} onClick={onClose} type="button">×</button></header>
        <section>
          <h2>Category</h2>
          <nav aria-label="Font category">
            {(["all", "serif", "sans-serif", "display", "monospace"] as const).map((value) => <button aria-label={value === "all" ? "All font categories" : `${value} fonts`} aria-pressed={category === value} key={value} onClick={() => setCategory(value)} type="button"><CategoryGlyph category={value} /></button>)}
          </nav>
        </section>
        <section>
          <h2>Properties</h2>
          <button aria-pressed={variableOnly} className="font-library-variable" onClick={() => setVariableOnly((current) => !current)} type="button">Variable</button>
        </section>
        <section className="font-library-selected">
          <p style={{ fontFamily: `"${selected.cssFamily}", ${selected.fallback}` }}>Ag</p>
          <strong>{selected.family}</strong>
          <span>{selected.weights.length} weight{selected.weights.length === 1 ? "" : "s"} · {selected.category}</span>
          <button disabled={adopting} onClick={() => void adoptSelected()} type="button">{adopting ? "Applying…" : adoptedFontIds.includes(selected.id) ? "Use font" : "Adopt font"}</button>
        </section>
        <label className="font-library-language">Language support
          <select onChange={(event) => setLanguage(event.currentTarget.value)} value={language}>
            <option>All languages</option>{languages.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <p className="font-library-google-label">Fonts from <strong>Google</strong></p>
      </aside>
    </section>
  </div>, document.body);
};

const ChevronDown = () => <svg aria-hidden="true" className="text-control-chevron" viewBox="0 0 10 6"><path d="M1 1h8L5 5z" /></svg>;
const StyleResetIcon = () => <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4.5 8.5A6 6 0 1 1 6 14.5" /><path d="M4.5 4.5v4h4" /></svg>;
const StyleUpdateIcon = () => <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M15.5 11.5A6 6 0 1 1 14 5.5" /><path d="M15.5 15.5v-4h-4" /></svg>;
const StyleEditIcon = () => <svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 14.5 1-3.5L13.5 3.5l3 3L9 14l-4 1.5Z" /><path d="m12 5 3 3" /></svg>;
const BackIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m14 5-7 7 7 7M7 12h12" /></svg>;
const ChainIcon = () => <svg aria-hidden="true" viewBox="0 0 18 12"><path d="M7 3H5a3 3 0 0 0 0 6h2m4 0h2a3 3 0 0 0 0-6h-2M6 6h6" /></svg>;
const FontSizeIcon = () => <svg viewBox="0 0 18 14"><path d="M4 12V5.25a2 2 0 0 1 2-2h1M2.5 7.25H6.5M3.75 3.25H7M10 12l2.5-8 2.5 8m-4-2.75h3" /></svg>;
const LineHeightIcon = () => <svg viewBox="0 0 18 14"><path d="M4 5h10M4 9h10" /></svg>;
const SearchIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6" /><path d="m14.5 14.5 5 5" /></svg>;
const GridIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /></svg>;
const ListIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 6h14M5 12h14M5 18h14" /></svg>;
const GoogleFontsMark = () => <span aria-label="Google Fonts" className="google-fonts-mark"><i /><i /><i /><i /></span>;
const CategoryGlyph = ({ category }: { category: FontCategory | "all" }) => <span aria-hidden="true" className={`font-category-glyph is-${category}`}>{category === "monospace" ? "M" : category === "display" ? "M" : category === "serif" ? "M" : category === "sans-serif" ? "M" : "M"}</span>;
