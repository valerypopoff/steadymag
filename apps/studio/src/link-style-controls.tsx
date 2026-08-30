import { useMemo, useState } from "react";

import { allLinkStyles, defaultLinkStyle, defaultLinkStyleId, type ProjectLinkStyle, type ProjectLinkStyleLibrary, type TextWidget } from "@steadymag/document-model";

import { createClientId } from "./client-id.js";
import { NumberScrubber } from "./number-scrubber.js";

type StyleScope = "project" | "global";
type LinkStateTab = "normal" | "hover";

interface EditorState {
  scope: StyleScope;
  style: ProjectLinkStyle;
}

/** A Link style is deliberately separate from the link destination picker.
 * Appearance belongs to the complete Text widget, while destinations remain
 * character-range marks inside its content. */
export const LinkStyleLibraryPopover = ({
  busy,
  globalStyles,
  onBack,
  onSaveGlobalStyles,
  onSaveStyles,
  onSelectStyle,
  styles,
  widget
}: {
  busy: boolean;
  globalStyles: ProjectLinkStyleLibrary;
  onBack: () => void;
  onSaveGlobalStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSaveStyles: (styles: ProjectLinkStyleLibrary) => Promise<boolean>;
  onSelectStyle: (styleId: string | null) => void;
  styles: ProjectLinkStyleLibrary;
  widget: TextWidget;
}) => {
  const [scope, setScope] = useState<StyleScope>("project");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const projectStyles = useMemo(() => allLinkStyles(styles), [styles]);
  const workspaceStyles = useMemo(() => allLinkStyles(globalStyles), [globalStyles]);
  const globalIds = useMemo(() => new Set(globalStyles.map((style) => style.id)), [globalStyles]);
  const displayed = (scope === "global" ? workspaceStyles : projectStyles).filter((style) =>
    scope === "global" || style.id === defaultLinkStyleId || !globalIds.has(style.id)
  );
  const selectedId = widget.style.linkStyleId ?? defaultLinkStyleId;

  const applyStyle = async (style: ProjectLinkStyle): Promise<void> => {
    if (busy) return;
    // A global style is copied once into the document so Preview and published
    // Viewer never need the workspace database at render time.
    if (scope === "global" && !styles.some((candidate) => candidate.id === style.id)) {
      if (!await onSaveStyles([...styles, structuredClone(style)])) return;
    }
    onSelectStyle(style.id === defaultLinkStyleId ? null : style.id);
  };

  const saveEditor = async (next: ProjectLinkStyle): Promise<boolean> => {
    if (!editor || busy) return false;
    const normalised = { ...next, name: next.name.trim() };
    if (!normalised.name) return false;
    const destination = editor.scope === "global" ? globalStyles : styles;
    if (destination.some((style) => style.id !== normalised.id && style.name.localeCompare(normalised.name, undefined, { sensitivity: "accent" }) === 0)) return false;
    const existing = destination.some((style) => style.id === normalised.id);
    const nextStyles = existing
      ? destination.map((style) => style.id === normalised.id ? normalised : style)
      : [...destination, normalised];
    const saved = editor.scope === "global"
      ? await onSaveGlobalStyles(nextStyles)
      : await onSaveStyles(nextStyles);
    if (saved) setEditor(null);
    return saved;
  };

  const removeStyle = async (style: ProjectLinkStyle): Promise<void> => {
    if (busy) return;
    if (scope === "global") {
      if (!globalIds.has(style.id)) return;
      await onSaveGlobalStyles(globalStyles.filter((candidate) => candidate.id !== style.id));
      return;
    }
    if (globalIds.has(style.id) && style.id !== defaultLinkStyleId) return;
    await onSaveStyles(styles.filter((candidate) => candidate.id !== style.id));
  };

  const beginCreate = (): void => setEditor({
    scope,
    style: {
      ...defaultLinkStyle(),
      id: `link-style-${createClientId()}`,
      name: "New Link Style"
    }
  });

  const duplicateStyle = async (style: ProjectLinkStyle): Promise<void> => {
    if (busy) return;
    const destination = scope === "global" ? globalStyles : styles;
    const copy = {
      ...structuredClone(style),
      id: `link-style-${createClientId()}`,
      name: nextDuplicateName(style.name, destination)
    };
    if (scope === "global") await onSaveGlobalStyles([...globalStyles, copy]);
    else await onSaveStyles([...styles, copy]);
  };

  const moveToGlobal = async (style: ProjectLinkStyle): Promise<void> => {
    if (busy || globalIds.has(style.id)) return;
    if (await onSaveGlobalStyles([...globalStyles, structuredClone(style)])) setScope("global");
  };

  if (editor) return <LinkStyleEditor
    busy={busy}
    initialStyle={editor.style}
    onCancel={() => setEditor(null)}
    onSave={saveEditor}
  />;

  return <section aria-label="Link styles" className="text-control-popover link-style-popover">
    <header className="link-style-header">
      <button aria-label="Back to link settings" disabled={busy} onClick={onBack} type="button">‹</button>
      <div role="tablist">
        <button aria-selected={scope === "project"} onClick={() => setScope("project")} role="tab" type="button">Project</button>
        <button aria-selected={scope === "global"} onClick={() => setScope("global")} role="tab" type="button">Global</button>
      </div>
    </header>
    <div aria-label="Available link styles" className="link-style-list" role="listbox">
      {displayed.map((style) => <article
        aria-selected={selectedId === style.id}
        className="link-style-row"
        key={style.id}
        role="option"
      >
        <button disabled={busy} onClick={() => void applyStyle(style)} type="button">
          <span>{style.name}</span><i style={{ backgroundColor: style.normal.color }} />
        </button>
        <div className="link-style-row-actions">
          <button aria-label={`Edit ${style.name}`} disabled={busy} onClick={() => setEditor({ scope, style: structuredClone(style) })} type="button">•••</button>
          {style.id !== defaultLinkStyleId && <div className="link-style-inline-actions">
            <button aria-label={`Duplicate ${style.name}`} disabled={busy} onClick={() => void duplicateStyle(style)} type="button">Duplicate</button>
            {scope === "project" && !globalIds.has(style.id) && <button aria-label={`Move ${style.name} to Global`} disabled={busy} onClick={() => void moveToGlobal(style)} type="button">Global</button>}
            <button aria-label={`Delete ${style.name}`} disabled={busy} onClick={() => void removeStyle(style)} type="button">Delete</button>
          </div>}
        </div>
      </article>)}
    </div>
    <footer className="link-style-footer">
      <button aria-label="Create link style" disabled={busy} onClick={beginCreate} type="button">＋</button>
    </footer>
  </section>;
};

const LinkStyleEditor = ({ busy, initialStyle, onCancel, onSave }: {
  busy: boolean;
  initialStyle: ProjectLinkStyle;
  onCancel: () => void;
  onSave: (style: ProjectLinkStyle) => Promise<boolean>;
}) => {
  const [style, setStyle] = useState(() => structuredClone(initialStyle));
  const [tab, setTab] = useState<LinkStateTab>("normal");
  const [saving, setSaving] = useState(false);
  const state = style[tab];
  const changeState = (patch: Partial<ProjectLinkStyle["normal"]>): void =>
    setStyle((current) => ({ ...current, [tab]: { ...current[tab], ...patch } }));
  const save = async (): Promise<void> => {
    if (busy || saving) return;
    setSaving(true);
    try { await onSave(style); } finally { setSaving(false); }
  };
  return <section aria-label="Edit link style" className="text-control-popover link-style-editor">
    <input aria-label="Link style name" className="link-style-name" disabled={busy || saving} onChange={(event) => setStyle((current) => ({ ...current, name: event.target.value }))} value={style.name} />
    <div className="link-style-state-tabs" role="tablist">
      <button aria-selected={tab === "normal"} onClick={() => setTab("normal")} role="tab" type="button">Link</button>
      <button aria-selected={tab === "hover"} onClick={() => setTab("hover")} role="tab" type="button">Hover</button>
    </div>
    <label className="link-style-color">Text color
      <input aria-label="Link text color" disabled={busy || saving} onChange={(event) => changeState({ color: event.target.value })} type="color" value={state.color} />
    </label>
    <label className="link-style-switch">Underline
      <input aria-label="Underline link" checked={state.underline} disabled={busy || saving} onChange={(event) => changeState({ underline: event.target.checked })} type="checkbox" />
    </label>
    <label className="link-style-color">Underline color
      <input aria-label="Link underline color" disabled={busy || saving} onChange={(event) => changeState({ underlineColor: event.target.value })} type="color" value={state.underlineColor} />
    </label>
    <label className="link-style-metric">Underline width
      <NumberScrubber
        ariaLabel="Link underline width"
        axis="horizontal"
        disabled={busy || saving}
        min={0}
        onCancel={() => undefined}
        onCommit={() => undefined}
        onValueChange={(underlineWidth) => changeState({ underlineWidth: Math.max(0, Math.round(underlineWidth * 10) / 10) })}
        precision={1}
        value={state.underlineWidth}
      />
    </label>
    <label className="link-style-metric">Padding
      <NumberScrubber
        ariaLabel="Link padding"
        axis="horizontal"
        disabled={busy || saving}
        min={0}
        onCancel={() => undefined}
        onCommit={() => undefined}
        onValueChange={(padding) => changeState({ padding: Math.max(0, Math.round(padding * 10) / 10) })}
        precision={1}
        value={state.padding}
      />
    </label>
    <footer><button disabled={busy || saving} onClick={onCancel} type="button">Cancel</button><button disabled={busy || saving || !style.name.trim()} onClick={() => void save()} type="button">Save</button></footer>
  </section>;
};

const nextDuplicateName = (name: string, styles: readonly ProjectLinkStyle[]): string => {
  const names = new Set(styles.map((style) => style.name.toLocaleLowerCase()));
  const base = `${name} copy`;
  if (!names.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (names.has(`${base} ${suffix}`.toLocaleLowerCase())) suffix += 1;
  return `${base} ${suffix}`;
};
