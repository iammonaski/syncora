import type { Hocuspocus } from "@hocuspocus/server";
import { workspaceDocumentName } from "@/shared/documents";
import { treeChangedMessageSchema } from "@/shared/schemas";
import type { CollabContext } from "./auth";

/** Broadcast `tree:changed` to the ephemeral workspace document, if open. */
export function notifyTreeChanged(
  workspaceId: string,
  instance: Hocuspocus<CollabContext>
): void {
  const message = treeChangedMessageSchema.parse({
    type: "tree:changed",
    workspaceId,
  });
  const document = instance.documents.get(workspaceDocumentName(workspaceId));
  document?.broadcastStateless(JSON.stringify(message));
}
