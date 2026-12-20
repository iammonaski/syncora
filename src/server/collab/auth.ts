import type { onAuthenticatePayload } from "@hocuspocus/server";
import { auth } from "@/server/auth";
import { getDb } from "@/server/db";
import { getPage } from "@/server/db/pages-repository";
import { getMembership } from "@/server/db/workspaces-repository";
import { parseDocumentName } from "@/shared/documents";
import type { WorkspaceRoleValue } from "@/shared/schemas";
import {
  forgetPendingConnection,
  getRevocationSequence,
  registerAuthenticatedConnection,
  scheduleRevokedPendingClose,
  type CloseEvent,
} from "./connections";

export interface CollabContext {
  userId: string;
  name: string;
  role: WorkspaceRoleValue;
  workspaceId: string;
  pageId?: string;
  /**
   * Internal revocation generation captured before authentication awaited the
   * database. Hocuspocus copies the context object, so this survives into the
   * connection and lets revocation guards detect events that raced auth/load.
   */
  revocationSequence?: number;
}

function reject(documentName: string, reason: string): never {
  console.warn("[collab] authentication rejected", { documentName, reason });
  // Hocuspocus surfaces `error.reason` to the client on auth failure.
  const error = new Error(reason) as Error & { reason: string };
  error.reason = reason;
  throw error;
}

function rejectionReasonForRevocation(event: CloseEvent): string {
  if (event.code === 4404) return "page-unavailable";
  if (event.reason === "workspace-deleted") return "access-changed";
  return event.reason;
}

/**
 * Verify the Better Auth session and workspace membership for a Hocuspocus
 * connection. Viewers are marked read-only on the connection.
 */
export async function authenticateCollab(
  data: onAuthenticatePayload<CollabContext>
): Promise<CollabContext> {
  const {
    documentName,
    requestHeaders,
    connectionConfig,
    instance,
    socketId,
    request,
  } = data;
  // Capture before the first await: any revocation recorded after this point
  // must not let this connection finish authenticating.
  const startSequence = getRevocationSequence(instance);

  try {
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (!session?.user) {
      reject(documentName, "unauthorized");
    }

    const parsed = parseDocumentName(documentName);
    if (!parsed) {
      reject(documentName, "invalid-document");
    }

    const db = getDb();
    let context: CollabContext;

    if (parsed.kind === "page") {
      const page = await getPage(db, parsed.pageId);
      if (!page || page.deletedAt !== null) {
        reject(documentName, "page-unavailable");
      }

      const membership = await getMembership(
        db,
        page.workspaceId,
        session.user.id
      );
      if (!membership) {
        reject(documentName, "not-a-member");
      }

      if (membership.role === "viewer") {
        connectionConfig.readOnly = true;
      }

      context = {
        userId: session.user.id,
        name: session.user.name,
        role: membership.role,
        workspaceId: page.workspaceId,
        pageId: page.id,
      };
    } else {
      const membership = await getMembership(
        db,
        parsed.workspaceId,
        session.user.id
      );
      if (!membership) {
        reject(documentName, "not-a-member");
      }

      if (membership.role === "viewer") {
        connectionConfig.readOnly = true;
      }

      context = {
        userId: session.user.id,
        name: session.user.name,
        role: membership.role,
        workspaceId: parsed.workspaceId,
      };
    }

    const revocation = registerAuthenticatedConnection(instance, {
      socketId,
      documentName,
      request,
      context,
      startSequence,
    });
    if (revocation) {
      scheduleRevokedPendingClose(instance, {
        socketId,
        documentName,
        request,
        event: revocation,
      });
      reject(documentName, rejectionReasonForRevocation(revocation));
    }

    return context;
  } catch (error) {
    forgetPendingConnection(instance, socketId, documentName);
    // Hocuspocus sends the permission-denied reply and normally leaves the
    // socket open until its auth timeout. Close it on the next turn so rejected
    // clients cannot retain an unauthenticated socket (or reconnect-loop).
    scheduleRevokedPendingClose(instance, {
      socketId,
      documentName,
      request,
      event: { code: 4403, reason: "authentication-failed" },
    });
    throw error;
  }
}
