import { createServer } from "node:http";
import { loadEnvConfig } from "@next/env";
import next from "next";

loadEnvConfig(process.cwd());

const hostname = "0.0.0.0";

async function main(): Promise<void> {
  // Import app modules only after loadEnvConfig so module-level getEnv() calls
  // see .env values in dev and in the bundled production server.
  const { getEnv } = await import("./src/env");
  const { DrizzleBoardRepository } =
    await import("./src/server/db/board-repository");
  const { createSocketServer } = await import("./src/server/socket");
  const { authenticateSocket } = await import("./src/server/socket/auth");

  const env = getEnv();
  const dev = env.NODE_ENV !== "production";
  const port = env.PORT;

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const httpServer = createServer((req, res) => {
    void handle(req, res);
  });

  createSocketServer(httpServer, {
    authenticate: authenticateSocket,
    repo: new DrizzleBoardRepository(),
  });

  httpServer.listen(port, hostname, () => {
    console.log(`Syncora listening on http://${hostname}:${port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
