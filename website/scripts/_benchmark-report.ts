import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const ENVIRONMENTS = [
  "node22",
  "node24",
  "node26",
  "bun",
  "chromium",
  "firefox",
  "webkit",
] as const;

export type Environment = (typeof ENVIRONMENTS)[number];

export interface EnvironmentHeading {
  readonly label: string;
  readonly anchor: string;
}

export const ENVIRONMENT_HEADINGS: Record<Environment, EnvironmentHeading> = {
  bun: {
    label: "Bun",
    anchor: "bun",
  },
  node22: {
    label: "Node.js 22",
    anchor: "nodejs-22",
  },
  node24: {
    label: "Node.js 24",
    anchor: "nodejs-24",
  },
  node26: {
    label: "Node.js 26",
    anchor: "nodejs-26",
  },
  webkit: {
    label: "WebKit",
    anchor: "webkit",
  },
  firefox: {
    label: "Firefox",
    anchor: "firefox",
  },
  chromium: {
    label: "Chromium",
    anchor: "chromium",
  },
};

export interface BenchmarkEntry {
  readonly hz: number;
  readonly mean: number;
  readonly name: string;
}

export interface BenchmarkGroup {
  readonly title: string;
  readonly entries: BenchmarkEntry[];
}

export interface BenchmarkReport {
  readonly groups: BenchmarkGroup[];
}

function entryRank(name: string): number {
  if (name === "FastUtf8") {
    return 0;
  }

  if (name === "Native") {
    return 1;
  }

  return 2;
}

export function orderEntries(entries: readonly BenchmarkEntry[]): BenchmarkEntry[] {
  return [...entries].sort((left, right) => entryRank(left.name) - entryRank(right.name));
}

export const WEBSITE_ROOT = resolve(import.meta.dirname, "..");
export const BENCHMARKS_DIR = resolve(
  WEBSITE_ROOT,
  "..",
  "packages",
  "fast-utf8",
  ".tmp",
  "benchmarks",
);
export const PACKAGE_JSON_PATH = resolve(
  WEBSITE_ROOT,
  "..",
  "packages",
  "fast-utf8",
  "package.json",
);

export class BenchmarkDataMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BenchmarkDataMissingError";
  }
}

function asString(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("文字列ではありません。");
  }

  return value;
}

function asNumber(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error("数値ではありません。");
  }

  return value;
}

function parseMean(value: unknown): number {
  if (typeof value !== "object" || value === null || !("mean" in value)) {
    throw new Error("ベンチマーク結果の形式が正しくありません。");
  }

  return asNumber(value.mean);
}

function parseTask(task: unknown): BenchmarkEntry {
  if (
    typeof task !== "object" ||
    task === null ||
    !("name" in task) ||
    !("latency" in task) ||
    !("throughput" in task)
  ) {
    throw new Error("ベンチマーク結果の形式が正しくありません。");
  }

  return {
    hz: parseMean(task.throughput),
    mean: parseMean(task.latency),
    name: asString(task.name),
  };
}

function parseBenchmark(benchmark: unknown): BenchmarkGroup {
  if (
    typeof benchmark !== "object" ||
    benchmark === null ||
    !("name" in benchmark) ||
    !("tasks" in benchmark) ||
    !Array.isArray(benchmark.tasks)
  ) {
    throw new Error("ベンチマーク結果の形式が正しくありません。");
  }

  const tasks: readonly unknown[] = benchmark.tasks;

  return {
    title: asString(benchmark.name),
    entries: tasks.map(parseTask),
  };
}

export function parseReport(raw: unknown): BenchmarkReport {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("testResults" in raw) ||
    !Array.isArray(raw.testResults)
  ) {
    throw new Error("ベンチマーク結果の形式が正しくありません。");
  }

  const groups: BenchmarkGroup[] = [];
  const testResults: readonly unknown[] = raw.testResults;

  for (const testResult of testResults) {
    if (
      typeof testResult !== "object" ||
      testResult === null ||
      !("assertionResults" in testResult) ||
      !Array.isArray(testResult.assertionResults)
    ) {
      throw new Error("ベンチマーク結果の形式が正しくありません。");
    }

    const assertionResults: readonly unknown[] = testResult.assertionResults;

    for (const assertion of assertionResults) {
      if (typeof assertion !== "object" || assertion === null) {
        throw new Error("ベンチマーク結果の形式が正しくありません。");
      }

      if (!("benchmarks" in assertion) || !Array.isArray(assertion.benchmarks)) {
        continue;
      }

      const benchmarks: readonly unknown[] = assertion.benchmarks;

      for (const benchmark of benchmarks) {
        groups.push(parseBenchmark(benchmark));
      }
    }
  }

  return { groups };
}

function isEnoentError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isCompleteRun(benchmarksDir: string, runName: string): boolean {
  const runDir = resolve(benchmarksDir, runName);

  return ENVIRONMENTS.every((environment) => existsSync(resolve(runDir, `${environment}.json`)));
}

export function findLatestRun(benchmarksDir: string): string {
  let runs: string[] = [];

  try {
    runs = readdirSync(benchmarksDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d{8}-\d{6}$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (!isEnoentError(error)) {
      throw error;
    }
  }

  if (runs.length === 0) {
    throw new BenchmarkDataMissingError(
      "計測結果がありません。先に packages/fast-utf8 で `mise run bench` を実行してください。",
    );
  }

  for (const runName of runs.reverse()) {
    if (isCompleteRun(benchmarksDir, runName)) {
      return runName;
    }
  }

  throw new BenchmarkDataMissingError(
    "7 環境すべての計測結果が揃った run がありません。先に packages/fast-utf8 で `mise run bench` を実行してください。",
  );
}

export function formatRunName(runName: string): string {
  const matched = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(runName);

  if (matched === null) {
    return runName;
  }

  return `${matched[1]}-${matched[2]}-${matched[3]} ${matched[4]}:${matched[5]}:${matched[6]}`;
}

export function formatHz(hz: number, unit: string): string {
  return `${Math.round(hz).toLocaleString("en-US")} ${unit}`;
}

export function readEnvironmentReport(runDir: string, environment: Environment): BenchmarkReport {
  const raw: unknown = JSON.parse(readFileSync(resolve(runDir, `${environment}.json`), "utf8"));
  return parseReport(raw);
}

export function readPackageVersion(filePath: string): string {
  const packageJson: unknown = JSON.parse(readFileSync(filePath, "utf8"));

  if (typeof packageJson !== "object" || packageJson === null || !("version" in packageJson)) {
    throw new Error("package.json の形式が正しくありません。");
  }

  return asString(packageJson.version);
}
