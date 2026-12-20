import express, { type Express } from "express";

import { healthRouter } from "./modules/health/health.routes.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb", strict: true }));

  app.use("/health", healthRouter);

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      data: {
        name: "DzFarm API",
        version: "v1",
        health: "/health",
      },
    });
  });

  return app;
}
