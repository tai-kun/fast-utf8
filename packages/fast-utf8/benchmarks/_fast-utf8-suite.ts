import { test } from "vite-plus/test";

import type { DecodeInput, FastUtf8Options, EncodeIntoResult } from "../src/_types.js";

interface FastUtf8BenchmarkTarget {
  decode(input: DecodeInput): string;
  encode(input: string): Uint8Array<ArrayBuffer>;
  encodeInto(source: string, destination: Uint8Array): EncodeIntoResult;
  countBytes(input: string): number;
}

interface FastUtf8Constructor {
  new (options?: FastUtf8Options): FastUtf8BenchmarkTarget;
}

export function registerFastUtf8Benchmarks(FastUtf8Class: FastUtf8Constructor): void {
  const shortText = "こんにちは、世界！";
  const longText = "FastUtf8のパフォーマンステスト用文字列".repeat(100);
  const encodedShortBytes = new TextEncoder().encode(shortText);
  const encodedLongBytes = new TextEncoder().encode(longText);
  const encodeIntoDestination = new Uint8Array(1024);

  const nativeEncoder = new TextEncoder();
  const nativeDecoder = new TextDecoder();
  const fastUtf8 = new FastUtf8Class({
    caching: false,
    allocateSize: 1024,
  });
  const fastUtf8Cached = new FastUtf8Class({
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
        nativeDecoder.decode(encodedShortBytes);
      }),
      bench("FastUtf8", () => {
        fastUtf8.decode(encodedShortBytes);
      }),
    );
  });

  test("5. countBytes: Short", async ({ bench }) => {
    await bench.compare(
      bench("Native", () => {
        return nativeEncoder.encode(shortText).byteLength;
      }),
      bench("FastUtf8", () => {
        return fastUtf8.countBytes(shortText);
      }),
    );
  });

  test("6. countBytes: Long", async ({ bench }) => {
    await bench.compare(
      bench("Native", () => {
        return nativeEncoder.encode(longText).byteLength;
      }),
      bench("FastUtf8", () => {
        return fastUtf8.countBytes(longText);
      }),
    );
  });

  test("7. encodeInto", async ({ bench }) => {
    await bench.compare(
      bench("Native", () => {
        nativeEncoder.encodeInto(shortText, encodeIntoDestination);
      }),
      bench("FastUtf8", () => {
        fastUtf8.encodeInto(shortText, encodeIntoDestination);
      }),
    );
  });

  test("8. decode: Long", async ({ bench }) => {
    await bench.compare(
      bench("Native", () => {
        nativeDecoder.decode(encodedLongBytes);
      }),
      bench("FastUtf8", () => {
        fastUtf8.decode(encodedLongBytes);
      }),
    );
  });
}
