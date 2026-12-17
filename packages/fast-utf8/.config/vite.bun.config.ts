import { mergeConfig, defineConfig } from "vite-plus";

import { nodeTestConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(nodeTestConfig(import.meta.dirname), {
    test: {
      exclude: ["tests/**/*.client.test.ts", "tests/**/*.node.test.ts"],
      include: ["tests/**/*.test.ts"],
      coverage: {
        exclude: [
          "src/index.ts",
          "src/fast-utf8.client.ts",
          "src/_browser-strategy.client.ts",
          "src/_buffer-fast-utf8-base.server.ts",
        ],
        include: ["src/**/*.ts"],
        provider: "istanbul",
        reportsDirectory: "./coverage/bun",
      },
      benchmark: { include: ["benchmarks/fast-utf8.bun.bench.ts"] },
    },
  }),
);
