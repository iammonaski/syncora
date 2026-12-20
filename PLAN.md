# PLAN.md

Work one milestone at a time. Each milestone ends with `bun run check` passing and a short note of what was verified. Do not start the next one until the current one is reviewed.

## v1 scope

Google sign-in, workspaces with invite links and roles, a nested page tree, a Notion-style block editor with live multi-user editing, named cursors and presence, comments, offline editing that syncs on reconnect, quick find by title, soft delete.

**Out of v1 (do not build):** voice and video, file or image uploads, per-page sharing, version history, full-text search, templates, databases/tables-as-views, public pages, email notifications, mobile apps.

**v2:** voice and video calling in the workspace (LiveKit or similar, not raw WebRTC), then version history and per-page sharing.

## M0: Scaffold and deploy

- Create the Next.js app (see `DESIGN.md` setup), strict TypeScript, ESLint, Prettier.
- Add `bun run check`, Vitest, and a GitHub Actions workflow that runs it (bun install with a frozen lockfile).
- Add `server.ts` (Next.js + Hocuspocus on `/collab` through `ws`, with upgrade handling that touches only `/collab`), `tsup` build, `src/env.ts` with Zod, `.env.example`, `.nvmrc`, `engines`, `packageManager`.
- A throwaway test page: two browser tabs bound to one Y.Text through `HocuspocusProvider` stay in sync.
- Deploy to Render with Neon connected.
- Done when: the deployed URL loads, two tabs sync the test text, CI is green.

## M1: Auth, workspaces, members

- Drizzle schema (`workspaces`, `workspace_members`, `pages`, `page_documents`), migrations, Better Auth with Google, generated auth schema.
- `src/domain/permissions` with tests first.
- tRPC: create and list workspaces, get workspace (invite code returned only to owners), join by invite code, list members, change role, remove member, regenerate invite code.
- Pages: login, workspace list, `/join/[code]`, members dialog.
- Done when: sign in, create a workspace, join it from a second account, owner changes a role.

## M2: Page tree

- `src/domain/tree` and `ordering` with tests first.
- tRPC: create, rename, set icon, move, soft-delete page (cascading to descendants), restore (requires a live parent; appends at the end; no-op for an already-live page), list tree. Tree mutations run in transactions with a workspace-scoped row lock; `tree:changed` is sent after commit.
- Sidebar with nested tree, create, rename, move, delete with undo toast (restores deleted IDs root-first), quick find (Cmd/Ctrl+K). It refreshes via `tree:changed`.
- Done when: the tree behaves correctly for two users and the sidebar refreshes via `tree:changed`.

## M3: Collaborative editing

- Write the integration tests from `ARCHITECTURE.md` first (convergence, persistence across restart, viewer read-only, rejection of non-members and deleted pages, access revocation closes connections, pending stores flushed on shutdown).
- Hocuspocus `onAuthenticate`, database persistence, `workspace:` documents kept ephemeral, `tree:changed` notifications, closing underlying WebSockets when membership or role changes, a workspace is deleted, or pages are soft-deleted.
- Page route with BlockNote bound to the Y.Doc (collaboration option), viewer read-only mode.
- Done when: two browsers edit the same page live and all integration tests pass.

## M4: Presence, cursors, offline

- Awareness with colour and name, cursor labels, header avatars, sidebar presence dots, connection pill, `y-indexeddb` offline persistence.
- Done when: cursors show for others, going offline and editing then reconnecting merges correctly, and the pill reflects each state.

## M5: Comments

- **Spike first:** confirm the current BlockNote comments API and thread store with a minimal working example, then write a short plan before building.
- Comments panel, replies, resolve, user lookup through tRPC, viewers cannot comment.
- Done when: two users comment and reply on selected text, live.

## M6: Polish and tests

- Emoji icon picker, empty and loading states, access-lost dialog, accessibility pass, dark mode check, share/invite UI polish.
- Playwright e2e: two users type in the same page and see cursors, viewer cannot edit, offline edit syncs after reconnect.
- Done when: e2e passes in CI.

## M7: Ship

- README: what it is, an architecture diagram, why Yjs (and why not CRDTs for the earlier task board idea), authorisation model, decisions and trade-offs, known limitations (title last-write-wins, single instance), how it would scale, screenshots or a short demo.
- Final deploy check on Render and Neon.
