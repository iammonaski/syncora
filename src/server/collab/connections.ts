import type {
  beforeHandleMessagePayload,
  Connection,
  connectedPayload,
  Hocuspocus,
  onConnectPayload,
} from "@hocuspocus/server";
import { parseDocumentName } from "@/shared/documents";
import type { CollabContext } from "./auth";

export interface CloseEvent {
  code: number;
  reason: string;
}

// WebSocket readyState values (CLOSING = 2, CLOSED = 3).
const WS_CLOSING = 2;
const WS_CLOSED = 3;

const ACCESS_CHANGED: CloseEvent = { code: 4403, reason: "access-changed" };
const WORKSPACE_DELETED: CloseEvent = {
  code: 4403,
  reason: "workspace-deleted",
};
const PAGE_DELETED: CloseEvent = { code: 4404, reason: "page-deleted" };

/** Revocation markers older than this are pruned opportunistically. */
const MARKER_TTL_MS = 10 * 60_000;

interface SocketLike {
  readyState: number;
  close: (code?: number, reason?: string) => void;
}

interface PendingConnection {
  socketId: string;
  documentName: string;
  webSocket: SocketLike | undefined;
  context?: CollabContext;
}

interface RevocationMarker {
  sequence: number;
  recordedAt: number;
}

interface RevocationRegistry {
  /** Monotonic counter incremented for every revocation event. */
  sequence: number;
  /**
   * Every connection registered by attachCollaboration's WebSocket layer,
   * including sockets still authenticating or loading a cold document before
   * Hocuspocus has a Connection object for them.
   */
  connections: Map<string, PendingConnection>;
  /** WebSocket lookup by the Request object Hocuspocus passes to hooks. */
  clientSockets: WeakMap<Request, SocketLike>;
  userRevocations: Map<string, RevocationMarker>;
  workspaceRevocations: Map<string, RevocationMarker>;
  pageRevocations: Map<string, RevocationMarker>;
}

const registries = new WeakMap<Hocuspocus<CollabContext>, RevocationRegistry>();

function getRegistry(instance: Hocuspocus<CollabContext>): RevocationRegistry {
  let registry = registries.get(instance);
  if (!registry) {
    registry = {
      sequence: 0,
      connections: new Map(),
      clientSockets: new WeakMap(),
      userRevocations: new Map(),
      workspaceRevocations: new Map(),
      pageRevocations: new Map(),
    };
    registries.set(instance, registry);
  }
  return registry;
}

function connectionKey(socketId: string, documentName: string): string {
  return `${socketId}\0${documentName}`;
}

function userRevocationKey(workspaceId: string, userId: string): string {
  return `${workspaceId}\0${userId}`;
}

function addMarker(
  markers: Map<string, RevocationMarker>,
  key: string,
  sequence: number
): void {
  markers.set(key, { sequence, recordedAt: Date.now() });
}

function pruneMarkers(registry: RevocationRegistry, now = Date.now()): void {
  for (const markers of [
    registry.userRevocations,
    registry.workspaceRevocations,
    registry.pageRevocations,
  ]) {
    for (const [key, marker] of markers) {
      if (now - marker.recordedAt > MARKER_TTL_MS) {
        markers.delete(key);
      }
    }
  }
}

/**
 * Record that a WebSocket was opened for a request, before Hocuspocus sees the
 * first message. `onConnect`/`onAuthenticate` payloads carry the same Request
 * object, which lets them recover the underlying WebSocket for revocation.
 */
export function registerClientSocket(
  instance: Hocuspocus<CollabContext>,
  request: Request,
  socket: SocketLike
): void {
  getRegistry(instance).clientSockets.set(request, socket);
}

/** Drop tracked pending connections for a WebSocket that has closed. */
export function unregisterClientSocket(
  instance: Hocuspocus<CollabContext>,
  socket: SocketLike
): void {
  const registry = getRegistry(instance);
  for (const [key, connection] of registry.connections) {
    if (connection.webSocket === socket) {
      registry.connections.delete(key);
    }
  }
}

function trackConnection(
  instance: Hocuspocus<CollabContext>,
  socketId: string,
  documentName: string,
  request: Request
): PendingConnection {
  const registry = getRegistry(instance);
  const key = connectionKey(socketId, documentName);
  const existing = registry.connections.get(key);
  if (existing) return existing;

  const socket = registry.clientSockets.get(request);
  const tracked: PendingConnection = {
    socketId,
    documentName,
    webSocket: socket,
  };
  // A socket that already closed cannot be revoked; Hocuspocus will see its
  // readyState after the async document load and discard the connection.
  if (
    socket &&
    socket.readyState !== WS_CLOSING &&
    socket.readyState !== WS_CLOSED
  ) {
    registry.connections.set(key, tracked);
  }
  return tracked;
}

/** Track a connection as soon as Hocuspocus receives its first message. */
export function trackClientConnection(
  data: onConnectPayload<CollabContext>
): void {
  trackConnection(
    data.instance,
    data.socketId,
    data.documentName,
    data.request
  );
}

export function forgetPendingConnection(
  instance: Hocuspocus<CollabContext>,
  socketId: string,
  documentName: string
): void {
  getRegistry(instance).connections.delete(
    connectionKey(socketId, documentName)
  );
}

/** Current revocation sequence, captured before async authentication starts. */
export function getRevocationSequence(
  instance: Hocuspocus<CollabContext>
): number {
  return getRegistry(instance).sequence;
}

/**
 * Return the revocation event that applies to `context` and happened after
 * `sinceSequence`, if any. Markers are recorded for every member, workspace
 * and page revocation so async authentication and pending loads cannot miss
 * an event that raced them.
 */
export function getRevocationForContextSince(
  instance: Hocuspocus<CollabContext>,
  context: CollabContext,
  sinceSequence: number
): CloseEvent | null {
  const registry = getRegistry(instance);
  let latestSequence = -1;
  let latestEvent: CloseEvent | null = null;

  const consider = (
    marker: RevocationMarker | undefined,
    event: CloseEvent
  ) => {
    if (
      marker &&
      marker.sequence > sinceSequence &&
      marker.sequence > latestSequence
    ) {
      latestSequence = marker.sequence;
      latestEvent = event;
    }
  };

  if (context.pageId !== undefined) {
    consider(registry.pageRevocations.get(context.pageId), PAGE_DELETED);
  }
  consider(
    registry.workspaceRevocations.get(context.workspaceId),
    WORKSPACE_DELETED
  );
  consider(
    registry.userRevocations.get(
      userRevocationKey(context.workspaceId, context.userId)
    ),
    ACCESS_CHANGED
  );

  return latestEvent;
}

function getContextRevocation(
  instance: Hocuspocus<CollabContext>,
  context: CollabContext
): CloseEvent | null {
  const sequence = context.revocationSequence;
  if (typeof sequence !== "number") return null;
  return getRevocationForContextSince(instance, context, sequence);
}

/**
 * Finish authentication atomically with respect to revocations: check for a
 * revocation that happened while auth was awaiting the database, and register
 * the pending connection so a later revocation can close its WebSocket.
 * Returns the revocation event if the connection must be rejected.
 */
export function registerAuthenticatedConnection(
  instance: Hocuspocus<CollabContext>,
  data: {
    socketId: string;
    documentName: string;
    request: Request;
    context: CollabContext;
    startSequence: number;
  }
): CloseEvent | null {
  const revocation = getRevocationForContextSince(
    instance,
    data.context,
    data.startSequence
  );
  if (revocation) return revocation;

  const tracked = trackConnection(
    instance,
    data.socketId,
    data.documentName,
    data.request
  );
  tracked.context = data.context;
  data.context.revocationSequence = data.startSequence;
  return null;
}

function closeSocket(socket: SocketLike | undefined, event: CloseEvent): void {
  if (!socket) return;
  try {
    if (socket.readyState !== WS_CLOSING && socket.readyState !== WS_CLOSED) {
      socket.close(event.code, event.reason);
    }
  } catch (error) {
    console.error("[collab] failed to close revoked WebSocket", { error });
  }
}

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

  try {
    const socket = connection.webSocket;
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

/** Defense in depth if a revocation raced the async cold-document load. */
export function guardConnectedConnection(
  data: connectedPayload<CollabContext>
): void {
  const event = getContextRevocation(data.instance, data.context);
  if (!event) return;
  revokeConnection(data.connection, event);
}

/** Defense in depth for queued messages processed before `connected` runs. */
export function guardBeforeHandleMessage(
  data: beforeHandleMessagePayload<CollabContext>
): void {
  const event = getContextRevocation(data.instance, data.context);
  if (!event) return;
  data.connection.readOnly = true;
  revokeConnection(data.connection, event);
}

function revokeMatching(
  instance: Hocuspocus<CollabContext>,
  predicate: (context: CollabContext) => boolean,
  event: CloseEvent,
  matchesDocumentName?: (documentName: string) => boolean
): void {
  for (const document of instance.documents.values()) {
    for (const connection of document.getConnections()) {
      const context = connection.context;
      if (context && predicate(context)) {
        revokeConnection(connection, event);
      }
    }
  }

  // Also cover connections still authenticating or loading a cold document:
  // Hocuspocus has not created a Connection for them yet.
  const registry = getRegistry(instance);
  for (const connection of registry.connections.values()) {
    const matches = connection.context
      ? predicate(connection.context)
      : matchesDocumentName?.(connection.documentName) === true;
    if (matches) {
      closeSocket(connection.webSocket, event);
    }
  }
}

/**
 * A connection rejected because a revocation raced authentication has no
 * Hocuspocus Connection yet. Close its WebSocket after Hocuspocus sends the
 * permission-denied reply so the client cannot keep the socket around.
 */
export function scheduleRevokedPendingClose(
  instance: Hocuspocus<CollabContext>,
  data: {
    socketId: string;
    documentName: string;
    request: Request;
    event: CloseEvent;
  }
): void {
  const registry = getRegistry(instance);
  const tracked = registry.connections.get(
    connectionKey(data.socketId, data.documentName)
  );
  const socket = tracked?.webSocket ?? registry.clientSockets.get(data.request);
  if (!socket) return;
  setTimeout(() => {
    closeSocket(socket, data.event);
  }, 0);
}

function recordUserRevocation(
  instance: Hocuspocus<CollabContext>,
  workspaceId: string,
  userId: string
): void {
  const registry = getRegistry(instance);
  registry.sequence += 1;
  addMarker(
    registry.userRevocations,
    userRevocationKey(workspaceId, userId),
    registry.sequence
  );
  pruneMarkers(registry);
}

function recordWorkspaceRevocation(
  instance: Hocuspocus<CollabContext>,
  workspaceId: string
): void {
  const registry = getRegistry(instance);
  registry.sequence += 1;
  addMarker(registry.workspaceRevocations, workspaceId, registry.sequence);
  pruneMarkers(registry);
}

function recordPageRevocations(
  instance: Hocuspocus<CollabContext>,
  pageIds: string[]
): void {
  const registry = getRegistry(instance);
  registry.sequence += 1;
  for (const pageId of pageIds) {
    addMarker(registry.pageRevocations, pageId, registry.sequence);
  }
  pruneMarkers(registry);
}

/**
 * A workspace is physically deleted together with its pages. Drop debounced
 * stores for documents opened in that workspace before closing connections so
 * Hocuspocus unloads them instead of storing state for deleted pages.
 */
function cancelWorkspacePendingStores(
  instance: Hocuspocus<CollabContext>,
  workspaceId: string
): void {
  for (const document of instance.documents.values()) {
    let belongsToWorkspace = false;
    for (const connection of document.getConnections()) {
      if (connection.context?.workspaceId === workspaceId) {
        belongsToWorkspace = true;
        break;
      }
    }
    if (belongsToWorkspace) {
      instance.debouncer.cancel(`onStoreDocument-${document.name}`);
    }
  }
}

/** Close every open connection for a user in a workspace. */
export function closeUserConnections(
  workspaceId: string,
  userId: string,
  instance: Hocuspocus<CollabContext>
): void {
  recordUserRevocation(instance, workspaceId, userId);
  revokeMatching(
    instance,
    (ctx) => ctx.workspaceId === workspaceId && ctx.userId === userId,
    ACCESS_CHANGED
  );
}

/** Close every open connection to a workspace's documents. */
export function closeWorkspaceConnections(
  workspaceId: string,
  instance: Hocuspocus<CollabContext>
): void {
  recordWorkspaceRevocation(instance, workspaceId);
  cancelWorkspacePendingStores(instance, workspaceId);
  revokeMatching(
    instance,
    (ctx) => ctx.workspaceId === workspaceId,
    WORKSPACE_DELETED,
    (documentName) => {
      const parsed = parseDocumentName(documentName);
      return parsed?.kind === "workspace" && parsed.workspaceId === workspaceId;
    }
  );
}

/** Close connections to the given page documents (used after soft delete). */
export function closePageConnections(
  pageIds: string[],
  instance: Hocuspocus<CollabContext>
): void {
  recordPageRevocations(instance, pageIds);
  revokeMatching(
    instance,
    (ctx) => ctx.pageId !== undefined && pageIds.includes(ctx.pageId),
    PAGE_DELETED,
    (documentName) => {
      const parsed = parseDocumentName(documentName);
      return parsed?.kind === "page" && pageIds.includes(parsed.pageId);
    }
  );
}
