import { type CSSProperties, useEffect, useRef, useState } from "react";

const DRAG_THRESHOLD = 3;

const roundTo = (value: number, precision: number): number => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const formatNumber = (value: number, precision: number): string => {
  const rounded = roundTo(value, precision);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(precision).replace(/0+$/, "").replace(/\.$/, "");
};

/**
 * A controlled numeric field that can also be scrubbed without committing each
 * intermediate value.  Feature panels own their preview/commit semantics and
 * any positional styling; this primitive only owns pointer and text input.
 */
export const NumberScrubber = ({ ariaLabel, axis, disabled, dragPixelsPerUnit, inputStyle, max, min, onCancel, onCommit, onValueChange, precision, value }: {
  ariaLabel: string;
  axis: "horizontal" | "vertical";
  disabled: boolean;
  dragPixelsPerUnit?: number;
  inputStyle?: CSSProperties;
  max?: number;
  min?: number;
  onCancel: () => void;
  onCommit: () => void;
  onValueChange: (value: number) => void;
  precision: number;
  value: number;
}) => {
  const [raw, setRaw] = useState(formatNumber(value, precision));
  const inputRef = useRef<HTMLInputElement>(null);
  const interactionRef = useRef<{ pointerId: number; start: number; startValue: number; dragging: boolean } | null>(null);
  const skipBlurCommitRef = useRef(false);

  useEffect(() => {
    if (document.activeElement !== inputRef.current && !interactionRef.current?.dragging) setRaw(formatNumber(value, precision));
  }, [precision, value]);

  const bounded = (candidate: number): number => roundTo(
    Math.min(max ?? Infinity, Math.max(min ?? -Infinity, candidate)),
    precision
  );
  const scrubPixelsPerUnit = dragPixelsPerUnit ?? (axis === "horizontal" ? 5 : 1);
  const commitRaw = (): void => {
    const candidate = Number(raw);
    if (!Number.isFinite(candidate)) {
      setRaw(formatNumber(value, precision));
      onCancel();
      return;
    }
    const next = bounded(candidate);
    setRaw(formatNumber(next, precision));
    onValueChange(next);
    onCommit();
  };

  const characterCount = raw.replace(/^[-+]/, "").length;

  return <input
    aria-label={ariaLabel}
    className={`text-number-scrubber is-${axis}${characterCount >= 5 ? " is-extra-long" : characterCount >= 3 ? " is-long" : ""}`}
    disabled={disabled}
    inputMode="decimal"
    onBlur={() => {
      if (skipBlurCommitRef.current) {
        skipBlurCommitRef.current = false;
        return;
      }
      commitRaw();
    }}
    onChange={(event) => {
      const nextRaw = event.currentTarget.value;
      setRaw(nextRaw);
      const candidate = Number(nextRaw);
      if (nextRaw.trim() && Number.isFinite(candidate)) onValueChange(bounded(candidate));
    }}
    onKeyDown={(event) => {
      if (event.key === "Enter") event.currentTarget.blur();
      if (event.key === "Escape") {
        setRaw(formatNumber(value, precision));
        onCancel();
        skipBlurCommitRef.current = true;
        event.currentTarget.blur();
      }
    }}
    onPointerDown={(event) => {
      const startValue = Number(raw);
      interactionRef.current = {
        pointerId: event.pointerId,
        start: axis === "vertical" ? event.clientY : event.clientX,
        startValue: Number.isFinite(startValue) ? startValue : value,
        dragging: false
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;
      const pointer = axis === "vertical" ? event.clientY : event.clientX;
      const delta = axis === "vertical" ? interaction.start - pointer : pointer - interaction.start;
      if (!interaction.dragging && Math.abs(delta) < DRAG_THRESHOLD) return;
      interaction.dragging = true;
      event.preventDefault();
      const next = bounded(interaction.startValue + delta / scrubPixelsPerUnit);
      setRaw(formatNumber(next, precision));
      onValueChange(next);
    }}
    onPointerUp={(event) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      if (!interaction.dragging) return;
      event.preventDefault();
      const next = Number(event.currentTarget.value);
      if (Number.isFinite(next)) {
        onValueChange(bounded(next));
        onCommit();
      }
      skipBlurCommitRef.current = true;
      event.currentTarget.blur();
    }}
    onPointerCancel={(event) => {
      if (interactionRef.current?.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      setRaw(formatNumber(value, precision));
      onValueChange(value);
      onCancel();
    }}
    ref={inputRef}
    style={inputStyle}
    type="text"
    value={raw}
  />;
};
