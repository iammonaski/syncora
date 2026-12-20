import type { Connection, Hocuspocus } from "@hocuspocus/server";
import type { CollabContext } from "./auth";

export interface CloseEvent {
  code: number;
  reason: string;
}

// WebSocket readyState values (CLOSING = 2, CLOSED = 3).
const WS_CLOSING = 2;
const WS_CLOSED = 3;

/**
 * Revoke a single Hocuspocus connection. `connection.close()` only detaches
 * the connection and sends a CLOSE stateless message; it does not close the
 * underlying WebSocket, so the socket must be closed explicitly.
 */
function revokeConnection(
  connection: Connection<CollabContext>,
  event: CloseEvent
): void {
  // Reject any message that was already in flight while the close propagates.
  connection.readOnly = true;

  try {
    connection.close(event);
  } catch (error) {
    console.error("[collab] failed to close revoked connection", {
      socketId: connection.socketId,
      error,
    });
  }

  const socket = connection.webSocket;
  try {
    if (socket.readyState !== WS_CLOSING && socket.readyState !== WS_CLOSED) {
      socket.close(event.code, event.reason);
    }
  } catch (error) {
    console.error("[collab] failed to close revoked WebSocket", {
      socketId: connection.socketId,
      error,
    });
  }
}

function closeMatching(
  instance: Hocuspocus<CollabContext>,
  predicate: (context: CollabContext) => boolean,
  event: CloseEvent
): void {
  for (const document of instance.documents.values()) {
    for (const connection of document.getConnections()) {
      const context = connection.context;
      if (context && predicate(context)) {
        revokeConnection(connection, event);
      }
    }
  }
}

/** Close every open connection for a user in a workspace. */
export function closeUserConnections(
  workspaceId: string,
  userId: string,
  instance: Hocuspocus<CollabContext>
): void {
  closeMatching(
    instance,
    (ctx) => ctx.workspaceId === workspaceId && ctx.userId === userId,
    { code: 4403, reason: "access-changed" }
  );
}

/** Close every open connection to a workspace's documents. */
export function closeWorkspaceConnections(
  workspaceId: string,
  instance: Hocuspocus<CollabContext>
): void {
  closeMatching(instance, (ctx) => ctx.workspaceId === workspaceId, {
    code: 4403,
    reason: "workspace-deleted",
  });
}

/** Close connections to the given page documents (used after soft delete). */
export function closePageConnections(
  pageIds: string[],
  instance: Hocuspocus<CollabContext>
): void {
  closeMatching(
    instance,
    (ctx) => ctx.pageId !== undefined && pageIds.includes(ctx.pageId),
    { code: 4404, reason: "page-deleted" }
  );
}
