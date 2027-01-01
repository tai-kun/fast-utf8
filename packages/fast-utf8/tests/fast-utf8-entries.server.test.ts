import { Buffer } from "node:buffer";

import { vi, test, describe } from "vite-plus/test";

import { FastUtf8 as BunFastUtf8, LatestOneCacheMap as BunCacheMap } from "../src/fast-utf8.bun.js";
import type {
  ICacheMap as BunCacheMapContract,
  DecodeInput as BunDecodeInput,
  FastUtf8Options as BunOptions,
  EncodeIntoResult as BunEncodeIntoResult,
  FastUtf8CloneOptions as BunCloneOptions,
} from "../src/fast-utf8.bun.js";
import {
  FastUtf8 as NodeRootFastUtf8,
  LatestOneCacheMap as NodeRootCacheMap,
} from "../src/fast-utf8.node.js";
import type {
  ICacheMap as NodeRootCacheMapContract,
  DecodeInput as NodeRootDecodeInput,
  FastUtf8Options as NodeRootOptions,
  EncodeIntoResult as NodeRootEncodeIntoResult,
  FastUtf8CloneOptions as NodeRootCloneOptions,
} from "../src/fast-utf8.node.js";
import { FastUtf8 as BrowserFastUtf8, LatestOneCacheMap as BrowserCacheMap } from "../src/index.js";
import type {
  ICacheMap as BrowserCacheMapContract,
  DecodeInput as BrowserDecodeInput,
  FastUtf8Options as BrowserOptions,
  EncodeIntoResult as BrowserEncodeIntoResult,
  FastUtf8CloneOptions as BrowserCloneOptions,
} from "../src/index.js";

interface AllEntryTypes {
  readonly decode: [BrowserDecodeInput, NodeRootDecodeInput, BunDecodeInput];
  readonly encodeInto: [BrowserEncodeIntoResult, NodeRootEncodeIntoResult, BunEncodeIntoResult];
  readonly clone: [BrowserCloneOptions, NodeRootCloneOptions, BunCloneOptions];
  readonly options: [BrowserOptions, NodeRootOptions, BunOptions];
  readonly cache: [BrowserCacheMapContract, NodeRootCacheMapContract, BunCacheMapContract];
}

const allEntryTypesCheck: AllEntryTypes = {
  cache: [new BrowserCacheMap(), new NodeRootCacheMap(), new BunCacheMap()],
  clone: [{}, {}, {}],
  decode: [new Uint8Array(), new Uint8Array(), new Uint8Array()],
  options: [{}, {}, {}],
  encodeInto: [
    {
      read: 0,
      written: 0,
    },
    {
      read: 0,
      written: 0,
    },
    {
      read: 0,
      written: 0,
    },
  ],
};
void allEntryTypesCheck;

interface FastUtf8Instance {
  readonly strict: boolean;
  caching: boolean;
  clone(overrides?: BrowserCloneOptions): FastUtf8Instance;
  decode(input: BrowserDecodeInput, options?: TextDecodeOptions): string;
  encode(input: string): Uint8Array<ArrayBuffer>;
  encodeInto(source: string, destination: Uint8Array): BrowserEncodeIntoResult;
  countBytes(input: string): number;
  isValidUtf8(input: string | BrowserDecodeInput): boolean;
  clearCache(): void;
}

interface FastUtf8Constructor {
  new (options?: BrowserOptions): FastUtf8Instance;
}

interface RuntimeEntry {
  readonly label: string;
  readonly FastUtf8: FastUtf8Constructor;
  readonly CacheMap: typeof BrowserCacheMap;
}

const entries: readonly RuntimeEntry[] = [
  {
    label: "index",
    CacheMap: BrowserCacheMap,
    FastUtf8: BrowserFastUtf8,
  },
  {
    label: "node",
    CacheMap: NodeRootCacheMap,
    FastUtf8: NodeRootFastUtf8,
  },
  {
    label: "bun",
    CacheMap: BunCacheMap,
    FastUtf8: BunFastUtf8,
  },
];

const longJa = "FastUtf8のパフォーマンステスト用文字列".repeat(100);
const shortJa = "こんにちは、世界！";

function encodeReference(input: string): Uint8Array {
  return new TextEncoder().encode(input);
}

function isReferenceValidUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

class RecordingCacheMap implements BrowserCacheMapContract {
  public readonly gets: string[] = [];
  public readonly sets: [string, Uint8Array<ArrayBuffer>][] = [];

  private readonly store = new Map<string, Uint8Array<ArrayBuffer>>();

  public get(text: string): Uint8Array<ArrayBuffer> | null {
    this.gets.push(text);
    return this.store.get(text) ?? null;
  }

  public set(text: string, data: Uint8Array<ArrayBuffer>): void {
    this.sets.push([text, data]);
    this.store.set(text, data);
  }

  public clear(): void {
    this.store.clear();
  }
}

describe("各ランタイムエントリーの公開 API", () => {
  for (const { label, CacheMap, FastUtf8 } of entries) {
    describe(label, () => {
      test("短い文字列と長い文字列を往復変換する", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({ caching: false });

        // 実行・検証
        for (const input of ["", "abc", shortJa, longJa, "a".repeat(5000)]) {
          const encoded = sut.encode(input);
          const expected = encodeReference(input);
          expect(encoded).toStrictEqual(expected);
          expect(Object.getPrototypeOf(encoded)).toBe(Uint8Array.prototype);
          expect(sut.decode(encoded)).toBe(input);
          expect(sut.countBytes(input)).toBe(expected.length);
          expect(sut.isValidUtf8(encoded)).toBe(true);
        }
      });

      test("孤立サロゲートを置換文字として扱う", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({
          strict: true,
          caching: false,
        });
        const input = "a\uD800b\uDC00\uD83D\uDE00";
        const expected = encodeReference(input);

        // 実行・検証
        expect(sut.encode(input)).toStrictEqual(expected);
        expect(sut.countBytes(input)).toBe(expected.length);
        expect(sut.decode(expected)).toBe("a\uFFFDb\uFFFD\uD83D\uDE00");
      });

      test("保持上限を超える長い文字列も正しく符号化する", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({ caching: false });
        const inputs = ["a".repeat(30_000), "あ".repeat(30_000)];

        // 実行・検証
        for (const input of inputs) {
          const expected = encodeReference(input);
          const encoded = sut.encode(input);
          expect(encoded).toStrictEqual(expected);
          expect(sut.countBytes(input)).toBe(expected.length);
          expect(sut.decode(encoded)).toBe(input);
        }
      });

      test("キャッシュヒットは独立したコピーを返す", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({ caching: true });
        const first = sut.encode(longJa);

        // 実行
        const second = sut.encode(longJa);

        // 検証
        expect(second).toStrictEqual(first);
        expect(second).not.toBe(first);
        first[0] = 0;
        second[0] = 0;
        expect(sut.encode(longJa)[0]).toBe(encodeReference(longJa)[0]);
      });

      test("countBytes はキャッシュを読み、ミス時に書き込まない", ({ expect }) => {
        // 準備
        const cache = new RecordingCacheMap();
        const sut = new FastUtf8({
          caching: true,
          cacheMap: cache,
        });

        // 実行
        const count = sut.countBytes(longJa);

        // 検証
        expect(count).toBe(encodeReference(longJa).length);
        expect(cache.gets).toStrictEqual([longJa]);
        expect(cache.sets.length).toBe(0);
      });

      test("encodeInto の完全書き込みと部分書き込み", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({ caching: true });
        const source = "aあ";
        const partial = new Uint8Array(2);
        const full = new Uint8Array(8);

        // 実行
        const partialResult = sut.encodeInto(source, partial);
        const fullResult = sut.encodeInto(source, full);
        full[0] = 0x7a;
        const cached = sut.encode(source);

        // 検証
        expect(partialResult).toStrictEqual({
          read: 1,
          written: 1,
        });
        expect(fullResult).toStrictEqual({
          read: 2,
          written: 4,
        });
        expect(cached).toStrictEqual(encodeReference(source));
      });

      test("Buffer の書き込み先でもキャッシュが分離される", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({ caching: true });
        const destination = Buffer.alloc(8);
        const source = "abc";

        // 実行
        sut.encodeInto(source, destination);
        destination[0] = 0x7a;
        const cached = sut.encode(source);

        // 検証
        expect(cached).toStrictEqual(encodeReference(source));
      });

      test("unsafeBuffer 指定時はそのバッファーへ書き込む", ({ expect }) => {
        // 準備
        const shared = new Uint8Array(32);
        const sut = new FastUtf8({
          caching: false,
          unsafeBuffer: shared,
        });

        // 実行
        const encoded = sut.encode(shortJa);

        // 検証
        expect(encoded).toStrictEqual(encodeReference(shortJa));
        expect(shared.subarray(0, encoded.length)).toStrictEqual(encodeReference(shortJa));
      });

      test("decode の BOM・strict・stream を維持する", ({ expect }) => {
        // 準備
        const strict = new FastUtf8({ strict: true });
        const ignoreBom = new FastUtf8({ ignoreBOM: true });
        const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x61]);
        const stream = new FastUtf8();
        const multibyte = encodeReference("あ");

        // 実行・検証
        expect(strict.decode(bom)).toBe("a");
        expect(() => strict.decode(new Uint8Array([0xff]))).toThrow();
        expect(ignoreBom.decode(bom)).toBe("\uFEFFa");
        expect(stream.decode(multibyte.subarray(0, 1), { stream: true })).toBe("");
        expect(stream.decode(multibyte.subarray(1), { stream: true })).toBe("あ");
        expect(stream.decode(new Uint8Array())).toBe("");
      });

      test("clone は実行時クラスと設定を引き継ぐ", ({ expect }) => {
        // 準備
        const sut = new FastUtf8({
          strict: true,
          caching: false,
          ignoreBOM: true,
        });

        // 実行
        const cloned = sut.clone();

        // 検証
        expect(cloned).toBeInstanceOf(FastUtf8);
        expect(cloned.strict).toBe(true);
        expect(cloned.caching).toBe(false);
        expect(cloned.decode(new Uint8Array([0xef, 0xbb, 0xbf]))).toBe("\uFEFF");
        expect(() => cloned.decode(new Uint8Array([0xff]))).toThrow();
      });

      test("isValidUtf8 は短い入力と長い入力で参照実装と一致する", ({ expect }) => {
        // 準備
        const sut = new FastUtf8();
        const shortJaEncoded = encodeReference(shortJa);
        const invalidLong = new Uint8Array(encodeReference(longJa));
        invalidLong[Math.floor(invalidLong.length / 2)] = 0xff;
        const validArray = new Uint8Array([0xff, 0xe3, 0x81, 0x82, 0xff]);
        const validSubarray = validArray.subarray(1, 4);
        const invalidSubarray = validArray.subarray(0, 2);
        const dataView = new DataView(validArray.buffer, validArray.byteOffset + 1, 3);
        const paddedBytes = new Uint8Array(encodeReference(longJa).length + 2);
        paddedBytes.set(encodeReference(longJa), 1);
        const longSubarray = paddedBytes.subarray(1, paddedBytes.length - 1);
        const arrayBuffer = encodeReference(longJa).buffer;
        const typedArray = new Uint16Array(encodeReference("abcd").buffer);
        const sharedArrayBuffer = new SharedArrayBuffer(longSubarray.length);
        const sharedView = new Uint8Array(sharedArrayBuffer);
        sharedView.set(longSubarray);
        const invalidSharedView = new Uint8Array(new SharedArrayBuffer(longSubarray.length));
        invalidSharedView.set(longSubarray);
        invalidSharedView[0] = 0xff;
        const rawSharedArrayBuffer = new SharedArrayBuffer(shortJaEncoded.length);
        new Uint8Array(rawSharedArrayBuffer).set(shortJaEncoded);
        const inputs = [
          ["short valid", new Uint8Array([0x61, 0xe3, 0x81, 0x82]), true],
          ["short invalid", new Uint8Array([0xe3, 0x28, 0xa1]), false],
          ["long valid", encodeReference(longJa), true],
          ["long invalid", invalidLong, false],
          ["subarray valid", validSubarray, true],
          ["subarray invalid", invalidSubarray, false],
          ["long subarray valid", longSubarray, true],
          ["DataView valid", dataView, true],
          ["ArrayBuffer valid", arrayBuffer, true],
          ["TypedArray valid", typedArray, true],
          ["SharedArrayBuffer valid", sharedView, true],
          ["SharedArrayBuffer invalid", invalidSharedView, false],
          ["raw SharedArrayBuffer valid", rawSharedArrayBuffer, true],
        ] as const;

        // 実行・検証
        expect(sut.isValidUtf8("anything")).toBe(true);
        for (const [_inputLabel, input, expected] of inputs) {
          expect(sut.isValidUtf8(input)).toBe(expected);
          const bytes = ArrayBuffer.isView(input)
            ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
            : new Uint8Array(input);
          expect(sut.isValidUtf8(input)).toBe(isReferenceValidUtf8(bytes));
        }
        expect(sut.isValidUtf8(new Uint8Array([0xef, 0xbb, 0xbf]))).toBe(true);
        expect(sut.isValidUtf8(new ArrayBuffer(0))).toBe(true);
      });

      test("LatestOneCacheMap を named export する", ({ expect }) => {
        // 準備
        const cache = new CacheMap(4);

        // 実行
        cache.set("key", new Uint8Array([1, 2]));

        // 検証
        expect(cache.get("key")).toStrictEqual(new Uint8Array([1, 2]));
        expect(cache.get("missing")).toBeNull();
      });
    });
  }
});

describe("ブラウザ戦略とクライアント分岐（navigator スタブ検証）", () => {
  test("navigator 未定義・非文字列 userAgent では unknown 戦略になる", async ({ expect }) => {
    try {
      vi.stubGlobal("navigator", undefined);
      vi.resetModules();
      const mod1 = await import("../src/_browser-strategy.client.js");
      expect(mod1.browserStrategy.engine).toBe("unknown");

      vi.stubGlobal("navigator", { userAgent: 123 });
      vi.resetModules();
      const mod2 = await import("../src/_browser-strategy.client.js");
      expect(mod2.browserStrategy.engine).toBe("unknown");
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  test("Firefox UA では direct エンコードと閾値以上の countBytesEncodeInto が動作する", async ({
    expect,
  }) => {
    const firefoxUa =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";
    try {
      vi.stubGlobal("navigator", { userAgent: firefoxUa });
      vi.resetModules();
      const { FastUtf8: FirefoxFastUtf8 } = await import("../src/fast-utf8.client.js");
      const sut = new FirefoxFastUtf8({ caching: false });

      expect(sut.encode("hello")).toStrictEqual(encodeReference("hello"));
      // 閾値未満 (1023)・ちょうど (1024)・保持上限ちょうど (21845)・保持上限超過 (21846)
      for (const len of [1023, 1024, 21_845, 21_846]) {
        const s = "あ".repeat(len);
        expect(sut.countBytes(s)).toBe(len * 3);
      }
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  test("WebKit UA では閾値 512 以上で countBytesEncodeInto が動作する", async ({ expect }) => {
    const safariUa =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";
    try {
      vi.stubGlobal("navigator", { userAgent: safariUa });
      vi.resetModules();
      const { FastUtf8: SafariFastUtf8 } = await import("../src/fast-utf8.client.js");
      const sut = new SafariFastUtf8({ caching: false });

      for (const len of [511, 512, 21_846]) {
        const s = "あ".repeat(len);
        expect(sut.countBytes(s)).toBe(len * 3);
      }
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
