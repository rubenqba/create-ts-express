import server from "@server/app";
import { logger } from "@helper/logger";

import { writeSync } from "fs";
import { inspect } from "util";
import { Application } from "express";
import { environment } from "@config/environment";

function handleFatalError(context: string, error: unknown): void {
  const message = `${context}: ${inspect(error)}`;
  // Synchronous, so the error is visible even if the process exits before the logger flushes.
  writeSync(process.stderr.fd, `${message}\n`);
  logger.error(message);
  // The file transports write asynchronously: give them a moment before exiting.
  setTimeout(() => process.exit(1), 500);
}

process.on("uncaughtException", (e) => {
  handleFatalError("Uncaught exception", e);
});

process.on("unhandledRejection", (e) => {
  handleFatalError("Unhandled rejection", e);
});

async function startServer(): Promise<void> {
  const app: Application = await server.server();
  app.listen(environment.PORT, () => {
    logger.info(`Listening on port ${environment.PORT} in ${environment.NODE_ENV} mode`);
  });
}

startServer().catch((e) => {
  handleFatalError("Server failed to start", e);
});
