import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "../../shared/events";
import { echoPayloadSchema } from "../../shared/schemas";

export type AppSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents
>;

/** Attach Socket.IO to the HTTP server and register M0 handlers. */
export function createSocketServer(httpServer: HttpServer): AppSocketServer {
  const io: AppSocketServer = new Server(httpServer, {
    cors: {
      origin: false,
    },
  });

  io.on("connection", (socket) => {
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
  });

  return io;
}
