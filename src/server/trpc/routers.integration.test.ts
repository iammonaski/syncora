import { createHmac, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getEnv } from "@/env";
import { getDb } from "@/server/db";
import {
  loadPageDocumentState,
  savePageDocumentState,
} from "@/server/db/page-documents-repository";
import {
  pageDocuments,
  pages,
  session,
  user,
  workspaceMembers,
  workspaces,
} from "@/server/db/schema";
import { appRouter } from "@/server/trpc";
import { createTRPCContext } from "@/server/trpc/trpc";

const db = getDb();

interface Fixture {
  ownerId: string;
  editorId: string;
  viewerId: string;
  outsiderId: string;
  workspaceId: string;
  inviteCode: string;
  ownerCookie: string;
  editorCookie: string;
  viewerCookie: string;
  outsiderCookie: string;
}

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

async function createCaller(cookie: string) {
  const ctx = await createTRPCContext({
    headers: new Headers({ cookie }),
  });
  return appRouter.createCaller(ctx);
}

/** Drizzle wraps pg errors; assert on the whole cause chain. */
async function expectRoleCheckViolation(run: () => Promise<unknown>) {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeDefined();
  const messages: string[] = [];
  let current: unknown = caught;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  expect(messages.join(" ")).toMatch(
    /workspace_members_role_check|check constraint/i
  );
}

async function createFixture(): Promise<Fixture> {
  const ownerId = await createUser("Owner");
  const editorId = await createUser("Editor");
  const viewerId = await createUser("Viewer");
  const outsiderId = await createUser("Outsider");

  const inviteCode = `inv-${randomUUID()}`;
  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: "Test workspace",
      inviteCode,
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

  return {
    ownerId,
    editorId,
    viewerId,
    outsiderId,
    workspaceId: workspace.id,
    inviteCode,
    ownerCookie: await createSessionCookie(ownerId),
    editorCookie: await createSessionCookie(editorId),
    viewerCookie: await createSessionCookie(viewerId),
    outsiderCookie: await createSessionCookie(outsiderId),
  };
}

afterEach(async () => {
  if (createdWorkspaceIds.length > 0) {
    await db
      .delete(workspaces)
      .where(inArray(workspaces.id, createdWorkspaceIds.splice(0)));
  }
  if (createdUserIds.length > 0) {
    await db.delete(user).where(inArray(user.id, createdUserIds.splice(0)));
  }
});

afterAll(() => {
  const globalWithCollab = globalThis as unknown as {
    syncoraHocuspocus?: unknown;
  };
  delete globalWithCollab.syncoraHocuspocus;
});

describe("tRPC authorization and transactions (Postgres integration)", () => {
  it("only exposes the invite code to workspace owners", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);
    const outsider = await createCaller(fx.outsiderCookie);

    const ownerView = await owner.workspaces.get({
      workspaceId: fx.workspaceId,
    });
    expect(ownerView.inviteCode).toBe(fx.inviteCode);
    expect(ownerView.role).toBe("owner");

    const editorView = await editor.workspaces.get({
      workspaceId: fx.workspaceId,
    });
    expect(editorView.inviteCode).toBeNull();

    const viewerView = await viewer.workspaces.get({
      workspaceId: fx.workspaceId,
    });
    expect(viewerView.inviteCode).toBeNull();

    await expect(
      outsider.workspaces.get({ workspaceId: fx.workspaceId })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const joined = await outsider.workspaces.join({
      inviteCode: fx.inviteCode,
    });
    expect(joined).toMatchObject({
      workspaceId: fx.workspaceId,
      workspaceName: "Test workspace",
      alreadyMember: false,
    });

    const joinedView = await outsider.workspaces.get({
      workspaceId: fx.workspaceId,
    });
    expect(joinedView.role).toBe("editor");
    expect(joinedView.inviteCode).toBeNull();

    await expect(
      editor.workspaces.regenerateInvite({ workspaceId: fx.workspaceId })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const created = await owner.workspaces.create({ name: "Another one" });
    createdWorkspaceIds.push(created.id);
    expect(created.inviteCode.length).toBeGreaterThan(0);
  });

  it("validates page titles, positions on restore and cascade deletes", async () => {
    const fx = await createFixture();
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);

    const a = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "A",
    });
    const b = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "B",
    });
    expect(a.position < b.position).toBe(true);

    await expect(
      viewer.pages.create({ workspaceId: fx.workspaceId, title: "Nope" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      editor.pages.create({ workspaceId: fx.workspaceId, title: "   " })
    ).rejects.toThrow();
    await expect(
      editor.pages.rename({ pageId: b.id, title: "   " })
    ).rejects.toThrow();

    const deleted = await editor.pages.delete({ pageId: a.id });
    expect(deleted.deletedIds).toEqual([a.id]);

    const c = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "C",
    });
    expect(b.position < c.position).toBe(true);

    await editor.pages.restore({ pageId: a.id });
    const list = await editor.pages.list({ workspaceId: fx.workspaceId });
    expect(list.map((page) => page.id)).toEqual([b.id, c.id, a.id]);
    const positions = list.map((page) => page.position);
    expect(positions).toEqual([...positions].sort());
    expect(new Set(positions).size).toBe(positions.length);

    await expect(
      viewer.pages.move({ pageId: b.id, parentId: null, afterId: null })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(viewer.pages.delete({ pageId: b.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const parent = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "Parent",
    });
    const child = await editor.pages.create({
      workspaceId: fx.workspaceId,
      parentId: parent.id,
      title: "Child",
    });
    const cascade = await editor.pages.delete({ pageId: parent.id });
    expect(cascade.deletedIds).toEqual([parent.id, child.id]);

    await expect(
      editor.pages.restore({ pageId: child.id })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      viewer.pages.restore({ pageId: child.id })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await editor.pages.restore({ pageId: parent.id });
    await editor.pages.restore({ pageId: child.id });

    await expect(
      editor.pages.move({
        pageId: parent.id,
        parentId: child.id,
        afterId: null,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("keeps at least one owner under concurrent role changes", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);

    await expect(
      owner.workspaces.changeMemberRole({
        workspaceId: fx.workspaceId,
        userId: fx.ownerId,
        role: "editor",
      })
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "A workspace needs at least one owner",
    });
    await expect(
      owner.workspaces.removeMember({
        workspaceId: fx.workspaceId,
        userId: fx.ownerId,
      })
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "A workspace needs at least one owner",
    });

    await owner.workspaces.changeMemberRole({
      workspaceId: fx.workspaceId,
      userId: fx.editorId,
      role: "owner",
    });

    const editor = await createCaller(fx.editorCookie);
    const results = await Promise.allSettled([
      owner.workspaces.changeMemberRole({
        workspaceId: fx.workspaceId,
        userId: fx.editorId,
        role: "editor",
      }),
      editor.workspaces.changeMemberRole({
        workspaceId: fx.workspaceId,
        userId: fx.ownerId,
        role: "editor",
      }),
    ]);

    expect(
      results.filter((result) => result.status === "fulfilled")
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === "rejected")
    ).toHaveLength(1);

    const viewer = await createCaller(fx.viewerCookie);
    const members = await viewer.workspaces.listMembers({
      workspaceId: fx.workspaceId,
    });
    expect(members.filter((member) => member.role === "owner")).toHaveLength(1);
  });

  it("keeps at least one owner under a concurrent remove-vs-change race", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const editor = await createCaller(fx.editorCookie);

    await owner.workspaces.changeMemberRole({
      workspaceId: fx.workspaceId,
      userId: fx.editorId,
      role: "owner",
    });

    // Each owner acts on the other; both succeeding would leave zero owners.
    const results = await Promise.allSettled([
      owner.workspaces.removeMember({
        workspaceId: fx.workspaceId,
        userId: fx.editorId,
      }),
      editor.workspaces.changeMemberRole({
        workspaceId: fx.workspaceId,
        userId: fx.ownerId,
        role: "editor",
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ code: "FORBIDDEN" });

    const viewer = await createCaller(fx.viewerCookie);
    const members = await viewer.workspaces.listMembers({
      workspaceId: fx.workspaceId,
    });
    expect(members.filter((member) => member.role === "owner")).toHaveLength(1);
  });

  it("forbids editors and viewers from managing members or deleting workspaces", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);

    for (const caller of [editor, viewer]) {
      await expect(
        caller.workspaces.changeMemberRole({
          workspaceId: fx.workspaceId,
          userId: fx.viewerId,
          role: "editor",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.workspaces.removeMember({
          workspaceId: fx.workspaceId,
          userId: fx.viewerId,
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.workspaces.delete({ workspaceId: fx.workspaceId })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }

    const view = await owner.workspaces.get({ workspaceId: fx.workspaceId });
    expect(view.role).toBe("owner");
    const members = await owner.workspaces.listMembers({
      workspaceId: fx.workspaceId,
    });
    expect(members.find((member) => member.userId === fx.viewerId)?.role).toBe(
      "viewer"
    );
    expect(members.find((member) => member.userId === fx.editorId)?.role).toBe(
      "editor"
    );
  });

  it("resolves only workspace members for comment authors", async () => {
    const fx = await createFixture();
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);
    const outsider = await createCaller(fx.outsiderCookie);

    const resolved = await editor.workspaces.resolveMembers({
      workspaceId: fx.workspaceId,
      userIds: [fx.ownerId, fx.viewerId, fx.outsiderId],
    });
    expect(resolved).toHaveLength(2);
    expect(resolved.map((member) => member.userId).sort()).toEqual(
      [fx.ownerId, fx.viewerId].sort()
    );
    expect(resolved.find((member) => member.userId === fx.ownerId)?.name).toBe(
      "Owner"
    );

    const viewerResolved = await viewer.workspaces.resolveMembers({
      workspaceId: fx.workspaceId,
      userIds: [fx.editorId],
    });
    expect(viewerResolved).toEqual([
      expect.objectContaining({ userId: fx.editorId, name: "Editor" }),
    ]);

    await expect(
      outsider.workspaces.resolveMembers({
        workspaceId: fx.workspaceId,
        userIds: [fx.ownerId],
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("never exposes invite codes in workspaces.list", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);
    const outsider = await createCaller(fx.outsiderCookie);

    for (const caller of [owner, editor, viewer]) {
      const rows = await caller.workspaces.list();
      const row = rows.find((entry) => entry.id === fx.workspaceId);
      expect(row).toBeDefined();
      expect(row).not.toHaveProperty("inviteCode");
      expect(JSON.stringify(row)).not.toContain(fx.inviteCode);
    }

    const outsiderRows = await outsider.workspaces.list();
    expect(
      outsiderRows.find((entry) => entry.id === fx.workspaceId)
    ).toBeUndefined();
  });

  it("invalidates rotated invite codes and treats repeat joins as already members", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const outsider = await createCaller(fx.outsiderCookie);

    await expect(
      outsider.workspaces.join({ inviteCode: "not-a-real-code" })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Invite link is invalid or expired",
    });

    const rotated = await owner.workspaces.regenerateInvite({
      workspaceId: fx.workspaceId,
    });
    expect(rotated.inviteCode).not.toBe(fx.inviteCode);

    await expect(
      outsider.workspaces.join({ inviteCode: fx.inviteCode })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Invite link is invalid or expired",
    });

    const joined = await outsider.workspaces.join({
      inviteCode: rotated.inviteCode,
    });
    expect(joined).toEqual({
      workspaceId: fx.workspaceId,
      workspaceName: "Test workspace",
      alreadyMember: false,
    });

    const again = await outsider.workspaces.join({
      inviteCode: rotated.inviteCode,
    });
    expect(again).toEqual({
      workspaceId: fx.workspaceId,
      workspaceName: "Test workspace",
      alreadyMember: true,
    });

    // Joining after the workspace is gone is a clean NOT_FOUND, not an FK error.
    await owner.workspaces.delete({ workspaceId: fx.workspaceId });
    await expect(
      outsider.workspaces.join({ inviteCode: rotated.inviteCode })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Invite link is invalid or expired",
    });
  });

  it("treats restore as an idempotent no-op for live pages and repeat restores", async () => {
    const fx = await createFixture();
    const editor = await createCaller(fx.editorCookie);

    const a = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "A",
    });
    const b = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "B",
    });
    const c = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "C",
    });

    // Restoring a live page must not move it to the end.
    const liveRestore = await editor.pages.restore({ pageId: a.id });
    expect(liveRestore).toEqual({ id: a.id, deletedAt: null });
    let list = await editor.pages.list({ workspaceId: fx.workspaceId });
    expect(list.map((page) => page.id)).toEqual([a.id, b.id, c.id]);
    expect(list.find((page) => page.id === a.id)?.position).toBe(a.position);

    await editor.pages.delete({ pageId: a.id });
    await editor.pages.restore({ pageId: a.id });
    list = await editor.pages.list({ workspaceId: fx.workspaceId });
    expect(list.map((page) => page.id)).toEqual([b.id, c.id, a.id]);
    const restoredPosition = list.find((page) => page.id === a.id)?.position;
    expect(restoredPosition).toBeDefined();

    // A second restore is a no-op and keeps the position from the first.
    await expect(editor.pages.restore({ pageId: a.id })).resolves.toEqual({
      id: a.id,
      deletedAt: null,
    });
    list = await editor.pages.list({ workspaceId: fx.workspaceId });
    expect(list.map((page) => page.id)).toEqual([b.id, c.id, a.id]);
    expect(list.find((page) => page.id === a.id)?.position).toBe(
      restoredPosition
    );
  });

  it("locks rename and setIcon against soft-deleted pages", async () => {
    const fx = await createFixture();
    const editor = await createCaller(fx.editorCookie);
    const viewer = await createCaller(fx.viewerCookie);

    const page = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "Original",
    });

    await expect(
      viewer.pages.rename({ pageId: page.id, title: "Viewer edit" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      viewer.pages.setIcon({ pageId: page.id, icon: "x" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(
      await editor.pages.rename({ pageId: page.id, title: "Renamed" })
    ).toEqual({ id: page.id, title: "Renamed" });
    expect(await editor.pages.setIcon({ pageId: page.id, icon: "📄" })).toEqual(
      { id: page.id, icon: "📄" }
    );

    await editor.pages.delete({ pageId: page.id });

    await expect(
      editor.pages.rename({ pageId: page.id, title: "After delete" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      editor.pages.setIcon({ pageId: page.id, icon: "🗑️" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const [row] = await db
      .select({ title: pages.title, icon: pages.icon })
      .from(pages)
      .where(eq(pages.id, page.id));
    expect(row).toEqual({ title: "Renamed", icon: "📄" });
  });

  it("persists page document state and no-ops cleanly when the page is gone", async () => {
    const fx = await createFixture();
    const owner = await createCaller(fx.ownerCookie);
    const editor = await createCaller(fx.editorCookie);

    const page = await editor.pages.create({
      workspaceId: fx.workspaceId,
      title: "Doc",
    });
    const first = new Uint8Array([1, 2, 3, 4]);
    const second = new Uint8Array([5, 6, 7]);

    await savePageDocumentState(db, page.id, first);
    expect(await loadPageDocumentState(db, page.id)).toEqual(first);

    await db
      .update(pages)
      .set({ updatedAt: new Date(0) })
      .where(eq(pages.id, page.id));
    await savePageDocumentState(db, page.id, second);
    expect(await loadPageDocumentState(db, page.id)).toEqual(second);

    const [savedPage] = await db
      .select({ updatedAt: pages.updatedAt })
      .from(pages)
      .where(eq(pages.id, page.id));
    expect(savedPage?.updatedAt.getTime()).toBeGreaterThan(0);

    // A pending store after workspace deletion must no-op, not raise an FK error.
    await owner.workspaces.delete({ workspaceId: fx.workspaceId });
    await expect(
      savePageDocumentState(db, page.id, first)
    ).resolves.toBeUndefined();
    expect(await loadPageDocumentState(db, page.id)).toBeNull();
    const remaining = await db
      .select({ pageId: pageDocuments.pageId })
      .from(pageDocuments)
      .where(eq(pageDocuments.pageId, page.id));
    expect(remaining).toHaveLength(0);
  });

  it("rejects invalid roles at the database check constraint", async () => {
    const fx = await createFixture();

    await expectRoleCheckViolation(() =>
      db.execute(
        sql`insert into workspace_members (workspace_id, user_id, role)
            values (${fx.workspaceId}, ${fx.outsiderId}, ${"admin"})`
      )
    );

    const afterInsert = await db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, fx.workspaceId),
          eq(workspaceMembers.userId, fx.outsiderId)
        )
      );
    expect(afterInsert).toHaveLength(0);

    await db.insert(workspaceMembers).values({
      workspaceId: fx.workspaceId,
      userId: fx.outsiderId,
      role: "viewer",
    });

    await expectRoleCheckViolation(() =>
      db.execute(
        sql`update workspace_members set role = ${"superuser"}
            where workspace_id = ${fx.workspaceId} and user_id = ${fx.outsiderId}`
      )
    );

    const afterUpdate = await db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, fx.workspaceId),
          eq(workspaceMembers.userId, fx.outsiderId)
        )
      );
    expect(afterUpdate).toEqual([{ role: "viewer" }]);
  });
});
