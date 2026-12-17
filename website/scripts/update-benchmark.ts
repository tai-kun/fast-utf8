// oxlint-disable no-console
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  formatHz,
  ENVIRONMENTS,
  orderEntries,
  WEBSITE_ROOT,
  findLatestRun,
  formatRunName,
  BENCHMARKS_DIR,
  PACKAGE_JSON_PATH,
  readPackageVersion,
  ENVIRONMENT_HEADINGS,
  readEnvironmentReport,
} from "./_benchmark-report.ts";
import type { Environment, BenchmarkReport } from "./_benchmark-report.ts";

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
  readonly imageAlt: string;
  readonly faster: (ratio: string) => string;
  readonly intro: (version: string, measured: string) => string;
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
  imageAlt: "全実行環境のベンチマーク結果を表した横棒グラフ",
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
  imageAlt: "Horizontal bar chart of benchmark results across all runtimes",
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

  for (const character of value.replaceAll("**", "")) {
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
    `![${text.imageAlt}](/benchmark.svg)`,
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
      if (group.title.includes("isValidUtf8") || group.entries.length === 0) {
        continue;
      }

      lines.push(`### ${group.title} [#${heading.anchor}-${slugify(group.title)}]`, "");

      const winner = group.entries.reduce((a, b) => (b.hz > a.hz ? b : a));
      const slowest = group.entries.reduce((a, b) => (b.hz < a.hz ? b : a));
      const ratio = winner.hz / slowest.hz;
      const rows: string[][] = [];

      for (const entry of orderEntries(group.entries)) {
        let comparison = "—";
        let name = entry.name;

        if (group.entries.length >= 2) {
          if (ratio < 1.005) {
            comparison = text.tie;
          } else if (entry.name === winner.name) {
            comparison = text.faster(ratio.toFixed(2));
            name = `**${name}**`;
          }
        }

        rows.push([
          name,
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

function main(): number {
  const runName = findLatestRun(BENCHMARKS_DIR);
  const runDir = resolve(BENCHMARKS_DIR, runName);
  const packageVersion = readPackageVersion(PACKAGE_JSON_PATH);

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
        ? resolve(WEBSITE_ROOT, "docs", "benchmark")
        : resolve(WEBSITE_ROOT, "docs", locale, "benchmark");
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
