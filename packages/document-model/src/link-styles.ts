import type { ProjectLinkStyle, ProjectLinkStyleLibrary } from "./types.js";

/** Stable built-in fallback. It is not required in stored documents, which
 * keeps old projects portable while making every link presentable. */
export const defaultLinkStyleId = "standard:default-link";

export const defaultLinkStyle = (): ProjectLinkStyle => ({
  id: defaultLinkStyleId,
  name: "Default Link Style",
  normal: {
    color: "#147bd1",
    underline: true,
    underlineColor: "#147bd1",
    underlineWidth: 1,
    padding: 0
  },
  hover: {
    color: "#147bd1",
    underline: true,
    underlineColor: "#147bd1",
    underlineWidth: 1,
    padding: 0
  }
});

/** A project may explicitly override the built-in default, but cannot make
 * the default disappear. Custom IDs preserve their authored order. */
export const allLinkStyles = (
  projectStyles: readonly ProjectLinkStyle[] | undefined
): readonly ProjectLinkStyle[] => {
  const styles = projectStyles ?? [];
  const defaultOverride = styles.find((style) => style.id === defaultLinkStyleId);
  return [defaultOverride ?? defaultLinkStyle(), ...styles.filter((style) => style.id !== defaultLinkStyleId)];
};

export const linkStyleForId = (
  styleId: string | undefined,
  projectStyles: readonly ProjectLinkStyle[] | undefined
): ProjectLinkStyle => allLinkStyles(projectStyles).find((style) => style.id === styleId) ?? allLinkStyles(projectStyles)[0]!;

export const isKnownLinkStyleId = (
  styleId: string,
  projectStyles: readonly ProjectLinkStyle[] | undefined
): boolean => allLinkStyles(projectStyles).some((style) => style.id === styleId);

export const cloneProjectLinkStyles = (styles: ProjectLinkStyleLibrary): ProjectLinkStyleLibrary => structuredClone(styles);
