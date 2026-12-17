// oxlint-disable no-console
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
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
  BenchmarkDataMissingError,
} from "./_benchmark-report.ts";
import type { Environment, BenchmarkGroup, BenchmarkReport } from "./_benchmark-report.ts";

const CHART_PATH = resolve(WEBSITE_ROOT, "public", "benchmark.svg");
const SVG_WIDTH = 1000;
const MARGIN = 32;
const CARD_GAP = 20;
const CARDS_TOP = 148;
const FOOTER_MARGIN = 32;
const CARD_X = MARGIN;
const CARD_WIDTH = SVG_WIDTH - MARGIN * 2;
const CARD_PADDING_X = 24;
const CARD_PADDING_BOTTOM = 18;
const CARD_HEADER_HEIGHT = 48;
const CARD_EMPTY_HEIGHT = 90;
const COLUMN_COUNT = 2;
const COLUMN_GAP = 24;
const COLUMN_WIDTH =
  (CARD_WIDTH - CARD_PADDING_X * 2 - COLUMN_GAP * (COLUMN_COUNT - 1)) / COLUMN_COUNT;
const ITEM_TITLE_HEIGHT = 22;
const ENTRY_ROW_HEIGHT = 22;
const BAR_HEIGHT = 16;
const BAR_RADIUS = 4;
const ITEM_GAP = 12;
const ENTRY_LABEL_WIDTH = 60;
const VALUE_AREA_GAP = 8;
const VALUE_AREA_WIDTH = 144;
const BAR_MAX_WIDTH = COLUMN_WIDTH - ENTRY_LABEL_WIDTH - VALUE_AREA_GAP - VALUE_AREA_WIDTH;

const XML_ENTITIES: Record<string, string> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&apos;",
  "<": "&lt;",
  ">": "&gt;",
};

const STYLES = `
  text {
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }
  .background { fill: #ffffff; }
  .title { fill: #0f172a; font-size: 28px; font-weight: 700; }
  .subtitle { fill: #475569; font-size: 14px; }
  .note { fill: #64748b; font-size: 12px; }
  .legend-label { fill: #334155; font-size: 13px; font-weight: 600; }
  .card { fill: #f8fafc; stroke: #e2e8f0; stroke-width: 1; }
  .card-divider { stroke: #e2e8f0; stroke-width: 1; }
  .environment-title { fill: #0f172a; font-size: 17px; font-weight: 700; }
  .item-title { fill: #1e293b; font-size: 14px; font-weight: 600; }
  .entry-label { fill: #334155; font-size: 12px; }
  .value-label { fill: #475569; font-size: 12px; font-variant-numeric: tabular-nums; }
  .empty-label { fill: #64748b; font-size: 13px; }
  .bar-track { fill: #e2e8f0; }
  .bar-fast { fill: #2563eb; }
  .bar-native { fill: #ea580c; }
  .bar-other-1 { fill: #059669; }
  .bar-other-2 { fill: #7c3aed; }
  .bar-other-3 { fill: #db2777; }

  @media (prefers-color-scheme: dark) {
    .background { fill: #0b1220; }
    .title { fill: #f1f5f9; }
    .subtitle { fill: #cbd5e1; }
    .note { fill: #94a3b8; }
    .legend-label { fill: #e2e8f0; }
    .card { fill: #111827; stroke: #1f2937; }
    .card-divider { stroke: #1f2937; }
    .environment-title { fill: #f1f5f9; }
    .item-title { fill: #e2e8f0; }
    .entry-label { fill: #cbd5e1; }
    .value-label { fill: #94a3b8; }
    .empty-label { fill: #94a3b8; }
    .bar-track { fill: #1f2937; }
    .bar-fast { fill: #60a5fa; }
    .bar-native { fill: #fb923c; }
    .bar-other-1 { fill: #34d399; }
    .bar-other-2 { fill: #a78bfa; }
    .bar-other-3 { fill: #f472b6; }
  }
`;

interface CardLayout {
  readonly environment: Environment;
  readonly label: string;
  readonly groups: readonly BenchmarkGroup[];
  readonly rows: readonly (readonly BenchmarkGroup[])[];
  readonly height: number;
}

function formatCoordinate(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function escapeXml(value: string): string {
  return value.replaceAll(/[&<>"']/g, (character) => XML_ENTITIES[character] ?? character);
}

function itemHeight(entryCount: number): number {
  return (
    ITEM_TITLE_HEIGHT + entryCount * ENTRY_ROW_HEIGHT - (ENTRY_ROW_HEIGHT - BAR_HEIGHT) + ITEM_GAP
  );
}

function selectGroups(groups: readonly BenchmarkGroup[]): BenchmarkGroup[] {
  return groups.filter((group) => !group.title.includes("isValidUtf8") && group.entries.length > 0);
}

function buildCards(reports: Record<Environment, BenchmarkReport>): CardLayout[] {
  return ENVIRONMENTS.map((environment) => {
    const groups = selectGroups(reports[environment].groups);
    const rows: BenchmarkGroup[][] = [];

    for (let index = 0; index < groups.length; index += COLUMN_COUNT) {
      rows.push(groups.slice(index, index + COLUMN_COUNT));
    }

    if (groups.length === 0) {
      return {
        rows,
        label: ENVIRONMENT_HEADINGS[environment].label,
        groups,
        height: CARD_EMPTY_HEIGHT,
        environment,
      };
    }

    const itemsHeight = rows.reduce(
      (total, row) => total + Math.max(...row.map((group) => itemHeight(group.entries.length))),
      0,
    );

    return {
      rows,
      label: ENVIRONMENT_HEADINGS[environment].label,
      groups,
      height: CARD_HEADER_HEIGHT + itemsHeight - ITEM_GAP + CARD_PADDING_BOTTOM,
      environment,
    };
  });
}

function collectBarClasses(cards: readonly CardLayout[]): Map<string, string> {
  const classes = new Map<string, string>();
  let otherCount = 0;

  for (const card of cards) {
    for (const group of card.groups) {
      for (const entry of orderEntries(group.entries)) {
        if (classes.has(entry.name)) {
          continue;
        }

        let className: string;

        if (entry.name === "FastUtf8") {
          className = "bar-fast";
        } else if (entry.name === "Native") {
          className = "bar-native";
        } else {
          className = `bar-other-${(otherCount % 3) + 1}`;
          otherCount += 1;
        }

        classes.set(entry.name, className);
      }
    }
  }

  return classes;
}

function renderHeader(
  packageVersion: string,
  runName: string,
  barClasses: ReadonlyMap<string, string>,
): string[] {
  const lines = [
    `<text class="title" x="${MARGIN}" y="50">${escapeXml("fast-utf8 benchmark results")}</text>`,
    `<text class="subtitle" x="${MARGIN}" y="78">${escapeXml(
      `fast-utf8 v${packageVersion} · measured ${formatRunName(runName)}`,
    )}</text>`,
  ];

  let legendX = MARGIN;

  for (const [name, className] of barClasses) {
    lines.push(
      `<rect class="${className}" x="${formatCoordinate(legendX)}" y="91" width="14" height="14" rx="3" />`,
      `<text class="legend-label" x="${formatCoordinate(legendX + 20)}" y="103">${escapeXml(name)}</text>`,
    );
    legendX += 20 + name.length * 7.5 + 22;
  }

  lines.push(
    `<text class="note" x="${MARGIN}" y="128">${escapeXml(
      "Each item is scaled to its own maximum throughput; labels show measured ops/sec.",
    )}</text>`,
  );

  return lines;
}

function renderGroup(
  lines: string[],
  group: BenchmarkGroup,
  x: number,
  y: number,
  barClasses: ReadonlyMap<string, string>,
): void {
  const entries = orderEntries(group.entries);
  const maxHz = Math.max(...entries.map((entry) => entry.hz));

  lines.push(
    `<text class="item-title" x="${formatCoordinate(x)}" y="${formatCoordinate(y + 14)}">${escapeXml(group.title)}</text>`,
  );

  for (const [entryIndex, entry] of entries.entries()) {
    const rowTop = y + ITEM_TITLE_HEIGHT + entryIndex * ENTRY_ROW_HEIGHT;
    const ratio = maxHz > 0 ? Math.max(0, Math.min(1, entry.hz / maxHz)) : 0;
    const barWidth = ratio * BAR_MAX_WIDTH;
    const barX = x + ENTRY_LABEL_WIDTH;
    const valueX = x + COLUMN_WIDTH;
    const baseline = formatCoordinate(rowTop + 12);
    const className = barClasses.get(entry.name) ?? "bar-other-1";

    lines.push(
      `<text class="entry-label" x="${formatCoordinate(x)}" y="${baseline}">${escapeXml(entry.name)}</text>`,
      `<rect class="bar-track" x="${formatCoordinate(barX)}" y="${formatCoordinate(rowTop)}" width="${BAR_MAX_WIDTH}" height="${BAR_HEIGHT}" rx="${BAR_RADIUS}" />`,
      `<rect class="bar-fill ${className}" x="${formatCoordinate(barX)}" y="${formatCoordinate(rowTop)}" width="${formatCoordinate(barWidth)}" height="${BAR_HEIGHT}" rx="${BAR_RADIUS}" />`,
      `<text class="value-label" x="${formatCoordinate(valueX)}" y="${baseline}" text-anchor="end">${escapeXml(formatHz(entry.hz, "ops/sec"))}</text>`,
    );
  }
}

function renderCard(
  card: CardLayout,
  cardY: number,
  barClasses: ReadonlyMap<string, string>,
): string[] {
  const innerX = CARD_X + CARD_PADDING_X;
  const innerRight = CARD_X + CARD_WIDTH - CARD_PADDING_X;
  const lines = [
    `<g class="environment" data-environment="${escapeXml(card.environment)}">`,
    `<rect class="card" x="${CARD_X}" y="${formatCoordinate(cardY)}" width="${CARD_WIDTH}" height="${formatCoordinate(card.height)}" rx="12" />`,
    `<text class="environment-title" x="${formatCoordinate(innerX)}" y="${formatCoordinate(cardY + 30)}">${escapeXml(card.label)}</text>`,
    `<line class="card-divider" x1="${formatCoordinate(innerX)}" y1="${formatCoordinate(cardY + 42)}" x2="${formatCoordinate(innerRight)}" y2="${formatCoordinate(cardY + 42)}" />`,
  ];

  if (card.rows.length === 0) {
    lines.push(
      `<text class="empty-label" x="${formatCoordinate(innerX)}" y="${formatCoordinate(cardY + CARD_HEADER_HEIGHT + 14)}">No measurements.</text>`,
    );
  } else {
    let rowY = cardY + CARD_HEADER_HEIGHT;

    for (const row of card.rows) {
      for (const [columnIndex, group] of row.entries()) {
        renderGroup(
          lines,
          group,
          innerX + columnIndex * (COLUMN_WIDTH + COLUMN_GAP),
          rowY,
          barClasses,
        );
      }

      rowY += Math.max(...row.map((group) => itemHeight(group.entries.length)));
    }
  }

  lines.push("</g>");

  return lines;
}

function renderChart(
  packageVersion: string,
  runName: string,
  reports: Record<Environment, BenchmarkReport>,
): string {
  const cards = buildCards(reports);
  const barClasses = collectBarClasses(cards);
  const cardsHeight =
    cards.reduce((total, card) => total + card.height, 0) +
    CARD_GAP * Math.max(0, cards.length - 1);
  const height = CARDS_TOP + cardsHeight + FOOTER_MARGIN;
  const itemCount = Math.max(0, ...cards.map((card) => card.groups.length));
  const title = `fast-utf8 benchmark results (v${packageVersion})`;
  const description = `Horizontal bar chart of measured throughput in ops/sec for fast-utf8 v${packageVersion} (measured ${formatRunName(runName)}) across ${cards.length} environments and ${itemCount} benchmark items. Each item is scaled relative to its fastest implementation.`;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_WIDTH}" height="${formatCoordinate(height)}" viewBox="0 0 ${SVG_WIDTH} ${formatCoordinate(height)}" role="img" aria-labelledby="benchmark-chart-title benchmark-chart-desc">`,
    `  <title id="benchmark-chart-title">${escapeXml(title)}</title>`,
    `  <desc id="benchmark-chart-desc">${escapeXml(description)}</desc>`,
    `  <style><![CDATA[${STYLES}]]></style>`,
    `  <rect class="background" x="0" y="0" width="${SVG_WIDTH}" height="${formatCoordinate(height)}" />`,
    ...renderHeader(packageVersion, runName, barClasses).map((line) => `  ${line}`),
  ];

  let cardY = CARDS_TOP;

  for (const card of cards) {
    lines.push(...renderCard(card, cardY, barClasses).map((line) => `  ${line}`));
    cardY += card.height + CARD_GAP;
  }

  lines.push("</svg>");

  return `${lines.join("\n")}\n`;
}

function main(): number {
  let runName: string;

  try {
    runName = findLatestRun(BENCHMARKS_DIR);
  } catch (error) {
    if (error instanceof BenchmarkDataMissingError) {
      if (existsSync(CHART_PATH)) {
        console.warn(`ベンチマーク結果が無いため、既存のチャートを維持します: ${CHART_PATH}`);
        console.warn(error.message);
        return 0;
      }

      throw new Error(`${error.message} また、既存のチャートもありません: ${CHART_PATH}`, {
        cause: error,
      });
    }

    throw error;
  }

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

  const svg = renderChart(packageVersion, runName, reports);
  mkdirSync(resolve(WEBSITE_ROOT, "public"), { recursive: true });
  writeFileSync(CHART_PATH, svg);
  console.log(`ベンチマークチャートを書き込みました: ${CHART_PATH}`);

  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
