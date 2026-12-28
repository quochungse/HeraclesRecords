import type { TrainingHubActivityLap } from "./types";

/** A lap as a stretch of activity time, in seconds; `index` is COROS's own, counted from one. */
export interface LapSpan {
  index: number;
  from: number;
  to: number;
}

/**
 * Laps as stretches of the clock.
 *
 * COROS states a lap's own duration, never a running total, so the bounds are
 * accumulated here. A lap missing its duration would shift every bound after
 * it, so an incomplete lap ends the sequence instead.
 */
export function lapSpans(laps: readonly TrainingHubActivityLap[]): LapSpan[] {
  const spans: LapSpan[] = [];
  let at = 0;
  for (const lap of laps) {
    const span = lap.duration;
    if (span === undefined || !Number.isFinite(span) || span <= 0) {
      break;
    }
    spans.push({ index: lap.index, from: at, to: at + span });
    at += span;
  }
  return spans;
}
