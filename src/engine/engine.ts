import {
  opSchema,
  type AppliedBoardEvent,
  type BoardEvent,
  type BoardSyncPayload,
  type Op,
  type OpConflict,
  type OpResult,
  type Task,
} from "../shared/schemas";
import { generateKeyBetween } from "./fractional-index";
import type { BoardRepositoryPort } from "./ports";

const SYNC_EVENT_LIMIT = 500;

export interface ApplyOpOutput {
  result: OpResult;
  event: BoardEvent | null;
}

/**
 * Validate and atomically apply a client mutation op inside a board-locked transaction.
 */
export async function applyOp(
  repo: BoardRepositoryPort,
  actorId: string,
  op: Op
): Promise<ApplyOpOutput> {
  const parsed = opSchema.safeParse(op);
  if (!parsed.success) {
    return {
      result: {
        opId: typeof op?.opId === "string" ? op.opId : "",
        status: "rejected",
        reason: "invalid",
      },
      event: null,
    };
  }

  const validOp = parsed.data;

  return repo.runInTransaction(async (tx) => {
    const board = await tx.lockBoard(validOp.boardId);
    if (!board) {
      return {
        result: {
          opId: validOp.opId,
          status: "rejected",
          reason: "not_member",
        },
        event: null,
      };
    }

    const existingEvent = await tx.findEventByOpId(
      validOp.boardId,
      validOp.opId
    );
    if (existingEvent) {
      const task = await tx.loadTask(validOp.boardId, validOp.taskId);
      if (!task) {
        throw new Error(
          `Invariant violation: task ${validOp.taskId} missing for op ${validOp.opId}`
        );
      }
      return {
        result: {
          opId: validOp.opId,
          status: "duplicate",
          seq: existingEvent.seq,
          task,
        },
        event: null,
      };
    }

    const member = await tx.isMember(validOp.boardId, actorId);
    if (!member) {
      return {
        result: {
          opId: validOp.opId,
          status: "rejected",
          reason: "not_member",
        },
        event: null,
      };
    }

    const existingTask = await tx.loadTask(validOp.boardId, validOp.taskId);

    let updatedTask: Task;
    let eventPatch: Record<string, unknown>;

    if (validOp.type === "task.create") {
      if (existingTask) {
        if (existingTask.deletedAt !== null) {
          return {
            result: {
              opId: validOp.opId,
              status: "rejected",
              reason: "task_deleted",
            },
            event: null,
          };
        }
        return {
          result: {
            opId: validOp.opId,
            status: "duplicate",
            seq: board.seq,
            task: existingTask,
          },
          event: null,
        };
      }

      const now = new Date().toISOString();
      const position = validOp.patch.position ?? generateKeyBetween(null, null);

      updatedTask = {
        id: validOp.taskId,
        boardId: validOp.boardId,
        title: validOp.patch.title,
        description: validOp.patch.description ?? null,
        status: validOp.patch.status,
        assigneeId: validOp.patch.assigneeId ?? null,
        dueAt: validOp.patch.dueAt ?? null,
        position,
        fieldVersions: {
          title: 1,
          description: 1,
          status: 1,
          assigneeId: 1,
          dueAt: 1,
          position: 1,
        },
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      eventPatch = { ...validOp.patch, position };
    } else {
      if (!existingTask) {
        return {
          result: {
            opId: validOp.opId,
            status: "rejected",
            reason: "task_not_found",
          },
          event: null,
        };
      }

      if (existingTask.deletedAt !== null) {
        return {
          result: {
            opId: validOp.opId,
            status: "rejected",
            reason: "task_deleted",
          },
          event: null,
        };
      }

      if (validOp.type === "task.delete") {
        const currentVersion = existingTask.fieldVersions.deletedAt ?? 0;
        if (
          validOp.baseVersions.deletedAt !== undefined &&
          validOp.baseVersions.deletedAt !== currentVersion
        ) {
          return {
            result: {
              opId: validOp.opId,
              status: "conflict",
              conflicts: {
                deletedAt: {
                  current: existingTask.deletedAt,
                  version: currentVersion,
                },
              },
              task: existingTask,
            },
            event: null,
          };
        }

        const now = new Date().toISOString();
        updatedTask = {
          ...existingTask,
          deletedAt: now,
          updatedAt: now,
          fieldVersions: {
            ...existingTask.fieldVersions,
            deletedAt: currentVersion + 1,
          },
        };
        eventPatch = {};
      } else {
        const patchEntries = Object.entries(validOp.patch).filter(
          ([, value]) => value !== undefined
        );

        if (patchEntries.length === 0) {
          return {
            result: {
              opId: validOp.opId,
              status: "rejected",
              reason: "invalid",
            },
            event: null,
          };
        }

        const conflicts: Record<string, OpConflict> = {};
        for (const [field] of patchEntries) {
          const currentVersion = existingTask.fieldVersions[field] ?? 0;
          const baseVersion = validOp.baseVersions[field];
          if (baseVersion !== currentVersion) {
            conflicts[field] = {
              current: existingTask[field as keyof Task],
              version: currentVersion,
            };
          }
        }

        if (Object.keys(conflicts).length > 0) {
          return {
            result: {
              opId: validOp.opId,
              status: "conflict",
              conflicts,
              task: existingTask,
            },
            event: null,
          };
        }

        const now = new Date().toISOString();
        const nextVersions = { ...existingTask.fieldVersions };
        const mutableTask: Record<string, unknown> = {
          ...existingTask,
          updatedAt: now,
          fieldVersions: nextVersions,
        };
        const appliedPatch: Record<string, unknown> = {};

        for (const [field, value] of patchEntries) {
          mutableTask[field] = value;
          nextVersions[field] = (nextVersions[field] ?? 0) + 1;
          appliedPatch[field] = value;
        }

        updatedTask = mutableTask as Task;
        eventPatch = appliedPatch;
      }
    }

    const seq = await tx.incrementBoardSeq(validOp.boardId);
    const event = await tx.appendEvent({
      boardId: validOp.boardId,
      seq,
      opId: validOp.opId,
      actorId,
      taskId: validOp.taskId,
      type: validOp.type,
      patch: eventPatch,
    });
    await tx.saveTask(updatedTask);

    return {
      result: {
        opId: validOp.opId,
        status: "applied",
        seq,
        task: updatedTask,
      },
      event,
    };
  });
}

/**
 * Compute either incremental catch-up events (gap <= 500) or a full snapshot for `board:join`.
 */
export async function getBoardSync(
  repo: BoardRepositoryPort,
  actorId: string,
  boardId: string,
  lastSeq: number
): Promise<BoardSyncPayload | null> {
  const member = await repo.isMember(boardId, actorId);
  if (!member) {
    return null;
  }

  const currentSeq = await repo.getBoardSeq(boardId);
  if (currentSeq === null) {
    return null;
  }

  if (currentSeq - lastSeq <= SYNC_EVENT_LIMIT) {
    const events = await repo.getEventsAfter(boardId, lastSeq);
    if (events.length === 0) {
      return { boardId, events: [], seq: currentSeq };
    }

    const activeTasks = await repo.listActiveTasks(boardId);
    const taskById = new Map<string, Task>(
      activeTasks.map((task) => [task.id, task])
    );

    const missingTaskIds = Array.from(
      new Set(
        events
          .map((event) => event.taskId)
          .filter((taskId) => !taskById.has(taskId))
      )
    );

    if (missingTaskIds.length > 0) {
      await repo.runInTransaction(async (tx) => {
        for (const taskId of missingTaskIds) {
          const task = await tx.loadTask(boardId, taskId);
          if (task) {
            taskById.set(taskId, task);
          }
        }
      });
    }

    const appliedEvents: AppliedBoardEvent[] = events.map((event) => {
      const task = taskById.get(event.taskId);
      if (!task) {
        throw new Error(
          `Invariant violation: task ${event.taskId} missing for event ${event.id}`
        );
      }
      return { ...event, task };
    });

    return { boardId, events: appliedEvents, seq: currentSeq };
  }

  const snapshot = await repo.listActiveTasks(boardId);
  return { boardId, snapshot, seq: currentSeq };
}
