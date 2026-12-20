import { describe, expect, it } from "vitest";
import {
  presenceLightText,
  presencePalette,
  presenceTextColor,
  pickUserColor,
} from "./colors";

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

describe("presence text contrast", () => {
  it("picks the higher-contrast text colour for every palette colour", () => {
    for (const color of presencePalette) {
      const text = presenceTextColor(color);
      expect(contrastRatio(color, text)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses dark text on the lighter colours and light text on the darker ones", () => {
    expect(presenceTextColor("#84CC16")).toBe("#0D0D0D");
    expect(presenceTextColor("#F59E0B")).toBe("#0D0D0D");
    expect(presenceTextColor("#4F46E5")).toBe(presenceLightText);
  });

  it("falls back to light text for malformed colours", () => {
    expect(presenceTextColor("not-a-colour")).toBe(presenceLightText);
  });
});

function contrastRatio(background: string, foreground: string): number {
  const lighter = Math.max(luminance(background), luminance(foreground));
  const darker = Math.min(luminance(background), luminance(foreground));
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(hex: string): number {
  const value = hex.startsWith("#") ? hex.slice(1) : hex;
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

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}
