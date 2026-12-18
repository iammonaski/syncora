const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const MID_CHAR = DIGITS[Math.floor(BASE / 2)];

function validateKey(key: string, label: string): void {
  if (key.length === 0) {
    throw new Error(`Invalid fractional index ${label}: key cannot be empty`);
  }
  for (let i = 0; i < key.length; i++) {
    if (DIGITS.indexOf(key[i]) === -1) {
      throw new Error(
        `Invalid fractional index ${label}: unexpected character "${key[i]}"`
      );
    }
  }
}

function midpoint(a: string, b: string | null): string {
  if (b !== null && a >= b) {
    throw new Error(`Invalid bounds: "${a}" must be less than "${b}"`);
  }

  let prefix = "";
  let i = 0;

  while (true) {
    const dA = i < a.length ? DIGITS.indexOf(a[i]) : 0;

    if (b === null) {
      if (dA < BASE - 1) {
        const mid = Math.floor((dA + BASE) / 2);
        return prefix + DIGITS[mid];
      }
      prefix += DIGITS[BASE - 1];
      i++;
      continue;
    }

    if (i >= b.length) {
      throw new Error(
        `Cannot generate key between "${a}" and zero-suffixed "${b}"`
      );
    }

    const dB = DIGITS.indexOf(b[i]);

    if (dA === dB) {
      prefix += DIGITS[dA];
      i++;
      continue;
    }

    if (dB - dA > 1) {
      const mid = Math.floor((dA + dB) / 2);
      return prefix + DIGITS[mid];
    }

    // dB - dA === 1: keep dA at position i and find any key > a.slice(i + 1)
    return prefix + DIGITS[dA] + midpoint(a.slice(i + 1), null);
  }
}

/**
 * Generate a lexicographically ordered key (ASCII / Postgres COLLATE "C" compatible)
 * strictly between `a` and `b`. Either bound may be `null` to insert at the start or end.
 */
export function generateKeyBetween(a: string | null, b: string | null): string {
  if (a !== null) {
    validateKey(a, "a");
  }
  if (b !== null) {
    validateKey(b, "b");
  }
  if (a === null && b === null) {
    return MID_CHAR;
  }
  return midpoint(a ?? "", b);
}
