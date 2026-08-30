import type { TextColorRange } from "./types.js";

const hexColor = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;

/** Verifies the compact, non-overlapping representation stored in a Text widget. */
export const assertTextColorRanges = (ranges: readonly TextColorRange[], textLength: number): void => {
  let previousEnd = 0;
  for (const range of ranges) {
    if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.end <= range.start || range.end > textLength) {
      throw new Error("Text colour ranges must be non-empty bounds inside the text");
    }
    if (!hexColor.test(range.color)) throw new Error("Text colour ranges require hexadecimal colours");
    if (range.start < previousEnd) throw new Error("Text colour ranges cannot overlap");
    previousEnd = range.end;
  }
};

/** Sorts and coalesces adjacent ranges after a local text-style change. */
export const compactTextColorRanges = (ranges: readonly TextColorRange[]): TextColorRange[] => {
  const ordered = [...ranges]
    .map((range) => ({ ...range, color: range.color.toLowerCase() }))
    .sort((left, right) => left.start - right.start || left.end - right.end);
  const compact: TextColorRange[] = [];
  for (const range of ordered) {
    const previous = compact.at(-1);
    if (previous && previous.end === range.start && previous.color === range.color) {
      previous.end = range.end;
    } else {
      compact.push(range);
    }
  }
  return compact;
};

/** Replaces the selected segment while preserving colors on either side. */
export const recolorTextRange = (
  ranges: readonly TextColorRange[] | undefined,
  selection: { start: number; end: number },
  color: string,
  textLength: number
): TextColorRange[] => {
  if (!Number.isInteger(selection.start) || !Number.isInteger(selection.end) || selection.start < 0 || selection.end <= selection.start || selection.end > textLength) {
    throw new Error("Selected text range must be inside the text");
  }
  if (!hexColor.test(color)) throw new Error("Text colour ranges require hexadecimal colours");
  const existing = ranges ?? [];
  assertTextColorRanges(existing, textLength);
  const next: TextColorRange[] = [];
  for (const range of existing) {
    if (range.end <= selection.start || range.start >= selection.end) {
      next.push({ ...range });
      continue;
    }
    if (range.start < selection.start) next.push({ ...range, end: selection.start });
    if (range.end > selection.end) next.push({ ...range, start: selection.end });
  }
  next.push({ start: selection.start, end: selection.end, color: color.toLowerCase() });
  return compactTextColorRanges(next);
};
