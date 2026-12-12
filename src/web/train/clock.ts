/**
 * The clock answers are timed by: performance.now() with the session's paused time taken out, so a question left
 * open while the session is paused doesn't count the pause. TrainView pauses and resumes it with the block's clock.
 */
let pausedAt: number | null = null;
let pausedTotal = 0;

/** Now, on the clock that stops while the session is paused. */
export const activeNow = () => (pausedAt ?? performance.now()) - pausedTotal;

/** Stops the clock; `at` (a performance.now() time, not in the future) back-dates the pause, e.g. to your last input. */
export function pauseActive(at = performance.now()) {
  if (pausedAt === null) pausedAt = Math.min(at, performance.now());
}

export function resumeActive() {
  if (pausedAt === null) return;
  pausedTotal += performance.now() - pausedAt;
  pausedAt = null;
}
