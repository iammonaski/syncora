import { createServer } from "node:http";
import { loadEnvConfig } from "@next/env";
import next from "next";

loadEnvConfig(process.cwd());

const hostname = "0.0.0.0";

async function main(): Promise<void> {
  // Import app modules only after loadEnvConfig so module-level getEnv() calls
  // see .env values in dev and in the bundled production server.
  const { getEnv } = await import("./src/env");
  const { attachCollaboration } = await import("./src/server/collab");

  const env = getEnv();
  const dev = env.NODE_ENV !== "production";
  const port = env.PORT;

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const httpServer = createServer((req, res) => {
    void handle(req, res);
  });

  const collaboration = attachCollaboration(httpServer);

  const shutdown = () => {
    void collaboration.close().finally(() => {
      httpServer.close();
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  httpServer.listen(port, hostname, () => {
    console.log(`Syncora listening on http://${hostname}:${port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
