import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");

const TEMPLATE_WEBSITE_DIR = "website";

const TEMPLATE_PACKAGE_DIRS = ["packages/fast-utf8"];

export { ROOT, TEMPLATE_WEBSITE_DIR, TEMPLATE_PACKAGE_DIRS };
