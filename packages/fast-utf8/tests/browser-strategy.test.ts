import { test, describe } from "vite-plus/test";

import {
  browserStrategy,
  detectBrowserEngine,
  resolveBrowserStrategy,
} from "../src/_browser-strategy.client.js";

const CHROMIUM_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const CHROMIUM_PLAIN_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/120.0.0.0 Safari/537.36";
const EDGE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";
const HEADLESS_CHROME_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36";
const FIREFOX_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";
const SAFARI_MACOS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";
const SAFARI_IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1";
const FIREFOX_IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/121.0 Mobile/15E148 Safari/605.1.15";
const CHROME_IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const NODE_UA = "Node.js/22.0.0";
const BUN_UA = "Bun/1.1.0";
const UNKNOWN_UA = "Mozilla/5.0 (X11; Linux x86_64) CustomBrowser/1.0";

describe("detectBrowserEngine", () => {
  test.for<[string, string, string]>([
    ["Chrome", CHROMIUM_UA, "chromium"],
    ["Chromium", CHROMIUM_PLAIN_UA, "chromium"],
    ["Edge", EDGE_UA, "chromium"],
    ["HeadlessChrome", HEADLESS_CHROME_UA, "chromium"],
    ["Firefox デスクトップ", FIREFOX_UA, "firefox"],
    ["Safari macOS", SAFARI_MACOS_UA, "webkit"],
    ["Safari iOS", SAFARI_IOS_UA, "webkit"],
    ["Firefox iOS", FIREFOX_IOS_UA, "webkit"],
    ["Chrome iOS", CHROME_IOS_UA, "webkit"],
    ["Node", NODE_UA, "unknown"],
    ["Bun", BUN_UA, "unknown"],
    ["空文字", "", "unknown"],
    ["未知の UA", UNKNOWN_UA, "unknown"],
  ])("%s を判定する", ([_label, userAgent, expected], { expect }) => {
    // 実行
    const result = detectBrowserEngine(userAgent);

    // 検証
    expect(result).toBe(expected);
  });
});

describe("resolveBrowserStrategy", () => {
  test("Chromium は reuse と encodeInto 閾値なしを選ぶ", ({ expect }) => {
    // 実行
    const result = resolveBrowserStrategy(CHROMIUM_UA);

    // 検証
    expect(result).toStrictEqual({
      encode: "reuse",
      engine: "chromium",
      countBytesEncodeIntoThreshold: undefined,
    });
  });

  test("Firefox は direct と 1024 文字の閾値を選ぶ", ({ expect }) => {
    // 実行
    const result = resolveBrowserStrategy(FIREFOX_UA);

    // 検証
    expect(result).toStrictEqual({
      encode: "direct",
      engine: "firefox",
      countBytesEncodeIntoThreshold: 1024,
    });
  });

  test("WebKit は reuse と 512 文字の閾値を選ぶ", ({ expect }) => {
    // 実行
    const result = resolveBrowserStrategy(SAFARI_MACOS_UA);

    // 検証
    expect(result).toStrictEqual({
      encode: "reuse",
      engine: "webkit",
      countBytesEncodeIntoThreshold: 512,
    });
  });

  test("未知の環境は reuse と encodeInto 閾値なしを選ぶ", ({ expect }) => {
    // 実行
    const result = resolveBrowserStrategy(NODE_UA);

    // 検証
    expect(result).toStrictEqual({
      encode: "reuse",
      engine: "unknown",
      countBytesEncodeIntoThreshold: undefined,
    });
  });
});

describe("browserStrategy", () => {
  test("実行環境の navigator.userAgent から解決した戦略と一致する", ({ expect }) => {
    // 準備
    const userAgent =
      typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
        ? navigator.userAgent
        : "";

    // 実行
    const expected = resolveBrowserStrategy(userAgent);

    // 検証
    expect(browserStrategy).toStrictEqual(expected);
  });
});
