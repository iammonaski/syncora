import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Hocuspocus } from "@hocuspocus/server";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { inArray, eq } from "drizzle-orm";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { afterAll, afterEach, describe, expect, it } from "vitest";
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

interface TestClient {
  document: Y.Doc;
  provider: HocuspocusProvider;
  authFailed: Promise<{ reason?: string }>;
  destroy: () => void;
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

async function startServer(): Promise<TestServer> {
  const hocuspocus = createHocuspocus({ debounce: 50, maxDebounce: 150 });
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

function webSocketWithCookie(cookie: string | undefined): unknown {
  return class CookieWebSocket extends WebSocket {
    constructor(address: string | URL, protocols?: string | string[]) {
      super(address, protocols, cookie ? { headers: { cookie } } : undefined);
    }
  };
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
  const provider = new HocuspocusProvider({
    url: serverUrl,
    name,
    document,
    WebSocketPolyfill: webSocketWithCookie(cookie),
    onAuthenticationFailed: (data) => resolveAuthFailed(data),
  });

  const destroy = () => {
    provider.destroy();
    document.destroy();
  };
  cleanupFns.push(destroy);
  return { document, provider, authFailed, destroy };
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
  timeoutMs = 5000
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function storedState(pageId: string): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ state: pageDocuments.state })
    .from(pageDocuments)
    .where(eq(pageDocuments.pageId, pageId));
  return row ? new Uint8Array(row.state) : null;
}

async function createCaller(cookie: string) {
  const ctx = await createTRPCContext({
    headers: new Headers({ cookie }),
  });
  return appRouter.createCaller(ctx);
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

  it("rejects non-members and deleted pages", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const outsider = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.outsiderCookie
    );
    await outsider.authFailed;
    expect(outsider.provider.synced).toBe(false);

    const editor = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.ownerCookie
    );
    await waitForSynced(editor.provider);

    await db
      .update(pages)
      .set({ deletedAt: new Date() })
      .where(eq(pages.id, fx.pageId));

    const deletedPageClient = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await deletedPageClient.authFailed;
    expect(deletedPageClient.provider.synced).toBe(false);
  });

  it("closes open connections when a member is removed", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const editor = connectClient(
      server.url,
      pageDocumentName(fx.pageId),
      fx.editorCookie
    );
    await waitForSynced(editor.provider);

    const caller = await createCaller(fx.ownerCookie);
    await caller.workspaces.removeMember({
      workspaceId: fx.workspaceId,
      userId: fx.editorId,
    });

    await waitForCondition(() => !editor.provider.synced);
  });

  it("never persists workspace documents", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const workspaceClient = connectClient(
      server.url,
      workspaceDocumentName(fx.workspaceId),
      fx.editorCookie
    );
    await waitForSynced(workspaceClient.provider);

    workspaceClient.document.getText("presence").insert(0, "ephemeral");
    await delay(250);

    const rows = await db
      .select({ pageId: pageDocuments.pageId })
      .from(pageDocuments)
      .where(inArray(pageDocuments.pageId, [fx.pageId, fx.workspaceId]));
    expect(rows).toEqual([]);
  });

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

  it("broadcasts tree:changed after a tree mutation", async () => {
    const fx = await createFixture();
    const server = await startServer();

    const workspaceClient = connectClient(
      server.url,
      workspaceDocumentName(fx.workspaceId),
      fx.ownerCookie
    );
    await waitForSynced(workspaceClient.provider);

    const stateless = waitForEvent(workspaceClient.provider, "stateless");
    const caller = await createCaller(fx.ownerCookie);
    await caller.pages.rename({ pageId: fx.pageId, title: "Renamed" });

    const message = await stateless;
    expect(JSON.parse(message.payload ?? "{}")).toEqual({
      type: "tree:changed",
      workspaceId: fx.workspaceId,
    });
  });
});
