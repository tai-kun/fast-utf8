import { mergeConfig, defineConfig } from "vite-plus";
import type { UserConfig } from "vite-plus";

import { browserTestConfig } from "../../../.config/vite.pkg.configs.ts";

type TargetBrowser = "chromium" | "firefox" | "webkit";

function resolveBenchBrowser(): TargetBrowser | undefined {
  const benchBrowser = process.env["BENCH_BROWSER"];

  if (benchBrowser === "chromium" || benchBrowser === "firefox" || benchBrowser === "webkit") {
    return benchBrowser;
  }

  return undefined;
}

const config = mergeConfig(browserTestConfig(import.meta.dirname), {
  test: {
    exclude: ["tests/**/*.server.test.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      exclude: [
        "src/index.ts",
        "src/fast-utf8.node.ts",
        "src/fast-utf8.bun.ts",
        "src/_buffer-fast-utf8-base.server.ts",
      ],
      include: ["src/**/*.ts"],
      reportsDirectory: "./coverage/browser",
    },
    benchmark: { include: ["benchmarks/fast-utf8.client.bench.ts"] },
  },
}) as UserConfig;

const benchBrowser = resolveBenchBrowser();
const browser = config.test?.browser;

if (benchBrowser !== undefined && browser !== undefined) {
  browser.instances = [{ browser: benchBrowser }];
}

export default defineConfig(config);
