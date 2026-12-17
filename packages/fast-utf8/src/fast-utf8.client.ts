import { FastUtf8Base } from "./_fast-utf8-base.js";
import type { FastUtf8Options, FastUtf8CloneOptions } from "./_types.js";
import { isValidUtf8JS, countBytesBrowser } from "./_utf8-codec.js";

const PREFER_DIRECT_ENCODE =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Firefox/");

export type {
  ICacheMap,
  DecodeInput,
  FastUtf8Options,
  EncodeIntoResult,
  FastUtf8CloneOptions,
} from "./_types.js";

/**
 * 内部バッファーの再利用とキャッシュを備えた UTF-8 エンコーダー / デコーダーです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#fast-utf8)
 */
export class FastUtf8 extends FastUtf8Base {
  /**
   * [API Reference](https://tai-kun.github.io/fast-utf8/api#constructor)
   */
  public constructor(options: FastUtf8Options = {}) {
    super(options);
  }

  public clone(overrides: FastUtf8CloneOptions = {}): FastUtf8 {
    return new FastUtf8(this.resolveCloneOptions(overrides));
  }

  protected encodeUncached(input: string): Uint8Array<ArrayBuffer> {
    if (PREFER_DIRECT_ENCODE) {
      return this.getEncoder().encode(input);
    }

    return this.encodeReuseShort(input);
  }

  protected countBytesUncached(input: string): number {
    return countBytesBrowser(input);
  }

  protected isValidUtf8Bytes(input: Uint8Array<ArrayBufferLike>): boolean {
    return isValidUtf8JS(input);
  }
}
