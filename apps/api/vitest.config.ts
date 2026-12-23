import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      // Replaced by the in-memory server in each suite; env validation needs a value.
      MONGODB_URI: "mongodb://127.0.0.1:27017/dzfarm-test",
      // Test-only value (> 32 chars) for the server-to-server sign-in endpoint
      INTERNAL_API_KEY: "test-internal-key-0123456789abcdefghijklmnopqrstuv",
    },
  },
});
