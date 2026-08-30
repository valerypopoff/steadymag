import type {
  ClipboardEvent as ReactClipboardEvent,
  FocusEvent as ReactFocusEvent,
  FormEvent as ReactFormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement
} from "react";

import type { ProjectLinkStyle, ResolvedWidget, TextColorRange, TextLinkTarget, TextMark } from "@steadymag/document-model";
import { compactTextColorRanges, compactTextMarks, normalizeTextLinkHref, textLinkDestinationKey } from "@steadymag/document-model";
import { TextColorContent, TextListContent, textShadowDataAttributes, textWidgetClassName, textWidgetStyle, type ResolvedTextWidget } from "@steadymag/renderer/viewer-page";

/** The bounded flat text payload emitted by Studio's WYSIWYG adapter. */
export interface TextEditorValue {
  text: string;
  colorRanges: TextColorRange[];
  marks: TextMark[];
}

export interface StudioTextEditor {
  onCancel: () => void;
  onCommit: (value: TextEditorValue) => void;
  onInput?: (value: TextEditorValue) => void;
  onSelectionChange?: () => void;
}

/**
 * Studio-only DOM adapter. Public Viewer rendering never receives editable DOM
 * callbacks, browser range inspection, clipboard handling, or selection state.
 */
export const EditableTextWidget = ({
  editor,
  linkStyle,
  widget
}: {
  editor: StudioTextEditor;
  linkStyle: ProjectLinkStyle;
  widget: ResolvedTextWidget;
}): ReactElement => {
  const isList = widget.style.listStyle === "unordered";
  const Tag = isList ? "ul" : widget.content.tag;
  const reportInput = (element: HTMLElement): void => editor.onInput?.(textEditorValueFromNodes(element.childNodes));
  return <Tag
    aria-label={`Edit ${widget.name}`}
    className={textWidgetClassName("is-editing")}
    {...textShadowDataAttributes(widget.style.textShadow)}
    contentEditable
    data-canvas-widget-id={widget.id}
    data-text-editing="true"
    data-widget-id={widget.id}
    dir={widget.style.textDirection ?? "ltr"}
    lang={widget.content.language}
    onBlur={(event: ReactFocusEvent<HTMLElement>) => editor.onCommit(textEditorValueFromNodes(event.currentTarget.childNodes))}
    onInput={(event: ReactFormEvent<HTMLElement>) => reportInput(event.currentTarget)}
    onKeyDown={(event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        editor.onCancel();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && ["b", "i", "u"].includes(event.key.toLowerCase())) event.preventDefault();
    }}
    onPaste={(event: ReactClipboardEvent<HTMLElement>) => {
      event.preventDefault();
      insertPlainText(event.currentTarget, event.clipboardData.getData("text/plain"));
      reportInput(event.currentTarget);
    }}
    onSelect={() => editor.onSelectionChange?.()}
    spellCheck
    style={{ ...textWidgetStyle(widget), userSelect: "text" }}
    suppressContentEditableWarning
  >
    {isList
      ? <TextListContent colorRanges={widget.content.colorRanges} linkStyle={linkStyle} marks={widget.content.marks} text={widget.content.text} />
      : <TextColorContent colorRanges={widget.content.colorRanges} linkStyle={linkStyle} marks={widget.content.marks} text={widget.content.text} />}
  </Tag>;
};

/** Serializes browser-owned editable DOM into the flat text/range representation. */
export const textEditorValueFromNodes = (nodes: Iterable<Node>): TextEditorValue => {
  let text = "";
  const ranges: TextColorRange[] = [];
  const marks: TextMark[] = [];
  let offset = 0;

  const append = (value: string, color: string | undefined, activeMarks: readonly ActiveTextMark[]): void => {
    if (!value) return;
    const normalized = value.replace(/\r\n?/g, "\n");
    if (color) ranges.push({ start: offset, end: offset + normalized.length, color });
    for (const mark of activeMarks) {
      if (mark.kind !== "link") marks.push({ start: offset, end: offset + normalized.length, kind: mark.kind });
      else if ("href" in mark) marks.push({ start: offset, end: offset + normalized.length, kind: "link", href: mark.href });
      else marks.push({ start: offset, end: offset + normalized.length, kind: "link", target: mark.target });
    }
    text += normalized;
    offset += normalized.length;
  };

  const visit = (node: Node, inheritedColor: string | undefined, inheritedMarks: readonly ActiveTextMark[]): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? "", inheritedColor, inheritedMarks);
      return;
    }
    if (!(node instanceof HTMLElement)) {
      for (const child of node.childNodes) visit(child, inheritedColor, inheritedMarks);
      return;
    }
    const color = node.dataset.smTextColor ?? inheritedColor;
    const activeMarks = mergeTextMarks(inheritedMarks, marksForTextEditorNode(node));
    if (node.tagName === "BR") {
      append("\n", color, activeMarks);
      return;
    }
    if (isTextEditorBlock(node) && text.length > 0 && !text.endsWith("\n")) append("\n", color, activeMarks);
    for (const child of node.childNodes) visit(child, color, activeMarks);
  };
  for (const node of nodes) visit(node, undefined, []);
  return { text, colorRanges: compactTextColorRanges(ranges), marks: compactTextMarks(marks) };
};

/** Returns a DOM selection boundary in the same character space as saved text. */
export const textEditorOffsetBefore = (root: HTMLElement, boundaryNode: Node, boundaryOffset: number): number | null => {
  if (!root.contains(boundaryNode)) return null;
  const range = root.ownerDocument.createRange();
  try {
    range.selectNodeContents(root);
    range.setEnd(boundaryNode, boundaryOffset);
    return textEditorValueFromNodes(range.cloneContents().childNodes).text.length;
  } catch {
    return null;
  }
};

/** Restores a character-offset range after React has replaced coloured text nodes. */
export const restoreTextSelectionRange = (root: HTMLElement, selectionRange: { start: number; end: number }): boolean => {
  const { start, end } = selectionRange;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return false;

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startBoundary: { node: Text; offset: number } | null = null;
  let endBoundary: { node: Text; offset: number } | null = null;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const nextOffset = offset + text.data.length;
    if (!startBoundary && start >= offset && start <= nextOffset) {
      startBoundary = { node: text, offset: start - offset };
    }
    if (!endBoundary && end >= offset && end <= nextOffset) {
      endBoundary = { node: text, offset: end - offset };
    }
    if (startBoundary && endBoundary) break;
    offset = nextOffset;
  }
  if (!startBoundary || !endBoundary) return false;

  const range = root.ownerDocument.createRange();
  range.setStart(startBoundary.node, startBoundary.offset);
  range.setEnd(endBoundary.node, endBoundary.offset);
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection) return false;
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
};

export const sameTextEditorValue = (left: TextEditorValue, right: TextEditorValue): boolean =>
  left.text === right.text &&
  left.colorRanges.length === right.colorRanges.length &&
  left.colorRanges.every((range, index) => {
    const other = right.colorRanges[index];
    return other !== undefined && range.start === other.start && range.end === other.end && range.color === other.color;
  }) &&
  left.marks.length === right.marks.length &&
  left.marks.every((mark, index) => {
    const other = right.marks[index];
    return other !== undefined && mark.start === other.start && mark.end === other.end && mark.kind === other.kind &&
      (mark.kind !== "link" || (other.kind === "link" && textLinkDestinationKey(mark) === textLinkDestinationKey(other)));
  });

export const placeTextCaretFromPoint = (element: HTMLElement, clientX: number, clientY: number): void => {
  const ownerDocument = element.ownerDocument as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const selection = ownerDocument.defaultView?.getSelection();
  if (!selection) return;

  let range: Range | null = null;
  const position = ownerDocument.caretPositionFromPoint?.(clientX, clientY);
  if (position && element.contains(position.offsetNode)) {
    range = ownerDocument.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);
  } else {
    const candidate = ownerDocument.caretRangeFromPoint?.(clientX, clientY) ?? null;
    if (candidate && element.contains(candidate.commonAncestorContainer)) range = candidate;
  }
  if (!range) {
    range = ownerDocument.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
};

/** Inserts a glyph through the active browser range and lets the owning
 * contentEditable serialize it through its normal `onInput` pathway. */
export const insertTextAtActiveEditorSelection = (widgetId: string, text: string): boolean => {
  const root = document.querySelector<HTMLElement>(`[data-text-editing="true"][data-widget-id="${CSS.escape(widgetId)}"]`);
  if (!root || !text) return false;
  insertPlainText(root, text);
  const event = typeof InputEvent === "function"
    ? new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" })
    : new Event("input", { bubbles: true });
  root.dispatchEvent(event);
  return true;
};

const textEditorBlockTags = new Set(["DIV", "P", "LI"]);

type ActiveTextMark =
  | { kind: Exclude<TextMark["kind"], "link"> }
  | { kind: "link"; href: string }
  | { kind: "link"; target: TextLinkTarget };

const directEditorMarkKinds = new Set<Exclude<TextMark["kind"], "link">>([
  "bold", "italic", "underline", "line-through", "overline", "superscript", "subscript", "small-caps", "fractions", "ligatures", "stylistic-set-1", "uppercase", "capitalize", "lowercase"
]);

const mergeTextMarks = (inherited: readonly ActiveTextMark[], next: readonly ActiveTextMark[]): ActiveTextMark[] => {
  const result = [...inherited];
  for (const mark of next) {
    const existing = result.findIndex((candidate) => candidate.kind === mark.kind);
    if (existing >= 0) result[existing] = mark;
    else result.push(mark);
  }
  return result;
};

const marksForTextEditorNode = (node: HTMLElement): ActiveTextMark[] => {
  const marks: ActiveTextMark[] = [];
  for (const kind of (node.dataset.smTextMarks ?? "").split(/\s+/)) {
    if (directEditorMarkKinds.has(kind as Exclude<TextMark["kind"], "link">)) marks.push({ kind: kind as Exclude<TextMark["kind"], "link"> });
  }
  const targetType = node.dataset.smTextLinkTarget;
  const pageId = node.dataset.smTextLinkPage;
  const widgetId = node.dataset.smTextLinkWidget;
  if (targetType === "page" && pageId) marks.push({ kind: "link", target: { type: "page", pageId } });
  else if (targetType === "anchor" && pageId && widgetId) marks.push({ kind: "link", target: { type: "anchor", pageId, widgetId } });
  else if (targetType === "scroll-top") marks.push({ kind: "link", target: { type: "scroll-top" } });
  else if (targetType === "go-back") marks.push({ kind: "link", target: { type: "go-back" } });
  else {
    const link = node.dataset.smTextLink ?? (node.tagName === "A" ? node.getAttribute("href") : null);
    const href = link ? normalizeTextLinkHref(link) : null;
    if (href) marks.push({ kind: "link", href });
  }
  return marks;
};

const isTextEditorBlock = (element: HTMLElement): boolean => textEditorBlockTags.has(element.tagName);

const insertPlainText = (element: HTMLElement, text: string): void => {
  const selection = element.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0) {
    element.append(element.ownerDocument.createTextNode(text));
    return;
  }
  const range = selection.getRangeAt(0);
  if (!element.contains(range.commonAncestorContainer)) {
    element.append(element.ownerDocument.createTextNode(text));
    return;
  }
  range.deleteContents();
  const node = element.ownerDocument.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
};

export const isResolvedTextWidget = (widget: ResolvedWidget): widget is ResolvedTextWidget => widget.type === "text";
