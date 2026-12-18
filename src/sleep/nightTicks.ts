import type { SleepStageName, SleepStagePeriod } from "../../electron/types";

/**
 * A night read two minutes at a time, as Overview's watch face (`SleepClock`)
 * and the Mac's Sleep widgets draw it: of a tick's two minutes the shallower
 * stage stands, so a brief wake keeps its tick. "off", "active" and "unclear"
 * count as awake (the watch did not call them sleep). Node-free.
 */

export const TICK_MINUTES = 2;

export type TickStage = "awake" | "rem" | "light" | "deep";

const DEPTH: Record<TickStage, number> = { awake: 0, rem: 1, light: 2, deep: 3 };

export function tickStage(stage: SleepStageName): TickStage {
  return stage === "rem" || stage === "light" || stage === "deep" ? stage : "awake";
}

/** A stretch of the night in minutes from its start. */
export interface NightStretch {
  stage: SleepStageName;
  from: number;
  to: number;
}

export function stretchAt(stretches: readonly NightStretch[], minute: number): number {
  return stretches.findIndex((stretch) => minute >= stretch.from && minute < stretch.to);
}

/** The stretch the tick holding `minute` stands for, or -1 where it has no stage. */
export function stretchOfTick(stretches: readonly NightStretch[], minute: number): number {
  const first = Math.floor(minute / TICK_MINUTES) * TICK_MINUTES;
  const candidates = [stretchAt(stretches, first), stretchAt(stretches, first + 1)].filter((index) => index >= 0);
  if (candidates.length === 0) return -1;
  return candidates.reduce((best, next) =>
    DEPTH[tickStage(stretches[next]!.stage)] < DEPTH[tickStage(stretches[best]!.stage)] ? next : best
  );
}

export function periodStretches(period: SleepStagePeriod): NightStretch[] {
  return period.intervals
    .map((interval) => ({
      stage: interval.stage,
      from: (interval.startLocal - period.startLocal) / 60_000,
      to: (interval.endLocal - period.startLocal) / 60_000
    }))
    .filter((stretch) => stretch.to > stretch.from);
}

const LETTER: Record<TickStage, string> = { awake: "a", rem: "r", light: "l", deep: "d" };

/**
 * The night's ticks as letters, one a tick (a, r, l, d; "." where no stage
 * was recorded), up to `maxMinutes` of it.
 */
export function nightTickLetters(period: SleepStagePeriod, maxMinutes: number): string {
  const stretches = periodStretches(period);
  const minutes = Math.min(maxMinutes, Math.round((period.endLocal - period.startLocal) / 60_000));
  let letters = "";
  for (let minute = 0; minute < minutes; minute += TICK_MINUTES) {
    const index = stretchOfTick(stretches, minute);
    letters += index < 0 ? "." : LETTER[tickStage(stretches[index]!.stage)];
  }
  return letters;
}
