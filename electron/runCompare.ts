import { heartRateBandSeconds, withPausesRemoved } from "./activityMetrics";
import { lapSpans } from "./lapSpans";
import { lowerMedian, sessionBouts, type RepLength } from "./sessionIntensity";
import type { TrainingHubActivity, TrainingHubActivityDetail, UnitSystem } from "./types";
import { metersToDisplayDistance, secondsPerKmToDisplayPace } from "./unitSystem";

/*
 * Two runs set against each other: which reps pair, which figures there are and
 * which of them compare. The one answer for the compare page
 * (`src/running/runCompareModel.ts`, which words and draws it) and for Mentor
 * (`get_activity_detail`'s `compare_with`). Node-free.
 *
 * `a` is the run in question and `b` the one beside it; a difference is a − b,
 * taken from the two figures as they are rounded when written.
 */

const TRAIL_RUN = 102;
/** Outdoor, treadmill, trail and track. */
const RUN_SPORT_TYPES: ReadonlySet<number> = new Set([100, 101, TRAIL_RUN, 103]);
/** Past this the two sets were not the same size of rep, and pairing them would say nothing. */
const REP_SIZE_TOLERANCE = 0.05;
/** At least this far apart, the day's temperature is stated beside the heart rate. */
const TEMPERATURE_GAP_C = 5;

export function isRun(sportType: number | undefined | null): boolean {
  return typeof sportType === "number" && RUN_SPORT_TYPES.has(sportType);
}

export function isTrailRun(sportType: number | undefined | null): boolean {
  return sportType === TRAIL_RUN;
}

// --------------------------------------------------------------------- reps --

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

/** A run's reps, as its training label found them, on any surface. */
export function repsOfRun(
  detail: Pick<TrainingHubActivityDetail, "laps">,
  sportType: number
): RunRep[] {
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

/** The reps the compare page draws: none on a trail run, where a rep's pace is the hill's and not the runner's. */
export function runReps(
  detail: Pick<TrainingHubActivityDetail, "laps">,
  sportType: number
): RunRep[] {
  return isTrailRun(sportType) ? [] : repsOfRun(detail, sportType);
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

export interface PairedReps {
  pairs: RepPair[];
  /** Pairs with a rep on both sides: what the means are over. */
  pairedCount: number;
  means: RepMeans;
}

export type RepComparison =
  /** One of the two, or both, is not a repeat session. */
  | { kind: "none" }
  /** Both are, on reps of different sizes. */
  | { kind: "differentSize" }
  | ({ kind: "paired" } & PairedReps);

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

type RepSizes = readonly RepLength[];

/**
 * Whether two sets were the same size of rep, in distance or in time. The
 * typical pair decides — the median pair and not each run's median rep, so
 * 400–800–1200 against 1200–800–400 is not taken for the same set, and one rep
 * cut short does not undo the rest.
 */
export function sameRepSize(a: RepSizes, b: RepSizes): boolean {
  const pairs = Array.from({ length: Math.min(a.length, b.length) }, (_, at) => [a[at]!, b[at]!] as const);
  if (pairs.length === 0) return false;
  const typical = Math.min(
    lowerMedian(pairs.map(([left, right]) => gap(left.meters, right.meters))),
    lowerMedian(pairs.map(([left, right]) => gap(left.seconds, right.seconds)))
  );
  return typical <= REP_SIZE_TOLERANCE;
}

/**
 * The two runs' reps in the order they were run, whatever their sizes. A rep
 * the other run has no partner for is kept with that side empty, and counts in
 * no average.
 */
export function pairInOrder(a: readonly RunRep[], b: readonly RunRep[]): PairedReps {
  const pairedCount = Math.min(a.length, b.length);
  const paired = Array.from({ length: pairedCount }, (_, at) => ({ a: a[at]!, b: b[at]! }));
  const paced = paired.filter((pair) => pair.a.pace !== undefined && pair.b.pace !== undefined);
  const beating = paired.filter((pair) => pair.a.avgHr !== undefined && pair.b.avgHr !== undefined);
  const pace = bothOf(meanPace(paced.map((pair) => pair.a)), meanPace(paced.map((pair) => pair.b)));
  const hr = bothOf(meanHr(beating.map((pair) => pair.a)), meanHr(beating.map((pair) => pair.b)));
  return {
    pairedCount,
    pairs: Array.from({ length: Math.max(a.length, b.length) }, (_, at) => ({
      number: at + 1,
      ...(a[at] ? { a: a[at] } : {}),
      ...(b[at] ? { b: b[at] } : {})
    })),
    means: { ...(pace ? { pace } : {}), ...(hr ? { hr } : {}) }
  };
}

/** `pairInOrder` for the compare page, which draws two sets as one only when their reps are one size. */
export function pairReps(a: readonly RunRep[], b: readonly RunRep[]): RepComparison {
  if (a.length === 0 || b.length === 0) return { kind: "none" };
  return sameRepSize(a, b) ? { kind: "paired", ...pairInOrder(a, b) } : { kind: "differentSize" };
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

export interface ComparedRun {
  /** The list's own row, for a figure the detail came without. */
  activity: Partial<TrainingHubActivity>;
  detail: TrainingHubActivityDetail;
}

function real(value: number | undefined, zeroCounts = false): number | undefined {
  return value !== undefined && Number.isFinite(value) && (value > 0 || (zeroCounts && value === 0))
    ? value
    : undefined;
}

const distanceOf = (run: ComparedRun) => real(run.detail.distance ?? run.activity.distance);
const timeOf = (run: ComparedRun) => real(run.detail.duration ?? run.activity.duration);

/** Each figure in COROS's own unit, in the order they are listed. */
const FIGURES: Readonly<Record<CompareFactId, (run: ComparedRun) => number | undefined>> = {
  distance: distanceOf,
  time: timeOf,
  pace: (run) => {
    const meters = distanceOf(run);
    const seconds = timeOf(run);
    return meters !== undefined && seconds !== undefined ? seconds / (meters / 1000) : undefined;
  },
  effortPace: (run) => real(run.detail.adjustedPace),
  avgHr: (run) => real(run.detail.avgHr ?? run.activity.avgHr),
  maxHr: (run) => real(run.detail.maxHr ?? run.activity.maxHr),
  climb: (run) => real(run.detail.elevationGain ?? run.activity.elevationGain, true),
  load: (run) => real(run.detail.trainingLoad ?? run.activity.trainingLoad),
  cadence: (run) => real(run.detail.dynamics?.avgCadence),
  temperature: (run) => {
    const celsius = run.detail.weather?.temperatureC;
    return celsius !== undefined && Number.isFinite(celsius) ? celsius : undefined;
  }
};

export interface ComparedFigure {
  id: CompareFactId;
  a?: number;
  b?: number;
}

/** The two runs' figures; one neither run has is left out. */
export function comparedFigures(a: ComparedRun, b: ComparedRun): ComparedFigure[] {
  return (Object.keys(FIGURES) as CompareFactId[]).flatMap((id) => {
    const left = FIGURES[id](a);
    const right = FIGURES[id](b);
    // A climb of 0 on both is two flat runs or two treadmills: nothing to compare.
    if (!left && !right && id !== "temperature") return [];
    if (left === undefined && right === undefined) return [];
    return [{ id, ...(left !== undefined ? { a: left } : {}), ...(right !== undefined ? { b: right } : {}) }];
  });
}

/** Two distances, and two climbs, this share of the larger apart are the same course. */
const SAME_DISTANCE = 0.05;
const SAME_CLIMB = 0.1;
/** Climbs closer than this are one climb: a watch's altimeter reads no finer. */
export const CLIMB_NOISE_M = 10;

export interface ComparedCourses {
  sameDistance: boolean;
  /** Off-road on different climbs: the slower of the two may only have had the steeper hill. */
  hillDecides: boolean;
}

export function comparedCourses(a: ComparedRun, b: ComparedRun): ComparedCourses {
  const within = (id: CompareFactId, share: number, atLeast = 0) => {
    const both = bothOf(FIGURES[id](a), FIGURES[id](b));
    return both !== undefined && Math.abs(both.a - both.b) <= Math.max(atLeast, share * Math.max(both.a, both.b));
  };
  const sameDistance = within("distance", SAME_DISTANCE);
  const trail = isTrailRun(a.activity.sportType) || isTrailRun(b.activity.sportType);
  return { sameDistance, hillDecides: trail && !(sameDistance && within("climb", SAME_CLIMB, CLIMB_NOISE_M)) };
}

/** A pace as its rounded seconds per kilometre or mile, the figure its text is written from. */
function shownPace(secondsPerKm: number, unitSystem: UnitSystem): number {
  return Math.round(secondsPerKmToDisplayPace(secondsPerKm, unitSystem));
}

/** How far apart two paces read, in whole seconds per kilometre or mile: a − b. */
export function paceDifference(a: number, b: number, unitSystem: UnitSystem): number {
  return shownPace(a, unitSystem) - shownPace(b, unitSystem);
}

/** Digits a distance is written with: `formatDistanceValue`'s own rule. */
function distanceDigits(value: number): number {
  return Math.abs(value) >= 10 ? 1 : 2;
}

/** How far apart two distances read, in kilometres or miles, and the digits to write it with: a − b. */
export function distanceDifference(
  a: number,
  b: number,
  unitSystem: UnitSystem
): { value: number; digits: number } {
  const [left, right] = [a, b].map((meters) => {
    const display = metersToDisplayDistance(meters, unitSystem);
    const digits = distanceDigits(display);
    return { value: Number(display.toFixed(digits)), digits };
  }) as [{ value: number; digits: number }, { value: number; digits: number }];
  const digits = Math.max(left.digits, right.digits);
  const value = Number((left.value - right.value).toFixed(digits));
  return { value, digits: value === 0 ? 0 : digits };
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

export interface ZoneSecondsComparison {
  /** Run a's zone floors in bpm, easiest first; the first is 0. */
  floors: number[];
  /** Seconds in each zone. */
  a: number[];
  b: number[];
  /** The two were scored on different bounds, so both are counted again on a's. */
  recounted: boolean;
}

function scoredZones(detail: TrainingHubActivityDetail): { floors: number[]; seconds: number[] } | undefined {
  const zones = [...detail.hrZones].sort((left, right) => left.index - right.index);
  const seconds = zones.map((zone) => real(zone.seconds) ?? 0);
  if (zones.length < 2 || !seconds.some((value) => value > 0)) return undefined;
  const floors = zones.map((zone, at) => (at === 0 ? 0 : real(zone.low)));
  return floors.every((floor) => floor !== undefined)
    ? { floors: floors.map((floor) => Math.round(floor!)), seconds }
    : undefined;
}

/**
 * Time in each heart-rate zone for both. COROS's own seconds where the two were
 * scored on one set of bounds; where the bounds moved in between, or run b was
 * never scored, both are counted from their samples on a's, the two by one
 * method.
 */
export function compareZoneSeconds(
  a: TrainingHubActivityDetail,
  b: TrainingHubActivityDetail
): ZoneSecondsComparison | null {
  const own = scoredZones(a);
  if (!own) return null;
  const { floors } = own;
  const other = scoredZones(b);
  if (other && other.floors.join() === floors.join()) {
    return { floors, a: own.seconds, b: other.seconds, recounted: false };
  }
  const count = (detail: TrainingHubActivityDetail) =>
    heartRateBandSeconds(
      withPausesRemoved(detail.series ?? [], detail.pauses).filter((point) => point.elapsed !== undefined),
      floors
    );
  const counted = { a: count(a), b: count(b) };
  const some = (seconds: number[]) => seconds.some((value) => value > 0);
  return some(counted.a) && some(counted.b) ? { floors, ...counted, recounted: true } : null;
}
