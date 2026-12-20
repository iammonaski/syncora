"use client";

import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { pageDocumentName, workspaceDocumentName } from "@/shared/documents";

export interface CollabConnection {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  destroy: () => void;
}

const REVOCATION_CLOSE_CODES = new Set([4403, 4404]);

export function collabWebSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/collab`;
}

function revocationCode(payload: unknown): number | null {
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as { event?: unknown; code?: unknown };
  const candidate =
    typeof record.event === "object" && record.event !== null
      ? record.event
      : payload;
  const code = (candidate as { code?: unknown }).code;
  if (typeof code === "number" && REVOCATION_CLOSE_CODES.has(code)) {
    return code;
  }
  return null;
}

/**
 * Create a provider that stops reconnecting when the server rejects auth or
 * revokes access with 4403/4404. Transient network closes still reconnect
 * through the provider's normal retry logic.
 */
export function createCollabProvider(
  documentName: string,
  doc: Y.Doc
): HocuspocusProvider {
  const provider = new HocuspocusProvider({
    url: collabWebSocketUrl(),
    name: documentName,
    document: doc,
  });

  provider.on("authenticationFailed", () => {
    provider.disconnect();
  });
  provider.on("close", (payload: unknown) => {
    if (revocationCode(payload) !== null) {
      provider.disconnect();
    }
  });

  return provider;
}

export function createCollabConnection(documentName: string): CollabConnection {
  const doc = new Y.Doc();
  const provider = createCollabProvider(documentName, doc);

  return {
    doc,
    provider,
    destroy: () => {
      provider.destroy();
      doc.destroy();
    },
  };
}

export function createPageConnection(pageId: string): CollabConnection {
  return createCollabConnection(pageDocumentName(pageId));
}

export function createWorkspaceConnection(
  workspaceId: string
): CollabConnection {
  return createCollabConnection(workspaceDocumentName(workspaceId));
}
