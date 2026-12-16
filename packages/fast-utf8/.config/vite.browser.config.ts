import { defineConfig } from "vite-plus";

import { browserTestConfig } from "../../../.config/package-vite-configs.ts";

type TargetBrowser = "chromium" | "firefox" | "webkit";

function resolveTargetBrowsers(): TargetBrowser[] {
  const benchBrowser = process.env["BENCH_BROWSER"];

  if (benchBrowser === "chromium" || benchBrowser === "firefox" || benchBrowser === "webkit") {
    return [benchBrowser];
  }

  return ["chromium", "firefox", "webkit"];
}

const baseConfig = browserTestConfig(import.meta.dirname);
const baseTest = baseConfig.test;

if (!baseTest?.browser) {
  throw new Error("browserTestConfig must configure browser tests.");
}

export default defineConfig({
  ...baseConfig,
  test: {
    ...baseTest,
    browser: {
      ...baseTest.browser,
      instances: resolveTargetBrowsers().map((browser) => ({ browser })),
    },
    exclude: ["tests/**/*.server.test.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      ...baseTest.coverage,
      exclude: [
        "src/index.ts",
        "src/node.server.ts",
        "src/bun.server.ts",
        "src/_buffer-fast-utf8-base.server.ts",
      ],
      include: ["src/**/*.ts"],
      reportsDirectory: "./coverage/browser",
    },
    benchmark: { include: ["benchmarks/fast-utf8.browser.bench.ts"] },
  },
});
