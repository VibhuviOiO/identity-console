import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const fromRoot = (relativePath: string): string =>
  fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // `server-only` throws outside a React Server Component bundle. The modules
      // under test are server modules; stub only the marker package so Vitest can
      // import them in Node without changing any application code.
      "server-only": fromRoot("./lib/testing/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    env: {
      APP_URL: "http://localhost:3000",
      WORKSPACE_ID: "test-workspace",
    },
    coverage: {
      provider: "v8",
      include: [
        "lib/utils.ts",
        "lib/http.ts",
        "lib/audit.ts",
        "lib/workspace.ts",
        "lib/policy.ts",
        "lib/testing/**/*.ts",
      ],
      exclude: ["lib/testing/server-only.ts"],
      reporter: ["text", "text-summary"],
      // Baseline measured from this suite (2026-11-28):
      //   statements 61% | branches 54.71% | functions 54.28% | lines 59.55%
      // The aggregate is dominated by lib/audit.ts and lib/workspace.ts, whose
      // database functions need Postgres/SQLite and are intentionally not tested
      // here. Their pure cursor helpers are covered behaviourally. The DB-free
      // modules must stay fully covered, which is the real regression gate.
      thresholds: {
        statements: 61,
        branches: 54,
        functions: 54,
        lines: 59,
        "lib/utils.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "lib/http.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "lib/policy.ts": {
          statements: 100,
          branches: 91,
          functions: 100,
          lines: 100,
        },
      },
    },
  },
});
