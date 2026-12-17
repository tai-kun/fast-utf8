import { BufferFastUtf8Base } from "./_buffer-fast-utf8-base.server.js";
import type { FastUtf8Options, FastUtf8CloneOptions } from "./_types.js";

export { LatestOneCacheMap } from "./latest-one-cache-map.js";
export type {
  ICacheMap,
  DecodeInput,
  FastUtf8Options,
  EncodeIntoResult,
  FastUtf8CloneOptions,
} from "./_types.js";

const NODE_MAJOR = Number.parseInt(process.versions.node, 10);
const USE_DIRECT_ENCODE = NODE_MAJOR >= 26;

/**
 * 内部バッファーの再利用とキャッシュを備えた UTF-8 エンコーダー / デコーダーです。
 *
 * [API Reference](https://tai-kun.github.io/fast-utf8/api#fast-utf8)
 */
export class FastUtf8 extends BufferFastUtf8Base {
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
    if (USE_DIRECT_ENCODE) {
      return this.getEncoder().encode(input);
    }

    return this.encodeReuse(input);
  }
}
