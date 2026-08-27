/** Shared colour-control math: callers own whether a colour persists to a page, widget, or text range. */
export interface HsvColor {
  hue: number;
  saturation: number;
  value: number;
}

// Slots are deliberately positional: compact rows fill first, leaving the
// larger cells available for a deliberate promoted colour.
export const projectColorLibrarySmallSlots = Array.from({ length: 14 }, (_, index) => index);
export const projectColorLibraryLargeSlots = Array.from({ length: 8 }, (_, index) => index + projectColorLibrarySmallSlots.length);

export const colorFromHexInput = (value: string): string | null => {
  const normalized = value.trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(normalized) ? `#${normalized.toLowerCase()}` : null;
};

export const hexValueForColor = (color: string): string => colorFromHexInput(color)?.slice(1).toUpperCase() ?? "000000";

export const colorPickerPosition = (color: string): HsvColor => {
  const normalized = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : "000000";
  const red = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const green = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  if (delta === 0) return { hue: 0, saturation: 0, value: Math.round(maximum * 100) };
  const saturation = delta / maximum;
  const hue = maximum === red
    ? 60 * (((green - blue) / delta) % 6)
    : maximum === green
      ? 60 * ((blue - red) / delta + 2)
      : 60 * ((red - green) / delta + 4);
  return { hue: Math.round((hue + 360) % 360), saturation: Math.round(saturation * 100), value: Math.round(maximum * 100) };
};

export const colorFromHsv = ({ hue, saturation, value }: HsvColor): string => {
  const chroma = value / 100 * saturation / 100;
  const hueSegment = ((hue % 360) + 360) % 360 / 60;
  const secondary = chroma * (1 - Math.abs(hueSegment % 2 - 1));
  const [red, green, blue] = hueSegment < 1 ? [chroma, secondary, 0]
    : hueSegment < 2 ? [secondary, chroma, 0]
      : hueSegment < 3 ? [0, chroma, secondary]
        : hueSegment < 4 ? [0, secondary, chroma]
          : hueSegment < 5 ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const match = value / 100 - chroma;
  return `#${[red, green, blue].map((channel) => Math.round((channel + match) * 255).toString(16).padStart(2, "0")).join("")}`;
};

export const clampPercentage = (value: number): number => Math.round(Math.min(100, Math.max(0, value)));
