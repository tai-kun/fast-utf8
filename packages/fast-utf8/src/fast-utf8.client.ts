import { browserStrategy } from "./_browser-strategy.client.js";
import { FastUtf8Base } from "./_fast-utf8-base.js";
import type { FastUtf8Options, FastUtf8CloneOptions } from "./_types.js";
import { isValidUtf8JS, countBytesBrowser } from "./_utf8-codec.js";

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
class FastUtf8ClientBase extends FastUtf8Base {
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
    if (browserStrategy.encode === "direct") {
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

class FastUtf8CountBytesBrowser extends FastUtf8ClientBase {
  protected override countBytesUncached(input: string): number {
    return countBytesBrowser(input);
  }
}

class FastUtf8CountBytesEncodeInto extends FastUtf8ClientBase {
  protected override countBytesUncached(input: string): number {
    const threshold = browserStrategy.countBytesEncodeIntoThreshold;
    if (threshold !== undefined && input.length >= threshold) {
      const written = this.countBytesEncodeInto(input);
      if (written !== undefined) {
        return written;
      }
    }

    return countBytesBrowser(input);
  }
}

// V8 の JIT インライン化を阻害して countBytes の hot path が遅くなるため、戦略分岐はモジュール初期化時に選択します。
const FastUtf8Impl: typeof FastUtf8ClientBase =
  browserStrategy.countBytesEncodeIntoThreshold === undefined
    ? FastUtf8CountBytesBrowser
    : FastUtf8CountBytesEncodeInto;

/**
 * 内部バッファーの再利用とキャッシュを備えた UTF-8 エンコーダー / デコーダーです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#fast-utf8)
 */
export class FastUtf8 extends FastUtf8Impl {}
