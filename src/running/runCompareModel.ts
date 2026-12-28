import type {
  ActivityDetailSummary,
  CorosProfileZoneFamily,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  UnitSystem
} from "../../electron/types";
import {
  CLIMB_NOISE_M,
  compareZoneSeconds,
  comparedCourses,
  comparedFigures,
  distanceDifference,
  paceDifference,
  sameRepSize,
  type CompareFactId,
  type ComparedCourses,
  type ComparedRun,
  type RepComparison,
  type RunRep,
  type ZoneSecondsComparison
} from "../../electron/runCompare";
import { formatCount, formatDecimal, getIntlLocale } from "../i18n/core";
import { formatDistanceMeters, formatDurationSeconds, formatPaceSecondsPerKm } from "../training/formatters";
import {
  trainingBenefit,
  type BenefitZoneFamily,
  type TrainingBenefitReading
} from "../training/trainingBenefit";
import { heartRateZoneFamily, heartRateZoneTime, type ZoneTimeRow } from "../training/zoneTime";
import {
  celsiusToDisplayTemperature,
  distanceUnit,
  elevationUnit,
  metersToElevation,
  secondsPerKmToDisplayPace,
  temperatureUnitLabel,
  type TemperatureUnit
} from "../units/units";
import { classifyRunSurface } from "./runSurface";

export { pairReps, paceDifference, runReps, temperaturesApart } from "../../electron/runCompare";
export type { CompareFactId, ComparedRun, RepComparison, RepMeans, RepPair, RunRep } from "../../electron/runCompare";

/*
 * Two runs set against each other. `a` is the run whose page was open and `b`
 * the one it is compared with, everywhere here; a difference is a minus b.
 *
 * A difference is taken from the two figures as they are rounded on screen, so
 * the subtraction an athlete does in their head always comes out.
 *
 * What does not depend on the screen — the reps and their pairing, the figures
 * and which of them compare — is `electron/runCompare.ts`, which Mentor reads too.
 */

const MAX_SUGGESTIONS = 3;

/**
 * What each run is called in a sentence: its day, with the year when either
 * was run in another one, and the time of day when both were run on the same.
 */
export function runDayLabels(
  a: Pick<TrainingHubActivity, "startTime">,
  b: Pick<TrainingHubActivity, "startTime">,
  now: Date
): { a: string; b: string } {
  const dates = [a, b].map(({ startTime = 0 }) => new Date(startTime * 1000)) as [Date, Date];
  const otherYear = dates.some((date) => date.getFullYear() !== now.getFullYear());
  const sameDay = dates[0].toDateString() === dates[1].toDateString();
  const format = new Intl.DateTimeFormat(getIntlLocale(), {
    month: "short",
    day: "numeric",
    ...(otherYear ? { year: "numeric" } : {}),
    ...(sameDay ? { hour: "numeric", minute: "2-digit" } : {})
  });
  return { a: format.format(dates[0]), b: format.format(dates[1]) };
}

/**
 * Run b's clock onto run a's, so that every paired rep starts and ends at the
 * same place: straight between those marks, and after the last of them moved
 * without being stretched. It changes where a reading is drawn and never the
 * reading. Nothing when a rep's place on either clock is not known.
 */
export function alignByReps(comparison: RepComparison): ((elapsed: number) => number) | undefined {
  if (comparison.kind !== "paired") return undefined;
  const marks: { from: number; to: number }[] = [{ from: 0, to: 0 }];
  const mark = (from: number, to: number) => {
    const last = marks[marks.length - 1]!;
    if (from > last.from && to >= last.to) marks.push({ from, to });
    // A run that opens on its first rep has no warm-up to spread.
    else if (marks.length === 1 && from === last.from) marks[0] = { from, to };
  };
  for (const { a, b } of comparison.pairs) {
    if (!a || !b) break;
    if (!a.span || !b.span) return undefined;
    mark(b.span.from, a.span.from);
    mark(b.span.to, a.span.to);
  }
  return (elapsed) => {
    const next = marks.findIndex((entry) => entry.from > elapsed);
    if (next === -1) {
      const last = marks[marks.length - 1]!;
      return last.to + (elapsed - last.from);
    }
    if (next === 0) return marks[0]!.to;
    const low = marks[next - 1]!;
    const high = marks[next]!;
    return low.to + ((elapsed - low.from) / (high.from - low.from)) * (high.to - low.to);
  };
}

/** Steps a pace axis is marked in, seconds per displayed kilometre or mile. */
const PACE_STEPS = [5, 10, 15, 30, 60, 120, 300];
const PACE_TICKS = 7;
/** The share of readings at either end the pace axis does not make room for. */
const PACE_TAIL = 0.02;

/**
 * The paces the chart's axis covers, both ends on a round mark. Everything but
 * the few percent at either end: a standing start reads 20:00 /km for a second
 * or two, and an axis holding it draws two sets of reps 15 s apart as one line.
 * What is past it runs off the edge. `tail` 0 holds every pace.
 */
export function paceAxis(
  paces: readonly number[],
  unitSystem: UnitSystem,
  tail = PACE_TAIL
): { domain: [number, number]; ticks: number[] } | undefined {
  if (paces.length === 0) return undefined;
  const perUnit = secondsPerKmToDisplayPace(1, unitSystem);
  const ordered = [...paces].sort((left, right) => left - right);
  const at = (share: number) => ordered[Math.round((ordered.length - 1) * share)]! * perUnit;
  const [fast, slow] = [at(tail), at(1 - tail)];
  const step = PACE_STEPS.find((candidate) => (slow - fast) / candidate <= PACE_TICKS - 1) ?? PACE_STEPS.at(-1)!;
  const from = Math.floor(fast / step);
  const to = Math.max(from + 1, Math.ceil(slow / step));
  const ticks = Array.from({ length: to - from + 1 }, (_, index) => ((from + index) * step) / perUnit);
  return { domain: [ticks[0]!, ticks[ticks.length - 1]!], ticks };
}

// ------------------------------------------------------------------ figures --

export interface CompareFact {
  id: CompareFactId;
  a?: string;
  b?: string;
  /** a − b; absent when either side is, "0" and its unit when they read the same. */
  difference?: string;
  /** Both sides unrounded and in COROS's own unit, when both have one. */
  values?: { a: number; b: number };
  /**
   * How far the bar between the two leans toward the better: 1 is all the way
   * to a, −1 all the way to b, 0 when they read the same or neither is better.
   */
  lean?: number;
}

/** Two figures this share of their mean apart fill the bar: two runs worth comparing are mostly within it. */
const LEAN_FULL = 0.1;
/** A temperature has no share to take: its zero is not nothing. */
const LEAN_FULL_CELSIUS = 10;

export interface CompareUnits {
  unitSystem: UnitSystem;
  temperatureUnit: TemperatureUnit;
}

function signOf(value: number): string {
  return value > 0 ? "+" : value < 0 ? "−" : "";
}

/** "7 s/km", and from a minute on "2:19 /km": the size of a pace difference, unsigned. */
export function paceGapText(seconds: number, unitSystem: UnitSystem): string {
  const apart = Math.abs(seconds);
  const unit = distanceUnit(unitSystem);
  return apart < 60 ? `${apart} s/${unit}` : `${formatDurationSeconds(apart)} /${unit}`;
}

/** "−7 s/km", or "0 s/km". */
export function signedPaceGap(seconds: number, unitSystem: UnitSystem): string {
  return `${signOf(seconds)}${paceGapText(seconds, unitSystem)}`;
}

interface FactReading {
  text: (value: number) => string;
  difference: (a: number, b: number) => string;
}

function whole(unit: string, shown: (value: number) => number = (value) => value) {
  const round = (value: number) => Math.round(shown(value));
  return {
    text: (value: number) => `${formatCount(round(value))}${unit}`,
    difference: (a: number, b: number) => {
      const apart = round(a) - round(b);
      return `${signOf(apart)}${formatCount(Math.abs(apart))}${unit}`;
    }
  };
}

function factReadings({ unitSystem, temperatureUnit }: CompareUnits): Record<CompareFactId, FactReading> {
  const pace = {
    text: (value: number) => formatPaceSecondsPerKm(value, unitSystem),
    difference: (a: number, b: number) => signedPaceGap(paceDifference(a, b, unitSystem), unitSystem)
  };
  return {
    distance: {
      text: (value) => formatDistanceMeters(value, unitSystem),
      difference: (a, b) => {
        const { value, digits } = distanceDifference(a, b, unitSystem);
        return `${signOf(value)}${formatDecimal(Math.abs(value), digits)} ${distanceUnit(unitSystem)}`;
      }
    },
    time: {
      text: (value) => formatDurationSeconds(value),
      difference: (a, b) => {
        const apart = Math.round(a) - Math.round(b);
        return `${signOf(apart)}${formatDurationSeconds(Math.abs(apart))}`;
      }
    },
    pace,
    effortPace: pace,
    avgHr: whole(" bpm"),
    maxHr: whole(" bpm"),
    climb: whole(` ${elevationUnit(unitSystem)}`, (value) => metersToElevation(value, unitSystem)),
    load: whole(""),
    cadence: whole(" spm"),
    temperature: whole(temperatureUnitLabel(temperatureUnit), (value) =>
      celsiusToDisplayTemperature(value, temperatureUnit)
    )
  };
}

/** Faster, a calmer heart and a cooler day; of the rest, more is the better. */
const LESS_IS_BETTER: ReadonlySet<CompareFactId> = new Set(["pace", "effortPace", "avgHr", "maxHr", "temperature"]);
/** What a distance costs: less of it is better over the same one, more of it over a longer one. */
const COST_OF_DISTANCE: ReadonlySet<CompareFactId> = new Set(["time", "load"]);

function leanOf(id: CompareFactId, a: number, b: number, { sameDistance, hillDecides }: ComparedCourses): number {
  if (hillDecides && (id === "pace" || (id === "time" && sameDistance))) return 0;
  if (id === "climb" && Math.abs(a - b) < CLIMB_NOISE_M) return 0;
  const larger =
    id === "temperature" ? (a - b) / LEAN_FULL_CELSIUS : a + b > 0 ? (a - b) / ((a + b) / 2) / LEAN_FULL : 0;
  const lessIsBetter = LESS_IS_BETTER.has(id) || (sameDistance && COST_OF_DISTANCE.has(id));
  return Math.max(-1, Math.min(1, lessIsBetter ? -larger : larger));
}

/** The two runs' figures, a row each; one neither run has is left out. */
export function compareFacts(a: ComparedRun, b: ComparedRun, units: CompareUnits): CompareFact[] {
  const readings = factReadings(units);
  const courses = comparedCourses(a, b);
  return comparedFigures(a, b).map(({ id, a: left, b: right }) => {
    const { text, difference } = readings[id];
    return {
      id,
      ...(left !== undefined ? { a: text(left) } : {}),
      ...(right !== undefined ? { b: text(right) } : {}),
      ...(left !== undefined && right !== undefined
        ? {
            difference: difference(left, right),
            values: { a: left, b: right },
            lean: text(left) === text(right) ? 0 : leanOf(id, left, right, courses)
          }
        : {})
    };
  });
}

// -------------------------------------------------------------------- zones --

export interface ZoneComparison extends ZoneSecondsComparison {
  /** The open run's zones: their names and bounds. */
  rows: ZoneTimeRow[];
}

/** Time in each heart-rate zone for both (`compareZoneSeconds`), under the open run's names. */
export function compareZones(
  a: TrainingHubActivityDetail,
  b: TrainingHubActivityDetail,
  accountFamily: CorosProfileZoneFamily | undefined
): ZoneComparison | null {
  const rows = heartRateZoneTime(a.hrZones, heartRateZoneFamily(a.hrZoneType, accountFamily));
  const seconds = compareZoneSeconds(a, b);
  return rows.length > 0 && seconds ? { rows, ...seconds } : null;
}

// -------------------------------------------------------------- suggestions --

export type SuggestionReason = "sameFormat" | "sameSize" | "sameLabel";

export interface CompareSuggestion {
  activity: TrainingHubActivity;
  reason: SuggestionReason;
}

function isTrail(activity: TrainingHubActivity): boolean {
  return classifyRunSurface(activity.sportType) === "trail";
}

/**
 * The runs most worth setting beside this one: the same session (6 × 1000 m),
 * then the same rep on another count, then the same kind of run — the nearest
 * in time first within each. "The same rep" is what the page itself pairs. Read
 * off the summaries the Running screen already holds; a run without one yet is
 * in the list below, only not suggested. A trail run is offered trail runs and a
 * road run the rest, since their paces do not compare.
 */
export function compareSuggestions(
  run: TrainingHubActivity,
  reading: TrainingBenefitReading | undefined,
  reps: readonly RunRep[],
  runs: readonly TrainingHubActivity[],
  summaryOf: (activityId: string) => ActivityDetailSummary | undefined,
  family: BenefitZoneFamily | undefined
): CompareSuggestion[] {
  if (!reading) return [];
  const trail = isTrail(run);
  const repeats = !trail && reading.format?.kind === "intervals";
  const tiers: CompareSuggestion[][] = [[], [], []];
  const nearest = [...runs]
    .filter((other) => other.activityId !== run.activityId && isTrail(other) === trail)
    .sort(
      (left, right) =>
        Math.abs((left.startTime ?? 0) - (run.startTime ?? 0)) -
        Math.abs((right.startTime ?? 0) - (run.startTime ?? 0))
    );
  for (const activity of nearest) {
    const intensity = summaryOf(activity.activityId)?.intensity;
    const other = trainingBenefit(activity.sportType, intensity, family);
    if (!other) continue;
    const theirs = intensity?.reps ?? [];
    if (repeats && other.format?.kind === "intervals" && sameRepSize(reps, theirs)) {
      const same = theirs.length === reps.length;
      tiers[same ? 0 : 1]!.push({ activity, reason: same ? "sameFormat" : "sameSize" });
    } else if (other.primary === reading.primary) {
      tiers[2]!.push({ activity, reason: "sameLabel" });
    }
  }
  return tiers.flat().slice(0, MAX_SUGGESTIONS);
}
