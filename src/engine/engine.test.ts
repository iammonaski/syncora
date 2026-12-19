import { beforeEach, describe, expect, it } from "vitest";
import type { Op } from "../shared/schemas";
import { applyOp, getBoardSync } from "./engine";
import { InMemoryBoardRepository } from "./fake-port";
import { generateKeyBetween } from "./fractional-index";

const BOARD_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID_2 = "22222222-2222-4222-8222-222222222222";
const USER_1 = "user-1";
const USER_2 = "user-2";
const OUTSIDER = "user-outsider";

function uuid(n: number): string {
  const hex = n.toString(16).padStart(12, "0");
  return `aaaaaaaa-aaaa-4aaa-8aaa-${hex}`;
}

describe("collaboration engine", () => {
  let repo: InMemoryBoardRepository;

  beforeEach(() => {
    repo = new InMemoryBoardRepository();
    repo.createBoard(BOARD_ID);
    repo.addMember(BOARD_ID, USER_1);
    repo.addMember(BOARD_ID, USER_2);
  });

  async function createTask(
    taskId = uuid(1),
    opId = uuid(100),
    position?: string
  ) {
    const op: Op = {
      opId,
      boardId: BOARD_ID,
      taskId,
      type: "task.create",
      patch: {
        title: "Initial title",
        description: "Initial description",
        status: "todo",
        ...(position ? { position } : {}),
      },
      baseVersions: {},
    };
    return applyOp(repo, USER_1, op);
  }

  it("applies a valid update and bumps only the patched field versions", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    const { result, event } = await applyOp(repo, USER_1, {
      opId: uuid(101),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Updated title" },
      baseVersions: { title: 1 },
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") throw new Error("Expected applied");

    expect(result.seq).toBe(2);
    expect(result.task.title).toBe("Updated title");
    expect(result.task.description).toBe("Initial description");
    expect(result.task.fieldVersions).toEqual({
      title: 2,
      description: 1,
      status: 1,
      assigneeId: 1,
      dueAt: 1,
      position: 1,
    });
    expect(event).not.toBeNull();
    expect(event?.seq).toBe(2);
    expect(event?.patch).toEqual({ title: "Updated title" });
  });

  it("same op submitted twice returns duplicate and applies once", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    const op: Op = {
      opId: uuid(102),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Once" },
      baseVersions: { title: 1 },
    };

    const first = await applyOp(repo, USER_1, op);
    const second = await applyOp(repo, USER_1, op);

    expect(first.result.status).toBe("applied");
    expect(first.event).not.toBeNull();

    expect(second.result.status).toBe("duplicate");
    expect(second.event).toBeNull();
    if (second.result.status !== "duplicate")
      throw new Error("Expected duplicate");
    expect(second.result.seq).toBe(2);
    expect(second.result.task.title).toBe("Once");
    expect(second.result.task.fieldVersions.title).toBe(2);
    expect(await repo.getBoardSeq(BOARD_ID)).toBe(2);
  });

  it("different-field edits at the same base both succeed", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    const editTitle = await applyOp(repo, USER_1, {
      opId: uuid(103),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "New title" },
      baseVersions: { title: 1 },
    });

    const editDescription = await applyOp(repo, USER_2, {
      opId: uuid(104),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { description: "New description" },
      baseVersions: { description: 1 },
    });

    expect(editTitle.result.status).toBe("applied");
    expect(editDescription.result.status).toBe("applied");
    if (editDescription.result.status !== "applied") {
      throw new Error("Expected applied");
    }

    expect(editDescription.result.task.title).toBe("New title");
    expect(editDescription.result.task.description).toBe("New description");
    expect(editDescription.result.task.fieldVersions.title).toBe(2);
    expect(editDescription.result.task.fieldVersions.description).toBe(2);
  });

  it("same-field stale edit returns conflict and changes nothing", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    await applyOp(repo, USER_1, {
      opId: uuid(105),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Winner" },
      baseVersions: { title: 1 },
    });

    const stale = await applyOp(repo, USER_2, {
      opId: uuid(106),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Stale" },
      baseVersions: { title: 1 },
    });

    expect(stale.event).toBeNull();
    expect(stale.result.status).toBe("conflict");
    if (stale.result.status !== "conflict")
      throw new Error("Expected conflict");

    expect(stale.result.conflicts).toEqual({
      title: { current: "Winner", version: 2 },
    });
    expect(stale.result.task.title).toBe("Winner");
    expect(await repo.getBoardSeq(BOARD_ID)).toBe(2);
  });

  it("multi-field op with one stale field applies nothing", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    await applyOp(repo, USER_1, {
      opId: uuid(107),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Updated by user 1" },
      baseVersions: { title: 1 },
    });

    const multi = await applyOp(repo, USER_2, {
      opId: uuid(108),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: {
        title: "Stale title",
        description: "Fresh description that must not apply",
      },
      baseVersions: { title: 1, description: 1 },
    });

    expect(multi.event).toBeNull();
    expect(multi.result.status).toBe("conflict");
    if (multi.result.status !== "conflict")
      throw new Error("Expected conflict");

    expect(multi.result.conflicts).toEqual({
      title: { current: "Updated by user 1", version: 2 },
    });
    expect(multi.result.task.title).toBe("Updated by user 1");
    expect(multi.result.task.description).toBe("Initial description");
    expect(multi.result.task.fieldVersions.description).toBe(1);
    expect(await repo.getBoardSeq(BOARD_ID)).toBe(2);
  });

  it("edit of a deleted task is rejected", async () => {
    const taskId = uuid(1);
    await createTask(taskId);

    const del = await applyOp(repo, USER_1, {
      opId: uuid(109),
      boardId: BOARD_ID,
      taskId,
      type: "task.delete",
      patch: {},
      baseVersions: {},
    });
    expect(del.result.status).toBe("applied");

    const editAfterDelete = await applyOp(repo, USER_2, {
      opId: uuid(110),
      boardId: BOARD_ID,
      taskId,
      type: "task.update",
      patch: { title: "Too late" },
      baseVersions: { title: 1 },
    });

    expect(editAfterDelete.event).toBeNull();
    expect(editAfterDelete.result).toEqual({
      opId: uuid(110),
      status: "rejected",
      reason: "task_deleted",
    });
  });

  it("non-member is rejected", async () => {
    const { result, event } = await applyOp(repo, OUTSIDER, {
      opId: uuid(111),
      boardId: BOARD_ID,
      taskId: uuid(1),
      type: "task.create",
      patch: { title: "Unauthorized", status: "todo" },
      baseVersions: {},
    });

    expect(event).toBeNull();
    expect(result).toEqual({
      opId: uuid(111),
      status: "rejected",
      reason: "not_member",
    });
    expect(await repo.getBoardSeq(BOARD_ID)).toBe(0);
  });

  it("seq is strictly increasing and gap-free per board", async () => {
    repo.createBoard(BOARD_ID_2);
    repo.addMember(BOARD_ID_2, USER_1);

    const results = await Promise.all([
      applyOp(repo, USER_1, {
        opId: uuid(201),
        boardId: BOARD_ID,
        taskId: uuid(11),
        type: "task.create",
        patch: { title: "B1-1", status: "todo" },
        baseVersions: {},
      }),
      applyOp(repo, USER_1, {
        opId: uuid(202),
        boardId: BOARD_ID,
        taskId: uuid(12),
        type: "task.create",
        patch: { title: "B1-2", status: "todo" },
        baseVersions: {},
      }),
      applyOp(repo, USER_1, {
        opId: uuid(203),
        boardId: BOARD_ID_2,
        taskId: uuid(13),
        type: "task.create",
        patch: { title: "B2-1", status: "todo" },
        baseVersions: {},
      }),
      applyOp(repo, USER_1, {
        opId: uuid(204),
        boardId: BOARD_ID,
        taskId: uuid(14),
        type: "task.create",
        patch: { title: "B1-3", status: "todo" },
        baseVersions: {},
      }),
    ]);

    const b1Seqs = results
      .filter((r) => r.event?.boardId === BOARD_ID)
      .map((r) => r.event?.seq);
    const b2Seqs = results
      .filter((r) => r.event?.boardId === BOARD_ID_2)
      .map((r) => r.event?.seq);

    expect(b1Seqs).toEqual([1, 2, 3]);
    expect(b2Seqs).toEqual([1]);
  });

  it("move produces a valid fractional position between neighbours", async () => {
    const posA = generateKeyBetween(null, null);
    const posC = generateKeyBetween(posA, null);
    const posBetween = generateKeyBetween(posA, posC);

    await createTask(uuid(1), uuid(301), posA);
    await createTask(uuid(2), uuid(302), posC);
    await createTask(uuid(3), uuid(303), generateKeyBetween(posC, null));

    const moved = await applyOp(repo, USER_1, {
      opId: uuid(304),
      boardId: BOARD_ID,
      taskId: uuid(3),
      type: "task.move",
      patch: { status: "doing", position: posBetween },
      baseVersions: { status: 1, position: 1 },
    });

    expect(moved.result.status).toBe("applied");
    if (moved.result.status !== "applied") throw new Error("Expected applied");

    expect(moved.result.task.status).toBe("doing");
    expect(moved.result.task.position).toBe(posBetween);
    expect(posA < moved.result.task.position).toBe(true);
    expect(moved.result.task.position < posC).toBe(true);
    expect(moved.result.task.fieldVersions.status).toBe(2);
    expect(moved.result.task.fieldVersions.position).toBe(2);
  });

  it("create with an existing taskId is idempotent", async () => {
    const taskId = uuid(1);
    const first = await createTask(taskId, uuid(401));
    expect(first.result.status).toBe("applied");

    const second = await createTask(taskId, uuid(402));
    expect(second.event).toBeNull();
    expect(second.result.status).toBe("duplicate");
    if (second.result.status !== "duplicate") {
      throw new Error("Expected duplicate");
    }
    expect(second.result.seq).toBe(1);
    expect(second.result.task.id).toBe(taskId);
    expect(await repo.getBoardSeq(BOARD_ID)).toBe(1);
  });

  it("rejects invalid op payloads", async () => {
    const invalidOp = {
      opId: uuid(501),
      boardId: BOARD_ID,
      taskId: uuid(1),
      type: "task.update",
      patch: {},
      baseVersions: {},
    } as unknown as Op;

    const { result, event } = await applyOp(repo, USER_1, invalidOp);
    expect(event).toBeNull();
    expect(result).toEqual({
      opId: uuid(501),
      status: "rejected",
      reason: "invalid",
    });
  });

  it("rejects updates to a missing task", async () => {
    const { result, event } = await applyOp(repo, USER_1, {
      opId: uuid(502),
      boardId: BOARD_ID,
      taskId: uuid(999),
      type: "task.update",
      patch: { title: "Missing" },
      baseVersions: { title: 1 },
    });

    expect(event).toBeNull();
    expect(result).toEqual({
      opId: uuid(502),
      status: "rejected",
      reason: "task_not_found",
    });
  });
});

describe("getBoardSync", () => {
  let repo: InMemoryBoardRepository;

  beforeEach(() => {
    repo = new InMemoryBoardRepository();
    repo.createBoard(BOARD_ID);
    repo.addMember(BOARD_ID, USER_1);
  });

  it("returns null for non-member or missing board", async () => {
    expect(await getBoardSync(repo, OUTSIDER, BOARD_ID, 0)).toBeNull();
    expect(await getBoardSync(repo, USER_1, BOARD_ID_2, 0)).toBeNull();
  });

  it("returns incremental events with resulting tasks when gap <= 500", async () => {
    const taskId = uuid(1);
    const deletedTaskId = uuid(2);

    await applyOp(repo, USER_1, {
      opId: uuid(601),
      boardId: BOARD_ID,
      taskId,
      type: "task.create",
      patch: { title: "Active task", status: "todo" },
      baseVersions: {},
    });

    await applyOp(repo, USER_1, {
      opId: uuid(602),
      boardId: BOARD_ID,
      taskId: deletedTaskId,
      type: "task.create",
      patch: { title: "To delete", status: "todo" },
      baseVersions: {},
    });

    await applyOp(repo, USER_1, {
      opId: uuid(603),
      boardId: BOARD_ID,
      taskId: deletedTaskId,
      type: "task.delete",
      patch: {},
      baseVersions: {},
    });

    const sync = await getBoardSync(repo, USER_1, BOARD_ID, 1);
    expect(sync).not.toBeNull();
    if (!sync || !("events" in sync)) {
      throw new Error("Expected incremental events sync payload");
    }

    expect(sync.boardId).toBe(BOARD_ID);
    expect(sync.seq).toBe(3);
    expect(sync.events).toHaveLength(2);
    expect(sync.events[0].seq).toBe(2);
    expect(sync.events[1].seq).toBe(3);
    expect(sync.events[1].task.id).toBe(deletedTaskId);
    expect(sync.events[1].task.deletedAt).not.toBeNull();
  });

  it("returns the current seq when there are no new events", async () => {
    const sync = await getBoardSync(repo, USER_1, BOARD_ID, 0);
    expect(sync).toEqual({ boardId: BOARD_ID, events: [], seq: 0 });
  });

  it("returns full active snapshot when gap > 500", async () => {
    const taskId = uuid(1);
    await applyOp(repo, USER_1, {
      opId: uuid(701),
      boardId: BOARD_ID,
      taskId,
      type: "task.create",
      patch: { title: "Surviving task", status: "doing" },
      baseVersions: {},
    });

    for (let seq = 2; seq <= 501; seq++) {
      repo.seedEvent({
        id: uuid(1000 + seq),
        boardId: BOARD_ID,
        seq,
        opId: uuid(2000 + seq),
        actorId: USER_1,
        taskId,
        type: "task.update",
        patch: { title: `Title ${seq}` },
        createdAt: new Date().toISOString(),
      });
    }

    const sync = await getBoardSync(repo, USER_1, BOARD_ID, 0);
    expect(sync).not.toBeNull();
    if (!sync || !("snapshot" in sync)) {
      throw new Error("Expected snapshot sync payload");
    }

    expect(sync.boardId).toBe(BOARD_ID);
    expect(sync.seq).toBe(501);
    expect(sync.snapshot).toHaveLength(1);
    expect(sync.snapshot[0].id).toBe(taskId);
  });
});
