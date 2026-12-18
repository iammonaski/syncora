import { createServer } from "node:http";
import { loadEnvConfig } from "@next/env";
import next from "next";
import { getEnv } from "./src/env";
import { createSocketServer } from "./src/server/socket";

loadEnvConfig(process.cwd());

const env = getEnv();
const dev = env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = env.PORT;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function main(): Promise<void> {
  await app.prepare();

  const httpServer = createServer((req, res) => {
    void handle(req, res);
  });

  createSocketServer(httpServer);

  httpServer.listen(port, hostname, () => {
    console.log(`Syncora listening on http://${hostname}:${port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
