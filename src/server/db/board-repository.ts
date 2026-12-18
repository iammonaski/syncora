import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type {
  BoardRepositoryPort,
  EngineTxPort,
  LockedBoard,
  NewBoardEvent,
} from "@/engine/ports";
import { opTypeSchema, type BoardEvent, type Task } from "@/shared/schemas";
import { getDb, type Database } from "./index";
import { boardEvents, boardMembers, boards, tasks } from "./schema";

type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type DbExecutor = Database | DbTransaction;

function toTask(row: typeof tasks.$inferSelect): Task {
  return {
    id: row.id,
    boardId: row.boardId,
    title: row.title,
    description: row.description,
    status: row.status,
    assigneeId: row.assigneeId,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    position: row.position,
    fieldVersions: row.fieldVersions,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

function toBoardEvent(row: typeof boardEvents.$inferSelect): BoardEvent {
  return {
    id: row.id,
    boardId: row.boardId,
    seq: row.seq,
    opId: row.opId,
    actorId: row.actorId,
    taskId: row.taskId,
    type: opTypeSchema.parse(row.type),
    patch: row.patch,
    createdAt: row.createdAt.toISOString(),
  };
}

async function checkIsMember(
  executor: DbExecutor,
  boardId: string,
  userId: string
): Promise<boolean> {
  const [row] = await executor
    .select({ boardId: boardMembers.boardId })
    .from(boardMembers)
    .where(
      and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId))
    )
    .limit(1);

  return row !== undefined;
}

/**
 * Transaction-scoped repository implementation for the collaboration engine.
 */
export class DrizzleEngineTx implements EngineTxPort {
  constructor(private readonly tx: DbTransaction) {}

  async lockBoard(boardId: string): Promise<LockedBoard | null> {
    const [row] = await this.tx
      .select({ id: boards.id, seq: boards.seq })
      .from(boards)
      .where(eq(boards.id, boardId))
      .for("update");

    return row ?? null;
  }

  async isMember(boardId: string, userId: string): Promise<boolean> {
    return checkIsMember(this.tx, boardId, userId);
  }

  async findEventByOpId(
    boardId: string,
    opId: string
  ): Promise<BoardEvent | null> {
    const [row] = await this.tx
      .select()
      .from(boardEvents)
      .where(and(eq(boardEvents.boardId, boardId), eq(boardEvents.opId, opId)))
      .limit(1);

    return row ? toBoardEvent(row) : null;
  }

  async loadTask(boardId: string, taskId: string): Promise<Task | null> {
    const [row] = await this.tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), eq(tasks.id, taskId)))
      .limit(1);

    return row ? toTask(row) : null;
  }

  async saveTask(task: Task): Promise<void> {
    const values = {
      id: task.id,
      boardId: task.boardId,
      title: task.title,
      description: task.description,
      status: task.status,
      assigneeId: task.assigneeId,
      dueAt: task.dueAt ? new Date(task.dueAt) : null,
      position: task.position,
      fieldVersions: task.fieldVersions,
      createdBy: task.createdBy,
      createdAt: new Date(task.createdAt),
      updatedAt: new Date(task.updatedAt),
      deletedAt: task.deletedAt ? new Date(task.deletedAt) : null,
    };

    await this.tx
      .insert(tasks)
      .values(values)
      .onConflictDoUpdate({
        target: tasks.id,
        set: {
          title: values.title,
          description: values.description,
          status: values.status,
          assigneeId: values.assigneeId,
          dueAt: values.dueAt,
          position: values.position,
          fieldVersions: values.fieldVersions,
          updatedAt: values.updatedAt,
          deletedAt: values.deletedAt,
        },
      });
  }

  async incrementBoardSeq(boardId: string): Promise<number> {
    const [row] = await this.tx
      .update(boards)
      .set({ seq: sql`${boards.seq} + 1` })
      .where(eq(boards.id, boardId))
      .returning({ seq: boards.seq });

    if (!row) {
      throw new Error(`Board not found when incrementing seq: ${boardId}`);
    }

    return row.seq;
  }

  async appendEvent(event: NewBoardEvent): Promise<BoardEvent> {
    const [row] = await this.tx
      .insert(boardEvents)
      .values({
        boardId: event.boardId,
        seq: event.seq,
        opId: event.opId,
        actorId: event.actorId,
        taskId: event.taskId,
        type: event.type,
        patch: event.patch,
      })
      .returning();

    if (!row) {
      throw new Error(`Failed to append board event for op: ${event.opId}`);
    }

    return toBoardEvent(row);
  }
}

/**
 * Postgres-backed repository implementing `BoardRepositoryPort` via Drizzle ORM.
 */
export class DrizzleBoardRepository implements BoardRepositoryPort {
  constructor(private readonly db: Database = getDb()) {}

  async runInTransaction<T>(fn: (tx: EngineTxPort) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => fn(new DrizzleEngineTx(tx)));
  }

  async isMember(boardId: string, userId: string): Promise<boolean> {
    return checkIsMember(this.db, boardId, userId);
  }

  async getBoardSeq(boardId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ seq: boards.seq })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);

    return row ? row.seq : null;
  }

  async getEventsAfter(
    boardId: string,
    afterSeq: number
  ): Promise<BoardEvent[]> {
    const rows = await this.db
      .select()
      .from(boardEvents)
      .where(
        and(eq(boardEvents.boardId, boardId), gt(boardEvents.seq, afterSeq))
      )
      .orderBy(asc(boardEvents.seq));

    return rows.map(toBoardEvent);
  }

  async listActiveTasks(boardId: string): Promise<Task[]> {
    const rows = await this.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.position));

    return rows.map(toTask);
  }
}
