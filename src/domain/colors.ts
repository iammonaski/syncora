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

/** Deterministic colour for a user ID, taken from the presence palette. */
export function pickUserColor(userId: string): PresenceColor {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return presencePalette[hash % presencePalette.length]!;
}
