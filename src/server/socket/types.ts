import type { IncomingHttpHeaders } from "node:http";

export interface SocketUser {
  id: string;
  name: string;
  image: string | null;
}

export interface SocketData {
  user: SocketUser;
  boardIds: Set<string>;
}

export type SocketAuthenticator = (
  headers: IncomingHttpHeaders
) => Promise<SocketUser | null>;
