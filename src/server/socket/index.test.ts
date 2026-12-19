import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  io as createClient,
  type Socket as ClientSocket,
} from "socket.io-client";
import { InMemoryBoardRepository } from "@/engine/fake-port";
import type { BoardJoinPayload, BoardSyncPayload, Op } from "@/shared/schemas";
import { createSocketServer, type AppSocketServer } from "./index";
import type { SocketUser } from "./types";

const BOARD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_BOARD_ID = "22222222-2222-4222-8222-222222222222";
const ALICE: SocketUser = { id: "user-alice", name: "Alice", image: null };
const BOB: SocketUser = { id: "user-bob", name: "Bob", image: null };
const OUTSIDER: SocketUser = { id: "user-outsider", name: "Eve", image: null };

function uuid(n: number): string {
  return `aaaaaaaa-aaaa-4aaa-8aaa-${n.toString(16).padStart(12, "0")}`;
}

function waitFor<T>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 2000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);

    function onEvent(payload: T): void {
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(payload);
    }

    socket.on(event, onEvent);
  });
}

function emitWithAck<T>(
  socket: ClientSocket,
  event: string,
  payload: unknown
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Ack timeout: ${event}`)),
      2000
    );
    socket.emit(event, payload, (reply: T) => {
      clearTimeout(timer);
      resolve(reply);
    });
  });
}

async function connectClient(
  url: string,
  cookie: string
): Promise<ClientSocket> {
  const client = createClient(url, {
    transports: ["websocket"],
    reconnection: false,
    extraHeaders: { cookie },
  });

  await new Promise<void>((resolve, reject) => {
    client.once("connect", () => resolve());
    client.once("connect_error", (error) => reject(error));
  });

  return client;
}

describe("socket server", () => {
  let httpServer: HttpServer;
  let io: AppSocketServer;
  let repo: InMemoryBoardRepository;
  let url: string;
  const clients: ClientSocket[] = [];

  beforeEach(async () => {
    repo = new InMemoryBoardRepository();
    repo.createBoard(BOARD_ID);
    repo.addMember(BOARD_ID, ALICE.id);
    repo.addMember(BOARD_ID, BOB.id);
    repo.createBoard(OTHER_BOARD_ID);
    repo.addMember(OTHER_BOARD_ID, ALICE.id);

    httpServer = createServer();
    io = createSocketServer(httpServer, {
      authenticate: async (headers) => {
        const header = headers.cookie;
        if (!header) return null;
        const match = /user=([^;]+)/.exec(header);
        const userId = match?.[1];
        if (userId === ALICE.id) return ALICE;
        if (userId === BOB.id) return BOB;
        if (userId === OUTSIDER.id) return OUTSIDER;
        return null;
      },
      repo,
    });

    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const address = httpServer.address() as AddressInfo;
    url = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      client.disconnect();
    }
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });

  async function openSocket(user: SocketUser): Promise<ClientSocket> {
    const client = await connectClient(url, `user=${user.id}`);
    clients.push(client);
    return client;
  }

  it("rejects unauthenticated connections", async () => {
    await expect(connectClient(url, "")).rejects.toThrow();
  });

  it("rejects board:join for non-members without joining the room", async () => {
    const eve = await openSocket(OUTSIDER);
    const result = await emitWithAck<{ ok: boolean; reason?: string }>(
      eve,
      "board:join",
      { boardId: BOARD_ID, lastSeq: 0 } satisfies BoardJoinPayload
    );

    expect(result).toEqual({
      ok: false,
      boardId: BOARD_ID,
      reason: "not_member",
    });

    const alice = await openSocket(ALICE);
    const joined = await emitWithAck<{ ok: boolean }>(alice, "board:join", {
      boardId: BOARD_ID,
      lastSeq: 0,
    });
    expect(joined.ok).toBe(true);

    const applied = waitFor<{ seq: number }>(alice, "event:applied");
    const op: Op = {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(1),
      type: "task.create",
      patch: { title: "Hello", status: "todo" },
      baseVersions: {},
    };
    const result2 = await emitWithAck<{ status: string }>(
      alice,
      "op:submit",
      op
    );
    expect(result2.status).toBe("applied");
    expect((await applied).seq).toBe(1);

    // Eve never received the broadcast because she is not in the room.
    const eveReceived = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 250);
      eve.once("event:applied", () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
    expect(eveReceived).toBe(false);
  });

  it("serves board:sync on join and broadcasts applied ops to room members", async () => {
    const alice = await openSocket(ALICE);
    const bob = await openSocket(BOB);

    const aliceSync = waitFor<BoardSyncPayload>(alice, "board:sync");
    await emitWithAck(alice, "board:join", { boardId: BOARD_ID, lastSeq: 0 });
    expect(await aliceSync).toEqual({ boardId: BOARD_ID, events: [], seq: 0 });

    const bobSync = waitFor<BoardSyncPayload>(bob, "board:sync");
    await emitWithAck(bob, "board:join", { boardId: BOARD_ID, lastSeq: 0 });
    expect(await bobSync).toEqual({ boardId: BOARD_ID, events: [], seq: 0 });

    const bobEvent = waitFor<{ seq: number; task: { title: string } }>(
      bob,
      "event:applied"
    );
    const aliceEvent = waitFor<{ seq: number; task: { title: string } }>(
      alice,
      "event:applied"
    );

    const createOp: Op = {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(1),
      type: "task.create",
      patch: { title: "First task", status: "todo" },
      baseVersions: {},
    };
    const result = await emitWithAck<{ status: string; seq: number }>(
      alice,
      "op:submit",
      createOp
    );
    expect(result.status).toBe("applied");
    expect(result.seq).toBe(1);

    expect((await aliceEvent).task.title).toBe("First task");
    expect((await bobEvent).task.title).toBe("First task");

    const updateOp: Op = {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(1),
      type: "task.update",
      patch: { title: "Renamed" },
      baseVersions: { title: 1 },
    };
    const updateResult = await emitWithAck<{ status: string }>(
      bob,
      "op:submit",
      updateOp
    );
    expect(updateResult.status).toBe("applied");

    // Catch-up after seq 1 should return the update event.
    const catchup = waitFor<BoardSyncPayload>(bob, "board:sync");
    await emitWithAck(bob, "board:join", { boardId: BOARD_ID, lastSeq: 1 });
    const payload = await catchup;
    expect("events" in payload).toBe(true);
    if ("events" in payload) {
      expect(payload.events.map((e) => e.seq)).toEqual([2]);
      expect(payload.events[0].task.title).toBe("Renamed");
    }
  });

  it("acks conflict without broadcasting and acks invalid ops", async () => {
    const alice = await openSocket(ALICE);
    const bob = await openSocket(BOB);
    for (const client of [alice, bob]) {
      await emitWithAck(client, "board:join", {
        boardId: BOARD_ID,
        lastSeq: 0,
      });
    }

    const invalid = await emitWithAck<{ status: string; reason: string }>(
      alice,
      "op:submit",
      { opId: uuid(50), type: "task.update", patch: {} }
    );
    expect(invalid).toEqual({
      opId: uuid(50),
      status: "rejected",
      reason: "invalid",
    });

    const createOp: Op = {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(2),
      type: "task.create",
      patch: { title: "Base", status: "todo" },
      baseVersions: {},
    };
    const createBroadcast = waitFor<{ seq: number }>(bob, "event:applied");
    await emitWithAck(alice, "op:submit", createOp);
    expect((await createBroadcast).seq).toBe(1);

    const updateBroadcast = waitFor<{ seq: number }>(bob, "event:applied");
    await emitWithAck(alice, "op:submit", {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(2),
      type: "task.update",
      patch: { title: "Winner" },
      baseVersions: { title: 1 },
    } satisfies Op);
    // Drain earlier broadcasts so the counter below only sees the conflict attempt.
    expect((await updateBroadcast).seq).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 50));

    let bobEvents = 0;
    bob.on("event:applied", () => {
      bobEvents += 1;
    });

    const conflict = await emitWithAck<{
      status: string;
      conflicts: Record<string, unknown>;
    }>(bob, "op:submit", {
      opId: randomUUID(),
      boardId: BOARD_ID,
      taskId: uuid(2),
      type: "task.update",
      patch: { title: "Loser" },
      baseVersions: { title: 1 },
    } satisfies Op);
    expect(conflict.status).toBe("conflict");
    expect(conflict.conflicts).toHaveProperty("title");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(bobEvents).toBe(0);
  });
});
