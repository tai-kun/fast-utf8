import type { DecodeInput } from "./_types.js";

export function toUint8Array(input: DecodeInput): Uint8Array<ArrayBufferLike> {
  if (!ArrayBuffer.isView(input)) {
    return new Uint8Array(input);
  }

  if (isUint8ArrayView(input)) {
    return input;
  }

  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

function isUint8ArrayView(value: ArrayBufferView): value is Uint8Array<ArrayBufferLike> {
  return value.constructor === Uint8Array;
}

export function countBytesJS(input: string): number {
  let bytes = 0;
  const length = input.length;

  for (let i = 0; i < length; i += 1) {
    const code = input.charCodeAt(i);

    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x8_00) {
      bytes += 2;
    } else if (code >= 0xd8_00 && code <= 0xdb_ff && i + 1 < length) {
      const next = input.charCodeAt(i + 1);

      if (next >= 0xdc_00 && next <= 0xdf_ff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }

  return bytes;
}

const ASCII_PATTERN = /^\p{ASCII}*$/u;

export function countBytesBrowser(input: string): number {
  if (input.length >= 64 && ASCII_PATTERN.test(input)) {
    return input.length;
  }

  return countBytesJS(input);
}

export function isValidUtf8JS(bytes: Uint8Array<ArrayBufferLike>): boolean {
  const length = bytes.length;
  let i = 0;

  while (i < length) {
    const lead = bytes[i] ?? 0;

    if (lead < 0x80) {
      i += 1;

      while (i + 8 <= length) {
        const word =
          (bytes[i] ?? 0) |
          (bytes[i + 1] ?? 0) |
          (bytes[i + 2] ?? 0) |
          (bytes[i + 3] ?? 0) |
          (bytes[i + 4] ?? 0) |
          (bytes[i + 5] ?? 0) |
          (bytes[i + 6] ?? 0) |
          (bytes[i + 7] ?? 0);

        if (word >= 0x80) {
          break;
        }

        i += 8;
      }

      while (i < length && (bytes[i] ?? 0) < 0x80) {
        i += 1;
      }

      continue;
    }

    if (lead >= 0xc2 && lead <= 0xdf) {
      if (((bytes[i + 1] ?? 0) & 0xc0) !== 0x80) {
        return false;
      }
      i += 2;
    } else if (lead === 0xe0) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      if (second < 0xa0 || second > 0xbf || (third & 0xc0) !== 0x80) {
        return false;
      }
      i += 3;
    } else if ((lead >= 0xe1 && lead <= 0xec) || (lead >= 0xee && lead <= 0xef)) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      if ((second & 0xc0) !== 0x80 || (third & 0xc0) !== 0x80) {
        return false;
      }
      i += 3;
    } else if (lead === 0xed) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      if (second < 0x80 || second > 0x9f || (third & 0xc0) !== 0x80) {
        return false;
      }
      i += 3;
    } else if (lead === 0xf0) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      const fourth = bytes[i + 3] ?? 0;
      if (second < 0x90 || second > 0xbf || (third & 0xc0) !== 0x80 || (fourth & 0xc0) !== 0x80) {
        return false;
      }
      i += 4;
    } else if (lead >= 0xf1 && lead <= 0xf3) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      const fourth = bytes[i + 3] ?? 0;
      if ((second & 0xc0) !== 0x80 || (third & 0xc0) !== 0x80 || (fourth & 0xc0) !== 0x80) {
        return false;
      }
      i += 4;
    } else if (lead === 0xf4) {
      const second = bytes[i + 1] ?? 0;
      const third = bytes[i + 2] ?? 0;
      const fourth = bytes[i + 3] ?? 0;
      if (second < 0x80 || second > 0x8f || (third & 0xc0) !== 0x80 || (fourth & 0xc0) !== 0x80) {
        return false;
      }
      i += 4;
    } else {
      return false;
    }
  }

  return true;
}
