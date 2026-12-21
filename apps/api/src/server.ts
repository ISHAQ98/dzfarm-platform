import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env, loadedEnvFile } from "./config/env.js";
import { markShuttingDown } from "./config/lifecycle.js";
import { logger } from "./config/logger.js";
import { secretWarnings } from "./config/secrets.js";

/** how long in-flight request get to finish after SIGTERM before the process exits anyway */
const DRAIN_TIMEOUT_MS = 10_000;

async function main() {
  for (const warning of secretWarnings()) {
    logger.warn({ check: "config" }, warning);
  }

  await connectDatabase();

  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(
      { env: loadedEnvFile ?? "process environment only" },
      `DzFarm API listening on http://localhost:${env.PORT}`,
    );
  });

  // Slow-client protection: limit the time allowed for requests and headers.
  server.requestTimeout = 60_000;
  server.headersTimeout = 20_000;

  // Longer than typical load-balancer idle timeouts.
  server.keepAliveTimeout = 65_000;
  server.maxRequestsPerSocket = 1000;

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    markShuttingDown(); // /health/ready -> 503 so the load balanced stopes routing here
    logger.info({ signal }, "Shutting down: draining connections");

    const force = setTimeout(() => {
      logger.error("Drain timed out; closing remaining connections");
      server.closeAllConnections();
      process.exit(1);
    }, DRAIN_TIMEOUT_MS);
    force.unref();

    // Stop acception connections; in-flight requests finish, then the allback runs

    server.close(async (error) => {
      if (error) logger.error({ err: error }, "HTTP server close failed");
      try {
        await disconnectDatabase();
        logger.info("MongoDB disconnected; bye");
        process.exit(error ? 1 : 0);
      } catch (dbError) {
        logger.error({ err: dbError }, "MongoDB disconnect failed");
        process.exit(1);
      }
    });
    // Idle keep-alive sockets would otherwise hold the server open until they time out
    server.closeIdleConnections();
  };
}

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

main().catch((error) => {
  logger.fatal({ err: error }, "API failed to start");
  process.exit(1);
});
