"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { createCollabProvider } from "@/client/collab";
import { useOnlineStatus } from "@/client/use-online-status";
import {
  deriveConnectionPill,
  type ConnectionPillState,
  type ConnectionStatus,
} from "@/domain/connection";
import { pageDocumentName } from "@/shared/documents";

export interface PageCollabConnection {
  id: number;
  doc: Y.Doc;
  provider: HocuspocusProvider;
}

export interface PageCollabState {
  connection: PageCollabConnection | null;
  pill: ConnectionPillState;
  accessLost: boolean;
}

interface PageCollabSnapshot {
  connection: PageCollabConnection | null;
  status: ConnectionStatus;
  synced: boolean;
  unsyncedChanges: number;
  accessLost: boolean;
}

interface PageCollabStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => PageCollabSnapshot;
  getServerSnapshot: () => PageCollabSnapshot;
}

const serverSnapshot: PageCollabSnapshot = {
  connection: null,
  status: "connecting",
  synced: false,
  unsyncedChanges: 0,
  accessLost: false,
};

function parseStatus(value: unknown): ConnectionStatus | null {
  if (
    value === "connecting" ||
    value === "connected" ||
    value === "disconnected"
  ) {
    return value;
  }
  return null;
}

function parsePendingChanges(payload: unknown): number | null {
  if (typeof payload !== "object" || payload === null) return null;
  const number = (payload as { number?: unknown }).number;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
}

/**
 * External store owning the page's Y.Doc, Hocuspocus provider and y-indexeddb
 * persistence. Connected while at least one component subscribes; offline
 * edits stay in IndexedDB and merge through normal Yjs sync on reconnect.
 */
function createPageCollabStore(pageId: string): PageCollabStore {
  let snapshot: PageCollabSnapshot = serverSnapshot;
  const listeners = new Set<() => void>();
  let connection: PageCollabConnection | null = null;
  let cleanup: (() => void) | null = null;
  let teardownTimer: ReturnType<typeof setTimeout> | null = null;
  let nextId = 0;

  const emit = (patch: Partial<PageCollabSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  };

  const start = () => {
    const documentName = pageDocumentName(pageId);
    const doc = new Y.Doc();
    const persistence = new IndexeddbPersistence(documentName, doc);
    void persistence.whenSynced.catch((error: unknown) => {
      console.error("[collab] failed to load offline document", {
        pageId,
        error,
      });
    });

    let terminated = false;
    const provider = createCollabProvider(documentName, doc, {
      onTerminalClose: () => {
        terminated = true;
        emit({ accessLost: true });
      },
    });

    const onStatus = (payload: unknown) => {
      if (typeof payload !== "object" || payload === null) return;
      const status = parseStatus((payload as { status?: unknown }).status);
      if (!status) return;
      emit({
        status,
        synced: status === "connected" ? provider.synced : false,
      });
    };
    const onSynced = () => {
      emit({ synced: provider.synced });
    };
    const onUnsyncedChanges = (payload: unknown) => {
      const pending = parsePendingChanges(payload);
      if (pending !== null) emit({ unsyncedChanges: pending });
    };
    const onOnline = () => {
      // Reconnect immediately when the network returns instead of waiting for
      // the provider's backoff timer. Never revive a terminally revoked page.
      if (!terminated && provider.synced === false) {
        void provider.connect();
      }
    };

    provider.on("status", onStatus);
    provider.on("synced", onSynced);
    provider.on("unsyncedChanges", onUnsyncedChanges);
    window.addEventListener("online", onOnline);

    nextId += 1;
    connection = { id: nextId, doc, provider };
    emit({
      connection,
      status: "connecting",
      synced: false,
      unsyncedChanges: provider.unsyncedChanges,
      accessLost: false,
    });

    cleanup = () => {
      window.removeEventListener("online", onOnline);
      provider.off("status", onStatus);
      provider.off("synced", onSynced);
      provider.off("unsyncedChanges", onUnsyncedChanges);
      provider.destroy();
      void persistence.destroy().catch((error: unknown) => {
        console.error("[collab] failed to close offline persistence", {
          pageId,
          error,
        });
      });
      doc.destroy();
    };
  };

  const stop = () => {
    if (!cleanup) return;
    const runCleanup = cleanup;
    cleanup = null;
    connection = null;
    runCleanup();
    snapshot = serverSnapshot;
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (teardownTimer !== null) {
      clearTimeout(teardownTimer);
      teardownTimer = null;
    }
    if (!connection) start();
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        // Defer teardown so Strict Mode's subscribe -> unsubscribe -> subscribe
        // cycle keeps the document and provider alive.
        teardownTimer = setTimeout(() => {
          teardownTimer = null;
          if (listeners.size === 0) stop();
        }, 0);
      }
    };
  };

  return {
    subscribe,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
  };
}

export function usePageCollab(
  pageId: string,
  options: { onAuthenticated?: () => void } = {}
): PageCollabState {
  const online = useOnlineStatus();
  const store = useMemo(() => createPageCollabStore(pageId), [pageId]);
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const onAuthenticatedRef = useRef(options.onAuthenticated);
  const provider = snapshot.connection?.provider ?? null;

  useEffect(() => {
    onAuthenticatedRef.current = options.onAuthenticated;
  }, [options.onAuthenticated]);

  useEffect(() => {
    if (!provider) return;
    const onAuthenticated = () => {
      onAuthenticatedRef.current?.();
    };
    provider.on("authenticated", onAuthenticated);
    if (provider.isAuthenticated) {
      onAuthenticatedRef.current?.();
    }
    return () => {
      provider.off("authenticated", onAuthenticated);
    };
  }, [provider]);

  const pill = deriveConnectionPill({
    online,
    status: snapshot.status,
    synced: snapshot.synced,
    unsyncedChanges: snapshot.unsyncedChanges,
  });

  return {
    connection: snapshot.connection,
    pill,
    accessLost: snapshot.accessLost,
  };
}
