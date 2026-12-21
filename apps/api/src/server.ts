import { createApp } from "./app.js";
import { env, loadedEnvFile } from "./config/env.js";
import { logger } from "./config/logger.js";
import { secretWarnings } from "./config/secrets.js";

async function main() {
  for (const warning of secretWarnings()) {
    logger.warn({ check: "config" }, warning);
  }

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
}

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

main().catch((error) => {
  logger.fatal({ err: error }, "API failed to start");
  process.exit(1);
});
// const PORT = Number(process.env.PORT ?? 8000);

// const app = createApp();
// app.listen(PORT, () => {
//   console.info(`DzFarm API listening on http://localhost:${PORT}`);
// });
