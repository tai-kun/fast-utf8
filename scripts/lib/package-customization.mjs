import { join } from "node:path";

import { updateJsonFile } from "./file-io.mjs";
import { readTextOrThrow } from "./read-text-or-throw.mjs";
import { ROOT, TEMPLATE_SITE_URL, TEMPLATE_COPYRIGHT } from "./template-constants.mjs";
import { replaceOrThrow } from "./text-replacements.mjs";

function readReadmeTitle(path) {
  const firstLine = readTextOrThrow(path).split(/\r?\n/u)[0];

  if (firstLine === undefined || firstLine.trim() === "") {
    throw new Error(`${path}: 1行目が空のためタイトルを置換できません。`);
  }

  return firstLine;
}

/**
 * @typedef {object} PackageCustomization
 * @property {string} repositoryUrl 設定する repository.url です。
 * @property {string} homepage 設定する homepage です。
 * @property {string} owner LICENSE の著作権者名です。
 * @property {string} siteUrl 置換先のサイト URL です。
 * @property {string} [rootDir] リポジトリーのルートです。既定値はテンプレートのルートです。
 */

function customizePackage(plan, customization) {
  const rootDir = customization.rootDir ?? ROOT;
  const pkgDir = join(rootDir, plan.dir);
  const pkgPath = join(pkgDir, "package.json");
  updateJsonFile(pkgPath, (data) => {
    data.name = plan.name;
    data.homepage = customization.homepage;
    const repository = data.repository;

    if (typeof repository !== "object" || repository === null || Array.isArray(repository)) {
      throw new Error(`${pkgPath}: repository がオブジェクトではありません。`);
    }

    repository.url = customization.repositoryUrl;
    repository.directory = plan.dir;
  });

  const readmePath = join(pkgDir, "README.md");
  const currentTitle = readReadmeTitle(readmePath);
  replaceOrThrow(readmePath, currentTitle, `# ${plan.name}`);
  replaceOrThrow(readmePath, TEMPLATE_SITE_URL, customization.siteUrl);
  replaceOrThrow(
    join(pkgDir, "LICENSE"),
    TEMPLATE_COPYRIGHT,
    `Copyright (c) 2026-present, ${customization.owner}`,
  );
}

export { customizePackage };
