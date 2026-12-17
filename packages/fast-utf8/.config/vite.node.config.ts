import { mergeConfig, defineConfig } from "vite-plus";

import { nodeTestConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(nodeTestConfig(import.meta.dirname), {
    test: {
      exclude: ["tests/**/*.client.test.ts"],
      include: ["tests/**/*.test.ts"],
      coverage: {
        exclude: ["src/index.ts", "src/fast-utf8.client.ts", "src/_browser-strategy.client.ts"],
        include: ["src/**/*.ts"],
        reportsDirectory: "./coverage/node",
      },
      benchmark: { include: ["benchmarks/fast-utf8.node.bench.ts"] },
    },
  }),
);
