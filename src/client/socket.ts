"use client";

import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@/shared/events";

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;

/** Return the shared Socket.IO client instance for the current origin. */
export function getSocket(): AppSocket {
  if (!socket) {
    socket = io({
      autoConnect: true,
      withCredentials: true,
    });
  }
  return socket;
}
