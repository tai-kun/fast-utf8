import { test } from "vite-plus/test";

import { FastUtf8 } from "../src/fast-utf8.js";

const shortText = "こんにちは、世界！";
const longText = "FastUtf8のパフォーマンステスト用文字列".repeat(100);
const encodedBytes = new TextEncoder().encode(shortText);

const nativeEncoder = new TextEncoder();
const nativeDecoder = new TextDecoder();
const fastUtf8 = new FastUtf8({
  caching: false,
  allocateSize: 1024,
});
const fastUtf8Cached = new FastUtf8({
  caching: true,
  allocateSize: 1024,
});

test("1. encode: Buffer reuse", async ({ bench }) => {
  await bench.compare(
    bench("Native", () => {
      nativeEncoder.encode(shortText);
    }),
    bench("FastUtf8", () => {
      fastUtf8.encode(shortText);
    }),
  );
});

test("2. encode: Cache Hit", async ({ bench }) => {
  await bench.compare(
    bench("Native", () => {
      nativeEncoder.encode(shortText);
    }),
    bench("FastUtf8", () => {
      fastUtf8Cached.encode(shortText);
    }),
  );
});

test("3. encode: No Buffer", async ({ bench }) => {
  await bench.compare(
    bench("Native", () => {
      nativeEncoder.encode(longText);
    }),
    bench("FastUtf8", () => {
      fastUtf8.encode(longText);
    }),
  );
});

test("4. decode", async ({ bench }) => {
  await bench.compare(
    bench("Native", () => {
      nativeDecoder.decode(encodedBytes);
    }),
    bench("FastUtf8", () => {
      fastUtf8.decode(encodedBytes);
    }),
  );
});

test("5. isValidUtf8", async ({ bench }) => {
  await bench.compare(
    bench("String", () => {
      fastUtf8.isValidUtf8(shortText);
    }),
    bench("Bytes", () => {
      fastUtf8.isValidUtf8(encodedBytes);
    }),
  );
});
