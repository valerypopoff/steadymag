export type FontCategory = "serif" | "sans-serif" | "monospace" | "display";
export type FontOpenTypeFeature = "fractions" | "ligatures" | "stylistic-set-1";

export interface FontCatalogEntry {
  id: string;
  family: string;
  cssFamily: string;
  fallback: string;
  weights: readonly number[];
  cssWeight: string;
  category: FontCategory;
  variable: boolean;
  /** Catalogued support for the exact bundled face, not a guess based on the
   * family name. Studio uses this to avoid offering an inert Text control. */
  openTypeFeatures: readonly FontOpenTypeFeature[];
  languages: readonly string[];
  provider: "Google Fonts via Fontsource";
  license: "SIL Open Font License 1.1";
  licenseUrl: "https://scripts.sil.org/OFL";
  packageAsset: string;
  sha256: string;
}

const googleFont = (
  font: Omit<FontCatalogEntry, "provider" | "license" | "licenseUrl" | "languages" | "openTypeFeatures"> & {
    languages?: readonly string[];
    openTypeFeatures?: readonly FontOpenTypeFeature[];
  }
): FontCatalogEntry => ({
  ...font,
  languages: font.languages ?? ["Latin", "Latin Extended"],
  openTypeFeatures: font.openTypeFeatures ?? [],
  provider: "Google Fonts via Fontsource",
  license: "SIL Open Font License 1.1",
  licenseUrl: "https://scripts.sil.org/OFL"
});

export const fontCatalog: readonly FontCatalogEntry[] = [
  googleFont({
    id: "playfair-display", family: "Playfair Display", cssFamily: "SteadyMag Playfair Display", fallback: "Georgia, serif",
    weights: [400, 500, 600, 700, 800, 900], cssWeight: "400 900", category: "serif", variable: true,
    openTypeFeatures: ["ligatures"],
    packageAsset: "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2",
    sha256: "e0c764a8e9e1cce92163c55bac4b2ad6cd4cf8c696ce2289ab5c41565e65b7e2"
  }),
  googleFont({
    id: "space-grotesk", family: "Space Grotesk", cssFamily: "SteadyMag Space Grotesk", fallback: "Arial, sans-serif",
    weights: [300, 400, 500, 600, 700], cssWeight: "300 700", category: "display", variable: true,
    openTypeFeatures: ["fractions", "ligatures", "stylistic-set-1"],
    packageAsset: "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
    sha256: "0640890476fc1198ab4de571fb658de443c4d85b66466ec09534a8737ab1ce9d"
  }),
  googleFont({
    id: "ibm-plex-mono", family: "IBM Plex Mono", cssFamily: "SteadyMag IBM Plex Mono",
    fallback: "ui-monospace, SFMono-Regular, Consolas, monospace", weights: [400], cssWeight: "400",
    category: "monospace", variable: false,
    openTypeFeatures: ["ligatures", "stylistic-set-1"],
    packageAsset: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    sha256: "08949f728dc52d528e69b1667d15c89a5686a4ee9a296ff90983985f99c380f7"
  }),
  googleFont({
    id: "roboto", family: "Roboto", cssFamily: "SteadyMag Roboto", fallback: "Arial, sans-serif",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], cssWeight: "100 900", category: "sans-serif", variable: true,
    openTypeFeatures: ["ligatures"],
    languages: ["Cyrillic", "Greek", "Latin", "Latin Extended", "Vietnamese"],
    packageAsset: "@fontsource-variable/roboto/files/roboto-latin-wght-normal.woff2",
    sha256: "1404ca348bd75ef836f4dd8b6f2cc719458642d1237c368296b2fc652dca47dc"
  }),
  googleFont({
    id: "open-sans", family: "Open Sans", cssFamily: "SteadyMag Open Sans", fallback: "Arial, sans-serif",
    weights: [300, 400, 500, 600, 700, 800], cssWeight: "300 800", category: "sans-serif", variable: true,
    openTypeFeatures: ["ligatures"],
    languages: ["Cyrillic", "Greek", "Hebrew", "Latin", "Latin Extended", "Vietnamese"],
    packageAsset: "@fontsource-variable/open-sans/files/open-sans-latin-wght-normal.woff2",
    sha256: "d8e4fe0452aa2076429a9bb5d8757d00a994dd95986cf950e9a1a371b9a072a0"
  }),
  googleFont({
    id: "montserrat", family: "Montserrat", cssFamily: "SteadyMag Montserrat", fallback: "Arial, sans-serif",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], cssWeight: "100 900", category: "sans-serif", variable: true,
    openTypeFeatures: ["fractions", "ligatures", "stylistic-set-1"],
    languages: ["Cyrillic", "Latin", "Latin Extended", "Vietnamese"],
    packageAsset: "@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2",
    sha256: "06b16db7a969135d48d38c49183be7fb88d4452e2a3011957c7851941f4e4879"
  }),
  googleFont({
    id: "noto-sans", family: "Noto Sans", cssFamily: "SteadyMag Noto Sans", fallback: "Arial, sans-serif",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], cssWeight: "100 900", category: "sans-serif", variable: true,
    openTypeFeatures: ["fractions", "ligatures"],
    languages: ["Cyrillic", "Greek", "Latin", "Latin Extended", "Vietnamese"],
    packageAsset: "@fontsource-variable/noto-sans/files/noto-sans-latin-wght-normal.woff2",
    sha256: "51ca196f49a33e79e7870ff88ebd2829a3f627a51e7d690986618f0e7ad2b52d"
  }),
  googleFont({
    id: "raleway", family: "Raleway", cssFamily: "SteadyMag Raleway", fallback: "Arial, sans-serif",
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], cssWeight: "100 900", category: "sans-serif", variable: true,
    openTypeFeatures: ["ligatures", "stylistic-set-1"],
    languages: ["Cyrillic", "Latin", "Latin Extended", "Vietnamese"],
    packageAsset: "@fontsource-variable/raleway/files/raleway-latin-wght-normal.woff2",
    sha256: "b1bef1f03a77a36fc257c5525e32a1dd621bb6f935b743a419da7ed0b18dc8f5"
  }),
  googleFont({
    id: "poppins", family: "Poppins", cssFamily: "SteadyMag Poppins", fallback: "Arial, sans-serif",
    weights: [400], cssWeight: "400", category: "sans-serif", variable: false,
    openTypeFeatures: ["ligatures"],
    languages: ["Devanagari", "Latin", "Latin Extended"],
    packageAsset: "@fontsource/poppins/files/poppins-latin-400-normal.woff2",
    sha256: "7d93459d86585bfcdbb7e0376056226adb25821ee54b96236fe2123e9560929f"
  }),
  googleFont({
    id: "lato", family: "Lato", cssFamily: "SteadyMag Lato", fallback: "Arial, sans-serif",
    weights: [400], cssWeight: "400", category: "sans-serif", variable: false,
    openTypeFeatures: ["ligatures"],
    packageAsset: "@fontsource/lato/files/lato-latin-400-normal.woff2",
    sha256: "918b7dc3e2e2d015c16ce08b57bcb64d2253bafc1707658f361e72865498e537"
  })
];

export type FontId = string;

export const defaultProjectFontLibrary = ["playfair-display", "space-grotesk", "ibm-plex-mono"] as const;

/**
 * Every newly created blank project has this bundled Google Font available,
 * even before the workspace has remembered any Library choices.
 *
 * `defaultProjectFontLibrary` remains the compatibility fallback for
 * pre-existing documents that omitted `settings.fontLibrary`.
 */
export const standardProjectFontLibrary = ["roboto"] as const;

export const getFont = (fontId: string | undefined): FontCatalogEntry | undefined =>
  fontCatalog.find((font) => font.id === fontId);

export const supportsFontOpenTypeFeature = (
  font: FontCatalogEntry | undefined,
  feature: FontOpenTypeFeature
): boolean => Boolean(font?.openTypeFeatures.includes(feature));

export const isFontId = (fontId: string): fontId is FontId => getFont(fontId) !== undefined;

/**
 * Returns the continuous `font-weight` interval declared by a variable face.
 * Static faces deliberately return `undefined`: their `weights` list is the
 * only set of selectable values.
 */
export const variableFontWeightRange = (font: FontCatalogEntry): readonly [number, number] | undefined => {
  if (!font.variable) return undefined;

  const [minimumText, maximumText, ...extra] = font.cssWeight.trim().split(/\s+/);
  const minimum = Number(minimumText);
  const maximum = Number(maximumText);
  if (extra.length > 0 || !Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum > maximum) {
    throw new Error(`Variable font ${font.id} must declare an integer CSS weight range`);
  }
  return [minimum, maximum];
};

/**
 * Checks a document weight against the capability the selected face actually
 * exposes. Variable faces accept every integer within their CSS range; static
 * faces accept only their explicitly packaged weights.
 */
export const supportsFontWeight = (font: FontCatalogEntry, weight: number): boolean => {
  if (!Number.isInteger(weight)) return false;
  const range = variableFontWeightRange(font);
  return range
    ? weight >= range[0] && weight <= range[1]
    : font.weights.includes(weight);
};

export const normalizeFontLibrary = (fontIds: readonly string[] | undefined): string[] => {
  const source = fontIds ?? defaultProjectFontLibrary;
  return [...new Set(source)].filter(isFontId);
};

export const fontFaceCss = (fontIds: readonly string[]): string => {
  const fonts = new Map(fontIds.map((fontId) => [fontId, getFont(fontId)]).filter(
    (entry): entry is [string, FontCatalogEntry] => entry[1] !== undefined
  ));

  return [...fonts.values()].map((font) => `
    @font-face {
      font-family: "${font.cssFamily}";
      font-style: normal;
      font-display: swap;
      font-weight: ${font.cssWeight};
      src: url("/fonts/${font.id}.woff2") format("woff2");
    }
  `).join("\n");
};
