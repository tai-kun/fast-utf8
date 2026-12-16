import { FastUtf8 } from "../src/bun.server.js";
import { registerFastUtf8Benchmarks } from "./fast-utf8.suite.js";

registerFastUtf8Benchmarks(FastUtf8);
