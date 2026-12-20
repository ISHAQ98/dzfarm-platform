import { Router } from "express";

export const healthRouter = Router();

/** Liveness - the process is up.  */

healthRouter.get("/", (_req, res) => {
  res.json({ success: true, data: { status: "ok", uptime: Math.round(process.uptime()) } });
});
