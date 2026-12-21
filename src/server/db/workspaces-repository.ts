import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Database, DbExecutor } from "./index";
import { user, workspaceMembers, workspaces } from "./schema";

export function generateInviteCode(): string {
  return randomBytes(6).toString("base64url");
}

export async function listWorkspacesForUser(db: DbExecutor, userId: string) {
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      role: workspaceMembers.role,
      createdAt: workspaces.createdAt,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(desc(workspaces.createdAt));
}

export async function createWorkspace(
  db: Database,
  input: { name: string; userId: string; inviteCode: string }
) {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workspaces)
      .values({
        name: input.name,
        inviteCode: input.inviteCode,
        createdBy: input.userId,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create workspace");
    }

    await tx.insert(workspaceMembers).values({
      workspaceId: created.id,
      userId: input.userId,
      role: "owner",
    });

    return created;
  });
}

export async function getMembership(
  db: DbExecutor,
  workspaceId: string,
  userId: string
) {
  const [membership] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId)
      )
    );
  return membership ?? null;
}

export async function getWorkspace(db: DbExecutor, workspaceId: string) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return workspace ?? null;
}

export async function listMembers(db: DbExecutor, workspaceId: string) {
  return db
    .select({
      userId: user.id,
      name: user.name,
      image: user.image,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(workspaceMembers.userId, user.id))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(workspaceMembers.joinedAt);
}

/** Resolve display info for workspace members by id; outsiders are omitted. */
export async function getMembersByIds(
  db: DbExecutor,
  workspaceId: string,
  userIds: string[]
) {
  if (userIds.length === 0) return [];
  return db
    .select({
      userId: user.id,
      name: user.name,
      image: user.image,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(workspaceMembers.userId, user.id))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(user.id, userIds)
      )
    );
}

export async function findWorkspaceByInviteCode(
  db: DbExecutor,
  inviteCode: string
) {
  const [workspace] = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.inviteCode, inviteCode));
  return workspace ?? null;
}

export async function addMemberAsEditor(
  db: DbExecutor,
  workspaceId: string,
  userId: string
) {
  await db
    .insert(workspaceMembers)
    .values({ workspaceId, userId, role: "editor" })
    .onConflictDoNothing();
}

export async function regenerateInviteCode(
  db: DbExecutor,
  workspaceId: string,
  inviteCode: string
) {
  const [updated] = await db
    .update(workspaces)
    .set({ inviteCode })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id, inviteCode: workspaces.inviteCode });
  return updated ?? null;
}

export async function deleteWorkspace(db: DbExecutor, workspaceId: string) {
  await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
}
