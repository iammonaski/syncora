import type { Task } from "@/shared/schemas";

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Pick a fractional key after the last task in the given list.
 * Uses the same base62 alphabet as the server engine so client-created
 * positions stay valid input for the server.
 */
export function generateLocalKey(tasks: Task[]): string {
  let last: string | null = null;
  for (const task of tasks) {
    if (last === null || task.position > last) {
      last = task.position;
    }
  }

  if (last === null) {
    return "V";
  }

  const tailIndex = DIGITS.indexOf(last[last.length - 1] ?? "");
  if (tailIndex >= 0 && tailIndex < DIGITS.length - 1) {
    const mid = Math.floor((tailIndex + DIGITS.length) / 2);
    return last.slice(0, -1) + DIGITS[mid];
  }

  return last + "V";
}
