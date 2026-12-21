import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Hocuspocus } from "@hocuspocus/server";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { DefaultThreadStoreAuth } from "@blocknote/core/comments";
import { YjsThreadStore } from "@blocknote/core/yjs";
import { inArray, eq } from "drizzle-orm";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getEnv } from "@/env";
import { getDb } from "@/server/db";
import {
  pages,
  pageDocuments,
  session,
  user,
  workspaceMembers,
  workspaces,
} from "@/server/db/schema";
import { appRouter } from "@/server/trpc";
import { createTRPCContext } from "@/server/trpc/trpc";
import {
  attachCollaboration,
  COLLAB_PATH,
  createHocuspocus,
  type CollabContext,
  type CollaborationServer,
} from "./index";
import type { HocuspocusOptions } from "./hocuspocus";
import { pageDocumentName, workspaceDocumentName } from "@/shared/documents";

const db = getDb();

interface Fixture {
  ownerId: string;
  editorId: string;
  viewerId: string;
  outsiderId: string;
  workspaceId: string;
  pageId: string;
  ownerCookie: string;
  editorCookie: string;
  viewerCookie: string;
  outsiderCookie: string;
}

interface TestServer {
  url: string;
  hocuspocus: Hocuspocus<CollabContext>;
  collab: CollaborationServer;
  close: () => Promise<void>;
}

interface SocketClose {
  code: number;
  reason: string;
}

interface TestClient {
  document: Y.Doc;
  provider: HocuspocusProvider;
  authFailed: Promise<{ reason?: string }>;
  initialSocket: Promise<WebSocket>;
  socketCount: () => number;
  waitForInitialSocketClose: (timeoutMs?: number) => Promise<SocketClose>;
  destroy: () => void;
}

interface StartServerOptions {
  debounce?: number;
  maxDebounce?: number;
  loadDocumentState?: HocuspocusOptions["loadDocumentState"];
  saveDocumentState?: HocuspocusOptions["saveDocumentState"];
}

const cleanupFns: Array<() => Promise<void> | void> = [];
const createdWorkspaceIds: string[] = [];
const createdUserIds: string[] = [];

function signSessionCookie(token: string): string {
  const secret = getEnv().BETTER_AUTH_SECRET;
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const value = encodeURIComponent(`${token}.${signature}`);
  return `better-auth.session_token=${value}`;
}

async function createUser(name: string): Promise<string> {
  const id = `test-${randomUUID()}`;
  await db.insert(user).values({
    id,
    name,
    email: `${id}@example.test`,
    emailVerified: true,
  });
  createdUserIds.push(id);
  return id;
}

async function createSessionCookie(userId: string): Promise<string> {
  const token = randomUUID();
  await db.insert(session).values({
    id: randomUUID(),
    token,
    userId,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return signSessionCookie(token);
}

async function createFixture(): Promise<Fixture> {
  const ownerId = await createUser("Owner");
  const editorId = await createUser("Editor");
  const viewerId = await createUser("Viewer");
  const outsiderId = await createUser("Outsider");

  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: "Test workspace",
      inviteCode: `inv-${randomUUID()}`,
      createdBy: ownerId,
    })
    .returning();
  if (!workspace) throw new Error("workspace insert failed");
  createdWorkspaceIds.push(workspace.id);

  await db.insert(workspaceMembers).values([
    { workspaceId: workspace.id, userId: ownerId, role: "owner" },
    { workspaceId: workspace.id, userId: editorId, role: "editor" },
    { workspaceId: workspace.id, userId: viewerId, role: "viewer" },
  ]);

  const [page] = await db
    .insert(pages)
    .values({
      workspaceId: workspace.id,
      parentId: null,
      title: "Test page",
      icon: null,
      position: "V",
      createdBy: ownerId,
    })
    .returning();
  if (!page) throw new Error("page insert failed");

  return {
    ownerId,
    editorId,
    viewerId,
    outsiderId,
    workspaceId: workspace.id,
    pageId: page.id,
    ownerCookie: await createSessionCookie(ownerId),
    editorCookie: await createSessionCookie(editorId),
    viewerCookie: await createSessionCookie(viewerId),
    outsiderCookie: await createSessionCookie(outsiderId),
  };
}

function installHocuspocus(instance: Hocuspocus<CollabContext>): void {
  const globalWithCollab = globalThis as unknown as {
    syncoraHocuspocus?: Hocuspocus<CollabContext>;
  };
  globalWithCollab.syncoraHocuspocus = instance;
}

async function startServer(
  options: StartServerOptions = {}
): Promise<TestServer> {
  const hocuspocus = createHocuspocus({
    debounce: options.debounce ?? 50,
    maxDebounce: options.maxDebounce ?? 150,
    loadDocumentState: options.loadDocumentState,
    saveDocumentState: options.saveDocumentState,
  });
  installHocuspocus(hocuspocus);

  const httpServer = createServer();
  const collab = attachCollaboration(httpServer, hocuspocus);
  await new Promise<void>((resolve) =>
    httpServer.listen(0, "127.0.0.1", () => resolve())
  );
  const addr = httpServer.address() as AddressInfo;
  const url = `ws://127.0.0.1:${addr.port}${COLLAB_PATH}`;

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await collab.close();
    httpServer.closeAllConnections();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await hocuspocus.destroy();
  };
  cleanupFns.push(close);

  return { url, hocuspocus, collab, close };
}

function connectClient(
  serverUrl: string,
  name: string,
  cookie?: string
): TestClient {
  const document = new Y.Doc();
  let resolveAuthFailed: (value: { reason?: string }) => void = () => {};
  const authFailed = new Promise<{ reason?: string }>((resolve) => {
    resolveAuthFailed = resolve;
  });

  const sockets: WebSocket[] = [];
  const closeInfo = new WeakMap<WebSocket, Promise<SocketClose>>();
  let resolveInitialSocket: (socket: WebSocket) => void = () => {};
  const initialSocket = new Promise<WebSocket>((resolve) => {
    resolveInitialSocket = resolve;
  });

  class CookieWebSocket extends WebSocket {
    constructor(address: string | URL, protocols?: string | string[]) {
      if (cookie) {
        super(address, protocols, { headers: { cookie } });
      } else if (protocols !== undefined) {
        super(address, protocols);
      } else {
        super(address);
      }

      sockets.push(this);
      const closed = new Promise<SocketClose>((resolve) => {
        if (this.readyState === WebSocket.CLOSED) {
          resolve({ code: 1006, reason: "" });
          return;
        }
        this.once("close", (code: number, reason: Buffer) => {
          resolve({ code, reason: reason.toString() });
        });
      });
      closeInfo.set(this, closed);
      if (sockets.length === 1) {
        resolveInitialSocket(this);
      }
    }
  }

  let destroyed = false;
  const provider = new HocuspocusProvider({
    url: serverUrl,
    name,
    document,
    WebSocketPolyfill: CookieWebSocket,
    onAuthenticationFailed: (data) => resolveAuthFailed(data),
  });

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    provider.destroy();
    document.destroy();
  };
  cleanupFns.push(destroy);

  const waitForInitialSocketClose = async (
    timeoutMs = 5000
  ): Promise<SocketClose> => {
    const socket = await withTimeout(
      initialSocket,
      timeoutMs,
      "initial WebSocket"
    );
    const closed = closeInfo.get(socket);
    if (!closed) {
      throw new Error("Missing close tracking for initial WebSocket");
    }
    return withTimeout(closed, timeoutMs, "initial WebSocket close");
  };

  return {
    document,
    provider,
    authFailed,
    initialSocket,
    socketCount: () => sockets.length,
    waitForInitialSocketClose,
    destroy,
  };
}

function waitForEvent(
  provider: HocuspocusProvider,
  event: string,
  timeoutMs = 5000
): Promise<{ reason?: string; payload?: string }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      provider.off(event, onEvent);
      reject(new Error(`Timed out waiting for provider event ${event}`));
    }, timeoutMs);

    const onEvent = (payload: { reason?: string; payload?: string }) => {
      clearTimeout(timer);
      provider.off(event, onEvent);
      resolve(payload ?? {});
    };

    provider.on(event, onEvent);
  });
}

async function waitForSynced(
  provider: HocuspocusProvider,
  timeoutMs = 10_000
): Promise<void> {
  await waitForCondition(() => provider.synced, timeoutMs);
}

async function waitForCondition(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 5000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Timed out waiting for condition");
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Timed out waiting for ${label}`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function storedState(pageId: string): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ state: pageDocuments.state })
    .from(pageDocuments)
    .where(eq(pageDocuments.pageId, pageId));
  return row ? new Uint8Array(row.state) : null;
}

function decodeContent(state: Uint8Array | null): string {
  if (!state || state.length === 0) return "";
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    return doc.getText("content").toString();
  } finally {
    doc.destroy();
  }
}

async function pageUpdatedAt(pageId: string): Promise<Date> {
  const [row] = await db
    .select({ updatedAt: pages.updatedAt })
    .from(pages)
    .where(eq(pages.id, pageId));
  if (!row) throw new Error("page row missing");
  return row.updatedAt;
}

async function createCaller(cookie: string) {
  const ctx = await createTRPCContext({
    headers: new Headers({ cookie }),
  });
  return appRouter.createCaller(ctx);
}

type Caller = Awaited<ReturnType<typeof createCaller>>;

type PendingRevocationTarget =
  "member-removed" | "role-changed" | "workspace-deleted" | "page-deleted";

async function revokePendingTarget(
  target: PendingRevocationTarget,
  caller: Caller,
  fx: Fixture
): Promise<void> {
  switch (target) {
    case "member-removed":
      await caller.workspaces.removeMember({
        workspaceId: fx.workspaceId,
        userId: fx.editorId,
      });
      break;
    case "role-changed":
      await caller.workspaces.changeMemberRole({
        workspaceId: fx.workspaceId,
        userId: fx.editorId,
        role: "viewer",
      });
      break;
    case "workspace-deleted":
      await caller.workspaces.delete({ workspaceId: fx.workspaceId });
      break;
    case "page-deleted":
      await caller.pages.delete({ pageId: fx.pageId });
      break;
  }
}

afterEach(async () => {
  while (cleanupFns.length > 0) {
    const cleanup = cleanupFns.pop();
    try {
      await cleanup?.();
    } catch (error) {
      console.error("cleanup failed:", error);
    }
  }

  if (createdWorkspaceIds.length > 0) {
    await db
      .delete(workspaces)
      .where(inArray(workspaces.id, createdWorkspaceIds.splice(0)));
  }
  if (createdUserIds.length > 0) {
    await db.delete(user).where(inArray(user.id, createdUserIds.splice(0)));
  }
});

afterAll(async () => {
  const globalWithCollab = globalThis as unknown as {
    syncoraHocuspocus?: Hocuspocus<CollabContext>;
  };
  delete globalWithCollab.syncoraHocuspocus;
});

describe("Hocuspocus collaboration server (Postgres integration)", () => {
  it("converges concurrent edits from two editor clients", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const a = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    const b = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await Promise.all([waitForSynced(a.provider), waitForSynced(b.provider)]);

    a.document.getText("content").insert(0, "hello ");
    b.document.getText("content").insert(0, "world");

    await waitForCondition(() => {
      const aText = a.document.getText("content").toString();
      const bText = b.document.getText("content").toString();
      return (
        aText === bText && aText.includes("hello") && aText.includes("world")
      );
    });
    expect(a.document.getText("content").toString()).toBe(
      b.document.getText("content").toString()
    );
  });

  it("persists content across a server restart", async () => {
    const fx = await createFixture();
    const server1 = await startServer();

    const client = connectClient(
      server1.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await waitForSynced(client.provider);
    client.document.getText("content").insert(0, "persisted content");

    await waitForCondition(async () => {
      const state = await storedState(fx.pageId);
      return state !== null && state.length > 0;
    });

    client.destroy();
    await server1.close();

    const server2 = await startServer();
    const reconnected = connectClient(
      server2.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await waitForSynced(reconnected.provider);
    await waitForCondition(
      () =>
        reconnected.document.getText("content").toString() ===
        "persisted content"
    );
    expect(reconnected.document.getText("content").toString()).toBe(
      "persisted content"
    );
  });

  it("flushes pending content when the server shuts down immediately after an edit", async () => {
    const fx = await createFixture();
    const server1 = await startServer({
      debounce: 60_000,
      maxDebounce: 60_000,
    });
    const documentName = pageDocumentName(fx.pageId);

    const client = connectClient(server1.url, documentName, fx.editorCookie);
    await waitForSynced(client.provider);
    client.document.getText("content").insert(0, "saved on shutdown");

    // Make sure the server applied the edit, but the debounced store is still
    // pending and nothing has been written to Postgres yet.
    await waitForCondition(
      () =>
        server1.hocuspocus.documents
          .get(documentName)
          ?.getText("content")
          .toString() === "saved on shutdown"
    );
    expect(await storedState(fx.pageId)).toBeNull();

    const socketClose = client.waitForInitialSocketClose();
    await server1.close();
    expect(await socketClose).toEqual({
      code: 1001,
      reason: "server-shutdown",
    });
    client.destroy();

    expect(decodeContent(await storedState(fx.pageId))).toBe(
      "saved on shutdown"
    );

    const server2 = await startServer();
    const reconnected = connectClient(
      server2.url,
      documentName,
      fx.editorCookie
    );
    await waitForSynced(reconnected.provider);
    await waitForCondition(
      () =>
        reconnected.document.getText("content").toString() ===
        "saved on shutdown"
    );
    expect(reconnected.document.getText("content").toString()).toBe(
      "saved on shutdown"
    );
  });

  it("keeps viewers read-only while editors can write", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const editor = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    const viewer = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.viewerCookie
    );
    await Promise.all([
      waitForSynced(editor.provider),
      waitForSynced(viewer.provider),
    ]);

    expect(viewer.provider.authorizedScope).toBe("readonly");

    editor.document.getText("content").insert(0, "from editor");
    await waitForCondition(() =>
      viewer.document.getText("content").toString().includes("from editor")
    );

    viewer.document.getText("content").insert(0, "from viewer ");
    await delay(250);

    expect(editor.document.getText("content").toString()).toBe("from editor");
  });

  it("rejects connections without a session", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const anonymous = connectClient(server.url, pageDocumentName(fx.pageId));
    const failure = await withTimeout(
      anonymous.authFailed,
      5000,
      "anonymous auth failure"
    );
    expect(failure.reason).toBe("unauthorized");
    expect(anonymous.provider.synced).toBe(false);
  });

  it("rejects non-members and closes connections when a page is soft-deleted", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const outsider = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.outsiderCookie
    );
    const outsiderFailure = await withTimeout(
      outsider.authFailed,
      5000,
      "outsider auth failure"
    );
    expect(outsiderFailure.reason).toBe("not-a-member");
    expect(outsider.provider.synced).toBe(false);

    const owner = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.ownerCookie
    );
    await waitForSynced(owner.provider);

    const socketClose = owner.waitForInitialSocketClose();
    const caller = await createCaller(fx.ownerCookie);
    await caller.pages.delete({ pageId: fx.pageId });
    expect(await socketClose).toEqual({
      code: 4404,
      reason: "page-deleted",
    });
    await waitForCondition(() => !owner.provider.synced);

    const [deletedPage] = await db
      .select({ deletedAt: pages.deletedAt })
      .from(pages)
      .where(eq(pages.id, fx.pageId));
    expect(deletedPage?.deletedAt).not.toBeNull();

    const deletedPageClient = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    const deletedFailure = await withTimeout(
      deletedPageClient.authFailed,
      5000,
      "deleted page auth failure"
    );
    expect(deletedFailure.reason).toBe("page-unavailable");
    expect(deletedPageClient.provider.synced).toBe(false);
  });

  it("closes the open WebSocket and rejects later edits when a member is removed", async () => {
    const fx = await createFixture();
    const server = await startServer();
    const documentName = pageDocumentName(fx.pageId);

    const observer = connectClient(server.url, documentName, fx.ownerCookie);
    const editor = connectClient(server.url, documentName, fx.editorCookie);
    await Promise.all([
      waitForSynced(observer.provider),
      waitForSynced(editor.provider),
    ]);

    editor.document.getText("content").insert(0, "before removal");
    await waitForCondition(
      () => observer.document.getText("content").toString() === "before removal"
    );
    await waitForCondition(
      async () =>
        decodeContent(await storedState(fx.pageId)) === "before removal"
    );

    const socketClose = editor.waitForInitialSocketClose();
    const caller = await createCaller(fx.ownerCookie);
    await caller.workspaces.removeMember({
      workspaceId: fx.workspaceId,
      userId: fx.editorId,
    });

    expect(await socketClose).toEqual({
      code: 4403,
      reason: "access-changed",
    });
    await waitForCondition(() => !editor.provider.synced);

    // Even if the revoked client reconnects and attempts to flush an edit, it
    // must neither be applied to the document nor persisted.
    editor.document.getText("content").insert(0, "after removal ");
    await withTimeout(editor.authFailed, 5000, "revoked client auth failure");
    await delay(250);

    expect(observer.document.getText("content").toString()).toBe(
      "before removal"
    );
    expect(decodeContent(await storedState(fx.pageId))).toBe("before removal");
  });

  it("revokes an editor's connection when changed to viewer and rejects later writes", async () => {
    const fx = await createFixture();
    const server = await startServer();
    const documentName = pageDocumentName(fx.pageId);

    const observer = connectClient(server.url, documentName, fx.ownerCookie);
    const editor = connectClient(server.url, documentName, fx.editorCookie);
    await Promise.all([
      waitForSynced(observer.provider),
      waitForSynced(editor.provider),
    ]);
    expect(editor.provider.authorizedScope).toBe("read-write");

    editor.document.getText("content").insert(0, "allowed");
    await waitForCondition(
      () => observer.document.getText("content").toString() === "allowed"
    );
    await waitForCondition(
      async () => decodeContent(await storedState(fx.pageId)) === "allowed"
    );

    const socketClose = editor.waitForInitialSocketClose();
    const caller = await createCaller(fx.ownerCookie);
    await caller.workspaces.changeMemberRole({
      workspaceId: fx.workspaceId,
      userId: fx.editorId,
      role: "viewer",
    });

    expect(await socketClose).toEqual({
      code: 4403,
      reason: "access-changed",
    });

    // The provider reconnects and is authenticated as a read-only viewer.
    await waitForCondition(
      () =>
        editor.provider.synced &&
        editor.provider.authorizedScope === "readonly",
      8000
    );
    expect(editor.socketCount()).toBeGreaterThan(1);

    editor.document.getText("content").insert(0, "rejected ");
    await delay(250);

    expect(observer.document.getText("content").toString()).toBe("allowed");
    expect(decodeContent(await storedState(fx.pageId))).toBe("allowed");
  });

  it("closes open connections when a workspace is deleted", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const client = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.ownerCookie
    );
    await waitForSynced(client.provider);

    const socketClose = client.waitForInitialSocketClose();
    const caller = await createCaller(fx.ownerCookie);
    await caller.workspaces.delete({ workspaceId: fx.workspaceId });

    expect(await socketClose).toEqual({
      code: 4403,
      reason: "workspace-deleted",
    });
    await waitForCondition(() => !client.provider.synced);
  });

  it("deletes a workspace with a pending debounced store without failing or leaking the document", async () => {
    const fx = await createFixture();
    const server = await startServer({
      debounce: 60_000,
      maxDebounce: 60_000,
    });
    const documentName = pageDocumentName(fx.pageId);
    const errors: unknown[][] = [];
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        errors.push(args);
      });

    let client: TestClient | null = null;
    try {
      client = connectClient(server.url, documentName, fx.editorCookie);
      await waitForSynced(client.provider);
      client.document.getText("content").insert(0, "pending at deletion");
      await waitForCondition(
        () =>
          server.hocuspocus.documents
            .get(documentName)
            ?.getText("content")
            .toString() === "pending at deletion"
      );
      expect(await storedState(fx.pageId)).toBeNull();

      const socketClose = client.waitForInitialSocketClose();
      const caller = await createCaller(fx.ownerCookie);
      await caller.workspaces.delete({ workspaceId: fx.workspaceId });

      expect(await socketClose).toEqual({
        code: 4403,
        reason: "workspace-deleted",
      });
      client.destroy();
      client = null;

      await waitForCondition(
        () => !server.hocuspocus.documents.has(documentName),
        5000
      );
      expect(server.hocuspocus.failedStores.has(documentName)).toBe(false);
      expect(server.hocuspocus.failedStores.size).toBe(0);
      expect(errors).toEqual([]);
      expect(await storedState(fx.pageId)).toBeNull();
    } finally {
      client?.destroy();
      errorSpy.mockRestore();
    }
  });

  it("relays awareness on workspace and page documents", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const workspaceA = connectClient(
      server.url,
      workspaceDocumentName(fx.workspaceId),
      fx.ownerCookie
    );
    const workspaceB = connectClient(
      server.url,
      workspaceDocumentName(fx.workspaceId),
      fx.editorCookie
    );
    await Promise.all([
      waitForSynced(workspaceA.provider),
      waitForSynced(workspaceB.provider),
    ]);

    const workspaceAwarenessA = workspaceA.provider.awareness;
    const workspaceAwarenessB = workspaceB.provider.awareness;
    expect(workspaceAwarenessA).not.toBeNull();
    expect(workspaceAwarenessB).not.toBeNull();
    workspaceAwarenessA?.setLocalState({
      userId: fx.ownerId,
      name: "Owner",
      color: "#4F46E5",
      pageId: fx.pageId,
    });
    await waitForCondition(() => {
      const states = workspaceAwarenessB
        ? Array.from(workspaceAwarenessB.getStates().values())
        : [];
      return states.some((state) => {
        if (typeof state !== "object" || state === null) return false;
        const record = state as { userId?: unknown; pageId?: unknown };
        return record.userId === fx.ownerId && record.pageId === fx.pageId;
      });
    });

    const pageA = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.ownerCookie
    );
    const pageB = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await Promise.all([
      waitForSynced(pageA.provider),
      waitForSynced(pageB.provider),
    ]);

    const pageAwarenessA = pageA.provider.awareness;
    const pageAwarenessB = pageB.provider.awareness;
    expect(pageAwarenessA).not.toBeNull();
    expect(pageAwarenessB).not.toBeNull();
    pageAwarenessA?.setLocalStateField("user", {
      id: fx.ownerId,
      name: "Owner",
      color: "#4F46E5",
    });
    await waitForCondition(() => {
      const states = pageAwarenessB
        ? Array.from(pageAwarenessB.getStates().values())
        : [];
      return states.some((state) => {
        if (typeof state !== "object" || state === null) return false;
        const user = (state as { user?: unknown }).user;
        return (
          typeof user === "object" &&
          user !== null &&
          (user as { id?: unknown }).id === fx.ownerId
        );
      });
    });
  });

  it("syncs comment threads live and rejects viewer thread writes", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const editorA = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    const editorB = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.ownerCookie
    );
    const viewer = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.viewerCookie
    );
    await Promise.all([
      waitForSynced(editorA.provider),
      waitForSynced(editorB.provider),
      waitForSynced(viewer.provider),
    ]);

    const storeA = new YjsThreadStore(
      fx.editorId,
      editorA.document.getMap("threads"),
      new DefaultThreadStoreAuth(fx.editorId, "editor")
    );
    const storeB = new YjsThreadStore(
      fx.ownerId,
      editorB.document.getMap("threads"),
      new DefaultThreadStoreAuth(fx.ownerId, "editor")
    );
    const commentBody = (text: string) => [
      {
        id: "block-1",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text, styles: {} }],
        children: [],
      },
    ];

    const thread = await storeA.createThread({
      initialComment: { body: commentBody("First comment") },
    });
    await waitForCondition(() => storeB.getThreads().size === 1);

    await storeB.addComment({
      threadId: thread.id,
      comment: { body: commentBody("Reply") },
    });
    await waitForCondition(
      () => storeA.getThread(thread.id).comments.length === 2
    );

    await storeB.resolveThread({ threadId: thread.id });
    await waitForCondition(() => storeA.getThread(thread.id).resolved);

    const synced = storeA.getThread(thread.id);
    expect(synced.comments.map((comment) => comment.userId)).toEqual([
      fx.editorId,
      fx.ownerId,
    ]);
    expect(synced.resolvedBy).toBe(fx.ownerId);

    // Even a client that bypasses its local auth cannot write thread data as a
    // viewer: the server's readOnly connection rejects the Yjs update.
    const viewerStore = new YjsThreadStore(
      fx.viewerId,
      viewer.document.getMap("threads"),
      new DefaultThreadStoreAuth(fx.viewerId, "editor")
    );
    const viewerThread = await viewerStore.createThread({
      initialComment: { body: commentBody("Viewer attempt") },
    });
    await delay(250);
    expect(storeA.getThreads().size).toBe(1);
    expect(storeA.getThreads().has(viewerThread.id)).toBe(false);
  });

  it("rejects non-members and never persists workspace documents", async () => {
    const fx = await createFixture();
    const loadSpy = vi.fn(async () => null);
    const saveSpy = vi.fn(async () => {});
    const server = await startServer({
      loadDocumentState: loadSpy,
      saveDocumentState: saveSpy,
    });
    const documentName = workspaceDocumentName(fx.workspaceId);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const outsider = connectClient(
        server.url,
        documentName,
        fx.outsiderCookie
      );
      const outsiderFailure = await withTimeout(
        outsider.authFailed,
        5000,
        "workspace outsider auth failure"
      );
      expect(outsiderFailure.reason).toBe("not-a-member");
      expect(outsider.provider.synced).toBe(false);

      const anonymous = connectClient(server.url, documentName);
      const anonymousFailure = await withTimeout(
        anonymous.authFailed,
        5000,
        "workspace anonymous auth failure"
      );
      expect(anonymousFailure.reason).toBe("unauthorized");
      expect(anonymous.provider.synced).toBe(false);

      const workspaceClient = connectClient(
        server.url,
        documentName,
        fx.editorCookie
      );
      await waitForSynced(workspaceClient.provider);

      workspaceClient.document.getText("presence").insert(0, "ephemeral");
      // Wait past the debounce window so a store attempt would have fired.
      await delay(300);

      expect(loadSpy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();
      expect(server.hocuspocus.failedStores.size).toBe(0);
      const unexpectedErrors = errorSpy.mock.calls.filter(
        ([source]) => source !== "[onAuthenticate]"
      );
      expect(unexpectedErrors).toEqual([]);

      const rows = await db
        .select({ pageId: pageDocuments.pageId })
        .from(pageDocuments)
        .where(inArray(pageDocuments.pageId, [fx.pageId, fx.workspaceId]));
      expect(rows).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it.each([
    [
      "member removal",
      "member-removed",
      { code: 4403, reason: "access-changed" },
    ],
    ["role change", "role-changed", { code: 4403, reason: "access-changed" }],
    [
      "workspace deletion",
      "workspace-deleted",
      { code: 4403, reason: "workspace-deleted" },
    ],
    ["page deletion", "page-deleted", { code: 4404, reason: "page-deleted" }],
  ] as const)(
    "revokes a pending cold-document load on %s",
    async (_label, target, expectedClose) => {
      const fx = await createFixture();
      const documentName = pageDocumentName(fx.pageId);
      const loadStarted = deferred<void>();
      const releaseLoad = deferred<void>();
      let loadCalls = 0;
      const server = await startServer({
        loadDocumentState: async () => {
          loadCalls += 1;
          if (loadCalls === 1) {
            loadStarted.resolve();
            await releaseLoad.promise;
          }
          return null;
        },
      });

      let client: TestClient | null = null;
      try {
        client = connectClient(server.url, documentName, fx.editorCookie);
        await withTimeout(
          loadStarted.promise,
          5000,
          "pending cold document load"
        );
        expect(server.hocuspocus.loadingDocuments.has(documentName)).toBe(true);
        expect(client.provider.synced).toBe(false);

        const socketClose = client.waitForInitialSocketClose();
        const caller = await createCaller(fx.ownerCookie);
        await revokePendingTarget(target, caller, fx);

        expect(await socketClose).toEqual(expectedClose);
        client.destroy();
        client = null;

        releaseLoad.resolve();
        await waitForCondition(
          () => !server.hocuspocus.loadingDocuments.has(documentName),
          5000
        );
        await waitForCondition(
          () => !server.hocuspocus.documents.has(documentName),
          5000
        );

        const remainingConnections = Array.from(
          server.hocuspocus.documents.values()
        ).flatMap((document) => document.getConnections());
        expect(
          remainingConnections.filter(
            (connection) => connection.context?.userId === fx.editorId
          )
        ).toEqual([]);
      } finally {
        client?.destroy();
        releaseLoad.resolve();
      }
    }
  );

  it("merges offline edits after reconnect", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const offlineClient = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    const onlineClient = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await Promise.all([
      waitForSynced(offlineClient.provider),
      waitForSynced(onlineClient.provider),
    ]);

    offlineClient.provider.disconnect();
    await waitForCondition(() => !offlineClient.provider.synced);

    offlineClient.document.getText("content").insert(0, "offline ");
    onlineClient.document.getText("content").insert(0, "online ");
    await delay(100);

    offlineClient.provider.connect();
    await waitForCondition(() => offlineClient.provider.synced);

    await waitForCondition(() => {
      const offlineText = offlineClient.document.getText("content").toString();
      const onlineText = onlineClient.document.getText("content").toString();
      return (
        offlineText === onlineText &&
        offlineText.includes("offline") &&
        offlineText.includes("online")
      );
    });
  });

  it("bumps pages.updated_at when content is stored", async () => {
    const fx = await createFixture();
    const server = await startServer();
    const before = await pageUpdatedAt(fx.pageId);

    await delay(20);
    const client = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await waitForSynced(client.provider);
    client.document.getText("content").insert(0, "touch updated_at");

    await waitForCondition(
      async () =>
        decodeContent(await storedState(fx.pageId)) === "touch updated_at"
    );

    const after = await pageUpdatedAt(fx.pageId);
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });

  it("broadcasts tree:changed after tree mutations", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const workspaceClient = connectClient(
      server.url,
      workspaceDocumentName(fx.workspaceId),
      fx.ownerCookie
    );
    await waitForSynced(workspaceClient.provider);

    const caller = await createCaller(fx.ownerCookie);
    const expectTreeChanged = async (mutate: () => Promise<unknown>) => {
      const stateless = waitForEvent(workspaceClient.provider, "stateless");
      await mutate();
      const message = await stateless;
      expect(JSON.parse(message.payload ?? "{}")).toEqual({
        type: "tree:changed",
        workspaceId: fx.workspaceId,
      });
    };

    await expectTreeChanged(() =>
      caller.pages.rename({ pageId: fx.pageId, title: "Renamed" })
    );
    await expectTreeChanged(() =>
      caller.pages.setIcon({ pageId: fx.pageId, icon: "📄" })
    );

    let childId = "";
    await expectTreeChanged(async () => {
      const created = await caller.pages.create({
        workspaceId: fx.workspaceId,
        title: "Child page",
      });
      childId = created.id;
    });
    await expectTreeChanged(() =>
      caller.pages.move({
        pageId: childId,
        parentId: null,
        afterId: fx.pageId,
      })
    );
    await expectTreeChanged(() => caller.pages.delete({ pageId: childId }));
    await expectTreeChanged(() => caller.pages.restore({ pageId: childId }));

    let extraMessages = 0;
    const onStateless = () => {
      extraMessages += 1;
    };
    workspaceClient.provider.on("stateless", onStateless);
    await caller.pages.restore({ pageId: childId });
    await delay(100);
    workspaceClient.provider.off("stateless", onStateless);
    expect(extraMessages).toBe(0);
  });
});
