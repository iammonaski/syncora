import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { DrizzleBoardRepository } from "./board-repository";
import * as schema from "./schema";
import { boardMembers, boards, user } from "./schema";
import type { Task } from "@/shared/schemas";

const DEFAULT_TEST_DATABASE_URL =
  "postgresql://syncora:syncora@localhost:5433/syncora";

const connectionString = process.env.DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;

let pool: Pool | null = null;
let repo: DrizzleBoardRepository;
let db: ReturnType<typeof drizzle<typeof schema>>;
let dbAvailable = false;

const createdBoardIds: string[] = [];
const createdUserIds: string[] = [];

async function createTestUser(suffix: string): Promise<string> {
  const id = `test-user-${randomUUID()}`;
  await db.insert(user).values({
    id,
    name: `Test User ${suffix}`,
    email: `${id}@example.test`,
    emailVerified: true,
  });
  createdUserIds.push(id);
  return id;
}

async function createTestBoard(
  ownerId: string,
  name = "Test Board"
): Promise<string> {
  const [board] = await db
    .insert(boards)
    .values({
      name,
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

describe("DrizzleBoardRepository (Postgres integration)", () => {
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
        `[board-repository.test.ts] Skipping Postgres integration tests (DB unreachable or unmigrated at ${connectionString}): ${reason}`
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

  it("lockBoard + incrementBoardSeq under concurrent transactions produces strictly increasing, gap-free seq", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("seq");
    const boardId = await createTestBoard(ownerId, "Concurrent Seq Board");

    const concurrency = 12;
    const results = await Promise.all(
      Array.from({ length: concurrency }, () =>
        repo.runInTransaction(async (tx) => {
          const locked = await tx.lockBoard(boardId);
          expect(locked).not.toBeNull();
          const nextSeq = await tx.incrementBoardSeq(boardId);
          return nextSeq;
        })
      )
    );

    const sorted = [...results].sort((a, b) => a - b);
    expect(sorted).toEqual(
      Array.from({ length: concurrency }, (_, i) => i + 1)
    );
    expect(await repo.getBoardSeq(boardId)).toBe(concurrency);
  });

  it("returns null for lockBoard and getBoardSeq when board does not exist", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const missingId = randomUUID();
    expect(await repo.getBoardSeq(missingId)).toBeNull();

    const locked = await repo.runInTransaction((tx) => tx.lockBoard(missingId));
    expect(locked).toBeNull();
  });

  it("checks board membership accurately in both repository and transaction", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("member-owner");
    const outsiderId = await createTestUser("member-outsider");
    const boardId = await createTestBoard(ownerId);

    expect(await repo.isMember(boardId, ownerId)).toBe(true);
    expect(await repo.isMember(boardId, outsiderId)).toBe(false);

    const txChecks = await repo.runInTransaction(async (tx) => ({
      owner: await tx.isMember(boardId, ownerId),
      outsider: await tx.isMember(boardId, outsiderId),
    }));
    expect(txChecks).toEqual({ owner: true, outsider: false });
  });

  it("saveTask + loadTask round-trip (create, update, fieldVersions, nullable dueAt and deletedAt)", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("task");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();
    const createdAt = "2026-01-01T10:00:00.000Z";
    const dueAt = "2026-01-10T12:00:00.000Z";

    const initialTask: Task = {
      id: taskId,
      boardId,
      title: "Initial title",
      description: "Initial description",
      status: "todo",
      assigneeId: ownerId,
      dueAt,
      position: "a0",
      fieldVersions: { title: 1, description: 1, status: 1, position: 1 },
      createdBy: ownerId,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };

    await repo.runInTransaction(async (tx) => {
      await tx.saveTask(initialTask);
    });

    const loadedInitial = await repo.runInTransaction((tx) =>
      tx.loadTask(boardId, taskId)
    );
    expect(loadedInitial).toEqual(initialTask);

    const updatedAt = "2026-01-02T15:30:00.000Z";
    const deletedAt = "2026-01-03T08:00:00.000Z";
    const updatedTask: Task = {
      ...initialTask,
      title: "Updated title",
      description: null,
      status: "done",
      assigneeId: null,
      dueAt: null,
      position: "a1",
      fieldVersions: {
        title: 2,
        description: 2,
        status: 2,
        assigneeId: 1,
        dueAt: 1,
        position: 2,
      },
      updatedAt,
      deletedAt,
    };

    await repo.runInTransaction(async (tx) => {
      await tx.saveTask(updatedTask);
    });

    // loadTask must still return soft-deleted tasks
    const loadedUpdated = await repo.runInTransaction((tx) =>
      tx.loadTask(boardId, taskId)
    );
    expect(loadedUpdated).toEqual(updatedTask);
  });

  it("appendEvent + findEventByOpId + getEventsAfter ordering", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("events");
    const boardId = await createTestBoard(ownerId);
    const taskId = randomUUID();
    const opId1 = randomUUID();
    const opId2 = randomUUID();
    const opId3 = randomUUID();

    const appended = await repo.runInTransaction(async (tx) => {
      const e2 = await tx.appendEvent({
        boardId,
        seq: 2,
        opId: opId2,
        actorId: ownerId,
        taskId,
        type: "task.update",
        patch: { title: "Second" },
      });
      const e1 = await tx.appendEvent({
        boardId,
        seq: 1,
        opId: opId1,
        actorId: ownerId,
        taskId,
        type: "task.create",
        patch: { title: "First" },
      });
      const e3 = await tx.appendEvent({
        boardId,
        seq: 3,
        opId: opId3,
        actorId: ownerId,
        taskId,
        type: "task.move",
        patch: { status: "doing", position: "a1" },
      });
      return { e1, e2, e3 };
    });

    expect(appended.e1.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const found2 = await repo.runInTransaction((tx) =>
      tx.findEventByOpId(boardId, opId2)
    );
    expect(found2).toEqual(appended.e2);

    const missing = await repo.runInTransaction((tx) =>
      tx.findEventByOpId(boardId, randomUUID())
    );
    expect(missing).toBeNull();

    const allEvents = await repo.getEventsAfter(boardId, 0);
    expect(allEvents.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(allEvents).toEqual([appended.e1, appended.e2, appended.e3]);

    const tailEvents = await repo.getEventsAfter(boardId, 1);
    expect(tailEvents.map((e) => e.seq)).toEqual([2, 3]);
  });

  it("listActiveTasks excludes soft-deleted tasks and orders by position", async (ctx) => {
    if (!dbAvailable) ctx.skip();

    const ownerId = await createTestUser("list");
    const boardId = await createTestBoard(ownerId);
    const now = "2026-01-01T00:00:00.000Z";

    const makeTask = (
      id: string,
      position: string,
      deletedAt: string | null = null
    ): Task => ({
      id,
      boardId,
      title: `Task ${position}`,
      description: null,
      status: "todo",
      assigneeId: null,
      dueAt: null,
      position,
      fieldVersions: { title: 1 },
      createdBy: ownerId,
      createdAt: now,
      updatedAt: now,
      deletedAt,
    });

    const tB = makeTask(randomUUID(), "b");
    const tA = makeTask(randomUUID(), "a");
    const tDeleted = makeTask(randomUUID(), "a5", "2026-01-02T00:00:00.000Z");
    const tC = makeTask(randomUUID(), "c");

    await repo.runInTransaction(async (tx) => {
      await tx.saveTask(tB);
      await tx.saveTask(tA);
      await tx.saveTask(tDeleted);
      await tx.saveTask(tC);
    });

    const active = await repo.listActiveTasks(boardId);
    expect(active.map((t) => t.id)).toEqual([tA.id, tB.id, tC.id]);
    expect(active.map((t) => t.position)).toEqual(["a", "b", "c"]);
  });
});
