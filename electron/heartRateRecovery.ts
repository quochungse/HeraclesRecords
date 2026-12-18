import type { TrainingHubActivityRecoveryHr } from "./types";

/**
 * Heart-rate recovery after a session's stop, read off COROS's `recoveryHr`
 * (a reading a second for two minutes). The drop at one minute is the figure
 * the literature reads (Cole et al., NEJM 1999: 12 bpm or less after a
 * graded exercise test was the abnormal side); two minutes is COROS's own
 * second mark. A reading a few seconds either side stands in for a gap.
 *
 * Node-free: the renderer and Coach both read it.
 */

export interface RecoveryFigures {
  atStop: number;
  oneMinute?: number;
  twoMinutes?: number;
  /** Beats per minute fallen from the stop, positive when the heart slowed. */
  dropOneMinute?: number;
  dropTwoMinutes?: number;
}

/** The reading at `index` (second index + 1), or the nearest within `reach` seconds. */
function readingNear(bpm: Array<number | null>, index: number, reach: number): number | undefined {
  for (let step = 0; step <= reach; step += 1) {
    for (const at of step === 0 ? [index] : [index - step, index + step]) {
      const value = bpm[at];
      if (value !== null && value !== undefined) return value;
    }
  }
  return undefined;
}

export function recoveryFigures(recovery: TrainingHubActivityRecoveryHr | undefined): RecoveryFigures | undefined {
  if (!recovery) return undefined;
  const atStop = readingNear(recovery.bpm, 0, 5);
  if (atStop === undefined) return undefined;
  const oneMinute = recovery.bpm.length >= 57 ? readingNear(recovery.bpm, 59, 3) : undefined;
  const twoMinutes = recovery.bpm.length >= 117 ? readingNear(recovery.bpm, 119, 3) : undefined;
  return {
    atStop,
    ...(oneMinute !== undefined ? { oneMinute, dropOneMinute: atStop - oneMinute } : {}),
    ...(twoMinutes !== undefined ? { twoMinutes, dropTwoMinutes: atStop - twoMinutes } : {})
  };
}
