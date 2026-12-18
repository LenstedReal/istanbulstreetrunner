// Fixed-step simulation: the game logic always advances in 1/120 s steps so the
// physics and collisions behave the same at 30, 60 or 120 FPS.
export const STEP = 1 / 120;
export const MAX_STEPS = 6;

export interface StepPlan {
  steps: number;
  /** Time left in the accumulator for the next frame. */
  acc: number;
}

/** How many fixed steps to run for a frame of `dt` seconds. Long stalls are dropped, not replayed. */
export function plan(acc: number, dt: number, step = STEP, maxSteps = MAX_STEPS): StepPlan {
  let a = acc + Math.max(0, Math.min(dt, 0.25));
  let steps = Math.floor(a / step);
  if (steps > maxSteps) {
    steps = maxSteps;
    a = 0;
  } else {
    a -= steps * step;
  }
  return { steps, acc: a };
}

/** Frame pacing for a FPS cap: true when this display refresh should be skipped. */
export function skipFrame(sinceLastMs: number, fps: number): boolean {
  if (fps <= 0) return false;
  // 2 ms tolerance so a 60 Hz display is not halved by timer jitter.
  return sinceLastMs < 1000 / fps - 2;
}

/**
 * 3.0.0 frame pacing for 30 / 60 / 90 FPS caps on 60, 90, 120 or 144 Hz displays.
 *
 * `skipFrame` compares each refresh with the last drawn one, so a 90 FPS cap on a 120 Hz
 * screen fell back to 60 FPS (8.3 ms is too early, the next refresh at 16.7 ms is drawn).
 * The pacer keeps a running deadline instead: frames are drawn when the deadline is due,
 * so the average rate matches the cap (90 on 120 Hz draws 3 of every 4 refreshes) and the
 * fixed-step simulation plus render extrapolation keeps the motion even.
 *
 * It also estimates the display refresh interval from the gaps between rAF callbacks
 * (skipped ones included). The estimate follows the shortest gaps, so slow frames do not
 * make the screen look slower than it is.
 */
const MAX_VSYNC_MS = 1000 / 59;

export class FramePacer {
  private due = 0;
  private lastRaf = 0;
  private vsyncMs = 0;

  /** True when the refresh at `time` (ms, rAF clock) should be drawn under `fps`. */
  tick(time: number, fps: number): boolean {
    if (this.lastRaf > 0) {
      const gap = time - this.lastRaf;
      if (gap > 3 && gap < 40) {
        // Average of the gaps that are one refresh long. Longer gaps (dropped or skipped
        // refreshes) only let the estimate drift up slowly, and never past 59 Hz, because every
        // phone screen refreshes at least ~60 times a second: a GPU-bound game that manages
        // 30 FPS must still be measured against its real target. A much shorter gap means a
        // faster display mode: taken at once.
        const e = this.vsyncMs;
        if (e === 0 || gap < e * 0.75) this.vsyncMs = Math.min(gap, MAX_VSYNC_MS);
        else if (gap < e * 1.5) this.vsyncMs = Math.min(MAX_VSYNC_MS, e * 0.9 + gap * 0.1);
        else this.vsyncMs = Math.min(MAX_VSYNC_MS, e * 1.002);
      }
    }
    this.lastRaf = time;
    if (!(fps > 0)) return true;
    const interval = 1000 / fps;
    // A refresh up to 20 % (at most 2 ms) early counts as on time: timer jitter.
    const tolerance = Math.min(2, interval * 0.2);
    if (this.due === 0 || time - this.due > interval * 2) {
      // First frame, or after a stall (app paused, long GC): restart the schedule.
      this.due = time + interval;
      return true;
    }
    if (time < this.due - tolerance) return false;
    this.due += interval;
    // Never schedule into the past (keeps the cadence after a slightly late frame).
    if (this.due < time - tolerance) this.due = time + interval;
    return true;
  }

  /** Estimated display refresh rate in Hz (0 until measured). */
  get displayHz(): number {
    return this.vsyncMs > 0 ? 1000 / this.vsyncMs : 0;
  }

  reset() {
    this.due = 0;
    this.lastRaf = 0;
  }
}

/**
 * 3.0.1: the frame rate to pace at, so every frame lasts the same number of display refreshes.
 * A cap that is not a whole fraction of the refresh rate alternates long and short frames
 * (90 FPS on a 120 Hz screen: 2, 1, 1, 2, 1, 1 … refreshes), which reads as stutter even at a
 * high average. The largest whole fraction of the refresh rate that is not above the cap is used
 * when it is at least 50 FPS (or the cap itself is lower); otherwise the cap stays as it is
 * (60 on a 90 Hz screen: 45 would look worse than slightly uneven 60).
 * `hz` 0 (not measured yet) keeps the cap.
 */
export function evenFps(cap: number, hz: number): number {
  if (!(hz > 0) || !(cap > 0)) return cap;
  for (let k = 1; k <= 8; k++) {
    const f = hz / k;
    // Within 5 % of the cap counts as the cap (displays report 59.94, 89.9, 119.88 …).
    if (f <= cap * 1.05) {
      if (f >= cap * 0.95) return cap;
      return f >= 50 || f >= cap * 0.95 ? f : cap;
    }
  }
  return cap;
}
