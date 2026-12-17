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
