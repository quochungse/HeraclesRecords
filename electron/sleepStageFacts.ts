import type { SleepStageInterval, SleepStageName, SleepStagePeriod } from "./types";

/**
 * What a staged night's course says, read off its intervals one way for every
 * reader: Coach's night (`chatSleepTools`) and the Sleep screen's facts line.
 * Node-free: the renderer imports it.
 *
 * - Asleep is light, deep or REM; "off", "active" and "unclear" are not.
 * - A wake-up is an awake stretch after falling asleep and before the last
 *   stretch of sleep: lying awake before dropping off, or after the last of it,
 *   is not waking up.
 * - A block is one stretch of a stage as COROS listed it.
 * - A REM period is REM with less than `REM_PERIOD_GAP_MINUTES` between its
 *   blocks: a REM stretch broken by a minute of light or a stir is one period,
 *   as a sleep scorer counts the night's cycles.
 */

export const REM_PERIOD_GAP_MINUTES = 15;

const SLEPT: ReadonlySet<SleepStageName> = new Set<SleepStageName>(["light", "deep", "rem"]);

export function isAsleepStage(stage: SleepStageName): boolean {
  return SLEPT.has(stage);
}

export function stageMinutesOf(interval: Pick<SleepStageInterval, "startLocal" | "endLocal">): number {
  return Math.round((interval.endLocal - interval.startLocal) / 60_000);
}

export interface NightCourse {
  /** The first stretch of sleep. */
  onset?: SleepStageInterval;
  firstDeep?: SleepStageInterval;
  firstRem?: SleepStageInterval;
  /** The awake stretches between falling asleep and the last of the sleep. */
  wakes: SleepStageInterval[];
  longestWake?: SleepStageInterval;
  deepBlocks: number;
  remBlocks: number;
  /** REM blocks less than `REM_PERIOD_GAP_MINUTES` apart counted as one. */
  remPeriods: number;
  /** Minutes in the longest single stretch, 0 with none. */
  longestDeep: number;
  longestRem: number;
}

export function nightCourse(period: Pick<SleepStagePeriod, "intervals">): NightCourse {
  const intervals = period.intervals;
  const onset = intervals.find((interval) => SLEPT.has(interval.stage));
  const lastSleep = [...intervals].reverse().find((interval) => SLEPT.has(interval.stage));
  const wakes =
    onset && lastSleep
      ? intervals.filter(
          (interval) =>
            interval.stage === "awake" &&
            interval.startLocal > onset.startLocal &&
            interval.endLocal <= lastSleep.endLocal
        )
      : [];
  const longestWake = wakes.reduce<SleepStageInterval | undefined>(
    (best, interval) =>
      !best || interval.endLocal - interval.startLocal > best.endLocal - best.startLocal ? interval : best,
    undefined
  );
  const blocks = (stage: SleepStageName) => intervals.filter((interval) => interval.stage === stage);
  const longest = (stage: SleepStageName) => Math.max(0, ...blocks(stage).map(stageMinutesOf));
  let remPeriods = 0;
  let remEnd = Number.NEGATIVE_INFINITY;
  for (const block of blocks("rem")) {
    if (block.startLocal - remEnd >= REM_PERIOD_GAP_MINUTES * 60_000) remPeriods += 1;
    remEnd = Math.max(remEnd, block.endLocal);
  }
  return {
    onset,
    firstDeep: intervals.find((interval) => interval.stage === "deep"),
    firstRem: intervals.find((interval) => interval.stage === "rem"),
    wakes,
    longestWake,
    deepBlocks: blocks("deep").length,
    remBlocks: blocks("rem").length,
    remPeriods,
    longestDeep: longest("deep"),
    longestRem: longest("rem")
  };
}
