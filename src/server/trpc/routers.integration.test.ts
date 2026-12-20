import { createHmac, randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getEnv } from "@/env";
import { getDb } from "@/server/db";
import {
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
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      owner.workspaces.removeMember({
        workspaceId: fx.workspaceId,
        userId: fx.ownerId,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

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
});
