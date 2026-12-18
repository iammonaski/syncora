import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { boardMembers, boards, user } from "@/server/db/schema";
import { createBoardSchema, getBoardSchema } from "@/shared/schemas";
import { createTRPCRouter, protectedProcedure } from "../trpc";

function generateInviteCode(): string {
  return randomBytes(6).toString("base64url");
}

export const boardsRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: boards.id,
        name: boards.name,
        inviteCode: boards.inviteCode,
        seq: boards.seq,
        role: boardMembers.role,
        createdAt: boards.createdAt,
      })
      .from(boardMembers)
      .innerJoin(boards, eq(boardMembers.boardId, boards.id))
      .where(eq(boardMembers.userId, ctx.user.id))
      .orderBy(desc(boards.createdAt));

    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  }),

  create: protectedProcedure
    .input(createBoardSchema)
    .mutation(async ({ ctx, input }) => {
      const inviteCode = generateInviteCode();

      const board = await ctx.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(boards)
          .values({
            name: input.name,
            inviteCode,
            createdBy: ctx.user.id,
          })
          .returning();

        if (!created) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create board",
          });
        }

        await tx.insert(boardMembers).values({
          boardId: created.id,
          userId: ctx.user.id,
          role: "owner",
        });

        return created;
      });

      return {
        id: board.id,
        name: board.name,
        inviteCode: board.inviteCode,
        seq: board.seq,
        createdAt: board.createdAt.toISOString(),
      };
    }),

  get: protectedProcedure
    .input(getBoardSchema)
    .query(async ({ ctx, input }) => {
      const [membership] = await ctx.db
        .select({ role: boardMembers.role })
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, input.boardId),
            eq(boardMembers.userId, ctx.user.id)
          )
        );

      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You are not a member of this board",
        });
      }

      const [board] = await ctx.db
        .select()
        .from(boards)
        .where(eq(boards.id, input.boardId));

      if (!board) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Board not found" });
      }

      const members = await ctx.db
        .select({
          userId: user.id,
          name: user.name,
          image: user.image,
          role: boardMembers.role,
          joinedAt: boardMembers.joinedAt,
        })
        .from(boardMembers)
        .innerJoin(user, eq(boardMembers.userId, user.id))
        .where(eq(boardMembers.boardId, input.boardId));

      return {
        id: board.id,
        name: board.name,
        inviteCode: board.inviteCode,
        seq: board.seq,
        role: membership.role,
        createdAt: board.createdAt.toISOString(),
        members: members.map((m) => ({
          ...m,
          joinedAt: m.joinedAt.toISOString(),
        })),
      };
    }),
});
