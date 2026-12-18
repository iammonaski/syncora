import type { BoardEvent, Task } from "../shared/schemas";
import type {
  BoardRepositoryPort,
  EngineTxPort,
  LockedBoard,
  NewBoardEvent,
} from "./ports";

function cloneTask(task: Task): Task {
  return {
    ...task,
    fieldVersions: { ...task.fieldVersions },
  };
}

function cloneEvent(event: BoardEvent): BoardEvent {
  return {
    ...event,
    patch: { ...event.patch },
  };
}

/**
 * In-memory implementation of `BoardRepositoryPort` for pure unit testing of the engine.
 */
export class InMemoryBoardRepository implements BoardRepositoryPort {
  private boards = new Map<string, LockedBoard>();
  private members = new Map<string, Set<string>>();
  private tasks = new Map<string, Map<string, Task>>();
  private events = new Map<string, BoardEvent[]>();
  private txChain: Promise<void> = Promise.resolve();

  createBoard(boardId: string, seq = 0): void {
    this.boards.set(boardId, { id: boardId, seq });
    if (!this.members.has(boardId)) {
      this.members.set(boardId, new Set());
    }
    if (!this.tasks.has(boardId)) {
      this.tasks.set(boardId, new Map());
    }
    if (!this.events.has(boardId)) {
      this.events.set(boardId, []);
    }
  }

  addMember(boardId: string, userId: string): void {
    let set = this.members.get(boardId);
    if (!set) {
      set = new Set();
      this.members.set(boardId, set);
    }
    set.add(userId);
  }

  removeMember(boardId: string, userId: string): void {
    this.members.get(boardId)?.delete(userId);
  }

  seedTask(task: Task): void {
    let boardTasks = this.tasks.get(task.boardId);
    if (!boardTasks) {
      boardTasks = new Map();
      this.tasks.set(task.boardId, boardTasks);
    }
    boardTasks.set(task.id, cloneTask(task));
  }

  seedEvent(event: BoardEvent): void {
    let boardEvents = this.events.get(event.boardId);
    if (!boardEvents) {
      boardEvents = [];
      this.events.set(event.boardId, boardEvents);
    }
    boardEvents.push(cloneEvent(event));
    const board = this.boards.get(event.boardId);
    if (board && event.seq > board.seq) {
      board.seq = event.seq;
    }
  }

  async runInTransaction<T>(fn: (tx: EngineTxPort) => Promise<T>): Promise<T> {
    const previous = this.txChain;
    let release!: () => void;
    this.txChain = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      const tx: EngineTxPort = {
        lockBoard: async (boardId) => {
          const board = this.boards.get(boardId);
          return board ? { ...board } : null;
        },
        isMember: async (boardId, userId) => this.isMember(boardId, userId),
        findEventByOpId: async (boardId, opId) => {
          const list = this.events.get(boardId) ?? [];
          const found = list.find((e) => e.opId === opId);
          return found ? cloneEvent(found) : null;
        },
        loadTask: async (boardId, taskId) => {
          const task = this.tasks.get(boardId)?.get(taskId);
          return task ? cloneTask(task) : null;
        },
        saveTask: async (task) => {
          let boardTasks = this.tasks.get(task.boardId);
          if (!boardTasks) {
            boardTasks = new Map();
            this.tasks.set(task.boardId, boardTasks);
          }
          boardTasks.set(task.id, cloneTask(task));
        },
        incrementBoardSeq: async (boardId) => {
          const board = this.boards.get(boardId);
          if (!board) {
            throw new Error(`Board not found: ${boardId}`);
          }
          board.seq += 1;
          return board.seq;
        },
        appendEvent: async (newEvent: NewBoardEvent) => {
          const stored: BoardEvent = {
            id: globalThis.crypto.randomUUID(),
            boardId: newEvent.boardId,
            seq: newEvent.seq,
            opId: newEvent.opId,
            actorId: newEvent.actorId,
            taskId: newEvent.taskId,
            type: newEvent.type,
            patch: { ...newEvent.patch },
            createdAt: new Date().toISOString(),
          };
          let list = this.events.get(newEvent.boardId);
          if (!list) {
            list = [];
            this.events.set(newEvent.boardId, list);
          }
          list.push(cloneEvent(stored));
          return stored;
        },
      };

      return await fn(tx);
    } finally {
      release();
    }
  }

  async isMember(boardId: string, userId: string): Promise<boolean> {
    return this.members.get(boardId)?.has(userId) ?? false;
  }

  async getBoardSeq(boardId: string): Promise<number | null> {
    const board = this.boards.get(boardId);
    return board ? board.seq : null;
  }

  async getEventsAfter(
    boardId: string,
    afterSeq: number
  ): Promise<BoardEvent[]> {
    const list = this.events.get(boardId) ?? [];
    return list
      .filter((e) => e.seq > afterSeq)
      .sort((a, b) => a.seq - b.seq)
      .map(cloneEvent);
  }

  async listActiveTasks(boardId: string): Promise<Task[]> {
    const boardTasks = this.tasks.get(boardId);
    if (!boardTasks) {
      return [];
    }
    return Array.from(boardTasks.values())
      .filter((t) => t.deletedAt === null)
      .map(cloneTask);
  }
}
