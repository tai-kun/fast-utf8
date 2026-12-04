// oxlint-disable no-console
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const ENVIRONMENTS = ["node", "chromium", "firefox", "webkit"] as const;

type Environment = (typeof ENVIRONMENTS)[number];

const packageRoot = resolve(import.meta.dirname, "..");

function isEnvironment(value: string): value is Environment {
  return (ENVIRONMENTS as readonly string[]).includes(value);
}

function parseArgs(args: string[]): Environment[] {
  if (args.length === 0) {
    return [...ENVIRONMENTS];
  }

  const environments: Environment[] = [];

  for (const arg of args) {
    if (!isEnvironment(arg)) {
      throw new Error(`不明な環境です: ${arg}（指定できる値: ${ENVIRONMENTS.join(", ")}）`);
    }

    if (!environments.includes(arg)) {
      environments.push(arg);
    }
  }

  return environments;
}

function formatTimestamp(date: Date): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");

  return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

function runBenchmark(environment: Environment, outputDir: string): boolean {
  const config =
    environment === "node" ? "./.config/vite.node.config.ts" : "./.config/vite.browser.config.ts";
  const outputJson = resolve(outputDir, `${environment}.json`);
  const env: NodeJS.ProcessEnv = { ...process.env };

  if (environment !== "node") {
    env["BENCH_BROWSER"] = environment;
  }

  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "vp",
      "test",
      "bench",
      "--run",
      "--config",
      config,
      "--reporter=json",
      "--outputFile",
      outputJson,
    ],
    {
      cwd: packageRoot,
      env,
      stdio: "inherit",
    },
  );

  if (result.error !== undefined) {
    console.error(`[${environment}] ベンチマークの起動に失敗しました:`, result.error.message);
    return false;
  }

  if (result.status !== 0) {
    console.error(
      `[${environment}] ベンチマークが異常終了しました（終了コード: ${result.status}）`,
    );
    return false;
  }

  console.log(`[${environment}] 結果を保存しました: ${outputJson}`);
  return true;
}

function main(environments: Environment[]): number {
  const outputDir = resolve(packageRoot, ".tmp", "benchmarks", formatTimestamp(new Date()));
  mkdirSync(outputDir, { recursive: true });
  console.log(`結果の出力先: ${outputDir}`);

  const failed: Environment[] = [];

  for (const environment of environments) {
    console.log(`--- ${environment} の計測を開始します ---`);

    if (!runBenchmark(environment, outputDir)) {
      failed.push(environment);
    }
  }

  if (failed.length > 0) {
    console.error(`失敗した環境があります: ${failed.join(", ")}`);
    return 1;
  }

  console.log(`すべての計測が完了しました: ${outputDir}`);
  return 0;
}

let exitCode = 0;
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(`使い方: node ./.config/bench.ts [${ENVIRONMENTS.join("] [")}]`);
  console.log("引数を省略した場合はすべての環境で計測します。");
} else {
  try {
    exitCode = main(parseArgs(args));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    exitCode = 2;
  }
}

process.exitCode = exitCode;
