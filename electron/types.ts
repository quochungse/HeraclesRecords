import type { CoachStyle } from "./coachStyles";
import type { ActivityReading } from "./activityReading";
import type { FigureMark, WorkoutFigures } from "./workoutFigures";

/** User-selected measurement system for Heracles Records presentation and writes. */
export type UnitSystem = "metric" | "imperial";

/** Development builds only: which simulated activity sets are mixed into the list. */
export interface SampleDataState {
  rides: boolean;
  hikes: boolean;
  trailRuns: boolean;
  swims: boolean;
  climbs: boolean;
}

/** A coordinate resolved to a human-readable place (Nominatim). */
export interface ReverseGeocodeResult {
  label: string;
  lat: number;
  lon: number;
  city?: string;
  country?: string;
  /**
   * ISO 3166-1 alpha-2, upper case. The two providers name one country in two
   * languages ("Việt Nam", "Vietnam"); the code is what says they are one.
   */
  countryCode?: string;
}

export interface TrainingHubStatus {
  authenticated: boolean;
  userId?: string;
  regionId?: string;
  baseUrl?: string;
  rememberCredentials?: boolean;
  email?: string;
  /**
   * A start-up re-login is in flight right now.
   *
   * `authenticated` is false while this is true, and the two mean very
   * different things to a screen: signed out is a state that waits for the
   * athlete, whereas this one resolves on its own in a second or two. Anything
   * that offers a sign-in form or empties itself on `!authenticated` has to
   * check this first, or a launch that is busy signing itself back in shows the
   * athlete a login screen and throws away the data it is about to refill.
   */
  restoring?: boolean;
}

// Result of a login/reconnect attempt. When the COROS account has two-factor
// authentication enabled, the first step returns `twoFactorRequired: true`
// (with the code already emailed) and the caller must complete the flow via
// `verifyTrainingHubTwoFactor(code)`.
export interface TrainingHubLoginResult {
  twoFactorRequired: boolean;
  status: TrainingHubStatus;
  // Account (email) awaiting a 2FA code — used by the UI copy while verifying.
  email?: string;
}

// The account profile behind `/account/query` on teamapi.coros.com. Everything
// here is read back from that one response; `unit` only switches display, so
// the stored numbers stay metric (cm / kg) regardless of it.
export interface CorosProfile {
  userId: string;
  nickname?: string;
  email?: string;
  /** Absolute https URL of the COROS-hosted avatar. */
  avatarUrl?: string;
  countryCode?: string;
  language?: string;
  /** COROS packs the birthday as a YYYYMMDD integer, e.g. 19940626. */
  birthday?: number;
  /** 0 = male, 1 = female, as COROS encodes it in `sex`. */
  sex?: number;
  statureCm?: number;
  weightKg?: number;
  /** 0 = metric, 1 = imperial. */
  unit?: number;
  /** 0 = Celsius, 1 = Fahrenheit. */
  temperatureUnit?: number;
  /**
   * Which heart-rate model the zones are built on: 1 = max heart rate,
   * 2 = heart-rate reserve, 3 = lactate threshold. Read off the COROS web
   * client, whose picker maps these three codes to "Max Heart Rate Zone",
   * "Heart Rate Reserve Zone" and "Lactate Threshold HR Zone".
   */
  hrZoneType?: number;
  /** Server-side timestamp of the last max-HR write, "YYYY-MM-DD HH:mm:ss". */
  maxHrUpdatedAt?: string;
  twoFactorRequired?: boolean;
  /** Activities COROS has on file (`sportDataSummary.count`). */
  activityCount?: number;
  thresholds: CorosProfileThresholds;
}

/** One zone row; which metric is filled depends on the family it belongs to. */
export interface CorosProfileZone {
  index: number;
  /** Percent of the family's reference value. */
  ratio?: number;
  bpm?: number;
  paceSecondsPerKm?: number;
  watts?: number;
}

export type CorosProfileZoneFamily =
  | "maxHr"
  | "restingHr"
  | "lthr"
  | "thresholdPace"
  | "cyclePower";

/** Inclusive bounds COROS accepts for an editable threshold. */
export interface CorosProfileRange {
  min: number;
  max: number;
}

export interface CorosProfileThresholds {
  maxHr?: number;
  restingHr?: number;
  /** Lactate-threshold heart rate. */
  lthr?: number;
  /** Lactate-threshold pace, in seconds per kilometre. */
  thresholdPaceSecondsPerKm?: number;
  /** Functional threshold power, watts. */
  ftp?: number;
  zones: Record<CorosProfileZoneFamily, CorosProfileZone[]>;
  /** Server-declared valid ranges, used to validate before writing. */
  ranges: Partial<Record<CorosProfileZoneFamily | "ftp" | "weightKg", CorosProfileRange>>;
}

/**
 * Everything the Personal screen needs, in one payload: the account
 * profile plus the dashboard the fitness-score and race-predictor panels read.
 * The dashboard is null when only that half of the fetch failed — the screen
 * still has a profile to show.
 */
export interface CorosProfileSnapshot {
  profile: CorosProfile;
  dashboard: TrainingHubDashboard | null;
  /** ISO timestamp of the fetch this snapshot came from, cache hits included. */
  cachedAt: string;
}

// Fields `/account/update` actually persists. Verified field by field against
// the live endpoint on 2026-09-04 by writing a changed value, reading it back
// and restoring the original: every key below took effect, `sex` did not (the
// server ignores it — the gender write is named `gender`), and the request must
// be multipart/form-data. A JSON body answers `0000` and silently saves nothing.
export interface CorosProfilePatch {
  nickname?: string;
  /** YYYYMMDD, e.g. 19940626. */
  birthday?: number;
  /** 0 = male, 1 = female. Sent to COROS as `gender`. */
  sex?: number;
  statureCm?: number;
  weightKg?: number;
  maxHr?: number;
  restingHr?: number;
  /** Lactate threshold heart rate, the anchor of zone model 3. */
  lthr?: number;
  unit?: number;
  temperatureUnit?: number;
  /**
   * 1 = max heart rate, 2 = heart-rate reserve, 3 = lactate threshold.
   * Switching models makes COROS rebuild the zones, so the write carries the
   * anchor value and zone table that model runs on, the way the web client
   * sends them.
   */
  hrZoneType?: number;
}

// COROS `/activity/detail/download` file-type codes. Verified against the live
// teamapi.coros.com endpoint: 0=CSV, 1=GPX, 2=KML, 3=TCX, 4=FIT (5/6 are rejected).
export type TrainingHubActivityFileType = 0 | 1 | 2 | 3 | 4;

export interface TrainingHubExportFormat {
  fileType: TrainingHubActivityFileType;
  /** Short label shown in the UI, e.g. "GPX". */
  label: string;
  /** Lower-case file extension without a leading dot, e.g. "gpx". */
  extension: string;
  /** One-line hint describing what the format is good for. */
  description: string;
}

// Ordered for the export menu: the everyday formats first, raw data last.
export const TRAINING_HUB_EXPORT_FORMATS: readonly TrainingHubExportFormat[] = [
  {
    fileType: 4,
    label: "FIT",
    extension: "fit",
    description: "Original COROS activity file"
  },
  {
    fileType: 1,
    label: "GPX",
    extension: "gpx",
    description: "GPS track for GPX Studio, Plotaroute, sharing"
  },
  {
    fileType: 3,
    label: "TCX",
    extension: "tcx",
    description: "Training Center XML with heart rate & laps"
  },
  {
    fileType: 2,
    label: "KML",
    extension: "kml",
    description: "Route for Google Earth"
  },
  {
    fileType: 0,
    label: "CSV",
    extension: "csv",
    description: "Raw data points as a spreadsheet"
  }
];

/** A share image to draw: its size in pixels and the card's payload, opaque to the main process. */
export interface ShareImageRequest {
  width: number;
  height: number;
  payload: unknown;
}

export interface ShareSaveResult {
  /** False when the save dialog was cancelled. */
  saved: boolean;
  filePath?: string;
}

export interface TrainingHubExportResult {
  /** False when the user cancelled the save dialog. */
  saved: boolean;
  /** Absolute path the file was written to, when saved. */
  filePath?: string;
  /** Activity metadata for convenience messages after a save dialog closes. */
  activityId?: string;
  activityName?: string;
  activityStartTime?: number;
  fileType?: TrainingHubActivityFileType;
  formatLabel?: string;
}

export interface TrainingHubActivity {
  activityId: string;
  name?: string;
  sportType: number;
  sportName?: string;
  startTime?: number;
  /** The athlete's end-of-session rating (COROS feelType, 1..5), set only where Coach reads a list. */
  feelType?: number;
  endTime?: number;
  /**
   * Seconds actually recorded, pauses taken out — COROS `workoutTime`, which the
   * watch calls activity time and every figure in the app means by "time".
   * Falls back to `totalTime` only when COROS sent no activity time.
   */
  duration?: number;
  /**
   * Seconds from start to finish, pauses included — COROS `totalTime`. Equal to
   * `duration` on a run that never stopped; 118 minutes against 70 on one that
   * waited out two rain showers. Only for what runs on the wall clock. Not
   * stored in the local mirror, so a row read back from SQLite has none.
   */
  elapsedDuration?: number;
  distance?: number;
  avgHr?: number;
  maxHr?: number;
  calories?: number;
  trainingLoad?: number;
  elevationGain?: number;
  /**
   * Heracles Training Load, on a strength session only (400, 402). Never
   * replaces `trainingLoad`: everything COROS derives from its own figure
   * (Base Fitness, Load Impact, the recommended range) is read against that.
   */
  heraclesLoad?: HeraclesLoad;
}

/** Which load the athlete reads strength sessions in (`strength.loadSource`). */
export type StrengthLoadSource = "coros" | "heracles";

/**
 * How a Heracles figure was reached: from the session's sets; from its length,
 * when the sets could not be read; COROS's figure, for drills and jumps, which
 * heart rate measures, or for a session whose sets have not been read yet; or
 * an estimate for a session still on the plan.
 */
export type HeraclesLoadQuality = "sets" | "estimate" | "conditioning" | "pending" | "planned";

export interface HeraclesLoad {
  /** Heracles Training Load: never below COROS's own figure. */
  value: number;
  /** COROS's Training Load, the heart-rate part. Absent for a session COROS never saw. */
  cardio?: number;
  /** What COROS's figure leaves out: `value` less `cardio`. */
  muscular: number;
  quality: HeraclesLoadQuality;
}

export interface HeraclesSetLoad {
  load: number;
  /** Predicted RPE on the CR-10 scale. */
  rpe: number;
  /** Reps left in reserve, for a set scored by its reps. */
  rir?: number;
  /** Load over capacity: the share of the estimated one-rep max. */
  intensity?: number;
  /** The set's time, its rest after included up to three minutes. */
  seconds: number;
  /** Nothing to score it by: the set took the session's median RPE. */
  filled?: boolean;
  /** The RPE the athlete logged for the set (Hevy), taken over the prediction. */
  logged?: boolean;
  /** Fewer reps than an earlier set at this weight: held to that set's reserve, as fatigue. */
  fatigued?: boolean;
}

/** A run of the athlete's whose COROS load is closest to a strength session's Heracles load. */
export interface HeraclesRunEquivalent {
  activityId: string;
  /** Epoch seconds. */
  startTime?: number;
  /** Seconds. */
  duration?: number;
  /** Metres. */
  distance?: number;
  trainingLoad: number;
}

export interface HeraclesSessionLoad extends HeraclesLoad {
  /** Session RPE on the CR-10 scale, time between sets included. */
  sessionRpe?: number;
  /** The run in the eight weeks before it that carried about the same load. */
  runEquivalent?: HeraclesRunEquivalent;
  /**
   * One array per `detail.exercises[i]`, one entry per `entries[j]`; null for
   * what is not a working set (rest, stretching, a drill).
   */
  sets?: (HeraclesSetLoad | null)[][];
}

/** The load strength sessions are read in, as `strength:getLoadSource` answers it. */
export interface HeraclesLoadInfo {
  source: StrengthLoadSource;
}

/** A plan session sent to be estimated, under a key the screen chooses. */
export interface PlanLoadEntry {
  key: string;
  workout: PlanWorkoutEntryInput;
  plannedDurationSeconds?: number;
  plannedTrainingLoad?: number;
}

export interface RpeDistributionBucket {
  /** RPE level 1..5. */
  level: number;
  /** Number of rated sessions at this level. */
  frequency: number;
  /** Sum of session sRPE (Foster CR10 × duration minutes) at this level. */
  srpe: number;
  /** Sum of duration seconds at this level. */
  timeSeconds: number;
}

export interface RpeDistribution {
  /** Exactly 5 buckets, level 1..5, always present (zeros allowed). */
  buckets: RpeDistributionBucket[];
  coverage: {
    /** Activities with feel_type in 1..5 within the window. */
    rated: number;
    /** All activities within the window (rated + unrated). */
    total: number;
  };
}

export interface TrainingHubDailyMetric {
  happenDay: string;
  trainingLoad?: number;
  /** Foster session-RPE load (AU) for the day, from cached activity feelType. */
  rpeLoad?: number;
  rhr?: number;
  avgSleepHrv?: number;
  sleepHrvBase?: number;
  /** COROS's `ati` less its `cti` (probed 2026-10-28): how far the acute load stands from the chronic. */
  tiredRateNew?: number;
  tiredRateStateNew?: number;
  /** COROS's Intensity Trend, `ati` over `cti`. */
  trainingLoadRatio?: number;
  /** COROS's Load Impact, the acute load (`ati`); sent on every day. */
  ati?: number;
  /** COROS's Base Fitness, the chronic load (`cti`); sent on every day. */
  cti?: number;
  /**
   * The load COROS recommends for the calendar week this day is in
   * (`recomendTlMin`/`recomendTlMax`, its spelling): the same Monday to Sunday,
   * Base Fitness at the end of the week before × 7, and that × 1.3.
   */
  recommendedLoadMin?: number;
  recommendedLoadMax?: number;
  /**
   * Not Base Fitness: COROS sends it only on a day with a run, and the same
   * figure run after run, so it reads as a running stamina level.
   */
  staminaLevel?: number;
  /** COROS's running VO2max, filled in only on days with a run. */
  vo2max?: number;
  /**
   * COROS's cycling VO2max (from app 4.10.8, September 2026), a field of its
   * own beside `vo2max`. COROS sends it on every day with `0` for "none", so
   * only a reading above zero is kept.
   */
  cycleVo2max?: number;
  distance?: number;
  duration?: number;
  /** What Heracles Training Load adds to this day's figures (`heraclesFitness.ts`). */
  heracles?: HeraclesDayDelta;
}

/** What Heracles Training Load adds to one day of COROS's figures. */
export interface HeraclesDayDelta {
  /** Heracles TL over COROS's, for the day's strength sessions. */
  load: number;
  /** Added to Load Impact (`ati`). */
  ati: number;
  /** Added to Base Fitness (`cti`). */
  cti: number;
  /** Added to the week's recommended minimum; the maximum takes 1.3 × it. */
  range: number;
  /**
   * A strength session in the 126 days to this one whose sets are not read
   * yet counts at COROS's figure, so the additions read low.
   */
  partial?: boolean;
}

export interface TrainingHubDailyMetrics {
  dayList: TrainingHubDailyMetric[];
  weekList: Record<string, unknown>[];
  raw?: Record<string, unknown>;
}

export interface TrainingHubSportStatistic {
  sportType?: number;
  sportName?: string;
  distance?: number;
  duration?: number;
  count?: number;
  trainingLoad?: number;
}

export interface TrainingHubZoneDistributionEntry {
  index: number;
  ratio?: number;
  value?: number;
}

/**
 * Heart-rate buckets only. COROS also ships distance buckets in the same
 * payload, on 5 km boundaries it never states and padded with sessions that
 * recorded no distance — see the note on `parseZoneDistributions`; the
 * Distance Zones panel tallies its own.
 */
export interface TrainingHubZoneDistributions {
  hrTrainingLoad: TrainingHubZoneDistributionEntry[];
  hrDistance: TrainingHubZoneDistributionEntry[];
  hrTime: TrainingHubZoneDistributionEntry[];
}

export interface TrainingHubAnalytics {
  dayList: TrainingHubDailyMetric[];
  weekList: Record<string, unknown>[];
  sportStatistics: TrainingHubSportStatistic[];
  zoneDistributions: TrainingHubZoneDistributions;
  rpeDistribution: RpeDistribution;
  raw?: Record<string, unknown>;
}

export interface TrainingHubRaceScore {
  distance?: number;
  distanceLabel?: string;
  predictSeconds?: number;
  avgPace?: number;
  score?: number;
  raw?: Record<string, unknown>;
}

export interface TrainingHubRacePredictor {
  staminaLevel?: number;
  recoveryPct?: number;
  aerobicEnduranceScore?: number;
  lactateThresholdCapacityScore?: number;
  anaerobicEnduranceScore?: number;
  anaerobicCapacityScore?: number;
  lthr?: number;
  ltsp?: number;
  runScoreList: TrainingHubRaceScore[];
  raw?: Record<string, unknown>;
}

/**
 * What a structured-workout lap was for. Read off the COROS lap `mode`, which
 * a structured run files as 2–5 (interval, recovery, warm-up, cool-down) and a
 * gym session as 14/15 (set, rest). `mode` values outside those leave `phase`
 * absent rather than guessing — the same field is 0 on an unstructured run and
 * carries roll-up codes 16/17 the lap grouping already separates out.
 */
export type TrainingHubLapPhase =
  | "warmup"
  | "work"
  | "recovery"
  | "cooldown"
  | "set"
  | "rest";

export interface TrainingHubActivityLap {
  index: number;
  distance?: number;
  duration?: number;
  avgHr?: number;
  maxHr?: number;
  pace?: number;
  elevationGain?: number;
  /** Raw COROS lap `mode`, kept so an unmapped value stays inspectable. */
  mode?: number;
  /** Structured-workout phase, when `mode` names one. */
  phase?: TrainingHubLapPhase;
  /**
   * Run past the structured workout's last step — COROS files such a lap as
   * `mode` 2 with `programExerciseIndex` 255, so its phase alone reads it as
   * part of the work.
   */
  afterWorkout?: boolean;
  /** Steps per minute for foot sports, rpm for cycling. */
  avgCadence?: number;
  maxCadence?: number;
  /** Metres. COROS sends centimetres. */
  strideLength?: number;
  /** Ground contact time, milliseconds. */
  groundTime?: number;
  /** Vertical oscillation, centimetres. COROS sends millimetres. */
  verticalOscillation?: number;
  /** Vertical oscillation as a percentage of stride length. COROS sends tenths. */
  verticalRatio?: number;
  avgPower?: number;
}

/**
 * Activity-level running/cycling dynamics.
 *
 * COROS reports each of these twice — once as a `summary.avg*` field and once
 * as the `avg` of the matching `graphList` channel — and the two disagree: on a
 * Pace Pro run `summary.avgGroundTime`, `avgVertVibration` and `avgVertRatio`
 * all come back 0 while the graph channels carry 303 ms, 85 mm and 10.0%. Zero
 * is COROS's "not recorded" here, so the parser reads the summary first and
 * falls back to the channel, which lands on the real number either way.
 */
export interface TrainingHubActivityDynamics {
  /** Steps per minute for foot sports, rpm for cycling. */
  avgCadence?: number;
  maxCadence?: number;
  /** Metres. */
  strideLength?: number;
  /** Metres. */
  maxStrideLength?: number;
  /** Ground contact time, milliseconds. */
  groundTime?: number;
  /** Ground contact time, milliseconds. */
  maxGroundTime?: number;
  /** Vertical oscillation, centimetres. */
  verticalOscillation?: number;
  /** Vertical oscillation, centimetres. */
  maxVerticalOscillation?: number;
  /** Vertical oscillation as a percentage of stride length. */
  verticalRatio?: number;
  /** Vertical oscillation as a percentage of stride length. */
  maxVerticalRatio?: number;
  avgPower?: number;
  maxPower?: number;
}

/**
 * One bucket of an activity's own zone distribution. `index` n is COROS's
 * Zone n+1; `index` 0, the time under the first bound, repeats zone 2's bounds
 * rather than carrying its own, so only `high` is meaningful there.
 */
export interface TrainingHubActivityZoneBucket {
  index: number;
  /** Lower bound in bpm. */
  low?: number;
  /** Upper bound in bpm. */
  high?: number;
  seconds?: number;
  percent?: number;
}

/** Training effect and VO2max as COROS scored this single activity. */
export interface TrainingHubActivityEffect {
  /** Aerobic training effect, 0–5. */
  aerobic?: number;
  /** Anaerobic training effect, 0–5. */
  anaerobic?: number;
  /** VO2max as of this activity. */
  vo2max?: number;
}

/**
 * The detail's `recoveryHr`: a reading a second for 120 s from the stop, as
 * COROS's app draws it (and COROS MCP's `queryActivityDetail` states it).
 */
export interface TrainingHubActivityRecoveryHr {
  /** When the session was stopped, epoch ms. */
  stoppedAt?: number;
  /** Second 1 first; `null` where the watch read nothing (COROS's 0). */
  bpm: Array<number | null>;
}

/** The detail's `usedGearList`. `type` 1 is shoes (probed 2026-12-18). */
export interface TrainingHubActivityGear {
  name: string;
  type?: number;
}

/** Conditions COROS recorded for the activity. Absent for indoor sports. */
export interface TrainingHubActivityWeather {
  temperatureC?: number;
  feelsLikeC?: number;
  humidityPct?: number;
}

export interface TrainingHubTrackPoint {
  lat?: number;
  lon?: number;
  elevation?: number;
  distance?: number;
  /**
   * Seconds of wall clock on the series' own clock, so a point and a sample
   * taken together share a second. A pause is a gap in it, not a run of
   * samples: COROS records nothing while paused. Carried on `route` only, and
   * absent there where the source stamps no time or the stamps do not add up to
   * the activity's own length.
   */
  elapsed?: number;
}

export interface TrainingHubActivityTrack {
  /** Every reader's copy: decimated to 400 points, and without a clock. */
  points: TrainingHubTrackPoint[];
  /**
   * The route map's copy (`simplifyRoute`): the located points its line needs,
   * as many as the route's shape and length call for, each with `elapsed`.
   * Absent without two located points, and on a track merged from two sources.
   */
  route?: TrainingHubTrackPoint[];
}

/**
 * One sample of an activity's recorded channels. Every field is optional and
 * populated independently: COROS fills whichever channels the watch and its
 * pods recorded, so a wrist-only easy run carries HR and pace while a Pace Pro
 * run adds the whole running-form group.
 */
export interface TrainingHubActivitySeriesPoint {
  /** Seconds from the start of the activity. */
  elapsed?: number;
  distance?: number;
  hr?: number;
  /** Seconds per kilometre. */
  pace?: number;
  /** Grade-adjusted pace, seconds per kilometre. Absent on ungraded sports. */
  adjustedPace?: number;
  power?: number;
  /** Metres above sea level. */
  altitude?: number;
  /** Steps per minute for foot sports, rpm for cycling. */
  cadence?: number;
  /** Metres. COROS sends centimetres. */
  strideLength?: number;
  /** Ground contact time, milliseconds. */
  groundTime?: number;
  /** Vertical oscillation, centimetres. COROS sends millimetres. */
  verticalOscillation?: number;
  /** Vertical oscillation as a percentage of stride length. COROS sends tenths. */
  verticalRatio?: number;
}

export interface StrengthSet {
  reps: number;
  weightKg: number;
  workSec: number;
  restSec: number;
  calories: number;
  /** Original set classification when supplied by an external strength log. */
  type?: StrengthSetType;
  /** Rating of perceived exertion, on Hevy's 1–10 scale. */
  rpe?: number;
  /**
   * Hevy's assisted movements: the weight the machine or band takes off the
   * body, kg. Never lifted weight, so `weightKg` stays 0.
   */
  assistKg?: number;
  /**
   * Held for a time — a plank, a stretch — so `workSec` is its figure and
   * `reps` is 0, whatever the watch counted through it.
   */
  timed?: boolean;
}

export type StrengthSetType = "normal" | "warmup" | "dropset" | "failure";

export type StrengthSource = "coros" | "hevy" | "combined";

export type StrengthDataSource = StrengthSource;

export interface StrengthSourceIds {
  coros?: string;
  hevy?: string;
}

export interface StrengthExercise {
  nameKey: string;   // "T####"/"S####" library code, or a custom name
  rawName?: string;  // payload name, used to resolve custom exercises
  /** Provider exercise/template identity, when one exists. */
  externalId?: string;
  /** Stable COROS catalog key, recovered by originId even when the step was renamed. */
  corosKey?: string;
  /** Per-exercise COROS metadata: muscle / muscleRelevance, never the session's muscleList. */
  primaryMuscles?: number[];
  involvedMuscles?: number[];
  /** COROS step type: 1 warm-up, 2 work, 3 cool-down, 4 rest. */
  corosExerciseType?: number;
  /** Provider exercise classification (for example, `weight_reps`). */
  exerciseType?: string;
  /** Hevy exercise-template muscle metadata. */
  primaryMuscleGroup?: string;
  secondaryMuscleGroups?: string[];
  sets: number;
  totalReps: number;
  entries: StrengthSet[];
}

export interface StrengthSummary {
  sets: number;
  totalReps: number;
  totalWeightKg: number;
  exercises: number;
  calories: number;
  durationSec: number;
  avgHr?: number;
  maxHr?: number;
  trainingLoad?: number;
  aerobicEffect?: number;
  anaerobicEffect?: number;
}

export interface StrengthDetail {
  summary: StrengthSummary;
  exercises: StrengthExercise[];
}

/** One completed strength activity plus its cached set-by-set breakdown. */
export interface StrengthSession {
  activityId: string;
  /** Absent on legacy cached rows, which are implicitly COROS sessions. */
  source?: StrengthSource;
  sourceIds?: StrengthSourceIds;
  sportType: number;
  name?: string;
  sportName?: string;
  /** Epoch seconds. */
  startTime?: number;
  duration?: number;
  calories?: number;
  avgHr?: number;
  maxHr?: number;
  trainingLoad?: number;
  detail: StrengthDetail;
  /** Heracles Training Load, its sets aligned with `detail`. */
  heracles?: HeraclesSessionLoad;
}

export interface StrengthHistory {
  sessions: StrengthSession[];
  /** Strength activities in the window whose breakdown is not cached yet. */
  pending: number;
  /** Breakdowns fetched from COROS during this call. */
  fetched: number;
  /** Window length in days that produced this history. */
  days: number;
  /** Source selection used to produce this history. */
  source?: StrengthDataSource;
  pendingBySource?: Partial<Record<Exclude<StrengthSource, "combined">, number>>;
  fetchedBySource?: Partial<Record<Exclude<StrengthSource, "combined">, number>>;
  /** Non-fatal provider errors; cached sessions remain usable. */
  warnings?: string[];
}

export interface StrengthHistoryRequest {
  days?: number;
  force?: boolean;
  source?: StrengthDataSource;
}

export interface HevyStatus {
  connected: boolean;
  userId?: string;
  displayName?: string;
  profileUrl?: string;
  lastSyncedAt?: string;
  includeWarmups: boolean;
}

export interface HevySettingsInput {
  includeWarmups: boolean;
}

/** One stretch the watch spent paused, placed on the activity's own clock. */
export interface TrainingHubActivityPause {
  /** Seconds from the activity's start to the press of pause. */
  start: number;
  /** Seconds it stayed paused. */
  duration: number;
}

/**
 * What is kept of an activity detail once the payload is gone.
 *
 * A detail is ~2.5 MB and 98% of it is the sample series, so it is cached as a
 * file rather than a row (`electron/activityDetailCache.ts`) and only this much
 * reaches SQLite — about 130 bytes, which is what lets a whole run list carry
 * figures that would otherwise need a request each. `fingerprint` is what ties
 * it to the activity as COROS last described it: see
 * `activityDetailFingerprint`.
 */
export interface ActivityDetailSummary {
  activityId: string;
  /** The list-row fingerprint these figures were computed from. */
  fingerprint: string;
  summaryVersion: number;
  /** Seconds per HR bucket, six of them. Absent when COROS scored none. */
  zoneSeconds?: number[];
  /** Pace:HR drift across the run, percent. Positive means it cost more. */
  decouplingPercent?: number;
  /** COROS's own upload stamp, epoch seconds — informational. */
  lastUploadTime?: number;
  /**
   * The Hall of Records' figures, versioned on their own
   * (`RECORDS_SUMMARY_VERSION`) so adding them did not make every stored zone
   * split and drift figure stale. Absent on a row computed before they existed,
   * which is what the records backfill looks for.
   */
  recordsVersion?: number;
  /** Fastest time over each standard distance, on activity time. Runs only. */
  bestEfforts?: BestEffort[];
  /** Where the activity began, rounded to two decimals (about a kilometre). */
  startPoint?: { lat: number; lon: number };
  /**
   * What a run's or ride's training label is read from, versioned on its own
   * (`INTENSITY_SUMMARY_VERSION`) for the reason the records' figures are.
   * Absent on another sport, and on a row computed before it existed.
   */
  intensityVersion?: number;
  intensity?: SessionIntensity;
  /**
   * A road or track run's raw performance curve (`electron/runPerformance.ts`),
   * versioned on its own for the reason the intensity is. Present, perhaps with
   * no points, once read; absent on another sport and on an older row.
   */
  performanceVersion?: number;
  performance?: RunPerformanceCurve;
  /**
   * A swim's strokes, pool and best efforts (`electron/swimDetail.ts`),
   * versioned on its own for the reason the intensity is. Absent on another
   * sport and on a row computed before it existed.
   */
  swimVersion?: number;
  swim?: SwimSummary;
  /**
   * A climbing session's climbs (`electron/climbDetail.ts`), versioned on its
   * own for the reason the swim is. Absent on another sport and on an older row.
   */
  climbVersion?: number;
  climb?: ClimbSummary;
  /**
   * The session's average and highest heart rate, from its detail
   * (`HEART_RATE_SUMMARY_VERSION`): COROS's activity list carries the average
   * and never the highest, which the Heart rate screen's list draws. Empty on a
   * session with no heart rate.
   */
  heartRateVersion?: number;
  heartRate?: { avg?: number; max?: number };
  /** Epoch milliseconds. */
  computedAt: number;
}

/**
 * What a run's performance is read from: per step of activity time, the
 * grade-adjusted speed over 90 seconds and the heart rate over the same 90
 * seconds `lag` later. Only steps that can be trusted are kept. No profile is
 * in it, so a change of maximum or resting heart rate needs no recompute.
 */
export interface RunPerformanceCurve {
  version: number;
  /** Seconds between readings. */
  step: number;
  /** Seconds heart rate was read behind the pace. */
  lag: number;
  /** COROS's VO2max as of the run, which the figure is scaled onto. */
  corosVo2max?: number;
  /** `[seconds of activity time, metres a minute, bpm]`. */
  points: [number, number, number][];
}

/**
 * A session's effort, as `electron/sessionIntensity.ts` reads it for its
 * training label. Buckets are COROS's: six heart-rate buckets, seven pace
 * buckets (Threshold stored in two), 0 the easiest.
 */
export interface SessionIntensity {
  version: number;
  /** Activity time, pauses out. */
  seconds: number;
  /** Seconds per heart-rate bucket after the warm-up. */
  hr: number[];
  /** On a paced run, the same seconds by heart-rate bucket and pace bucket: `joint[hr][pace]`. */
  joint?: number[][];
  /** The work bouts of a repeat session. */
  reps?: SessionRep[];
  /** Where the reps came from: a structured workout's steps, or laps pressed by hand. */
  repSource?: "workout" | "manual";
}

export interface SessionRep {
  seconds: number;
  meters: number;
  hrBucket?: number;
  /** Absent off a paced run, and on a trail, where a rep's pace is the hill's. */
  paceBucket?: number;
}

/** The fastest stretch of one run over a standard distance. */
export interface BestEffort {
  /** Metres: 1 000, 5 000, 10 000, 21 097.5 or 42 195. */
  distance: number;
  /** Seconds of activity time the stretch took. */
  seconds: number;
}

/** What one pass of the summary backfill did. `remaining` is the caller's cue
 *  to come back: the sweep does a few at a time so it never holds the
 *  connection for a screen the athlete is waiting on. */
export interface ActivityDetailSummarySync {
  computed: number;
  remaining: number;
  failed: number;
  /** How many of the pass's reads asked COROS, rather than the cached file. */
  fetched?: number;
  /**
   * The summaries this pass wrote. Handed back so the caller can merge them
   * rather than re-read the whole list after every few — which on a long
   * history is the entire summary table crossing IPC once per pass.
   */
  summaries: ActivityDetailSummary[];
}

/**
 * One activity, parsed.
 *
 * The COROS payload this is read from is ~2.2 MB — measured, uncompressed —
 * and it used to travel here whole under a `raw` field, crossing the context
 * bridge on every row an athlete clicked so that a development-only "Show raw
 * JSON" modal could exist. Nothing else ever read it. The payload now stays in
 * the main process; `trainingHub:getActivityDetailRaw` fetches it on demand
 * for that one modal.
 */
export interface TrainingHubActivityDetail {
  activityId?: string;
  name?: string;
  sportType?: number;
  sportName?: string;
  startTime?: number;
  /** Seconds recorded, pauses taken out. See `TrainingHubActivity.duration`. */
  duration?: number;
  /** Seconds from start to finish, pauses included. See `TrainingHubActivity.elapsedDuration`. */
  elapsedDuration?: number;
  /**
   * Pauses in the order they happened. Series `elapsed` runs on the wall clock
   * straight through them — the samples simply stop — so a reader that wants
   * activity time subtracts these; laps already come without them.
   */
  pauses?: TrainingHubActivityPause[];
  distance?: number;
  avgHr?: number;
  maxHr?: number;
  calories?: number;
  elevationGain?: number;
  /** Total descent in metres. */
  elevationLoss?: number;
  trainingLoad?: number;
  /** Grade-adjusted pace in seconds per kilometre. */
  adjustedPace?: number;
  laps: TrainingHubActivityLap[];
  dynamics?: TrainingHubActivityDynamics;
  /** This activity's own HR zone distribution, empty when COROS sent none. */
  hrZones: TrainingHubActivityZoneBucket[];
  /**
   * The heart-rate model `hrZones` was scored on, COROS's `hrZoneType`: 1 Max
   * HR, 2 HR Reserve, 3 LTHR. It names the buckets — the two families call the
   * same bucket by different names. Absent when COROS sent 0 or nothing — and
   * it sends 0 on some activities of an account on one model all along, so a
   * reader falls back to the account's model rather than to none.
   */
  hrZoneType?: number;
  /**
   * The pace zones COROS scored this activity against, in seconds per
   * kilometre: `low` is a bucket's fast edge and `high` its slow one. Numbered
   * bucket for bucket as `hrZones` is, so index 0 is everything slower than
   * zone 1 and carries only `low`. Empty when COROS sent none.
   */
  paceZones?: TrainingHubActivityZoneBucket[];
  /**
   * The same pace zones, scored on grade-adjusted pace (COROS's type 173) —
   * what a trail run's time in zones is read from, where the raw pace is the
   * gradient's.
   */
  adjustedPaceZones?: TrainingHubActivityZoneBucket[];
  effect?: TrainingHubActivityEffect;
  weather?: TrainingHubActivityWeather;
  /** The heart rate the watch kept reading for two minutes after the stop. */
  recoveryHr?: TrainingHubActivityRecoveryHr;
  /** The gear linked to the session in COROS (shoes, a bike). */
  gear?: TrainingHubActivityGear[];
  /** What recorded it: the watch, by COROS's name ("COROS PACE 4 C831DC"). */
  devices?: string[];
  track?: TrainingHubActivityTrack;
  series?: TrainingHubActivitySeriesPoint[];
  strength?: StrengthDetail;
  /**
   * Every set of a session COROS records exercise by exercise — a strength
   * session, a Hybrid Fitness one — timed sets included, each placed on the
   * session's clock (`sessionSets.ts`). `strength` is the Strength screen's
   * reading of the same laps and leaves the timed sets out.
   */
  exerciseSets?: SessionSetExercise[];
  /** A swim's lengths, intervals and rests (`swimDetail.ts`). Swims only. */
  swim?: TrainingHubSwimDetail;
  /** A climbing session's routes or problems (`climbDetail.ts`). Climbs only. */
  climb?: TrainingHubClimbDetail;
}

/**
 * How a climb went, as the athlete marked it on the watch — COROS's `style`
 * (its web app's `CLIMB_STYLE`): 0 redpoint, 1 onsight, 2 flash, 3 attempt,
 * 5 repeat, 255 not recorded. Every one but an attempt and "not recorded" is
 * a send.
 */
export type ClimbStyle = "onsight" | "flash" | "redpoint" | "repeat" | "attempt" | "unrecorded";

/** One route or problem of a climbing session, as `parseClimbDetail` reads its laps. */
export interface TrainingHubClimb {
  /** 1 for the first climb of the session. */
  index: number;
  /** Seconds from the session's start to the climb's, on the wall clock. */
  startSeconds?: number;
  /** Time on the wall, to the hundredth. */
  seconds: number;
  /** Time until the next climb began; absent after the last. */
  restAfter?: number;
  /** COROS's `gradingSystem` and `hardestGrade`, as recorded. Absent when the climb was not graded. */
  system?: number;
  gradeIndex?: number;
  style: ClimbStyle;
  falls?: number;
  /** The height climbed, metres. */
  heightMeters?: number;
  avgHr?: number;
  maxHr?: number;
  /** A multi-pitch route's pitches, where the route took more than one. */
  pitches?: number;
}

export interface TrainingHubClimbDetail {
  climbs: TrainingHubClimb[];
  /** The time spent on the wall: the climbs' own time. */
  climbingSeconds: number;
  /** COROS's rest laps between climbs, where it kept them. */
  restSeconds?: number;
  falls: number;
  heightMeters?: number;
}

/** One climb as a session's summary keeps it: enough for a pyramid and a week. */
export interface ClimbSummaryEntry {
  system?: number;
  gradeIndex?: number;
  style: ClimbStyle;
  seconds: number;
  falls?: number;
  heightMeters?: number;
}

/** What a climbing session's list row, pyramid and trend are read from (`climbSummaryOf`). */
export interface ClimbSummary {
  version: number;
  climbs: ClimbSummaryEntry[];
  climbingSeconds: number;
  restSeconds?: number;
  falls: number;
  heightMeters?: number;
}

/**
 * The stroke a length was swum in, as the watch detected it — COROS's
 * `swimStyle`. `medley` is an individual medley interval; `mixed` an interval
 * whose lengths changed stroke; `unknown` a length the watch could not place.
 */
export type SwimStyle =
  | "free"
  | "back"
  | "breast"
  | "fly"
  | "medley"
  | "mixed"
  | "drill"
  | "unknown";

/** One length of the pool, wall to wall. */
export interface TrainingHubSwimLength {
  /** 1-based, in the order swum. */
  index: number;
  /** The interval it belongs to, by `TrainingHubSwimInterval.index`. */
  interval?: number;
  style: SwimStyle;
  /** Metres: the pool's length, or what a drill logged. */
  distance: number;
  /** Seconds, to the hundredth. */
  seconds: number;
  /** Strokes of the arm wearing the watch. Absent on a drill. */
  strokes?: number;
  /** Seconds plus strokes, as COROS scored the length. */
  swolf?: number;
  /** Strokes a minute. */
  strokeRate?: number;
  avgHr?: number;
  /** Seconds rested just before it, when a rest broke the swim there. */
  restBefore?: number;
}

/** What the swimmer swam between two rests: a COROS lap. */
export interface TrainingHubSwimInterval {
  /** 1-based, rests not counted. */
  index: number;
  style: SwimStyle;
  /** Metres. */
  distance: number;
  /** Seconds, to the hundredth. */
  seconds: number;
  /** Lengths in it; absent in open water. */
  lengths?: number;
  strokes?: number;
  /** Average SWOLF of its lengths. */
  swolf?: number;
  strokeRate?: number;
  avgHr?: number;
  maxHr?: number;
  /** Seconds rested after it, before the next interval. */
  restAfter?: number;
}

export interface TrainingHubSwimDetail {
  /** Metres, found from the lengths. Absent in open water. */
  poolLength?: number;
  /** The pool's own unit: a 25 yd pool is 22.86 m and is said in yards. */
  poolUnit?: "m" | "yd";
  lengths: TrainingHubSwimLength[];
  intervals: TrainingHubSwimInterval[];
  /** Seconds swimming, rests out. */
  swimSeconds?: number;
  /** Seconds resting at the wall. */
  restSeconds?: number;
  totalStrokes?: number;
  /** COROS's average SWOLF for the session. */
  avgSwolf?: number;
  /** Strokes a minute, COROS's average. */
  avgStrokeRate?: number;
  waterTemperatureC?: number;
}

/** One stroke's share of a swim, over the lengths swum in it. */
export interface SwimStyleTotals {
  style: SwimStyle;
  /** Metres. */
  meters: number;
  /** Seconds. */
  seconds: number;
  lengths: number;
  /** The lengths of it that carry a stroke count: what SWOLF and stroke figures are read over. */
  counted?: { lengths: number; meters: number; seconds: number; strokes: number };
}

/** The fastest stretch of one swim over a standard distance, freestyle without a rest. */
export interface SwimEffort {
  /** Metres: 100, 200, 400, 800 or 1 500. */
  distance: number;
  seconds: number;
}

/** What a swim's list row, trend and stroke mix are read from (`swimSummaryOf`). */
export interface SwimSummary {
  version: number;
  /** Metres. Absent in open water. */
  poolLength?: number;
  poolUnit?: "m" | "yd";
  lengths?: number;
  swimSeconds: number;
  restSeconds: number;
  /** Per stroke, in the order the app lists strokes; empty in open water. */
  byStyle: SwimStyleTotals[];
  best: SwimEffort[];
  waterTemperatureC?: number;
}

export interface TrainingHubScheduledExercise {
  name: string;
  sets?: number;
  reps?: number;
  weight?: number;
  targetType?: number;
  targetLabel?: string;
  /** COROS's key, when the step was not renamed: what Heracles Training Load reads a planned set against. */
  key?: string;
  /** COROS step type: 1 warm-up, 2 work, 3 cool-down, 4 rest. */
  corosExerciseType?: number;
  /** Rest after each set, in seconds, where the step states one. */
  restSec?: number;
  /** A timed step's length, in seconds. */
  holdSec?: number;
}

export interface TrainingHubSportType {
  sportType: number;
  sportName: string;
}

export interface TrainingHubUpcomingWorkout {
  happenDay: string;
  name: string;
  volume?: string;
  trainingLoad?: number;
  /** COROS's own estimate of the session's length (`estimatedTime`), in seconds. */
  durationSeconds?: number;
  /**
   * The session's distance in metres, where it states one — including a
   * structured session, whose `volume` reads as a set count instead.
   */
  distanceMeters?: number;
  /**
   * How the distance (and `volume`, when it is one) and the time are known,
   * off COROS's own steps (`corosProgramStated`): "≈" worked out, "+" only at
   * least. Absent where the program carries no steps to say.
   */
  distanceMark?: FigureMark;
  durationMark?: FigureMark;
  /** A figure hidden as mostly short (absent above): what it does state, which a sum counts and marks "+". */
  hiddenDistanceMeters?: number;
  hiddenDurationSeconds?: number;
  sportType?: number;
  sortNo?: number;
  /** The session's description (the program's `overview`), absent when it has none. */
  description?: string;
  /** The activity COROS recorded as this session done (the entity's `labelId`). */
  completedActivityId?: string;
  /** COROS's share of the session that activity covered (`completeRate`, 0–1). */
  corosCompleteRate?: number;
  exercises?: TrainingHubScheduledExercise[];
  /** Heracles Training Load's estimate, on a strength session only. */
  heraclesLoad?: HeraclesLoad;
}

export interface TrainingHubThresholdZone {
  index: number;
  hr?: number;
  pace?: number;
  ratio?: number;
}

export interface TrainingHubPersonalRecord {
  type: number;
  label: string;
  name?: string;
  distance?: number;
  duration?: number;
  avgPace?: number;
  happenDay?: string;
  activityId?: string;
  /** Raw COROS record `type` before alias resolution (used when deduping). */
  apiType?: number;
}

export interface TrainingHubPersonalRecordGroup {
  type: number;
  label: string;
  records: TrainingHubPersonalRecord[];
}

export interface TrainingHubSleepHrvReading {
  happenDay: string;
  avgSleepHrv?: number;
  sleepHrvBase?: number;
}

export interface TrainingHubSleepHrvSummary {
  happenDay?: string;
  avgSleepHrv?: number;
  sleepHrvBase?: number;
  remainWearDays?: number;
  recentReadings: TrainingHubSleepHrvReading[];
}

/** One clock window COROS dated, as it writes them on their own line. */
export interface TrainingHubSleepWindow {
  start?: string;
  end?: string;
  startDay?: string;
  endDay?: string;
}

export interface TrainingHubSleepRecord {
  happenDay: string;
  /**
   * What the record holds for its day.
   *
   *   * `main` — an overnight sleep, with naps folded in beside it.
   *   * `nap-only` — a day COROS reported naps for and no main sleep at all.
   *     It is still one of the day's records: the athlete slept, and a screen
   *     that drops it loses the day. Verified against the live feed, which
   *     answers such a day with `Naps Total` and its `Nap Window` lines and
   *     nothing else — no score, no stages, no main sleep window.
   *   * `nap` — a single nap as a record of its own, which only the JSON
   *     shapes produce. It is folded into its day and never listed as a day.
   */
  kind?: "main" | "nap" | "nap-only";
  completeness?: "complete" | "partial";
  partialReason?: string;
  /**
   * Minutes asleep in the **main sleep**, which is what the stage split and
   * the efficiency are a share of. The day's whole sleep — naps included — is
   * `totalSleepMinutes` in `electron/sleepMetrics.ts`; never add `napMinutes`
   * onto this field, or every percentage hanging off it drifts.
   */
  totalMinutes?: number;
  score?: number;
  deepMinutes?: number;
  lightMinutes?: number;
  remMinutes?: number;
  awakeMinutes?: number;
  deepPercent?: number;
  lightPercent?: number;
  remPercent?: number;
  awakePercent?: number;
  awakeCountOverFiveMinutes?: number;
  windowMinutes?: number;
  /** Every nap on the day, summed — COROS's own "Naps Total". */
  napMinutes?: number;
  /**
   * The clock of the **first** nap, kept because every stored night carries
   * these two and the pair reads the same as it always did. A day can hold
   * several naps, so `napWindows` is the one that answers "when".
   */
  napStart?: string;
  napEnd?: string;
  /** Each nap's own window, in the order COROS listed them. */
  napWindows?: TrainingHubSleepWindow[];
  avgHr?: number;
  /** The night's heart-rate range, folded in from the daily health feed. */
  minHr?: number;
  maxHr?: number;
  sleepStart?: string;
  sleepEnd?: string;
  /**
   * The calendar days the window's two ends fall on, as `yyyyMMdd`, when COROS
   * dated them. It writes `Main Sleep Window: 2026-09-08 00:40 - 2026-09-08
   * 06:00`, so a night that began before midnight says so outright instead of
   * leaving the clock times to be guessed at.
   */
  sleepStartDay?: string;
  sleepEndDay?: string;
}

/**
 * How the COROS MCP server stood when a payload was built.
 *
 * `"ready"` means the server answered, or could have — the payload's emptiness
 * is about the data, not the server. The other two are the server's fault and
 * need opposite things doing, which is why they are not one boolean:
 * `"disconnected"` is no COROS MCP server set up here (connect it), while
 * `"unreachable"` is one that *is* set up and did not answer (it is offline, or
 * its authorization has lapsed). Telling someone to connect a server sitting in
 * their own list is how the boolean read on every failed fetch.
 */
export type McpAvailability = "ready" | "disconnected" | "unreachable";

export interface TrainingHubSleepSummary {
  latest?: TrainingHubSleepRecord;
  records: TrainingHubSleepRecord[];
  mcpState: McpAvailability;
}

/**
 * One reading inside a night. `at` is the true instant; `clock` is what the
 * watch showed at the time, carried alongside because COROS sends its own UTC
 * offset per point and the machine reading this may sit in another timezone.
 */
export interface SleepSeriesPoint {
  /** The true instant, UTC. */
  at: number;
  /**
   * The same instant in the athlete's own timezone, expressed as if it were
   * UTC. Charts plot against this and the sleep window's bounds, which share
   * the frame — so a night reads the same on a machine in another timezone.
   */
  localAt: number;
  clock: string;
  value: number;
}

/** COROS's own verdict on a night's HRV — never recomputed from the points. */
export interface SleepHrvAssessment {
  happenDay: string;
  avg?: number;
  normalLow?: number;
  normalHigh?: number;
  baseline?: number;
  evaluation?: string;
}

/**
 * What happened across one night, sample by sample. Not sleep stages — COROS
 * sends none — but the two series it does send inside the sleep window.
 */
export interface SleepNightSeries {
  happenDay: string;
  hrv: SleepSeriesPoint[];
  stress: SleepSeriesPoint[];
  assessment?: SleepHrvAssessment;
  /** The sleep window the series were clipped to, as epoch ms. */
  windowStart?: number;
  windowEnd?: number;
  fetchedAt?: number;
  source: "cache" | "network";
  mcpState: McpAvailability;
  error?: string;
}

/**
 * A stage COROS recorded (`querySleepStages`, COROS MCP of 2026-12-17). The
 * four sleep stages, and the other states its docs name, kept as sent.
 */
export type SleepStageName = "awake" | "light" | "deep" | "rem" | "off" | "active" | "unclear";

export interface SleepStageInterval {
  stage: SleepStageName;
  /** The athlete's own wall clock, as epoch ms read as UTC (as `localAt`). */
  startLocal: number;
  endLocal: number;
  /** Entered by hand in COROS's app rather than recorded. */
  manual?: boolean;
}

export interface SleepStagePeriod {
  kind: "main" | "nap";
  startLocal: number;
  endLocal: number;
  intervals: SleepStageInterval[];
}

/** One wake-up day's stages, main sleep first. */
export interface SleepNightStages {
  happenDay: string;
  /** Empty when COROS has no stages for the day. */
  periods: SleepStagePeriod[];
  fetchedAt?: number;
  source: "cache" | "network";
  mcpState: McpAvailability;
  error?: string;
}

/**
 * Whether a snapshot cost a request. `"cache"` means it did not — the line the
 * screen shows says "cached" rather than "updated" on the strength of it.
 */
export type SleepHistorySource = "cache" | "network";

/**
 * Minutes a day spent in each of COROS's four stress levels: Relaxed 0–25,
 * Low 26–50, Medium 51–75, High 76–100. Measured time only — the watch reads
 * stress while the wearer is still, so the four rarely add up to a day.
 */
export interface StressLevelMinutes {
  relaxed: number;
  low: number;
  medium: number;
  high: number;
}

/**
 * One calendar day of Stress level and Heart rate, from COROS MCP's
 * `queryDailyHealthData` (its `stress` and `heartRate` segments; until
 * 2026-12-17 three tools of their own). Every figure is optional: each segment
 * is read on its own, and a day the watch was off the wrist has none of them.
 */
export interface StressHeartDay {
  /** "YYYYMMDD", the calendar day in the athlete's COROS timezone. */
  day: string;
  stressAvg?: number;
  levels?: StressLevelMinutes;
  /** The whole day's heart rate, sessions included. */
  avgHr?: number;
  minHr?: number;
  maxHr?: number;
  /** COROS's resting heart rate for the day (the web's `testRhr`, not `rhr`). */
  restingHr?: number;
}

export interface StressHeartSnapshot {
  /** Oldest first, from the first day COROS had anything to the latest. */
  days: StressHeartDay[];
  mcpState: McpAvailability;
  /** Epoch ms the newest of these rows came off COROS. */
  fetchedAt?: number;
  source: SleepHistorySource;
  /** Set when a fill was attempted and failed; the cache still stands. */
  error?: string;
}

/**
 * One day of COROS's stress series (`queryStressTimeSeries`), a reading every
 * five minutes. `slots[i]` is the reading at local minute `5 * i`, `null` where
 * COROS has none — a session, or the watch off the wrist.
 */
export interface StressDaySeries {
  day: string;
  slots: Array<number | null>;
}

/**
 * One day of COROS's heart rate through the day (`queryHeartRateTimeSeries`,
 * COROS MCP of 2026-12-17): a slot a minute from the day's local midnight, a
 * session's minutes at that minute's average workout heart rate.
 */
export interface HeartDaySeries {
  day: string;
  /** 1,440 one-minute slots, bpm; `null` where COROS has no reading. */
  minutes: Array<number | null>;
}

export interface HeartSeriesSnapshot {
  /** The days asked for that could be answered, oldest first. A day missing
   *  here failed to load; a day present with every slot `null` had no reading. */
  days: HeartDaySeries[];
  mcpState: McpAvailability;
  error?: string;
}

export interface StressSeriesSnapshot {
  /** The days asked for that could be answered, oldest first. A day missing
   *  here failed to load; a day present with every slot `null` had no reading. */
  days: StressDaySeries[];
  mcpState: McpAvailability;
  error?: string;
}

export interface SleepHistorySnapshot {
  /** Nights newest first, main sleeps only — naps are folded into their night. */
  records: TrainingHubSleepRecord[];
  /** Last night, by the rule in `src/training/sleepFreshness.ts`. */
  latest?: TrainingHubSleepRecord;
  mcpState: McpAvailability;
  /** Epoch ms the newest record in this snapshot was fetched from COROS. */
  fetchedAt?: number;
  source: SleepHistorySource;
  /** Set when a network fill was attempted and failed; the cache still stands. */
  error?: string;
}

export interface TrainingHubDailyHealthRecord {
  happenDay: string;
  steps?: number;
  calories?: number;
  /**
   * Heart rate through the night ("Sleep HR"), which arrives here and nowhere
   * else: the sleep feed sends no heart rate at all, and every other COROS
   * surface averages over the whole day. Dated by wake-up day, like the sleep
   * it belongs to.
   */
  sleepAvgHr?: number;
  sleepMinHr?: number;
  sleepMaxHr?: number;
  /** "Exercise: 1h 47min" — the day's active minutes as COROS counts them. */
  exerciseMinutes?: number;
  /** "Average Stress: 16" ("Stress: Avg 40" before 2026-12-17) — the day's average stress, 0–100. */
  stressAvg?: number;
  /**
   * "Sleep Summary: Total: 4h 58min | Deep: 40 min | Light: 3h 3min | REM: 59
   * min | Awake: 16 min" — the night's stages in whole minutes, which the sleep
   * feed only gives as rounded percentages. `sleepTotalMinutes` is the sleep
   * *period*, awake included, and describes the main sleep — except on a day
   * of naps only, where it is one nap of them (see `withDailyHealth`).
   */
  sleepTotalMinutes?: number;
  sleepDeepMinutes?: number;
  sleepLightMinutes?: number;
  sleepRemMinutes?: number;
  sleepAwakeMinutes?: number;
}

export interface TrainingHubDailyHealthSummary {
  latest?: TrainingHubDailyHealthRecord;
  records: TrainingHubDailyHealthRecord[];
  mcpState: McpAvailability;
}

export interface TrainingHubDashboard {
  racePredictor: TrainingHubRacePredictor;
  rhr?: number;
  recoveryPct?: number;
  recoveryState?: number;
  fullRecoveryHours?: number;
  fitnessMaxHr?: number;
  runningLevelHr?: number;
  lthrZones: TrainingHubThresholdZone[];
  /**
   * COROS's default pace zones (`ltspZoneDefault`), which its Running Fitness card
   * prints each ability's pace range from — not the athlete's own `ltspZone`.
   */
  ltspZonesDefault: TrainingHubThresholdZone[];
  personalRecords: TrainingHubPersonalRecordGroup[];
  sleepHrv?: TrainingHubSleepHrvSummary;
  sportDataCount?: number;
  raw?: Record<string, unknown>;
}

export type AppUpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "not-available"
  | "downloading"
  | "downloaded"
  /** Linux only: the package is being put in place while the app runs. */
  | "installing"
  | "error";

export interface AppUpdateSnapshot {
  supported: boolean;
  currentVersion: string;
  status: AppUpdateStatus;
  availableVersion?: string;
  downloadPercent?: number;
  releaseNotes?: string;
  error?: string;
  /**
   * An error the screen has words of its own for, in its language, with the
   * download page (`manualInstallUrl`) to send the athlete to: the update's
   * file is not where the release says, or no release is published to check
   * against. `error` stays the English for the logs.
   */
  errorKind?: "download-missing" | "no-release";
  /** macOS ad-hoc builds cannot self-install; the athlete installs from the site's download page. */
  installMethod?: "restart" | "manual";
  manualInstallUrl?: string;
  /** Linux .deb: installing asks for an administrator password (pkexec). */
  installNeedsPassword?: boolean;
  /**
   * Linux: why the last in-app install did not finish. The update stays
   * "downloaded", so Restart can be pressed again; "busy" is another program
   * holding dpkg's lock, and "failed" sends the athlete to the download page.
   */
  installFailure?: "cancelled" | "busy" | "failed";
  /** When false, the app does not check for updates automatically on startup. */
  autoCheck: boolean;
  /** When false, available updates are not downloaded until the user asks. */
  autoDownload: boolean;
}

export interface AppInfo {
  version: string;
  userDataPath: string;
}

// ----- Training Coach chatbot -----

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

/** Optional assistant attribution metadata stored with a message. */
export interface PersistedChatSource {
  snapshotIncluded: boolean;
  mcpEnabled: boolean;
  mcpUsed: boolean;
  mcpTools: string[];
  mcpError?: string;
}

/**
 * Marks a transcript entry as written by an analysis rather than by the athlete
 * or an interactive turn. A conversation can host up to five analyses, so the
 * marker carries the name: the UI renders `\u26a1 <name> \u00b7 <triggerLabel>` so the
 * athlete can tell which one spoke.
 *
 * **`automationId` is a stored JSON key, not a name anyone chose again.** This
 * marker is written into `chat_sessions` transcripts, and every entry an
 * athlete already has spells it that way. Renaming it would cost every
 * historical run its attribution — the chip would render nameless — for no
 * gain a person can see. Chat transcripts are the athlete's own record and
 * outlive any number of refactors on the side that writes into them.
 */
export interface ChatEntryAnalysisMarker {
  runId: string;
  /** The analysis id. Stored under its pre-rename key; see above. */
  automationId: string;
  /**
   * The attachment id, on entries written while attachments existed. Nothing
   * writes it any more — an analysis is its own place now — and it is optional
   * rather than deleted so that transcripts holding one still parse and still
   * render their chip.
   */
  bindingId?: string;
  name: string;
  triggerLabel: string;
}

export interface PersistedChatMessageEntry {
  kind: "message";
  role: ChatRole;
  content: string;
  source?: PersistedChatSource;
  /** Display-safe provider reasoning summary, never raw chain-of-thought. */
  reasoningSummary?: string;
  /**
   * Set when an analysis produced this entry. The synthetic user turn that
   * carries the playbook is stored with `role: "user"` and the same marker,
   * rendered as a chip rather than an athlete bubble.
   */
  automation?: ChatEntryAnalysisMarker;
  /**
   * What this answer cost and which model produced it, stored so the footer
   * survives a reload — a number the athlete can only see while the window
   * that streamed it stays open is not a number they can act on.
   *
   * Both are absent on every entry written before this existed and on any turn
   * whose provider reported nothing, so the footer is drawn only when they are
   * there rather than reading a missing count as zero.
   */
  usage?: ChatTokenUsage;
  model?: string;
}

/**
 * An analysis looked and had nothing to say (5.5). A silent run writes no
 * answer, so without this entry the athlete watching sees the live bubble
 * vanish mid-sentence and the conversation keeps no record that it ever ran —
 * which reads as a bug rather than as a verdict.
 *
 * `kind` and the `automation` field are stored discriminators; see
 * `ChatEntryAnalysisMarker` for why they keep their pre-rename spelling.
 */
export interface PersistedChatAnalysisSilentEntry {
  kind: "automationSilent";
  automation: ChatEntryAnalysisMarker;
  /** Epoch milliseconds. The chip shows when it looked. */
  at: number;
}

/** Why an analysis stopped part-way. Only sync stops one today. */
export type AnalysisStopReason = "sync";

/**
 * An analysis that stopped before answering, and why: sync brought changes to
 * this conversation from another device while it ran, so its answer would
 * have been about a transcript the athlete no longer has. Written where the
 * answer would have gone, on the conversation as sync left it.
 *
 * An anchor in the sense of docs/coach-plan-canvas.md Q3 — the marker names
 * the run, and the run log carries the rest — and a kind of its own rather than
 * a field on `automationSilent` (Q1). A reason this build does not know reads
 * as an entry it cannot parse, which is kept and not drawn.
 */
export interface PersistedChatAnalysisStoppedEntry {
  kind: "automationStopped";
  automation: ChatEntryAnalysisMarker;
  /** Epoch milliseconds: when it stopped. */
  at: number;
  reason: AnalysisStopReason;
}

/**
 * A turn of a conversation, as the window names it: its question's position
 * in the transcript the window holds and its words, and the question's `mid`
 * where the window has one. The main process checks them against the row
 * before it changes anything (`chatTurnService.ts`).
 */
export interface TurnRef {
  index: number;
  content: string;
  mid?: string;
}

/** Something a turn made that lives in a table of its own: a plan, a workout, a proposed change. */
export interface TurnCreation {
  kind: "plan" | "workout" | "changes";
  name: string;
  /** Whether it can be deleted with the turn. */
  deletable: boolean;
  /** Why it cannot: saved to COROS, or versions of it in other turns. */
  keptBecause?: "saved" | "versions";
}

/** What deleting a turn would touch, for the question the window asks first. */
export interface TurnDescription {
  creations: TurnCreation[];
  /** The conversation's summary speaks for this turn. */
  summarised: boolean;
  /** The model a rewritten summary would run on. */
  summaryModel?: string;
}

export interface DeleteTurnOptions {
  /** Delete what the turn made too, where it can be; otherwise its cards stay. */
  deleteCreations: boolean;
  /** Write the summary again without the turn, now. */
  rewriteSummary: boolean;
}

export interface HideTurnOptions {
  /** Out of what Coach reads, or back in. */
  hidden: boolean;
  /** Write the summary again now, with the turn left out or put back. */
  rewriteSummary: boolean;
}

/** A conversation after one of its turns changed. */
export interface TurnChange {
  entries: PersistedChatEntry[];
  /** The question mids of its turns hidden from Coach, as they now stand. */
  hidden: string[];
  /** How the summary rewrite went, when one was asked for. */
  summary?: "rewritten" | "failed";
  summaryError?: string;
}

/**
 * How a `chat:saveSession` call describes what it is based on (5.6b). Lives
 * here rather than beside the store because the renderer declares the same
 * call and must not import a main-process module to do it.
 */
export interface SaveChatSessionOptions {
  /**
   * How many of the stored entries the caller's array accounts for. Anything
   * the row holds beyond that arrived from somewhere else — in practice a coach
   * analysis writing from the main process while the window held a copy from
   * before the run — and is kept instead of being overwritten.
   *
   * Omitting it replaces the row outright, which is what the runner wants: it
   * re-read the transcript itself a moment earlier, with nothing awaited in
   * between.
   */
  knownEntryCount?: number;
  /**
   * The `mid` of every entry in the caller's array that it read from the row.
   * Where given, these, not a position, say which stored entries the caller
   * accounts for: a sync pull files the other machine's entries inside the
   * row, so a count covers whichever entries now sit at its positions.
   */
  knownIds?: string[];
}

export interface CoachInputChoice {
  id: string;
  label: string;
  description?: string;
  /** Text sent back to Coach when the athlete selects this choice. */
  response: string;
}

export interface CoachInputPrompt {
  promptId: string;
  question: string;
  choices: CoachInputChoice[];
  allowCustom: boolean;
  /** Athlete response retained as model context without a separate chat bubble. */
  answer?: string;
  selectedChoiceId?: string;
  answeredAt?: number;
}

export type ChatProvider =
  | "chatgpt"
  | "claude-api"
  | "claude-code"
  | "openrouter"
  | "local";

export type ClaudeCodeConnectionState =
  | "not-installed"
  | "sign-in-required"
  | "connecting"
  | "connected"
  | "connection-failed"
  | "usage-limit-reached";

export interface ClaudeCodeConfig {
  /** Optional user-selected path. Heracles Records never reads Claude credential files. */
  executablePath?: string;
  /** Model alias (e.g. "opus", "sonnet", "haiku") or full id. Empty = account default. */
  model?: string;
  /** Reasoning effort. The Agent SDK downgrades levels a model cannot serve. */
  effort: AnthropicEffort;
  /** Last observed CLI default model, cached so the picker can name it. */
  defaultModel?: string;
  /** Cached account model list, so the picker does not probe on every render. */
  availableModels?: ModelCatalogEntry[];
  /** When that list was last read from the CLI; a list older than a day is read again. */
  availableModelsAt?: string;
  /**
   * Which CLI the list came from, as `<path>@<version>`. A list from another
   * install or an older version is read again at once: an upgrade is exactly
   * when the models change.
   */
  availableModelsFrom?: string;
  lastConnectionStatus?: ClaudeCodeConnectionState;
  lastCheckedAt?: string;
}

export interface ClaudeCodeStatus {
  state: ClaudeCodeConnectionState;
  installed: boolean;
  authenticated: boolean;
  executablePath?: string;
  version?: string;
  /**
   * The latest Claude Code release, set only when it is newer than `version`.
   * Read for Coach settings alone (`chat:getClaudeCodeStatus`), never on a turn.
   */
  newerVersion?: string;
  authMethod?: string;
  subscriptionType?: string;
  /** Model Claude Code picks when none is requested, as reported by the CLI. */
  defaultModel?: string;
  /** Models this account can use, named with the versions the CLI reports. */
  availableModels?: ModelCatalogEntry[];
  /** Signed-in Claude account, read live from the CLI and never persisted. */
  email?: string;
  /** Organisation the account belongs to, when Claude reports one. */
  orgName?: string;
  checkedAt: string;
  message: string;
}

/** One rate-limit window of a subscription: how much of it is spent, and when it starts over. */
export interface ProviderUsageWindow {
  /** 0–100; `null` when the provider names the window but states no figure. */
  usedPercent: number | null;
  /** ISO time the window resets, when stated. */
  resetsAt: string | null;
}

/**
 * A Claude subscription's limits, as Claude Code's `/usage` reads them
 * (`providerUsage.ts`). Coach on Claude Code draws on the same plan as
 * claude.ai and the terminal, which is what `breakdown` shows.
 */
export interface ClaudeSubscriptionUsage {
  provider: "claude-code";
  /** `pro`, `max`, `team`, `enterprise`; `null` for a login with no plan. */
  plan: string | null;
  /** False when plan limits do not apply (an API key behind the CLI). */
  limitsApply: boolean;
  /** The rolling five-hour session. */
  session: ProviderUsageWindow | null;
  /** The week, every model together. */
  week: ProviderUsageWindow | null;
  /** A week of its own for one model family (Opus, Sonnet, or as the server names it). */
  weekByModel: { label: string; window: ProviderUsageWindow }[];
  /** Where the week went, by surface (Claude Code, Chats…); empty when not reported. */
  breakdown: { label: string; percent: number }[];
  /** Pay-as-you-go past the plan; `null` when not reported. */
  extra: {
    enabled: boolean;
    usedPercent: number | null;
    used: { amount: number; currency: string } | null;
    limit: { amount: number; currency: string } | null;
  } | null;
  readAt: string;
}

/**
 * ChatGPT's Codex limits (`/backend-api/wham/usage`, what Codex's `/status`
 * reads). A window is named by its length, because the plans differ: Plus has
 * five hours and a week, Free one window of thirty days.
 */
export interface ChatGptUsage {
  provider: "chatgpt";
  /** `free`, `plus`, `pro`, `team`…, as ChatGPT names it. */
  plan: string | null;
  limitReached: boolean;
  windows: (ProviderUsageWindow & { seconds: number | null })[];
  /** Limits beside the main ones (a model or feature metered apart). */
  additional: { label: string; windows: (ProviderUsageWindow & { seconds: number | null })[] }[];
  credits: { unlimited: boolean; balance: string | null } | null;
  readAt: string;
}

export type ProviderUsage = ClaudeSubscriptionUsage | ChatGptUsage;

/** The providers whose plan limits can be read. */
export type UsageProvider = ProviderUsage["provider"];

/** A failure is a reason, worded by the renderer; `detail` is the provider's own, for the tooltip. */
export type ProviderUsageResult =
  | { ok: true; usage: ProviderUsage }
  | { ok: false; reason: "signed-out" | "failed"; detail?: string };

export interface ClaudeCodeConnectionTest {
  ok: boolean;
  status: ClaudeCodeStatus;
  message: string;
}

/** Pending `claude auth login` waiting for the code from the callback page. */
export interface ClaudeCodeLoginStart {
  url: string;
}

/**
 * Reasoning effort, shared by both Claude paths: forwarded as
 * output_config.effort on the Messages API, and as the Agent SDK's `effort`
 * option for the subscription path.
 */
export type AnthropicEffort = "low" | "medium" | "high" | "xhigh" | "max";

/** Provider-defined values, kept open so new ChatGPT levels need no app update. */
export interface ModelReasoningConfig {
  efforts: Array<{ value: string; description?: string }>;
  defaultEffort?: string;
}

/**
 * One model a provider offers, as its own list states it. A picker row, and
 * — for the Messages API — what a request to it may carry.
 *
 * Every capability is optional because only some providers say: an absent
 * field is "not stated", never "no". `efforts` is the exception worth
 * reading twice: absent means every level is offered, `[]` means the model
 * takes none.
 */
export interface ModelCatalogEntry {
  value: string;
  label: string;
  /** Qualifier shown only in an open menu, never on the closed pill. */
  detail?: string;
  /** Claude's model-reported subset of its API effort enum. */
  efforts?: AnthropicEffort[];
  /** ChatGPT's open-ended model config, including its descriptions and default. */
  reasoning?: ModelReasoningConfig;
  /** Accepts `thinking: { type: "adaptive" }` (Messages API). */
  adaptiveThinking?: boolean;
  /** The model's own ceiling for `max_tokens` (Messages API). */
  maxOutputTokens?: number;
  /**
   * The model a declined turn is retried on server-side, picked from the
   * model's own `allowed_fallback_models`; `""` when it has none.
   */
  fallbackModel?: string;
}

/** A provider's model list as last read from it (`modelCatalog.ts`). */
export interface ModelCatalog {
  models: ModelCatalogEntry[];
  fetchedAt: string;
}

/** Providers whose list lives in `ChatSettings.modelCatalogs`; Claude Code keeps its own. */
export type CatalogProvider = "claude-api" | "openrouter" | "chatgpt";

export interface ModelCatalogRefresh {
  settings: ChatSettings;
  /** Present when Claude Code's list was read again, so its status can be replaced whole. */
  claudeStatus?: ClaudeCodeStatus;
  /** Why a provider's list could not be read, by provider; absent providers were fine or skipped. */
  errors: Partial<Record<ChatProvider, string>>;
}

/** Direct Claude access with the athlete's own Anthropic API key. */
export interface AnthropicApiConfig {
  /** Messages API model id, e.g. claude-opus-5. */
  model: string;
  effort: AnthropicEffort;
  /** True when an encrypted key is stored; key material is never returned. */
  hasApiKey: boolean;
  /** Only read when saving or testing settings; never returned by get. */
  apiKey?: string;
  /** Set true when saving to remove any stored key. */
  clearApiKey?: boolean;
}

export interface AnthropicApiConnectionTest {
  ok: boolean;
  message: string;
  /** Model id the key was verified against. */
  model?: string;
}

export interface LocalChatConfig {
  /** OpenAI-compatible API base URL, normalized to end in /v1. */
  baseUrl: string;
  /** Model id as listed by the local server, e.g. llama3.2 or qwen3:8b. */
  model: string;
  /** True when an encrypted API key is stored; token material is never returned. */
  hasApiKey: boolean;
  /** Optional token used only when saving/testing settings; never returned by get. */
  apiKey?: string;
  /** Set true when saving to remove any stored local API key. */
  clearApiKey?: boolean;
  /** Attach COROS MCP tools when the local endpoint accepts OpenAI-style tools. */
  toolsEnabled: boolean;
}

export interface ChatGptConfig {
  /** Optional model id. Empty uses the best model available to the account. */
  model?: string;
  /** Empty or absent lets the selected model use its own reasoning default. */
  effort?: string;
}

export interface OpenRouterConfig {
  /** OpenRouter model slug, such as openrouter/auto or anthropic/claude-sonnet-4. */
  model: string;
  /** True when an encrypted API key is stored; token material is never returned. */
  hasApiKey: boolean;
  /** Optional token used only when saving/testing settings; never returned by get. */
  apiKey?: string;
  /** Set true when saving to remove the stored OpenRouter API key. */
  clearApiKey?: boolean;
}

export interface OpenRouterModelOption {
  id: string;
  name: string;
}

export interface OpenRouterConnectionTest {
  ok: boolean;
  message: string;
  models: OpenRouterModelOption[];
  /** Masked label returned by OpenRouter; never contains the full key. */
  keyLabel?: string;
}

/**
 * The answer a run gives when it looked and found nothing worth saying. A
 * control token, not prose: it decides `silent` vs `success`, and the athlete
 * must never read it. Lives here rather than beside the runner because the
 * renderer needs it too — a run streaming live has to hold it back.
 */
export const NOTHING_TO_REPORT = "NOTHING_TO_REPORT";

/** Hard cap on custom coach instructions so a pasted document cannot crowd out the coach prompt. */
export const MAX_CUSTOM_COACH_INSTRUCTIONS = 4000;

/**
 * The rolling-summary window, shared by the interactive chat and by analysis
 * runs. One pair of numbers rather than two: the summary lives on the
 * conversation, so a chat and a coach talking in the same thread that disagreed
 * about where the tail starts would roll each other's work forward.
 *
 * Bounds and defaults live in `chatContextCompaction.ts`.
 */
export interface CompactContextSettings {
  /**
   * Whether long transcripts are compacted before they are sent. Off means a
   * conversation is always sent in full — the record is identical either way,
   * this only ever trims the context window.
   */
  enabled: boolean;
  /**
   * The entry window: how far past the summary a transcript may run before it
   * is rolled, and how many recent entries survive a roll. A ceiling now, not
   * the knob — `detail` is what the athlete chooses, and Settings no longer
   * shows these two.
   */
  limit: number;
  keep: number;
  /** How much reaches the model as written (`CONTEXT_BUDGETS`). Absent is `balanced`. */
  detail?: ContextDetail;
  /** The model that condenses and summarises. Absent is `auto`. */
  model?: CompactModelChoice;
}

/** See `CONTEXT_BUDGETS` in `chatContextCompaction.ts`. */
export type ContextDetail = "lean" | "balanced" | "full";

/**
 * Which model makes the digests and the rolling summary.
 *
 * `auto` is the smallest model the conversation's own AI lists
 * (`compressionModelFor`), falling back to the conversation's model;
 * `conversation` is always the conversation's model; `fixed` names one, and
 * every conversation is compressed with it whatever AI it answers with.
 */
export type CompactModelChoice =
  | { kind: "auto" }
  | { kind: "conversation" }
  | { kind: "fixed"; provider: ChatProvider; model: string };

export interface ChatSettings {
  provider: ChatProvider;
  chatgpt: ChatGptConfig;
  anthropic: AnthropicApiConfig;
  claudeCode: ClaudeCodeConfig;
  openRouter: OpenRouterConfig;
  local: LocalChatConfig;
  /**
   * Each provider's model list as last read from it. Written only by the main
   * process (`refreshModelCatalogs`); a save from the renderer never carries
   * it back, so a stale copy in a window cannot overwrite a fresher list.
   */
  modelCatalogs?: Partial<Record<CatalogProvider, ModelCatalog>>;
  sidebarOpen?: boolean;
  /** When true, show activity/fitness/HR chart cards in the transcript. Default false. */
  visualizationsEnabled?: boolean;
  /** Free-form athlete preferences appended to the coach system prompt. */
  customInstructions?: string;
  /** The rolling-summary window for chat and analyses alike. */
  compactContext: CompactContextSettings;
  /**
   * Whether Coach may attach a workout card it was not asked for, when it
   * recommends a specific session (P1.9, D4). `auto` is on for the Claude
   * providers, whose prompt cache makes the extra tool rounds cheap, and off
   * for the rest.
   */
  inlineSuggestions?: InlineSuggestionsMode;
  /** How Coach sounds (`coachStyles.ts`); tone only, never the facts or a card. */
  coachStyle?: CoachStyle;
}

export type InlineSuggestionsMode = "auto" | "on" | "off";

export type { CoachStyle } from "./coachStyles";

/**
 * What a compaction pass decided, as the renderer sees it.
 *
 * `tailStart` indexes the entry array the renderer handed over, so it can build
 * the wire transcript from the same array it already holds rather than trusting
 * the main process to have the athlete's in-flight turn.
 */
export interface ChatContextCompaction {
  /** Prepended to the tail as a labelled user turn, when there is one. */
  summary?: string;
  /**
   * The condensed layer, as it goes on the wire between the summary and the
   * tail: the athlete's words as written, each coach answer as its digest.
   */
  middle?: ChatMessage[];
  /** Where the verbatim tail begins in the entries that were sent. */
  tailStart: number;
  /** Entries the stored summary now accounts for. */
  through: number;
  /** Whether this call ran a summariser turn. */
  rolled: boolean;
  /** A roll ran and produced nothing; the untrimmed tail is what to send. */
  failed: boolean;
  /**
   * Why it produced nothing, when the roll knew. Shown for the athlete's own
   * "Compact context" and ignored by the automatic pass, which tries again on
   * the next turn.
   */
  failureReason?: string;
  /** How many entries the tail holds, for the "compacted N turns" notice. */
  tailLength: number;
  /** Total entries considered, so a caller can say what was compressed. */
  entryCount: number;
}

/**
 * What compaction has actually done to a conversation, for the dev-build
 * inspector.
 *
 * Read-only by construction: it plans but never rolls, so opening it costs no
 * model call. A debug view that spends tokens to show you what you are spending
 * is a trap, and one that silently advances the stored summary would change the
 * thing it claims to be reporting.
 *
 * `pending` is therefore what makes this honest rather than merely informative:
 * when a roll is due, these are the turns the *next* message folds into the
 * summary, and until then they are still going over in full.
 */
export interface ChatContextInspection {
  /** The stored rolling summary, if there is one. */
  summary?: string;
  /** Entries at the head the stored summary accounts for. */
  through: number;
  /** The window in force, after normalisation. */
  window: { limit: number; keep: number };
  /** Whether the automatic per-turn pass is switched on. */
  enabled: boolean;
  /** Entries in the transcript inspected. */
  entryCount: number;
  /** Where the verbatim tail begins in that transcript. */
  tailStart: number;
  /** Turns the next message would fold into the summary before sending. */
  pending: ChatMessage[];
  /** Turns sent condensed, each answer as its digest where one has been made. */
  middle?: ChatMessage[];
  /** Turns sent verbatim. */
  tail: ChatMessage[];
  /**
   * Characters across the summary turn, `pending`, `middle` and `tail` — what this turn
   * costs if the roll has not happened yet, which is the number worth seeing.
   */
  characterCount: number;
}

export interface ChatSessionSummary {
  id: string;
  provider: ChatProvider;
  title: string;
  preview: string;
  updatedAt: string;
  createdAt: string;
  messageCount: number;
  /** ISO timestamp the conversation was pinned, or null when unpinned. */
  pinnedAt: string | null;
  /**
   * What in the conversation waits on the athlete (Coach Workbench review,
   * R3): questions Coach asked and nobody answered, calendar changes still to
   * decide, briefs that have not become a plan. Derived on every read; never
   * stored, so nothing about it travels.
   */
  waiting?: { questions: number; decisions: number; briefs: number };
}

/**
 * What one turn cost, summed across its tool rounds — a tool-using answer is
 * several provider calls and the athlete pays for all of them.
 *
 * Both counts are whole tokens as the provider reported them. A provider that
 * reports nothing leaves this undefined rather than zero: "this run cost
 * nothing" and "nobody told us what this run cost" are different facts, and a
 * budget that treats the second as the first undercounts silently.
 */
export interface ChatTokenUsage {
  /** Every input token, cached or not. */
  inputTokens: number;
  outputTokens: number;
  /**
   * The parts of `inputTokens` read from and written to the provider's prompt
   * cache. Absent when the provider said nothing about a cache, which counts
   * the input in full. `countedTokens` (`tokenUsage.ts`) is what a turn adds up to.
   */
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

/**
 * What a turn may reach for. `read-only` is decision 3's analysis set; `none`
 * is for a turn that works on text it was handed and has no business calling
 * anything — the rolling summariser of 5.7, where a tool round-trip would be
 * both slower and a chance to wander off the one job it has.
 */
export type ChatToolPolicy = "interactive" | "read-only" | "none";

/**
 * A trigger is what turns an analysis into an *auto* analysis.
 *
 * It lives on the analysis, and so does everything else — because an analysis
 * lives in exactly one conversation. Two earlier shapes put it elsewhere: on a
 * reusable definition that declared a cadence before it had anywhere to speak,
 * and then on an *attachment* joining one definition to several conversations.
 * Both are gone. An athlete writing "tell me when my ramp is steep" is writing
 * it about one conversation's history, and the indirection bought reuse nobody
 * asked for at the price of two objects, two screens and two ways for them to
 * disagree.
 */
export type AnalysisTriggerKind =
  | "schedule"
  | "activity"
  | "threshold"
  | "manual";

export type AnalysisTrigger =
  | {
      kind: "schedule";
      cadence: "daily" | "weekly";
      /** 0=Sunday..6=Saturday; weekly only. */
      dayOfWeek?: number;
      /** Local wall-clock "HH:mm". */
      timeOfDay: string;
    }
  | {
      kind: "activity";
      /** COROS sport type ids; empty means every sport. */
      sportTypes: number[];
      minDurationSec?: number;
      minDistanceM?: number;
      /**
       * Analyse every matching activity that appeared since the last analysis,
       * one run each in chronological order. Off (the default) analyses only
       * the most recent match.
       */
      multiActivity?: boolean;
    }
  | {
      kind: "threshold";
      metric:
        | "acuteChronicRamp"
        | "restingHrDrift"
        | "planAdherence"
        | "sleepDebt";
      value: number;
    }
  | { kind: "manual" };

export type AnalysisThresholdMetric = Extract<
  AnalysisTrigger,
  { kind: "threshold" }
>["metric"];

/** The guard rails around an automatic trigger. */
export interface AnalysisConditions {
  /** Minimum gap between two runs of the same analysis. */
  cooldownMin: number;
  /** Per analysis, per local day. */
  maxRunsPerDay: number;
  /** Local "HH:mm" range where runs are deferred, not dropped. */
  quietHours?: { start: string; end: string };
}

/**
 * Lives here, not beside the store, because the trigger editor is a renderer
 * screen: creating an analysis is where a person picks a cadence, and the form
 * has to show what it will get if they touch nothing. A renderer must not
 * import a main-process module to learn that.
 */
export const DEFAULT_ANALYSIS_CONDITIONS: AnalysisConditions = {
  cooldownMin: 120,
  maxRunsPerDay: 3
};

/**
 * Section 7, decided. A Claude analysis with no effort of its own runs at `low`,
 * whatever its trigger and whatever the interactive chat is set to. ChatGPT
 * instead follows the reasoning default reported by the selected account model.
 *
 * Two reasons this is a flat default rather than a trigger-kind carve-out:
 *
 * 1. **The editor already promises it.** `EffortSwitch` renders
 *    `runtime.effort ?? "low"`, so an analysis saved without touching that
 *    control showed `low` and then ran at the chat's effort.
 * 2. **Effort is cost, not capability.** Provider and model still inherit from
 *    chat settings — those are the coach the athlete chose. How hard it thinks
 *    on a run nobody is watching is a different question, and a preset that
 *    wants more says so out loud.
 *
 * Lives here rather than beside the runner because the renderer shows the
 * resolved value, and must not import a main-process module to learn it.
 */
export const ANALYSIS_DEFAULT_EFFORT: AnthropicEffort = "low";

export interface AnalysisRuntime {
  /** Defaults to the interactive chat provider when unset. */
  provider?: ChatProvider;
  model?: string;
  /** Validated against the selected provider/model before sending. */
  effort?: string;
}

/**
 * One analysis, in one conversation.
 *
 * `trigger === null` is a manual analysis: it sits in the conversation and
 * runs when the athlete presses Run now. Anything else makes it automatic, and
 * "auto analysis" means exactly that and nothing more.
 */
export interface CoachAnalysis {
  id: string;
  /**
   * The conversation it belongs to, and the only one. An analysis is created
   * inside a conversation and cannot be moved; deleting the conversation
   * deletes it.
   */
  sessionId: string;
  name: string;
  playbook: string;
  enabled: boolean;
  presetId?: string;
  runtime: AnalysisRuntime;
  /** null = manual only. Present = an auto analysis. */
  trigger: AnalysisTrigger | null;
  /** Meaningless without a trigger; kept at its defaults until one is set. */
  conditions: AnalysisConditions;
  /**
   * The trigger stays on this machine: not published to the sync vault, not
   * written into a backup. The analysis itself still travels, so the other
   * machine shows it in this conversation — as a manual one, because the
   * schedule that fires it belongs to this desk.
   *
   * Stored apart rather than filtered on the way out. `syncPolicy` classifies
   * whole tables, the oplog carries whole rows (`SELECT *`), and a merge is an
   * `INSERT OR REPLACE` — so a column dropped from a payload comes back as
   * NULL on the other side rather than as "unchanged". A device-only trigger
   * therefore lives in `coach_analysis_local_triggers`, which is `device` tier
   * and has no way out of this machine at all.
   */
  deviceOnly: boolean;
  /** Run order within the conversation: they execute in turn (2.3). */
  sortOrder: number;
  lastRunAt?: string;
  nextRunAt?: string;
  /**
   * `start_time` (epoch seconds) of the newest activity this analysis has
   * already looked at. Absent means it never has, and the creation time
   * (`createdAt`) becomes the floor instead.
   */
  lastActivityAt?: number;
  /**
   * Section 10's backoff. A `failed` run deliberately leaves `lastRunAt` and
   * the watermark where they were, so without this a dead provider is
   * re-offered the same activity on every 15-minute poll for as long as it
   * stays dead.
   *
   * `backoffUntil` is the wall clock it is held off until; absent means it is
   * not. `backoffLevel` counts consecutive failures and picks the step (5m,
   * 15m, 60m); 0 or absent means healthy.
   */
  backoffUntil?: string;
  backoffLevel?: number;
  /**
   * 3.3's transition state: whether this analysis's threshold condition held
   * the last time the scheduler looked. **Absent means never evaluated**,
   * which is the state that matters most — an analysis written today must not
   * fire on a condition that has been true all week, so its first look records
   * the answer and says nothing.
   */
  thresholdFiring?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Create payload; the store assigns id, order, clocks and timestamps. */
export interface CoachAnalysisInput {
  sessionId: string;
  name: string;
  playbook: string;
  enabled?: boolean;
  presetId?: string;
  runtime?: AnalysisRuntime;
  /** Omitted or null creates a manual analysis. */
  trigger?: AnalysisTrigger | null;
  /** Merged over the defaults; `quietHours: null` is how a window is cleared. */
  conditions?: Partial<Omit<AnalysisConditions, "quietHours">> & {
    quietHours?: AnalysisConditions["quietHours"] | null;
  };
  deviceOnly?: boolean;
}

/**
 * Edit payload. Every field is optional and an omitted one is unchanged;
 * `trigger: null` is how an auto analysis is turned back into a manual one.
 * `sessionId` is absent on purpose — an analysis cannot change conversation.
 */
export type CoachAnalysisPatch = Partial<Omit<CoachAnalysisInput, "sessionId">>;

/** Why a create was refused, so the UI can explain rather than just fail. */
export type CoachAnalysisErrorCode =
  | "ANALYSIS_SESSION_REQUIRED"
  | "ANALYSIS_LIMIT_REACHED"
  | "ANALYSIS_NOT_FOUND";

/**
 * Refusals are expected — the per-conversation cap, mostly — and the UI has to
 * explain each one. An Error crossing IPC loses its `code`, so create answers
 * with a result instead of throwing.
 */
export type CoachAnalysisCreateResult =
  | { ok: true; analysis: CoachAnalysis }
  | { ok: false; code: CoachAnalysisErrorCode; message: string };

export type CoachAnalysisRunStatus =
  | "running"
  | "success"
  | "silent"
  | "skipped"
  | "failed"
  | "cancelled";

export interface CoachAnalysisRun {
  id: string;
  analysisId: string;
  status: CoachAnalysisRunStatus;
  triggerKind: AnalysisTriggerKind;
  triggerPayload?: Record<string, unknown>;
  /** Conversation actually written into. */
  sessionId?: string;
  /** The opening line, kept for the run-log row. */
  summary?: string;
  model?: string;
  effort?: string;
  /** What this run cost, when the provider said (13). */
  inputTokens?: number;
  outputTokens?: number;
  /** The part of `inputTokens` read from the prompt cache. */
  cacheReadTokens?: number;
  error?: string;
  /**
   * disabled | missing-session | cooldown | quiet-hours | no-auth | offline |
   * budget | stale-slot | no-activity | two-factor-required | backoff | burst
   */
  skipReason?: string;
  /** Set once the unread badge is cleared. */
  seenAt?: string;
  startedAt: string;
  finishedAt?: string;
}

/** Run-log query, mirrored by the renderer so it never imports the db layer. */
export interface CoachAnalysisRunQuery {
  analysisId?: string;
  sessionId?: string;
  /** Inclusive lower bound on `startedAt`, ISO. */
  since?: string;
  statuses?: CoachAnalysisRunStatus[];
  /** Only runs the athlete has not looked at yet (`seen_at IS NULL`). */
  unseenOnly?: boolean;
  limit?: number;
}

/**
 * An analysis that changed, on the wire.
 *
 * Every surface that renders one — the row in the conversation header, the
 * detail screen — has to follow an edit made somewhere else, and none of them
 * asked. `analysis` is null when it was deleted, which is the one change a
 * surface cannot re-read for itself.
 */
export interface CoachAnalysisUpdate {
  analysisId: string;
  sessionId: string;
  analysis: CoachAnalysis | null;
}

/**
 * An analysis step being worked on before its run row exists — the lease,
 * COROS, a summary roll — and its end. The conversation list reads it so a
 * row says Coach is answering from the start rather than seconds in.
 */
export interface CoachAnalysisPreparing {
  analysisId: string;
  sessionId: string;
  preparing: boolean;
}

/**
 * What the conversation list has to say about one conversation (9.3). An auto
 * run changes the transcript and so bumps the row to the top; without this the
 * row reorders for no visible reason.
 */
export interface CoachAnalysisSessionAttention {
  sessionId: string;
  /** A live analysis writes here, whether or not it ever has. */
  attached: boolean;
  /**
   * A live analysis here fires on its own (a schedule, an activity, a
   * threshold). What the conversation list marks: a manual one runs only when
   * asked, from this conversation, so a mark on its row announced nothing.
   */
  scheduled: boolean;
  /** Runs that landed in it and have not been looked at yet. */
  unread: number;
}

/**
 * Section 10: why every analysis is held, and since when.
 *
 * One flag for the whole feature rather than a column per analysis, because
 * the cause is one thing the athlete has to fix once — COROS is asking for a
 * login code, and no amount of retrying anywhere will answer it. Persisted, so
 * a restart does not quietly resume a paused world.
 */
export interface CoachAnalysisPause {
  /**
   * `two-factor-required` — COROS wants a login code and no analysis can
   * supply one. `budget` — this month's token spend reached the athlete's
   * ceiling. Both are one fact about the whole feature that the athlete fixes
   * once, which is why they share one flag.
   */
  reason: "two-factor-required" | "budget";
  since: string;
  /** The run that tripped it, so the banner can point at something real. */
  runId?: string;
}

/**
 * Guard rail 3's answer for one provider. The reason is prose, not a code: it
 * lands on the skipped run and in the banner, and both are read by a person.
 */
export interface ProviderAuthVerdict {
  ok: boolean;
  reason?: string;
}

/** 13: what the athlete has spent this month, and their ceiling. */
export interface CoachAnalysisSpend {
  monthStart: string;
  inputTokens: number;
  outputTokens: number;
  /** The part of `inputTokens` read from the prompt cache. */
  cacheReadTokens: number;
  /** What the budget is held to: `countedTokens` of the three above. */
  countedTokens: number;
  /** Null when no ceiling is set, which is the default. */
  budget: number | null;
  /**
   * Runs that reported a cost, out of those that reached a provider. When
   * these differ the total is short of the truth, and a budget that did not
   * say so would read as comfortably under when nobody knows.
   */
  countedRuns: number;
  providerRuns: number;
}

/** One analysis plus what it last did, for the conversation's list. */
export interface CoachAnalysisSummary {
  analysis: CoachAnalysis;
  lastRun?: CoachAnalysisRun;
}

export interface LocalChatConnectionTest {
  ok: boolean;
  message: string;
  normalizedBaseUrl?: string;
  models?: string[];
}

export type LocalChatServerKind = "ollama" | "lmstudio";

export interface LocalChatServerCandidate {
  kind: LocalChatServerKind;
  label: string;
  baseUrl: string;
  ok: boolean;
  models: string[];
  message?: string;
}

export interface LocalChatDiscovery {
  servers: LocalChatServerCandidate[];
}

/** Sign-in state surfaced to the renderer; never includes token material. */
export interface ChatAuthStatus {
  signedIn: boolean;
  /** From the id_token, for display in the header when signed in. */
  email?: string;
  /** The account's name, from the id_token, where it carries one. */
  name?: string;
  /** The ChatGPT plan ("plus", "pro", "team"…), from the id_token's auth claim. */
  plan?: string;
  /** Access-token expiry (unix seconds), for debugging/telemetry only. */
  expiresAt?: number;
}

/**
 * OAuth token blob persisted encrypted via safeStorage. Mirrors the Codex
 * "Sign in with ChatGPT" token set. Kept in the main process only.
 */
export interface StoredChatToken {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  /** ChatGPT account id from the id_token's OpenAI auth claim. */
  account_id?: string;
  email?: string;
  /** Unix seconds: now + expires_in at the time of issue/refresh. */
  expires_at: number;
  token_type: string;
}

// ----- COROS MCP (Model Context Protocol) connection -----

export interface CorosMcpTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

/** An account region with its own COROS MCP deployment. */
export type CorosMcpRegion = "us" | "eu" | "cn";

/** The COROS account the Training Hub session is signed in with. */
export interface CorosMcpAccount {
  /** Remembered login email, filled in on COROS's sign-in page. */
  email?: string;
  /** The session's region, which picks the built-in server's endpoint. */
  region?: CorosMcpRegion;
  /** The account signed in, which the authorization must belong to. */
  userId?: string;
}

export interface CorosMcpStatus {
  /** A live MCP client session is open. */
  connected: boolean;
  /** OAuth tokens are stored (can reconnect without a browser). */
  authorized: boolean;
  /** Tools discovered from the server. */
  tools: CorosMcpTool[];
  /** Signing in to COROS goes on to COROS's page for this server. */
  asksAfterSignIn?: boolean;
}

// ----- Configurable MCP server registry -----

export type McpTransport = "streamable-http";
export type McpAuthType = "oauth" | "bearer" | "none";

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  authType: McpAuthType;
  scope?: string;
  enabled: boolean;
  /**
   * Built-in (COROS): non-deletable, id immutable, url limited to COROS's
   * regional endpoints, can be disabled.
   */
  builtin: boolean;
  sortOrder: number;
}

export interface McpServerInput {
  id?: string;
  name: string;
  url: string;
  transport?: McpTransport;
  authType?: McpAuthType;
  scope?: string | null;
  enabled?: boolean;
}

export interface McpServerStatus {
  id: string;
  name: string;
  enabled: boolean;
  connected: boolean;
  /** Auth is satisfied (OAuth tokens stored, or bearer set, or authType none). */
  authenticated: boolean;
  toolCount: number;
  error?: string;
}

// Streaming chat is push-based: `chat:send` kicks off the request and the
// assistant text arrives via these main->renderer events, correlated by
// requestId. Renderers must not await `chat:send` for content.
export interface ChatStreamStart {
  requestId: string;
}

export interface ChatStreamToken {
  requestId: string;
  delta: string;
}

export interface ChatStreamDone {
  requestId: string;
  fullText: string;
  finishReason?: string;
  /**
   * What the turn cost, summed across its tool rounds. Undefined when no
   * provider reported — see `ChatTokenUsage` for why that is not zero.
   *
   * The main process has always sent this; the field was missing here, so the
   * renderer could not read what it was being handed. Both sinks in
   * `chatService` depend on it, and so does the per-answer cost footer.
   */
  usage?: ChatTokenUsage;
  /**
   * The model id that actually answered, which is not always the one that was
   * asked for: Claude Code resolves "Default model" per account and a router
   * picks per request. Undefined when the provider never said.
   */
  model?: string;
}

export interface ChatStreamError {
  requestId: string;
  message: string;
  /** True when the failure is an expired/invalid session (drop to login gate). */
  authError?: boolean;
  /** What the rounds that completed before the break cost (13). */
  usage?: ChatTokenUsage;
  /** The model that answered before the break, as on `ChatStreamDone`. */
  model?: string;
}

/**
 * Diagnostic signal about where the answer's data is coming from: the static
 * training snapshot injected into `instructions`, and/or live COROS MCP tool
 * calls the model makes mid-stream.
 */
export type ChatStreamInfo =
  | {
      requestId: string;
      kind: "context";
      /** True when real COROS activity/metrics were injected as a snapshot. */
      snapshotIncluded: boolean;
      /** True when the COROS MCP tool was attached to the request. */
      mcpEnabled: boolean;
    }
  | {
      requestId: string;
      kind: "mcp";
      /** The MCP tool name, when known. */
      tool?: string;
      /** What the call was asked for, so a retry of it is told from another read. */
      target?: string;
      /** Raw event type, e.g. "response.mcp_call.completed". */
      status: string;
      message?: string;
    }
  | {
      requestId: string;
      kind: "thinking";
      /** Incremental display-safe reasoning/thinking summary from the provider. */
      delta: string;
    }
  | {
      requestId: string;
      kind: "planDraft";
      draft: PlanDraftPreview;
    }
  | {
      requestId: string;
      /** Something happened to a creation during the turn — it changed on COROS (P1.6). */
      kind: "planEvent";
      event: PlanEvent;
    }
  | {
      requestId: string;
      /** Coach set out a plan brief for the athlete to check (P2.1). */
      kind: "planBrief";
      brief: PlanBrief;
    }
  | {
      requestId: string;
      /** Coach drew a brief's outline (P2.2); `brief` carries it. */
      kind: "planOutline";
      brief: PlanBrief;
    }
  | {
      requestId: string;
      /** Coach proposed changes to the calendar, or a deletion, for the athlete to apply (P3.2–P3.3). */
      kind: "scheduleChange";
      changeSet: ScheduleChangeSet;
    }
  | {
      requestId: string;
      kind: "activityVisual";
      preview: ActivityVisualPreview;
    }
  | {
      requestId: string;
      kind: "fitnessTrend";
      preview: FitnessTrendPreview;
    }
  | {
      requestId: string;
      kind: "hrZoneSummary";
      preview: HrZonePreview;
    }
  | {
      requestId: string;
      kind: "coachPrompt";
      prompt: CoachInputPrompt;
    };

// ----- Training plan upload (AI coach) -----

export type TrainingLibrarySyncState =
  | "local"
  | "synced"
  | "pending"
  | "conflicted"
  | "failed"
  | "stale";

/**
 * A week's stage, as COROS stores it: an index into its own list, not a name.
 * 0 Not Set, 1 Preparation, 2 Base, 3 Build, 4 Peak, 5 Race, 6 Transition —
 * `COROS_WEEK_STAGES` in `trainingPlanDomain.ts` carries the labels.
 * There is no Taper and no naming a stage, which is why the free-text phases
 * this replaced are gone rather than mapped.
 */
export type TrainingPlanWeekStage = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type TrainingPlanDifficulty =
  | "beginner"
  | "intermediate"
  | "advanced"
  | "custom";

/**
 * Where a Coach plan card can be saved. `localPlan`, `localTemplate` and
 * `nativePlanAndCalendar` are retired — a plan is a COROS plan now
 * (docs/training-plan-coros-first.md) — and stay in the union only so a
 * transcript that recorded one still reads.
 */
export type TrainingPlanDestination =
  | "workoutLibrary"
  | "calendar"
  | "nativePlan"
  | "localPlan"
  | "nativePlanAndCalendar"
  | "localTemplate";

/**
 * One session in a plan.
 *
 * Every entry is a workout on a day: COROS stores a plan as sessions and
 * nothing else, so the rest days, notes and day-less "holding area" entries
 * this used to carry are gone with the local plans that held them.
 */
export interface TrainingPlanEntry {
  id: string;
  weekIndex: number;
  /** Monday = 0 through Sunday = 6. */
  dayIndex: number;
  /** Order within the day. */
  sortOrder: number;
  title: string;
  workout: PlanWorkoutEntryInput;
  /**
   * The session's COROS program exactly as the plan holds it. Written back
   * untouched while the session is not edited, so a round trip through the
   * editor loses none of the fields the workout codec does not model; an edit
   * drops it, and the save rebuilds the program from `workout`.
   */
  corosProgram?: Record<string, unknown>;
  /** The session's id inside its COROS plan; absent for a session not saved yet. */
  idInPlan?: string;
  /** On a plan that is on the calendar: the day COROS put this session on (yyyyMMdd). */
  happenDay?: string;
  plannedDurationSeconds?: number;
  plannedDistanceMeters?: number;
  plannedTrainingLoad?: number;
  plannedStrengthSets?: number;
}

/** A library workout copied in full, as a session ready to place on a plan day. */
export type LibraryPlanSession = Pick<
  TrainingPlanEntry,
  | "title"
  | "workout"
  | "corosProgram"
  | "plannedDurationSeconds"
  | "plannedDistanceMeters"
  | "plannedTrainingLoad"
  | "plannedStrengthSets"
>;

/**
 * What a generated plan is for. The four named kinds each carry a brief the
 * prompt states for the athlete; `other` is the athlete's own words and
 * nothing else, for a goal none of the four fits.
 */
export type TrainingPlanGoalKind = "race" | "base" | "return" | "hybrid" | "other";

/**
 * One weekday of the athlete's usual week. `flex` is a day Coach may use or
 * leave free, so a week with flex days asks for a range of sessions rather
 * than a count.
 */
export type TrainingPlanDayKind = "rest" | "train" | "long" | "flex";

export interface TrainingPlanGenerationDay {
  kind: TrainingPlanDayKind;
  /** The time the athlete has that day, whole minutes. Absent on a rest day. */
  minutes?: number;
}

/**
 * The athlete's usual week, stated one of two ways: day by day (`days`, seven
 * of them, Monday first), or left to Coach (`coach`) with whatever the athlete
 * is sure of — every field of which may be left out, "not sure" being an
 * answer the form offers everywhere.
 */
export type TrainingPlanGenerationWeek =
  | { mode: "days"; days: TrainingPlanGenerationDay[] }
  | {
      mode: "coach";
      /** Hours a week, a band; `max` absent means "or more". */
      hours?: { min: number; max?: number };
      sessionsPerWeek?: number;
      /** Days the athlete cannot train, Monday = 0 through Sunday = 6. */
      blockedDayIndexes: number[];
    };

export interface TrainingPlanGenerationRequest {
  goalKind: TrainingPlanGoalKind;
  /** The athlete's own words. Required for `other`; a detail for the rest. */
  goal: string;
  /** A race plan ends on race day, which decides its length. */
  race?: { date: string; distance?: string };
  sports: WorkoutSport[];
  /** `custom` means Coach judges the level from the athlete's own training. */
  difficulty: TrainingPlanDifficulty;
  /** The Monday week 1 starts on, `YYYY-MM-DD`: COROS counts a plan's weeks from a Monday. */
  startDate: string;
  /**
   * Whole weeks. Absent means Coach decides — never on a race plan, whose
   * length is the distance to race day.
   */
  weeks?: number;
  week: TrainingPlanGenerationWeek;
  constraints?: string;
  /**
   * The provider, model and effort for this plan only, as an analysis states
   * its own. Absent fields fall back to Coach's settings.
   */
  runtime?: AnalysisRuntime;
  /**
   * What Coach may read for this plan. Absent means everything; a source
   * switched off is neither in the snapshot the turn starts from nor behind
   * any tool the turn is offered.
   */
  sources?: TrainingPlanDataSources;
  /**
   * The outline the athlete accepted, when the sessions are written from one:
   * its length, stages and weekly sessions become rules the draft tool checks.
   */
  outline?: TrainingPlanOutline;
}

/**
 * What one conversation reads and which AI answers it (P2.0, D13/D14), for
 * every turn in it — chat, and analyses running in it. `runtime` holds only
 * what differs from Coach's settings; an analysis's own runtime wins over it.
 */
export interface ConversationSettings {
  sessionId: string;
  sources: TrainingPlanDataSources;
  runtime?: AnalysisRuntime;
  /**
   * Whether Coach may search the web in this conversation's chat turns, through
   * the provider's own search. Absent is off; an analysis and a plan step never
   * search, whatever this says.
   */
  web?: boolean;
}

/**
 * A plan brief (docs/coach-plan-canvas.md, P2.1): what the athlete wants a
 * plan to be, before it has a shape — the generator's request without the
 * parts the conversation owns (its sources and AI) or that come later (the
 * outline).
 */
export type PlanBriefRequest = Omit<TrainingPlanGenerationRequest, "runtime" | "sources" | "outline">;

/** A brief's fields as its card and Coach's tool name them. */
export type PlanBriefField = "goal" | "dates" | "sports" | "level" | "week" | "constraints";

/** Where Coach took a field from: what was said in the conversation, or the athlete's data. */
export type PlanBriefOrigin = "chat" | "data";

export interface PlanBrief {
  /** The creation it opens: its versions, once written, carry this id. */
  artifactId: string;
  sessionId?: string;
  request: PlanBriefRequest;
  /** Fields Coach filled in, and from where; a field absent here is the form's default. */
  origins: Partial<Record<PlanBriefField, PlanBriefOrigin>>;
  /** The plan's shape, once drawn (P2.2): only the current one is kept. */
  outline?: PlanBriefOutline;
  createdAt: string;
  updatedAt: string;
}

/**
 * A brief's outline as stored (P2.2). `version` counts every outline the
 * artifact has had — each drawing, redrawing and adjustment is the next — so a
 * `planOutline` anchor can tell whether the outline it marks is still the one
 * on its artifact.
 */
export interface PlanBriefOutline {
  outline: TrainingPlanOutline;
  version: number;
  /** Who made this one: Coach drew it, or the athlete adjusted it by hand. */
  author: "coach" | "athlete";
  updatedAt: string;
}

/**
 * A conversation turn that is a step of the plan pipeline (P2.2), not a
 * question: its tool set, its policy and its prompt come from the step. The
 * renderer shows the step's words; the main process sends the step's prompt.
 */
export interface ChatPipelineStep {
  /** Draw (or redraw) the brief's outline (P2.2), or write its sessions to it (P2.3). */
  step: "outline" | "sessions";
  artifactId: string;
  /** A redraw: what the athlete wants changed in the outline there is. */
  note?: string;
}

/** The athlete's data a generation may read, each on or off. */
export interface TrainingPlanDataSources {
  /** Recent activities, and what COROS derives from them: fitness, records, predictions. */
  activities: boolean;
  /** Nights, naps and overnight HRV. */
  sleep: boolean;
  /** The athlete's COROS thresholds and zone tables. */
  zones: boolean;
}

/** One of an outline week's sessions (stored as `keySessions`; an older outline holds only the key ones). */
export interface TrainingPlanOutlineSession {
  /** Monday = 0 through Sunday = 6. */
  dayIndex: number;
  name: string;
  sport: WorkoutSport;
  minutes?: number;
}

export interface TrainingPlanOutlineWeek {
  /** COROS's stage, 1 Preparation … 6 Transition. */
  stage: TrainingPlanWeekStage;
  /** A lighter week inside its block, to absorb the ones before it. */
  lighter: boolean;
  hours: number;
  sessions: number;
  /** One sentence: what the week is for. */
  focus: string;
  keySessions: TrainingPlanOutlineSession[];
}

/**
 * A plan's shape before its sessions: Coach proposes it, the athlete reads
 * it and may ask for changes, and the sessions are then written to it.
 */
export interface TrainingPlanOutline {
  summary: string;
  /** What Coach read of the athlete's training, in a sentence or two. */
  basis: string;
  weeks: TrainingPlanOutlineWeek[];
}

/** What to change in an outline already proposed: the athlete's words. */
export interface TrainingPlanOutlineRevision {
  outline: TrainingPlanOutline;
  note: string;
}

/**
 * What a plan is doing on the COROS calendar. A plan put there becomes an
 * *instance* — a copy COROS makes, dated from the Monday of its start week —
 * so this is read off COROS and never written by the app.
 *
 * `finished` and `stopped` are both COROS's `executeStatus 2`, and differ by
 * whether the run reached its last day: "Remove from calendar" (`quitSubPlan`)
 * sets the same status and moves `endDay` to the day it was removed — before
 * `startDay`, for a run taken off before it began. A stopped run cannot go
 * back on the calendar: COROS refuses `executeSubPlan` on it with 1031.
 */
export type TrainingPlanCalendarState = "unscheduled" | "running" | "finished" | "stopped";

/** Why a Coach plan exists, carried in plan metadata so it outlives the save. */
export interface TrainingPlanCoachContext {
  /** The chat plan draft it was saved from. */
  draftId?: string;
}

/** App-side facts about a COROS plan, which COROS has no field for. */
export interface TrainingPlanMetadata {
  /** `coros:<remoteId>`. */
  planId: string;
  favorite: boolean;
  tags: string[];
  archived: boolean;
  origin?: "user" | "coach";
  coach?: TrainingPlanCoachContext;
  updatedAt: string;
}

/**
 * A plan, as the library reads and writes it: a COROS plan, or a draft of one.
 *
 * The shape is cut to what COROS stores (docs/training-plan-coros-first.md §2),
 * so saving a draft loses nothing. Goal, free-text phases, a start date on the
 * plan itself, and the calendar bookkeeping of local installs are all gone.
 */
export interface TrainingPlanDocument {
  /** `coros:<remoteId>` for a plan on COROS, `draft:<uuid>` for a new one not saved yet. */
  id: string;
  remoteId?: string;
  /** COROS's `version`, which every update bumps. */
  remoteVersion?: number;
  name: string;
  description: string;
  weekCount: number;
  /** Only weeks with a stage set; a week not listed is Not Set. */
  weekStages: Array<{ weekIndex: number; stage: TrainingPlanWeekStage }>;
  entries: TrainingPlanEntry[];
  sportMix: WorkoutSport[];
  calendar: TrainingPlanCalendarState;
  /**
   * For an instance: the Monday its week 1 falls on (YYYY-MM-DD), which is
   * where COROS counts `dayNo` from. Absent on a plan that is not on the
   * calendar — a plan has no start date of its own.
   */
  startDate?: string;
  /** For an instance: the plan it was made from. */
  sourcePlanId?: string;
  /** For a plan with an instance running from it: that instance's id. */
  runningInstanceId?: string;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  origin?: "user" | "coach";
  coach?: TrainingPlanCoachContext;
  updatedAt: string;
}

/**
 * An edit in progress, kept on this machine and synced with the others
 * (`personal`). A draft is not a plan: it cannot be scheduled or copied, and
 * becomes one only when it is saved to COROS. The Plans tab draws a new
 * plan's draft as a tile and marks a plan whose edits are held here.
 */
export interface TrainingPlanDraftRecord {
  id: string;
  /** The COROS plan being edited; absent for a plan that does not exist yet. */
  baseRemoteId?: string;
  /** The version that plan had when the edit began. */
  baseVersion?: number;
  plan: TrainingPlanDocument;
  savedAt: string;
}

export interface TrainingPlanSaveRequest {
  plan: TrainingPlanDocument;
  unitSystem: UnitSystem;
  /** The draft this save finishes, deleted once the plan is on COROS. */
  draftId?: string;
  /** The version the edit began from; a plan changed since is refused unless `overwrite`. */
  expectedVersion?: number;
  overwrite?: boolean;
  /** Save as a new COROS plan even though `plan.remoteId` names one. */
  asNew?: boolean;
  origin?: "user" | "coach";
  coach?: TrainingPlanCoachContext;
}

export type TrainingPlanSaveResult =
  | { ok: true; plan: TrainingPlanDocument }
  | { ok: false; conflict: { currentVersion?: number; expectedVersion: number } };

export interface TrainingPlanCalendarPreviewEntry {
  entryId: string;
  name: string;
  sport?: WorkoutSport;
  /** yyyyMMdd. */
  happenDay: string;
  /** Before the start day, so COROS will leave it off the calendar. */
  dropped: boolean;
  /** What the calendar already holds that day. */
  existing: string[];
}

/** What putting a plan on the calendar from a given day would do. */
export interface TrainingPlanCalendarPreview {
  planId: string;
  /** yyyyMMdd, as chosen. */
  startDay: string;
  /** yyyyMMdd: the Monday COROS counts the plan's days from. */
  anchorDay: string;
  entries: TrainingPlanCalendarPreviewEntry[];
  blockers: string[];
}

export interface TrainingWorkoutMetadata {
  programId: string;
  favorite: boolean;
  tags: string[];
  source: "coros" | "local" | "activity" | "coach";
  syncState: TrainingLibrarySyncState;
  lastUsedAt?: string;
  lastSyncedAt?: string;
  cachedVersion?: string;
}

/*
 * **Three fields that used to be here are gone: `usedByPlanIds`,
 * `scheduledCount` and `lastUsedAt`.**
 *
 * The first two matched a library workout's COROS program id against plan
 * entries and scheduled days, and neither match can land. Nothing in the app
 * ever writes a plan entry's `programId` from a library workout — the plan
 * editor builds its sessions inline, and the only non-null ones come from an
 * imported COROS plan, whose sessions are plan-internal programs with ids of
 * their own (checked against this account's store: not one library id appears
 * in any plan). And COROS stores a scheduled workout as its own copy under its
 * own id. So both counts were zero on every workout in every library, which
 * made the screen say "Unused" about all of them and gave the `Most used` sort
 * one constant to order by. `lastUsedAt` was the fallback that survived them
 * and had one writer and one reader, both on the screen that has stopped
 * asking; the `last_used_at` column and `TrainingWorkoutMetadata.lastUsedAt`
 * are left alone, because that table syncs and nulling a column on every save
 * would rewrite the value on every machine.
 *
 * Tying a library workout to the plan or the day that used it needs a link
 * written at the moment of use. That is a change to what is stored, and
 * reintroducing any of these has to start there rather than here.
 */
export interface TrainingLibraryWorkout extends TrainingHubLibraryWorkout {
  favorite: boolean;
  tags: string[];
  source: TrainingWorkoutMetadata["source"];
  syncState: TrainingLibrarySyncState;
  lastSyncedAt?: string;
}

export interface NativeCorosPlanSummary {
  remoteId: string;
  name: string;
  overview: string;
  totalDay: number;
  minWeeks?: number;
  maxWeeks?: number;
  startDay?: string;
  endDay?: string;
  executeStatus?: number;
  /** On an instance — the copy `executeSubPlan` puts on the calendar — the
      plan it was made from. Absent on a plan nobody has scheduled. */
  sourcePlanId?: string;
  inSchedule?: boolean;
  workoutCount: number;
  sportTypes: number[];
  trainingLoad?: number;
  durationSeconds?: number;
  distanceMeters?: number;
  version?: number;
  updateTimestamp?: number;
  syncState: TrainingLibrarySyncState;
  lastSyncedAt?: string;
}

export interface NativeCorosPlanEntity {
  /** Stable occurrence ID supplied by COROS. Distinct from the reusable idInPlan. */
  id?: string;
  idInPlan: string;
  planProgramId?: string;
  happenDay?: string;
  dayNo?: number;
  sortNo?: number;
  sortNoInPlan?: number;
  sortNoInSchedule?: number;
  status?: number;
}

export interface NativeCorosPlanProgram {
  id?: string;
  idInPlan?: string;
  planProgramId?: string;
  name: string;
  overview?: string;
  sportType?: number;
  /** Centimetres, as COROS sends every program distance. */
  planDistance?: number;
  planDuration?: number;
  planTrainingLoad?: number;
  /** COROS's `totalSets`, which counts steps for every sport; only a strength
      session's is a count of sets. */
  planSets?: number;
  exercises?: TrainingHubScheduledExercise[];
}

export interface NativeCorosPlanDetail extends NativeCorosPlanSummary {
  entities: NativeCorosPlanEntity[];
  programs: NativeCorosPlanProgram[];
  weekStages: Array<{
    weekNo: number;
    stage?: number | string;
    planDistance?: number;
    planDuration?: number;
    planTrainingLoad?: number;
  }>;
  /** Lossless payload retained only at the remote adapter boundary. */
  rawPayload: Record<string, unknown>;
}

export interface TrainingActivityMatch {
  id: string;
  planId?: string;
  planEntryId?: string;
  schedulePlanId: string;
  scheduleIdInPlan: string;
  activityId?: string;
  happenDay: string;
  status:
    | "completed"
    | "partial"
    | "missed"
    | "skipped"
    | "rescheduled"
    | "upcoming";
  confidence?: number;
  manual: boolean;
  plannedDurationSeconds?: number;
  completedDurationSeconds?: number;
  plannedDistanceMeters?: number;
  completedDistanceMeters?: number;
  plannedTrainingLoad?: number;
  completedTrainingLoad?: number;
  /** Heracles Training Load's estimate for a planned strength session. */
  plannedHeraclesLoad?: number;
  /** Heracles Training Load of the strength session that answered it. */
  completedHeraclesLoad?: number;
  updatedAt: string;
}

export interface TrainingLibrarySnapshot {
  workouts: TrainingLibraryWorkout[];
  /** Every plan COROS holds for the account, templates and instances alike. */
  plans: TrainingPlanDocument[];
  drafts: TrainingPlanDraftRecord[];
  matches: TrainingActivityMatch[];
  cachedAt: string;
  stale: boolean;
  offline: boolean;
  partialFailures: string[];
}

export interface WorkoutMetadataPatch {
  favorite?: boolean;
  tags?: string[];
  source?: TrainingWorkoutMetadata["source"];
  lastUsedAt?: string;
}

export interface TrainingPlanMetadataPatch {
  favorite?: boolean;
  tags?: string[];
  archived?: boolean;
}

export interface TrainingLibraryDeleteRequest {
  programIds: string[];
  confirmed: boolean;
}

export interface TrainingTrendPoint {
  date: string;
  label: string;
  trainingLoad?: number;
  rpeLoad?: number;
  avgSleepHrv?: number;
  sleepHrvBase?: number;
  /** COROS's daytime resting HR. Overview reads it; Coach's card no longer writes it. */
  rhr?: number;
  /**
   * The heart rate the night ending on this day was slept at (main sleep,
   * average and lowest). What Coach's card draws in place of `rhr`.
   */
  sleepAvgHr?: number;
  sleepMinHr?: number;
  sleepMinutes?: number;
  sleepScore?: number;
}

export interface ActivityVisualLapPoint {
  index: number;
  avgHr?: number;
  maxHr?: number;
  distance?: number;
  duration?: number;
  pace?: number;
  /** Steps per minute for foot sports, rpm for cycling. */
  avgCadence?: number;
  /**
   * The part of a structured workout the lap fell in (`lapSections`), on a
   * session with more than one. Absent on a card stored before it.
   */
  section?: ActivityLapSection;
  /** A recovery between repeats, inside the workout's main part. */
  recovery?: boolean;
}

export type ActivityLapSection = "warmup" | "training" | "cooldown" | "after";

/**
 * A channel the card can draw either way. `series` is the per-sample recording
 * and `laps` the per-lap averages, which is all COROS returns for plenty of
 * activities — a channel with only lap averages still draws as a bar per lap
 * rather than dropping off the card.
 */
export interface ActivityVisualChannelSection {
  chartKind: "series" | "laps";
  series?: TrainingHubActivitySeriesPoint[];
  laps?: ActivityVisualLapPoint[];
}

export type ActivityVisualHrSection = ActivityVisualChannelSection;

/** One set of an exercise as COROS recorded it (`sessionSets.ts`). */
export interface SessionSet {
  /** Seconds from the session's start, on the clock its heart-rate samples run on. */
  start: number;
  /** Seconds the set took. */
  seconds: number;
  /** The reps counted; on a timed set, what the watch counted through it, if anything. */
  reps?: number;
  /**
   * Held for a time — a plank, a stretch, a minute of high knees — and read in
   * `seconds` rather than reps.
   */
  timed?: boolean;
  weightKg?: number;
  /** The rest taken after it, in seconds. */
  restSeconds?: number;
  avgHr?: number;
  maxHr?: number;
}

export interface SessionSetExercise {
  /** "T####"/"S####" library code, or a custom name; the renderer names it. */
  nameKey: string;
  rawName?: string;
  sets: SessionSet[];
}

/**
 * One exercise of a gym session as the card lists it: the sets, the reps, the
 * lightest and heaviest load and the volume. A gym session's laps are its sets
 * and rests with nothing to say which is which, so this replaces them.
 */
export interface ActivityVisualStrengthExercise {
  /** "T####"/"S####" library code, or a custom name; the renderer names it. */
  nameKey: string;
  rawName?: string;
  sets: number;
  /** Reps over the sets counted in reps; a timed set adds none. */
  reps: number;
  /** Kilograms, absent for a bodyweight exercise. */
  minWeightKg?: number;
  maxWeightKg?: number;
  volumeKg?: number;
  /**
   * The sets themselves, which place the exercise on the heart-rate chart.
   * Absent on a card stored before them, which the renderer redraws from the
   * session's detail.
   */
  setList?: SessionSet[];
}

/**
 * `reading` and `sections.strength` were added to this existing entry kind,
 * which CLAUDE.md's transcript rules forbid in general because an older build
 * drops a field it does not know and can win a merge with its copy. That does
 * not apply here: every release from 1.0.0 on carries unknown keys in a
 * preview and in its `sections` (`keepUnknownKeys`), and since the vault went
 * to format 2 (`DATA_VERSION_COMPAT = 2`) no build older than 1.0.3 writes to
 * it at all. Both fields are display-only, and a card without them falls back
 * to the code and the laps.
 */
export interface ActivityVisualPreview {
  previewId: string;
  activityId: string;
  sportType?: number;
  /**
   * How the sport is read (`activityReading`), decided where the sport's name
   * is known: a custom sport's code says nothing, its name does. Absent on a
   * card stored before it, which falls back to the code.
   */
  reading?: ActivityReading;
  name?: string;
  startTime?: string;
  avgHr?: number;
  maxHr?: number;
  sections: {
    hr?: ActivityVisualHrSection;
    pace?: { series: TrainingHubActivitySeriesPoint[] };
    power?: { series: TrainingHubActivitySeriesPoint[] };
    cadence?: ActivityVisualChannelSection;
    elevation?: { points: TrainingHubTrackPoint[] };
    laps?: ActivityVisualLapPoint[];
    strength?: { exercises: ActivityVisualStrengthExercise[] };
    /**
     * The time in each heart-rate zone as COROS scored the session (its
     * `zoneList`), and the model it was scored on — the activity's own
     * `hrZoneType`, or the account's where the activity says 0 — so the card
     * names the bands as COROS does. Absent on a card stored before it.
     */
    zones?: { zoneType?: number; buckets: TrainingHubActivityZoneBucket[] };
  };
}

/** @deprecated Legacy persisted shape — migrated to ActivityVisualPreview */
export interface ActivityHrTrendLapPoint {
  index: number;
  avgHr?: number;
  maxHr?: number;
  distance?: number;
}

/** @deprecated Legacy persisted shape — migrated to ActivityVisualPreview */
export interface ActivityHrTrendPreview {
  previewId: string;
  activityId: string;
  name?: string;
  startTime?: string;
  avgHr?: number;
  maxHr?: number;
  chartKind: "series" | "laps";
  series?: TrainingHubActivitySeriesPoint[];
  laps?: ActivityHrTrendLapPoint[];
}

export interface FitnessTrendPreview {
  previewId: string;
  trendPoints: TrainingTrendPoint[];
  /** The window the coach asked for. Absent on cards stored before it could vary: 7. */
  windowDays?: number;
}

export interface HrZoneEntry {
  index: number;
  label: string;
  percent: number;
  value: number;
}

export interface HrZonePreview {
  previewId: string;
  metric: "time" | "distance" | "trainingLoad";
  zones: HrZoneEntry[];
  lthrZones: TrainingHubThresholdZone[];
}

export interface PlanDraftPreviewEntry {
  key: string;
  name: string;
  sport?: WorkoutSport;
  scheduleDate?: string;
  volume?: string;
  saveToLibrary: boolean;
  workoutType: string;
  stepsSummary?: string;
  /** Canonical workout input used to reformat previews when units change. */
  source?: PlanWorkoutEntryInput;
}

export interface PlanDraftPreview {
  draftId: string;
  /** Distinguishes a multi-workout plan from a reusable one-off workout. */
  artifactType?: "plan" | "workout";
  name: string;
  summary: string;
  entries: PlanDraftPreviewEntry[];
  conflicts: string[];
  warnings: string[];
  uploadedAt?: number;
  /**
   * Set when the athlete removed this creation from the conversation. The
   * entry stays in the transcript and the draft is rewritten in place, because
   * a save that shortens the array is exactly what `withEntriesKeptFromRow`
   * refuses — a shorter array reads as "the row grew behind my back" and the
   * guard puts the tail back. Nothing that was already saved to COROS or the
   * library is touched; only the card goes.
   */
  removedAt?: number;
  uploadResult?: {
    workoutsScheduled: number;
    workoutsCreated: number;
    destination?: TrainingPlanDestination;
    /** The COROS plan it became, for a plan saved whole. */
    planId?: string;
    /** Where a one-off workout went, so Coach can patch it there: its library id, its calendar day. */
    programId?: string;
    scheduleDate?: string;
  };
  /**
   * Set when the athlete changed the plan in the editor after the coach wrote
   * it. The coach is shown the current version on its next turn, since the
   * card is the only place the change was made.
   */
  editedAt?: number;
}

/**
 * What the athlete pointed at when asking (docs/coach-plan-canvas.md, P1.7):
 * a creation, a week of it or one session. Carried as an anchor just before
 * the question, so the coach is told what "this" is where it was asked.
 */
export interface PlanRef {
  artifactId: string;
  draftId: string;
  version?: number;
  name: string;
  artifactType: "plan" | "workout";
  scope: "plan" | "week" | "session";
  weekIndex?: number;
  sessionKey?: string;
  /** What is pointed at, as it is read: "Week 6 (2–8 Nov) · Sun · Long run". */
  label: string;
}

/**
 * What the athlete pointed at on the calendar or in a COROS plan when asking
 * (P3.5): a day, a week, one scheduled session, an activity, or one session
 * of any plan in the Library. Not a `PlanRef`: that names a Coach creation,
 * and a build that reads one would drop a ref it cannot parse. Carried as a
 * `scheduleRefs` anchor just before the question.
 */
export interface ScheduleRef {
  scope: "day" | "week" | "session";
  /** yyyyMMdd: the day, the week's Monday, or the session's day. Absent for a session of a plan not on the calendar. */
  day?: string;
  /** A session: the calendar's `planId` (a running copy or the athlete's own), or a COROS plan's id. */
  planId?: string;
  idInPlan?: string;
  /** A finished activity rather than a planned session. */
  activityId?: string;
  /** What is pointed at, as it is read: "Sat 27 Sep · Long run". */
  label: string;
  /**
   * Its figures for the composer's header while the question is written —
   * "Run · 10.2 km · 52:10". Display only: stripped before the anchor is
   * stored, so no stored entry gains a field an older build would drop.
   */
  detail?: string;
  /** Its sport, for the header's icon. Display only, stripped with `detail`. */
  sport?: WorkoutSport;
}

/** Coach opened from elsewhere with something to talk about (P1.7). */
export interface CoachOpenRequest {
  /** Text for the composer. */
  prompt?: string;
  /** A Coach creation; its conversation is opened when it can be found. */
  draftId?: string;
  refs?: PlanRef[];
  /** The calendar or a COROS plan: chips beside the composer of the conversation open (P3.5). */
  scheduleRefs?: ScheduleRef[];
  /**
   * AI Plan (P2.5): a new conversation that opens on this brief. The athlete
   * fills it in first, on the brief's own screen, and the conversation is
   * made only when they finish — with what Coach may read set as they left it.
   */
  newPlan?: { request: PlanBriefRequest; sources: TrainingPlanDataSources };
  /**
   * Where the question goes, already picked on the screen it was asked from —
   * the Calendar asks before it leaves: a conversation's id, or null for a new
   * one. Absent, Coach asks once it opens.
   */
  picked?: { sessionId: string | null };
}

/**
 * Something that happened to a coach's creation that the coach did not do —
 * the athlete edited it, restored an older version, or it changed on COROS
 * (docs/coach-plan-canvas.md, P1.3). An anchor in the transcript, at the
 * point it happened, so the coach is told once and in order rather than
 * handed the whole plan again on every turn; what changed is in the table.
 */
export interface PlanEvent {
  eventId: string;
  /** The creation: its first version's draft id. */
  artifactId: string;
  /** The version the event left the creation at. */
  draftId: string;
  action: "edited" | "restored" | "imported" | "removedOnCoros";
  author: "athlete" | "coros";
  /** The creation's name when it happened. */
  name: string;
  artifactType: "plan" | "workout";
  fromVersion?: number;
  toVersion?: number;
  /** What changed, a line each; absent where nothing measured it. */
  changes?: string[];
  /** Epoch milliseconds. */
  at: number;
}

/**
 * A version the athlete made — an edit saved from the editor (P1.5), or an
 * older version restored (P1.4): its card, and what it changed against the
 * version it replaced.
 */
export interface PlanVersionWritten {
  kind: "written";
  preview: PlanDraftPreview;
  artifactId: string;
  fromVersion: number;
  toVersion: number;
  changes: string[];
}

/**
 * An edit begun on a version something has since replaced — Coach revised it,
 * or it changed on another machine. Nothing was written; the athlete decides.
 */
export interface PlanVersionConflict {
  kind: "conflict";
  newest: { draftId: string; version: number; author: "coach" | "athlete" | "coros" };
}

export type PlanVersionSave = PlanVersionWritten | PlanVersionConflict;

/**
 * Where a Coach plan on COROS stands on the calendar (P1.6): COROS's running
 * copy of it, as the plan cache holds it, and the matches of what was done
 * against it — read from this machine, at no cost.
 */
export interface PlanCalendarState {
  artifactId: string;
  remotePlanId: string;
  running?: TrainingPlanDocument;
  matches: TrainingActivityMatch[];
}

/**
 * A creation on COROS read against COROS (P1.6, D12): unchanged there, or
 * changed — then its COROS form is the creation's newest version — or
 * deleted there, which leaves it a proposal to save again.
 */
export type PlanCorosSync =
  | { kind: "current" }
  | { kind: "imported" | "removedOnCoros"; written: PlanVersionWritten };

/**
 * One version of a coach's creation, as the conversation lists them
 * (docs/coach-plan-canvas.md, P1.1). Every version is a draft row of its own
 * and a `planDraft` entry in the transcript with the same `draftId`; this is
 * what groups them.
 */
export interface PlanArtifactVersion {
  draftId: string;
  /** The creation: its first version's draft id. */
  artifactId: string;
  version: number;
  /** Who made this version: the coach, the athlete in an editor, or COROS (a change made in the Library). */
  author: "coach" | "athlete" | "coros";
  name: string;
  createdAt: number;
  parentDraftId?: string;
  uploadedAt?: number;
  /** Changed in place by a build before versions — on another machine, say. */
  editedAt?: number;
  /** What this version changed, in its author's words. */
  changeSummary?: string;
  /** The COROS plan this version was saved as, `coros:<id>`. */
  remotePlanId?: string;
  /** The version that followed the plan's deletion on COROS; it has no plan there. */
  detached?: boolean;
}

export interface PlanWorkoutEntryInput {
  key: string;
  name: string;
  description?: string;
  /** Structured-workout sport. Omitted legacy drafts are treated as Run. */
  sport?: WorkoutSport;
  sport_options?: WorkoutSportOptions;
  steps?: RunWorkoutStepInput[];
  distance_km?: number;
  schedule_date?: string;
  sort_no?: number;
  save_to_library?: boolean;
}

export type WorkoutSport =
  | "run"
  | "trailRun"
  | "bike"
  | "swim"
  | "strength"
  | "xcSki"
  | "indoorClimb"
  | "bouldering"
  | "hyrox";

export type WorkoutHeartRateBasis = "maxHr" | "reserve" | "lthr";
export type WorkoutHeartRatePreset =
  | "recovery"
  // The Max HR family keeps COROS's older consumer wording; every other
  // family uses the training wording below it.
  | "warmUp"
  | "fatBurn"
  | "aerobic"
  | "aerobicEndurance"
  | "aerobicPower"
  | "threshold"
  | "anaerobicEndurance"
  | "anaerobicPower"
  | "anaerobic";
export type WorkoutPacePreset =
  | "recovery"
  | "aerobicEndurance"
  | "aerobicPower"
  | "threshold"
  | "anaerobicEndurance"
  | "anaerobicPower";
export type WorkoutFtpPreset =
  | "recovery"
  | "aerobicEndurance"
  | "aerobicPower"
  | "threshold"
  | "anaerobicEndurance"
  | "anaerobicPower"
  | "sprint";
export type WorkoutSwimStroke =
  | "freestyle"
  | "breaststroke"
  | "backstroke"
  | "butterfly"
  | "mix"
  | "individualMedley"
  | "drills"
  | "notSet";
export type WorkoutClimbSystem =
  | "yds"
  | "french"
  | "uiaa"
  | "ewbank"
  | "vScale"
  | "font";

type WorkoutPercentPresetOrRange<TPreset extends string> =
  | { preset: TPreset; lowPercent?: never; highPercent?: never }
  | { preset?: never; lowPercent: number; highPercent: number };

export type WorkoutIntensityInput =
  | { type: "none" }
  | { type: "heartRate"; lowBpm: number; highBpm: number }
  | ({ type: "heartRatePercent"; basis: WorkoutHeartRateBasis; zoneId?: number } &
      WorkoutPercentPresetOrRange<WorkoutHeartRatePreset>)
  | {
      type: "pace";
      lowSecondsPerKm: number;
      highSecondsPerKm: number;
      displayUnit: "km" | "mi";
    }
  | {
      type: "effortPace";
      lowSecondsPerKm: number;
      highSecondsPerKm: number;
      displayUnit: "km" | "mi";
    }
  | ({ type: "thresholdPacePercent"; zoneId?: number } &
      WorkoutPercentPresetOrRange<WorkoutPacePreset>)
  | ({ type: "effortPacePercent"; zoneId?: number } &
      WorkoutPercentPresetOrRange<WorkoutPacePreset>)
  | ({ type: "ftpPercent"; zoneId?: number } &
      WorkoutPercentPresetOrRange<WorkoutFtpPreset>)
  /*
   * Watts, stated outright.
   *
   * There is deliberately no zone preset here. COROS publishes five zone
   * families and none of them is running power — its Settings offers Heart
   * Rate, Pace and Cycling Power and nothing else — so the preset this used
   * to carry (Easy / Moderate / Threshold / Interval / Repetition, 65-200%)
   * named bands that exist nowhere but in this file.
   */
  | { type: "power"; lowWatts: number; highWatts: number }
  | { type: "speed"; low: number; high: number; unit: "km/h" | "mph" }
  | { type: "cadence"; low: number; high: number; unit: "spm" | "rpm" }
  | { type: "swimStroke"; stroke: WorkoutSwimStroke }
  | { type: "weight"; mode: "bodyweight" }
  | { type: "weight"; mode: "weight"; value: number; unit: "kg" | "lb" }
  | { type: "rpe"; value: number }
  | {
      type: "climbGrade";
      system: WorkoutClimbSystem;
      relativeToOnsight: number;
      absoluteGrade?: never;
    }
  | {
      type: "climbGrade";
      system: WorkoutClimbSystem;
      absoluteGrade: string;
      relativeToOnsight?: never;
    }
  /** @deprecated Read compatibility for editor drafts created before typed HR bases. */
  | {
      type: "lthrPercent";
      lowPercent: number;
      highPercent: number;
      zoneId?: number;
    };

export interface WorkoutSportOptions {
  poolLength?: { value: number; unit: "m" | "yd" };
  gradingSystem?: WorkoutClimbSystem;
}

export type RunWorkoutCreateStepKind =
  | "warmup"
  | "training"
  | "rest"
  | "cooldown"
  | "interval"
  | "sendOff";

export type RunWorkoutCreateTargetType =
  | "time"
  | "distance"
  | "load"
  | "hrRecovery"
  | "open"
  | "reps"
  | "elevationGain"
  | "routes";

export interface RunWorkoutCreateStep {
  kind: RunWorkoutCreateStepKind;
  name?: string;
  target_type?: RunWorkoutCreateTargetType;
  target_distance_meters?: number;
  target_duration_seconds?: number;
  target_load?: number;
  target_hr_recovery_bpm?: number;
  target_reps?: number;
  target_elevation_gain_meters?: number;
  target_routes?: number;
  /** Send-off window used by Pool Swim package intervals. */
  send_off_seconds?: number;
  /** Typed intensity is authoritative. Legacy raw fields remain read-compatible. */
  intensity?: WorkoutIntensityInput;
  /** COROS strength/Hybrid Fitness exercise identity or uniquely resolvable name. */
  exercise_id?: string;
  exercise_name?: string;
  exercise_kind?: number;
  pace?: string;
  intensity_type?: number;
  intensity_value?: number;
  intensity_value_extend?: number;
  intensity_display_unit?: number;
  intensity_multiplier?: number;
  intensity_custom?: number;
  hr_type?: number;
  is_intensity_percent?: boolean;
  intensity_percent?: number;
  intensity_percent_extend?: number;
  rest_type?: number;
  rest_value?: number;
  sets?: number;
  overview?: string;
  target_value?: number;
  target_display_unit?: number;
}

export interface RunWorkoutCreateRepeatGroup {
  repeat: number;
  name?: string;
  steps: RunWorkoutCreateStep[];
  rest_type?: number;
  rest_value?: number;
  overview?: string;
}

export type RunWorkoutStepInput =
  | RunWorkoutCreateStep
  | RunWorkoutCreateRepeatGroup;

export type WorkoutCreateStep = RunWorkoutCreateStep;

export interface CorosTrainingPlanDraftInput {
  name: string;
  workouts: PlanWorkoutEntryInput[];
}

export interface UploadPlanResultEntry {
  key: string;
  name: string;
  date?: string;
  programId?: string;
  scheduled: boolean;
  savedToLibrary: boolean;
}

export interface UploadPlanResult {
  planName: string;
  workoutsCreated: number;
  workoutsScheduled: number;
  entries: UploadPlanResultEntry[];
  destination?: TrainingPlanDestination;
  /** The COROS plan it became, for a plan saved whole. */
  planId?: string;
  remoteWrites?: string[];
  /**
   * An update refused because the plan changed on COROS since this version
   * was made (P1.6): nothing was written, and the athlete decides whether to
   * write over it or save a new plan.
   */
  conflict?: { currentVersion?: number; expectedVersion: number };
}

/** How a plan version is saved to COROS (P1.6): over a plan that changed there, or as a new one. */
export interface PlanDraftSaveOptions {
  asNew?: boolean;
  overwrite?: boolean;
}

export interface TrainingHubScheduledWorkoutEntry {
  planId: string;
  idInPlan: string;
  planProgramId: string;
  happenDay: string;
  name: string;
  programId?: string;
  sportType?: number;
  sortNo?: number;
  volume?: string;
  trainingLoad?: number;
  /** The session's description (the program's `overview`), absent when it has none. */
  description?: string;
  /** The activity COROS recorded as this session done (the entity's `labelId`). */
  completedActivityId?: string;
  /** COROS's share of the session that activity covered (`completeRate`, 0–1). */
  corosCompleteRate?: number;
  exercises?: TrainingHubScheduledExercise[];
  /** Raw program payload from schedule/query — required to re-add the workout when rescheduling. */
  rawProgram?: Record<string, unknown>;
  /** Heracles Training Load's estimate, on a strength session only. */
  heraclesLoad?: HeraclesLoad;
}

export interface TrainingHubLibraryWorkout {
  id: string;
  name: string;
  sportType?: number;
  volume?: string;
  trainingLoad?: number;
  /**
   * How long COROS expects the session to take.
   *
   * On the list row this is `estimatedTime`, which the program-query payload
   * does carry — unlike `duration`, `distance` and `trainingLoad`, which it
   * writes as `0` — and which matches the detail's `duration` exactly (probed
   * live 2026-09-22: 690, 360, 1618 and 1096 seconds against the same four
   * details). So it is the one figure a library row can state without asking
   * COROS a second question, and it is the figure every workout has.
   */
  durationSeconds?: number;
  /**
   * How many movements the session holds and how many sets they add up to.
   *
   * `exerciseNum` and `totalSets`, and both are **real on the list row** —
   * probed live: 9 and 9 for one strength session, 11 and 21 for another. They
   * are the only figures besides `estimatedTime` that `/training/program/query`
   * fills in, which is what makes them the two a row can state without asking
   * COROS a second question.
   */
  exerciseCount?: number;
  setCount?: number;
  createTimestamp?: number;
  /** How `volume` (a distance) and `durationSeconds` are known (`corosProgramStated`). */
  distanceMark?: FigureMark;
  durationMark?: FigureMark;
}

export interface WorkoutExerciseOption {
  id: string;
  name: string;
  exerciseKind?: number;
  thumbnailUrl?: string;
  media?: WorkoutExerciseMedia[];
  /** COROS's own muscle codes for the muscles the movement works hardest (`muscle`). */
  primaryMuscles?: number[];
  /** COROS's codes for every muscle that takes part (`muscleRelevance`), the primary ones included. */
  involvedMuscles?: number[];
  /** The key COROS files the movement under in its catalog (`T1002`), whatever name it is shown by. */
  corosKey?: string;
  /** COROS's equipment codes (`equipment`): 1 bodyweight, 2 dumbbells, 3 barbells, 4 plates, 5 cable, 6 gym equipment, 9 bands, 11 kettlebell… */
  equipmentCodes?: number[];
  /** COROS's target for the movement (`targetType`): 3 counts reps, 2 holds for time. */
  targetType?: number;
  /** COROS's default working weight (`intensityValue`, grams); 0 for a movement with none. */
  defaultLoad?: number;
  /**
   * How COROS says to do the movement (its `<key>_desc` string, English), for
   * the Exercises Library. Only COROS's own movements have one.
   */
  description?: string;
  /**
   * The row's own `overview` when it is text rather than COROS's `sid_…` key
   * (T1016's is a line of Chinese). A step carrying exactly this wrote no note.
   */
  rowOverview?: string;
}

export interface WorkoutExerciseMedia {
  coverUrl?: string;
  videoUrl?: string;
}

export type WorkoutEditRef =
  | {
      kind: "scheduled";
      happenDay: string;
      planId: string;
      idInPlan: string;
      planProgramId: string;
    }
  | { kind: "library"; programId: string };

export type RunWorkoutEditorStepKind =
  | "warmup"
  | "training"
  | "rest"
  | "cooldown"
  | "sendOff";

export type RunWorkoutEditorTarget =
  | { type: "time"; seconds: number }
  | { type: "distance"; meters: number }
  | { type: "load"; load: number }
  | { type: "hrRecovery"; bpm: number }
  | { type: "open" }
  | { type: "reps"; count: number }
  | { type: "elevationGain"; meters: number }
  | { type: "routes"; count: number };

export type RunWorkoutEditorIntensity = WorkoutIntensityInput;

export interface RunWorkoutEditorStep {
  id: string;
  sourceExerciseId?: string;
  nodeType: "step";
  kind: RunWorkoutEditorStepKind;
  name: string;
  target: RunWorkoutEditorTarget;
  intensity: RunWorkoutEditorIntensity;
  exerciseId?: string;
  exerciseName?: string;
  exerciseKind?: number;
  /** Number of sets for a standalone Strength exercise. */
  sets?: number;
  /** COROS recovery mode used after each set. Strength uses timed rest (1). */
  restType?: number;
  /** Recovery after each set, the last one included (the watch's pause before the next step), in seconds. */
  restValue?: number;
  /** Optional per-step instructions. COROS localization keys are not exposed here. */
  overview?: string;
  sendOffSeconds?: number;
  editable: boolean;
  unsupportedReason?: string;
}

export interface RunWorkoutEditorRepeatGroup {
  id: string;
  sourceExerciseId?: string;
  nodeType: "repeat";
  name: string;
  repeat: number;
  steps: RunWorkoutEditorStep[];
  editable: boolean;
  unsupportedReason?: string;
}

export type RunWorkoutEditorNode =
  | RunWorkoutEditorStep
  | RunWorkoutEditorRepeatGroup;

export interface RunWorkoutEditorDraft {
  name: string;
  overview: string;
  sportType: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  sport: WorkoutSport;
  sportOptions?: WorkoutSportOptions;
  nodes: RunWorkoutEditorNode[];
}

export interface WorkoutZone {
  index: number;
  id: number;
  key: string;
  label: string;
  lowPercent: number;
  highPercent: number;
  lowBpm?: number;
  highBpm?: number;
  /**
   * The end of the family that has no bound, as COROS writes it: the first
   * zone is "under X" and the last is "over Y". COROS stores the last zone's
   * ceiling as a sentinel — 404 bpm, 900 W, a 2:44/km pace — so a zone that
   * printed it would be printing a number nobody can reach.
   */
  openEnd?: "low" | "high";
}

/** @deprecated Use WorkoutZone. */
export type WorkoutLthrZone = WorkoutZone;

export interface WorkoutEditorContext {
  distanceUnit: "metric" | "imperial";
  paceUnit: "km" | "mi";
  /**
   * Which heart-rate model the account is scored against — COROS's own
   * `hrZoneType`, chosen on its Heart Rate Zone screen.
   *
   * It is a property of the athlete, not of a step, which is why the builder
   * does not ask: COROS scores every activity against this one model, so a
   * workout prescribed in another family would be read back in a family the
   * watch does not use.
   */
  heartRateBasis: WorkoutHeartRateBasis;
  lthrBpm?: number;
  maxHr?: number;
  restingHr?: number;
  thresholdPaceSecondsPerKm?: number;
  /**
   * The pace COROS assumes at max heart rate when it turns a heart-rate
   * target into a distance: the fast edge of pace zone 6 (`ltspZone[5].pace`,
   * threshold pace / 112.6% in whole seconds). `workoutFigures.ts` reads it.
   */
  maxHrPaceSecondsPerKm?: number;
  ftp?: number;
  criticalPower?: number;
  zones: Partial<Record<
    "maxHr" | "reserve" | "lthr" | "thresholdPace" | "ftp",
    WorkoutZone[]
  >>;
  lthrZones: WorkoutLthrZone[];
  defaultPoolLength: { value: number; unit: "m" | "yd" };
  climbSystems: Partial<Record<"indoorClimb" | "bouldering", WorkoutClimbSystem>>;
  /**
   * COROS's climb settings as stored (`climbConfig`): the scale (`gradingSystem`)
   * and the onsight grade (`gradeIndex` in it) for indoor routes and boulders.
   * Read by the Climbing screen; absent where the account set none.
   */
  climbSettings?: Partial<Record<"indoorClimb" | "bouldering", { system: number; gradeIndex: number }>>;
}

export interface WorkoutEditorDocument {
  ref: WorkoutEditRef;
  revision: string;
  draft: RunWorkoutEditorDraft;
  context: WorkoutEditorContext;
  canEdit: boolean;
  unsupportedReason?: string;
  /** COROS's own estimate of the whole session, off the program read (`corosProgramFigures`). */
  estimate?: WorkoutFigures;
}

export interface WorkoutEditPreview {
  durationSeconds?: number;
  distanceMeters?: number;
  trainingLoad?: number;
  baseFitness?: number;
  loadImpact?: number;
  intensityTrendPercent?: number;
}

export interface WorkoutEditSaveResult {
  verified: boolean;
  warning?: string;
  document: WorkoutEditorDocument;
}

export interface DeleteWorkoutResult {
  removedFromSchedule: boolean;
  removedFromLibrary: boolean;
  workoutName?: string;
  scheduleDate?: string;
  programId?: string;
  message: string;
}

/** A Coach edit of a workout's fields by `/path` (docs/coach-workout-patches.md). */
export interface WorkoutPatch {
  set?: Record<string, unknown>;
  unset?: string[];
}

/**
 * What Coach proposes to do to the calendar or the workout library, line by
 * line, for the athlete to apply or dismiss (P3.2–P3.3 of
 * docs/coach-plan-canvas.md). Kept in `chat_schedule_changes` (`personal`),
 * so a proposal outlives a restart and can be applied from the other machine;
 * the transcript holds only a `scheduleChange` anchor.
 *
 * Every line is checked against COROS again when it is applied, and one
 * already applied is never written twice.
 */
export type ScheduleChangeOp = "move" | "replace" | "patch" | "remove" | "add" | "deleteWorkout";
export type ScheduleChangeStatus = "proposed" | "applied" | "failed" | "dismissed" | "stale";

/** A session on the calendar as the proposal found it. */
export interface ScheduleChangeSession {
  /** The calendar's `planId`: a running plan's copy, or the athlete's own schedule. */
  planId: string;
  idInPlan: string;
  /** yyyyMMdd. */
  happenDay: string;
  name: string;
  planProgramId?: string;
  programId?: string;
  sportType?: number;
}

export interface ScheduleChangeLine {
  lineId: string;
  op: ScheduleChangeOp;
  /** The line as the card states it. */
  label: string;
  /** The session a move, replace or remove acts on. */
  session?: ScheduleChangeSession;
  /** Where a move or an add lands (yyyyMMdd). */
  toDay?: string;
  /** What a replace or an add puts on the calendar. */
  workout?: PlanWorkoutEntryInput;
  /**
   * The session a patch or a replace acts on, as it stood when it was
   * proposed: what the card sets `workout` against, kept because an applied
   * line has written over the only other copy. Absent on a line from before
   * this was kept, and where the session could not be read.
   */
  before?: PlanWorkoutEntryInput;
  /** A partial edit, applied only to the exact source revision reviewed on the card. */
  patch?: { ref: WorkoutEditRef; revision: string; changes: WorkoutPatch };
  /** A library workout a deletion removes. */
  program?: { id: string; name: string };
  /**
   * For an add: sessions of the workout's name already on that day when it
   * was proposed. One more than that means the line landed meanwhile (from
   * the other machine); absent on a line from before this was kept, read as 0.
   */
  sameNameOnDay?: number;
  status: ScheduleChangeStatus;
  /** Why a line failed or went stale. */
  reason?: string;
  /**
   * `false` on a failed line that must not be tried again: part of it landed
   * (a replacement added, its original not removed), so a second try would
   * write that part twice. Any other failed line may be tried again — each
   * try reads COROS first, as the first did.
   */
  retry?: false;
  /** When it was applied, failed, dismissed or found stale. */
  settledAt?: string;
}

export interface ScheduleChangeSet {
  changeSetId: string;
  /** The conversation it was proposed in. */
  sessionId?: string;
  summary: string;
  lines: ScheduleChangeLine[];
  /** The units the workouts were written in; metric when absent. */
  unitSystem?: UnitSystem;
  createdAt: string;
  updatedAt: string;
}

/** A card from before change sets (P3.2): drawn, but its request died with the process that staged it. */
export interface WorkoutDeletePreview {
  requestId: string;
  target: "scheduled" | "library" | "both";
  workoutName?: string;
  scheduleDate?: string;
  programId?: string;
  summary: string;
}

/**
 * What lets a transcript be merged entry by entry instead of row by row.
 *
 * Both are written by `chatHistoryStore` on save and are never set by the
 * renderer, which round-trips entries through `toPersistedEntries` and would
 * drop them. They are optional because every entry written before they existed
 * has neither; see `transcriptEntryId` for how those are identified.
 */
export interface ChatEntryMergeMeta {
  /**
   * Stable identity, minted once and never reassigned. Sorts in creation order
   * across machines, so it doubles as the transcript's ordering key.
   */
  mid?: string;
  /** Bumped when this entry's content changes, so an edit made on one machine
   *  outranks the copy the other still holds. */
  mrev?: string;
}

/**
 * An entry of a kind this build does not know — written by a newer build on
 * another synced machine. It is carried verbatim rather than dropped, so a save
 * here cannot take it out of the conversation (docs/coach-plan-canvas.md §4).
 *
 * In memory and over IPC it is this wrapper, because a `kind: string` member
 * would stop every `entry.kind === "…"` check from narrowing. The row stores
 * `raw` itself: `chatHistoryStore` unwraps it on the way to SQLite. `raw` holds
 * everything but `mid`/`mrev`, which sit on the wrapper like on every entry.
 */
export interface PersistedChatOpaqueEntry {
  kind: "opaque";
  raw: Record<string, unknown>;
}

/** Persisted coach timeline entry (messages plus inline action cards). */
export type PersistedChatEntry = ChatEntryMergeMeta &
  (
  | PersistedChatMessageEntry
  | PersistedChatAnalysisSilentEntry
  | PersistedChatAnalysisStoppedEntry
  | PersistedChatOpaqueEntry
  | { kind: "coachPrompt"; prompt: CoachInputPrompt }
  | { kind: "planDraft"; draft: PlanDraftPreview }
  | { kind: "planEvent"; event: PlanEvent }
  | { kind: "planRefs"; refs: PlanRef[] }
  /** An anchor: what on the calendar or in a COROS plan the next question is about (P3.5). */
  | { kind: "scheduleRefs"; refs: ScheduleRef[] }
  /** An anchor (Q3): the brief itself is `chat_plan_artifacts`'. */
  | { kind: "planBrief"; artifactId: string }
  /** An anchor (Q3): where an outline was drawn; the outline is on the artifact's row. */
  | { kind: "planOutline"; artifactId: string; outlineVersion: number }
  | { kind: "workoutDelete"; preview: WorkoutDeletePreview }
  /** An anchor (Q3): the change set itself is `chat_schedule_changes`' (P3.2). */
  | { kind: "scheduleChange"; changeSetId: string }
  /** An anchor at the head of a conversation branched from another, naming it (`branchConversation`). */
  | { kind: "branchedFrom"; sessionId: string; title: string }
  | { kind: "activityVisual"; preview: ActivityVisualPreview }
  | { kind: "activityHrTrend"; preview: ActivityHrTrendPreview }
  | { kind: "fitnessTrend"; preview: FitnessTrendPreview }
  | { kind: "hrZoneSummary"; preview: HrZonePreview }
  );

export interface ManualActivityInput {
  sport: "run" | "bike" | "other";
  startTimeIso: string;
  durationSec: number;
  distanceM: number;
  calories?: number;
  avgHr?: number;
}

// ----- Hall of Records -----

/**
 * A milestone kept in `athlete_milestones` because its source forgets it — see
 * `electron/recordsLedger.ts`. `day` is the local `YYYYMMDD` it was reached,
 * the earliest it was ever seen for.
 */
export interface RememberedMilestone {
  id: string;
  kind: "vo2max" | "sleep" | "plan";
  day: string;
  data: Record<string, unknown>;
  recordedAt?: number;
}
