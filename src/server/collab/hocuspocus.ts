import { Database as DatabaseExtension } from "@hocuspocus/extension-database";
import {
  Hocuspocus,
  type onLoadDocumentPayload,
  type onStoreDocumentPayload,
} from "@hocuspocus/server";
import { getDb } from "@/server/db";
import {
  loadPageDocumentState,
  savePageDocumentState,
} from "@/server/db/page-documents-repository";
import { parseDocumentName } from "@/shared/documents";
import { authenticateCollab, type CollabContext } from "./auth";
import {
  guardBeforeHandleMessage,
  guardConnectedConnection,
  trackClientConnection,
} from "./connections";

export interface HocuspocusOptions {
  debounce?: number;
  maxDebounce?: number;
  /** Persistence overrides, primarily for integration tests. */
  loadDocumentState?: (pageId: string) => Promise<Uint8Array | null>;
  saveDocumentState?: (pageId: string, state: Uint8Array) => Promise<void>;
}

/** Upper bound for flushing and unloading all documents during shutdown. */
export const HOCUSPOCUS_SHUTDOWN_TIMEOUT_MS = 8_000;

/**
 * Database extension that only loads/stores persisted `page:` documents.
 * `workspace:` documents are ephemeral, so their hooks never reach the
 * database callback at all.
 */
class PageDocumentDatabase extends DatabaseExtension {
  override async onLoadDocument(data: onLoadDocumentPayload): Promise<void> {
    const parsed = parseDocumentName(data.documentName);
    if (!parsed || parsed.kind !== "page") return;
    await super.onLoadDocument(data);
  }

  override async onStoreDocument(data: onStoreDocumentPayload): Promise<void> {
    const parsed = parseDocumentName(data.documentName);
    if (!parsed || parsed.kind !== "page") return;
    await super.onStoreDocument(data);
  }
}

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
  const loadState =
    options.loadDocumentState ??
    ((pageId: string) => loadPageDocumentState(db, pageId));
  const saveState =
    options.saveDocumentState ??
    ((pageId: string, state: Uint8Array) =>
      savePageDocumentState(db, pageId, state));

  return new Hocuspocus<CollabContext>({
    name: "Syncora",
    debounce: options.debounce ?? 2000,
    maxDebounce: options.maxDebounce ?? 10000,
    onConnect: async (data) => {
      trackClientConnection(data);
    },
    connected: async (data) => {
      guardConnectedConnection(data);
    },
    beforeHandleMessage: async (data) => {
      guardBeforeHandleMessage(data);
    },
    onAuthenticate: (data) => authenticateCollab(data),
    extensions: [
      new PageDocumentDatabase({
        fetch: async ({ documentName }) => {
          const parsed = parseDocumentName(documentName);
          if (!parsed || parsed.kind !== "page") return null;
          try {
            return await loadState(parsed.pageId);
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
            await saveState(parsed.pageId, state);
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
