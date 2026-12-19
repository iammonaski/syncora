import { describe, expect, it } from "vitest";
import { generateKeyBetween } from "./ordering";

function compareAscii(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

describe("generateKeyBetween", () => {
  it("generates an initial key when both bounds are null", () => {
    const key = generateKeyBetween(null, null);
    expect(key.length).toBeGreaterThan(0);
  });

  it("inserts before an existing key", () => {
    let current = generateKeyBetween(null, null);
    for (let i = 0; i < 100; i++) {
      const prev = generateKeyBetween(null, current);
      expect(compareAscii(prev, current)).toBe(-1);
      current = prev;
    }
  });

  it("inserts after an existing key", () => {
    let current = generateKeyBetween(null, null);
    for (let i = 0; i < 100; i++) {
      const next = generateKeyBetween(current, null);
      expect(compareAscii(current, next)).toBe(-1);
      current = next;
    }
  });

  it("inserts repeatedly between two adjacent keys", () => {
    const left = generateKeyBetween(null, null);
    const right = generateKeyBetween(left, null);
    let a = left;
    for (let i = 0; i < 100; i++) {
      const mid = generateKeyBetween(a, right);
      expect(compareAscii(a, mid)).toBe(-1);
      expect(compareAscii(mid, right)).toBe(-1);
      a = mid;
    }
  });

  it("stays sorted under ASCII / COLLATE C across mixed insertions", () => {
    const keys: string[] = [generateKeyBetween(null, null)];
    for (let i = 0; i < 50; i++) {
      const idx = i % (keys.length + 1);
      const a = idx === 0 ? null : keys[idx - 1];
      const b = idx === keys.length ? null : keys[idx];
      const next = generateKeyBetween(a, b);
      keys.splice(idx, 0, next);
    }
    expect(keys).toEqual([...keys].sort(compareAscii));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("rejects invalid bounds", () => {
    expect(() => generateKeyBetween("b", "a")).toThrow();
    expect(() => generateKeyBetween("a", "a")).toThrow();
    expect(() => generateKeyBetween("", null)).toThrow();
    expect(() => generateKeyBetween(null, "bad!char")).toThrow();
  });
});
