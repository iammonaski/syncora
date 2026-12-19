import type {
  AppliedBoardEvent,
  BoardSyncPayload,
  Task,
} from "@/shared/schemas";

export interface BoardSyncState {
  /** Last contiguous board seq applied locally, or null before the first sync. */
  lastSeq: number | null;
  /** Latest known state of every task seen on this board, including soft-deleted ones. */
  tasks: Record<string, Task>;
  /** Op ids already reflected in local state, used to skip duplicate deliveries. */
  seenOpIds: string[];
  /** True when a gap was detected and the caller should request catch-up. */
  needsCatchUp: boolean;
}

export function createBoardSyncState(): BoardSyncState {
  return {
    lastSeq: null,
    tasks: {},
    seenOpIds: [],
    needsCatchUp: false,
  };
}

function withTask(
  tasks: Record<string, Task>,
  task: Task
): Record<string, Task> {
  return { ...tasks, [task.id]: task };
}

function applyEvent(
  state: BoardSyncState,
  event: AppliedBoardEvent
): BoardSyncState {
  if (state.seenOpIds.includes(event.opId)) {
    return state;
  }

  return {
    ...state,
    tasks: withTask(state.tasks, event.task),
    seenOpIds: [...state.seenOpIds, event.opId],
  };
}

/** Apply a `board:sync` payload (incremental events or full snapshot). */
export function applyBoardSync(
  state: BoardSyncState,
  payload: BoardSyncPayload
): BoardSyncState {
  if ("snapshot" in payload) {
    const tasks: Record<string, Task> = {};
    for (const task of payload.snapshot) {
      tasks[task.id] = task;
    }
    return {
      lastSeq: payload.seq,
      tasks,
      seenOpIds: [],
      needsCatchUp: false,
    };
  }

  let next: BoardSyncState = {
    ...state,
    needsCatchUp: false,
  };

  for (const event of payload.events) {
    if (next.lastSeq !== null && event.seq <= next.lastSeq) {
      continue;
    }
    next = applyEvent(next, event);
    next = { ...next, lastSeq: event.seq };
  }

  return {
    ...next,
    lastSeq: Math.max(next.lastSeq ?? 0, payload.seq),
  };
}

/** Apply an `event:applied` broadcast, detecting gaps and duplicates. */
export function applyRemoteEvent(
  state: BoardSyncState,
  event: AppliedBoardEvent
): BoardSyncState {
  if (state.seenOpIds.includes(event.opId)) {
    return state;
  }

  if (state.lastSeq === null) {
    // Not synced yet: catch-up on join will cover this event.
    return state;
  }

  if (event.seq <= state.lastSeq) {
    return state;
  }

  if (event.seq > state.lastSeq + 1) {
    return { ...state, needsCatchUp: true };
  }

  return {
    ...applyEvent(state, event),
    lastSeq: event.seq,
    needsCatchUp: false,
  };
}

/** Replace a task from an op ack without advancing `lastSeq`. */
export function applyTaskResult(
  state: BoardSyncState,
  task: Task
): BoardSyncState {
  return {
    ...state,
    tasks: withTask(state.tasks, task),
  };
}

/** Active (non-deleted) tasks ordered by position, ASCII / COLLATE "C" style. */
export function activeTasks(state: BoardSyncState): Task[] {
  return Object.values(state.tasks)
    .filter((task) => task.deletedAt === null)
    .sort((a, b) =>
      a.position < b.position ? -1 : a.position > b.position ? 1 : 0
    );
}
