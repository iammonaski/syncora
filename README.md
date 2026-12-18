# Syncora

Realtime collaborative task board for student group projects.

## Prerequisites

- Node.js >= 22 (see `.nvmrc`)
- Bun (package manager)

## Setup

```bash
bun install
cp .env.example .env
```

Update `.env` with your Postgres `DATABASE_URL`.

## Development commands

```bash
bun run dev           # Start Next.js + Socket.IO custom server (tsx watch)
bun run build         # Build Next.js and bundle server.ts into dist/
bun run start         # Run production server (node dist/server.js)
bun run check         # Run typecheck, lint, format check, and unit tests
bun run test          # Run Vitest unit tests
bun run typecheck     # Run TypeScript compiler check
bun run lint          # Run ESLint
bun run format        # Format code with Prettier
```
