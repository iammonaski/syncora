import type { EchoPayload, EchoReply } from "./schemas";

export interface ClientToServerEvents {
  echo: (payload: EchoPayload, ack: (reply: EchoReply) => void) => void;
}

export type ServerToClientEvents = Record<string, never>;
