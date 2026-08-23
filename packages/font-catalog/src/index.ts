export const fontCatalog = [
  {
    id: "playfair-display",
    family: "Playfair Display",
    cssFamily: "SteadyMag Playfair Display",
    fallback: "Georgia, serif",
    weights: [400, 500, 600, 700, 800, 900],
    cssWeight: "400 900",
    provider: "Google Fonts via Fontsource",
    license: "SIL Open Font License 1.1",
    licenseUrl: "https://scripts.sil.org/OFL",
    packageAsset: "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2",
    sha256: "e0c764a8e9e1cce92163c55bac4b2ad6cd4cf8c696ce2289ab5c41565e65b7e2"
  },
  {
    id: "space-grotesk",
    family: "Space Grotesk",
    cssFamily: "SteadyMag Space Grotesk",
    fallback: "Arial, sans-serif",
    weights: [300, 400, 500, 600, 700],
    cssWeight: "300 700",
    provider: "Google Fonts via Fontsource",
    license: "SIL Open Font License 1.1",
    licenseUrl: "https://scripts.sil.org/OFL",
    packageAsset: "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
    sha256: "0640890476fc1198ab4de571fb658de443c4d85b66466ec09534a8737ab1ce9d"
  },
  {
    id: "ibm-plex-mono",
    family: "IBM Plex Mono",
    cssFamily: "SteadyMag IBM Plex Mono",
    fallback: "ui-monospace, SFMono-Regular, Consolas, monospace",
    weights: [400],
    cssWeight: "400",
    provider: "Google Fonts via Fontsource",
    license: "SIL Open Font License 1.1",
    licenseUrl: "https://scripts.sil.org/OFL",
    packageAsset: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    sha256: "08949f728dc52d528e69b1667d15c89a5686a4ee9a296ff90983985f99c380f7"
  }
] as const;

export type FontId = typeof fontCatalog[number]["id"];
export type FontCatalogEntry = typeof fontCatalog[number];

export const getFont = (fontId: string | undefined): FontCatalogEntry | undefined =>
  fontCatalog.find((font) => font.id === fontId);

export const isFontId = (fontId: string): fontId is FontId => getFont(fontId) !== undefined;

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
