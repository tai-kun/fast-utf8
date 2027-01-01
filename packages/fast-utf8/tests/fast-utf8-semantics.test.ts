import { test, describe } from "vite-plus/test";

import type { ICacheMap } from "../src/_types.js";
import { toUint8Array } from "../src/_utf8-codec.js";
import { FastUtf8 } from "../src/fast-utf8.client.js";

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

describe("countBytes の境界", () => {
  test.for<[string, string, number]>([
    ["サロゲートペア", "\uD83D\uDE00", 4],
    ["末尾の孤立した上位サロゲート", "a\uD800", 4],
    ["非サロゲートが続く上位サロゲート", "\uD800ab", 5],
    ["孤立した下位サロゲート", "\uDC00", 3],
    ["上位サロゲートの連続", "\uD800\uD800", 6],
    ["下位サロゲートの連続", "\uDC00\uDC00", 6],
    ["サロゲートペアと孤立サロゲートの混在", "\uD83D\uDE00\uD800a\uDC00", 11],
    ["1 バイト境界の最大 (U+007F)", "\u007F", 1],
    ["2 バイト境界の最小 (U+0080)", "\u0080", 2],
    ["2 バイト境界の最大 (U+07FF)", "\u07FF", 2],
    ["3 バイト境界の最小 (U+0800)", "\u0800", 3],
    ["サロゲートペア最小 (U+D800 U+DC00)", "\uD800\uDC00", 4],
    ["サロゲートペア最大 (U+DBFF U+DFFF)", "\uDBFF\uDFFF", 4],
    ["上位サロゲート直前 + 下位サロゲート (U+D7FF U+DC00)", "\uD7FF\uDC00", 6],
    ["上位サロゲート最大 + 下位サロゲート直後 (U+DBFF U+E000)", "\uDBFF\uE000", 6],
    ["上位サロゲート最大 + 下位サロゲート直前 (U+DBFF U+DBFF)", "\uDBFF\uDBFF", 6],
  ])("%s を正しく数える", ([_label, input, expected], { expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: false });

    // 実行
    const result = sut.countBytes(input);

    // 検証
    expect(result).toBe(expected);
    expect(result).toBe(encodeReference(input).length);
  });

  test("境界の長さの文字列で参照実装と一致する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: false });
    const inputs = [
      "",
      "a",
      "a".repeat(15),
      "a".repeat(16),
      "a".repeat(17),
      "a".repeat(63),
      "a".repeat(64),
      "あ".repeat(15),
      "あ".repeat(16),
      "あ".repeat(17),
      "あ".repeat(64),
      "\uD800a",
      "a\uDC00",
      "\uD83D\uDE00",
    ];

    // 実行・検証
    for (const input of inputs) {
      expect(sut.countBytes(input)).toBe(encodeReference(input).length);
    }
  });

  test("戦略の閾値と保持上限付近の長さで参照実装と一致する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: false });
    const lengths = [511, 512, 1023, 1024, 21_845, 21_846] as const;
    const mixedPattern = "aあ\uD800\uD83D\uDE00";
    const makeInputs = (length: number): [string, string][] => [
      ["ascii", "a".repeat(length)],
      ["日本語", "あ".repeat(length)],
      ["混在", mixedPattern.repeat(Math.ceil(length / mixedPattern.length)).slice(0, length)],
      ["孤立サロゲート", "\uD800".repeat(length)],
    ];

    // 実行・検証
    for (const length of lengths) {
      for (const [_label, input] of makeInputs(length)) {
        expect(sut.countBytes(input)).toBe(encodeReference(input).length);
      }
    }
  });
});

describe("isValidUtf8 の境界", () => {
  test.for<[string, number[], boolean]>([
    ["空", [], true],
    ["ascii", [0x00, 0x61, 0x7f], true],
    ["2 バイト最小", [0xc2, 0x80], true],
    ["2 バイト最大", [0xdf, 0xbf], true],
    ["3 バイト最小", [0xe0, 0xa0, 0x80], true],
    ["3 バイト最大", [0xef, 0xbf, 0xbf], true],
    ["U+D7FF", [0xed, 0x9f, 0xbf], true],
    ["U+E000", [0xee, 0x80, 0x80], true],
    ["4 バイト最小", [0xf0, 0x90, 0x80, 0x80], true],
    ["4 バイト最大", [0xf4, 0x8f, 0xbf, 0xbf], true],
    ["BOM のみ", [0xef, 0xbb, 0xbf], true],
    ["BOM 付き文字列", [0xef, 0xbb, 0xbf, 0x61], true],
    ["単独の継続バイト", [0x80], false],
    ["単独の高い継続バイト", [0xbf], false],
    ["2 バイトの過長符号化", [0xc0, 0xaf], false],
    ["2 バイトのもう一つの過長符号化", [0xc1, 0xbf], false],
    ["3 バイトの過長符号化", [0xe0, 0x9f, 0xbf], false],
    ["4 バイトの過長符号化", [0xf0, 0x8f, 0xbf, 0xbf], false],
    ["サロゲート領域の先頭", [0xed, 0xa0, 0x80], false],
    ["サロゲート領域の末尾", [0xed, 0xbf, 0xbf], false],
    ["U+10FFFF 超", [0xf4, 0x90, 0x80, 0x80], false],
    ["5 バイト列の先頭", [0xf8], false],
    ["6 バイト列の先頭", [0xfc], false],
    ["不正な先頭バイト FE", [0xfe], false],
    ["不正な先頭バイト FF", [0xff], false],
    ["2 バイト列の欠落", [0xc2], false],
    ["2 バイト列の継続バイト不正", [0xc2, 0x20], false],
    ["3 バイト列の 1 バイト欠落", [0xe0, 0xa0], false],
    ["3 バイト列の 2 バイト目不正", [0xe1, 0x20, 0x80], false],
    ["3 バイト列の 3 バイト目不正", [0xe1, 0x80, 0x20], false],
    ["4 バイト列の 1 バイト欠落", [0xf0, 0x90, 0x80], false],
    ["4 バイト列の 2 バイト目不正", [0xf1, 0x7f, 0x80, 0x80], false],
    ["4 バイト列の 3 バイト目不正", [0xf1, 0x80, 0x7f, 0x80], false],
    ["3 バイト E0 第 2 バイト上限 (0xBF)", [0xe0, 0xbf, 0x80], true],
    ["3 バイト E0 第 2 バイト超過 (0xC0)", [0xe0, 0xc0, 0x80], false],
    ["3 バイト E1 最小", [0xe1, 0x80, 0x80], true],
    ["3 バイト EC 最大", [0xec, 0xbf, 0xbf], true],
    ["3 バイト ED 第 2 バイト下限 (0x80)", [0xed, 0x80, 0x80], true],
    ["3 バイト ED 第 2 バイト未満 (0x7F)", [0xed, 0x7f, 0x80], false],
    ["4 バイト F0 第 2 バイト上限 (0xBF)", [0xf0, 0xbf, 0x80, 0x80], true],
    ["4 バイト F0 第 2 バイト超過 (0xC0)", [0xf0, 0xc0, 0x80, 0x80], false],
    ["4 バイト F1 最小", [0xf1, 0x80, 0x80, 0x80], true],
    ["4 バイト F3 最大", [0xf3, 0xbf, 0xbf, 0xbf], true],
    ["4 バイト F4 第 2 バイト下限 (0x80)", [0xf4, 0x80, 0x80, 0x80], true],
    ["4 バイト F4 第 2 バイト未満 (0x7F)", [0xf4, 0x7f, 0x80, 0x80], false],
    [
      "ASCII 8 バイト境界の直後に不正バイト",
      [0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x80],
      false,
    ],
    ["ASCII 9 バイト境界で正常終了", [0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x61, 0x61], true],
    ["4 バイト列の 4 バイト目不正", [0xf1, 0x80, 0x80, 0x7f], false],
    ["不正なバイトの後に正しい並び", [0xff, 0xe3, 0x81, 0x82], false],
  ])("%s を判定する", ([_label, values, expected], { expect }) => {
    // 準備
    const sut = new FastUtf8();
    const input = new Uint8Array(values);

    // 実行
    const result = sut.isValidUtf8(input);

    // 検証
    expect(result).toBe(expected);
  });

  test("subarray・ArrayBuffer・DataView・TypedArray の範囲だけを判定する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();
    const padded = new Uint8Array([0xff, 0xe3, 0x81, 0x82, 0x61, 0xff]);
    const validSubarray = padded.subarray(1, 5);
    const invalidSubarray = padded.subarray(0, 2);
    const arrayBuffer = validSubarray.slice().buffer;
    const dataView = new DataView(padded.buffer, padded.byteOffset + 1, 4);
    const validUrl = new Uint16Array(validSubarray.slice().buffer);
    const invalidUrl = new Uint16Array(invalidSubarray.slice().buffer);
    const invalidArrayBuffer = new Uint8Array([0xff]).buffer;

    // 実行・検証
    expect(sut.isValidUtf8(validSubarray)).toBe(true);
    expect(sut.isValidUtf8(invalidSubarray)).toBe(false);
    expect(sut.isValidUtf8(arrayBuffer)).toBe(true);
    expect(sut.isValidUtf8(invalidArrayBuffer)).toBe(false);
    expect(sut.isValidUtf8(dataView)).toBe(true);
    expect(sut.isValidUtf8(validUrl)).toBe(true);
    expect(sut.isValidUtf8(invalidUrl)).toBe(false);
  });

  test("境界長の並びで参照実装と一致する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();
    const prefix = new Uint8Array([0x61, 0x62, 0x63, 0x64]);
    const invalidContinuations = new Uint8Array([0x80, 0xe3, 0x28, 0xa1, 0xed, 0xa0, 0x80, 0xff]);

    // 実行・検証
    for (let length = 0; length <= 80; length += 1) {
      const valid = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        valid[i] = prefix[i] ?? 0x61;
      }
      expect(sut.isValidUtf8(valid)).toBe(isReferenceValidUtf8(valid));

      for (const invalidByte of invalidContinuations) {
        if (length === 0) {
          continue;
        }
        const invalid = valid.slice();
        invalid[Math.min(length - 1, length >>> 1)] = invalidByte;
        expect(sut.isValidUtf8(invalid)).toBe(isReferenceValidUtf8(invalid));
      }
    }
  });

  test("決定論的な乱数入力で参照実装と一致する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();
    let seed = 0x12_34_56_78;
    const nextByte = (): number => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return seed >>> 24;
    };

    // 実行・検証
    for (let caseIndex = 0; caseIndex < 400; caseIndex += 1) {
      const length = caseIndex % 41;
      const bytes = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        bytes[i] = nextByte();
      }
      expect(sut.isValidUtf8(bytes)).toBe(isReferenceValidUtf8(bytes));
    }
  });
});

describe("decode の BOM・strict・stream", () => {
  test("stream で分割したマルチバイト文字を復元する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();
    const bytes = new TextEncoder().encode("あ");

    // 実行
    const first = sut.decode(bytes.subarray(0, 1), { stream: true });
    const second = sut.decode(bytes.subarray(1, 2), { stream: true });
    const third = sut.decode(bytes.subarray(2), { stream: true });
    const end = sut.decode(new Uint8Array());

    // 検証
    expect(first).toBe("");
    expect(second).toBe("");
    expect(third).toBe("あ");
    expect(end).toBe("");
  });

  test("stream で分割した BOM を既定で除去する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();

    // 実行
    const first = sut.decode(new Uint8Array([0xef]), { stream: true });
    const second = sut.decode(new Uint8Array([0xbb]), { stream: true });
    const third = sut.decode(new Uint8Array([0xbf, 0x61]));
    const end = sut.decode(new Uint8Array());

    // 検証
    expect(first).toBe("");
    expect(second).toBe("");
    expect(third).toBe("a");
    expect(end).toBe("");
  });

  test("ignoreBOM は stream で分割した BOM も保持する", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ ignoreBOM: true });

    // 実行
    const first = sut.decode(new Uint8Array([0xef]), { stream: true });
    const second = sut.decode(new Uint8Array([0xbb]), { stream: true });
    const third = sut.decode(new Uint8Array([0xbf, 0x61]));

    // 検証
    expect(first).toBe("");
    expect(second).toBe("");
    expect(third).toBe("\uFEFFa");
  });

  test("strict の不完全なストリームは終了時に例外を投げる", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ strict: true });

    // 実行
    const partial = sut.decode(new Uint8Array([0xe3, 0x81]), { stream: true });

    // 検証
    expect(partial).toBe("");
    expect(() => sut.decode(new Uint8Array())).toThrow();
  });

  test("strict は SAB や DataView の不正な範囲でも例外を投げる", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ strict: true });
    const bytes = new Uint8Array([0x61, 0xff, 0x62]);
    const view = new DataView(bytes.buffer, 1, 1);

    // 実行・検証
    expect(() => sut.decode(view)).toThrow();
    expect(sut.decode(new DataView(bytes.buffer, 0, 1))).toBe("a");
  });
});

describe("encodeInto の境界とキャッシュ分離", () => {
  test("マルチバイト文字の途中で打ち切られる", ({ expect }) => {
    // 準備
    const sut = new FastUtf8();

    // 実行
    const direct = sut.encodeInto("あ", new Uint8Array(2));
    const mixedDestination = new Uint8Array(2);
    const mixed = sut.encodeInto("aあ", mixedDestination);

    // 検証
    expect(direct).toStrictEqual({
      read: 0,
      written: 0,
    });
    expect(mixed).toStrictEqual({
      read: 1,
      written: 1,
    });
    expect(mixedDestination[0]).toBe(0x61);
  });

  test("完全書き込み後の書き換えがキャッシュへ影響しない", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: true });
    const destination = new Uint8Array(8);
    const source = "aあ";
    const expected = encodeReference(source);

    // 実行
    const result = sut.encodeInto(source, destination);
    destination[0] = 0x62;
    const cached = sut.encode(source);

    // 検証
    expect(result).toStrictEqual({
      read: 2,
      written: 4,
    });
    expect(cached).toStrictEqual(expected);
    expect(cached[0]).toBe(0x61);
  });

  test("同じ入力への部分書き込みはキャッシュの内容を壊さない", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: true });
    const source = "abc";
    const expected = encodeReference(source);
    sut.encodeInto(source, new Uint8Array(3));

    // 実行
    sut.encodeInto(source, new Uint8Array(1));
    const cached = sut.encode(source);

    // 検証
    expect(cached).toStrictEqual(expected);
  });

  test("subarray の書き込み先でもキャッシュが独立コピーになる", ({ expect }) => {
    // 準備
    const sut = new FastUtf8({ caching: true });
    const backing = new Uint8Array(8);
    const destination = backing.subarray(2, 6);
    const source = "abc";

    // 実行
    sut.encodeInto(source, destination);
    destination[0] = 0x7a;
    backing[2] = 0x7b;
    const cached = sut.encode(source);

    // 検証
    expect(cached).toStrictEqual(encodeReference(source));
  });
});

describe("キャッシュ・バッファー・既定オプションの境界", () => {
  test("既定オプションは strict=false、caching=true である", ({ expect }) => {
    const sut = new FastUtf8();
    expect(sut.strict).toBe(false);
    expect(sut.caching).toBe(true);
    expect(sut.decode(new Uint8Array([0xff]))).toBe("\uFFFD");
  });

  test("toUint8Array は純粋な Uint8Array をコピーせず同一参照のまま返す", ({ expect }) => {
    const raw = new Uint8Array([0x61, 0x62]);
    expect(toUint8Array(raw)).toBe(raw);
  });

  test("clearCache はキャッシュを空にし、countBytes もキャッシュを参照する", ({ expect }) => {
    let clears = 0;
    const store = new Map<string, Uint8Array<ArrayBuffer>>();
    const cacheMap: ICacheMap = {
      get(key) {
        return store.get(key);
      },
      set(key, value) {
        store.set(key, value);
      },
      clear() {
        clears += 1;
        store.clear();
      },
      maxCacheSize: 4,
    };
    const sut = new FastUtf8({ cacheMap });

    // ちょうど maxCacheSize (4 バイト) はキャッシュされ、5 バイトはキャッシュされない
    sut.encode("abcd");
    expect(store.has("abcd")).toBe(true);
    sut.encode("abcde");
    expect(store.has("abcde")).toBe(false);

    // countBytes はキャッシュ値を返す
    store.set("fake", new Uint8Array(9));
    expect(sut.countBytes("fake")).toBe(9);

    // clearCache でクリアされる
    sut.clearCache();
    expect(clears).toBe(1);
    expect(store.size).toBe(0);
  });

  test("caching=false のとき encode・encodeInto はキャッシュを読み書きしない", ({ expect }) => {
    let gets = 0;
    let sets = 0;
    const cacheMap: ICacheMap = {
      get() {
        gets += 1;
        return new Uint8Array([0x7a]);
      },
      set() {
        sets += 1;
      },
      clear() {},
      maxCacheSize: 16,
    };
    const sut = new FastUtf8({
      caching: false,
      cacheMap,
    });

    expect(sut.encode("abc")).toStrictEqual(encodeReference("abc"));
    sut.encodeInto("abc", new Uint8Array(8));

    expect(gets).toBe(0);
    expect(sets).toBe(0);
  });

  test("encodeInto は maxCacheSize を超える結果をキャッシュしない", ({ expect }) => {
    let sets = 0;
    const cacheMap: ICacheMap = {
      get() {
        return undefined;
      },
      set() {
        sets += 1;
      },
      clear() {},
      maxCacheSize: 3,
    };
    const sut = new FastUtf8({
      caching: true,
      cacheMap,
    });

    sut.encodeInto("abcd", new Uint8Array(8));
    expect(sets).toBe(0);

    sut.encodeInto("abc", new Uint8Array(8));
    expect(sets).toBe(1);
  });

  test("unsafeBuffer 指定時は safeLength 以下で外部バッファーを再利用し、超過時は上書きしない", ({
    expect,
  }) => {
    const unsafeBuffer = new Uint8Array(6); // safeLength = 2
    const sut = new FastUtf8({
      caching: false,
      unsafeBuffer,
    });

    // safeLength ちょうど (2 文字) は unsafeBuffer に書き込まれる
    const r1 = sut.encode("ab");
    expect(r1).toStrictEqual(encodeReference("ab"));
    expect(unsafeBuffer[0]).toBe(0x61);
    expect(unsafeBuffer[1]).toBe(0x62);

    // safeLength 超過 (3 文字) は unsafeBuffer を使わない
    unsafeBuffer.fill(0x55);
    const r2 = sut.encode("cde");
    expect(r2).toStrictEqual(encodeReference("cde"));
    expect(unsafeBuffer[0]).toBe(0x55);

    // clone() も unsafeBuffer を引き継ぐ
    const cloned = sut.clone();
    const r3 = cloned.encode("xy");
    expect(r3).toStrictEqual(encodeReference("xy"));
    expect(unsafeBuffer[0]).toBe(0x78);
    expect(unsafeBuffer[1]).toBe(0x79);
  });
});
