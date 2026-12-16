// oxlint-disable no-console
import { spawnSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ENVIRONMENTS = [
  "node22",
  "node24",
  "node26",
  "bun",
  "chromium",
  "firefox",
  "webkit",
] as const;

type Environment = (typeof ENVIRONMENTS)[number];

const ENVIRONMENT_ALIASES: Readonly<Record<string, Environment>> = {
  node: "node24",
};

const NODE_VERSIONS: Readonly<Record<"node22" | "node24" | "node26", string>> = {
  node22: "22.24.0",
  node24: "24.24.0",
  node26: "26.15.0",
};

const BUN_VERSION = "1.4.5";
const INSTALL_COMMAND = "mise install node@22.24.0 node@24.24.0 node@26.15.0 bun@1.4.5";

const packageRoot = resolve(import.meta.dirname, "..");

function isEnvironment(value: string): value is Environment {
  return (ENVIRONMENTS as readonly string[]).includes(value);
}

function isNodeEnvironment(
  environment: Environment,
): environment is "node22" | "node24" | "node26" {
  return environment === "node22" || environment === "node24" || environment === "node26";
}

function normalizeEnvironment(value: string): Environment | undefined {
  if (isEnvironment(value)) {
    return value;
  }

  return ENVIRONMENT_ALIASES[value];
}

function parseArgs(args: string[]): Environment[] {
  if (args.length === 0) {
    return [...ENVIRONMENTS];
  }

  const environments: Environment[] = [];

  for (const arg of args) {
    const environment = normalizeEnvironment(arg);

    if (environment === undefined) {
      throw new Error(`不明な環境です: ${arg}（指定できる値: ${ENVIRONMENTS.join(", ")}）`);
    }

    if (!environments.includes(environment)) {
      environments.push(environment);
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

interface RuntimeCheck {
  readonly ok: boolean;
  readonly label?: string;
  readonly error?: string;
}

function checkNodeRuntime(environment: "node22" | "node24" | "node26"): RuntimeCheck {
  const version = NODE_VERSIONS[environment];
  const result = spawnSync(
    "mise",
    ["exec", `node@${version}`, "--", "node", "-p", "process.version"],
    {
      cwd: packageRoot,
      encoding: "utf8",
    },
  );

  if (result.error !== undefined) {
    return {
      ok: false,
      error: `mise を起動できませんでした: ${result.error.message}`,
    };
  }

  if (result.status !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim();
    const suffix = detail === "" ? "" : `（${detail}）`;
    return {
      ok: false,
      error: `Node.js ${version} を起動できませんでした。\`${INSTALL_COMMAND}\` を実行してください${suffix}`,
    };
  }

  const actualVersion = result.stdout.trim();

  if (actualVersion !== `v${version}`) {
    return {
      ok: false,
      error: `Node.js ${version} を期待しましたが ${actualVersion} が起動しました。`,
    };
  }

  return {
    ok: true,
    label: `Node.js ${actualVersion}（process.version: ${actualVersion}）`,
  };
}

function checkBunRuntime(): RuntimeCheck {
  const result = spawnSync(
    "mise",
    [
      "exec",
      `bun@${BUN_VERSION}`,
      "--",
      "bun",
      "-e",
      "console.log(JSON.stringify({ bun: Bun.version, node: process.version }))",
    ],
    {
      cwd: packageRoot,
      encoding: "utf8",
    },
  );

  if (result.error !== undefined) {
    return {
      ok: false,
      error: `mise を起動できませんでした: ${result.error.message}`,
    };
  }

  if (result.status !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim();
    const suffix = detail === "" ? "" : `（${detail}）`;
    return {
      ok: false,
      error: `Bun ${BUN_VERSION} を起動できませんでした。\`${INSTALL_COMMAND}\` を実行してください${suffix}`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    return {
      ok: false,
      error: `Bun のバージョンを確認できませんでした: ${result.stdout.trim()}`,
    };
  }

  if (typeof parsed !== "object" || parsed === null) {
    return {
      ok: false,
      error: `Bun のバージョンを確認できませんでした: ${result.stdout.trim()}`,
    };
  }

  const bunVersion = "bun" in parsed ? parsed.bun : undefined;
  const nodeVersion = "node" in parsed ? parsed.node : undefined;

  if (typeof bunVersion !== "string" || typeof nodeVersion !== "string") {
    return {
      ok: false,
      error: `Bun のバージョンを確認できませんでした: ${result.stdout.trim()}`,
    };
  }

  if (bunVersion !== BUN_VERSION) {
    return {
      ok: false,
      error: `Bun ${BUN_VERSION} を期待しましたが ${bunVersion} が起動しました。`,
    };
  }

  return {
    ok: true,
    label: `Bun ${bunVersion}（process.version: ${nodeVersion}）`,
  };
}

function configPathFor(environment: Environment): string {
  if (isNodeEnvironment(environment)) {
    return "./.config/vite.node.config.ts";
  }

  if (environment === "bun") {
    return "./.config/vite.bun.config.ts";
  }

  return "./.config/vite.browser.config.ts";
}

function runBenchmark(environment: Environment, outputDir: string): boolean {
  if (isNodeEnvironment(environment)) {
    const check = checkNodeRuntime(environment);

    if (!check.ok) {
      console.error(`[${environment}] ${check.error ?? "ランタイムの確認に失敗しました。"}`);
      return false;
    }

    console.log(`[${environment}] ランタイム: ${check.label}`);
  } else if (environment === "bun") {
    const check = checkBunRuntime();

    if (!check.ok) {
      console.error(`[${environment}] ${check.error ?? "ランタイムの確認に失敗しました。"}`);
      return false;
    }

    console.log(`[${environment}] ランタイム: ${check.label}`);
  } else {
    console.log(`[${environment}] ブラウザーで計測します`);
  }

  const config = configPathFor(environment);
  const outputJson = resolve(outputDir, `${environment}.json`);
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env["BENCH_BROWSER"];

  const vitestArgs = [
    "vp",
    "test",
    "bench",
    "--run",
    "--config",
    config,
    "--reporter=json",
    "--outputFile",
    outputJson,
  ];
  let command: string;
  let args: string[];

  if (isNodeEnvironment(environment)) {
    command = "mise";
    args = ["exec", `node@${NODE_VERSIONS[environment]}`, "--", "pnpm", "exec", ...vitestArgs];
  } else if (environment === "bun") {
    command = "mise";
    args = [
      "exec",
      `bun@${BUN_VERSION}`,
      "--",
      "bun",
      "run",
      "--bun",
      "vp",
      "test",
      "bench",
      "--run",
      "--config",
      config,
      "--reporter=json",
      "--outputFile",
      outputJson,
    ];
  } else {
    command = "pnpm";
    args = ["exec", ...vitestArgs];
    env["BENCH_BROWSER"] = environment;
  }

  const result = spawnSync(command, args, {
    cwd: packageRoot,
    env,
    stdio: "inherit",
  });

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

  if (!existsSync(outputJson)) {
    console.error(`[${environment}] 結果 JSON が生成されませんでした: ${outputJson}`);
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
  console.log(`使い方: node ./.config/bench.ts [環境...]`);
  console.log(`環境: ${ENVIRONMENTS.join(", ")}`);
  console.log("エイリアス: node（node24 と同じ）");
  console.log("引数を省略した場合はすべての環境で計測します。");
  console.log(`前提バージョン: ${INSTALL_COMMAND}`);
} else {
  try {
    exitCode = main(parseArgs(args));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    exitCode = 2;
  }
}

process.exitCode = exitCode;
