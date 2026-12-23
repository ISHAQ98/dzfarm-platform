import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { findUnsafeKey, requestTimeout } from "../src/middleware/security.js";

const app = createApp();
/** No route answers here yet : every /api request reacjes the middleware, then a 404. */
const ANY_API_PATH = "/api/v1/anything";

describe("headers", () => {
  it("sends strict security headers on the JSON API", async () => {
    const res = await request(app).get("/health").expect(200);
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");

    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    // expect(res.headers["cross-origin-resource-policy"]).toBe("same-site");
    expect(res.headers["cross-origin-resource-policy"]).toBe("same-origin");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    // HSTS only in production
    expect(res.headers["strict-transport-security"]).toBeUndefined();
  });
});

describe("CORS", () => {
  it("allows listed origins with credentials", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:3000")
      .expect(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("rejects other origins cleanly, without CORS headers", async () => {
    const res = await request(app)
      .get(ANY_API_PATH)
      .set("Origin", "http://evil.example")
      .send({ hello: "world" })
      .expect(403);
    expect(res.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});

describe("request hardening", () => {
  it("answers 415 for non-JSON bodies", async () => {
    const res = await request(app)
      .post(ANY_API_PATH)
      .set("Content-Type", "text/plain")
      .send("title=Fruits")
      .expect(415);
    expect(res.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    await request(app).post(ANY_API_PATH).type("form").send({ title: "Fruits" }).expect(415);
  });

  it("rejects prototype-pollution keys in bodies", async () => {
    for (const payload of [
      `{"title":"X","__proto__":{"isAdmin":true}}`,
      `{"title":"X","meta":{"constructor":{"prototype":{"isAdmin":true}}}}`,
    ]) {
      const res = await request(app)
        .get(ANY_API_PATH)
        .set("Content-Type", "application/json")
        .send(payload)
        .expect(400);
      expect(res.body.error.code).toBe("FORBIDDEN_KEY");
    }
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it("strips or rejects prototype keys in query strings and caps their size", async () => {
    // `__proto__` is dropped by the parser; `constructor`/`prototype` are refused.
    await request(app).get("/health?__proto__[isAdmin]=1").expect(200);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    const res = await request(app).get("/health?constructor[prototype][x]=1").expect(400);
    expect(res.body.error.code).toBe("FORBIDDEN_KEY");

    const many = Array.from({ length: 101 }, (_, i) => `p${i}=1`).join("&");
    const tooMany = await request(app).get(`/health?${many}`).expect(400);
    expect(tooMany.body.error.code).toBe("QUERY_TOO_COMPLEX");

    const longArray = Array.from({ length: 60 }, () => "ids[]=a").join("&");
    await request(app).get(`/health?${longArray}`).expect(400);

    await request(app).get("/health?a[b][c][d][e][f][g]=1").expect(400);
  });

  it("finds forbidden keys at any depth and refuses absurd nesting", async () => {
    expect(findUnsafeKey({ a: [{ b: { prototype: 1 } }] })).toBe("prototype");
    expect(findUnsafeKey(JSON.parse('{"a":{"__proto__":1}}'))).toBe("__proto__");
    let deep: Record<string, unknown> = {};
    const root = deep;
    for (let i = 0; i < 40; i += 1) {
      deep.n = {};
      deep = deep.n as Record<string, unknown>;
    }
    expect(findUnsafeKey(root)).toBe("(nesting too deep)");
    expect(findUnsafeKey({ ok: [1, "two", { three: 3 }] })).toBeUndefined();
  });

  it("answers 413 for oversized bodies and 400 for malformed JSON", async () => {
    const big = await request(app)
      .post(ANY_API_PATH)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ title: "x".repeat(1_100_000) }))
      .expect(413);
    expect(big.body.error.code).toBe("PAYLOAD_TOO_LARGE");

    const malformed = await request(app)
      .post(ANY_API_PATH)
      .set("Content-Type", "application/json")
      .send('{"title":')
      .expect(400);
    expect(malformed.body.error.code).toBe("BAD_REQUEST");
  });

  it("times out slow handlers with the error envelope", async () => {
    const slow = express();
    slow.use((req, _res, next) => {
      (req as unknown as { log: unknown }).log = { warn() {}, error() {}, debug() {} };
      next();
    });
    slow.use(requestTimeout(50));
    slow.get("/slow", async (_req, res) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      res.json({ late: true });
    });
    slow.use(errorHandler);
    const res = await request(slow).get("/slow").expect(503);
    expect(res.body.error.code).toBe("REQUEST_TIMEOUT");
  });

  it("never leaks internals in error responses", async () => {
    const res = await request(app).get("/api/v1/nope").expect(404);
    expect(JSON.stringify(res.body)).not.toMatch(/node_modules|at .+\.ts:\d+/);
    expect(res.body.error.requestId).toBeTruthy();
  });
});
