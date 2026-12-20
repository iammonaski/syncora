import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { Hocuspocus } from "@hocuspocus/server";
import type { CollabContext } from "./auth";
import { registerClientSocket, unregisterClientSocket } from "./connections";
import { destroyHocuspocus, getHocuspocus } from "./hocuspocus";

export const COLLAB_PATH = "/collab";

/** How long to wait for WebSocket close handshakes before terminating. */
const SOCKET_CLOSE_GRACE_MS = 1_000;

function toRequest(req: IncomingMessage): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }

  const host = req.headers.host ?? "localhost";
  const url = `http://${host}${req.url ?? COLLAB_PATH}`;
  return new Request(url, {
    method: req.method ?? "GET",
    headers,
  });
}

function toUint8Array(data: RawData): Uint8Array {
  if (Array.isArray(data)) {
    return new Uint8Array(Buffer.concat(data));
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function getPathname(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? "/", "http://localhost").pathname;
  } catch {
    return null;
  }
}

async function closeWebSocketServer(wss: WebSocketServer): Promise<void> {
  for (const client of wss.clients) {
    try {
      if (
        client.readyState === WebSocket.OPEN ||
        client.readyState === WebSocket.CONNECTING
      ) {
        client.close(1001, "server-shutdown");
      }
    } catch (error) {
      console.error("[collab] failed to close WebSocket client", error);
      try {
        client.terminate();
      } catch (terminateError) {
        console.error(
          "[collab] failed to terminate WebSocket client",
          terminateError
        );
      }
    }
  }

  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve();
    };

    const timer = setTimeout(() => {
      console.warn("[collab] terminating lingering WebSocket clients");
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch (error) {
          console.error(
            "[collab] failed to terminate lingering WebSocket client",
            error
          );
        }
      }
      finish();
    }, SOCKET_CLOSE_GRACE_MS);

    try {
      wss.close((error) => {
        if (error) {
          console.error("[collab] failed to close WebSocket server", error);
        }
        finish();
      });
    } catch (error) {
      console.error("[collab] failed to close WebSocket server", error);
      finish();
    }
  });
}

export interface CollaborationServer {
  wss: WebSocketServer;
  close: () => Promise<void>;
}

/**
 * Attach Hocuspocus to an existing HTTP server through a `ws` server in
 * noServer mode. Only upgrades to `/collab` are handled here; every other
 * upgrade is left untouched for Next.js.
 */
export function attachCollaboration(
  httpServer: HttpServer,
  hocuspocus: Hocuspocus<CollabContext> = getHocuspocus()
): CollaborationServer {
  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (
    req: IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer
  ) => {
    if (getPathname(req) !== COLLAB_PATH) {
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      wss.emit("connection", ws, req);
    });
  };

  httpServer.on("upgrade", onUpgrade);

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const request = toRequest(req);
    registerClientSocket(hocuspocus, request, ws);
    const connection = hocuspocus.handleConnection(ws, request);

    ws.on("message", (data: RawData) => {
      connection.handleMessage(toUint8Array(data));
    });

    ws.on("pong", () => {
      connection.touch();
    });

    ws.on("close", (code: number, reason: Buffer) => {
      unregisterClientSocket(hocuspocus, ws);
      connection.handleClose({ code, reason: reason.toString() });
    });

    ws.on("error", (error: Error) => {
      console.error("[collab] WebSocket error:", error);
    });
  });

  let closePromise: Promise<void> | undefined;

  return {
    wss,
    close: () => {
      closePromise ??= (async () => {
        httpServer.off("upgrade", onUpgrade);

        let failure: unknown;
        try {
          // Closes connections, flushes pending stores, unloads documents and
          // runs destroy hooks. Hocuspocus does not close the underlying ws
          // sockets, so close those afterwards.
          await destroyHocuspocus(hocuspocus);
        } catch (error) {
          failure = error;
          console.error(
            "[collab] failed to flush documents during shutdown",
            error
          );
        }

        try {
          await closeWebSocketServer(wss);
        } catch (error) {
          failure ??= error;
          console.error(
            "[collab] failed to close WebSocket server during shutdown",
            error
          );
        }

        if (failure !== undefined) {
          throw failure;
        }
      })();
      return closePromise;
    },
  };
}
