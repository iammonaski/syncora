const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const MID_CHAR = DIGITS[Math.floor(BASE / 2)];
const MIN_CHAR = DIGITS[0];
const MAX_CHAR = DIGITS[BASE - 1];

function validateKey(key: string, label: string): void {
  if (key.length === 0) {
    throw new Error(`Invalid fractional index ${label}: key cannot be empty`);
  }
  for (let i = 0; i < key.length; i++) {
    if (DIGITS.indexOf(key[i]!) === -1) {
      throw new Error(
        `Invalid fractional index ${label}: unexpected character "${key[i]}"`
      );
    }
  }
}

/** Return a non-empty key strictly greater than `a` (which may be empty). */
function greaterThan(a: string): string {
  let prefix = "";
  let i = 0;

  while (true) {
    const dA = i < a.length ? DIGITS.indexOf(a[i]!) : 0;
    if (dA < BASE - 1) {
      const mid = Math.floor((dA + BASE) / 2);
      return prefix + DIGITS[mid];
    }
    prefix += MAX_CHAR;
    i++;
  }
}

/**
 * Return a non-empty key strictly less than `b`.
 * Throws when no key exists below `b` (that is, `b` is the minimum key "0").
 */
function lessThan(b: string): string {
  const first = DIGITS.indexOf(b[0]!);

  if (first > 1) {
    return DIGITS[Math.floor(first / 2)];
  }
  if (first === 1) {
    // Keep room for further insertions before the smallest non-zero key.
    return MIN_CHAR + MID_CHAR;
  }

  // `b` starts with "0", the smallest digit.
  if (b.length === 1) {
    throw new Error(
      'Cannot generate a fractional index before the minimum key "0"'
    );
  }

  const rest = b.slice(1);
  if ([...rest].every((char) => char === MIN_CHAR)) {
    // Only non-empty proper prefixes of `b` sort before `b`.
    return b.slice(0, -1);
  }
  return MIN_CHAR + lessThan(rest);
}

/** Return a key strictly between two non-empty keys `a < b`. */
function midpoint(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) {
    i++;
  }

  if (i === a.length) {
    // `a` is a proper prefix of `b`.
    return a + lessThan(b.slice(i));
  }

  const dA = DIGITS.indexOf(a[i]!);
  const dB = DIGITS.indexOf(b[i]!);

  if (dB - dA > 1) {
    const mid = Math.floor((dA + dB) / 2);
    return a.slice(0, i) + DIGITS[mid];
  }

  // The digits are adjacent: descend inside `a`'s branch with no upper bound.
  return a.slice(0, i) + DIGITS[dA] + greaterThan(a.slice(i + 1));
}

/**
 * Generate a lexicographically ordered key (ASCII / Postgres COLLATE "C"
 * compatible) strictly between `a` and `b`. Either bound may be `null` to
 * insert at the start or end.
 */
export function generateKeyBetween(a: string | null, b: string | null): string {
  if (a !== null) validateKey(a, "a");
  if (b !== null) validateKey(b, "b");
  if (a !== null && b !== null && a >= b) {
    throw new Error(`Invalid bounds: "${a}" must be less than "${b}"`);
  }

  if (a === null) return b === null ? MID_CHAR : lessThan(b);
  if (b === null) return greaterThan(a);
  return midpoint(a, b);
}
