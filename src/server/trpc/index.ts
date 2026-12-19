import { workspacesRouter } from "./routers/workspaces";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  workspaces: workspacesRouter,
});

export type AppRouter = typeof appRouter;
