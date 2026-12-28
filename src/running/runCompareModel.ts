import type {
  ActivityDetailSummary,
  CorosProfileZoneFamily,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  UnitSystem
} from "../../electron/types";
import { withPausesRemoved } from "../../electron/activityMetrics";
import { lowerMedian, sessionBouts } from "../../electron/sessionIntensity";
import { formatCount, formatDecimal, getIntlLocale } from "../i18n/core";
import { lapSpans, stretchFigures } from "../training/activityLink";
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
  metersToDisplayDistance,
  metersToElevation,
  secondsPerKmToDisplayPace,
  temperatureUnitLabel,
  type TemperatureUnit
} from "../units/units";
import { classifyRunSurface } from "./runSurface";

/*
 * Two runs set against each other. `a` is the run whose page was open and `b`
 * the one it is compared with, everywhere here; a difference is a minus b.
 *
 * A difference is taken from the two figures as they are rounded on screen, so
 * the subtraction an athlete does in their head always comes out.
 */

const TRAIL_RUN = 102;
/** Past this the two sets were not the same size of rep, and pairing them would say nothing. */
const REP_SIZE_TOLERANCE = 0.05;
/** At least this far apart, the day's temperature is stated beside the heart rate. */
const TEMPERATURE_GAP_C = 5;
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

export interface RunRep {
  /** 1-based, in the order run. */
  number: number;
  seconds: number;
  meters: number;
  /** Seconds per kilometre, from the rep's own distance and time. */
  pace?: number;
  avgHr?: number;
  /** Where it sits on activity time. Absent past a lap COROS sent no time for. */
  span?: { from: number; to: number };
}

/**
 * A run's reps, as its training label found them. None on a trail run, where a
 * rep's pace is the hill's and not the runner's.
 */
export function runReps(
  detail: Pick<TrainingHubActivityDetail, "laps">,
  sportType: number
): RunRep[] {
  if (sportType === TRAIL_RUN) return [];
  const spans = lapSpans(detail.laps);
  return (sessionBouts(detail.laps, sportType)?.bouts ?? []).map((bout, at) => {
    const first = spans[bout.positions[0]!];
    const last = spans[bout.positions[bout.positions.length - 1]!];
    return {
      number: at + 1,
      seconds: bout.seconds,
      meters: bout.meters,
      ...(bout.meters > 0 ? { pace: bout.seconds / (bout.meters / 1000) } : {}),
      ...(bout.avgHr !== undefined ? { avgHr: bout.avgHr } : {}),
      ...(first && last ? { span: { from: first.from, to: last.to } } : {})
    };
  });
}

export interface RepPair {
  number: number;
  a?: RunRep;
  b?: RunRep;
}

export interface RepMeans {
  /** Seconds per kilometre, over the paired reps' whole distance and time. */
  pace?: { a: number; b: number };
  /** Bpm, each rep counted for as long as it lasted. */
  hr?: { a: number; b: number };
}

export type RepComparison =
  /** One of the two, or both, is not a repeat session. */
  | { kind: "none" }
  /** Both are, on reps of different sizes. */
  | { kind: "differentSize" }
  | { kind: "paired"; pairs: RepPair[]; pairedCount: number; means: RepMeans };

function gap(a: number, b: number): number {
  const larger = Math.max(a, b);
  return larger > 0 ? Math.abs(a - b) / larger : Infinity;
}

function meanPace(reps: readonly RunRep[]): number | undefined {
  const meters = reps.reduce((sum, rep) => sum + rep.meters, 0);
  return meters > 0 ? reps.reduce((sum, rep) => sum + rep.seconds, 0) / (meters / 1000) : undefined;
}

function meanHr(reps: readonly RunRep[]): number | undefined {
  const seconds = reps.reduce((sum, rep) => sum + rep.seconds, 0);
  return seconds > 0 ? reps.reduce((sum, rep) => sum + rep.avgHr! * rep.seconds, 0) / seconds : undefined;
}

function bothOf(a: number | undefined, b: number | undefined): { a: number; b: number } | undefined {
  return a !== undefined && b !== undefined ? { a, b } : undefined;
}

type RepSizes = readonly Pick<RunRep, "seconds" | "meters">[];

/**
 * Whether two sets were the same size of rep, in distance or in time. The
 * typical pair decides — the median pair and not each run's median rep, so
 * 400–800–1200 against 1200–800–400 is not taken for the same set, and one rep
 * cut short does not undo the rest.
 */
function sameRepSize(a: RepSizes, b: RepSizes): boolean {
  const pairs = Array.from({ length: Math.min(a.length, b.length) }, (_, at) => [a[at]!, b[at]!] as const);
  if (pairs.length === 0) return false;
  const typical = Math.min(
    lowerMedian(pairs.map(([left, right]) => gap(left.meters, right.meters))),
    lowerMedian(pairs.map(([left, right]) => gap(left.seconds, right.seconds)))
  );
  return typical <= REP_SIZE_TOLERANCE;
}

/**
 * The two runs' reps in the order they were run. A rep the other run has no
 * partner for is kept with that side empty, and counts in no average.
 */
export function pairReps(a: readonly RunRep[], b: readonly RunRep[]): RepComparison {
  if (a.length === 0 || b.length === 0) return { kind: "none" };
  const pairedCount = Math.min(a.length, b.length);
  const paired = Array.from({ length: pairedCount }, (_, at) => ({ a: a[at]!, b: b[at]! }));
  if (!sameRepSize(a, b)) return { kind: "differentSize" };

  const paced = paired.filter((pair) => pair.a.pace !== undefined && pair.b.pace !== undefined);
  const beating = paired.filter((pair) => pair.a.avgHr !== undefined && pair.b.avgHr !== undefined);
  const pace = bothOf(meanPace(paced.map((pair) => pair.a)), meanPace(paced.map((pair) => pair.b)));
  const hr = bothOf(meanHr(beating.map((pair) => pair.a)), meanHr(beating.map((pair) => pair.b)));
  return {
    kind: "paired",
    pairedCount,
    pairs: Array.from({ length: Math.max(a.length, b.length) }, (_, at) => ({
      number: at + 1,
      ...(a[at] ? { a: a[at] } : {}),
      ...(b[at] ? { b: b[at] } : {})
    })),
    means: { ...(pace ? { pace } : {}), ...(hr ? { hr } : {}) }
  };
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

export type CompareFactId =
  | "distance"
  | "time"
  | "pace"
  | "effortPace"
  | "avgHr"
  | "maxHr"
  | "climb"
  | "load"
  | "cadence"
  | "temperature";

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

export interface ComparedRun {
  activity: TrainingHubActivity;
  detail: TrainingHubActivityDetail;
}

function signOf(value: number): string {
  return value > 0 ? "+" : value < 0 ? "−" : "";
}

/** A pace as its rounded seconds per kilometre or mile, the figure its text is written from. */
function shownPace(secondsPerKm: number, unitSystem: UnitSystem): number {
  return Math.round(secondsPerKmToDisplayPace(secondsPerKm, unitSystem));
}

/** How far apart two paces read, in whole seconds per kilometre or mile: a − b. */
export function paceDifference(a: number, b: number, unitSystem: UnitSystem): number {
  return shownPace(a, unitSystem) - shownPace(b, unitSystem);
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

function real(value: number | undefined, zeroCounts = false): number | undefined {
  return value !== undefined && Number.isFinite(value) && (value > 0 || (zeroCounts && value === 0))
    ? value
    : undefined;
}

interface FactReading {
  value: (run: ComparedRun) => number | undefined;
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

/** Digits a distance is written with: `formatDistanceValue`'s own rule. */
function distanceDigits(value: number): number {
  return Math.abs(value) >= 10 ? 1 : 2;
}

function factReadings({ unitSystem, temperatureUnit }: CompareUnits): Record<CompareFactId, FactReading> {
  const distanceOf = (run: ComparedRun) => real(run.detail.distance ?? run.activity.distance);
  const timeOf = (run: ComparedRun) => real(run.detail.duration ?? run.activity.duration);
  const pace = {
    text: (value: number) => formatPaceSecondsPerKm(value, unitSystem),
    difference: (a: number, b: number) => signedPaceGap(paceDifference(a, b, unitSystem), unitSystem)
  };
  return {
    distance: {
      value: distanceOf,
      text: (value) => formatDistanceMeters(value, unitSystem),
      difference: (a, b) => {
        const shown = [a, b].map((value) => {
          const display = metersToDisplayDistance(value, unitSystem);
          const digits = distanceDigits(display);
          return { value: Number(display.toFixed(digits)), digits };
        }) as [{ value: number; digits: number }, { value: number; digits: number }];
        const digits = Math.max(shown[0].digits, shown[1].digits);
        const apart = Number((shown[0].value - shown[1].value).toFixed(digits));
        return `${signOf(apart)}${formatDecimal(Math.abs(apart), apart === 0 ? 0 : digits)} ${distanceUnit(unitSystem)}`;
      }
    },
    time: {
      value: timeOf,
      text: (value) => formatDurationSeconds(value),
      difference: (a, b) => {
        const apart = Math.round(a) - Math.round(b);
        return `${signOf(apart)}${formatDurationSeconds(Math.abs(apart))}`;
      }
    },
    pace: {
      value: (run) => {
        const meters = distanceOf(run);
        const seconds = timeOf(run);
        return meters !== undefined && seconds !== undefined ? seconds / (meters / 1000) : undefined;
      },
      ...pace
    },
    effortPace: { value: (run) => real(run.detail.adjustedPace), ...pace },
    avgHr: { value: (run) => real(run.detail.avgHr ?? run.activity.avgHr), ...whole(" bpm") },
    maxHr: { value: (run) => real(run.detail.maxHr ?? run.activity.maxHr), ...whole(" bpm") },
    climb: {
      value: (run) => real(run.detail.elevationGain ?? run.activity.elevationGain, true),
      ...whole(` ${elevationUnit(unitSystem)}`, (value) => metersToElevation(value, unitSystem))
    },
    load: { value: (run) => real(run.detail.trainingLoad ?? run.activity.trainingLoad), ...whole("") },
    cadence: { value: (run) => real(run.detail.dynamics?.avgCadence), ...whole(" spm") },
    temperature: {
      value: (run) => {
        const celsius = run.detail.weather?.temperatureC;
        return celsius !== undefined && Number.isFinite(celsius) ? celsius : undefined;
      },
      ...whole(temperatureUnitLabel(temperatureUnit), (value) => celsiusToDisplayTemperature(value, temperatureUnit))
    }
  };
}

/** Faster, a calmer heart and a cooler day; of the rest, more is the better. */
const LESS_IS_BETTER: ReadonlySet<CompareFactId> = new Set(["pace", "effortPace", "avgHr", "maxHr", "temperature"]);
/** What a distance costs: less of it is better over the same one, more of it over a longer one. */
const COST_OF_DISTANCE: ReadonlySet<CompareFactId> = new Set(["time", "load"]);
/** Two distances, and two climbs, this share of the larger apart are the same course. */
const SAME_DISTANCE = 0.05;
const SAME_CLIMB = 0.1;
/** Climbs closer than this are one climb: a watch's altimeter reads no finer. */
const CLIMB_NOISE_M = 10;

interface Courses {
  sameDistance: boolean;
  /** Off-road on different climbs: the slower of the two may only have had the steeper hill. */
  hillDecides: boolean;
}

function leanOf(id: CompareFactId, a: number, b: number, { sameDistance, hillDecides }: Courses): number {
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
  const within = (id: CompareFactId, share: number, atLeast = 0) => {
    const both = bothOf(readings[id].value(a), readings[id].value(b));
    return both !== undefined && Math.abs(both.a - both.b) <= Math.max(atLeast, share * Math.max(both.a, both.b));
  };
  const sameDistance = within("distance", SAME_DISTANCE);
  const courses: Courses = {
    sameDistance,
    hillDecides: (isTrail(a.activity) || isTrail(b.activity)) && !(sameDistance && within("climb", SAME_CLIMB, CLIMB_NOISE_M))
  };
  return (Object.keys(readings) as CompareFactId[]).flatMap((id) => {
    const { value, text, difference } = readings[id];
    const left = value(a);
    const right = value(b);
    // A climb of 0 on both is two flat runs or two treadmills: nothing to compare.
    if (!left && !right && id !== "temperature") return [];
    if (left === undefined && right === undefined) return [];
    return [
      {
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
      }
    ];
  });
}

/** Both days' temperatures in Celsius, when they are far enough apart to move a heart rate. */
export function temperaturesApart(
  a: Pick<TrainingHubActivityDetail, "weather">,
  b: Pick<TrainingHubActivityDetail, "weather">
): { a: number; b: number } | undefined {
  const both = bothOf(a.weather?.temperatureC, b.weather?.temperatureC);
  return both && Math.abs(both.a - both.b) >= TEMPERATURE_GAP_C ? both : undefined;
}

// -------------------------------------------------------------------- zones --

export interface ZoneComparison {
  /** The open run's zones: their names and bounds. */
  rows: ZoneTimeRow[];
  /** Seconds in each row's zone. */
  a: number[];
  b: number[];
  /** The two were scored on different bounds, so both are counted again on a's. */
  recounted: boolean;
}

function zoneFloors(rows: readonly ZoneTimeRow[]): number[] | undefined {
  return rows.length > 1 && rows.slice(1).every((row) => row.easyEdge !== undefined)
    ? rows.map((row) => Math.round(row.easyEdge ?? 0))
    : undefined;
}

/**
 * Time in each heart-rate zone for both. COROS's own seconds where the two were
 * scored on one set of bounds; where the bounds moved in between, or the other
 * run was never scored, both are counted from their samples on the open run's,
 * the two by one method.
 */
export function compareZones(
  a: TrainingHubActivityDetail,
  b: TrainingHubActivityDetail,
  accountFamily: CorosProfileZoneFamily | undefined
): ZoneComparison | null {
  const family = heartRateZoneFamily(a.hrZoneType, accountFamily);
  const rows = heartRateZoneTime(a.hrZones, family);
  if (rows.length === 0) return null;
  const others = heartRateZoneTime(b.hrZones, family);
  const floors = zoneFloors(rows);
  const otherFloors = zoneFloors(others);
  if (floors && otherFloors && floors.join() === otherFloors.join()) {
    return { rows, a: rows.map((row) => row.seconds), b: others.map((row) => row.seconds), recounted: false };
  }
  if (!floors) return null;
  const count = (detail: TrainingHubActivityDetail) =>
    stretchFigures(
      withPausesRemoved(detail.series ?? [], detail.pauses),
      "elapsed",
      -Infinity,
      Infinity,
      { power: false, cadenceSkipsZeros: false, gain: false },
      floors
    )?.zoneSeconds;
  const counted = { a: count(a), b: count(b) };
  if (!counted.a?.some((seconds) => seconds > 0) || !counted.b?.some((seconds) => seconds > 0)) return null;
  return { rows, a: counted.a, b: counted.b, recounted: true };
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
