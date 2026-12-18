// What the macOS widget draws, as one JSON file. The renderer builds it
// (src/widget/macWidgetSnapshot.ts) in the app's language, with every figure
// already formatted the app's way (units, the chosen load, a figure's mark);
// main writes it into the widget's container (macWidget.ts); the widget decodes
// it (native/macos-widget/Widget/Snapshot.swift) and only lays it out. A field
// added here is added there too. Node-free: the renderer imports it.

export const MAC_WIDGET_SNAPSHOT_VERSION = 1;

/**
 * What main refuses to write. A snapshot is some tens of kilobytes (a week of days of every
 * reading); anything near this is not one. test:mac-widget-snapshot holds a heavy account well under.
 */
export const MAC_WIDGET_MAX_BYTES = 384 * 1024;

/** A strength session hands at most this many movements: more than a large widget has room for. */
export const MAC_WIDGET_EXERCISES = 8;
/** A stretch of strength names at most this many muscles, the most worked. */
export const MAC_WIDGET_WORKED = 6;

/**
 * Muscles lit on the Strength screen's heat ramp, by the app's muscle id (`MuscleId`): 1–5 of the
 * busiest one's sets (`heatLevel`), a muscle not worked left out. The widget draws them on the
 * Exercises Library's figure (its Resources' Body.json, scripts/mac-widget-body.mjs).
 */
export type MacWidgetMuscles = Record<string, number>;

/** A movement of a strength session, as the session's exercise table on the Strength screen states it. */
export interface MacWidgetExercise {
  name: string;
  /** The name the step was given, when it says more than the movement's ("Warm-up 40 kg"). */
  label?: string;
  /** "4 sets · 32 reps", or the time held when the sets were timed. */
  sets: string;
  /** The heaviest set, "60 kg × 8", or "Bodyweight". */
  top: string;
}

/** A muscle worked over a stretch: its name, its sets in words, 1–5 on the heat ramp. */
export interface MacWidgetMuscleRow {
  name: string;
  sets: string;
  level: number;
}

/** A region's share of a strength session's sets, as the muscles' own (`MuscleRegion`). */
export interface MacWidgetMuscleRegion {
  region: "upper" | "lower" | "core";
  /** "Upper". */
  name: string;
  /** The sets credited to its muscles. */
  sets: number;
  /** "58%"; the regions' add up to 100. */
  share: string;
}

/** The app's sport colour categories (`SportColorCategory`). */
export type MacWidgetSport = "strength" | "hiking" | "run" | "bike" | "swim" | "climb" | "other";

/** The app's words the widget shows, translated. */
export interface MacWidgetLabels {
  readiness: string;
  readinessDescription: string;
  comingUp: string;
  comingUpDescription: string;
  recovery: string;
  sleep: string;
  sleepScore: string;
  hrv: string;
  today: string;
  restDay: string;
  noneToday: string;
  nextDays: string;
  nothingNext: string;
  done: string;
  distance: string;
  time: string;
  load: string;
  /** Said where a reading is too old to stand, or there is none. */
  openApp: string;
  /** Said when the app is not signed in to COROS. */
  connectFirst: string;
  /** Said where last night's sleep is not on COROS yet. */
  sleepNone: string;
  sleepDescription: string;
  sleepHr: string;
  week: string;
  weekDescription: string;
  intensityTrend: string;
  loadImpact: string;
  baseFitness: string;
  weekLoad: string;
  sevenDayAverage: string;
  sixWeekAverage: string;
  labours: string;
  laboursDescription: string;
  withinReach: string;
  complete: string;
  lastSession: string;
  lastSessionDescription: string;
  /** Said where the account has no session: the app sends a snapshot only once the list is read. */
  lastSessionNone: string;
  /** Said where a Latest session widget set to one sport finds none of it. */
  lastSessionNoneSport: string;
  timeInZones: string;
  /** Over a strength session's shares of the upper body, the lower body and the core. */
  muscleSplit: string;
  /** Headings of a strength session's movements and a stretch's most worked muscles. */
  exercises: string;
  muscles: string;
  /** The Training widget's: its name, the gallery's words, a name for each stretch of days. */
  training: string;
  trainingDescription: string;
  last7Days: string;
  last30Days: string;
  last365Days: string;
  /** Said where a stretch of days holds no session. */
  trainingNone: string;
  sessions: string;
  daysTrained: string;
  /** Summed elevation gain, as Overview's sport sections name it. */
  ascent: string;
  /** The sports a Training or Latest session widget may be set to alone: its title then. */
  sportRun: string;
  sportStrength: string;
  sportBike: string;
  sportSwim: string;
  runningFitness: string;
  runningFitnessDescription: string;
  /** Said where COROS has scored no running fitness. */
  runningFitnessNone: string;
  runningEngine: string;
  runningEngineDescription: string;
  /** Said where COROS has stated no VO2 max. */
  runningEngineNone: string;
  vo2LastStep: string;
  vo2Updated: string;
}

export type MacWidgetSleepTone = "low" | "mid" | "good" | "high" | "neutral";

export interface MacWidgetSleep {
  /** "Dec 9 → 10". */
  dates: string;
  /** "7h 32m". */
  total: string;
  score?: number;
  /** The score's band in COROS's words: "Good". */
  scoreWord?: string;
  tone: MacWidgetSleepTone;
  /** Overnight HRV in ms, as shown: "72". */
  hrv?: string;
  /** Deep first, as a night is read; weights in minutes, each with its name and time: "Deep" "1h 31m". */
  stages: Array<{ key: "deep" | "light" | "rem" | "awake"; weight: number; name: string; value: string }>;
  /** The night's average heart rate in bpm, as shown: "53". */
  sleepHr?: string;
  /** The main sleep on a twelve-hour face, as Overview's Sleep column draws it. */
  night?: MacWidgetSleepNight;
}

/**
 * The main sleep from `start`, a minute of its day, `minutes` long (twelve hours
 * at most); its stages two minutes a letter once read (`nightTickLetters`: a, r, l,
 * d, "." for none), else the window alone.
 */
export interface MacWidgetSleepNight {
  start: number;
  minutes: number;
  ticks?: string;
}

/**
 * COROS's recovery as it was read, which the widget runs on by itself: from
 * `percent` at `readAt` to 100% at `fullAt` (COROS's `fullRecoveryHours` after
 * the reading), in a straight line.
 * Without `fullAt` (COROS gave no time, or the reading is 100%) it stands still.
 */
export interface MacWidgetRecovery {
  percent: number;
  /** Milliseconds since 1970: when COROS's dashboard was read. */
  readAt: number;
  /** Milliseconds since 1970. */
  fullAt?: number;
  /** COROS's bands, lowest first, each from its floor: [{ from: 0, word: "Recover" }, …]. */
  bands: Array<{ from: number; word: string }>;
}

export interface MacWidgetReadiness {
  /** The day it was read (YYYYMMDD): on a later day the widget shows it as an older reading. */
  day: string;
  recovery?: MacWidgetRecovery;
  /** Last night, when there is one. */
  sleep?: MacWidgetSleep;
}

export type MacWidgetStepKind = "warmup" | "training" | "rest" | "cooldown" | "sendOff";

export interface MacWidgetSession {
  /** Done today, rather than still planned. */
  done: boolean;
  /** YYYYMMDD. */
  day: string;
  /** "Today", "Tomorrow", else the weekday. */
  when: string;
  /** "Sun". */
  weekday: string;
  /** "22". */
  dayOfMonth: string;
  title: string;
  /** The plan's kind: "Long", "Speed". */
  tag?: string;
  sport: MacWidgetSport;
  /** "20.0 km · 206 TL", in the chosen load. */
  stats?: string;
  /** Today's lead's and the next day's first's figures, each whole: Distance "11.5 km", Time "≈57m", Load "130" (the label says what it is). */
  figures?: Array<{ label: string; value: string }>;
  /** The plan's steps, as a bar; weights are seconds: a distance at its sport's weighing speed, a step with no length the others' average. */
  steps?: Array<{ kind: MacWidgetStepKind; weight: number }>;
  /** The steps in words, at most three: "Warm Up" "2 km"; a repeat is "6 × Training", its kind the work's. */
  legend?: Array<{ kind: MacWidgetStepKind; name: string; target?: string }>;
  /** The step bar for a screen reader. */
  stepsLabel?: string;
}

/** One day of the week ahead: its sessions as marks, done or still to do; none on a rest day. */
export interface MacWidgetAheadDay {
  /** YYYYMMDD. */
  day: string;
  /** "Sun". */
  weekday: string;
  /** "13". */
  dayOfMonth: string;
  sessions: Array<{ sport: MacWidgetSport; done: boolean }>;
}

/** Coming up as it reads on one day: the widget switches at midnight without the app. */
export interface MacWidgetComingUpDay {
  /** YYYYMMDD. */
  day: string;
  /** "Thu, Dec 10". */
  dateLabel: string;
  /** What the calendar holds from this day through the sixth after it: "3 workouts · 42.5 km · 447 TL". */
  ahead?: string;
  /** Done first, then what is still to do. */
  today: MacWidgetSession[];
  /** The days after: every session tomorrow, then up to five rows in all; the first with its figures and steps. */
  later: MacWidgetSession[];
  /** This day and the six after it, each with its sessions: the large widget's week at a glance. */
  days: MacWidgetAheadDay[];
}

/** One day of this week, Monday first: the Overview week chart's column in time. */
export interface MacWidgetWeekDay {
  /** YYYYMMDD. */
  day: string;
  /** "Mon". */
  label: string;
  /** Seconds done, then planned (hatched) on top. */
  doneSeconds: number;
  plannedSeconds: number;
  /** What the day holds in words: "2h 28m", a plan's "≈1h"; none on an empty day. */
  value?: string;
}

/**
 * Overview's This week as it reads on one day: the week in time (what is planned from that day on
 * hatched), COROS's training status, the load figures, in the chosen load.
 */
export interface MacWidgetWeek {
  /** YYYYMMDD, the day it is read as: on a Monday the next week. */
  day: string;
  /** "Dec 7 – 13". */
  dates: string;
  /** Time done so far this week: "9h 27m". */
  total?: string;
  /** The Intensity Trend: `band` indexes `bands`, `marker` 0–1 along the scale. */
  trend?: { percent: number; word: string; band: number; marker: number };
  /** The five bands' words, Decreasing first. */
  bands: string[];
  days: MacWidgetWeekDay[];
  loadImpact?: string;
  baseFitness?: string;
  /** This week's load so far, and the range recommended for it: "1,073", "Recommended 1,202–1,562". */
  weekLoad?: string;
  range?: string;
}

/** The Twelve Labours as the Labours screen reads them. */
export interface MacWidgetLabours {
  /** Stages reached of `total` (36). */
  stages: number;
  total: number;
  /** "22 of 36 stages · 3 of 12 labours complete"'s tail, as the screen says it. */
  countLine: string;
  /** "3 of 12 complete". */
  completeLine: string;
  /** In the order Heracles performed them; `reached` is 0–3 stages. */
  labours: Array<{ id: string; name: string; reached: number }>;
  /** The nearest stages, best first: "Mares of Diomedes · II", "A 60% age grade", "Best 53.6%", 0.89. */
  reach: Array<{ id: string; labour?: string; label: string; title: string; value: string; percent: string; ratio: number }>;
}

/** The latest session, as its pane reads it. */
export interface MacWidgetLastSession {
  id: string;
  sport: MacWidgetSport;
  /** "Road Run · Dec 9, 5:31 AM". */
  when: string;
  title: string;
  /** Distance, time, pace or speed, heart rate, load: each where it has one; `brief` the medium's four. */
  stats: Array<{ label: string; value: string; brief: boolean }>;
  /** COROS's seconds per heart-rate zone, Z1 first, in the zone bar's colours; none on a strength session. */
  zones?: Array<{ seconds: number; color: string }>;
  /** "Aerobic TE 3.5 · Anaerobic TE 1.2". */
  effect?: string;
  /** The route, at most 160 of its points, polyline-encoded (`src/widget/polyline.ts`): laid on a map. */
  track?: string;
  /** A strength session's muscles, as its row on the Strength screen lights them; none until read. */
  muscles?: MacWidgetMuscles;
  /** In the zones' place on a strength session: upper, lower, core, those worked; none until read. */
  regions?: MacWidgetMuscleRegion[];
  /** A strength session's movements in the order logged, at most `MAC_WIDGET_EXERCISES`; none until read. */
  exercises?: MacWidgetExercise[];
}

/** The stretches of days a Training widget adds up, chosen with "Edit Widget". */
export type MacWidgetTrainingDays = 7 | 30 | 365;
export const MAC_WIDGET_TRAINING_DAYS: readonly MacWidgetTrainingDays[] = [7, 30, 365];

/** What a Training widget adds up, chosen with "Edit Widget": every sport, or one of these. */
export type MacWidgetTrainingSport = "all" | "run" | "strength" | "bike" | "swim";
export const MAC_WIDGET_TRAINING_SPORTS: readonly MacWidgetTrainingSport[] = ["all", "run", "strength", "bike", "swim"];

/** The sports a widget may be set to alone (Training, Latest session). */
export type MacWidgetOneSport = Exclude<MacWidgetTrainingSport, "all">;
export const MAC_WIDGET_ONE_SPORTS: readonly MacWidgetOneSport[] = ["run", "strength", "bike", "swim"];

/**
 * The figures a Training widget may focus on ("Edit Widget"): lead with, draw its columns in and
 * weigh the sports by. As numbers: seconds, metres, sessions, the chosen load, metres climbed.
 */
export type MacWidgetTrainingMetric = "time" | "distance" | "sessions" | "load" | "ascent";
export const MAC_WIDGET_TRAINING_METRICS: readonly MacWidgetTrainingMetric[] = [
  "time",
  "distance",
  "sessions",
  "load",
  "ascent"
];

/** A stretch of days ending on one day, added up as Activities adds its sessions, in the chosen load. */
export interface MacWidgetTrainingPeriod {
  days: MacWidgetTrainingDays;
  sport: MacWidgetTrainingSport;
  /** "Dec 4 – 10", "Nov 11 – Dec 10"; a year's by month, "Dec 2025 – Dec 2026". */
  dates: string;
  count: number;
  /** "5 sessions". */
  sessions: string;
  /** "6h 12m". */
  time: string;
  /** A swim's in metres or yards, as Swimming says it. */
  distance?: string;
  elevation?: string;
  /** The count alone, as it stands under its label: "222". */
  load?: string;
  /** Distinct days with a session, of `days`. */
  daysTrained: number;
  /**
   * Every sport's: most time first, "Run", 4 sessions, "4h 10m", "38.2 km", load "222", ascent
   * "410 m", and each figure as a number for the widget to weigh them by the one it focuses on.
   * One sport's: none.
   */
  sports: Array<{
    sport: MacWidgetSport;
    name: string;
    seconds: number;
    sessions: string;
    time: string;
    distance?: string;
    load?: string;
    ascent?: string;
    amounts: Record<MacWidgetTrainingMetric, number>;
  }>;
  /**
   * One sport's average as its own screen states it: Running's pace, Cycling's speed over the time
   * that recorded distance, Swimming's pace over the swimming: "5:12 /km", "28.4 km/h", "1:52 /100m".
   */
  pace?: { label: string; value: string };
  /**
   * One sport's stretch in columns, oldest first, in each figure it holds any of: 30 days one a
   * day, 365 one a week (the oldest eight days). One base-36 digit a column, its height of the
   * figure's tallest: "0" none, "z" the tallest, anything at all at least "1". None over 7 days,
   * and none for every sport.
   */
  columns?: Partial<Record<MacWidgetTrainingMetric, string>>;
  /** Strength's muscles over the stretch, as the Strength screen's body map lights them for it. */
  muscles?: MacWidgetMuscles;
  /** Strength's most worked muscles over the stretch, most sets first, at most `MAC_WIDGET_WORKED`. */
  worked?: MacWidgetMuscleRow[];
}

/** Personal's Running fitness: COROS's score and the abilities it scored, on COROS's six levels. */
export interface MacWidgetRunningFitness {
  /** COROS's Running Fitness (`staminaLevel`), 0–100, and as Personal writes it. */
  score?: number;
  scoreText?: string;
  /** The six levels' upper bounds, 0–100: the dial's parts and each ability's bar. */
  levels: number[];
  /** Endurance, Threshold, Speed, Sprint, those COROS scored. */
  abilities: Array<{ name: string; score: number; text: string }>;
}

/**
 * Personal's Running engine as it reads on one day: VO2 max, its rating for the athlete's age and
 * sex on five equal parts, and how it moved.
 */
export interface MacWidgetRunningEngine {
  /** YYYYMMDD, the day it is read as. */
  day: string;
  /** VO2 max, rounded. */
  value: number;
  /** Where it stands on the dial, 0–1. */
  position: number;
  /** 1 Poor … 5 Superior: the rating's colour. */
  level: number;
  levelName: string;
  /** "+1 · 33d ago": the step to the current value, none with a single reading. */
  lastStep?: string;
  /** "Dec 9", the last reading. */
  updated: string;
  /** Since the first reading, each plateau as long as it held, lit by how high it stood. */
  trend?: {
    /** "Last 6 months". */
    span: string;
    /** "+3". */
    delta: string;
    /** -1, 0 or 1. */
    direction: number;
    /** `strength` 0.32–1. */
    plateaus: Array<{ value: number; share: number; strength: number }>;
  };
}

/** Every stretch as it reads on one day: each ends that day, so the widget moves on at midnight. */
export interface MacWidgetTrainingDay {
  /** YYYYMMDD. */
  day: string;
  periods: MacWidgetTrainingPeriod[];
}

export interface MacWidgetSnapshot {
  version: typeof MAC_WIDGET_SNAPSHOT_VERSION;
  /** BCP 47, for the dates the widget words itself. */
  locale: string;
  labels: MacWidgetLabels;
  signedIn: boolean;
  /** The athlete's sport colours (Settings), hex. */
  sportColors: Record<MacWidgetSport, string>;
  readiness?: MacWidgetReadiness;
  /** From the day it was built, a week of days. */
  comingUp?: MacWidgetComingUpDay[];
  /** From the day it was built, a week of days, each read as that day. */
  week?: MacWidgetWeek[];
  /** Once the Hall of Records has settled; never its samples. */
  labours?: MacWidgetLabours;
  /** None while signed in: the account has no session (the list is read before any snapshot). */
  lastSession?: MacWidgetLastSession;
  /** The newest session of each sport a Latest session widget may be set to; none of a sport not done. */
  lastSessions?: Partial<Record<MacWidgetOneSport, MacWidgetLastSession>>;
  /** From the day it was built, a week of days. */
  training?: MacWidgetTrainingDay[];
  runningFitness?: MacWidgetRunningFitness;
  /**
   * From the day it was built, a week of days, each read as that day, once COROS's days have been
   * read; empty when they hold no VO2 max.
   */
  runningEngine?: MacWidgetRunningEngine[];
}

/** As written to disk: main stamps when. */
export interface MacWidgetSnapshotFile extends MacWidgetSnapshot {
  /** Milliseconds since 1970. */
  updatedAt: number;
}

export type MacWidgetPublishResult =
  | "not-mac"
  | "no-widget"
  | "no-container"
  | "invalid"
  | "unchanged"
  | "write-failed"
  | "published";
