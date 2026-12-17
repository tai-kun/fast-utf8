export type BrowserEngine = "chromium" | "firefox" | "webkit" | "unknown";

export type EncodeStrategy = "direct" | "reuse";

export interface BrowserStrategy {
  readonly engine: BrowserEngine;
  readonly encode: EncodeStrategy;
  readonly countBytesEncodeIntoThreshold: number | undefined;
}

const FIREFOX_COUNT_BYTES_THRESHOLD = 1024;
const WEBKIT_COUNT_BYTES_THRESHOLD = 512;

export function detectBrowserEngine(userAgent: string): BrowserEngine {
  if (userAgent.includes("Firefox/") && !userAgent.includes("FxiOS")) {
    return "firefox";
  }

  if (
    userAgent.includes("Chrome/") ||
    userAgent.includes("Chromium/") ||
    userAgent.includes("HeadlessChrome/")
  ) {
    return "chromium";
  }

  if (userAgent.includes("AppleWebKit/")) {
    return "webkit";
  }

  return "unknown";
}

export function resolveBrowserStrategy(userAgent: string): BrowserStrategy {
  const engine = detectBrowserEngine(userAgent);

  switch (engine) {
    case "firefox":
      return {
        encode: "direct",
        engine,
        countBytesEncodeIntoThreshold: FIREFOX_COUNT_BYTES_THRESHOLD,
      };
    case "webkit":
      return {
        encode: "reuse",
        engine,
        countBytesEncodeIntoThreshold: WEBKIT_COUNT_BYTES_THRESHOLD,
      };
    case "chromium":
    case "unknown":
      return {
        encode: "reuse",
        engine,
        countBytesEncodeIntoThreshold: undefined,
      };
  }
}

function readNavigatorUserAgent(): string {
  if (typeof navigator === "undefined") {
    return "";
  }

  const userAgent: unknown = navigator.userAgent;
  return typeof userAgent === "string" ? userAgent : "";
}

export const browserStrategy: BrowserStrategy = resolveBrowserStrategy(readNavigatorUserAgent());
