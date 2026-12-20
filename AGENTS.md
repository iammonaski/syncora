# AGENTS.md

Read this first. Then read `ARCHITECTURE.md` (data model and collaboration design), `DESIGN.md` (UI rules) and `PLAN.md` (milestones). Do not start a task until you have read the section that covers it.

## What this is

**Syncora** (working name): a Notion-style collaborative workspace. People sign in with Google, create a workspace, invite teammates with a link, and write in pages made of blocks (headings, lists, checkboxes, quotes, code, tables). Everyone editing the same page sees each other's changes live, with named cursors, presence, and comments. Pages live in a nested tree in a sidebar.

This is a portfolio project. Correct, convergent real-time editing matters more than feature count. **v1 has no voice or video** (planned for v2).

## Stack (fixed, do not add alternatives)

- Next.js (App Router), TypeScript (strict), Tailwind, shadcn/ui
- tRPC + TanStack Query for workspaces, members and the page tree
- **Yjs** for document state, **Hocuspocus** (`@hocuspocus/server`, `@hocuspocus/provider`, `@hocuspocus/extension-database`) as the sync server, `y-indexeddb` for offline persistence
- **BlockNote** editor (`@blocknote/core`, `@blocknote/react`, `@blocknote/shadcn`). Use only the MPL-licensed packages. **Never install `@blocknote/xl-*`** (GPL).
- `ws` for the WebSocket server, running inside the same custom Node server as Next.js
- Zod for all validation; schemas shared in `src/shared`
- Better Auth, Google sign-in only
- Postgres (Neon) with Drizzle ORM and the `pg` driver (never the Neon HTTP driver: we need interactive transactions)
- Vitest (unit and integration), Playwright (e2e)
- Package manager: **bun**. Runtime: **Node (>=22)**. Never use npm, pnpm or yarn, and never use Bun's runtime APIs.

Do not add a new dependency without asking. No Socket.IO, Redis, Fastify, monorepo tooling or realtime SaaS in v1.

## Commands

```
bun install                 # install (commit bun.lock)
bun run dev                 # tsx watch server.ts (Next.js + collaboration server)
bun run build               # next build && tsup server.ts
bun run start               # node dist/server.js
bun run check               # typecheck + lint + unit tests (run before every commit)
bun run test                # vitest (unit)
bun run test:integration    # vitest against a real Postgres (needs DATABASE_URL)
bun run test:e2e            # playwright
bun run db:generate         # drizzle-kit generate
bun run db:migrate          # drizzle-kit migrate
bun run auth:generate       # regenerate src/server/db/auth-schema.ts from Better Auth
```

`bun run check` must pass before you say a task is done.

## Folder map

```
server.ts               custom server: Next.js + Hocuspocus on one port
src/app/                routes: login, join/[code], w/[workspaceId], w/[workspaceId]/p/[pageId]; api/auth, api/trpc
src/components/         ui/ (shadcn), editor/, sidebar/, presence/, layout/
src/client/             collab.ts (providers, y-indexeddb), trpc.tsx, hooks
src/domain/             PURE logic: permissions, tree rules, ordering, colours
src/server/db/          pg pool, Drizzle schema, repositories
src/server/trpc/        routers: workspaces (includes member procedures), pages
src/server/collab/      hocuspocus setup, auth, persistence, upgrade routing, connection revocation, notifications
src/shared/             Zod schemas, document-name helpers, message types
src/env.ts              validated environment variables
```

## Rules

1. **`src/domain` is pure.** No imports from Next, React, Yjs, Hocuspocus, Drizzle, `pg` or anything with I/O. Every rule in it has a Vitest test.
2. **tRPC owns structure, Yjs owns content.** The page tree, titles, members and roles change only through tRPC (validated, in transactions). Page content changes only through the Yjs document. Never mutate a Y.Doc from tRPC, and never store page content anywhere except the Yjs binary in `page_documents`.
3. **Authorise everything on the server.** Hocuspocus `onAuthenticate` must verify the session and workspace membership for every document, and set `connection.readOnly = true` for viewers. Never trust a client-supplied user ID, role or colour for access decisions (colour and name in awareness are cosmetic).
4. **Validate every input with Zod**, including tRPC inputs and Hocuspocus stateless messages.
5. **Persist with the database extension, debounced** (about 2s, max 10s); flush pending stores on graceful shutdown. Load on first connection, unload when the last client leaves.
6. **No hardcoded colours or radii.** Use design tokens from `DESIGN.md` and shadcn components. No new UI library.
7. **Never edit generated files by hand:** `src/server/db/auth-schema.ts` and applied migrations in `drizzle/` (regenerate instead).
8. **Secrets** live in `.env` (never committed); keep `.env.example` in sync with `src/env.ts`.
9. Prefer small, typed functions. No `any`; if unavoidable, add a comment explaining why.

## Workflow

- Work one milestone task at a time from `PLAN.md`. For anything non-trivial, write a short plan and wait for approval before coding.
- Write tests first for anything in `src/domain` and for the collaboration server (see `ARCHITECTURE.md`), then implement.
- Keep diffs small and focused. State which files you changed and how you verified.
- If the docs and the code disagree, stop and ask rather than guessing.
- Update the docs in the same change if you alter the data model, collaboration design or a rule.

## Never

- Touch production secrets or deploy configuration without being asked.
- Silently swallow errors on the collaboration path. A failed auth, load or store must be logged and surfaced.
- Delete or rewrite migrations that have been applied.
- Convert or copy document content into another format as a second source of truth.
