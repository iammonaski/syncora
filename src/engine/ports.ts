import type { BoardEvent, OpType, Task } from "../shared/schemas";

export interface LockedBoard {
  id: string;
  seq: number;
}

export interface NewBoardEvent {
  boardId: string;
  seq: number;
  opId: string;
  actorId: string;
  taskId: string;
  type: OpType;
  patch: Record<string, unknown>;
}

export interface EngineTxPort {
  /** Lock the board row (`SELECT ... FOR UPDATE`) for serialized writes. */
  lockBoard(boardId: string): Promise<LockedBoard | null>;

  /** Return true if `userId` is a member of `boardId`. */
  isMember(boardId: string, userId: string): Promise<boolean>;

  /** Find a previously applied event by `(boardId, opId)` for idempotency. */
  findEventByOpId(boardId: string, opId: string): Promise<BoardEvent | null>;

  /** Load a task by `(boardId, taskId)` including soft-deleted tasks. */
  loadTask(boardId: string, taskId: string): Promise<Task | null>;

  /** Insert or update a task row. */
  saveTask(task: Task): Promise<void>;

  /** Atomically increment `boards.seq` and return the new `seq`. */
  incrementBoardSeq(boardId: string): Promise<number>;

  /** Append a new event to `board_events` and return the stored record. */
  appendEvent(event: NewBoardEvent): Promise<BoardEvent>;
}

export interface BoardRepositoryPort {
  /** Run `fn` inside an interactive database transaction. */
  runInTransaction<T>(fn: (tx: EngineTxPort) => Promise<T>): Promise<T>;

  /** Return true if `userId` is a member of `boardId`. */
  isMember(boardId: string, userId: string): Promise<boolean>;

  /** Return the current board `seq`, or `null` if the board does not exist. */
  getBoardSeq(boardId: string): Promise<number | null>;

  /** Return events with `seq > afterSeq` ordered by `seq` ascending. */
  getEventsAfter(boardId: string, afterSeq: number): Promise<BoardEvent[]>;

  /** Return all non-deleted tasks for `boardId`. */
  listActiveTasks(boardId: string): Promise<Task[]>;
}
