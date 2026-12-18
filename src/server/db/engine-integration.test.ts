import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { applyOp, getBoardSync } from "@/engine/engine";
import type { Op } from "@/shared/schemas";
import { DrizzleBoardRepository } from "./board-repository";
import * as schema from "./schema";
import { boardMembers, boards, user } from "./schema";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://syncora:syncora@localhost:5433/syncora";

let pool: Pool | null = null;
let repo: DrizzleBoardRepository;
let db: ReturnType<typeof drizzle<typeof schema>>;
let dbAvailable = false;

const createdBoardIds: string[] = [];
const createdUserIds: string[] = [];

async function createTestUser(name: string): Promise<string> {
  const id = `test-user-${randomUUID()}`;
  await db.insert(user).values({
    id,
    name,
    email: `${id}@example.test`,
    emailVerified: true,
  });
  createdUserIds.push(id);
  return id;
}

async function createTestBoard(ownerId: string): Promise<string> {
  const [board] = await db
    .insert(boards)
    .values({
      name: "Engine integration board",
      inviteCode: `inv-${randomUUID()}`,
      createdBy: ownerId,
    })
    .returning({ id: boards.id });

  if (!board) {
    throw new Error("Failed to insert test board");
  }

  createdBoardIds.push(board.id);
  await db.insert(boardMembers).values({
    boardId: board.id,
    userId: ownerId,
    role: "owner",
  });

  return board.id;
}

function makeCreateOp(boardId: string, taskId: string): Op {
  return {
    opId: randomUUID(),
    boardId,
    taskId,
    type: "task.create",
    patch: {
      title: "Initial title",
      description: "Initial description",
      status: "todo",
    },
    baseVersions: {},
  };
}

describe("engine + DrizzleBoardRepository (Postgres integration)", () => {
  beforeAll(async () => {
    const candidatePool = new Pool({
      connectionString,
      connectionTimeoutMillis: 2000,
    });

    try {
      await candidatePool.query("SELECT 1");
      await candidatePool.query("SELECT 1 FROM boards LIMIT 1");
      pool = candidatePool;
      db = drizzle(pool, { schema });
      repo = new DrizzleBoardRepository(db);
      dbAvailable = true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(
        `[engine-integration.test.ts] Skipping Postgres integration tests (DB unreachable or unmigrated at ${connectionString}): ${reason}`
      );
      await candidatePool.end().catch(() => {});
    }
  });

  afterEach(async () => {
    if (!dbAvailable) return;

    while (createdBoardIds.length > 0) {
      const boardId = createdBoardIds.pop();
      if (boardId) {
        await db.delete(boards).where(eq(boards.id, boardId));
      }
    }
    while (createdUserIds.length > 0) {
      const userId = createdUserIds.pop();
      if (userId) {
        await db.delete(user).where(eq(user.id, userId));
      }
    }
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
      pool = null;
    }
  });

  it("applies create, update, and move and returns catch-up sync", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("Owner");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();

    const create = await applyOp(repo, ownerId, makeCreateOp(boardId, taskId));
    expect(create.result.status).toBe("applied");
    expect(create.event?.seq).toBe(1);

    const update = await applyOp(repo, ownerId, {
      opId: randomUUID(),
      boardId,
      taskId,
      type: "task.update",
      patch: { title: "Updated title" },
      baseVersions: { title: 1 },
    });
    expect(update.result.status).toBe("applied");
    expect(update.event?.seq).toBe(2);

    const move = await applyOp(repo, ownerId, {
      opId: randomUUID(),
      boardId,
      taskId,
      type: "task.move",
      patch: { status: "doing", position: "a1" },
      baseVersions: { status: 1, position: 1 },
    });
    expect(move.result.status).toBe("applied");
    expect(move.event?.seq).toBe(3);

    const sync = await getBoardSync(repo, ownerId, boardId, 1);
    expect(sync).not.toBeNull();
    if (!sync || !("events" in sync)) {
      throw new Error("Expected incremental sync");
    }
    expect(sync.events.map((e) => e.seq)).toEqual([2, 3]);
    expect(sync.events[1].task.title).toBe("Updated title");
    expect(sync.events[1].task.status).toBe("doing");
    expect(sync.events[1].task.position).toBe("a1");
  });

  it("serializes concurrent same-field edits into one applied and one conflict", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("Owner");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();
    await applyOp(repo, ownerId, makeCreateOp(boardId, taskId));

    const [first, second] = await Promise.all([
      applyOp(repo, ownerId, {
        opId: randomUUID(),
        boardId,
        taskId,
        type: "task.update",
        patch: { title: "First" },
        baseVersions: { title: 1 },
      }),
      applyOp(repo, ownerId, {
        opId: randomUUID(),
        boardId,
        taskId,
        type: "task.update",
        patch: { title: "Second" },
        baseVersions: { title: 1 },
      }),
    ]);

    const statuses = [first.result.status, second.result.status].sort();
    expect(statuses).toEqual(["applied", "conflict"]);
    expect(await repo.getBoardSeq(boardId)).toBe(2);

    const conflict = first.result.status === "conflict" ? first : second;
    if (conflict.result.status !== "conflict") {
      throw new Error("Expected conflict");
    }
    expect(conflict.result.conflicts.title).toEqual({
      current: conflict.result.task.title,
      version: 2,
    });
  });

  it("allows concurrent edits to different fields of the same task", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("Owner");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();
    await applyOp(repo, ownerId, makeCreateOp(boardId, taskId));

    const [titleEdit, descriptionEdit] = await Promise.all([
      applyOp(repo, ownerId, {
        opId: randomUUID(),
        boardId,
        taskId,
        type: "task.update",
        patch: { title: "New title" },
        baseVersions: { title: 1 },
      }),
      applyOp(repo, ownerId, {
        opId: randomUUID(),
        boardId,
        taskId,
        type: "task.update",
        patch: { description: "New description" },
        baseVersions: { description: 1 },
      }),
    ]);

    expect(titleEdit.result.status).toBe("applied");
    expect(descriptionEdit.result.status).toBe("applied");
    expect(await repo.getBoardSeq(boardId)).toBe(3);

    const events = await repo.getEventsAfter(boardId, 0);
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);
    const task = await repo.runInTransaction((tx) =>
      tx.loadTask(boardId, taskId)
    );
    expect(task?.title).toBe("New title");
    expect(task?.description).toBe("New description");
    expect(task?.fieldVersions.title).toBe(2);
    expect(task?.fieldVersions.description).toBe(2);
  });

  it("applies the same op submitted concurrently exactly once", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("Owner");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();
    const op = makeCreateOp(boardId, taskId);

    const [first, second] = await Promise.all([
      applyOp(repo, ownerId, op),
      applyOp(repo, ownerId, op),
    ]);

    const statuses = [first.result.status, second.result.status].sort();
    expect(statuses).toEqual(["applied", "duplicate"]);
    expect(await repo.getBoardSeq(boardId)).toBe(1);
    expect(await repo.getEventsAfter(boardId, 0)).toHaveLength(1);
  });
});
