"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { createCollabProvider } from "@/client/collab";
import { getPageIdFromPathname } from "@/client/paths";
import { pickUserColor } from "@/domain/colors";
import type { PresenceUser } from "@/domain/presence";
import { workspaceDocumentName } from "@/shared/documents";
import { workspacePresenceSchema } from "@/shared/schemas";

export interface WorkspacePresenceValue {
  currentUserId: string;
  users: PresenceUser[];
  provider: HocuspocusProvider | null;
  accessLost: boolean;
}

interface WorkspacePresenceSnapshot {
  provider: HocuspocusProvider | null;
  users: PresenceUser[];
  accessLost: boolean;
}

interface WorkspacePresenceStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => WorkspacePresenceSnapshot;
  getServerSnapshot: () => WorkspacePresenceSnapshot;
  setLocalPresence: (presence: PresenceUser) => void;
}

const WorkspacePresenceContext = createContext<WorkspacePresenceValue | null>(
  null
);

export function useWorkspacePresence(): WorkspacePresenceValue {
  const value = useContext(WorkspacePresenceContext);
  if (!value) {
    throw new Error(
      "useWorkspacePresence must be used inside WorkspacePresenceProvider"
    );
  }
  return value;
}

function readPresence(provider: HocuspocusProvider): PresenceUser[] {
  const awareness = provider.awareness;
  if (!awareness) return [];
  const users: PresenceUser[] = [];
  for (const rawState of awareness.getStates().values()) {
    const parsed = workspacePresenceSchema.safeParse(rawState as unknown);
    if (!parsed.success) continue;
    users.push(parsed.data);
  }
  return users;
}

/**
 * External store for the single ephemeral workspace connection, shared by the
 * sidebar and page header. Awareness carries who is online and which page they
 * are on; tree:changed stateless messages travel over the same document.
 */
function createWorkspacePresenceStore(
  workspaceId: string
): WorkspacePresenceStore {
  const serverSnapshot: WorkspacePresenceSnapshot = {
    provider: null,
    users: [],
    accessLost: false,
  };
  let snapshot = serverSnapshot;
  const listeners = new Set<() => void>();
  let provider: HocuspocusProvider | null = null;
  let localPresence: PresenceUser | null = null;
  let cleanup: (() => void) | null = null;
  let teardownTimer: ReturnType<typeof setTimeout> | null = null;

  const emit = (next: WorkspacePresenceSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };

  const start = () => {
    const doc = new Y.Doc();
    let terminated = false;
    const nextProvider = createCollabProvider(
      workspaceDocumentName(workspaceId),
      doc,
      {
        onTerminalClose: () => {
          terminated = true;
          emit({ provider: nextProvider, users: [], accessLost: true });
        },
      }
    );

    const onAwarenessChange = () => {
      emit({
        provider: nextProvider,
        users: readPresence(nextProvider),
        accessLost: false,
      });
    };
    const onSynced = () => {
      emit({
        provider: nextProvider,
        users: readPresence(nextProvider),
        accessLost: false,
      });
    };
    const onOnline = () => {
      if (!terminated && nextProvider.synced === false) {
        void nextProvider.connect();
      }
    };
    nextProvider.on("awarenessChange", onAwarenessChange);
    nextProvider.on("synced", onSynced);
    window.addEventListener("online", onOnline);

    provider = nextProvider;
    emit({
      provider: nextProvider,
      users: readPresence(nextProvider),
      accessLost: false,
    });
    if (localPresence) {
      nextProvider.awareness?.setLocalState(localPresence);
      emit({
        provider: nextProvider,
        users: readPresence(nextProvider),
        accessLost: false,
      });
    }

    cleanup = () => {
      window.removeEventListener("online", onOnline);
      nextProvider.off("awarenessChange", onAwarenessChange);
      nextProvider.off("synced", onSynced);
      nextProvider.destroy();
      doc.destroy();
      provider = null;
    };
  };

  const stop = () => {
    if (!cleanup) return;
    const runCleanup = cleanup;
    cleanup = null;
    runCleanup();
    snapshot = serverSnapshot;
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (teardownTimer !== null) {
      clearTimeout(teardownTimer);
      teardownTimer = null;
    }
    if (!provider) start();
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        // Defer teardown across Strict Mode's subscribe -> unsubscribe cycle.
        teardownTimer = setTimeout(() => {
          teardownTimer = null;
          if (listeners.size === 0) stop();
        }, 0);
      }
    };
  };

  const setLocalPresence = (next: PresenceUser) => {
    const previous = localPresence;
    if (
      previous &&
      previous.userId === next.userId &&
      previous.name === next.name &&
      previous.color === next.color &&
      previous.pageId === next.pageId
    ) {
      return;
    }
    localPresence = next;
    const currentProvider = provider;
    if (!currentProvider) return;
    currentProvider.awareness?.setLocalState(next);
    emit({
      provider: currentProvider,
      users: readPresence(currentProvider),
      accessLost: false,
    });
  };

  return {
    subscribe,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
    setLocalPresence,
  };
}

export function WorkspacePresenceProvider({
  workspaceId,
  userId,
  userName,
  children,
}: {
  workspaceId: string;
  userId: string;
  userName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const currentPageId = getPageIdFromPathname(pathname, workspaceId);
  const store = useMemo(
    () => createWorkspacePresenceStore(workspaceId),
    [workspaceId]
  );
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );

  useEffect(() => {
    store.setLocalPresence({
      userId,
      name: userName,
      color: pickUserColor(userId),
      pageId: currentPageId,
    });
  }, [store, userId, userName, currentPageId]);

  const value = useMemo<WorkspacePresenceValue>(
    () => ({
      currentUserId: userId,
      users: snapshot.users,
      provider: snapshot.provider,
      accessLost: snapshot.accessLost,
    }),
    [userId, snapshot.users, snapshot.provider, snapshot.accessLost]
  );

  return (
    <WorkspacePresenceContext.Provider value={value}>
      {children}
    </WorkspacePresenceContext.Provider>
  );
}
