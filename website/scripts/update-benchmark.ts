// oxlint-disable no-console
import { mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

interface EnvironmentHeading {
  readonly label: string;
  readonly anchor: string;
}

const ENVIRONMENT_HEADINGS: Record<Environment, EnvironmentHeading> = {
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

interface BenchmarkEntry {
  readonly hz: number;
  readonly mean: number;
  readonly name: string;
}

interface BenchmarkGroup {
  readonly title: string;
  readonly entries: BenchmarkEntry[];
}

interface BenchmarkReport {
  readonly groups: BenchmarkGroup[];
}

interface LocaleText {
  readonly tie: string;
  readonly mean: string;
  readonly note: string;
  readonly empty: string;
  readonly title: string;
  readonly hzUnit: string;
  readonly generated: string;
  readonly comparison: string;
  readonly throughput: string;
  readonly description: string;
  readonly implementation: string;
  readonly faster: (ratio: string) => string;
  readonly intro: (version: string, measured: string) => string;
}

const websiteRoot = resolve(import.meta.dirname, "..");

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

function parseReport(raw: unknown): BenchmarkReport {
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

function findLatestRun(benchmarksDir: string): string {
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
    throw new Error(
      "計測結果がありません。先に packages/fast-utf8 で `mise run bench` を実行してください。",
    );
  }

  for (const runName of runs.reverse()) {
    if (isCompleteRun(benchmarksDir, runName)) {
      return runName;
    }
  }

  throw new Error(
    "7 環境すべての計測結果が揃った run がありません。先に packages/fast-utf8 で `mise run bench` を実行してください。",
  );
}

function formatRunName(runName: string): string {
  const matched = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(runName);

  if (matched === null) {
    return runName;
  }

  return `${matched[1]}-${matched[2]}-${matched[3]} ${matched[4]}:${matched[5]}:${matched[6]}`;
}

function formatHz(hz: number, unit: string): string {
  return `${Math.round(hz).toLocaleString("en-US")} ${unit}`;
}

const JAPANESE_TEXT: LocaleText = {
  tie: "同等",
  mean: "平均",
  note: "結果は計測したマシンやブラウザーの版数に左右されます。同じ条件で比べるときの目安にしてください。",
  empty: "計測結果がありません。",
  intro: (version, measured) =>
    `fast-utf8 v${version} の \`benchmarks/fast-utf8.*.bench.ts\` を計測した結果です（計測日時: ${measured}）。`,
  title: "ベンチマーク",
  faster: (ratio) => `${ratio} 倍速い`,
  hzUnit: "回/秒",
  generated:
    "{/* このファイルは自動生成です。直接編集せず scripts/update-benchmark.ts を実行してください。 */}",
  comparison: "比較",
  throughput: "処理数/秒",
  description: "各実行環境での最新の計測結果です。",
  implementation: "実装",
};

const ENGLISH_TEXT: LocaleText = {
  tie: "Tie",
  mean: "Mean",
  note: "Results depend on the machine and browser versions. Use them as a rough guide for comparisons under the same conditions.",
  empty: "No measurements.",
  intro: (version, measured) =>
    `Results for \`benchmarks/fast-utf8.*.bench.ts\` at fast-utf8 v${version} (measured: ${measured}).`,
  title: "Benchmark",
  faster: (ratio) => `${ratio}x faster`,
  hzUnit: "ops/sec",
  generated:
    "{/* This file is auto-generated. Run scripts/update-benchmark.ts instead of editing it directly. */}",
  comparison: "Comparison",
  throughput: "Throughput",
  description: "The latest measurements for each runtime.",
  implementation: "Implementation",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
}

function isFullWidthCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x11_00 && codePoint <= 0x11_5f) ||
    (codePoint >= 0x2e_80 && codePoint <= 0xa4_cf) ||
    (codePoint >= 0xac_00 && codePoint <= 0xd7_a3) ||
    (codePoint >= 0xf9_00 && codePoint <= 0xfa_ff) ||
    (codePoint >= 0xfe_30 && codePoint <= 0xfe_6f) ||
    (codePoint >= 0xff_00 && codePoint <= 0xff_60) ||
    (codePoint >= 0xff_e0 && codePoint <= 0xff_e6)
  );
}

function displayWidth(value: string): number {
  let width = 0;

  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    width += isFullWidthCodePoint(codePoint) ? 2 : 1;
  }

  return width;
}

function formatTable(header: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = header.map((cell, columnIndex) =>
    Math.max(displayWidth(cell), ...rows.map((row) => displayWidth(row[columnIndex] ?? ""))),
  );
  const formatRow = (cells: readonly string[]): string =>
    `| ${cells
      .map((cell, columnIndex) => {
        const width = widths[columnIndex] ?? displayWidth(cell);
        return `${cell}${" ".repeat(width - displayWidth(cell))}`;
      })
      .join(" | ")} |`;

  return [
    formatRow(header),
    `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`,
    ...rows.map(formatRow),
  ];
}

function renderPage(
  text: LocaleText,
  packageVersion: string,
  runName: string,
  reports: Record<Environment, BenchmarkReport>,
): string {
  const lines = [
    "---",
    `title: ${text.title}`,
    `description: ${text.description}`,
    "---",
    "",
    text.generated,
    "",
    text.intro(packageVersion, formatRunName(runName)),
    "",
    ":::note",
    text.note,
    ":::",
    "",
  ];

  for (const environment of ENVIRONMENTS) {
    const heading = ENVIRONMENT_HEADINGS[environment];
    lines.push(`## ${heading.label} [#${heading.anchor}]`, "");

    const { groups } = reports[environment];

    if (groups.length === 0) {
      lines.push(text.empty, "");
      continue;
    }

    for (const group of groups) {
      if (group.entries.length === 0) {
        continue;
      }

      lines.push(`### ${group.title} [#${heading.anchor}-${slugify(group.title)}]`, "");

      const winner = group.entries.reduce((a, b) => (b.hz > a.hz ? b : a));
      const slowest = group.entries.reduce((a, b) => (b.hz < a.hz ? b : a));
      const ratio = winner.hz / slowest.hz;
      const rows: string[][] = [];

      for (const entry of group.entries) {
        let comparison = "—";

        if (group.entries.length >= 2) {
          if (ratio < 1.005) {
            comparison = text.tie;
          } else if (entry.name === winner.name) {
            comparison = text.faster(ratio.toFixed(2));
          }
        }

        rows.push([
          entry.name,
          formatHz(entry.hz, text.hzUnit),
          `${entry.mean.toPrecision(4)} ms`,
          comparison,
        ]);
      }

      lines.push(
        ...formatTable([text.implementation, text.throughput, text.mean, text.comparison], rows),
        "",
      );
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function readEnvironmentReport(runDir: string, environment: Environment): BenchmarkReport {
  const raw: unknown = JSON.parse(readFileSync(resolve(runDir, `${environment}.json`), "utf8"));
  return parseReport(raw);
}

function readPackageVersion(filePath: string): string {
  const packageJson: unknown = JSON.parse(readFileSync(filePath, "utf8"));

  if (typeof packageJson !== "object" || packageJson === null || !("version" in packageJson)) {
    throw new Error("package.json の形式が正しくありません。");
  }

  return asString(packageJson.version);
}

function main(): number {
  const benchmarksDir = resolve(websiteRoot, "..", "packages", "fast-utf8", ".tmp", "benchmarks");
  const runName = findLatestRun(benchmarksDir);
  const runDir = resolve(benchmarksDir, runName);
  const packageVersion = readPackageVersion(
    resolve(websiteRoot, "..", "packages", "fast-utf8", "package.json"),
  );

  const reports: Record<Environment, BenchmarkReport> = {
    bun: readEnvironmentReport(runDir, "bun"),
    node22: readEnvironmentReport(runDir, "node22"),
    node24: readEnvironmentReport(runDir, "node24"),
    node26: readEnvironmentReport(runDir, "node26"),
    webkit: readEnvironmentReport(runDir, "webkit"),
    firefox: readEnvironmentReport(runDir, "firefox"),
    chromium: readEnvironmentReport(runDir, "chromium"),
  };

  for (const [locale, text] of [
    ["ja", JAPANESE_TEXT],
    ["en", ENGLISH_TEXT],
  ] as const) {
    const benchmarkDir =
      locale === "ja"
        ? resolve(websiteRoot, "docs", "benchmark")
        : resolve(websiteRoot, "docs", locale, "benchmark");
    const filePath = resolve(benchmarkDir, "index.mdx");
    mkdirSync(benchmarkDir, { recursive: true });
    writeFileSync(filePath, renderPage(text, packageVersion, runName, reports));
    console.log(`結果を書き込みました: ${filePath}`);
  }

  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
