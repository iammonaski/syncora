import { Hocuspocus } from "@hocuspocus/server";

const globalForCollab = globalThis as unknown as {
  syncoraHocuspocus?: Hocuspocus;
};

/**
 * Shared Hocuspocus instance. Kept on `globalThis` so that route handlers
 * (tRPC) and the custom server use the same instance in dev and production.
 */
export function getHocuspocus(): Hocuspocus {
  if (!globalForCollab.syncoraHocuspocus) {
    globalForCollab.syncoraHocuspocus = new Hocuspocus({
      name: "Syncora",
      debounce: 2000,
      maxDebounce: 10000,
    });
  }
  return globalForCollab.syncoraHocuspocus;
}
