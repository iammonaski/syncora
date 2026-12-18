# AGENTS.md

Read this first. Then read `ARCHITECTURE.md` (data model and sync protocol), `DESIGN.md` (UI rules) and `PLAN.md` (milestones). Do not start a task until you have read the section that covers it.

## What this is

A realtime collaborative task board for student group projects. Users sign in with Google, create a board, share an invite link, and everyone sees task changes live (with presence and an activity log). It is a portfolio project: correctness of the sync protocol matters more than feature count.

## Stack (fixed, do not add alternatives)

- Next.js (App Router), TypeScript (strict), Tailwind, shadcn/ui
- tRPC + TanStack Query for loading data and board management
- Zustand for optimistic board state and the offline queue; IndexedDB for persisting queued ops
- Socket.IO on a custom Node server (`server.ts`) in the same app as Next.js
- Zod for all validation; schemas shared in `src/shared`
- Better Auth, Google sign-in only
- Postgres (Neon) with Drizzle ORM and the `pg` driver (never the Neon HTTP driver: we need interactive transactions)
- Vitest (unit, engine), Playwright (e2e)
- Package manager: **bun**. Runtime: **Node (>=22)**. Never use npm, pnpm or yarn, and never use Bun's runtime APIs.

Do not add a new dependency without asking. No Redis, Fastify, monorepo tooling, CRDT library or realtime SaaS in v1.

## Commands

```
bun install                 # install (commit bun.lock)
bun run dev                 # tsx watch server.ts (Next.js + Socket.IO)
bun run build               # next build && tsup server.ts
bun run start               # node dist/server.js
bun run check               # typecheck + lint + unit tests (run before every commit)
bun run test                # vitest
bun run test:e2e            # playwright
bun run db:generate         # drizzle-kit generate
bun run db:migrate          # drizzle-kit migrate
bun run auth:generate       # regenerate src/server/db/auth-schema.ts from Better Auth
```

`bun run check` must pass before you say a task is done.

## Folder map

```
server.ts            custom server: Next.js + Socket.IO
src/app/             routes (App Router); API routes for Better Auth and tRPC only
src/components/      ui/ (shadcn), board/, presence/, activity/
src/client/          socket.ts, offline-queue.ts, board-store.ts, trpc.tsx
src/engine/          PURE collaboration logic (see rules below)
src/server/db/       pg pool, Drizzle schema, board-repository (implements engine ports)
src/server/trpc/     routers: boards, invites, activity
src/server/socket/   io setup, handlers, in-memory presence
src/shared/          Zod schemas and typed socket events
src/env.ts           validated environment variables
```

## Rules

1. **The engine is pure.** Nothing in `src/engine` may import Next, React, Socket.IO, Drizzle, `pg` or anything that does I/O. It talks to storage only through the interface in `src/engine/ports.ts`. Every engine behaviour has a Vitest test.
2. **Socket handlers stay thin:** authenticate, validate with Zod, call the engine, broadcast. No business logic in handlers.
3. **All task writes go through the socket op path.** tRPC is for reads, board creation, invites and members. Never mutate tasks from tRPC.
4. **The server is the source of truth.** Clients apply changes optimistically and roll back on rejection.
5. **Validate every input with Zod**, check board membership on every board-scoped read and write, and never trust a client-supplied user ID.
6. **Broadcast only after the transaction commits.**
7. **No hardcoded colours or radii.** Use design tokens from `DESIGN.md` and shadcn components. No new UI library.
8. **Never edit generated files by hand:** `src/server/db/auth-schema.ts`, `drizzle/` migrations (regenerate instead).
9. **Secrets** live in `.env` (never committed); keep `.env.example` in sync with `src/env.ts`.
10. Prefer small, typed functions. No `any`; if unavoidable, add a comment explaining why.
11. **Never use loading text to show loading state** use skeletons that matches the element and sub element's shape.

## Workflow

- Work one milestone task at a time from `PLAN.md`. For anything non-trivial, write a short plan and wait for approval before coding.
- Write the tests for engine behaviour first, then implement.
- Keep diffs small and focused. State which files you changed and how you verified.
- If the docs and the code disagree, stop and ask rather than guessing.
- Update the docs in the same change if you alter the data model, protocol or a rule.

## Never

- Touch production secrets or deploy configuration without being asked.
- Silently swallow errors in the sync path. Every rejected or failed op must surface to the client.
- Delete or rewrite migrations that have been applied.
