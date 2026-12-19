import type { IncomingHttpHeaders } from "node:http";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "@/server/auth";
import type { SocketUser } from "./types";

/** Resolve the Better Auth session from the Socket.IO handshake cookie. */
export async function authenticateSocket(
  headers: IncomingHttpHeaders
): Promise<SocketUser | null> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(headers),
  });

  if (!session?.user) {
    return null;
  }

  return {
    id: session.user.id,
    name: session.user.name,
    image: session.user.image ?? null,
  };
}
