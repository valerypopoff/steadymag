import { type CSSProperties, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import type { ProjectColorLibrary } from "@steadymag/document-model";

import {
  clampPercentage,
  colorFromHexInput,
  colorFromHsv,
  colorWithOpacity,
  colorWithPreservedAlpha,
  colorPickerPosition,
  hexValueForColor,
  normalizeHexColor,
  opacityPercentageForColor,
  projectColorLibraryLargeSlots,
  projectColorLibrarySmallSlots
} from "./color-control-model.js";

export interface ColorPickerProps {
  busy: boolean;
  color: string;
  colorLibrary: ProjectColorLibrary;
  /** Palette mutations are durable writes of their own. A caller may keep
   * direct colour choice live while temporarily fencing those writes. */
  libraryBusy?: boolean;
  onCancel: () => void;
  onChange: (color: string) => void;
  onPreview: (color: string) => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  subject: "page" | "shape" | "text" | "text-shadow";
}

/** HSV positions are intentionally whole-number UI coordinates; retain the
 * exact authored RGB separately so an alpha-only edit never rounds it. */
const opaqueHexForColor = (color: string): string => normalizeHexColor(color)?.slice(0, 7) ?? "#000000";

// These values mirror the compact picker and its opacity-rail padding in
// styles.css. Deriving the travel distance keeps both ends safely visible.
const colorPickerWidth = 184;
const opacityRailInset = 14;
const opacityHandleRadius = 10;
const opacityHandleTravel = colorPickerWidth - opacityRailInset * 2 - opacityHandleRadius * 2;

const colorSubjectLabel = (subject: ColorPickerProps["subject"]): string => subject === "page"
  ? "Page"
  : subject === "shape"
    ? "Shape fill"
    : subject === "text-shadow"
      ? "Text shadow"
      : "Text";

/** Shared Readymag-style colour control; callers retain persistence semantics. */
export const ColorPicker = ({
  busy,
  color,
  colorLibrary: persistedColorLibrary,
  libraryBusy = busy,
  onCancel,
  onChange,
  onPreview,
  onSaveColorLibrary,
  subject
}: ColorPickerProps) => {
  const dragModeRef = useRef<"surface" | "hue" | "opacity" | null>(null);
  const hexEditingRef = useRef(false);
  const hexDirtyRef = useRef(false);
  const opacityEditingRef = useRef(false);
  const opacityDirtyRef = useRef(false);
  const opacityInputDirtyRef = useRef(false);
  const draggedColorSlotRef = useRef<number | null>(null);
  const pickerRef = useRef(colorPickerPosition(color));
  const opaqueColorRef = useRef(opaqueHexForColor(color));
  const opacityRef = useRef(opacityPercentageForColor(color));
  const [picker, setPicker] = useState(pickerRef.current);
  const hexValueRef = useRef(hexValueForColor(color));
  const opacityValueRef = useRef(String(opacityRef.current));
  const [hexValue, setHexValueState] = useState(hexValueRef.current);
  const [opacityValue, setOpacityValueState] = useState(opacityValueRef.current);
  const [colorLibrary, setColorLibrary] = useState<ProjectColorLibrary>(() => [...persistedColorLibrary]);
  const [isColorLibraryOpen, setColorLibraryOpen] = useState(false);
  const [selectedColorSlot, setSelectedColorSlot] = useState<number | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  // Input events can finish with a blur before React has published the last
  // controlled-value render. Keep the raw edit in a ref so every commit uses
  // the exact character sequence that produced the preview.
  const setHexValue = (next: string): void => {
    hexValueRef.current = next;
    setHexValueState(next);
  };
  const setOpacityValue = (next: string): void => {
    opacityValueRef.current = next;
    setOpacityValueState(next);
  };

  // A dock/panel change can unmount a pointer-captured picker without a
  // browser pointercancel event. Never leave its temporary preview rendered
  // after its UI disappears.
  useEffect(() => () => {
    if (dragModeRef.current !== null) onCancelRef.current();
  }, []);

  useEffect(() => {
    if (dragModeRef.current) return;
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    opaqueColorRef.current = opaqueHexForColor(color);
    setPicker(next);
    opacityRef.current = opacityPercentageForColor(color);
    opacityDirtyRef.current = false;
    opacityInputDirtyRef.current = false;
    if (!hexEditingRef.current) setHexValue(hexValueForColor(color));
    if (!opacityEditingRef.current) setOpacityValue(String(opacityRef.current));
  }, [color]);

  useEffect(() => {
    setColorLibrary([...persistedColorLibrary]);
  }, [persistedColorLibrary]);

  useEffect(() => {
    // A selected palette swatch belongs to the currently edited value. A
    // panel that stays mounted while its page/widget changes must not retain a
    // destructive "remove selected" action for a different colour.
    setSelectedColorSlot((current) => current !== null &&
      persistedColorLibrary[current]?.toLowerCase() === color.toLowerCase()
      ? current
      : null);
  }, [color, persistedColorLibrary]);

  const persistColorLibrary = (next: ProjectColorLibrary): void => {
    setColorLibrary([...next]);
    onSaveColorLibrary(next);
  };

  const commitColor = (nextColor: string): boolean => {
    // A preview is deliberately fed back through `color` so Canvas responds
    // at pointer speed. That displayed value is not proof the durable command
    // has been accepted yet. Every dirty field/drag/palette choice therefore
    // hands off its exact value; callers and DraftSession collapse a genuine
    // no-op without creating history. Unchanged focus never reaches here.
    onChange(nextColor);
    return true;
  };

  const colorForOpaqueValue = (opaqueColor: string): string => opacityDirtyRef.current
    ? colorWithOpacity(opaqueColor, opacityRef.current)
    : colorWithPreservedAlpha(opaqueColor, color);

  const setPickerValue = (next: { hue: number; saturation: number; value: number }): void => {
    pickerRef.current = next;
    setPicker(next);
    opaqueColorRef.current = colorFromHsv(next);
    const nextColor = colorForOpaqueValue(opaqueColorRef.current);
    if (!hexEditingRef.current) setHexValue(hexValueForColor(nextColor));
    onPreview(nextColor);
  };

  const resetColorInput = (): void => {
    hexDirtyRef.current = false;
    opacityDirtyRef.current = false;
    opacityInputDirtyRef.current = false;
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    opaqueColorRef.current = opaqueHexForColor(color);
    setPicker(next);
    opacityRef.current = opacityPercentageForColor(color);
    setHexValue(hexValueForColor(color));
    setOpacityValue(String(opacityRef.current));
    onCancel();
  };

  const finishHexEdit = (): void => {
    if (!hexEditingRef.current) return;
    hexEditingRef.current = false;
    // Focusing a control must not author a Text range or create a history
    // entry. A later range can be different from the range that last used this
    // picker, so the field must receive an edit before it becomes an action.
    // Palette buttons remain explicit choices even if they represent the same
    // rendered colour.
    if (!hexDirtyRef.current) {
      onCancel();
      return;
    }
    hexDirtyRef.current = false;
    const opaqueColor = colorFromHexInput(hexValueRef.current);
    if (!opaqueColor) {
      resetColorInput();
      return;
    }

    opaqueColorRef.current = opaqueColor;
    const nextColor = colorForOpaqueValue(opaqueColor);

    const next = colorPickerPosition(nextColor);
    pickerRef.current = next;
    setPicker(next);
    setHexValue(hexValueForColor(nextColor));
    if (!commitColor(nextColor)) resetColorInput();
  };

  const updateSurface = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const saturation = clampPercentage((event.clientX - bounds.left) / bounds.width * 100);
    const value = clampPercentage((1 - (event.clientY - bounds.top) / bounds.height) * 100);
    setPickerValue({ ...pickerRef.current, saturation, value });
  };

  const updateHue = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const hue = Math.round(clampPercentage((event.clientX - bounds.left) / bounds.width * 100) * 3.6) % 360;
    setPickerValue({ ...pickerRef.current, hue });
  };

  const updateOpacity = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const nextOpacity = clampPercentage((event.clientX - bounds.left) / bounds.width * 100);
    opacityDirtyRef.current = true;
    opacityRef.current = nextOpacity;
    setOpacityValue(String(nextOpacity));
    onPreview(colorWithOpacity(opaqueColorRef.current, nextOpacity));
  };

  const beginDrag = (mode: "surface" | "hue" | "opacity", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (busy) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragModeRef.current = mode;
    if (mode === "surface") updateSurface(event);
    else if (mode === "hue") updateHue(event);
    else updateOpacity(event);
  };

  const continueDrag = (mode: "surface" | "hue" | "opacity", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragModeRef.current !== mode) return;
    if (mode === "surface") updateSurface(event);
    else if (mode === "hue") updateHue(event);
    else updateOpacity(event);
  };

  const finishDrag = (mode: "surface" | "hue" | "opacity", event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragModeRef.current !== mode) return;
    if (mode === "surface") updateSurface(event);
    else if (mode === "hue") updateHue(event);
    else updateOpacity(event);
    dragModeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const nextColor = colorForOpaqueValue(opaqueColorRef.current);
    if (!commitColor(nextColor)) resetColorInput();
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    dragModeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const next = colorPickerPosition(color);
    pickerRef.current = next;
    opaqueColorRef.current = opaqueHexForColor(color);
    setPicker(next);
    opacityRef.current = opacityPercentageForColor(color);
    opacityDirtyRef.current = false;
    opacityInputDirtyRef.current = false;
    setHexValue(hexValueForColor(color));
    setOpacityValue(String(opacityRef.current));
    onCancel();
  };

  const finishOpacityEdit = (): void => {
    if (!opacityEditingRef.current) return;
    opacityEditingRef.current = false;
    if (!opacityInputDirtyRef.current) {
      onCancel();
      return;
    }
    const parsed = Number(opacityValueRef.current);
    opacityInputDirtyRef.current = false;
    if (!Number.isInteger(parsed) || parsed < 0) {
      resetColorInput();
      return;
    }
    const bounded = Math.min(100, parsed);
    opacityDirtyRef.current = true;
    opacityRef.current = bounded;
    setOpacityValue(String(bounded));
    const nextColor = colorWithOpacity(opaqueColorRef.current, bounded);
    if (!commitColor(nextColor)) resetColorInput();
  };

  const savePickerColor = (): void => {
    const nextColor = opaqueColorRef.current.toLowerCase();
    const existingSlot = colorLibrary.findIndex((candidate) => candidate === nextColor);
    if (existingSlot >= 0) {
      setColorLibraryOpen(true);
      return;
    }
    const emptySlot = [...projectColorLibrarySmallSlots, ...projectColorLibraryLargeSlots]
      .find((slot) => colorLibrary[slot] === null);
    if (emptySlot === undefined) return;
    const nextLibrary = [...colorLibrary];
    nextLibrary[emptySlot] = nextColor;
    persistColorLibrary(nextLibrary);
    setColorLibraryOpen(true);
  };

  const applyLibraryColor = (slot: number): void => {
    const nextColor = colorLibrary[slot];
    if (!nextColor) return;
    const next = colorPickerPosition(nextColor);
    pickerRef.current = next;
    opaqueColorRef.current = nextColor;
    setPicker(next);
    opacityRef.current = 100;
    opacityDirtyRef.current = true;
    setOpacityValue("100");
    setHexValue(hexValueForColor(nextColor));
    setSelectedColorSlot(slot);
    onPreview(nextColor);
    if (!commitColor(nextColor)) resetColorInput();
  };

  const removeSelectedLibraryColor = (): void => {
    if (selectedColorSlot === null || colorLibrary[selectedColorSlot] === null) return;
    const nextLibrary = [...colorLibrary];
    nextLibrary[selectedColorSlot] = null;
    persistColorLibrary(nextLibrary);
    setSelectedColorSlot(null);
    if (nextLibrary.every((candidate) => candidate === null)) setColorLibraryOpen(false);
  };

  const beginColorLibraryDrag = (slot: number, event: ReactDragEvent<HTMLButtonElement>): void => {
    if (libraryBusy || colorLibrary[slot] === null) return;
    draggedColorSlotRef.current = slot;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(slot));
  };

  const finishColorLibraryDrop = (slot: number, event: ReactDragEvent<HTMLElement>): void => {
    event.preventDefault();
    const sourceSlot = draggedColorSlotRef.current;
    draggedColorSlotRef.current = null;
    if (libraryBusy || sourceSlot === null || sourceSlot === slot || colorLibrary[sourceSlot] === null) return;
    const nextLibrary = [...colorLibrary];
    [nextLibrary[sourceSlot], nextLibrary[slot]] = [nextLibrary[slot]!, nextLibrary[sourceSlot]!];
    persistColorLibrary(nextLibrary);
    setSelectedColorSlot((current) => current === sourceSlot ? slot : current === slot ? sourceSlot : current);
  };

  const colorLibrarySlot = (slot: number, size: "large" | "small") => {
    const savedColor = colorLibrary[slot];
    if (!savedColor) return <span
      aria-hidden="true"
      className={`background-color-library-slot is-${size}`}
      key={slot}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => finishColorLibraryDrop(slot, event)}
    />;
    return <button
      aria-label={`Apply saved color ${savedColor.toUpperCase()}`}
      className={`background-color-library-slot is-${size}${selectedColorSlot === slot ? " is-selected" : ""}`}
      draggable={!libraryBusy}
      key={slot}
      onClick={() => applyLibraryColor(slot)}
      onDragEnd={() => { draggedColorSlotRef.current = null; }}
      onDragOver={(event) => event.preventDefault()}
      onDragStart={(event) => beginColorLibraryDrag(slot, event)}
      onDrop={(event) => finishColorLibraryDrop(slot, event)}
      style={{ "--library-color": savedColor } as CSSProperties}
      type="button"
    />;
  };

  const pickerColor = colorForOpaqueValue(opaqueColorRef.current);
  // The compact picker has a fixed 184px colour field. Keep both the handle
  // and the editable readout inside that field at 0%/100%, while still
  // aligning their centers at every intermediate value.
  const opacityRailX = opacityHandleRadius + opacityRef.current / 100 * opacityHandleTravel;
  const opacityFieldX = opacityRailInset + opacityRailX;
  const pickerStyle = {
    "--background-color": pickerColor,
    "--background-color-opaque": opaqueColorRef.current,
    "--background-color-hue": `${picker.hue}deg`,
    "--background-color-hue-x": `${picker.hue / 3.6}%`,
    "--background-color-x": `${picker.saturation}%`,
    "--background-color-y": `${100 - picker.value}%`,
    "--background-color-opacity-rail-x": `${opacityRailX}px`,
    "--background-color-opacity-field-x": `${opacityFieldX}px`
  } as CSSProperties;

  const hasSavedColors = colorLibrary.some((candidate) => candidate !== null);
  const hasSelectedLibraryColor = selectedColorSlot !== null && colorLibrary[selectedColorSlot] !== null;

  return <section className="background-color-picker" style={pickerStyle}>
    {isColorLibraryOpen && hasSavedColors && <section aria-label="Project color library" className="background-color-library">
      <div className="background-color-library-large-slots">
        {projectColorLibraryLargeSlots.map((slot) => colorLibrarySlot(slot, "large"))}
      </div>
      <div className="background-color-library-small-slots">
        {projectColorLibrarySmallSlots.map((slot) => colorLibrarySlot(slot, "small"))}
      </div>
      <div className="background-color-library-scope"><strong>Project</strong><span>Global</span></div>
    </section>}
    <button
      aria-label={`Choose ${subject} color`}
      className="background-color-surface"
      disabled={busy}
      onPointerCancel={cancelDrag}
      onPointerDown={(event) => beginDrag("surface", event)}
      onPointerMove={(event) => continueDrag("surface", event)}
      onPointerUp={(event) => finishDrag("surface", event)}
      type="button"
    />
    <div className="background-opacity-control">
      <input
        aria-label={`${colorSubjectLabel(subject)} transparency`}
        className="background-opacity-value"
        disabled={busy}
        inputMode="numeric"
        maxLength={3}
        onBlur={finishOpacityEdit}
        onChange={(event) => {
          opacityInputDirtyRef.current = true;
          const nextValue = event.currentTarget.value.replace(/[^\d]/g, "");
          setOpacityValue(nextValue);
          if (!nextValue) return;
          const parsed = Number(nextValue);
          if (!Number.isInteger(parsed)) return;
          const bounded = Math.min(100, parsed);
          opacityDirtyRef.current = true;
          opacityRef.current = bounded;
          onPreview(colorWithOpacity(opaqueColorRef.current, bounded));
        }}
        onFocus={(event) => {
          opacityEditingRef.current = true;
          opacityInputDirtyRef.current = false;
          event.currentTarget.select();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finishOpacityEdit();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            opacityEditingRef.current = false;
            opacityInputDirtyRef.current = false;
            resetColorInput();
            event.currentTarget.blur();
          }
        }}
        pattern="[0-9]{1,3}"
        spellCheck={false}
        type="text"
        value={opacityValue}
      />
      <button
        aria-label={`Set ${colorSubjectLabel(subject)} transparency`}
        className="background-opacity-rail"
        disabled={busy}
        onPointerCancel={cancelDrag}
        onPointerDown={(event) => beginDrag("opacity", event)}
        onPointerMove={(event) => continueDrag("opacity", event)}
        onPointerUp={(event) => finishDrag("opacity", event)}
        type="button"
      />
    </div>
    <div className="background-color-meta">
      {hasSavedColors ? <button
        aria-expanded={isColorLibraryOpen}
        aria-label="Open project color library"
        className="background-color-library-toggle"
        disabled={busy}
        onClick={() => setColorLibraryOpen((current) => !current)}
        type="button"
      ><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></button>
        : <span aria-hidden="true" className="background-color-swatch" />}
      <input
        aria-label={`${colorSubjectLabel(subject)} color value`}
        autoCapitalize="characters"
        className="background-color-hex"
        disabled={busy}
        inputMode="text"
        maxLength={7}
        onBlur={finishHexEdit}
        onChange={(event) => {
          hexDirtyRef.current = true;
          const nextValue = event.currentTarget.value.replace(/\s/g, "").toUpperCase();
          setHexValue(nextValue);
          const opaqueColor = colorFromHexInput(nextValue);
          if (!opaqueColor) return;
          opaqueColorRef.current = opaqueColor;
          const nextColor = colorForOpaqueValue(opaqueColor);
          const nextPicker = colorPickerPosition(nextColor);
          pickerRef.current = nextPicker;
          setPicker(nextPicker);
          onPreview(nextColor);
        }}
        onFocus={(event) => {
          hexEditingRef.current = true;
          hexDirtyRef.current = false;
          event.currentTarget.select();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finishHexEdit();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            hexEditingRef.current = false;
            hexDirtyRef.current = false;
            resetColorInput();
            event.currentTarget.blur();
          }
        }}
        pattern="#[0-9A-Fa-f]{6}|[0-9A-Fa-f]{6}"
        spellCheck={false}
        type="text"
        value={hexValue}
      />
      {hasSelectedLibraryColor ? <button aria-label="Remove selected project color" className="background-color-delete" disabled={libraryBusy} onClick={removeSelectedLibraryColor} type="button" />
        : <button aria-label="Save color to project library" className="background-color-add" disabled={libraryBusy || colorLibrary.every((candidate) => candidate !== null) && !colorLibrary.includes(pickerColor.toLowerCase())} onClick={savePickerColor} type="button">+</button>}
    </div>
    <button
      aria-label={`Choose ${subject} hue`}
      className="background-hue-rail"
      disabled={busy}
      onPointerCancel={cancelDrag}
      onPointerDown={(event) => beginDrag("hue", event)}
      onPointerMove={(event) => continueDrag("hue", event)}
      onPointerUp={(event) => finishDrag("hue", event)}
      type="button"
    />
  </section>;
};
