import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import {
  allTextStyles,
  isStandardTextStyleId,
  standardTextStyles,
  type TextStyleDefinition
} from "@steadymag/document-model";
import type { ProjectColorLibrary, ProjectTextStyle, ProjectTextStyleLibrary, TextWidget } from "@steadymag/document-model";
import {
  getFont,
  normalizeFontLibrary,
  supportsFontWeight,
  variableFontWeightRange,
  type FontCatalogEntry
} from "@steadymag/font-catalog";

import { ColorPicker } from "./color-picker.js";
import { createClientId } from "./client-id.js";
import { NumberScrubber } from "./number-scrubber.js";
import { MAX_TYPOGRAPHY_METRIC, roundTypographyMetric, textEmphasisWeights } from "./typography-values.js";

type StyleListFilter = "all" | "unused" | "used";
type StyleScope = "global" | "project";
type StyleEditorState = { scope: StyleScope; style: ProjectTextStyle };

export const TextStylePopover = ({
  busy,
  colorLibrary,
  fontLibrary,
  globalStyles,
  onApplyStyle,
  onBack,
  onSaveColorLibrary,
  onSaveGlobalStyles,
  onSaveStyles,
  styles,
  usedStyleIds,
  widget
}: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  fontLibrary: readonly string[] | undefined;
  globalStyles: ProjectTextStyleLibrary;
  onApplyStyle: (style: TextStyleDefinition | null) => void;
  onBack: () => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onSaveGlobalStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  onSaveStyles: (styles: ProjectTextStyleLibrary) => Promise<boolean>;
  styles: ProjectTextStyleLibrary;
  usedStyleIds: readonly string[];
  widget: TextWidget;
}) => {
  const adoptedFontIds = normalizeFontLibrary(fontLibrary);
  const fallbackFontId = adoptedFontIds[0] ?? widget.style.fontId ?? "roboto";
  const materializedStyles = useMemo(
    () => allTextStyles(styles, fallbackFontId),
    [fallbackFontId, styles]
  );
  const materializedGlobalStyles = useMemo(
    () => allTextStyles(globalStyles, fallbackFontId),
    [fallbackFontId, globalStyles]
  );
  const globalStyleIds = useMemo(() => new Set(globalStyles.map((style) => style.id)), [globalStyles]);
  const [scope, setScope] = useState<StyleScope>("project");
  const [filter, setFilter] = useState<StyleListFilter>("all");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [rowMenuStyleId, setRowMenuStyleId] = useState<string | null>(null);
  const [editor, setEditor] = useState<StyleEditorState | null>(null);
  const popoverRef = useRef<HTMLElement>(null);
  const used = useMemo(() => new Set(usedStyleIds), [usedStyleIds]);

  useEffect(() => {
    const closeMenus = (event: PointerEvent): void => {
      if (event.target instanceof Node && !popoverRef.current?.contains(event.target)) {
        setOptionsOpen(false);
        setRowMenuStyleId(null);
      }
    };
    document.addEventListener("pointerdown", closeMenus);
    return () => document.removeEventListener("pointerdown", closeMenus);
  }, []);

  const visibleStyles = (scope === "global" ? materializedGlobalStyles : materializedStyles).filter((style) => {
    // Global custom definitions are materialised into the document for
    // renderer stability, but they belong solely in the Global list.
    if (scope === "project" && globalStyleIds.has(style.id) && !isStandardTextStyleId(style.id)) return false;
    if (filter === "used") return used.has(style.id);
    if (filter === "unused") return !used.has(style.id);
    return true;
  });

  const beginCreate = (): void => {
    const font = getFont(fallbackFontId);
    setOptionsOpen(false);
    setEditor({
      scope,
      style: {
        id: `text-style-${createClientId()}`,
        name: "New style",
        fontId: font?.id ?? "roboto",
        fontWeight: font?.weights.includes(400) ? 400 : font?.weights[0] ?? 400,
        fontSize: 18,
        lineHeight: 26 / 18,
        letterSpacing: 0,
        color: "#20212c",
        tag: "p",
        textAlign: "left",
        fontStyle: "normal",
        textDecoration: "none",
        textTransform: "none"
      }
    });
  };

  const beginEdit = (style: TextStyleDefinition, editorScope: StyleScope): void => {
    setRowMenuStyleId(null);
    // A starter style opened from Project becomes that project's override;
    // opening it from Global makes the workspace-wide definition explicit.
    setEditor({ scope: editorScope, style: structuredClone(style) });
  };

  const saveEditor = async (next: ProjectTextStyle): Promise<boolean> => {
    const name = next.name.trim();
    if (!name || busy) return false;
    if (editor?.scope === "global") {
      const existing = globalStyles.find((style) => style.id === next.id);
      if (materializedGlobalStyles.some((style) => style.id !== next.id && style.name.localeCompare(name, undefined, { sensitivity: "accent" }) === 0)) return false;
      const nextStyles = globalStyles.map((style) => style.id === next.id ? { ...next, name } : style);
      if (!existing) nextStyles.push({ ...next, name });
      return onSaveGlobalStyles(nextStyles);
    }
    const existing = materializedStyles.find((style) => style.id === next.id);
    if (materializedStyles.some((style) => style.id !== next.id && style.name.localeCompare(name, undefined, { sensitivity: "accent" }) === 0)) return false;
    const nextStyles = materializedStyles.map((style) => style.id === next.id ? { ...next, name } : style);
    if (!existing) nextStyles.push({ ...next, name });
    return onSaveStyles(nextStyles);
  };

  const deleteStyle = async (style: TextStyleDefinition, styleScope: StyleScope): Promise<void> => {
    if (busy) return;
    if (styleScope === "global") {
      if (!globalStyleIds.has(style.id)) return;
      if (await onSaveGlobalStyles(globalStyles.filter((candidate) => candidate.id !== style.id))) setRowMenuStyleId(null);
      return;
    }
    if (globalStyleIds.has(style.id)) return;
    // Deleting a used project style deliberately detaches it while preserving
    // each Text widget's resolved appearance (handled by Studio's style save).
    const next = materializedStyles.filter((candidate) => candidate.id !== style.id);
    if (await onSaveStyles(next)) setRowMenuStyleId(null);
  };

  const duplicateStyle = async (style: TextStyleDefinition, styleScope: StyleScope): Promise<void> => {
    if (busy) return;
    const destination = styleScope === "global" ? materializedGlobalStyles : materializedStyles;
    const copy = { ...style, id: `text-style-${createClientId()}`, name: nextDuplicateStyleName(style.name, destination) };
    const saved = styleScope === "global"
      ? await onSaveGlobalStyles([...globalStyles, copy])
      : await onSaveStyles([...materializedStyles, copy]);
    if (saved) setRowMenuStyleId(null);
  };

  const moveStyleToGlobal = async (style: TextStyleDefinition): Promise<void> => {
    if (busy) return;
    const next = globalStyles.some((candidate) => candidate.id === style.id)
      ? globalStyles.map((candidate) => candidate.id === style.id ? structuredClone(style) : candidate)
      : [...globalStyles, structuredClone(style)];
    if (await onSaveGlobalStyles(next)) {
      setRowMenuStyleId(null);
      setScope("global");
    }
  };

  const applyStyle = async (style: TextStyleDefinition): Promise<void> => {
    if (busy) return;
    // Documents are intentionally self-contained. The one-time materialisation
    // makes a global definition valid in this project before its style link is
    // written, including after opening an older project.
    if (globalStyleIds.has(style.id)) {
      const local = styles.find((candidate) => candidate.id === style.id);
      if (!local) {
        const next = [...styles, structuredClone(style)];
        if (!await onSaveStyles(next)) return;
      }
    }
    onApplyStyle(style);
  };

  const deleteUnusedStyles = async (): Promise<void> => {
    if (busy) return;
    const next = materializedStyles.filter((style) => isStandardTextStyleId(style.id) || globalStyleIds.has(style.id) || used.has(style.id));
    if (await onSaveStyles(next)) {
      setOptionsOpen(false);
      setFilter("all");
    }
  };

  if (editor) return <TextStyleEditor
    busy={busy}
    colorLibrary={colorLibrary}
    fontLibrary={adoptedFontIds}
    initialStyle={editor.style}
    onCancel={() => setEditor(null)}
    onSave={saveEditor}
    onSaveColorLibrary={onSaveColorLibrary}
  />;

  return <section aria-label="Text styles" className="text-control-popover text-style-popover" ref={popoverRef}>
    <header className="text-style-header">
      <button aria-label="Back to typography" onClick={onBack} type="button"><BackIcon /></button>
      <div className="text-style-scopes" role="tablist">
        <button aria-selected={scope === "project"} onClick={() => { setScope("project"); setRowMenuStyleId(null); }} role="tab" type="button">Project</button>
        <button aria-selected={scope === "global"} onClick={() => { setScope("global"); setRowMenuStyleId(null); }} role="tab" type="button">Global</button>
      </div>
    </header>
    <div className="text-style-list" role="listbox" aria-label="Available text styles">
      {scope === "project" && <button
        aria-selected={widget.style.styleId === undefined}
        className="text-style-row text-style-row-none"
        disabled={busy}
        onClick={() => onApplyStyle(null)}
        role="option"
        type="button"
      >No style</button>}
      {visibleStyles.map((style) => <TextStyleRow
        active={widget.style.styleId === style.id}
        busy={busy}
        key={style.id}
        menuOpen={rowMenuStyleId === style.id}
        canDelete={scope === "project" ? !globalStyleIds.has(style.id) : globalStyleIds.has(style.id)}
        canMoveToGlobal={scope === "project" && !globalStyleIds.has(style.id)}
        onApply={() => void applyStyle(style)}
        onDelete={() => void deleteStyle(style, scope)}
        onDuplicate={() => void duplicateStyle(style, scope)}
        onEdit={() => beginEdit(style, scope)}
        onMenuChange={(open) => setRowMenuStyleId(open ? style.id : null)}
        onMoveToGlobal={() => void moveStyleToGlobal(style)}
        style={style}
      />)}
    </div>
    <footer className="text-style-footer">
      <button aria-label="Create text style" disabled={busy} onClick={beginCreate} type="button"><PlusIcon /></button>
      <button aria-expanded={optionsOpen} aria-haspopup="menu" aria-label="Text style options" disabled={busy} onClick={() => setOptionsOpen((open) => !open)} type="button">•••</button>
      {optionsOpen && <div aria-label="Text style options" className="text-style-options-menu" role="menu">
        <button aria-checked={filter === "all"} onClick={() => { setFilter("all"); setOptionsOpen(false); }} role="menuitemradio" type="button">Show all</button>
        <button aria-checked={filter === "used"} onClick={() => { setFilter("used"); setOptionsOpen(false); }} role="menuitemradio" type="button">Show only used</button>
        <button aria-checked={filter === "unused"} onClick={() => { setFilter("unused"); setOptionsOpen(false); }} role="menuitemradio" type="button">Show only unused</button>
        <button disabled={scope === "global" || !materializedStyles.some((style) => !isStandardTextStyleId(style.id) && !globalStyleIds.has(style.id) && !used.has(style.id))} onClick={() => void deleteUnusedStyles()} role="menuitem" type="button">Delete all unused</button>
      </div>}
    </footer>
  </section>;
};

const TextStyleRow = ({
  active,
  busy,
  canDelete,
  canMoveToGlobal,
  menuOpen,
  onApply,
  onDelete,
  onDuplicate,
  onEdit,
  onMenuChange,
  onMoveToGlobal,
  style
}: {
  active: boolean;
  busy: boolean;
  canDelete: boolean;
  canMoveToGlobal: boolean;
  menuOpen: boolean;
  onApply: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onEdit: () => void;
  onMenuChange: (open: boolean) => void;
  onMoveToGlobal: () => void;
  style: TextStyleDefinition;
}) => {
  const lineHeight = roundTypographyMetric(style.fontSize * style.lineHeight);
  return <div className={`text-style-row-wrap${menuOpen ? " is-menu-open" : ""}`}>
    <button
      aria-selected={active}
      className="text-style-row"
      disabled={busy}
      onClick={onApply}
      role="option"
      type="button"
    >
      <em className={style.fontStyle === "italic" ? "is-italic" : undefined}>{style.name}</em>
      <span>{style.fontSize}/{lineHeight}</span>
      <i aria-label={`Style color ${style.color}`} style={{ "--text-style-color": style.color } as CSSProperties} />
    </button>
    <button
      aria-expanded={menuOpen}
      aria-haspopup="menu"
      aria-label={`Options for ${style.name}`}
      className="text-style-row-menu-button"
      disabled={busy}
      onClick={() => onMenuChange(!menuOpen)}
      type="button"
    >•••</button>
    {menuOpen && <div aria-label={`Options for ${style.name}`} className="text-style-row-menu" role="menu">
      <button onClick={onEdit} role="menuitem" type="button">Edit</button>
      <button onClick={onDuplicate} role="menuitem" type="button">Duplicate</button>
      {canMoveToGlobal && <button onClick={onMoveToGlobal} role="menuitem" type="button">Move to Global</button>}
      <button disabled={!canDelete} onClick={onDelete} role="menuitem" type="button">Delete</button>
    </div>}
  </div>;
};

const nextDuplicateStyleName = (name: string, styles: readonly TextStyleDefinition[]): string => {
  const usedNames = new Set(styles.map((style) => style.name.toLocaleLowerCase()));
  const base = `${name} copy`;
  if (!usedNames.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`.toLocaleLowerCase())) suffix += 1;
  return `${base} ${suffix}`;
};

const TextStyleEditor = ({ busy, colorLibrary, fontLibrary, initialStyle, onCancel, onSave, onSaveColorLibrary }: {
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  fontLibrary: readonly string[];
  initialStyle: ProjectTextStyle;
  onCancel: () => void;
  onSave: (style: ProjectTextStyle) => Promise<boolean>;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
}) => {
  const [style, setStyle] = useState<ProjectTextStyle>(initialStyle);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const originalColorRef = useRef(initialStyle.color);
  const fonts = fontLibrary.map((fontId) => getFont(fontId)).filter((font): font is FontCatalogEntry => Boolean(font));
  const font = getFont(style.fontId) ?? fonts[0];
  const fontWeightRange = font ? variableFontWeightRange(font) : undefined;
  const fontWeights = font?.weights ?? [style.fontWeight];
  const currentWeight = font && supportsFontWeight(font, style.fontWeight) ? style.fontWeight : font?.weights[0] ?? 400;
  const { boldWeight, canToggleBold, normalWeight } = textEmphasisWeights(font);
  const lineHeightPixels = roundTypographyMetric(style.fontSize * style.lineHeight);
  const update = (patch: Partial<ProjectTextStyle>): void => setStyle((current) => ({ ...current, ...patch }));
  const updateFontSize = (fontSize: number): void => {
    const nextSize = roundTypographyMetric(fontSize);
    update({ fontSize: nextSize, lineHeight: lineHeightPixels / nextSize });
  };
  const updateLineHeight = (pixels: number): void => update({ lineHeight: roundTypographyMetric(pixels) / style.fontSize });
  const updateFont = (fontId: string): void => {
    const nextFont = getFont(fontId);
    const nextWeight = nextFont && supportsFontWeight(nextFont, currentWeight) ? currentWeight : nextFont?.weights[0] ?? 400;
    update({ fontId, fontWeight: nextWeight });
  };
  const toggleDecoration = (decoration: "underline" | "line-through"): void => {
    const hasUnderline = style.textDecoration.includes("underline");
    const hasLineThrough = style.textDecoration.includes("line-through");
    const nextUnderline = decoration === "underline" ? !hasUnderline : hasUnderline;
    const nextLineThrough = decoration === "line-through" ? !hasLineThrough : hasLineThrough;
    update({ textDecoration: nextUnderline && nextLineThrough
      ? "underline line-through"
      : nextUnderline ? "underline" : nextLineThrough ? "line-through" : "none" });
  };
  const toggleBold = (): void => {
    if (canToggleBold) update({ fontWeight: currentWeight >= 600 ? normalWeight : boldWeight });
  };
  const save = async (): Promise<void> => {
    if (await onSave({ ...style, name: style.name.trim(), fontWeight: currentWeight })) onCancel();
  };

  return <section aria-label="Text style editor" className="text-control-popover text-style-editor">
    <input
      aria-label="Text style name"
      className="text-style-name-input"
      disabled={busy}
      maxLength={80}
      onChange={(event) => update({ name: event.currentTarget.value })}
      value={style.name}
    />
    <label className="text-style-select-row text-style-font-family-row">
      <select aria-label="Style font family" disabled={busy || fonts.length === 0} onChange={(event) => updateFont(event.currentTarget.value)} value={font?.id ?? style.fontId}>
        {fonts.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.family}</option>)}
      </select>
    </label>
    {fontWeightRange ? <label className="text-style-weight-row">Weight <output>{currentWeight}</output>
      <input aria-label="Style font weight" disabled={busy} max={fontWeightRange[1]} min={fontWeightRange[0]} onChange={(event) => update({ fontWeight: Number(event.currentTarget.value) })} step={1} type="range" value={currentWeight} />
    </label> : <label className="text-style-select-row text-style-font-weight-row">
      <select aria-label="Style font weight" disabled={busy || fontWeights.length < 2} onChange={(event) => update({ fontWeight: Number(event.currentTarget.value) })} value={currentWeight}>
        {fontWeights.map((weight) => <option key={weight} value={weight}>{fontWeightLabel(weight)}</option>)}
      </select>
    </label>}
    <StyleMetricRow label="Text size">
      <NumberScrubber ariaLabel="Style font size" axis="vertical" disabled={busy} dragPixelsPerUnit={3} max={MAX_TYPOGRAPHY_METRIC} min={1} onCancel={() => undefined} onCommit={() => undefined} onValueChange={updateFontSize} precision={0} value={style.fontSize} />
    </StyleMetricRow>
    <StyleMetricRow label="Line height">
      <NumberScrubber ariaLabel="Style line height" axis="vertical" disabled={busy} dragPixelsPerUnit={3} max={MAX_TYPOGRAPHY_METRIC} min={1} onCancel={() => undefined} onCommit={() => undefined} onValueChange={updateLineHeight} precision={0} value={lineHeightPixels} />
    </StyleMetricRow>
    <StyleMetricRow label="Letter spacing">
      <NumberScrubber ariaLabel="Style letter spacing" axis="horizontal" disabled={busy} dragPixelsPerUnit={4} onCancel={() => undefined} onCommit={() => undefined} onValueChange={(letterSpacing) => update({ letterSpacing })} precision={2} value={style.letterSpacing} />
    </StyleMetricRow>
    <nav aria-label="Style text formatting" className="text-style-formatting">
      <button aria-label="Toggle uppercase" aria-pressed={style.textTransform === "uppercase"} disabled={busy} onClick={() => update({ textTransform: style.textTransform === "uppercase" ? "none" : "uppercase" })} type="button">AB</button>
      <button aria-label="Toggle bold" aria-pressed={currentWeight >= 600} disabled={busy || !canToggleBold} onClick={toggleBold} type="button"><strong>B</strong></button>
      <button aria-label="Toggle italic" aria-pressed={style.fontStyle === "italic"} disabled={busy} onClick={() => update({ fontStyle: style.fontStyle === "italic" ? "normal" : "italic" })} type="button"><em>I</em></button>
      <button aria-label="Toggle underline" aria-pressed={style.textDecoration.includes("underline")} disabled={busy} onClick={() => toggleDecoration("underline")} type="button"><u>U</u></button>
      <button aria-label="Toggle strikethrough" aria-pressed={style.textDecoration.includes("line-through")} disabled={busy} onClick={() => toggleDecoration("line-through")} type="button"><s>S</s></button>
    </nav>
    <div className="text-style-color-row">
      <span>Color</span>
      <button aria-expanded={colorPickerOpen} aria-haspopup="dialog" aria-label="Choose style color" className="text-style-color-button" disabled={busy} onClick={() => { originalColorRef.current = style.color; setColorPickerOpen((open) => !open); }} style={{ "--text-style-color": style.color } as CSSProperties} type="button" />
      {colorPickerOpen && <div className="text-style-color-picker" role="dialog" aria-label="Style color controls"><ColorPicker
        busy={busy}
        color={style.color}
        colorLibrary={colorLibrary}
        onCancel={() => update({ color: originalColorRef.current })}
        onChange={(color) => { originalColorRef.current = color; update({ color }); }}
        onPreview={(color) => update({ color })}
        onSaveColorLibrary={onSaveColorLibrary}
        subject="text"
      /></div>}
    </div>
    <div className="text-style-baseline-sample" aria-hidden="true"><span>0</span><span>0&nbsp; ≡ &nbsp;0</span><span>0</span></div>
    <label className="text-style-select-row text-style-tag-row"><span>HTML Tag</span>
      <select aria-label="Style HTML tag" disabled={busy} onChange={(event) => update({ tag: event.currentTarget.value as ProjectTextStyle["tag"] })} value={style.tag}>
        <option value="h1">&lt;h1&gt;</option><option value="h2">&lt;h2&gt;</option><option value="p">&lt;p&gt;</option>
      </select>
    </label>
    <footer className="text-style-editor-footer"><button disabled={busy} onClick={onCancel} type="button">Cancel</button><button disabled={busy || !style.name.trim()} onClick={() => void save()} type="button">Save</button></footer>
  </section>;
};

const StyleMetricRow = ({ children, label }: { children: ReactNode; label: string }) => <label className="text-style-metric-row"><span>{label}</span>{children}</label>;

const fontWeightLabel = (weight: number): string => {
  if (weight <= 100) return "Thin";
  if (weight <= 200) return "Extra Light";
  if (weight <= 300) return "Light";
  if (weight <= 400) return "Regular";
  if (weight <= 500) return "Medium";
  if (weight <= 600) return "Semi Bold";
  if (weight <= 700) return "Bold";
  if (weight <= 800) return "Extra Bold";
  return "Black";
};

const BackIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;
const PlusIcon = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>;
