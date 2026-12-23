import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLimiter, rateLimitSettings } from "../src/middleware/rate-limit.js";

rateLimitSettings.enabled = true;

/** limited app build a tiny app with one limited route: three requests per minute */

function limitedApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use((req, _res, next) => {
    (req as unknown as { id: string }).id = "test-request";
    next();
  });
  app.get("/ping", createLimiter({ name: "ping", windowMs: 60_000, limit: 3 }), (_req, res) => {
    res.json({ success: true, data: "pong" });
  });
  return app;
}

describe("rate limits", () => {
  it("answer 429 with the error envelope once the budget is spent", async () => {
    const app = limitedApp();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app).get("/ping").expect(200);
    }
    const limited = await request(app).get("/ping").expect(429);
    expect(limited.body).toMatchObject({
      success: false,
      error: { code: "RATE_LIMITED", details: { policy: "ping", limit: 3 } },
    });
    expect(limited.body.error.requestId).toBe("test-request");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    expect(limited.headers["ratelimit-policy"]).toContain("ping");
  });

  it("count each client separately", async () => {
    const app = limitedApp();
    const from = (ip: string) => request(app).get("/ping").set("X-Forwarded-For", ip);

    for (let attempt = 0; attempt < 3; attempt += 1) await from("203.0.113.7").expect(200);

    await from("203.0.113.7").expect(429);

    // Another client still has its whole budget.
    await from("203.0.113.8").expect(200);
  });

  it("limit every /api request in the real app, and nothing outside it", async () => {
    const app = createApp();
    const api = await request(app).get("/api/v1/nope").expect(404);
    expect(api.headers["ratelimit-policy"]).toContain("global");
    const health = await request(app).get("/health").expect(200);
    expect(health.headers["ratelimit-policy"]).toBeUndefined();
  });
});
