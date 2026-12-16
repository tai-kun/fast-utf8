import { mergeConfig, defineConfig } from "vite-plus";

import { nodeTestConfig } from "../../../.config/package-vite-configs.ts";

export default defineConfig(
  mergeConfig(nodeTestConfig(import.meta.dirname), {
    test: {
      exclude: ["tests/**/*.client.test.ts", "tests/**/*.node.test.ts"],
      include: ["tests/**/*.test.ts"],
      coverage: {
        exclude: ["src/index.ts"],
        include: ["src/**/*.ts"],
        reportsDirectory: "./coverage/bun",
      },
      benchmark: { include: ["benchmarks/fast-utf8.bun.bench.ts"] },
    },
  }),
);
