import { mergeConfig, defineConfig } from "vite-plus";

import { packConfig } from "../../../.config/vite.pkg.configs.ts";

export default defineConfig(
  mergeConfig(packConfig(import.meta.dirname), {
    pack: {
      deps: {
        neverBundle: ["node:buffer"],
      },
      entry: ["../src/fast-utf8.node.ts", "../src/fast-utf8.bun.ts"],
      platform: "neutral",
    },
  }),
);
