import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

type TargetBrowser = "chromium" | "firefox" | "webkit";

function resolveTargetBrowsers(): TargetBrowser[] {
  const benchBrowser = process.env["BENCH_BROWSER"];

  if (benchBrowser === "chromium" || benchBrowser === "firefox" || benchBrowser === "webkit") {
    return [benchBrowser];
  }

  return ["chromium", "firefox", "webkit"];
}

const targetBrowsers = resolveTargetBrowsers();

export default defineConfig({
  oxc: { target: "es2020" },
  test: {
    exclude: ["tests/**/*.server.test.ts"],
    include: ["tests/**/*.test.ts"],

    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: targetBrowsers.map((browser) => ({
        name: browser,
        browser,
      })),
    },
    coverage: {
      exclude: ["src/index.ts"],
      include: ["src/**/*.ts"],

      provider: "istanbul",
      reporter: ["text", "json-summary", "html"],
      thresholds: {
        lines: 85,
        branches: 85,
        functions: 85,
        statements: 85,
      },
      reportsDirectory: "./coverage/browser",
    },
    benchmark: { include: ["benchmarks/**/*.bench.ts"] },
  },
});
