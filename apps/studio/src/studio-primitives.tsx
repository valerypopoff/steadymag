import type { HTMLAttributes, ReactElement, ReactNode } from "react";

/**
 * Shared visual affordances only. These primitives deliberately own no editor
 * state: StudioApp remains the one place that decides which panel is open.
 */
export const EditorControlTip = ({ label, position = "top" }: { label: string; position?: "top" | "left" }): ReactElement =>
  <span aria-hidden="true" className={`editor-control-tip editor-control-tip-${position}`}>{label}</span>;

export const FloatingPanel = ({
  ariaLabel,
  children,
  className,
  ...attributes
}: {
  ariaLabel: string;
  children: ReactNode;
  className: string;
} & Omit<HTMLAttributes<HTMLElement>, "aria-label" | "children" | "className">): ReactElement => (
  <aside aria-label={ariaLabel} className={`editor-floating-panel ${className}`} {...attributes}>
    {children}
  </aside>
);
