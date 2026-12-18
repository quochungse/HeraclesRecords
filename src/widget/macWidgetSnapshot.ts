import type {
  ActivityDetailSummary,
  StrengthLoadSource,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  SleepNightStages,
  TrainingHubDailyMetric,
  TrainingHubSleepRecord,
  TrainingHubStatus,
  TrainingHubUpcomingWorkout,
  UnitSystem
} from "../../electron/types";
import {
  MAC_WIDGET_EXERCISES,
  MAC_WIDGET_ONE_SPORTS,
  MAC_WIDGET_SNAPSHOT_VERSION,
  MAC_WIDGET_TRAINING_DAYS,
  MAC_WIDGET_TRAINING_METRICS,
  MAC_WIDGET_TRAINING_SPORTS,
  MAC_WIDGET_WORKED,
  type MacWidgetAheadDay,
  type MacWidgetComingUpDay,
  type MacWidgetLabels,
  type MacWidgetLabours,
  type MacWidgetLastSession,
  type MacWidgetExercise,
  type MacWidgetMuscleRegion,
  type MacWidgetMuscleRow,
  type MacWidgetMuscles,
  type MacWidgetOneSport,
  type MacWidgetWeek,
  type MacWidgetReadiness,
  type MacWidgetRunningEngine,
  type MacWidgetRunningFitness,
  type MacWidgetSession,
  type MacWidgetSleepNight,
  type MacWidgetSnapshot,
  type MacWidgetSport,
  type MacWidgetStepKind,
  type MacWidgetTrainingDay,
  type MacWidgetTrainingDays,
  type MacWidgetTrainingMetric,
  type MacWidgetTrainingPeriod,
  type MacWidgetTrainingSport
} from "../../electron/macWidgetSnapshot";
import { markFigure, weighingSpeed } from "../../electron/workoutFigures";
import { encodeRoute } from "./polyline";
import { fitnessInLoadSource } from "../../electron/heraclesFitness";
import { isNapOnlyRecord } from "../../electron/sleepMetrics";
import { buildScheduledWorkoutView, type ScheduledStepView } from "../calendar/scheduledStructure";
import { formatCount, formatDecimal, getIntlLocale, plural, t, weekdayNames } from "../i18n/core";
import type { LabourState } from "../records/labours";
import { labourShort } from "../records/labourWords";
import type { WithinReach } from "../records/milestones";
import { pickLastNightSleep } from "../sleep/sleepFreshness";
import { formatSleepNightDates } from "../sleep/sleepNightDates";
import { sleepScoreLabel, sleepScoreTone } from "../sleep/sleepScore";
import { drawableStages } from "../sleep/sleepStages";
import { nightTickLetters } from "../sleep/nightTicks";
import {
  filterUpcomingWorkoutsFromToday,
  formatDistanceMeters,
  formatDurationSpan,
  formatElevationMeters,
  formatHappenDayLabel,
  formatOptionalNumber,
  formatPaceSecondsPerKm,
  formatSleepDurationMinutes,
  formatUpcomingWorkoutRowStats,
  formatUpcomingWorkoutStats,
  formatSignedDelta,
  getLocalHappenDayKey
} from "../training/formatters";
import { ageOnDay, athleteSex } from "../records/fitnessStandards";
import { FITNESS_LEVEL_BOUNDS, hasFitnessValue, runningFitnessAbilities } from "../training/runningFitness";
import {
  buildVo2Trend,
  formatPlateauDuration,
  formatTrendSpan,
  plateauStrength,
  vo2Readings,
  type Vo2Reading
} from "../training/vo2Trend";
import { VO2_LEVEL_NAMES, VO2_LEVELS, vo2DialPosition, vo2LevelEdges, vo2LevelOf } from "../training/vo2Level";
import { activityLoad, inLoadSource, plannedLoad } from "../training/loadFigures";
import { summariseRides, totalsSpeedKmh } from "../cycling/rideMetrics";
import { summariseRuns, totalsPaceSecondsPerKm } from "../running/runMetrics";
import { formatPer100, swimmingPace, swimmingPaceOf } from "../swimming/swimMetrics";
import { isPacedSport } from "../training/activityFacts";
import { summariseActivities } from "../training/activityFilters";
import { activityStartTimeMs } from "../training/activityWindow";
import { zoneColor } from "../training/components/routeColoring";
import { nextDays, todayItems, weekAhead } from "../training/overview/comingUpModel";
import {
  buildWeekChart,
  latestTrainingLoad,
  thisWeekLoad,
  trainingStatusBand,
  trainingStatusMarker,
  TRAINING_STATUS_BANDS,
  weekDates
} from "../training/overview/todayModel";
import { happenDayToDate, mergeTrainingDayLists, recoveryTone } from "../training/parsers";
import { isSpeedSport, isSwimSportType } from "../training/sportTypes";
import { enrichDayListWithActivityTotals } from "../training/weeklyActivity";
import { formatSpeedValue } from "../units/units";
import { SPORT_COLOR_LABELS, sportColorCategory, type SportColorCategory } from "../training/sportColors";
import type { TrainingHubLoadStatus, TrainingHubSnapshot } from "../training/types";
import { planTag, scheduledSportCategory, scheduledWorkoutSport } from "../training/workoutSport";

/*
 * What the macOS widget draws (electron/macWidgetSnapshot.ts), built from what
 * Overview already holds and with Overview's own arithmetic and words: the
 * widget lays it out and does no sums of its own beyond running recovery on.
 */

/**
 * Days handed over of everything read "as of today" (Coming up, This week, Training, Running
 * engine): the widget turns to the next at midnight without the app.
 */
export const MAC_WIDGET_DAYS = 7;
/** A step bar with more steps than this is drawn as its first this many. */
const MOST_STEPS = 60;
/** A route is handed over as at most this many points: enough for a shape a few centimetres across. */
const ROUTE_POINTS = 160;

/** What the Hall of Records holds, once it has settled; never its samples. */
export interface MacWidgetHall {
  labours: readonly LabourState[];
  withinReach: readonly WithinReach[];
}

export interface MacWidgetInput {
  now: Date;
  signedIn: boolean;
  unitSystem: UnitSystem;
  loadSource: StrengthLoadSource;
  sportColors: Record<MacWidgetSport, string>;
  upcomingWorkouts: readonly TrainingHubUpcomingWorkout[];
  activities: readonly TrainingHubActivity[];
  snapshot: TrainingHubSnapshot | null;
  /** When COROS's dashboard, which carries the recovery reading, was read. */
  dashboardReadAt?: number;
  hall?: MacWidgetHall;
  /**
   * The latest sessions' details by activity id, once read (`macWidgetLatestActivities`): their
   * routes, zones and training effect.
   */
  lastDetails?: Readonly<Record<string, TrainingHubActivityDetail>>;
  /** Stored summaries by activity id: a session's zone seconds before its detail is read. */
  summaries?: ReadonlyMap<string, ActivityDetailSummary>;
  /** COROS's profile, once read: VO2 max is rated for age and sex. */
  athlete?: { birthday?: number; sex?: number };
  /** The Strength screen's sessions, once read (`macWidgetStrength.ts`). */
  strength?: MacWidgetStrengthReader;
  /** Last night's stages, once read: the Sleep widgets draw them as Overview's face does. */
  lastNightStages?: SleepNightStages;
}

/** What the strength sessions say, as the Strength screen reads them. */
export interface MacWidgetStrengthReader {
  /**
   * A session by activity id: its muscles (its busiest the hottest), their regions' shares, its movements as its
   * exercise table states them, in the order logged. None for a session not read.
   */
  session(
    activityId: string,
    unitSystem: UnitSystem
  ): { muscles?: MacWidgetMuscles; regions?: MacWidgetMuscleRegion[]; exercises: MacWidgetExercise[] } | undefined;
  /**
   * The sessions started from `from` until `to` (milliseconds), over a window of `days`: its
   * muscles (its busiest the hottest) and those worked, most sets first. None without a session.
   */
  window(from: number, to: number, days: number): { muscles?: MacWidgetMuscles; worked: MacWidgetMuscleRow[] } | undefined;
}

function labels(): MacWidgetLabels {
  return {
    readiness: t("overview.readiness.title"),
    readinessDescription: t("widget.readiness.description"),
    comingUp: t("overview.comingUp.title"),
    comingUpDescription: t("widget.comingUp.description"),
    recovery: t("overview.recovery.title"),
    // The widget puts its own running countdown where {time} stands.
    sleep: t("nav.sleep"),
    sleepScore: t("overview.today.sleepScore"),
    hrv: t("chat.trend.hrvShort"),
    today: t("overview.today"),
    restDay: t("overview.upcoming.restDay"),
    noneToday: t("overview.upcoming.noneToday"),
    nextDays: t("overview.comingUp.nextDays"),
    nothingNext: t("overview.comingUp.nothingNext"),
    done: t("overview.comingUp.done"),
    distance: t("calendar.week.figureDistance"),
    time: t("calendar.week.figureTime"),
    load: t("calendar.week.figureLoad"),
    openApp: t("widget.openApp"),
    connectFirst: t("common.connectFirst.title"),
    sleepNone: t("widget.sleep.noneYet"),
    sleepDescription: t("widget.sleep.description"),
    sleepHr: t("overview.today.sleepHr"),
    week: t("overview.tiles.thisWeek"),
    weekDescription: t("widget.week.description"),
    intensityTrend: t("overview.today.intensityTrend"),
    loadImpact: t("overview.today.loadImpact"),
    baseFitness: t("overview.today.baseFitness"),
    weekLoad: t("overview.today.weekLoad"),
    sevenDayAverage: t("overview.today.sevenDayAverage"),
    sixWeekAverage: t("overview.today.sixWeekAverage"),
    labours: t("nav.labours"),
    laboursDescription: t("widget.labours.description"),
    withinReach: t("records.withinReach"),
    complete: t("records.complete"),
    lastSession: t("widget.lastSession.title"),
    lastSessionDescription: t("widget.lastSession.description"),
    lastSessionNone: t("activity.list.none"),
    lastSessionNoneSport: t("widget.lastSession.noneSport"),
    timeInZones: t("activity.zones.timeIn"),
    muscleSplit: t("widget.muscles.title"),
    exercises: t("strength.exercises.title"),
    muscles: t("library.x.muscles"),
    training: t("widget.training.title"),
    trainingDescription: t("widget.training.description"),
    last7Days: t("widget.training.d7"),
    last30Days: t("widget.training.d30"),
    last365Days: t("widget.training.d365"),
    trainingNone: t("widget.training.none"),
    sessions: t("activity.summary.sessions"),
    daysTrained: t("activity.summary.daysTrained"),
    ascent: t("overview.sport.ascent"),
    sportRun: t("sport.run"),
    sportStrength: t("sport.strength"),
    sportBike: t("sport.bike"),
    sportSwim: t("sport.swim"),
    runningFitness: t("activity.scores.running"),
    runningFitnessDescription: t("widget.runningFitness.description"),
    runningFitnessNone: t("widget.runningFitness.none"),
    runningEngine: t("widget.runningEngine.title"),
    runningEngineDescription: t("widget.runningEngine.description"),
    runningEngineNone: t("widget.runningEngine.none"),
    vo2LastStep: t("activity.vo2.lastStep"),
    vo2Updated: t("activity.vo2.updated")
  };
}

function recoveryWord(tone: "low" | "mid" | "high"): string {
  switch (tone) {
    case "high":
      return t("overview.recovery.high.label");
    case "mid":
      return t("overview.recovery.mid.label");
    default:
      return t("overview.recovery.low.label");
  }
}

/** COROS's recovery bands, found by asking `recoveryTone` itself, so its edges are stated once. */
function recoveryBands(): Array<{ from: number; word: string }> {
  const bands: Array<{ from: number; word: string }> = [];
  let last: string | undefined;
  for (let percent = 0; percent <= 100; percent += 1) {
    const tone = recoveryTone(percent);
    if (tone === "neutral" || tone === last) continue;
    bands.push({ from: percent, word: recoveryWord(tone) });
    last = tone;
  }
  return bands;
}

function readiness(input: MacWidgetInput): MacWidgetReadiness {
  const { now, snapshot } = input;
  const readAt = input.dashboardReadAt ?? now.getTime();
  // The reading's own day: an app left open for days reads the dashboard only once.
  const result: MacWidgetReadiness = { day: getLocalHappenDayKey(new Date(readAt)) };

  // Rounded once, as Overview's Recovery column reads it.
  const percent = Math.round(Math.max(0, Math.min(100, snapshot?.summary.recoveryPct ?? 0)));
  if (percent > 0) {
    const hours = snapshot?.dashboard?.fullRecoveryHours;
    result.recovery = {
      percent,
      readAt,
      ...(percent < 100 && hours !== undefined && Number.isFinite(hours) && hours > 0
        ? { fullAt: readAt + hours * 3_600_000 }
        : {}),
      bands: recoveryBands()
    };
  }

  const night = pickLastNightSleep(snapshot?.sleep, { now });
  if (night) {
    const score = night.score !== undefined && Number.isFinite(night.score) ? Math.round(night.score) : undefined;
    const hrv = snapshot?.trendPoints.find((point) => point.date === night.happenDay)?.avgSleepHrv;
    const face = isNapOnlyRecord(night) ? undefined : sleepNight(night, input.lastNightStages);
    result.sleep = {
      dates: formatSleepNightDates(night),
      total:
        night.totalMinutes !== undefined && night.totalMinutes > 0
          ? formatSleepDurationMinutes(night.totalMinutes)
          : "–",
      ...(score !== undefined ? { score, scoreWord: sleepScoreLabel(score) } : {}),
      tone: sleepScoreTone(score),
      ...(hrv !== undefined && Number.isFinite(hrv) && hrv > 0 ? { hrv: String(Math.round(hrv)) } : {}),
      // The sleep record's own average, never COROS's resting heart rate (as Overview reads it).
      ...(night.avgHr !== undefined && night.avgHr > 0 ? { sleepHr: String(Math.round(night.avgHr)) } : {}),
      ...(face ? { night: face } : {}),
      stages: isNapOnlyRecord(night)
        ? []
        : drawableStages(night)
            .filter((slice): slice is typeof slice & { key: "deep" | "light" | "rem" | "awake" } =>
              ["deep", "light", "rem", "awake"].includes(slice.key)
            )
            .sort((left, right) => STAGE_ORDER.indexOf(left.key) - STAGE_ORDER.indexOf(right.key))
            .map((slice) => ({
              key: slice.key,
              weight: slice.weight,
              name: t(`sleep.stage.${slice.key}`),
              value: formatSleepDurationMinutes(slice.weight)
            }))
    };
  }
  return result;
}

/** Deep first, as a night is read (Overview's stage list reads the same way). */
const STAGE_ORDER = ["deep", "light", "rem", "awake"];

/** Twelve hours: the face goes round once. */
const FACE_MINUTES = 720;

/**
 * The main sleep for the face: its stages where they have been read for this
 * night, else the record's own window, else nothing.
 */
function sleepNight(record: TrainingHubSleepRecord, stages: SleepNightStages | undefined): MacWidgetSleepNight | undefined {
  const period =
    stages?.happenDay === record.happenDay
      ? stages.periods.find((candidate) => candidate.kind === "main" && candidate.intervals.length > 0)
      : undefined;
  if (period) {
    return {
      start: Math.floor(period.startLocal / 60_000) % 1440,
      minutes: Math.min(FACE_MINUTES, Math.round((period.endLocal - period.startLocal) / 60_000)),
      ticks: nightTickLetters(period, FACE_MINUTES)
    };
  }
  const clock = record.sleepStart ? /^(\d{1,2}):(\d{2})$/.exec(record.sleepStart) : null;
  const minutes = record.windowMinutes;
  if (!clock || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return undefined;
  return {
    start: Number(clock[1]) * 60 + Number(clock[2]),
    minutes: Math.min(FACE_MINUTES, Math.round(minutes))
  };
}

/** A day's words: "Today", "Tomorrow", else its weekday; with its weekday and date. */
function dayWords(happenDay: string, now: Date): Pick<MacWidgetSession, "when" | "weekday" | "dayOfMonth"> {
  const date = happenDayToDate(happenDay);
  if (!date) {
    return { when: happenDay, weekday: "", dayOfMonth: "" };
  }
  const locale = getIntlLocale();
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(date);
  const dayOfMonth = new Intl.DateTimeFormat(locale, { day: "numeric" }).format(date);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const when =
    happenDay === getLocalHappenDayKey(now)
      ? t("overview.today")
      : happenDay === getLocalHappenDayKey(tomorrow)
        ? t("overview.comingUp.tomorrow")
        : weekday;
  return { when, weekday, dayOfMonth };
}

function loadWords(load: number | undefined): string | undefined {
  const count = loadCount(load);
  return count ? t("units.trainingLoadShort", { value: count }) : undefined;
}

/** A load under its own label ("Load" over "144"): the unit would say "Load" twice ("Tải / Tải 144"). */
function loadCount(load: number | undefined): string | undefined {
  return load !== undefined && Number.isFinite(load) && load > 0 ? formatCount(Math.round(load)) : undefined;
}

function leaves(nodes: ReturnType<typeof buildScheduledWorkoutView>["nodes"]): ScheduledStepView[] {
  return nodes.flatMap((node) =>
    node.type === "step"
      ? [node.step]
      : Array.from({ length: Math.max(1, node.repeat) }, () => node.steps).flat()
  );
}

/**
 * A plan's steps as a bar, the Calendar's own reading of them
 * (`buildScheduledWorkoutView`), each as long as it takes: a timed step its
 * time, a distance step its metres at the sport's weighing speed (never a
 * figure shown, only a share), a step with no length the average of the rest.
 * Not for strength, whose steps are movements, nor a session of one step.
 */
function planSteps(
  workout: TrainingHubUpcomingWorkout,
  sport: MacWidgetSport,
  unitSystem: UnitSystem
): Pick<MacWidgetSession, "steps" | "legend" | "stepsLabel"> {
  if (sport === "strength" || !workout.exercises?.length) return {};
  const { nodes } = buildScheduledWorkoutView(workout, unitSystem);
  const all = leaves(nodes);
  if (all.length < 2) return {};
  const steps = all.slice(0, MOST_STEPS);
  const speed = weighingSpeed(scheduledWorkoutSport(workout.sportType) ?? "run");
  const seconds = steps.map((step) => {
    const length = step.magnitude ?? 0;
    if (!(length > 0)) return undefined;
    if (step.magnitudeType === "time") return length;
    return step.magnitudeType === "distance" ? length / speed : undefined;
  });
  const known = seconds.filter((value): value is number => value !== undefined);
  const unknown = known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : 60;
  const words = nodes.map((node) => {
    if (node.type === "step") {
      return {
        kind: node.step.kind as MacWidgetStepKind,
        name: node.step.name,
        ...(node.step.targetLabel ? { target: node.step.targetLabel } : {})
      };
    }
    const work = node.steps.find((step) => step.kind === "training") ?? node.steps[0];
    return {
      kind: (work?.kind ?? "training") as MacWidgetStepKind,
      name: `${node.repeat} × ${work?.name ?? node.name}`,
      ...(work?.targetLabel ? { target: work.targetLabel } : {})
    };
  });
  return {
    steps: steps.map((step, index) => ({
      kind: step.kind as MacWidgetStepKind,
      weight: Math.max(1, Math.round(seconds[index] ?? unknown))
    })),
    // Three name a session's shape (warm-up, the work, cool-down); more would not fit.
    ...(words.length <= 3 ? { legend: words } : {}),
    stepsLabel: words.map((word) => (word.target ? `${word.name} ${word.target}` : word.name)).join(", ")
  };
}

function plannedSession(
  workout: TrainingHubUpcomingWorkout,
  now: Date,
  input: MacWidgetInput,
  lead: boolean
): MacWidgetSession {
  const { unitSystem, loadSource } = input;
  const sport = scheduledSportCategory(workout.sportType) ?? "other";
  const load = plannedLoad(workout, loadSource);
  const tag = planTag(workout);
  const stats = formatUpcomingWorkoutRowStats(workout.volume, load, unitSystem, workout.distanceMark);
  const session: MacWidgetSession = {
    done: false,
    day: workout.happenDay,
    ...dayWords(workout.happenDay, now),
    title: workout.name,
    ...(tag ? { tag } : {}),
    sport,
    ...(stats ? { stats } : {})
  };
  if (!lead) return session;
  const figures = [
    workout.distanceMeters !== undefined && workout.distanceMeters > 0
      ? {
          label: t("calendar.week.figureDistance"),
          value: markFigure(formatDistanceMeters(workout.distanceMeters, unitSystem, sport === "swim"), workout.distanceMark)
        }
      : null,
    workout.durationSeconds !== undefined && workout.durationSeconds > 0
      ? {
          label: t("calendar.week.figureTime"),
          value: markFigure(formatDurationSpan(workout.durationSeconds), workout.durationMark, "end")
        }
      : null,
    loadCount(load) ? { label: t("calendar.week.figureLoad"), value: loadCount(load) as string } : null
  ].filter((figure): figure is { label: string; value: string } => figure !== null);
  return {
    ...session,
    ...(figures.length > 0 ? { figures } : {}),
    ...planSteps(workout, sport, unitSystem)
  };
}

function doneSession(
  activity: TrainingHubActivity,
  workout: TrainingHubUpcomingWorkout | undefined,
  day: string,
  now: Date,
  input: MacWidgetInput
): MacWidgetSession {
  const { unitSystem, loadSource } = input;
  const sport = sportColorCategory(activity.sportType);
  const name = activity.name?.trim() || SPORT_COLOR_LABELS[sport];
  const distance =
    activity.distance && activity.distance > 0
      ? formatDistanceMeters(activity.distance, unitSystem, sport === "swim")
      : undefined;
  const time = activity.duration && activity.duration > 0 ? formatDurationSpan(activity.duration) : undefined;
  const load = activityLoad(activity, loadSource);
  const stats = [distance, time, loadWords(load)].filter(Boolean).join(" · ");
  const figures = [
    distance ? { label: t("calendar.week.figureDistance"), value: distance } : null,
    time ? { label: t("calendar.week.figureTime"), value: time } : null,
    loadCount(load) ? { label: t("calendar.week.figureLoad"), value: loadCount(load) as string } : null
  ].filter((figure): figure is { label: string; value: string } => figure !== null);
  return {
    done: true,
    day,
    ...dayWords(day, now),
    title: workout?.name ?? name,
    sport,
    ...(stats ? { stats } : {}),
    ...(figures.length > 0 ? { figures } : {})
  };
}

/** Rows of the days after today a Coming up widget is handed: as many as a large one shows. */
const LATER_ROWS = 5;
/** Marks a day of the week ahead shows; a day of more sessions shows its first this many. */
const AHEAD_MARKS = 3;

/** This day and the six after it: today's sessions done and still to do, then each day's plans. */
function aheadDays(
  now: Date,
  scheduled: readonly TrainingHubUpcomingWorkout[],
  items: ReturnType<typeof todayItems>
): MacWidgetAheadDay[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = offset === 0 ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    const key = getLocalHappenDayKey(date);
    const sessions =
      offset === 0
        ? items.map((item) =>
            item.kind === "planned"
              ? { sport: scheduledSportCategory(item.workout.sportType) ?? "other", done: false }
              : { sport: sportColorCategory(item.activity.sportType), done: true }
          )
        : scheduled
            .filter((workout) => workout.happenDay === key)
            .map((workout) => ({ sport: scheduledSportCategory(workout.sportType) ?? "other", done: false }));
    const { weekday, dayOfMonth } = dayWords(key, now);
    return { day: key, weekday, dayOfMonth, sessions: sessions.slice(0, AHEAD_MARKS) };
  });
}

/** Coming up as it reads on `now`'s day: Overview's own model, day by day. */
function comingUpDay(now: Date, input: MacWidgetInput): MacWidgetComingUpDay {
  const { loadSource, unitSystem } = input;
  const day = getLocalHappenDayKey(now);
  const scheduled = filterUpcomingWorkoutsFromToday([...input.upcomingWorkouts], now);
  const items = todayItems(scheduled, input.activities, now, loadSource);
  // The lead is what is still to do, else what was done: only it carries figures and steps.
  const leadIndex = Math.max(0, items.findIndex((item) => item.kind === "planned"));
  const ahead = inLoadSource(weekAhead(scheduled, input.activities, now, loadSource), loadSource);
  return {
    day,
    dateLabel: new Intl.DateTimeFormat(getIntlLocale(), { weekday: "short", month: "short", day: "numeric" }).format(now),
    ...(ahead.length > 0 ? { ahead: formatUpcomingWorkoutStats(ahead, unitSystem) } : {}),
    today: items.map((item, index) =>
      item.kind === "planned"
        ? plannedSession(item.workout, now, input, index === leadIndex)
        : doneSession(item.activity, item.workout, day, now, input)
    ),
    // The first of them carries its figures and steps too, for a large widget with room to spare.
    later: nextDays(scheduled, now, LATER_ROWS).map((workout, index) => plannedSession(workout, now, input, index === 0)),
    days: aheadDays(now, scheduled, items)
  };
}

/** COROS's days as This week reads them, the same whichever day it is read as. */
interface WeekDays {
  activities: TrainingHubActivity[];
  /** COROS's days with the activities' totals. */
  dayList: TrainingHubDailyMetric[];
  /** The same in the chosen load. */
  fitnessDays: TrainingHubDailyMetric[];
}

function weekDays(input: MacWidgetInput): WeekDays {
  const activities = [...input.activities];
  const dayList = enrichDayListWithActivityTotals(
    mergeTrainingDayLists(input.snapshot?.dailyMetrics ?? null, input.snapshot?.analytics ?? null),
    activities
  );
  return { activities, dayList, fitnessDays: fitnessInLoadSource(dayList, input.loadSource) };
}

/** Overview's This week as it reads on `now`'s day: its columns, training status and load figures, in the chosen load. */
function week(now: Date, input: MacWidgetInput, { activities, dayList, fitnessDays }: WeekDays): MacWidgetWeek {
  const { unitSystem, loadSource } = input;
  const chart = buildWeekChart({
    dayList,
    activities,
    upcoming: [...input.upcomingWorkouts],
    now,
    unitSystem,
    measure: "time",
    loadSource
  });
  const reading = latestTrainingLoad(fitnessDays);
  const load = thisWeekLoad({ dayList: fitnessDays, activities, now, unitSystem, loadSource });
  const weekdays = weekdayNames("short");
  const done = chart.columns.reduce((sum, column) => sum + column.done, 0);
  const percent = reading.percent;
  const band = percent !== undefined ? trainingStatusBand(percent) : undefined;
  return {
    day: getLocalHappenDayKey(now),
    dates: weekDates(now),
    ...(done > 0 ? { total: formatDurationSpan(done) } : {}),
    ...(percent !== undefined && band
      ? {
          trend: {
            percent,
            word: t(`overview.status.${band}`),
            band: TRAINING_STATUS_BANDS.indexOf(band),
            marker: trainingStatusMarker(percent)
          }
        }
      : {}),
    bands: TRAINING_STATUS_BANDS.map((key) => t(`overview.status.${key}`)),
    days: chart.columns.map((column, index) => {
      const value =
        column.done > 0
          ? formatDurationSpan(column.done)
          : column.planned > 0
            ? markFigure(formatDurationSpan(column.planned), column.mark, "end")
            : undefined;
      return {
        day: column.happenDay,
        label: weekdays[index] ?? "",
        doneSeconds: Math.round(column.done),
        plannedSeconds: Math.round(column.planned),
        ...(value ? { value } : {})
      };
    }),
    ...(reading.loadImpact !== undefined ? { loadImpact: formatCount(reading.loadImpact) } : {}),
    ...(reading.baseFitness !== undefined ? { baseFitness: formatCount(reading.baseFitness) } : {}),
    ...(load.load !== undefined ? { weekLoad: formatCount(load.load) } : {}),
    ...(load.recommended
      ? {
          range: t("overview.today.recommendedRange", {
            min: formatCount(load.recommended.min),
            max: formatCount(load.recommended.max)
          })
        }
      : {})
  };
}

/** The Labours screen's reading: stages reached, each labour's, and the nearest stages. */
function labours(hall: MacWidgetHall): MacWidgetLabours {
  const stages = hall.labours.reduce((sum, labour) => sum + labour.reached, 0);
  const complete = hall.labours.filter((labour) => labour.complete).length;
  const total = hall.labours.length * 3;
  const percent = new Intl.NumberFormat(getIntlLocale(), { style: "percent", maximumFractionDigits: 0 });
  return {
    stages,
    total,
    countLine: t("records.apotheosisCount", { total, complete }),
    completeLine: t("widget.labours.complete", { complete }),
    labours: hall.labours.map((labour) => ({
      id: labour.definition.id,
      name: labourShort(labour.definition.id),
      reached: labour.reached
    })),
    reach: hall.withinReach.slice(0, 2).map((reach) => ({
      id: reach.id,
      ...(reach.labour ? { labour: reach.labour.id } : {}),
      label: reach.label,
      title: reach.title,
      value: reach.value,
      percent: percent.format(Math.round(reach.ratio * 100) / 100),
      ratio: reach.ratio
    }))
  };
}

/**
 * A session's route as at most `ROUTE_POINTS` of its points, polyline-encoded: where it ran, so
 * the widget can lay it on a map. None without two located points or with no extent.
 */
function routeTrack(detail: TrainingHubActivityDetail | undefined): string | undefined {
  const source = detail?.track?.route?.length ? detail.track.route : detail?.track?.points;
  const points = (source ?? []).filter(
    (point): point is typeof point & { lat: number; lon: number } =>
      Number.isFinite(point.lat) && Number.isFinite(point.lon) && !(point.lat === 0 && point.lon === 0)
  );
  if (points.length < 2) return undefined;
  const step = Math.max(1, Math.ceil(points.length / ROUTE_POINTS));
  const kept = points.filter((_, index) => index % step === 0 || index === points.length - 1);
  const lats = kept.map((point) => point.lat);
  const lons = kept.map((point) => point.lon);
  if (Math.max(...lats) === Math.min(...lats) && Math.max(...lons) === Math.min(...lons)) return undefined;
  return encodeRoute(kept.map((point) => [point.lat, point.lon] as const));
}

/** No summary read yet: a swim's pace is then over its whole time. */
const NO_SUMMARIES: ReadonlyMap<string, ActivityDetailSummary> = new Map();

/** A session's pace or speed as its own page words it: a swim's over the swimming, rests out once read. */
function sessionPace(activity: TrainingHubActivity, input: MacWidgetInput): { label: string; value: string } | undefined {
  const { sportType, distance = 0, duration = 0 } = activity;
  const { unitSystem } = input;
  if (isSwimSportType(sportType)) {
    const pace = swimmingPace(activity, input.summaries ?? NO_SUMMARIES);
    return pace === undefined ? undefined : { label: t("activity.m.pace"), value: formatPer100(pace, unitSystem) };
  }
  if (isSpeedSport(sportType)) {
    return { label: t("activity.m.speed"), value: formatSpeedValue(distance / 1000 / (duration / 3600), unitSystem) };
  }
  if (isPacedSport(sportType)) {
    return { label: t("activity.m.pace"), value: formatPaceSecondsPerKm(duration / (distance / 1000), unitSystem) };
  }
  return undefined;
}

/** The session that started last, its start read in seconds or milliseconds alike; none without a start. */
export function newestActivity(activities: readonly TrainingHubActivity[]): TrainingHubActivity | undefined {
  let newest: TrainingHubActivity | undefined;
  let newestAt = 0;
  for (const activity of activities) {
    const at = activityStartTimeMs(activity) ?? 0;
    if (at > newestAt) {
      newest = activity;
      newestAt = at;
    }
  }
  return newest;
}

/**
 * The newest session of any sport, and of each sport a Latest session widget may be set to
 * (filtered by `sportColorCategory`, as Training adds a sport up); none of a sport not done.
 */
function newestBySport(
  activities: readonly TrainingHubActivity[]
): { all?: TrainingHubActivity } & Partial<Record<MacWidgetOneSport, TrainingHubActivity>> {
  const sports = new Set<string>(MAC_WIDGET_ONE_SPORTS);
  const groups = new Map<MacWidgetOneSport, TrainingHubActivity[]>();
  for (const activity of activities) {
    const sport = sportColorCategory(activity.sportType);
    if (!sports.has(sport)) continue;
    const group = groups.get(sport as MacWidgetOneSport) ?? [];
    group.push(activity);
    groups.set(sport as MacWidgetOneSport, group);
  }
  const newest: { all?: TrainingHubActivity } & Partial<Record<MacWidgetOneSport, TrainingHubActivity>> = {
    all: newestActivity(activities)
  };
  for (const [sport, group] of groups) newest[sport] = newestActivity(group);
  return newest;
}

/**
 * The sessions whose detail the widget draws: the newest of any sport and of each sport a Latest
 * session widget may be set to, each once.
 */
export function macWidgetLatestActivities(activities: readonly TrainingHubActivity[]): TrainingHubActivity[] {
  const newest = newestBySport(activities);
  const seen = new Set<string>();
  return [newest.all, ...MAC_WIDGET_ONE_SPORTS.map((sport) => newest[sport])].filter(
    (activity): activity is TrainingHubActivity =>
      activity !== undefined && !seen.has(activity.activityId) && Boolean(seen.add(activity.activityId))
  );
}

/**
 * A session, as its pane reads it: figures, time in zones, training effect, route; a strength
 * session's muscles and movements, and its regions' shares in place of the zones.
 */
function lastSession(input: MacWidgetInput, latest: TrainingHubActivity): MacWidgetLastSession {
  const { unitSystem, loadSource } = input;
  const { sportType, distance = 0, duration = 0, avgHr = 0, maxHr = 0 } = latest;
  const sport = sportColorCategory(sportType);
  const swim = isSwimSportType(sportType);
  const date = new Date(activityStartTimeMs(latest) ?? 0);
  const stats: MacWidgetLastSession["stats"] = [];
  if (distance > 0) {
    stats.push({ label: t("activity.m.distance"), value: formatDistanceMeters(distance, unitSystem, swim), brief: true });
  }
  if (duration > 0) {
    stats.push({ label: t("activity.m.time"), value: formatDurationSpan(duration), brief: distance <= 0 });
  }
  const pace = distance > 0 && duration > 0 ? sessionPace(latest, input) : undefined;
  if (pace) stats.push({ ...pace, brief: true });
  if (avgHr > 0) stats.push({ label: t("activity.m.avgHr"), value: `${Math.round(avgHr)} bpm`, brief: true });
  if (maxHr > 0) stats.push({ label: t("activity.m.maxHr"), value: `${Math.round(maxHr)} bpm`, brief: false });
  const load = loadCount(activityLoad(latest, loadSource));
  if (load) stats.push({ label: t("calendar.week.figureLoad"), value: load, brief: true });
  // The medium has room for four.
  let brief = 0;
  for (const stat of stats) {
    if (stat.brief && (brief += 1) > 4) stat.brief = false;
  }

  const detail = input.lastDetails?.[latest.activityId];
  const buckets = detail?.hrZones?.length
    ? detail.hrZones.map((zone, index) => ({ bucket: zone.index ?? index, seconds: zone.seconds ?? 0 }))
    : (input.summaries?.get(latest.activityId)?.zoneSeconds ?? []).map((seconds, bucket) => ({ bucket, seconds }));
  const zones = sport !== "strength" && buckets.reduce((sum, zone) => sum + zone.seconds, 0) > 0
    ? buckets.map((zone) => ({ seconds: Math.round(zone.seconds), color: zoneColor(zone.bucket) }))
    : undefined;
  const effect = [
    detail?.effect?.aerobic !== undefined ? `${t("activity.m.aerobicTe")} ${formatDecimal(detail.effect.aerobic, 1)}` : null,
    detail?.effect?.anaerobic !== undefined
      ? `${t("activity.m.anaerobicTe")} ${formatDecimal(detail.effect.anaerobic, 1)}`
      : null
  ]
    .filter(Boolean)
    .join(" · ");
  const track = routeTrack(detail);
  const strength = sport === "strength" ? input.strength?.session(latest.activityId, unitSystem) : undefined;
  const when = new Intl.DateTimeFormat(getIntlLocale(), {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
  return {
    id: latest.activityId,
    sport,
    when: [latest.sportName?.trim() || SPORT_COLOR_LABELS[sport], when].join(" · "),
    title: latest.name?.trim() || SPORT_COLOR_LABELS[sport],
    stats,
    ...(zones ? { zones } : {}),
    ...(effect ? { effect } : {}),
    ...(track ? { track } : {}),
    ...(strength?.muscles ? { muscles: strength.muscles } : {}),
    ...(strength?.regions ? { regions: strength.regions } : {}),
    ...(strength?.exercises.length ? { exercises: strength.exercises.slice(0, MAC_WIDGET_EXERCISES) } : {})
  };
}

/** A local day as a count of days, for the gap between two of them whatever the clocks did. */
function dayNumber(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

/** A session with its local day and sport, worked out once for every stretch it may fall in. */
interface DatedActivity {
  activity: TrainingHubActivity;
  day: number;
  sport: SportColorCategory;
}

/** The sessions that have a start; one without is in no stretch of days. */
function datedActivities(activities: readonly TrainingHubActivity[]): DatedActivity[] {
  return activities.flatMap((activity) => {
    const at = activityStartTimeMs(activity);
    return at === undefined
      ? []
      : [{ activity, day: dayNumber(new Date(at)), sport: sportColorCategory(activity.sportType) }];
  });
}

/**
 * One sport's average as its own screen states it: Running's pace over all its time, Cycling's
 * speed over the time that recorded distance, Swimming's pace over the swimming.
 */
function periodAverage(
  sport: MacWidgetTrainingSport,
  sessions: readonly TrainingHubActivity[],
  input: MacWidgetInput
): MacWidgetTrainingPeriod["pace"] {
  const { unitSystem } = input;
  if (sport === "run") {
    const pace = totalsPaceSecondsPerKm(summariseRuns(sessions));
    return pace === undefined ? undefined : { label: t("activity.m.avgPace"), value: formatPaceSecondsPerKm(pace, unitSystem) };
  }
  if (sport === "bike") {
    const speed = totalsSpeedKmh(summariseRides(sessions));
    return speed === undefined ? undefined : { label: t("activity.m.avgSpeed"), value: formatSpeedValue(speed, unitSystem) };
  }
  if (sport === "swim") {
    const pace = swimmingPaceOf(sessions, input.summaries ?? NO_SUMMARIES);
    return pace === undefined ? undefined : { label: t("activity.m.avgPace"), value: formatPer100(pace, unitSystem) };
  }
  return undefined;
}

/**
 * The `days` days ending on `day`, today included, every sport or one, added up as Activities
 * adds a filtered list (`summariseActivities`, in the chosen load). Rolling days, not calendar
 * months: "the last 30 days" read on 10 December reaches back to 11 November.
 */
function trainingPeriod(
  day: Date,
  days: MacWidgetTrainingDays,
  sport: MacWidgetTrainingSport,
  dated: readonly DatedActivity[],
  input: MacWidgetInput
): MacWidgetTrainingPeriod {
  const { unitSystem, loadSource } = input;
  const last = dayNumber(day);
  const chosen = dated.filter(
    (entry) => entry.day > last - days && entry.day <= last && (sport === "all" || entry.sport === sport)
  );
  const sessions = chosen.map((entry) => entry.activity);
  const totals = summariseActivities(sessions, loadSource);
  const load = loadCount(totals.trainingLoad);
  const first = new Date(day.getFullYear(), day.getMonth(), day.getDate() - (days - 1));
  const dates = new Intl.DateTimeFormat(
    getIntlLocale(),
    days === 365 ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" }
  ).formatRange(first, day);
  const pace = sport === "all" ? undefined : periodAverage(sport, sessions, input);
  const columns = sport === "all" || days === 7 ? undefined : periodColumns(chosen, last, days, loadSource);
  const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const strength = sport === "strength" ? input.strength?.window(first.getTime(), tomorrow, days) : undefined;
  return {
    days,
    sport,
    dates,
    count: totals.count,
    sessions: plural("activity.sessions", totals.count),
    time: formatDurationSpan(totals.duration),
    // A swim's distance as Swimming says it, in metres or yards.
    ...(totals.distance > 0 ? { distance: formatDistanceMeters(totals.distance, unitSystem, sport === "swim") } : {}),
    ...(totals.elevationGain > 0 ? { elevation: formatElevationMeters(totals.elevationGain, unitSystem) } : {}),
    ...(load ? { load } : {}),
    daysTrained: totals.activeDays,
    ...(pace ? { pace } : {}),
    ...(columns ? { columns } : {}),
    ...(strength?.muscles ? { muscles: strength.muscles } : {}),
    ...(strength?.worked.length ? { worked: strength.worked.slice(0, MAC_WIDGET_WORKED) } : {}),
    sports: sport === "all" ? sportShares(chosen, totals.sports, unitSystem) : []
  };
}

/**
 * Every sport's share of a stretch, most time first, each with its own distance, load (the
 * chosen one, as `summariseActivities` adds it) and ascent, and every figure as a number for the
 * widget to weigh the sports by the one it focuses on.
 */
function sportShares(
  chosen: readonly DatedActivity[],
  sports: ReturnType<typeof summariseActivities>["sports"],
  unitSystem: UnitSystem
): MacWidgetTrainingPeriod["sports"] {
  const covered = new Map<SportColorCategory, { distance: number; ascent: number }>();
  for (const { activity, sport } of chosen) {
    const sum = covered.get(sport) ?? { distance: 0, ascent: 0 };
    sum.distance += activity.distance ?? 0;
    sum.ascent += activity.elevationGain ?? 0;
    covered.set(sport, sum);
  }
  return sports.map((total) => {
    const { distance, ascent } = covered.get(total.category) ?? { distance: 0, ascent: 0 };
    const load = loadCount(total.trainingLoad);
    return {
      sport: total.category,
      name: SPORT_COLOR_LABELS[total.category],
      seconds: Math.round(total.duration),
      sessions: plural("activity.sessions", total.count),
      time: formatDurationSpan(total.duration),
      ...(distance > 0 ? { distance: formatDistanceMeters(distance, unitSystem, total.category === "swim") } : {}),
      ...(load ? { load } : {}),
      ...(ascent > 0 ? { ascent: formatElevationMeters(ascent, unitSystem) } : {}),
      amounts: {
        time: Math.round(total.duration),
        distance: Math.round(distance),
        sessions: total.count,
        load: Math.round(activityLoadTotal(total.trainingLoad)),
        ascent: Math.round(ascent)
      }
    };
  });
}

/** A summed load as a number to weigh by; nothing recorded is none. */
function activityLoadTotal(load: number | undefined): number {
  return Number.isFinite(load) && (load ?? 0) > 0 ? (load as number) : 0;
}

/** Weekly columns over a year: 52 weeks, the oldest taking the day left over. */
const YEAR_COLUMNS = 52;

/** A session's share of each figure a column may be drawn in, in the chosen load. */
function sessionAmounts(activity: TrainingHubActivity, loadSource: StrengthLoadSource): Record<MacWidgetTrainingMetric, number> {
  return {
    time: activity.duration ?? 0,
    distance: activity.distance ?? 0,
    sessions: 1,
    load: activityLoadTotal(activityLoad(activity, loadSource)),
    ascent: activity.elevationGain ?? 0
  };
}

/**
 * The tallest column's height: one base-36 digit a column, "0" to "z". A column with anything
 * in it is at least 1.
 */
const COLUMN_TOP = 35;

/**
 * One sport's stretch in columns, oldest first, in every figure it holds any of: 30 days one a
 * day; 365 one a week, the newest ending on the last day (a week has none: its figures take their
 * room). Each figure's columns are heights of its tallest, all the widget draws, written one digit
 * a column ("0z05…"): a year of them, read on each of a week of days in five figures for four
 * sports, is most of a snapshot. A figure all zero is left out.
 */
function periodColumns(
  chosen: readonly DatedActivity[],
  last: number,
  days: MacWidgetTrainingDays,
  loadSource: StrengthLoadSource
): MacWidgetTrainingPeriod["columns"] {
  const weekly = days === 365;
  const count = weekly ? YEAR_COLUMNS : days;
  const sums = Object.fromEntries(
    MAC_WIDGET_TRAINING_METRICS.map((metric) => [metric, new Array<number>(count).fill(0)])
  ) as Record<MacWidgetTrainingMetric, number[]>;
  for (const { activity, day } of chosen) {
    const back = last - day;
    const index = weekly ? Math.max(0, YEAR_COLUMNS - 1 - Math.floor(back / 7)) : days - 1 - back;
    const amounts = sessionAmounts(activity, loadSource);
    for (const metric of MAC_WIDGET_TRAINING_METRICS) sums[metric][index] += amounts[metric];
  }
  const columns: MacWidgetTrainingPeriod["columns"] = {};
  for (const metric of MAC_WIDGET_TRAINING_METRICS) {
    const top = Math.max(...sums[metric]);
    if (!(top > 0)) continue;
    columns[metric] = sums[metric]
      .map((value) => (value > 0 ? Math.max(1, Math.round((value / top) * COLUMN_TOP)) : 0).toString(36))
      .join("");
  }
  return columns;
}

/** Personal's Running fitness, once COROS's dashboard has been read. */
function runningFitness(input: MacWidgetInput): MacWidgetRunningFitness | undefined {
  const dashboard = input.snapshot?.dashboard ?? null;
  if (!dashboard) return undefined;
  const predictor = dashboard.racePredictor ?? null;
  const score = predictor?.staminaLevel;
  return {
    ...(hasFitnessValue(score) ? { score, scoreText: formatOptionalNumber(score) } : {}),
    levels: [...FITNESS_LEVEL_BOUNDS],
    abilities: runningFitnessAbilities(predictor, dashboard, input.unitSystem).map((ability) => ({
      name: ability.label,
      score: ability.value as number,
      text: formatOptionalNumber(ability.value)
    }))
  };
}

/** `value` to `places` decimal places. */
function roundTo(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

/** Personal's Running engine as it reads on one day; none before COROS has stated a VO2 max. */
function runningEngine(day: Date, input: MacWidgetInput, readings: readonly Vo2Reading[]): MacWidgetRunningEngine | undefined {
  const latest = readings.at(-1);
  if (!latest) return undefined;
  const key = getLocalHappenDayKey(day);
  const trend = buildVo2Trend([...readings], key);
  const edges = vo2LevelEdges(ageOnDay(input.athlete?.birthday, key), athleteSex(input.athlete?.sex));
  const level = vo2LevelOf(latest.value, edges);
  return {
    day: key,
    value: Math.round(latest.value),
    position: vo2DialPosition(latest.value, edges),
    level: VO2_LEVELS.indexOf(level) + 1,
    levelName: VO2_LEVEL_NAMES[level],
    ...(trend?.lastStep !== undefined
      ? {
          lastStep: t("activity.vo2.ago", {
            delta: formatSignedDelta(trend.lastStep),
            duration: formatPlateauDuration(trend.daysAtCurrent)
          })
        }
      : {}),
    updated: formatHappenDayLabel(latest.happenDay),
    ...(trend
      ? {
          trend: {
            span: t("activity.vo2.last", { span: formatTrendSpan(trend.spanDays) }),
            delta: formatSignedDelta(trend.delta),
            direction: Math.sign(trend.delta),
            // Four places are a hundredth of a point on the bar; a float's eighteen were most of a
            // long history's snapshot.
            plateaus: trend.plateaus.map((plateau) => ({
              value: plateau.value,
              share: roundTo(plateau.share, 4),
              strength: roundTo(plateauStrength(trend, plateau.value), 4)
            }))
          }
        }
      : {})
  };
}

/**
 * Whether what COROS holds has been read well enough to hand on. Signing back in at start-up is
 * neither signed in nor out yet; a list that failed is empty, and sent it would tell the widget
 * there is no session and no plan done, over what it had.
 */
export function macWidgetReadSettled(
  status: Pick<TrainingHubStatus, "authenticated" | "restoring"> | null,
  snapshotStatus: TrainingHubLoadStatus,
  activitiesStatus: TrainingHubLoadStatus
): boolean {
  if (status === null || (status.restoring && !status.authenticated)) return false;
  return !status.authenticated || (snapshotStatus === "ready" && activitiesStatus === "ready");
}

export function buildMacWidgetSnapshot(input: MacWidgetInput): MacWidgetSnapshot {
  const base: MacWidgetSnapshot = {
    version: MAC_WIDGET_SNAPSHOT_VERSION,
    locale: getIntlLocale(),
    labels: labels(),
    signedIn: input.signedIn,
    sportColors: input.sportColors
  };
  if (!input.signedIn) return base;
  const { now } = input;
  const newestOf = newestBySport(input.activities);
  // The newest of any sport is also the newest of its own: read once.
  const read = new Map<string, MacWidgetLastSession | undefined>();
  const readSession = (activity: TrainingHubActivity | undefined) => {
    if (!activity) return undefined;
    if (!read.has(activity.activityId)) read.set(activity.activityId, lastSession(input, activity));
    return read.get(activity.activityId);
  };
  const latest = readSession(newestOf.all);
  const latestOfSports: MacWidgetSnapshot["lastSessions"] = {};
  for (const sport of MAC_WIDGET_ONE_SPORTS) {
    const session = readSession(newestOf[sport]);
    if (session) latestOfSports[sport] = session;
  }
  // From today, a week of days; noon, so a day that gains or loses an hour is still that day.
  const days = Array.from({ length: MAC_WIDGET_DAYS }, (_, offset) =>
    offset === 0 ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12)
  );
  const fitness = runningFitness(input);
  // COROS's days, where VO2 max is stated, once read: until then nothing, never "none yet".
  const daysRead = Boolean(input.snapshot?.dailyMetrics || input.snapshot?.analytics);
  const vo2 = vo2Readings(input.snapshot);
  const engine = days
    .map((day) => runningEngine(day, input, vo2))
    .filter((reading): reading is MacWidgetRunningEngine => reading !== undefined);
  const dated = datedActivities(input.activities);
  const training: MacWidgetTrainingDay[] = days.map((day) => ({
    day: getLocalHappenDayKey(day),
    periods: MAC_WIDGET_TRAINING_SPORTS.flatMap((sport) =>
      MAC_WIDGET_TRAINING_DAYS.map((length) => trainingPeriod(day, length, sport, dated, input))
    )
  }));
  const weekSource = weekDays(input);
  return {
    ...base,
    readiness: readiness(input),
    comingUp: days.map((day) => comingUpDay(day, input)),
    // Each day's own week: a plan left undone drops off its day, and Monday starts the next.
    week: days.map((day) => week(day, input, weekSource)),
    ...(input.hall ? { labours: labours(input.hall) } : {}),
    ...(latest ? { lastSession: latest } : {}),
    lastSessions: latestOfSports,
    training,
    ...(fitness ? { runningFitness: fitness } : {}),
    // Read, with no VO2 max from COROS: an empty list, which the widget says as such.
    ...(daysRead ? { runningEngine: engine } : {})
  };
}
