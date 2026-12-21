import { TRPCError } from "@trpc/server";
import type { WorkspaceRoleValue } from "@/shared/schemas";
import type { DbExecutor } from "@/server/db";
import { withWorkspaceLock } from "@/server/db/transaction";
import {
  addMemberAsEditor,
  createWorkspace,
  deleteWorkspace,
  findWorkspaceByInviteCode,
  generateInviteCode,
  getMembersByIds,
  getMembership,
  getWorkspace,
  listMembers,
  listWorkspacesForUser,
  regenerateInviteCode,
} from "@/server/db/workspaces-repository";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import {
  changeMemberRoleSchema,
  createWorkspaceSchema,
  getWorkspaceSchema,
  joinWorkspaceSchema,
  listMembersSchema,
  regenerateInviteSchema,
  removeMemberSchema,
  resolveMembersSchema,
} from "@/shared/schemas";
import { can } from "@/domain/permissions";
import {
  countOwners,
  removeMember as removeMemberRow,
  updateMemberRole,
} from "@/server/db/members-repository";
import {
  closeUserConnections,
  closeWorkspaceConnections,
  getHocuspocus,
} from "@/server/collab";

async function requireMembership(
  db: DbExecutor,
  workspaceId: string,
  userId: string
): Promise<WorkspaceRoleValue> {
  const membership = await getMembership(db, workspaceId, userId);
  if (!membership) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You are not a member of this workspace",
    });
  }
  return membership.role;
}

function invalidInviteError(): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "Invite link is invalid or expired",
  });
}

export const workspacesRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const rows = await listWorkspacesForUser(ctx.db, ctx.user.id);
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  }),

  create: protectedProcedure
    .input(createWorkspaceSchema)
    .mutation(async ({ ctx, input }) => {
      const created = await createWorkspace(ctx.db, {
        name: input.name,
        userId: ctx.user.id,
        inviteCode: generateInviteCode(),
      });
      return {
        id: created.id,
        name: created.name,
        inviteCode: created.inviteCode,
        createdAt: created.createdAt.toISOString(),
      };
    }),

  get: protectedProcedure
    .input(getWorkspaceSchema)
    .query(async ({ ctx, input }) => {
      const role = await requireMembership(
        ctx.db,
        input.workspaceId,
        ctx.user.id
      );
      const workspace = await getWorkspace(ctx.db, input.workspaceId);
      if (!workspace) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Workspace not found",
        });
      }
      const members = await listMembers(ctx.db, input.workspaceId);
      return {
        id: workspace.id,
        name: workspace.name,
        inviteCode: role === "owner" ? workspace.inviteCode : null,
        role,
        createdAt: workspace.createdAt.toISOString(),
        members: members.map((member) => ({
          ...member,
          joinedAt: member.joinedAt.toISOString(),
        })),
      };
    }),

  join: protectedProcedure
    .input(joinWorkspaceSchema)
    .mutation(async ({ ctx, input }) => {
      const found = await findWorkspaceByInviteCode(ctx.db, input.inviteCode);
      if (!found) {
        throw invalidInviteError();
      }

      return withWorkspaceLock(ctx.db, found.id, async (tx) => {
        // Re-read under the workspace lock so a concurrent invite rotation or
        // workspace deletion cannot leave a stale code valid or hit the FK.
        const workspace = await getWorkspace(tx, found.id);
        if (!workspace || workspace.inviteCode !== input.inviteCode) {
          throw invalidInviteError();
        }

        const existing = await getMembership(tx, workspace.id, ctx.user.id);
        if (!existing) {
          await addMemberAsEditor(tx, workspace.id, ctx.user.id);
        }

        return {
          workspaceId: workspace.id,
          workspaceName: workspace.name,
          alreadyMember: Boolean(existing),
        };
      });
    }),

  regenerateInvite: protectedProcedure
    .input(regenerateInviteSchema)
    .mutation(async ({ ctx, input }) => {
      const inviteCode = await withWorkspaceLock(
        ctx.db,
        input.workspaceId,
        async (tx) => {
          const role = await requireMembership(
            tx,
            input.workspaceId,
            ctx.user.id
          );
          if (!can(role, "members:manage")) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Only the workspace owner can manage invites",
            });
          }
          const updated = await regenerateInviteCode(
            tx,
            input.workspaceId,
            generateInviteCode()
          );
          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Workspace not found",
            });
          }
          return updated.inviteCode;
        }
      );
      return { inviteCode };
    }),

  listMembers: protectedProcedure
    .input(listMembersSchema)
    .query(async ({ ctx, input }) => {
      await requireMembership(ctx.db, input.workspaceId, ctx.user.id);
      const members = await listMembers(ctx.db, input.workspaceId);
      return members.map((member) => ({
        ...member,
        joinedAt: member.joinedAt.toISOString(),
      }));
    }),

  resolveMembers: protectedProcedure
    .input(resolveMembersSchema)
    .query(async ({ ctx, input }) => {
      await requireMembership(ctx.db, input.workspaceId, ctx.user.id);
      return getMembersByIds(ctx.db, input.workspaceId, input.userIds);
    }),

  changeMemberRole: protectedProcedure
    .input(changeMemberRoleSchema)
    .mutation(async ({ ctx, input }) => {
      const updated = await withWorkspaceLock(
        ctx.db,
        input.workspaceId,
        async (tx) => {
          const actorRole = await requireMembership(
            tx,
            input.workspaceId,
            ctx.user.id
          );
          if (!can(actorRole, "members:manage")) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Only the workspace owner can change roles",
            });
          }

          const target = await getMembership(
            tx,
            input.workspaceId,
            input.userId
          );
          if (!target) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Member not found",
            });
          }

          if (target.role === "owner" && input.role !== "owner") {
            const owners = await countOwners(tx, input.workspaceId);
            if (owners <= 1) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "A workspace needs at least one owner",
              });
            }
          }

          const updated = await updateMemberRole(
            tx,
            input.workspaceId,
            input.userId,
            input.role
          );
          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Member not found",
            });
          }
          return updated;
        }
      );

      closeUserConnections(input.workspaceId, input.userId, getHocuspocus());
      return updated;
    }),

  removeMember: protectedProcedure
    .input(removeMemberSchema)
    .mutation(async ({ ctx, input }) => {
      await withWorkspaceLock(ctx.db, input.workspaceId, async (tx) => {
        const actorRole = await requireMembership(
          tx,
          input.workspaceId,
          ctx.user.id
        );
        if (!can(actorRole, "members:manage")) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only the workspace owner can remove members",
          });
        }

        const target = await getMembership(tx, input.workspaceId, input.userId);
        if (!target) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Member not found",
          });
        }
        if (target.role === "owner") {
          const owners = await countOwners(tx, input.workspaceId);
          if (owners <= 1) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "A workspace needs at least one owner",
            });
          }
        }

        await removeMemberRow(tx, input.workspaceId, input.userId);
      });

      closeUserConnections(input.workspaceId, input.userId, getHocuspocus());
      return { removed: true };
    }),

  delete: protectedProcedure
    .input(getWorkspaceSchema)
    .mutation(async ({ ctx, input }) => {
      await withWorkspaceLock(ctx.db, input.workspaceId, async (tx) => {
        const role = await requireMembership(
          tx,
          input.workspaceId,
          ctx.user.id
        );
        if (!can(role, "workspace:delete")) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only the workspace owner can delete the workspace",
          });
        }
        await deleteWorkspace(tx, input.workspaceId);
      });

      closeWorkspaceConnections(input.workspaceId, getHocuspocus());
      return { deleted: true };
    }),
});
