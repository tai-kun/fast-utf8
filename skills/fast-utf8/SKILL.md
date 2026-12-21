---
name: fast-utf8
description: "Use when encoding, decoding, counting bytes, or validating UTF-8 with fast-utf8. Covers FastUtf8 options, buffer reuse, caching with LatestOneCacheMap and ICacheMap, clone behavior, and performance best practices."
---

# fast-utf8

## Overview

`fast-utf8` provides `FastUtf8`, a UTF-8 encoder and decoder with internal buffer reuse and result caching. It is ESM-only (`"type": "module"`), sets `"sideEffects": false`, and runs in Node.js `>=22.0.0`, Bun, and browsers.

Through conditional package exports, it automatically loads an implementation tailored to Node.js, Bun, or browsers.

## Installation

```sh
npm i fast-utf8
```

## Imports

The package root exposes only named exports. Default imports cannot be used.

```ts
import { FastUtf8, LatestOneCacheMap } from "fast-utf8";
import type {
  DecodeInput,
  EncodeIntoResult,
  FastUtf8CloneOptions,
  FastUtf8Options,
  ICacheMap,
} from "fast-utf8";
```

## Basic Usage

```ts
import { FastUtf8 } from "fast-utf8";

const utf8 = new FastUtf8();

const bytes = utf8.encode("hello");
const text = utf8.decode(bytes);
const length = utf8.countBytes("hello");
const valid = utf8.isValidUtf8(bytes);
```

## Constructor Options and Properties

```ts
export interface FastUtf8Options {
  readonly strict?: boolean | undefined;
  readonly caching?: boolean | undefined;
  readonly cacheMap?: ICacheMap | undefined;
  readonly ignoreBOM?: boolean | undefined;
  readonly allocateSize?: number | undefined;
  readonly unsafeBuffer?: Uint8Array<ArrayBuffer> | undefined;
}
```

- `strict`: Defaults to `false`. When `true`, `decode()` throws a `TypeError` on invalid UTF-8 sequences instead of replacing them with U+FFFD (maps to `TextDecoder`'s `fatal` option). Readable via the instance's `readonly strict` property.
- `caching`: Defaults to `true`. Controls whether encode results are cached. The instance's `caching` property can be toggled at runtime.
- `cacheMap`: Defaults to `new LatestOneCacheMap()` (limit `10 * 1024` bytes). Accepts any custom `ICacheMap` implementation.
- `ignoreBOM`: Defaults to `false`. Passed directly to `TextDecoder`'s `ignoreBOM` option.
- `allocateSize`: Defaults to `1024` bytes. Sets the size of the internal reusable buffer. Because one UTF-16 code unit encodes to at most 3 UTF-8 bytes, inputs up to `Math.floor(allocateSize / 3)` code units fit in the reusable buffer.
- `unsafeBuffer`: Defaults to `undefined`. Uses a caller-provided `Uint8Array<ArrayBuffer>` as the reusable buffer. When specified, `unsafeBuffer.byteLength` takes precedence over `allocateSize`.

## Method Specification

- `encode(input: string): Uint8Array<ArrayBuffer>`: Encodes a string into UTF-8 bytes. On a cache hit, returns a fresh copy (`new Uint8Array(cached)`), so mutating the returned array does not alter the cached entry.
- `encodeInto(source: string, destination: Uint8Array): EncodeIntoResult`: Encodes directly into `destination`. When the entire string fits (`result.read === source.length`), `caching` is enabled, and the written byte count is within `maxCacheSize`, stores a copy of the written slice in the cache.
- `decode(input: DecodeInput, options?: TextDecodeOptions): string`: Decodes UTF-8 bytes into a string. The underlying `TextDecoder` is created lazily on first use.
- `countBytes(input: string): number`: Returns the UTF-8 byte length of `input`. On a cache hit, returns the cached byte length directly.
- `isValidUtf8(input: string | DecodeInput): boolean`: Checks whether `input` is valid UTF-8. Returns `true` for strings and zero-length byte inputs. In Node.js and Bun, validates short inputs in JavaScript and longer inputs via `node:buffer`'s `isUtf8`.
- `clearCache(): void`: Clears the cache by calling `cacheMap.clear()`.
- `clone(overrides?: FastUtf8CloneOptions): FastUtf8`: Creates a new instance inheriting the current options with optional overrides. Unless overridden, `cacheMap` and `unsafeBuffer` keep the same references as the original instance.

## `LatestOneCacheMap` and `ICacheMap`

```ts
export interface ICacheMap {
  readonly maxCacheSize?: number;
  clear(): void;
  get(text: string): Uint8Array<ArrayBuffer> | null | undefined;
  set(text: string, data: Uint8Array<ArrayBuffer>): void;
}
```

- `LatestOneCacheMap` retains only the most recent encoded entry. Its constructor defaults `maxCacheSize` to `10 * 1024` bytes (10 KiB) and skips entries larger than that limit.
- If a custom `ICacheMap`'s `get()` or `set()` throws, `FastUtf8` catches and ignores the exception so encoding still returns its result.

## Best Practices

### 1. Reuse a `FastUtf8` instance instead of creating one per call

`FastUtf8` holds a `TextEncoder`, `TextDecoder`, reusable buffers, and a cache internally. Instantiating `new FastUtf8()` on every call adds initialization and allocation overhead, so share an instance at the module or class level.

### 2. Set `caching: false` for one-off random strings or large payloads

When caching is enabled, `FastUtf8` copies the `Uint8Array` both when writing to the cache and when returning a cache hit. Keeping `caching: true` works well when calling `countBytes(text)` right before `encode(text)` or encoding repeated keys, whereas setting `caching: false` avoids unnecessary copies for unique, large payloads.

### 3. Override `cacheMap` or `unsafeBuffer` when isolating a cloned instance

`clone()` inherits omitted options from the original instance by reference. Pass a new `cacheMap` or a separate buffer if the cloned instance should not share cache state or buffer memory with the original.

```ts
const strictUtf8 = utf8.clone({
  strict: true,
  cacheMap: new LatestOneCacheMap(),
});
```

### 4. Do not share `unsafeBuffer` across concurrent or unrelated operations

Although `encode()` returns a freshly sliced `Uint8Array`, `unsafeBuffer` itself is overwritten on each encode call. Never pass a buffer that another operation is reading or writing concurrently.

### 5. Use `strict: true` or `isValidUtf8()` for untrusted input

With the default `strict: false`, invalid byte sequences are replaced with U+FFFD and decoding succeeds. Use `new FastUtf8({ strict: true })` to reject malformed UTF-8 with a `TypeError`, or validate beforehand with `isValidUtf8(bytes)`.
