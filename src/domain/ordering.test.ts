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

  it("handles no-gap edges where a shorter prefix fits", () => {
    expect(generateKeyBetween(null, "00")).toBe("0");
    expect(generateKeyBetween("A", "A00")).toBe("A0");
    expect(generateKeyBetween("1", "100")).toBe("10");
  });

  it("throws when no key can fit between the bounds", () => {
    expect(() => generateKeyBetween(null, "0")).toThrow();
    expect(() => generateKeyBetween("A", "A0")).toThrow();
    expect(() => generateKeyBetween("0", "00")).toThrow();
    expect(() => generateKeyBetween("1", "10")).toThrow();
  });

  it("keeps every generated key strictly between existing bounds", () => {
    const keys = [
      "0",
      "00",
      "000",
      "01",
      "1",
      "10",
      "100",
      "A",
      "A0",
      "A00",
      "A01",
      "V",
      "z",
      "zz",
    ];
    for (const a of keys) {
      for (const b of keys) {
        if (compareAscii(a, b) >= 0) continue;
        let generated: string;
        try {
          generated = generateKeyBetween(a, b);
        } catch {
          continue;
        }
        expect(compareAscii(a, generated)).toBe(-1);
        expect(compareAscii(generated, b)).toBe(-1);
      }
    }
  });

  it("keeps room for repeated insertions before a non-minimum key", () => {
    let current = "1";
    const seen = new Set<string>([current]);
    for (let i = 0; i < 60; i++) {
      const next = generateKeyBetween(null, current);
      expect(compareAscii(next, current)).toBe(-1);
      expect(seen.has(next)).toBe(false);
      seen.add(next);
      current = next;
    }
  });
});
