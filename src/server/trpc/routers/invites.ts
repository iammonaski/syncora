import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { boardMembers, boards } from "@/server/db/schema";
import { joinBoardSchema } from "@/shared/schemas";
import { createTRPCRouter, protectedProcedure } from "../trpc";

export const invitesRouter = createTRPCRouter({
  join: protectedProcedure
    .input(joinBoardSchema)
    .mutation(async ({ ctx, input }) => {
      const [board] = await ctx.db
        .select({ id: boards.id, name: boards.name })
        .from(boards)
        .where(eq(boards.inviteCode, input.inviteCode));

      if (!board) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invite link is invalid or expired",
        });
      }

      const [existing] = await ctx.db
        .select({ boardId: boardMembers.boardId })
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, board.id),
            eq(boardMembers.userId, ctx.user.id)
          )
        );

      if (!existing) {
        await ctx.db
          .insert(boardMembers)
          .values({
            boardId: board.id,
            userId: ctx.user.id,
            role: "member",
          })
          .onConflictDoNothing();
      }

      return {
        boardId: board.id,
        boardName: board.name,
        alreadyMember: Boolean(existing),
      };
    }),
});
