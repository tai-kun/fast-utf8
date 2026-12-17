import { Buffer, isUtf8 } from "node:buffer";

import { FastUtf8Base } from "./_fast-utf8-base.js";
import { countBytesJS, isValidUtf8JS } from "./_utf8-codec.js";

const COUNT_BYTES_JS_MAX_LENGTH = 16;
const VALIDATOR_JS_MAX_LENGTH = 32;

export abstract class BufferFastUtf8Base extends FastUtf8Base {
  protected override encodeLarge(input: string): Uint8Array<ArrayBuffer> {
    const prefixLength = Math.min(input.length, 128);
    let nonAscii = false;

    for (let i = 0; i < prefixLength; i += 1) {
      if (input.charCodeAt(i) >= 0x80) {
        nonAscii = true;
        break;
      }
    }

    if (!nonAscii) {
      return this.getEncoder().encode(input);
    }

    const scratch = new Uint8Array(input.length * 3);
    const result = this.getEncoder().encodeInto(input, scratch);
    return scratch.slice(0, result.written);
  }

  protected countBytesUncached(input: string): number {
    if (input.length <= COUNT_BYTES_JS_MAX_LENGTH) {
      return countBytesJS(input);
    }

    return Buffer.byteLength(input, "utf8");
  }

  protected isValidUtf8Bytes(input: Uint8Array<ArrayBufferLike>): boolean {
    if (input.length <= VALIDATOR_JS_MAX_LENGTH) {
      return isValidUtf8JS(input);
    }

    return isUtf8(input);
  }
}
