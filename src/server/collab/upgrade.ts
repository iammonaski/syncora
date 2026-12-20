import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, type WebSocket, type RawData } from "ws";
import type { Hocuspocus } from "@hocuspocus/server";
import type { CollabContext } from "./auth";
import { getHocuspocus } from "./hocuspocus";

export const COLLAB_PATH = "/collab";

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
    const connection = hocuspocus.handleConnection(ws, toRequest(req));

    ws.on("message", (data: RawData) => {
      connection.handleMessage(toUint8Array(data));
    });

    ws.on("pong", () => {
      connection.touch();
    });

    ws.on("close", (code: number, reason: Buffer) => {
      connection.handleClose({ code, reason: reason.toString() });
    });

    ws.on("error", (error: Error) => {
      console.error("[collab] WebSocket error:", error);
    });
  });

  return {
    wss,
    close: async () => {
      httpServer.off("upgrade", onUpgrade);
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
