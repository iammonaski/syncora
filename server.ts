import { createServer, type Server as HttpServer } from "node:http";
import { loadEnvConfig } from "@next/env";
import next from "next";

loadEnvConfig(process.cwd());

const hostname = "0.0.0.0";
const SHUTDOWN_HARD_TIMEOUT_MS = 15_000;
const HTTP_FORCE_CLOSE_MS = 2_000;

function closeHttpServer(server: HttpServer): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(forceTimer);
      resolve();
    };

    const forceTimer = setTimeout(() => {
      console.warn("[server] forcing remaining HTTP connections closed");
      server.closeAllConnections?.();
      finish();
    }, HTTP_FORCE_CLOSE_MS);

    server.close((error) => {
      if (error) {
        console.error("[server] HTTP server close error", error);
      }
      finish();
    });
    server.closeIdleConnections?.();
  });
}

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

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Syncora received ${signal}, shutting down`);

    const hardStop = setTimeout(() => {
      console.error(
        `[server] graceful shutdown timed out after ${SHUTDOWN_HARD_TIMEOUT_MS}ms`
      );
      process.exit(1);
    }, SHUTDOWN_HARD_TIMEOUT_MS);
    hardStop.unref();

    void (async () => {
      let exitCode = 0;

      // Stop accepting new HTTP connections and upgrades right away, but
      // flush collaboration documents before waiting on HTTP to finish.
      const httpClosed = closeHttpServer(httpServer);

      try {
        await collaboration.close();
      } catch (error) {
        exitCode = 1;
        console.error(
          "[server] failed to close collaboration server cleanly",
          error
        );
      }

      try {
        await httpClosed;
      } catch (error) {
        exitCode = 1;
        console.error("[server] failed to close HTTP server cleanly", error);
      }

      clearTimeout(hardStop);
      process.exit(exitCode);
    })();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  httpServer.listen(port, hostname, () => {
    console.log(`Syncora listening on http://${hostname}:${port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
