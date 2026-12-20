import { Database as DatabaseExtension } from "@hocuspocus/extension-database";
import { Hocuspocus } from "@hocuspocus/server";
import { getDb } from "@/server/db";
import {
  loadPageDocumentState,
  savePageDocumentState,
} from "@/server/db/page-documents-repository";
import { parseDocumentName } from "@/shared/documents";
import { authenticateCollab, type CollabContext } from "./auth";

export interface HocuspocusOptions {
  debounce?: number;
  maxDebounce?: number;
}

/** Upper bound for flushing and unloading all documents during shutdown. */
export const HOCUSPOCUS_SHUTDOWN_TIMEOUT_MS = 8_000;

/**
 * Shut down Hocuspocus: close connections, flush pending debounced stores,
 * unload all documents and run destroy hooks. Bounded so a stuck store cannot
 * block process shutdown forever. `Hocuspocus.destroy()` is idempotent, so a
 * later direct `destroy()` call shares the same promise.
 */
export async function destroyHocuspocus(
  instance: Hocuspocus<CollabContext>,
  timeoutMs: number = HOCUSPOCUS_SHUTDOWN_TIMEOUT_MS
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      instance.destroy(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `Timed out flushing collaboration documents after ${timeoutMs}ms`
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Create a configured Hocuspocus server instance with authentication and
 * debounced Postgres persistence. `workspace:` documents are never persisted.
 */
export function createHocuspocus(
  options: HocuspocusOptions = {}
): Hocuspocus<CollabContext> {
  const db = getDb();

  return new Hocuspocus<CollabContext>({
    name: "Syncora",
    debounce: options.debounce ?? 2000,
    maxDebounce: options.maxDebounce ?? 10000,
    onAuthenticate: (data) => authenticateCollab(data),
    extensions: [
      new DatabaseExtension({
        fetch: async ({ documentName }) => {
          const parsed = parseDocumentName(documentName);
          if (!parsed || parsed.kind !== "page") return null;
          try {
            return await loadPageDocumentState(db, parsed.pageId);
          } catch (error) {
            console.error("[collab] failed to load document", {
              documentName,
              error,
            });
            throw error;
          }
        },
        store: async ({ documentName, state }) => {
          const parsed = parseDocumentName(documentName);
          if (!parsed || parsed.kind !== "page") return;
          try {
            await savePageDocumentState(db, parsed.pageId, state);
          } catch (error) {
            console.error("[collab] failed to store document", {
              documentName,
              error,
            });
            throw error;
          }
        },
      }),
    ],
  });
}

const globalForCollab = globalThis as unknown as {
  syncoraHocuspocus?: Hocuspocus<CollabContext>;
};

/**
 * Shared Hocuspocus instance. Kept on `globalThis` so that route handlers
 * (tRPC) and the custom server use the same instance in dev and production.
 */
export function getHocuspocus(): Hocuspocus<CollabContext> {
  if (!globalForCollab.syncoraHocuspocus) {
    globalForCollab.syncoraHocuspocus = createHocuspocus();
  }
  return globalForCollab.syncoraHocuspocus;
}
