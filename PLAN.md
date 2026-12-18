# PLAN.md

Work one milestone at a time. Each milestone ends with `bun run check` passing and a short note of what was verified. Do not start the next one until the current one is reviewed.

## M0: Scaffold and deploy

- Create the Next.js app (see `DESIGN.md` setup), strict TypeScript, ESLint, Prettier.
- Add `bun run check`, Vitest, and a GitHub Actions workflow that runs it (bun install with a frozen lockfile).
- Add `server.ts` (Next.js + Socket.IO), `tsup` build, `src/env.ts` with Zod, `.env.example`, `.nvmrc`, `engines`, `packageManager`.
- Deploy a "hello world" with one Socket.IO echo to Render, with Neon connected.
- Done when: the deployed URL loads, a socket connects, CI is green.

## M1: Auth and boards

- Drizzle schema (`boards`, `board_members`, `tasks`, `board_events`), migrations, Better Auth with Google, generated auth schema.
- tRPC routers: create board, list my boards, get board, join by invite code.
- Pages: login, my boards, invite link (`/join/[code]`).
- Done when: sign in with Google, create a board, and join it from a second account.

## M2: Collaboration engine (no UI)

- Implement `src/engine` against `ports.ts`, with an in-memory fake port.
- Write all tests listed in `ARCHITECTURE.md` first, then make them pass.
- Implement `board-repository.ts` with Drizzle/pg and add integration tests against a real Postgres.
- Done when: all engine tests pass, including concurrency cases on the real database.

## M3: Realtime sync

- Socket auth from the session cookie, room join with membership check, `board:join` catch-up, `op:submit` with acks, `event:applied` broadcast.
- Typed events in `src/shared/events.ts`.
- Done when: two browser tabs on one board see each other's edits live.

## M4: Board UI

- Columns, task cards, task dialog, drag and drop, activity panel, Zustand store with optimistic updates and rollback.
- Apply `DESIGN.md`.
- Done when: the full flow works with two users, including conflict dialog and toasts.

## M5: Offline and reconnect

- IndexedDB op queue, one-at-a-time replay with rebasing, reconnect catch-up, connection pill.
- Done when: going offline, editing, and coming back online syncs correctly; killing the connection mid-write never duplicates or loses an op.

## M6: Presence and polish

- In-memory presence, avatars, remote-change highlight, empty and loading states, accessibility pass.
- Playwright e2e: two users, same-field conflict, offline edit, reconnect.

## M7: Ship

- README: what it is, a diagram, how sync works, decisions and trade-offs, how it would scale, screenshots or a short demo.
- Final deploy check on Render and Neon.
