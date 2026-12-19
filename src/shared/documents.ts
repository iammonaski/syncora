import { uuidSchema } from "./schemas";

export const PAGE_DOCUMENT_PREFIX = "page:";
export const WORKSPACE_DOCUMENT_PREFIX = "workspace:";

export function pageDocumentName(pageId: string): string {
  return `${PAGE_DOCUMENT_PREFIX}${pageId}`;
}

export function workspaceDocumentName(workspaceId: string): string {
  return `${WORKSPACE_DOCUMENT_PREFIX}${workspaceId}`;
}

export type ParsedDocumentName =
  { kind: "page"; pageId: string } | { kind: "workspace"; workspaceId: string };

/** Parse a Hocuspocus document name; returns null for invalid names. */
export function parseDocumentName(name: string): ParsedDocumentName | null {
  if (name.startsWith(PAGE_DOCUMENT_PREFIX)) {
    const pageId = name.slice(PAGE_DOCUMENT_PREFIX.length);
    return uuidSchema.safeParse(pageId).success
      ? { kind: "page", pageId }
      : null;
  }

  if (name.startsWith(WORKSPACE_DOCUMENT_PREFIX)) {
    const workspaceId = name.slice(WORKSPACE_DOCUMENT_PREFIX.length);
    return uuidSchema.safeParse(workspaceId).success
      ? { kind: "workspace", workspaceId }
      : null;
  }

  return null;
}
