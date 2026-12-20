import { TRPCError } from "@trpc/server";
import type { DbExecutor } from "@/server/db";
import { withWorkspaceLock } from "@/server/db/transaction";
import {
  getPage,
  insertPage,
  listAllPagesForWorkspace,
  listPagesForWorkspace,
  listSiblingPositions,
  restorePage,
  softDeletePages,
  updatePageIcon,
  updatePageParent,
  updatePageTitle,
  type PageRow,
} from "@/server/db/pages-repository";
import { getMembership } from "@/server/db/workspaces-repository";
import { can, type Permission } from "@/domain/permissions";
import { generateKeyBetween } from "@/domain/ordering";
import {
  getBreadcrumbs,
  getDescendantIds,
  wouldCreateCycle,
  type TreePage,
} from "@/domain/tree";
import type { WorkspaceRoleValue } from "@/shared/schemas";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import {
  closePageConnections,
  getHocuspocus,
  notifyTreeChanged,
} from "@/server/collab";
import {
  createPageSchema,
  deletePageSchema,
  listPagesSchema,
  movePageSchema,
  renamePageSchema,
  restorePageSchema,
  setPageIconSchema,
} from "@/shared/schemas";

async function requirePermission(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
  permission: Permission
): Promise<WorkspaceRoleValue> {
  const membership = await getMembership(db, workspaceId, userId);
  if (!membership) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You are not a member of this workspace",
    });
  }
  if (!can(membership.role, permission)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have permission to do that",
    });
  }
  return membership.role;
}

async function requirePageAccess(
  db: DbExecutor,
  pageId: string,
  userId: string,
  permission: Permission
) {
  const page = await getPage(db, pageId);
  if (!page || page.deletedAt !== null) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
  }
  const role = await requirePermission(
    db,
    page.workspaceId,
    userId,
    permission
  );
  return { page, role };
}

function toTreePages(rows: PageRow[]): TreePage[] {
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    position: row.position,
    title: row.title,
    icon: row.icon,
  }));
}

export const pagesRouter = createTRPCRouter({
  list: protectedProcedure
    .input(listPagesSchema)
    .query(async ({ ctx, input }) => {
      await requirePermission(
        ctx.db,
        input.workspaceId,
        ctx.user.id,
        "pages:read"
      );
      const rows = await listPagesForWorkspace(ctx.db, input.workspaceId);
      return rows.map((page) => ({
        id: page.id,
        workspaceId: page.workspaceId,
        parentId: page.parentId,
        title: page.title,
        icon: page.icon,
        position: page.position,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
      }));
    }),

  get: protectedProcedure
    .input(renamePageSchema.pick({ pageId: true }))
    .query(async ({ ctx, input }) => {
      const { page, role } = await requirePageAccess(
        ctx.db,
        input.pageId,
        ctx.user.id,
        "pages:read"
      );
      const all = await listPagesForWorkspace(ctx.db, page.workspaceId);
      const breadcrumbs = getBreadcrumbs(
        all.map((row) => ({
          id: row.id,
          parentId: row.parentId,
          position: row.position,
          title: row.title,
          icon: row.icon,
        })),
        page.id
      );
      return {
        id: page.id,
        workspaceId: page.workspaceId,
        parentId: page.parentId,
        title: page.title,
        icon: page.icon,
        position: page.position,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
        role,
        breadcrumbs: breadcrumbs.map((crumb) => ({
          id: crumb.id,
          title: crumb.title,
          icon: crumb.icon,
        })),
      };
    }),

  create: protectedProcedure
    .input(createPageSchema)
    .mutation(async ({ ctx, input }) => {
      const created = await withWorkspaceLock(
        ctx.db,
        input.workspaceId,
        async (tx) => {
          await requirePermission(
            tx,
            input.workspaceId,
            ctx.user.id,
            "pages:write"
          );
          const parentId = input.parentId ?? null;
          if (parentId !== null) {
            const parent = await getPage(tx, parentId);
            if (
              !parent ||
              parent.deletedAt !== null ||
              parent.workspaceId !== input.workspaceId
            ) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "Parent page not found in this workspace",
              });
            }
          }

          const siblings = await listSiblingPositions(
            tx,
            input.workspaceId,
            parentId
          );
          const last =
            siblings.length > 0 ? siblings[siblings.length - 1]! : null;
          const position = generateKeyBetween(last?.position ?? null, null);

          const inserted = await insertPage(tx, {
            workspaceId: input.workspaceId,
            parentId,
            title: input.title,
            icon: null,
            position,
            createdBy: ctx.user.id,
          });
          if (!inserted) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "Failed to create page",
            });
          }
          return inserted;
        }
      );

      notifyTreeChanged(input.workspaceId, getHocuspocus());
      return {
        id: created.id,
        workspaceId: created.workspaceId,
        parentId: created.parentId,
        title: created.title,
        icon: created.icon,
        position: created.position,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    }),

  rename: protectedProcedure
    .input(renamePageSchema)
    .mutation(async ({ ctx, input }) => {
      const initial = await getPage(ctx.db, input.pageId);
      if (!initial) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
      }
      const workspaceId = initial.workspaceId;

      const updated = await withWorkspaceLock(
        ctx.db,
        workspaceId,
        async (tx) => {
          const page = await getPage(tx, input.pageId);
          if (
            !page ||
            page.deletedAt !== null ||
            page.workspaceId !== workspaceId
          ) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          await requirePermission(tx, workspaceId, ctx.user.id, "pages:write");

          const updated = await updatePageTitle(tx, input.pageId, input.title);
          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          return updated;
        }
      );

      notifyTreeChanged(workspaceId, getHocuspocus());
      return { id: updated.id, title: updated.title };
    }),

  setIcon: protectedProcedure
    .input(setPageIconSchema)
    .mutation(async ({ ctx, input }) => {
      const initial = await getPage(ctx.db, input.pageId);
      if (!initial) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
      }
      const workspaceId = initial.workspaceId;

      const updated = await withWorkspaceLock(
        ctx.db,
        workspaceId,
        async (tx) => {
          const page = await getPage(tx, input.pageId);
          if (
            !page ||
            page.deletedAt !== null ||
            page.workspaceId !== workspaceId
          ) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          await requirePermission(tx, workspaceId, ctx.user.id, "pages:write");

          const updated = await updatePageIcon(tx, input.pageId, input.icon);
          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          return updated;
        }
      );

      notifyTreeChanged(workspaceId, getHocuspocus());
      return { id: updated.id, icon: updated.icon };
    }),

  move: protectedProcedure
    .input(movePageSchema)
    .mutation(async ({ ctx, input }) => {
      const initial = await getPage(ctx.db, input.pageId);
      if (!initial) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
      }
      const workspaceId = initial.workspaceId;

      const updated = await withWorkspaceLock(
        ctx.db,
        workspaceId,
        async (tx) => {
          const page = await getPage(tx, input.pageId);
          if (
            !page ||
            page.deletedAt !== null ||
            page.workspaceId !== workspaceId
          ) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          await requirePermission(tx, workspaceId, ctx.user.id, "pages:write");

          if (input.parentId !== null) {
            const parent = await getPage(tx, input.parentId);
            if (
              !parent ||
              parent.deletedAt !== null ||
              parent.workspaceId !== workspaceId
            ) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "Parent page not found in this workspace",
              });
            }
          }

          const all = await listAllPagesForWorkspace(tx, workspaceId);
          if (
            wouldCreateCycle(toTreePages(all), input.pageId, input.parentId)
          ) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "A page cannot be moved under itself or a descendant",
            });
          }

          const siblings = await listSiblingPositions(
            tx,
            workspaceId,
            input.parentId,
            input.pageId
          );

          let afterIndex = -1;
          if (input.afterId !== null) {
            afterIndex = siblings.findIndex((row) => row.id === input.afterId);
            if (afterIndex === -1) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "The after page is not a sibling",
              });
            }
          }

          const after = afterIndex >= 0 ? siblings[afterIndex]! : null;
          const before =
            afterIndex >= 0
              ? (siblings[afterIndex + 1] ?? null)
              : (siblings[0] ?? null);
          const position = generateKeyBetween(
            after?.position ?? null,
            before?.position ?? null
          );

          const moved = await updatePageParent(
            tx,
            input.pageId,
            input.parentId,
            position
          );
          if (!moved) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          return moved;
        }
      );

      notifyTreeChanged(workspaceId, getHocuspocus());
      return {
        id: updated.id,
        parentId: updated.parentId,
        position: updated.position,
      };
    }),

  delete: protectedProcedure
    .input(deletePageSchema)
    .mutation(async ({ ctx, input }) => {
      const initial = await getPage(ctx.db, input.pageId);
      if (!initial) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
      }
      const workspaceId = initial.workspaceId;

      const deletedIds = await withWorkspaceLock(
        ctx.db,
        workspaceId,
        async (tx) => {
          const page = await getPage(tx, input.pageId);
          if (
            !page ||
            page.deletedAt !== null ||
            page.workspaceId !== workspaceId
          ) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          await requirePermission(tx, workspaceId, ctx.user.id, "pages:write");

          const all = await listAllPagesForWorkspace(tx, workspaceId);
          const descendants = getDescendantIds(toTreePages(all), page.id);
          const liveIds = new Set(
            all.filter((row) => row.deletedAt === null).map((row) => row.id)
          );
          const ids = [page.id];
          for (const id of descendants) {
            if (id !== page.id && liveIds.has(id)) {
              ids.push(id);
            }
          }

          await softDeletePages(tx, ids);
          return ids;
        }
      );

      const hocuspocus = getHocuspocus();
      closePageConnections(deletedIds, hocuspocus);
      notifyTreeChanged(workspaceId, hocuspocus);
      return { deletedIds };
    }),

  restore: protectedProcedure
    .input(restorePageSchema)
    .mutation(async ({ ctx, input }) => {
      const initial = await getPage(ctx.db, input.pageId);
      if (!initial) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
      }
      const workspaceId = initial.workspaceId;

      const result = await withWorkspaceLock(
        ctx.db,
        workspaceId,
        async (tx) => {
          const page = await getPage(tx, input.pageId);
          if (!page || page.workspaceId !== workspaceId) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          await requirePermission(tx, workspaceId, ctx.user.id, "pages:write");

          // Restoring a live page is an idempotent no-op: keep its position
          // and skip the tree notification.
          if (page.deletedAt === null) {
            return { page, changed: false };
          }

          if (page.parentId !== null) {
            const parent = await getPage(tx, page.parentId);
            if (
              !parent ||
              parent.deletedAt !== null ||
              parent.workspaceId !== workspaceId
            ) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "Restore the parent page before restoring this page",
              });
            }
          }

          const siblings = await listSiblingPositions(
            tx,
            workspaceId,
            page.parentId,
            page.id
          );
          const last =
            siblings.length > 0 ? siblings[siblings.length - 1]! : null;
          const position = generateKeyBetween(last?.position ?? null, null);

          const updated = await restorePage(tx, input.pageId, position);
          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Page not found",
            });
          }
          return { page: updated, changed: true };
        }
      );

      if (result.changed) {
        notifyTreeChanged(workspaceId, getHocuspocus());
      }
      return { id: result.page.id, deletedAt: null };
    }),
});
