import type { TextLinkTarget, TextMark, TextMarkKind } from "./types.js";

const directMarkKinds = new Set<Exclude<TextMarkKind, "link">>([
  "bold", "italic", "underline", "line-through", "overline", "superscript", "subscript", "small-caps", "fractions", "ligatures", "stylistic-set-1", "uppercase", "capitalize", "lowercase"
]);
const textTransformMarkKinds = ["uppercase", "capitalize", "lowercase"] as const;
type TextTransformMarkKind = typeof textTransformMarkKinds[number];

export type TextMarkSelection = { start: number; end: number };
export type TextLinkDestination = string | TextLinkTarget;

/** Canonicalizes safe external and project-local link destinations. */
export const normalizeTextLinkHref = (value: string): string | null => {
  const href = value.trim();
  if (!href) return null;
  if (href.startsWith("/") || href.startsWith("#")) return href;
  if (/^(?:https?:|mailto:|tel:)/i.test(href)) return href;
  // Readymag accepts an address typed without a scheme. Store an explicit,
  // portable https URL instead of asking Viewer/browser heuristics to decide.
  if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#].*)?$/i.test(href)) return `https://${href}`;
  return null;
};

/** Normalizes a durable structural target. Page and widget IDs are opaque
 * document identifiers, so reject blank values without trying to infer slugs
 * or public routes here. */
export const normalizeTextLinkTarget = (target: TextLinkTarget): TextLinkTarget | null => {
  if (target.type === "scroll-top" || target.type === "go-back") return target;
  const pageId = target.pageId.trim();
  if (!pageId) return null;
  if (target.type === "page") return { type: "page", pageId };
  const widgetId = target.widgetId.trim();
  return widgetId ? { type: "anchor", pageId, widgetId } : null;
};

export const isTextLinkTarget = (value: unknown): value is TextLinkTarget =>
  typeof value === "object" && value !== null && "type" in value;

export const textLinkDestinationKey = (link: Extract<TextMark, { kind: "link" }>): string =>
  "href" in link
    ? `href\u0000${link.href}`
    : link.target.type === "page"
      ? `page\u0000${link.target.pageId}`
      : link.target.type === "anchor"
        ? `anchor\u0000${link.target.pageId}\u0000${link.target.widgetId}`
        : link.target.type;

const assertSelection = (selection: TextMarkSelection, textLength: number): void => {
  if (!Number.isInteger(selection.start) || !Number.isInteger(selection.end) || selection.start < 0 || selection.end <= selection.start || selection.end > textLength) {
    throw new Error("Text marks must be non-empty bounds inside the text");
  }
};

const markOrder = (left: TextMark, right: TextMark): number =>
  left.start - right.start || left.end - right.end || left.kind.localeCompare(right.kind) ||
  (left.kind === "link" ? textLinkDestinationKey(left) : "").localeCompare(right.kind === "link" ? textLinkDestinationKey(right) : "");

/** Verifies flat mark ranges. Same-kind marks cannot overlap; unlike colours,
 * different marks can overlap so independently authored treatments compose. */
export const assertTextMarks = (marks: readonly TextMark[], textLength: number): void => {
  const lastEndByKind = new Map<TextMarkKind, number>();
  for (const mark of [...marks].sort(markOrder)) {
    assertSelection(mark, textLength);
    if (mark.kind === "link" && "href" in mark && !normalizeTextLinkHref(mark.href)) throw new Error("Text links require a safe destination");
    if (mark.kind === "link" && "target" in mark && !normalizeTextLinkTarget(mark.target)) throw new Error("Text links require a valid target");
    const previousEnd = lastEndByKind.get(mark.kind) ?? 0;
    if (mark.start < previousEnd) throw new Error(`Text ${mark.kind} marks cannot overlap`);
    lastEndByKind.set(mark.kind, mark.end);
  }
  assertMutuallyExclusiveMarks(marks, ["superscript", "subscript"], "Text superscript and subscript marks cannot overlap");
  assertMutuallyExclusiveMarks(marks, textTransformMarkKinds, "Text transform marks cannot overlap");
};

const assertMutuallyExclusiveMarks = (
  marks: readonly TextMark[],
  kinds: readonly Exclude<TextMarkKind, "link">[],
  message: string
): void => {
  for (let leftIndex = 0; leftIndex < kinds.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < kinds.length; rightIndex += 1) {
      const left = marks.filter((mark) => mark.kind === kinds[leftIndex]).sort(markOrder);
      const right = marks.filter((mark) => mark.kind === kinds[rightIndex]).sort(markOrder);
      let leftMarkIndex = 0;
      let rightMarkIndex = 0;
      while (leftMarkIndex < left.length && rightMarkIndex < right.length) {
        const leftMark = left[leftMarkIndex]!;
        const rightMark = right[rightMarkIndex]!;
        if (leftMark.end <= rightMark.start) leftMarkIndex += 1;
        else if (rightMark.end <= leftMark.start) rightMarkIndex += 1;
        else throw new Error(message);
      }
    }
  }
};

/** Sorts, normalizes links, and coalesces adjacent equivalent marks. */
export const compactTextMarks = (marks: readonly TextMark[]): TextMark[] => {
  const compact: TextMark[] = [];
  // Adjacent ranges for one kind can be interleaved with a different kind
  // (bold and a link commonly are), so coalesce each mark value before putting
  // the flat result back into deterministic document order.
  const byValue = new Map<string, TextMark[]>();
  for (const source of marks) {
    const mark = source.kind === "link"
      ? "href" in source
        ? { ...source, href: normalizeTextLinkHref(source.href) ?? source.href }
        : { ...source, target: normalizeTextLinkTarget(source.target) ?? source.target }
      : { ...source };
    const key = mark.kind === "link" ? `${mark.kind}\u0000${textLinkDestinationKey(mark)}` : mark.kind;
    const group = byValue.get(key) ?? [];
    group.push(mark);
    byValue.set(key, group);
  }
  for (const group of byValue.values()) {
    const compactedGroup: TextMark[] = [];
    for (const mark of group.sort((left, right) => left.start - right.start || left.end - right.end)) {
      const previous = compactedGroup.at(-1);
      if (previous && previous.end === mark.start) previous.end = mark.end;
      else compactedGroup.push(mark);
    }
    compact.push(...compactedGroup);
  }
  return compact.sort(markOrder);
};

const withoutMarkInSelection = (marks: readonly TextMark[], selection: TextMarkSelection, kind: TextMarkKind): TextMark[] => {
  const next: TextMark[] = [];
  for (const mark of marks) {
    if (mark.kind !== kind || mark.end <= selection.start || mark.start >= selection.end) {
      next.push({ ...mark });
      continue;
    }
    if (mark.start < selection.start) next.push({ ...mark, end: selection.start });
    if (mark.end > selection.end) next.push({ ...mark, start: selection.end });
  }
  return next;
};

const selectionCoveredByKind = (marks: readonly TextMark[], selection: TextMarkSelection, kind: TextMarkKind): boolean => {
  let cursor = selection.start;
  for (const mark of marks.filter((candidate) => candidate.kind === kind).sort(markOrder)) {
    if (mark.end <= cursor) continue;
    if (mark.start > cursor) return false;
    cursor = Math.max(cursor, mark.end);
    if (cursor >= selection.end) return true;
  }
  return false;
};

/** Toggles a direct mark over a selection, preserving fragments either side. */
export const toggleTextMark = (
  marks: readonly TextMark[] | undefined,
  selection: TextMarkSelection,
  kind: Exclude<TextMarkKind, "link">,
  textLength: number
): TextMark[] => {
  if (!directMarkKinds.has(kind)) throw new Error("Unsupported direct text mark");
  const existing = marks ?? [];
  assertTextMarks(existing, textLength);
  assertSelection(selection, textLength);
  const next = withoutMarkInSelection(existing, selection, kind);
  if (!selectionCoveredByKind(existing, selection, kind)) {
    const incompatible: readonly Exclude<TextMarkKind, "link">[] = kind === "superscript" ? ["subscript"]
      : kind === "subscript" ? ["superscript"]
        : isTextTransformMarkKind(kind)
          ? textTransformMarkKinds.filter((candidate) => candidate !== kind)
          : [];
    for (const otherKind of incompatible) next.splice(0, next.length, ...withoutMarkInSelection(next, selection, otherKind));
    next.push({ ...selection, kind });
  }
  return compactTextMarks(next);
};

const isTextTransformMarkKind = (kind: Exclude<TextMarkKind, "link">): kind is TextTransformMarkKind =>
  (textTransformMarkKinds as readonly string[]).includes(kind);

/** Replaces any link intersecting a selection, or removes it for blank input. */
export const setTextLink = (
  marks: readonly TextMark[] | undefined,
  selection: TextMarkSelection,
  destination: TextLinkDestination,
  textLength: number
): TextMark[] => {
  const existing = marks ?? [];
  assertTextMarks(existing, textLength);
  assertSelection(selection, textLength);
  const next = withoutMarkInSelection(existing, selection, "link");
  if (typeof destination === "string") {
    const normalizedHref = normalizeTextLinkHref(destination);
    if (destination.trim() && !normalizedHref) throw new Error("Enter a valid link destination");
    if (normalizedHref) next.push({ ...selection, kind: "link", href: normalizedHref });
  } else {
    const target = normalizeTextLinkTarget(destination);
    if (!target) throw new Error("Choose a valid link target");
    next.push({ ...selection, kind: "link", target });
  }
  return compactTextMarks(next);
};
