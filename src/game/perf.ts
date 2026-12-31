/**
 * Frame-cost probe.
 *
 * Off unless the page is opened with `?perf=1`, and then it costs a pair of
 * `performance.now()` calls per instrumented section, which is what the
 * measurement harness compares against itself before and after a change.
 *
 * It answers one question: where does a frame's wall-clock time go. Everything
 * is per-name accumulated (count / total / max) so the report can show both the
 * average cost of a section and its worst single occurrence - a section that is
 * cheap on average but occasionally takes 900 ms is a stall, not a cost, and
 * the two need different fixes.
 *
 * Read it from the console: `__ktaPerf.snapshot()`.
 */

export interface PerfBucket {
  /** How many times the section ran inside the capture window. */
  count: number;
  /** Summed milliseconds. */
  total: number;
  /** Worst single run, in milliseconds. */
  max: number;
  /** Most recent run, in milliseconds. */
  last: number;
}

export interface PerfFrameStats {
  count: number;
  mean: number;
  p50: number;
  p95: number;
  max: number;
}

export interface PerfSnapshot {
  windowMs: number;
  frames: PerfFrameStats;
  /** Frame intervals in milliseconds, oldest first. */
  intervals: number[];
  buckets: Record<string, PerfBucket>;
  /** JS heap in MiB, sampled once per frame; the drops are collections. */
  heap: number[];
}

/**
 * Build-time switch.
 *
 * A delivery build must not carry the probe, and a runtime flag is not enough:
 * a static import keeps this module in the graph and a URL check is invisible
 * to a string grep, so "perf=1" greps to zero while buildCity, drawCalls and
 * lodCulling sit in the shipped bundle. This is replaced with a literal at
 * build time, so a build without it drops every guarded call site - and the
 * strings they pass - as dead code. A measurement build sets
 * VITE_KTA_PERF=1 and gets the probe back.
 */
const PROBE = import.meta.env.VITE_KTA_PERF === '1';

const enabled = PROBE && (() => {
  try {
    return new URLSearchParams(window.location.search).has('perf');
  } catch {
    return false;
  }
})();

/** True when the probe is collecting. Guard heavy work behind this. */
export const perfOn = PROBE;

const buckets = new Map<string, PerfBucket>();
const starts = new Map<string, number>();
let intervals: number[] = [];
let heap: number[] = [];
let lastFrameAt = 0;
let windowStart = 0;

const MAX_SAMPLES = 4000;

export function perfBegin(name: string): void {
  if (!enabled) return;
  starts.set(name, performance.now());
}

export function perfEnd(name: string): void {
  if (!enabled) return;
  const start = starts.get(name);
  if (start === undefined) return;
  addSample(name, performance.now() - start);
}

/** Record a duration measured elsewhere (a sub-system that times itself). */
export function perfSample(name: string, ms: number): void {
  if (!enabled) return;
  addSample(name, ms);
}

function addSample(name: string, ms: number): void {
  let bucket = buckets.get(name);
  if (!bucket) {
    bucket = { count: 0, total: 0, max: 0, last: 0 };
    buckets.set(name, bucket);
  }
  bucket.count += 1;
  bucket.total += ms;
  bucket.last = ms;
  if (ms > bucket.max) bucket.max = ms;
}

/** Call once at the top of every rendered frame. */
export function perfFrameStart(): void {
  if (!enabled) return;
  const now = performance.now();
  if (!windowStart) windowStart = now;
  if (lastFrameAt > 0) {
    intervals.push(now - lastFrameAt);
    if (intervals.length > MAX_SAMPLES) intervals.shift();
  }
  lastFrameAt = now;
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  if (mem) {
    heap.push(mem.usedJSHeapSize / (1024 * 1024));
    if (heap.length > MAX_SAMPLES) heap.shift();
  }
}

/** Count something that happened this frame without timing it. */
const counters = new Map<string, number>();
export function perfCount(name: string, by = 1): void {
  if (!enabled) return;
  counters.set(name, (counters.get(name) ?? 0) + by);
}

function stats(values: number[]): PerfFrameStats {
  if (values.length === 0) return { count: 0, mean: 0, p50: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    count: sorted.length,
    mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted[sorted.length - 1],
  };
}

export function perfSnapshot(): PerfSnapshot & { counters: Record<string, number> } {
  const out: Record<string, PerfBucket> = {};
  for (const [name, bucket] of buckets) out[name] = { ...bucket };
  return {
    windowMs: windowStart ? performance.now() - windowStart : 0,
    frames: stats(intervals),
    intervals: [...intervals],
    buckets: out,
    heap: [...heap],
    counters: Object.fromEntries(counters),
  };
}

export function perfReset(): void {
  if (!enabled) return;
  buckets.clear();
  counters.clear();
  starts.clear();
  intervals = [];
  heap = [];
  lastFrameAt = 0;
  windowStart = 0;
}

if (PROBE && enabled && typeof window !== 'undefined') {
  (window as unknown as { __ktaPerf: unknown }).__ktaPerf = {
    snapshot: perfSnapshot,
    reset: perfReset,
  };
}
