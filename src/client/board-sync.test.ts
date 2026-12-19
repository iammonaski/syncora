import { describe, expect, it } from "vitest";
import type { AppliedBoardEvent, Task } from "@/shared/schemas";
import {
  activeTasks,
  applyBoardSync,
  applyRemoteEvent,
  applyTaskResult,
  createBoardSyncState,
} from "./board-sync";

const BOARD_ID = "11111111-1111-4111-8111-111111111111";

function uuid(n: number): string {
  return `aaaaaaaa-aaaa-4aaa-8aaa-${n.toString(16).padStart(12, "0")}`;
}

function makeTask(overrides: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: uuid(1),
    boardId: BOARD_ID,
    title: "Task",
    description: null,
    status: "todo",
    assigneeId: null,
    dueAt: null,
    position: "V",
    fieldVersions: { title: 1, description: 1, status: 1, position: 1 },
    createdBy: "user-1",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function makeEvent(
  seq: number,
  task: Task,
  opId = uuid(1000 + seq)
): AppliedBoardEvent {
  return {
    id: uuid(2000 + seq),
    boardId: BOARD_ID,
    seq,
    opId,
    actorId: "user-1",
    taskId: task.id,
    type: "task.update",
    patch: {},
    createdAt: new Date().toISOString(),
    task,
  };
}

describe("board sync state", () => {
  it("applies an incremental board:sync and advances lastSeq", () => {
    const task = makeTask();
    const state = applyBoardSync(createBoardSyncState(), {
      boardId: BOARD_ID,
      events: [makeEvent(1, task), makeEvent(2, { ...task, title: "Renamed" })],
      seq: 2,
    });

    expect(state.lastSeq).toBe(2);
    expect(state.tasks[task.id].title).toBe("Renamed");
    expect(state.seenOpIds).toHaveLength(2);
    expect(state.needsCatchUp).toBe(false);
  });

  it("replaces state with a snapshot and resets seen ops", () => {
    const task = makeTask();
    const state = applyBoardSync(
      { ...createBoardSyncState(), lastSeq: 10, seenOpIds: [uuid(99)] },
      { boardId: BOARD_ID, snapshot: [task], seq: 42 }
    );

    expect(state.lastSeq).toBe(42);
    expect(state.tasks[task.id]).toEqual(task);
    expect(state.seenOpIds).toEqual([]);
  });

  it("applies contiguous remote events once and ignores duplicates", () => {
    const task = makeTask();
    const synced = applyBoardSync(createBoardSyncState(), {
      boardId: BOARD_ID,
      events: [makeEvent(1, task)],
      seq: 1,
    });

    const event2 = makeEvent(2, { ...task, title: "Second" });
    const once = applyRemoteEvent(synced, event2);
    expect(once.lastSeq).toBe(2);
    expect(once.tasks[task.id].title).toBe("Second");

    const twice = applyRemoteEvent(once, event2);
    expect(twice).toBe(once);
  });

  it("flags a gap when the incoming seq skips ahead", () => {
    const task = makeTask();
    const synced = applyBoardSync(createBoardSyncState(), {
      boardId: BOARD_ID,
      events: [makeEvent(1, task)],
      seq: 1,
    });

    const gapped = applyRemoteEvent(
      synced,
      makeEvent(3, { ...task, title: "Third" })
    );
    expect(gapped.needsCatchUp).toBe(true);
    expect(gapped.lastSeq).toBe(1);
    expect(gapped.tasks[task.id].title).toBe("Task");

    const caughtUp = applyBoardSync(gapped, {
      boardId: BOARD_ID,
      events: [
        makeEvent(2, { ...task, title: "Second" }),
        makeEvent(3, { ...task, title: "Third" }),
      ],
      seq: 3,
    });
    expect(caughtUp.needsCatchUp).toBe(false);
    expect(caughtUp.lastSeq).toBe(3);
    expect(caughtUp.tasks[task.id].title).toBe("Third");
  });

  it("ignores remote events that arrive before the first sync", () => {
    const state = applyRemoteEvent(
      createBoardSyncState(),
      makeEvent(1, makeTask())
    );
    expect(state.lastSeq).toBeNull();
    expect(Object.keys(state.tasks)).toHaveLength(0);
  });

  it("applies op ack tasks without advancing lastSeq and filters deleted tasks", () => {
    const task = makeTask();
    const state = applyTaskResult(createBoardSyncState(), task);
    expect(state.lastSeq).toBeNull();
    expect(activeTasks(state)).toHaveLength(1);

    const deleted = applyTaskResult(state, {
      ...task,
      deletedAt: new Date().toISOString(),
    });
    expect(activeTasks(deleted)).toHaveLength(0);
  });

  it("marks an empty board as synced from the sync seq", () => {
    const state = applyBoardSync(createBoardSyncState(), {
      boardId: BOARD_ID,
      events: [],
      seq: 0,
    });
    expect(state.lastSeq).toBe(0);
    expect(state.tasks).toEqual({});
  });

  it("orders active tasks by position", () => {
    const state = applyTaskResult(
      applyTaskResult(
        applyTaskResult(
          createBoardSyncState(),
          makeTask({ id: uuid(1), position: "b" })
        ),
        makeTask({ id: uuid(2), position: "0V" })
      ),
      makeTask({ id: uuid(3), position: "V" })
    );
    expect(activeTasks(state).map((t) => t.position)).toEqual(["0V", "V", "b"]);
  });
});
