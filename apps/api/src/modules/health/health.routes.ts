import { Router } from "express";
import { isDatabaseReady } from "../../config/database.js";
import { firebaseConfigured, imageKitConfigured, sanityConfigured } from "../../config/env.js";
import { isShuttingDown } from "../../config/lifecycle.js";

export const healthRouter = Router();

/** Liveness - the process is up.  */

healthRouter.get("/", (_req, res) => {
  res.json({ success: true, data: { status: "ok", uptime: Math.round(process.uptime()) } });
});

/** Readiness - dependencies are reachable , 503 until MongoDb is connected a nd while shutting down */
healthRouter.get("/ready", (_req, res) => {
  const database = isDatabaseReady();
  const ready = database && !isShuttingDown();
  res.status(ready ? 200 : 503).json({
    success: ready,
    data: {
      database: database ? "connected " : "disconnected",
      auth: firebaseConfigured ? "configured" : "missing",
      uploads: imageKitConfigured ? "configured" : "missing",
      order: sanityConfigured ? "configured" : "missing",
    },
  });
});
