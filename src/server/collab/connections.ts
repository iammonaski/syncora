import type { Hocuspocus } from "@hocuspocus/server";
import type { CollabContext } from "./auth";

export interface CloseEvent {
  code: number;
  reason: string;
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
        connection.close(event);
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
