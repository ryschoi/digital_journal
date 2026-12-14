import type { ProfilerOnRenderCallback } from 'react';

/**
 * Development only: logs to the Metro console when the JS thread was too busy to answer touches, and React renders that
 * took longer than a frame, to find what makes taps slow. Names and times only, never anything from the journal.
 */
const TICK_MS = 50;
const STALL_MS = 100;
const SLOW_RENDER_MS = 16;

let watching = false;

export function watchStalls() {
  if (!__DEV__ || watching) return;
  watching = true;
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const late = now - last - TICK_MS;
    if (late > STALL_MS) console.log(`[perf] JS thread busy ${Math.round(late)}ms`);
    last = now;
  }, TICK_MS);
}

export const logSlowRender: ProfilerOnRenderCallback = (id, phase, actualMs) => {
  if (__DEV__ && actualMs > SLOW_RENDER_MS) console.log(`[perf] ${id} ${phase} render ${Math.round(actualMs)}ms`);
};

/** Marks a moment (say, a tap), with the time since the last mark. */
let lastMark = 0;
export function mark(what: string) {
  if (!__DEV__) return;
  const now = performance.now();
  console.log(`[perf] ${what}${lastMark ? ` (+${Math.round(now - lastMark)}ms since last mark)` : ''}`);
  lastMark = now;
}

/** How long something took, from `began` (a `performance.now()`). */
export function logTook(what: string, began: number) {
  if (__DEV__) console.log(`[perf] ${what}: ${Math.round(performance.now() - began)}ms`);
}
