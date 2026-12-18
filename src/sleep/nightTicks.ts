import type { SleepStageName, SleepStagePeriod, TrainingHubSleepRecord } from "../../electron/types";

/**
 * A night read two minutes at a time, as Overview's watch face (`SleepClock`)
 * and the Mac's Sleep widgets draw it: of a tick's two minutes the shallower
 * stage stands, so a brief wake keeps its tick. "off", "active" and "unclear"
 * count as awake (the watch did not call them sleep). Node-free.
 */

export const TICK_MINUTES = 2;

/** Twelve hours: the face goes round once, and a longer night's end is left off. */
export const FACE_MINUTES = 720;

export type TickStage = "awake" | "rem" | "light" | "deep";

const DEPTH: Record<TickStage, number> = { awake: 0, rem: 1, light: 2, deep: 3 };

export function tickStage(stage: SleepStageName): TickStage {
  return stage === "rem" || stage === "light" || stage === "deep" ? stage : "awake";
}

/** A stretch of the night in minutes from its start, with its own clock. */
export interface NightStretch {
  stage: SleepStageName;
  from: number;
  to: number;
  startLocal: number;
  endLocal: number;
}

function stretchAt(stretches: readonly NightStretch[], minute: number): number {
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
      to: (interval.endLocal - period.startLocal) / 60_000,
      startLocal: interval.startLocal,
      endLocal: interval.endLocal
    }))
    .filter((stretch) => stretch.to > stretch.from);
}

/** Where a night sits on the face: its start as a minute of its day, and its length on the face. */
export interface FaceNight {
  startMinute: number;
  minutes: number;
}

/** The main sleep's place on the face, from its stages. */
export function faceOfPeriod(period: SleepStagePeriod): FaceNight {
  return {
    startMinute: Math.floor(period.startLocal / 60_000) % 1440,
    minutes: Math.min(FACE_MINUTES, Math.round((period.endLocal - period.startLocal) / 60_000))
  };
}

/** The record's own window on the face, for a night drawn without its stages. */
export function faceOfRecord(record: Pick<TrainingHubSleepRecord, "sleepStart" | "windowMinutes">): FaceNight | undefined {
  const clock = record.sleepStart ? /^(\d{1,2}):(\d{2})/.exec(record.sleepStart) : null;
  const minutes = record.windowMinutes;
  if (!clock || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return undefined;
  return { startMinute: Number(clock[1]) * 60 + Number(clock[2]), minutes: Math.min(FACE_MINUTES, Math.round(minutes)) };
}

const LETTER: Record<TickStage, string> = { awake: "a", rem: "r", light: "l", deep: "d" };

/**
 * The night's ticks as letters, one a tick (a, r, l, d; "." where no stage
 * was recorded), over its place on the face.
 */
export function nightTickLetters(period: SleepStagePeriod): string {
  const stretches = periodStretches(period);
  const { minutes } = faceOfPeriod(period);
  let letters = "";
  for (let minute = 0; minute < minutes; minute += TICK_MINUTES) {
    const index = stretchOfTick(stretches, minute);
    letters += index < 0 ? "." : LETTER[tickStage(stretches[index]!.stage)];
  }
  return letters;
}
