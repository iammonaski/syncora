import { and, eq } from "drizzle-orm";
import type { DbExecutor } from "./index";
import { workspaceMembers } from "./schema";
import type { WorkspaceRoleValue } from "@/shared/schemas";

export async function countOwners(db: DbExecutor, workspaceId: string) {
  const owners = await db
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.role, "owner")
      )
    );
  return owners.length;
}

export async function updateMemberRole(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
  role: WorkspaceRoleValue
) {
  const [updated] = await db
    .update(workspaceMembers)
    .set({ role })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId)
      )
    )
    .returning({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    });
  return updated ?? null;
}

export async function removeMember(
  db: DbExecutor,
  workspaceId: string,
  userId: string
) {
  await db
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId)
      )
    );
}
