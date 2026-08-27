import type {
  ClipboardEvent as ReactClipboardEvent,
  FocusEvent as ReactFocusEvent,
  FormEvent as ReactFormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement
} from "react";

import type { ResolvedWidget, TextColorRange } from "@steadymag/document-model";
import { compactTextColorRanges } from "@steadymag/document-model";
import { TextColorContent, textWidgetClassName, textWidgetStyle, type ResolvedTextWidget } from "@steadymag/renderer/viewer-page";

/** The bounded v5 text payload emitted by Studio's WYSIWYG adapter. */
export interface TextEditorValue {
  text: string;
  colorRanges: TextColorRange[];
}

export interface StudioTextEditor {
  onCancel: () => void;
  onCommit: (value: TextEditorValue) => void;
  onInput?: (value: TextEditorValue) => void;
}

/**
 * Studio-only DOM adapter. Public Viewer rendering never receives editable DOM
 * callbacks, browser range inspection, clipboard handling, or selection state.
 */
export const EditableTextWidget = ({
  editor,
  widget
}: {
  editor: StudioTextEditor;
  widget: ResolvedTextWidget;
}): ReactElement => {
  const Tag = widget.content.tag;
  const reportInput = (element: HTMLElement): void => editor.onInput?.(textEditorValueFromNodes(element.childNodes));
  return <Tag
    aria-label={`Edit ${widget.name}`}
    className={textWidgetClassName("is-editing")}
    contentEditable
    data-canvas-widget-id={widget.id}
    data-text-editing="true"
    data-widget-id={widget.id}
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
    spellCheck
    style={textWidgetStyle(widget)}
    suppressContentEditableWarning
  >
    <TextColorContent colorRanges={widget.content.colorRanges} text={widget.content.text} />
  </Tag>;
};

/** Serializes browser-owned editable DOM into the v5 string/range representation. */
export const textEditorValueFromNodes = (nodes: Iterable<Node>): TextEditorValue => {
  let text = "";
  const ranges: TextColorRange[] = [];
  let offset = 0;

  const append = (value: string, color: string | undefined): void => {
    if (!value) return;
    const normalized = value.replace(/\r\n?/g, "\n");
    if (color) ranges.push({ start: offset, end: offset + normalized.length, color });
    text += normalized;
    offset += normalized.length;
  };

  const visit = (node: Node, inheritedColor: string | undefined): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? "", inheritedColor);
      return;
    }
    if (!(node instanceof HTMLElement)) {
      for (const child of node.childNodes) visit(child, inheritedColor);
      return;
    }
    const color = node.dataset.smTextColor ?? inheritedColor;
    if (node.tagName === "BR") {
      append("\n", color);
      return;
    }
    if (isTextEditorBlock(node) && text.length > 0 && !text.endsWith("\n")) append("\n", color);
    for (const child of node.childNodes) visit(child, color);
  };
  for (const node of nodes) visit(node, undefined);
  return { text, colorRanges: compactTextColorRanges(ranges) };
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

export const sameTextEditorValue = (left: TextEditorValue, right: TextEditorValue): boolean =>
  left.text === right.text &&
  left.colorRanges.length === right.colorRanges.length &&
  left.colorRanges.every((range, index) => {
    const other = right.colorRanges[index];
    return other !== undefined && range.start === other.start && range.end === other.end && range.color === other.color;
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

const textEditorBlockTags = new Set(["DIV", "P", "LI"]);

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
