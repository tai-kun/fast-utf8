const DEFAULT_MAX_CACHE_SIZE = 10 * 1024;

interface CacheEntry {
  readonly key: string;
  readonly value: Uint8Array<ArrayBuffer>;
}

/**
 * 直近 1 件のエンコード結果だけを保持するキャッシュ実装です。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#latest-one-cache-map)
 */
export class LatestOneCacheMap {
  /** キャッシュ可能な最大バイト長です。 */
  public readonly maxCacheSize: number;

  private entry: CacheEntry | undefined;

  /**
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#latest-one-cache-map)
   */
  public constructor(maxCacheSize: number = DEFAULT_MAX_CACHE_SIZE) {
    this.maxCacheSize = maxCacheSize;
  }

  /** 指定したキーに対応するキャッシュ済みのバイト列を返します。 */
  public get(key: string): Uint8Array<ArrayBuffer> | null {
    if (this.entry !== undefined && key === this.entry.key) {
      return this.entry.value;
    }

    return null;
  }

  /** 指定したキーとバイト列をキャッシュに保存します。上限を超える場合は保存しません。 */
  public set(key: string, value: Uint8Array<ArrayBuffer>): void {
    if (value.length > this.maxCacheSize) {
      return;
    }

    this.entry = {
      key,
      value,
    };
  }

  /** 保持しているキャッシュを削除します。 */
  public clear(): void {
    this.entry = undefined;
  }
}
