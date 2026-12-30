/**
 * Cooperative yielding for the start-up build.
 *
 * Building the city is thousands of meshes in one synchronous run. On a phone
 * that is several seconds with the main thread locked: the tap that started the
 * game gets no frame, so the game reads as frozen. These helpers cut the build
 * into slices and hand the thread back between them, so the page can paint and
 * take input while the world is still going up.
 *
 * `maybeYield` is cheap when it decides not to yield: a caller can sprinkle it
 * between statements without paying a frame for each one.
 */

/** Hand the main thread back for one turn, so pending paint and input run. */
export function yieldToMain(): Promise<void> {
  return new Promise<void>((resolve) => {
    const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (scheduler && typeof scheduler.yield === 'function') {
      void scheduler.yield().then(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
}

/** How long a slice may run before it has to give the thread back. */
const SLICE_MS = 8;

let sliceStart = typeof performance !== 'undefined' ? performance.now() : 0;

/** Start a new slice. Call before a build so its first slice is a full one. */
export function resetSlice(): void {
  sliceStart = typeof performance !== 'undefined' ? performance.now() : 0;
}

/** How many build steps have been taken, for the loading screen. */
let workSteps = 0;

/**
 * Count of maybeYield() calls so far.
 *
 * The texture and city passes call maybeYield() once per step they finish, so
 * this counter is a real count of finished work, not a clock. The engine reads
 * it to draw progress.
 */
export function workStepCount(): number {
  return workSteps;
}

/** Yield only if the current slice has used its budget. */
export async function maybeYield(): Promise<void> {
  workSteps += 1;
  if (typeof performance === 'undefined') return;
  if (performance.now() - sliceStart < SLICE_MS) return;
  await yieldToMain();
  sliceStart = performance.now();
}
