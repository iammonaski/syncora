import type { Server as HttpServer } from "node:http";
import { Server, type DefaultEventsMap } from "socket.io";
import { applyOp, getBoardSync } from "@/engine/engine";
import type { BoardRepositoryPort } from "@/engine/ports";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@/shared/events";
import {
  boardJoinSchema,
  echoPayloadSchema,
  opSchema,
  type BoardJoinPayload,
  type BoardJoinResult,
  type OpResult,
} from "@/shared/schemas";
import { boardRoom } from "./rooms";
import type { SocketAuthenticator, SocketData } from "./types";

export type AppSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketData
>;

export interface SocketServerDeps {
  authenticate: SocketAuthenticator;
  repo: BoardRepositoryPort;
  logError?: (error: unknown, context: string) => void;
}

function getRawOpId(op: unknown): string {
  if (typeof op !== "object" || op === null || !("opId" in op)) {
    return "";
  }
  const value = (op as { opId?: unknown }).opId;
  return typeof value === "string" ? value : "";
}

/**
 * Attach Socket.IO to the HTTP server:
 * authenticate from the handshake cookie, join board rooms after membership
 * checks, serve catch-up sync, and apply ops with ack + broadcast.
 */
export function createSocketServer(
  httpServer: HttpServer,
  deps: SocketServerDeps
): AppSocketServer {
  const logError =
    deps.logError ??
    ((error: unknown, context: string) => {
      console.error(`[socket] ${context} failed:`, error);
    });

  const io: AppSocketServer = new Server(httpServer, {
    cors: {
      origin: false,
    },
  });

  io.use((socket, next) => {
    void (async () => {
      try {
        const user = await deps.authenticate(socket.handshake.headers);
        if (!user) {
          next(new Error("unauthorized"));
          return;
        }
        socket.data.user = user;
        socket.data.boardIds = new Set<string>();
        next();
      } catch (error) {
        logError(error, "authenticate");
        next(new Error("unauthorized"));
      }
    })();
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;

    socket.on("echo", (payload, ack) => {
      const parsed = echoPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          message: "Invalid echo payload",
          timestamp: new Date().toISOString(),
        });
        return;
      }

      ack?.({
        ok: true,
        message: parsed.data.message,
        timestamp: new Date().toISOString(),
      });
    });

    socket.on(
      "board:join",
      async (
        payload: BoardJoinPayload,
        ack?: (result: BoardJoinResult) => void
      ) => {
        const parsed = boardJoinSchema.safeParse(payload);
        if (!parsed.success) {
          ack?.({ ok: false, reason: "invalid" });
          return;
        }

        const { boardId, lastSeq } = parsed.data;
        try {
          const sync = await getBoardSync(deps.repo, user.id, boardId, lastSeq);
          if (!sync) {
            ack?.({ ok: false, boardId, reason: "not_member" });
            return;
          }

          await socket.join(boardRoom(boardId));
          socket.data.boardIds.add(boardId);
          socket.emit("board:sync", sync);
          ack?.({ ok: true, boardId });
        } catch (error) {
          logError(error, "board:join");
          ack?.({ ok: false, boardId, reason: "error" });
        }
      }
    );

    socket.on("op:submit", async (op, ack) => {
      const parsed = opSchema.safeParse(op);
      if (!parsed.success) {
        const result: OpResult = {
          opId: getRawOpId(op),
          status: "rejected",
          reason: "invalid",
        };
        ack(result);
        return;
      }

      try {
        const { result, event } = await applyOp(
          deps.repo,
          user.id,
          parsed.data
        );

        if (result.status === "applied" && event) {
          io.to(boardRoom(result.task.boardId)).emit("event:applied", {
            ...event,
            task: result.task,
          });
        }

        ack(result);
      } catch (error) {
        logError(error, "op:submit");
        ack({
          opId: parsed.data.opId,
          status: "rejected",
          reason: "error",
        });
      }
    });
  });

  return io;
}
