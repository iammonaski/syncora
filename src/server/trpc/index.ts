import { pagesRouter } from "./routers/pages";
import { workspacesRouter } from "./routers/workspaces";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  workspaces: workspacesRouter,
  pages: pagesRouter,
});

export type AppRouter = typeof appRouter;
