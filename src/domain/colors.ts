export const presencePalette = [
  "#4F46E5",
  "#0EA5E9",
  "#14B8A6",
  "#84CC16",
  "#F59E0B",
  "#F43F5E",
  "#A855F7",
  "#EC4899",
] as const;

export type PresenceColor = (typeof presencePalette)[number];

export const presenceLightText = "#FFFFFF";
export const presenceDarkText = "#0D0D0D";
export type PresenceTextColor =
  typeof presenceLightText | typeof presenceDarkText;

/** Deterministic colour for a user ID, taken from the presence palette. */
export function pickUserColor(userId: string): PresenceColor {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return presencePalette[hash % presencePalette.length]!;
}

function relativeLuminance(hex: string): number | null {
  const value = hex.startsWith("#") ? hex.slice(1) : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
  const channels = [0, 2, 4].map((index) => {
    const channel = parseInt(value.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

/**
 * Pick light or dark text for a presence colour, choosing whichever has the
 * higher WCAG contrast ratio (crossing point at relative luminance 0.179).
 */
export function presenceTextColor(color: string): PresenceTextColor {
  const luminance = relativeLuminance(color);
  if (luminance === null) return presenceLightText;
  return luminance <= 0.179 ? presenceLightText : presenceDarkText;
}
