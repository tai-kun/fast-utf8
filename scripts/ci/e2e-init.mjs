#!/usr/bin/env node

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, matchesGlob } from "node:path";

import { SCRIPTS_TEST_GITIGNORE_PATTERN } from "../init/lib/gitignore.mjs";
import { isMainModule } from "../lib/main-module.mjs";
import { ROOT, TEMPLATE_WEBSITE_DIR } from "../lib/template-constants.mjs";
import { parsePnpmWorkspacePackages } from "../lib/workspace-checks.mjs";

const DEFAULT_SNAPSHOT_PATH = join(import.meta.dirname, "snapshots", "e2e-init.tree.txt");

const DEFAULT_SCENARIO = {
  repo: "acme-tools",
  slug: "acme-tools",
  owner: "acme",
  scope: "acme",
  project: "Acme Tools",
  packages: [
    {
      dir: "packages/core",
      kind: "server-client",
      name: "@acme/core",
    },
    {
      dir: "packages/api",
      kind: "server",
      name: "@acme/api",
    },
    {
      dir: "packages/worker",
      kind: "server",
      name: "@acme/worker",
    },
  ],
};

const TREE_SNAPSHOT_PATTERNS = [
  ".github/workflows/*",
  ".github/actions/*/action.yml",
  "*.code-workspace",
  "package.json",
  "pnpm-workspace.yaml",
  "README.md",
  ".gitignore",
  "packages/*",
  "packages/*/package.json",
  "packages/*/.config/vite.*.config.ts",
  "scripts/ci/snapshots",
  "scripts/ci/snapshots/*",
  "scripts/templates/*",
  "scripts/templates/*/package.json",
  "scripts/templates/*/.history",
  "scripts/templates/*/coverage",
  "scripts/templates/*/dist",
  "scripts/templates/*/node_modules",
  "website/package.json",
  "website/blume.config.ts",
];

function printHelp() {
  console.log(`使い方: node scripts/ci/e2e-init.mjs [source-repository]

テンプレートリポジトリーを一時ディレクトリーへ git clone し、
mise run init を実行した後のツリー構造スナップショットと設定内容を検証します。
source-repository を省略した場合は現在のリポジトリーをクローン元に使います。`);
}

function readExpectedTreeSnapshot(snapshotPath = DEFAULT_SNAPSHOT_PATH) {
  return readFileSync(snapshotPath, "utf8").replaceAll("\r\n", "\n").trimEnd();
}

function runOrThrow(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    ...options,
  });

  if (result.error !== undefined) {
    throw new Error(`${command} を起動できませんでした: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    throw new Error(
      `${command} ${args.join(" ")} が失敗しました（終了コード: ${result.status ?? "不明"}）。${output === "" ? "" : `\n${output}`}`,
    );
  }

  return result;
}

function buildInitArgs(scenario) {
  const packagesArg = scenario.packages.map((pkg) => `${pkg.kind}=${pkg.name}`).join(",");

  return [
    `--project=${scenario.project}`,
    `--owner=${scenario.owner}`,
    `--repo=${scenario.repo}`,
    `--slug=${scenario.slug}`,
    `--scope=${scenario.scope}`,
    `--packages=${packagesArg}`,
    "--skip-install",
  ];
}

function collectMatchedPaths(rootDir, patterns = TREE_SNAPSHOT_PATTERNS) {
  const matched = [];

  function walk(currentDir, relativePrefix) {
    const entries = readdirSync(currentDir, { withFileTypes: true }).toSorted((a, b) =>
      a.name.localeCompare(b.name, "en"),
    );

    for (const entry of entries) {
      if (entry.name === ".git") {
        continue;
      }

      const relPath = relativePrefix === "" ? entry.name : `${relativePrefix}/${entry.name}`;

      if (patterns.some((pattern) => matchesGlob(relPath, pattern))) {
        matched.push(relPath);
      }

      if (entry.isDirectory()) {
        walk(join(currentDir, entry.name), relPath);
      }
    }
  }

  walk(rootDir, "");

  return matched.toSorted((a, b) => a.localeCompare(b, "en"));
}

function renderTree(relativePaths) {
  const tree = new Map();

  for (const relPath of relativePaths) {
    const parts = relPath.split("/").filter((part) => part !== "");
    let node = tree;

    for (const part of parts) {
      let child = node.get(part);

      if (child === undefined) {
        child = new Map();
        node.set(part, child);
      }

      node = child;
    }
  }

  const lines = ["."];

  function appendLines(node, prefix) {
    const entries = [...node.entries()].toSorted(([a], [b]) => a.localeCompare(b, "en"));

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];

      if (entry === undefined) {
        continue;
      }

      const [name, child] = entry;
      const isLast = i === entries.length - 1;
      lines.push(`${prefix}${isLast ? "└── " : "├── "}${name}`);
      appendLines(child, `${prefix}${isLast ? "    " : "│   "}`);
    }
  }

  appendLines(tree, "");

  return lines.join("\n");
}

function buildTreeSnapshot(rootDir, patterns = TREE_SNAPSHOT_PATTERNS) {
  return renderTree(collectMatchedPaths(rootDir, patterns));
}

function verifyInitializedStructure(
  cloneDir,
  scenario = DEFAULT_SCENARIO,
  expectedTree = readExpectedTreeSnapshot(),
) {
  const actualTree = buildTreeSnapshot(cloneDir, TREE_SNAPSHOT_PATTERNS);
  assert.strictEqual(actualTree, expectedTree);

  const expectedWorkspaces = [
    ...scenario.packages.map((pkg) => pkg.dir).toSorted(),
    TEMPLATE_WEBSITE_DIR,
  ];
  const expectedSiteUrl = `https://${scenario.owner}.github.io/${scenario.repo}/`;
  const expectedRepoUrl = `git+https://github.com/${scenario.owner}/${scenario.repo}.git`;

  for (const plan of scenario.packages) {
    const pkgDir = join(cloneDir, plan.dir);
    const pkgJsonPath = join(pkgDir, "package.json");
    assert.strictEqual(existsSync(pkgJsonPath), true, `${plan.dir}/package.json が存在しません。`);

    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
    assert.strictEqual(pkgJson.name, plan.name);
    assert.strictEqual(pkgJson.homepage, expectedSiteUrl);
    assert.strictEqual(pkgJson.repository?.url, expectedRepoUrl);
    assert.strictEqual(pkgJson.repository?.directory, plan.dir);

    const license = readFileSync(join(pkgDir, "LICENSE"), "utf8");
    assert.ok(license.includes(scenario.owner), `${plan.dir}/LICENSE にオーナー名が含まれません。`);

    const readme = readFileSync(join(pkgDir, "README.md"), "utf8");
    assert.ok(
      readme.includes(expectedSiteUrl),
      `${plan.dir}/README.md にサイト URL が含まれません。`,
    );
  }

  const rootPkg = JSON.parse(readFileSync(join(cloneDir, "package.json"), "utf8"));
  assert.strictEqual(rootPkg.name, `${scenario.slug}-monorepo`);
  assert.deepStrictEqual(rootPkg.workspaces, expectedWorkspaces);

  const pnpmWorkspaceText = readFileSync(join(cloneDir, "pnpm-workspace.yaml"), "utf8");
  assert.deepStrictEqual(parsePnpmWorkspacePackages(pnpmWorkspaceText), expectedWorkspaces);

  const rootReadme = readFileSync(join(cloneDir, "README.md"), "utf8");
  assert.ok(!rootReadme.includes("<!-- TEMPLATE_ONLY_START -->"));
  assert.ok(!rootReadme.includes("<!-- TEMPLATE_ONLY_END -->"));
  assert.ok(rootReadme.includes(`# ${scenario.project}`));
  assert.ok(rootReadme.includes(expectedSiteUrl));

  const blumeConfig = readFileSync(join(cloneDir, "website", "blume.config.ts"), "utf8");
  assert.ok(blumeConfig.includes(JSON.stringify(scenario.project)));
  assert.ok(blumeConfig.includes(JSON.stringify(scenario.owner)));
  assert.ok(blumeConfig.includes(JSON.stringify(scenario.repo)));

  const gitignore = readFileSync(join(cloneDir, ".gitignore"), "utf8");
  assert.ok(gitignore.includes(SCRIPTS_TEST_GITIGNORE_PATTERN));
}

function runE2e(sourceRepo = ROOT, scenario = DEFAULT_SCENARIO) {
  const workDir = mkdtempSync(join(tmpdir(), "ts-template-e2e-"));
  const cloneDir = join(workDir, "repo");

  try {
    runOrThrow("git", ["clone", sourceRepo, cloneDir], { stdio: "inherit" });

    const initArgs = buildInitArgs(scenario);
    const hasMise = spawnSync("mise", ["--version"], { stdio: "ignore" }).status === 0;

    if (hasMise) {
      runOrThrow("mise", ["run", "init", "--", ...initArgs], {
        cwd: cloneDir,
        env: {
          ...process.env,
          MISE_TRUSTED_CONFIG_PATHS: cloneDir,
          MISE_YES: "1",
        },
        input: "y\n",
      });
    } else {
      runOrThrow(process.execPath, ["scripts/init/run.mjs", ...initArgs], {
        cwd: cloneDir,
        input: "y\n",
      });
    }

    verifyInitializedStructure(cloneDir, scenario);
    runOrThrow(process.execPath, ["scripts/check-workspaces.mjs"], {
      cwd: cloneDir,
      stdio: "inherit",
    });
    runOrThrow(process.execPath, ["scripts/sort-workspaces.mjs"], {
      cwd: cloneDir,
      stdio: "inherit",
    });

    console.log("テンプレート init の E2E 検証に成功しました。");
  } finally {
    rmSync(workDir, {
      force: true,
      recursive: true,
    });
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) {
    printHelp();

    return;
  }

  if (args.length > 1) {
    printHelp();
    throw new Error("引数は source-repository 1 つまでです。");
  }

  const sourceRepo = args.length === 1 ? resolve(args[0]) : ROOT;
  runE2e(sourceRepo);
}

if (isMainModule(import.meta.filename)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export {
  runE2e,
  renderTree,
  buildInitArgs,
  DEFAULT_SCENARIO,
  buildTreeSnapshot,
  collectMatchedPaths,
  DEFAULT_SNAPSHOT_PATH,
  TREE_SNAPSHOT_PATTERNS,
  readExpectedTreeSnapshot,
  verifyInitializedStructure,
};
