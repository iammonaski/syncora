import { boardsRouter } from "./routers/boards";
import { invitesRouter } from "./routers/invites";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  boards: boardsRouter,
  invites: invitesRouter,
});

export type AppRouter = typeof appRouter;
