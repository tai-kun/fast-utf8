import type {
  ICacheMap,
  DecodeInput,
  FastUtf8Options,
  EncodeIntoResult,
  FastUtf8CloneOptions,
} from "./_types.js";
import { toUint8Array } from "./_utf8-codec.js";
import { LatestOneCacheMap } from "./latest-one-cache-map.js";

const DEFAULT_ALLOCATE_SIZE = 1024;
const MAX_RETAINED_SCRATCH_BYTES = 64 * 1024;

/**
 * 内部バッファーの再利用とキャッシュを備えた UTF-8 エンコーダー / デコーダーです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#fast-utf8)
 */
export abstract class FastUtf8Base {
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

  private decoder: TextDecoder | undefined;
  private encoder: TextEncoder | undefined;
  private reusableBuffer: Uint8Array<ArrayBuffer> | undefined;
  private scratchBuffer: Uint8Array<ArrayBuffer> | undefined;

  protected constructor(options: FastUtf8Options = {}) {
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
  public abstract clone(overrides?: FastUtf8CloneOptions): FastUtf8Base;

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
      return new Uint8Array(cached);
    }

    const encoded =
      this.externalBuffer !== undefined && input.length <= this.safeLength
        ? this.encodeReuseShort(input)
        : this.encodeUncached(input);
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

    if (result.read !== source.length || !this.caching || !this.isCacheable(result.written)) {
      return result;
    }

    this.writeCachedDestination(source, destination, result.written);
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

    return this.countBytesUncached(input);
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

    return this.isValidUtf8Bytes(toUint8Array(input));
  }

  /**
   * キャッシュをすべて削除します。
   *
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#clear-cache)
   */
  public clearCache(): void {
    this.cacheMap.clear();
  }

  protected abstract encodeUncached(input: string): Uint8Array<ArrayBuffer>;

  protected abstract countBytesUncached(input: string): number;

  protected abstract isValidUtf8Bytes(input: Uint8Array<ArrayBufferLike>): boolean;

  protected resolveCloneOptions(overrides: FastUtf8CloneOptions = {}): FastUtf8Options {
    return {
      strict: overrides.strict ?? this.strict,
      caching: overrides.caching ?? this.caching,
      cacheMap: overrides.cacheMap ?? this.cacheMap,
      ignoreBOM: overrides.ignoreBOM ?? this.ignoreBOM,
      allocateSize: overrides.allocateSize ?? this.allocateSize,
      unsafeBuffer: overrides.unsafeBuffer ?? this.externalBuffer,
    };
  }

  protected getEncoder(): TextEncoder {
    this.encoder ??= new TextEncoder();
    return this.encoder;
  }

  protected encodeReuse(input: string): Uint8Array<ArrayBuffer> {
    const encoder = this.getEncoder();

    if (input.length <= this.safeLength) {
      const buffer = this.getReusableBuffer();
      const result = encoder.encodeInto(input, buffer);
      return buffer.slice(0, result.written);
    }

    const needed = input.length * 3;
    if (needed <= MAX_RETAINED_SCRATCH_BYTES) {
      const scratch = this.getScratchBuffer(needed);
      const result = encoder.encodeInto(input, scratch);
      return scratch.slice(0, result.written);
    }

    return this.encodeLarge(input);
  }

  protected encodeLarge(input: string): Uint8Array<ArrayBuffer> {
    return this.getEncoder().encode(input);
  }

  protected encodeReuseShort(input: string): Uint8Array<ArrayBuffer> {
    if (input.length > this.safeLength) {
      return this.getEncoder().encode(input);
    }

    const buffer = this.getReusableBuffer();
    const result = this.getEncoder().encodeInto(input, buffer);
    return buffer.slice(0, result.written);
  }

  protected countBytesEncodeInto(input: string): number | undefined {
    const needed = input.length * 3;
    if (needed > MAX_RETAINED_SCRATCH_BYTES) {
      return undefined;
    }

    const scratch = this.getScratchBuffer(needed);
    return this.getEncoder().encodeInto(input, scratch).written;
  }

  private getDecoder(): TextDecoder {
    this.decoder ??= new TextDecoder("utf-8", {
      fatal: this.strict,
      ignoreBOM: this.ignoreBOM,
    });
    return this.decoder;
  }

  private getReusableBuffer(): Uint8Array<ArrayBuffer> {
    this.reusableBuffer ??= new Uint8Array(this.allocateSize);
    return this.reusableBuffer;
  }

  private getScratchBuffer(minBytes: number): Uint8Array<ArrayBuffer> {
    if (this.scratchBuffer === undefined || this.scratchBuffer.byteLength < minBytes) {
      this.scratchBuffer = new Uint8Array(minBytes);
    }
    return this.scratchBuffer;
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

  private writeCachedDestination(text: string, destination: Uint8Array, written: number): void {
    let copy: Uint8Array<ArrayBuffer>;
    if (destination.constructor === Uint8Array) {
      copy = destination.slice(0, written);
    } else {
      copy = new Uint8Array(written);
      copy.set(new Uint8Array(destination.buffer, destination.byteOffset, written));
    }

    try {
      this.cacheMap.set(text, copy);
    } catch {
      // 外部提供のキャッシュ実装が例外を投げても本体のエンコード結果は返却します。
    }
  }

  private isCacheable(byteLength: number): boolean {
    return this.cacheMap.maxCacheSize === undefined || this.cacheMap.maxCacheSize >= byteLength;
  }
}
