import type { Geometry, LayoutName, ProjectDocument, Widget } from "./types.js";
import { normalizeRotation, type GeometryPatch } from "./geometry.js";
import { DocumentValidationError, validateProjectDocument } from "./resolve.js";

export {
  editableGeometryProperties,
  type EditableGeometryProperty,
  type GeometryPatch
} from "./geometry.js";

export interface SetTextCommand {
  kind: "set-text";
  pageId: string;
  widgetId: string;
  text: string;
}

export interface SetGeometryCommand {
  kind: "set-geometry";
  pageId: string;
  widgetId: string;
  layout: LayoutName;
  patch: GeometryPatch;
}

export type ProjectCommand = SetTextCommand | SetGeometryCommand;

export const applyCommands = (
  source: ProjectDocument,
  commands: readonly ProjectCommand[]
): ProjectDocument => {
  validateProjectDocument(source);
  const document = structuredClone(source);

  for (const command of commands) {
    const page = document.pages.find((candidate) => candidate.id === command.pageId);
    if (!page) {
      throw new DocumentValidationError(`Unknown page id: ${command.pageId}`);
    }
    const widget = page.widgets.find((candidate) => candidate.id === command.widgetId);
    if (!widget) {
      throw new DocumentValidationError(`Unknown widget id: ${command.widgetId}`);
    }

    if (command.kind === "set-text") {
      if (widget.type !== "text") {
        throw new DocumentValidationError("Only Text widgets accept set-text commands");
      }
      widget.content.text = command.text;
      continue;
    }

    applyGeometryCommand(widget, command);
  }

  validateProjectDocument(document);
  return document;
};

const applyGeometryCommand = (widget: Widget, command: SetGeometryCommand): void => {
  const patch = command.patch.rotation === undefined
    ? command.patch
    : { ...command.patch, rotation: normalizeRotation(command.patch.rotation) };
  const nextGeometry = {
    ...(command.layout === "desktop" ? widget.geometry : widget.layoutOverrides.mobile ?? {}),
    ...patch
  };

  for (const [property, value] of Object.entries(patch)) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new DocumentValidationError(`Geometry ${property} must be a finite number`);
    }
  }
  if ((nextGeometry.width ?? widget.geometry.width) <= 0 || (nextGeometry.height ?? widget.geometry.height) <= 0) {
    throw new DocumentValidationError("Widget width and height must be greater than zero");
  }

  if (command.layout === "desktop") {
    widget.geometry = { ...widget.geometry, ...patch };
    return;
  }

  widget.layoutOverrides.mobile = {
    ...widget.layoutOverrides.mobile,
    ...patch
  };
};
