import { describe, expect, it } from "vitest";
import { presencePalette, pickUserColor } from "./colors";

describe("presence colours", () => {
  it("has the eight palette colours", () => {
    expect(presencePalette).toHaveLength(8);
    expect(new Set(presencePalette).size).toBe(8);
  });

  it("is deterministic for the same user ID", () => {
    expect(pickUserColor("user-123")).toBe(pickUserColor("user-123"));
    expect(pickUserColor("user-123")).toBe(
      presencePalette[hashString("user-123") % presencePalette.length]
    );
  });

  it("wraps across the palette", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 64; i++) {
      const color = pickUserColor(`user-${i}`);
      expect(presencePalette).toContain(color);
      seen.add(color);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}
