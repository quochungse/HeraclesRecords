import type { StrengthLoadSource, TrainingHubActivity, TrainingHubDailyMetric } from "../../electron/types";
import { activityLoad, plannedLoad } from "../training/loadFigures";
import { sportColorCategory, type SportColorCategory } from "../training/sportColors";
import { scheduledSportCategory } from "../training/workoutSport";
import { combineMarks, sessionSumMarks, type FigureMark } from "../../electron/workoutFigures";
import type { CalendarDay, PlannedActualPair } from "./calendarTypes";

/*
 * What a week's Statistics dialog says beyond its totals, worked out from the
 * day views the calendar already built — no read of its own. Every load is in
 * the load the athlete chose (`useLoadSource`), on both sides of a comparison,
 * and Load Impact and Base Fitness arrive in it already (`fitnessInLoadSource`).
 */

export interface WeekDaySegment {
  category: SportColorCategory;
  load: number;
}

export interface WeekDayLoad {
  dateKey: string;
  isToday: boolean;
  /** What was done, by sport, largest first. */
  done: WeekDaySegment[];
  doneLoad: number;
  /** Planned and not done, on a day not gone: what the day may still hold. */
  plannedLoad: number;
}

export interface WeekSport {
  category: SportColorCategory;
  sessions: number;
  seconds: number;
  meters: number;
  load: number;
  /**
   * How a planned line's time and distance are known, as each session's are
   * (`sessionSumMarks`); absent on what was done, which is exact.
   */
  secondsMark?: FigureMark;
  metersMark?: FigureMark;
  /** Its part of the week, 0–1: by load, or by time where nothing carries a load. */
  share: number;
}

export type WeekPlanStatus = "done" | "missed" | "today" | "upcoming";

export interface WeekPlanItem {
  dateKey: string;
  pair: PlannedActualPair;
  status: WeekPlanStatus;
}

export interface WeekSession {
  dateKey: string;
  activity: TrainingHubActivity;
  seconds: number;
  load: number;
}

/**
 * The week against the one before it, each as a fraction (0.12 = 12% more),
 * absent where last week had none of it. A week under way is held against the
 * same days of last week (`sameDaysOnly`): Wednesday's total against all of
 * last week read as a collapse every Monday.
 */
export interface WeekChange {
  load?: number;
  seconds?: number;
  meters?: number;
  sameDaysOnly: boolean;
}

export interface WeekDetail {
  days: WeekDayLoad[];
  sports: WeekSport[];
  /** The sports of what is planned: a week nothing has been done in yet. */
  sportsPlanned: boolean;
  plan: WeekPlanItem[];
  longest?: WeekSession;
  heaviest?: WeekSession;
  calories: number;
  change?: WeekChange;
  fitness: {
    loadImpact?: number;
    baseFitness?: number;
    loadRatio?: number;
    /** Since the end of last week. */
    loadImpactChange?: number;
    baseFitnessChange?: number;
  };
  recovery: {
    restingHr?: number;
    /** Against last week's average, in bpm. */
    restingHrChange?: number;
    hrv?: number;
    hrvBase?: number;
  };
}

function lastOf(days: readonly CalendarDay[], pick: (metric: TrainingHubDailyMetric) => number | undefined): number | undefined {
  for (let index = days.length - 1; index >= 0; index -= 1) {
    const metric = days[index]?.metric;
    const value = metric ? pick(metric) : undefined;
    if (value !== undefined && value !== null && Number.isFinite(value)) return value;
  }
  return undefined;
}

/** The average of the days that have the figure; a 0 is COROS's "not measured". */
function averageOf(days: readonly CalendarDay[], pick: (metric: TrainingHubDailyMetric) => number | undefined): number | undefined {
  const values = days
    .map((day) => (day.metric ? pick(day.metric) : undefined))
    .filter((value): value is number => value !== undefined && Number.isFinite(value) && value > 0);
  if (!values.length) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function totalsThrough(days: readonly CalendarDay[], through: number, source: StrengthLoadSource) {
  let load = 0;
  let seconds = 0;
  let meters = 0;
  for (const day of days.slice(0, through + 1)) {
    for (const activity of day.activities) {
      load += activityLoad(activity, source) ?? 0;
      seconds += activity.duration ?? 0;
      meters += activity.distance ?? 0;
    }
  }
  return { load, seconds, meters };
}

function changeOf(current: number, previous: number): number | undefined {
  return previous > 0 ? (current - previous) / previous : undefined;
}

function weekChange(
  days: readonly CalendarDay[],
  previousDays: readonly CalendarDay[] | undefined,
  source: StrengthLoadSource
): WeekChange | undefined {
  // A week not begun has nothing done to hold against anything.
  if (!previousDays?.length || !days.some((day) => day.isPast || day.isToday)) return undefined;
  const todayIndex = days.findIndex((day) => day.isToday);
  const through = todayIndex >= 0 ? todayIndex : days.length - 1;
  const current = totalsThrough(days, through, source);
  const previous = totalsThrough(previousDays, through, source);
  const change: WeekChange = {
    load: changeOf(current.load, previous.load),
    seconds: changeOf(current.seconds, previous.seconds),
    meters: changeOf(current.meters, previous.meters),
    sameDaysOnly: through < days.length - 1
  };
  return change.load === undefined && change.seconds === undefined && change.meters === undefined ? undefined : change;
}

function shareOut(lines: Omit<WeekSport, "share">[]): WeekSport[] {
  const totalLoad = lines.reduce((sum, line) => sum + line.load, 0);
  const totalSeconds = lines.reduce((sum, line) => sum + line.seconds, 0);
  return lines
    .map((line) => ({
      ...line,
      share: totalLoad > 0 ? line.load / totalLoad : totalSeconds > 0 ? line.seconds / totalSeconds : 0
    }))
    .sort((left, right) => right.share - left.share || right.sessions - left.sessions);
}

function doneBySport(days: readonly CalendarDay[], source: StrengthLoadSource): WeekSport[] {
  const byCategory = new Map<SportColorCategory, Omit<WeekSport, "share">>();
  for (const day of days) {
    for (const activity of day.activities) {
      const category = sportColorCategory(activity.sportType);
      const line = byCategory.get(category) ?? { category, sessions: 0, seconds: 0, meters: 0, load: 0 };
      line.sessions += 1;
      line.seconds += activity.duration ?? 0;
      line.meters += activity.distance ?? 0;
      line.load += activityLoad(activity, source) ?? 0;
      byCategory.set(category, line);
    }
  }
  return shareOut([...byCategory.values()]);
}

function plannedBySport(days: readonly CalendarDay[], source: StrengthLoadSource): WeekSport[] {
  const byCategory = new Map<SportColorCategory, Omit<WeekSport, "share">>();
  for (const day of days) {
    for (const pair of day.pairs) {
      const { targets } = pair;
      const category = scheduledSportCategory(pair.scheduled.sportType) ?? "other";
      const line = byCategory.get(category) ?? {
        category,
        sessions: 0,
        seconds: 0,
        meters: 0,
        load: 0,
        secondsMark: "exact",
        metersMark: "exact"
      };
      const marks = sessionSumMarks({ ...targets, durationSeconds: targets.plannedSeconds });
      line.sessions += 1;
      line.seconds += targets.plannedSeconds ?? targets.hiddenSeconds ?? 0;
      line.meters += targets.distanceMeters ?? targets.hiddenDistanceMeters ?? 0;
      line.load += plannedLoad(pair.scheduled, source) ?? 0;
      line.secondsMark = combineMarks(line.secondsMark, marks.duration);
      line.metersMark = combineMarks(line.metersMark, marks.distance);
      byCategory.set(category, line);
    }
  }
  return shareOut([...byCategory.values()]);
}

export function weekDetail(
  days: readonly CalendarDay[],
  previousDays: readonly CalendarDay[] | undefined,
  source: StrengthLoadSource
): WeekDetail {
  const dayLoads: WeekDayLoad[] = days.map((day) => {
    const segments = new Map<SportColorCategory, number>();
    for (const activity of day.activities) {
      const category = sportColorCategory(activity.sportType);
      segments.set(category, (segments.get(category) ?? 0) + (activityLoad(activity, source) ?? 0));
    }
    const done = [...segments.entries()]
      .map(([category, load]) => ({ category, load }))
      .filter((segment) => segment.load > 0)
      .sort((left, right) => right.load - left.load);
    const pending = day.isPast
      ? 0
      : day.pairs
          .filter((pair) => !pair.activity)
          .reduce((sum, pair) => sum + (plannedLoad(pair.scheduled, source) ?? 0), 0);
    return {
      dateKey: day.dateKey,
      isToday: day.isToday,
      done,
      doneLoad: done.reduce((sum, segment) => sum + segment.load, 0),
      plannedLoad: pending
    };
  });

  const plan: WeekPlanItem[] = days.flatMap((day) =>
    day.pairs.map((pair) => ({
      dateKey: day.dateKey,
      pair,
      status: pair.activity ? "done" : day.isPast ? "missed" : day.isToday ? "today" : "upcoming"
    }))
  );

  const sessions: WeekSession[] = days.flatMap((day) =>
    day.activities.map((activity) => ({
      dateKey: day.dateKey,
      activity,
      seconds: activity.duration ?? 0,
      load: activityLoad(activity, source) ?? 0
    }))
  );
  const most = (pick: (session: WeekSession) => number) =>
    sessions.reduce<WeekSession | undefined>(
      (best, session) => (pick(session) > 0 && (!best || pick(session) > pick(best)) ? session : best),
      undefined
    );

  const done = doneBySport(days, source);
  const planned = done.length ? [] : plannedBySport(days, source);

  const loadImpact = lastOf(days, (metric) => metric.ati);
  const baseFitness = lastOf(days, (metric) => metric.cti);
  const lastLoadImpact = previousDays ? lastOf(previousDays, (metric) => metric.ati) : undefined;
  const lastBaseFitness = previousDays ? lastOf(previousDays, (metric) => metric.cti) : undefined;
  const restingHr = averageOf(days, (metric) => metric.rhr);
  const lastRestingHr = previousDays ? averageOf(previousDays, (metric) => metric.rhr) : undefined;
  const hrv = averageOf(days, (metric) => metric.avgSleepHrv);
  const hrvBase = lastOf(days, (metric) => metric.sleepHrvBase || undefined);

  return {
    days: dayLoads,
    sports: done.length ? done : planned,
    sportsPlanned: !done.length && planned.length > 0,
    plan,
    longest: most((session) => session.seconds),
    heaviest: most((session) => session.load),
    calories: Math.round(sessions.reduce((sum, session) => sum + (session.activity.calories ?? 0), 0)),
    change: weekChange(days, previousDays, source),
    fitness: {
      loadImpact,
      baseFitness,
      loadRatio: lastOf(days, (metric) => metric.trainingLoadRatio),
      loadImpactChange:
        loadImpact !== undefined && lastLoadImpact !== undefined ? Math.round(loadImpact) - Math.round(lastLoadImpact) : undefined,
      baseFitnessChange:
        baseFitness !== undefined && lastBaseFitness !== undefined ? Math.round(baseFitness) - Math.round(lastBaseFitness) : undefined
    },
    recovery: {
      restingHr: restingHr !== undefined ? Math.round(restingHr) : undefined,
      restingHrChange:
        restingHr !== undefined && lastRestingHr !== undefined ? Math.round(restingHr) - Math.round(lastRestingHr) : undefined,
      hrv: hrv !== undefined ? Math.round(hrv) : undefined,
      hrvBase: hrvBase !== undefined ? Math.round(hrvBase) : undefined
    }
  };
}
