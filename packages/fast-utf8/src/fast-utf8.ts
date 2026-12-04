import { LatestOneCacheMap } from "./latest-one-cache-map.js";

const DEFAULT_ALLOCATE_SIZE = 1024;

/**
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#types)
 */
export type DecodeInput = NonNullable<Parameters<TextDecoder["decode"]>[0]>;

/**
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#types)
 */
export type EncodeIntoResult = ReturnType<TextEncoder["encodeInto"]>;

/**
 * エンコード結果のキャッシュストア契約です。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#icache-map)
 */
export interface ICacheMap {
  readonly maxCacheSize?: number;
  clear(): void;
  get(text: string): Uint8Array<ArrayBuffer> | null | undefined;
  set(text: string, data: Uint8Array<ArrayBuffer>): void;
}

/**
 * `FastUtf8` コンストラクターのオプションです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#options)
 */
export interface FastUtf8Options {
  readonly strict?: boolean | undefined;
  readonly caching?: boolean | undefined;
  readonly cacheMap?: ICacheMap | undefined;
  readonly ignoreBOM?: boolean | undefined;
  readonly allocateSize?: number | undefined;
  readonly unsafeBuffer?: Uint8Array<ArrayBuffer> | undefined;
}

/**
 * `FastUtf8#clone` の上書きオプションです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#clone-options)
 */
export type FastUtf8CloneOptions = FastUtf8Options;

/**
 * 内部バッファーの再利用とキャッシュを備えた UTF-8 エンコーダー / デコーダーです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#fast-utf8)
 */
export class FastUtf8 {
  /**
   * 厳格モードが有効かどうかです。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#properties)
   */
  public readonly strict: boolean;

  /**
   * エンコード結果のキャッシュが有効かどうかです。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#properties)
   */
  public caching: boolean;

  private readonly allocateSize: number;
  private readonly cacheMap: ICacheMap;
  private readonly externalBuffer: Uint8Array<ArrayBuffer> | undefined;
  private readonly ignoreBOM: boolean;
  private readonly safeLength: number;

  private assertDecoder: TextDecoder | undefined;
  private decoder: TextDecoder | undefined;
  private encoder: TextEncoder | undefined;
  private reusableBuffer: Uint8Array<ArrayBuffer> | undefined;

  /**
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#constructor)
   */
  public constructor(options: FastUtf8Options = {}) {
    const {
      strict = false,
      caching = true,
      cacheMap = new LatestOneCacheMap(),
      ignoreBOM = false,
      allocateSize = DEFAULT_ALLOCATE_SIZE,
      unsafeBuffer,
    } = options;

    this.strict = strict;
    this.caching = caching;
    this.cacheMap = cacheMap;
    this.ignoreBOM = ignoreBOM;

    if (unsafeBuffer !== undefined) {
      this.allocateSize = unsafeBuffer.byteLength;
      this.externalBuffer = unsafeBuffer;
      this.reusableBuffer = unsafeBuffer;
    } else {
      this.allocateSize = allocateSize;
      this.externalBuffer = undefined;
      this.reusableBuffer = undefined;
    }

    // UTF-16 の 1 コード単位は UTF-8 で最大 3 バイトになるため、確実に収まる最大文字数を算出します。
    // https://developer.mozilla.org/docs/Web/API/TextEncoder/encodeInto
    this.safeLength = Math.floor(this.allocateSize / 3);
  }

  /**
   * 現在の設定を引き継いだ新しいインスタンスを作成します。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#clone)
   */
  public clone(overrides: FastUtf8CloneOptions = {}): FastUtf8 {
    return new FastUtf8({
      strict: overrides.strict ?? this.strict,
      caching: overrides.caching ?? this.caching,
      cacheMap: overrides.cacheMap ?? this.cacheMap,
      ignoreBOM: overrides.ignoreBOM ?? this.ignoreBOM,
      allocateSize: overrides.allocateSize ?? this.allocateSize,
      unsafeBuffer: overrides.unsafeBuffer ?? this.externalBuffer,
    });
  }

  /**
   * UTF-8 バイト列を文字列へデコードします。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#decode)
   */
  public decode(input: DecodeInput, options?: TextDecodeOptions): string {
    return this.getDecoder().decode(input, options);
  }

  /**
   * 文字列を UTF-8 バイト列へエンコードします。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#encode)
   */
  public encode(input: string): Uint8Array<ArrayBuffer> {
    const cached = this.readCache(input);
    if (cached !== undefined) {
      return cached.slice();
    }

    const encoded = this.encodeUncached(input);

    if (this.strict) {
      this.assertValid(encoded);
    }

    this.writeCache(input, encoded);

    return encoded;
  }

  /**
   * 文字列を指定した `Uint8Array` へ直接エンコードします。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#encode-into)
   */
  public encodeInto(source: string, destination: Uint8Array): EncodeIntoResult {
    const result = this.getEncoder().encodeInto(source, destination);

    if (result.read !== source.length) {
      return result;
    }

    const encoded = destination.subarray(0, result.written);

    if (this.strict) {
      this.assertValid(encoded);
    }

    this.writeCache(source, encoded);

    return result;
  }

  /**
   * 文字列を UTF-8 に変換したときのバイト数を返します。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#count-bytes)
   */
  public countBytes(input: string): number {
    const cached = this.readCache(input);
    if (cached !== undefined) {
      return cached.length;
    }

    const encoded = this.encodeForCounting(input);

    if (this.strict) {
      this.assertValid(encoded);
    }

    this.writeCache(input, encoded);

    return encoded.length;
  }

  /**
   * 入力が妥当な UTF-8 かどうかを判定します。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#is-valid-utf8)
   */
  public isValidUtf8(input: string | DecodeInput): boolean {
    if (typeof input === "string" || input.byteLength <= 0) {
      return true;
    }

    try {
      this.getAssertDecoder().decode(input);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * キャッシュをすべて削除します。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#clear-cache)
   */
  public clearCache(): void {
    this.cacheMap.clear();
  }

  private getReusableBuffer(): Uint8Array<ArrayBuffer> {
    this.reusableBuffer ??= new Uint8Array(this.allocateSize);
    return this.reusableBuffer;
  }

  private getDecoder(): TextDecoder {
    this.decoder ??= new TextDecoder("utf-8", {
      fatal: this.strict,
      ignoreBOM: this.ignoreBOM,
    });
    return this.decoder;
  }

  private getAssertDecoder(): TextDecoder {
    this.assertDecoder ??= new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: this.ignoreBOM,
    });
    return this.assertDecoder;
  }

  private getEncoder(): TextEncoder {
    this.encoder ??= new TextEncoder();
    return this.encoder;
  }

  private readCache(text: string): Uint8Array<ArrayBuffer> | undefined {
    if (!this.caching) {
      return undefined;
    }

    try {
      return this.cacheMap.get(text) ?? undefined;
    } catch {
      return undefined;
    }
  }

  private writeCache(text: string, data: Uint8Array): void {
    if (!this.caching || !this.isCacheable(data.length)) {
      return;
    }

    const copy = new Uint8Array(data);

    try {
      this.cacheMap.set(text, copy);
    } catch {
      // 外部提供のキャッシュ実装が例外を投げても本体のエンコード結果は返却します。
    }
  }

  private isCacheable(byteLength: number): boolean {
    return this.cacheMap.maxCacheSize === undefined || this.cacheMap.maxCacheSize >= byteLength;
  }

  private encodeUncached(input: string): Uint8Array<ArrayBuffer> {
    if (input.length <= this.safeLength) {
      const buffer = this.getReusableBuffer();
      const result = this.getEncoder().encodeInto(input, buffer);
      return buffer.slice(0, result.written);
    }

    return this.getEncoder().encode(input);
  }

  private encodeForCounting(input: string): Uint8Array {
    if (input.length <= this.safeLength) {
      const buffer = this.getReusableBuffer();
      const result = this.getEncoder().encodeInto(input, buffer);
      return buffer.subarray(0, result.written);
    }

    return this.getEncoder().encode(input);
  }

  private assertValid(input: Uint8Array): void {
    this.getAssertDecoder().decode(input);
  }
}
