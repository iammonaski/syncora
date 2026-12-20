"use client";

import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { pageDocumentName, workspaceDocumentName } from "@/shared/documents";

export interface CollabConnection {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  destroy: () => void;
}

export function collabWebSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/collab`;
}

export function createCollabConnection(documentName: string): CollabConnection {
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({
    url: collabWebSocketUrl(),
    name: documentName,
    document: doc,
  });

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
