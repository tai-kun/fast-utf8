import { mergeConfig, defineConfig } from "vite-plus";

import { packConfig } from "../../../.config/package-vite-configs.ts";

export default defineConfig(
  mergeConfig(
    packConfig(import.meta.dirname, ["../src/index.ts", "../src/node.ts", "../src/bun.ts"]),
    {
      pack: {
        deps: {
          neverBundle: ["node:buffer"],
        },
        platform: "neutral",
      },
    },
  ),
);
