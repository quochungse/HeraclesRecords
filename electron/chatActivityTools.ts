import { recoveryFigures } from "./heartRateRecovery";
import { summarizeActivityWindow, type ActivityWindow } from "./activityMetrics";
import {
  activityReading,
  formatSwimPace,
  readsMovement,
  readsSpeed,
  swimPacePer100,
  type ActivityReading
} from "./activityReading";
import { dayKey, isoDay, isoFromDayKey, padTwo } from "./chatDayKeys";
import { sessionSetsCardExercises, sessionSetsHeartRate } from "./sessionSets";
import { isRecoveryLap, lapSections } from "./lapSections";
import {
  compareZoneSeconds,
  comparedFigures,
  distanceDifference,
  isRun,
  paceDifference,
  pairInOrder,
  repsOfRun,
  type CompareFactId,
  type ComparedRun,
  type RunRep
} from "./runCompare";
import { repeatFormat, type RepLength } from "./sessionIntensity";
import { getStoredTrainingActivity, readTrainingActivityFeelTypes } from "./database";
import { getStrengthLoadSource, heraclesLoadFor, withHeraclesLoads, withPlannedHeraclesLoads } from "./heraclesLoadService";
import {
  getTrainingHubStatus,
  getTrainingHubActivityDetail,
  listTrainingHubActivities,
  downsampleActivitySeries,
  formatActivitySeriesForChat,
  lastKnownCorosHrZoneType
} from "./trainingHubService";
import type {
  ActivityHrTrendPreview,
  ActivityVisualLapPoint,
  ActivityVisualPreview,
  CorosMcpTool,
  HeraclesLoad,
  SessionSet,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  TrainingHubActivityDynamics,
  TrainingHubActivityEffect,
  TrainingHubActivityLap,
  TrainingHubActivitySeriesPoint,
  TrainingHubActivityWeather,
  TrainingHubActivityZoneBucket,
  TrainingHubTrackPoint,
  UnitSystem
} from "./types";
import {
  distanceUnit,
  elevationUnit,
  formatDistanceValue,
  formatElevationValue,
  formatPaceValue,
  formatSpeedValue,
  formatWeightValue,
  kmhToDisplaySpeed,
  metersToElevation,
  secondsPerKmToDisplayPace,
  speedUnit,
  swimDistanceUnit
} from "./unitSystem.js";

export const CHAT_ACTIVITY_TOOL_NAMES = [
  "list_recent_activities",
  "get_activity_detail"
] as const;

export type ChatActivityToolName = (typeof CHAT_ACTIVITY_TOOL_NAMES)[number];

const MAX_LAPS = 50;
/** Runs one call sets the activity against. */
const MAX_COMPARED = 3;

/**
 * Points the card's elevation profile keeps. The chart is 140px tall and at
 * most ~600px wide, so this is ≤ 5px a point, and the track it comes from is
 * ~400 points of lat/lon the card never draws.
 */
const ELEVATION_PROFILE_POINTS = 120;

/**
 * The parts of `get_activity_detail` the coach can ask for. The summary — date,
 * pace, HR, climb, load, training effect, weather and the form averages — is
 * always sent; everything here is on request, so comparing five activities can
 * cost five summaries rather than five lap tables and five elevation profiles.
 */
export const ACTIVITY_DETAIL_SECTIONS = [
  "laps",
  "zones",
  "trend",
  "elevation",
  "strength",
  "series"
] as const;

export type ActivityDetailSection = (typeof ACTIVITY_DETAIL_SECTIONS)[number];

/** Everything but the sample table, which is ~60 rows and rarely needed. */
export const DEFAULT_ACTIVITY_DETAIL_SECTIONS: ReadonlySet<ActivityDetailSection> =
  new Set(ACTIVITY_DETAIL_SECTIONS.filter((section) => section !== "series"));

/**
 * Sport families the activity list can be narrowed to. Families rather than
 * COROS codes, because "my runs" means road, indoor, trail and track alike and
 * a model asked to list four codes gets one of them wrong.
 */
export const ACTIVITY_SPORT_FAMILIES = [
  "run",
  "bike",
  "swim",
  "strength",
  "walk_hike",
  "other"
] as const;

export type ActivitySportFamily = (typeof ACTIVITY_SPORT_FAMILIES)[number];

const SPORT_FAMILY_LABELS: Record<ActivitySportFamily, string> = {
  run: "Run",
  bike: "Bike",
  swim: "Swim",
  strength: "Strength",
  walk_hike: "Walk/Hike",
  other: "Other"
};

/** Undated lists stay short; a dated one is asked for a whole period. */
const DEFAULT_UNDATED_LIMIT = 10;
const MAX_UNDATED_LIMIT = 25;
const DEFAULT_DATED_LIMIT = 50;
/** One COROS page. A period with more than this says so rather than paging on. */
const MAX_DATED_LIMIT = 100;
/** A period read week by week states no rows, so it may read further. */
const MAX_WEEKLY_ACTIVITIES = 300;

export function isChatActivityTool(name: string): name is ChatActivityToolName {
  return (CHAT_ACTIVITY_TOOL_NAMES as readonly string[]).includes(name);
}

export function getChatActivityTools(): CorosMcpTool[] {
  const hubStatus = getTrainingHubStatus();
  if (!hubStatus.authenticated) {
    return [];
  }

  // Descriptions travel with every request round, so they say what the tool
  // returns and when to reach for it, and leave the field list to the output.
  return [
    {
      name: "list_recent_activities",
      description:
        "List COROS activities: activity_id, sport_type, local start, distance, " +
        "duration, HR, training load and climb; a strength session also states its " +
        "Heracles load where it differs, and a session the athlete rated on the watch how it felt. With start_date (and optionally " +
        "end_date) it returns every activity in that period plus per-sport totals — " +
        "use this for a week or block review instead of paging. Without dates it " +
        "returns the most recent ones; the snapshot already lists the latest 8. " +
        "With group_by=week it returns each week's totals per sport instead of the rows — " +
        "the volume trend across a block in one read. " +
        "min/max_km and min/max_minutes find sessions by length (e.g. every run over 15 km).",
      inputSchema: {
        type: "object",
        properties: {
          start_date: {
            type: "string",
            description: "First day, YYYYMMDD. Returns the whole period up to end_date."
          },
          end_date: {
            type: "string",
            description: "Last day, YYYYMMDD, inclusive. Defaults to today."
          },
          sport: {
            type: "string",
            enum: [...ACTIVITY_SPORT_FAMILIES],
            description:
              "Keep one sport family (run includes indoor, trail and track)."
          },
          limit: {
            type: "number",
            description:
              `Max activities: default ${DEFAULT_UNDATED_LIMIT} (max ${MAX_UNDATED_LIMIT}) ` +
              `without dates, ${DEFAULT_DATED_LIMIT} (max ${MAX_DATED_LIMIT}) with dates.`
          },
          page: {
            type: "number",
            description:
              "Page of the plain most-recent list (default 1). Ignored with " +
              "dates or sport — narrow those with start_date/end_date."
          },
          group_by: {
            type: "string",
            enum: ["week"],
            description: "Totals per week (Monday to Sunday) and sport, no rows. Needs start_date."
          },
          min_km: { type: "number" },
          max_km: { type: "number" },
          min_minutes: { type: "number" },
          max_minutes: { type: "number" }
        }
      }
    },
    {
      name: "get_activity_detail",
      description:
        "One activity in depth. Always returns the summary: local start and " +
        "weekday, pace or speed, grade-adjusted pace, HR, ascent/descent, load, " +
        "aerobic/anaerobic training effect, VO2max, weather, heart rate 1 and 2 " +
        "min after the stop, gear and watch, and the average and " +
        "peak of cadence, stride, ground contact, vertical oscillation/ratio and " +
        "power. Optional sections: laps (per-lap table with structured-workout " +
        "phase), zones (this activity's HR zone time), trend (first → last third " +
        "drift of pace, HR and form), elevation (8-segment profile), strength " +
        "(sets × reps × load), series (~60-sample table; large); a strength " +
        "session also states its Heracles Training Load. Default: every " +
        "section except series. Request only the sections the question needs. " +
        "Pass window for one stretch's pace, HR, cadence, power and climb.",
      inputSchema: {
        type: "object",
        properties: {
          activity_id: {
            type: "string",
            description: "COROS activity ID (labelId)"
          },
          sport_type: {
            type: "number",
            description:
              "COROS sport type code. Optional for an activity already listed by " +
              "the snapshot or list_recent_activities."
          },
          sections: {
            type: "array",
            uniqueItems: true,
            items: { type: "string", enum: [...ACTIVITY_DETAIL_SECTIONS] },
            description:
              "Sections to include besides the summary. Omit for all but series."
          },
          chart: {
            type: "boolean",
            description:
              "true to also show the athlete this activity's chart — when the answer is about this activity " +
              "itself (a review, a debrief, how one session went). false when the activity is only " +
              "evidence for something else, such as setting a target or writing a workout."
          },
          window: {
            type: "object",
            properties: {
              unit: { type: "string", enum: ["minutes", "km"] },
              from: { type: "number", description: "From the start; negative counts from the end (-5 = the last 5)." },
              to: { type: "number", description: "Omit for the end." }
            },
            required: ["unit", "from"],
            description: "A stretch on activity time (pauses out) or distance, e.g. the last 5 km."
          },
          compare_with: {
            type: "array",
            items: { type: "string" },
            maxItems: MAX_COMPARED,
            description:
              "Runs only: activity_ids of other runs to set this one against, read here instead of one by one. " +
              "Adds each one's figures with the difference, reps side by side and zone times."
          }
        },
        // `chart` is asked of every call: left optional, a review of one
        // session was read without it and answered with no chart.
        required: ["activity_id", "chart"]
      }
    }
  ];
}

export interface ChatActivityToolCallbacks {
  onActivityVisual?: (preview: ActivityVisualPreview) => void;
  requestId?: string;
  unitSystem?: UnitSystem;
}

export async function handleChatActivityTool(
  name: ChatActivityToolName,
  args: Record<string, unknown>,
  callbacks?: ChatActivityToolCallbacks
): Promise<string> {
  if (name === "list_recent_activities") {
    return handleListRecentActivities(args, callbacks?.unitSystem ?? "metric");
  }
  return handleGetActivityDetail(args, callbacks);
}

export interface ActivityListWindow {
  /** YYYYMMDD, inclusive. */
  startDay: string;
  /** YYYYMMDD, inclusive. */
  endDay: string;
}

function parseDayArgument(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || String(value).trim() === "") {
    return undefined;
  }
  const day = String(value).trim().replace(/-/g, "");
  if (!/^\d{8}$/.test(day)) {
    throw new Error(`${field} must be YYYYMMDD.`);
  }
  return day;
}

/**
 * The period a dated list covers, or undefined for the plain "most recent"
 * list. `end_date` alone is not a period — it has no start — so it is refused
 * rather than guessed at.
 */
export function parseActivityListWindow(
  args: Record<string, unknown>,
  today: Date = new Date()
): ActivityListWindow | undefined {
  const startDay = parseDayArgument(args.start_date ?? args.startDate, "start_date");
  const endArg = parseDayArgument(args.end_date ?? args.endDate, "end_date");
  if (!startDay) {
    if (endArg) {
      throw new Error("end_date needs a start_date.");
    }
    return undefined;
  }
  const endDay = endArg ?? dayKey(today);
  if (endDay < startDay) {
    throw new Error("end_date is before start_date.");
  }
  return { startDay, endDay };
}

/** Bounds on an activity's length. Distances in metres, times in seconds. */
export interface ActivityLengthFilter {
  minMeters?: number;
  maxMeters?: number;
  minSeconds?: number;
  maxSeconds?: number;
}

export function parseActivityLengthFilter(args: Record<string, unknown>): ActivityLengthFilter | undefined {
  const bound = (value: unknown, scale: number) => {
    if (value === undefined || value === null || String(value).trim() === "") return undefined;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number * scale : undefined;
  };
  const filter: ActivityLengthFilter = {
    minMeters: bound(args.min_km, 1000),
    maxMeters: bound(args.max_km, 1000),
    minSeconds: bound(args.min_minutes, 60),
    maxSeconds: bound(args.max_minutes, 60)
  };
  const set = Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== undefined));
  return Object.keys(set).length > 0 ? (set as ActivityLengthFilter) : undefined;
}

function matchesLength(activity: TrainingHubActivity, filter: ActivityLengthFilter): boolean {
  const within = (value: number | undefined, min?: number, max?: number) =>
    (min === undefined && max === undefined) ||
    (value !== undefined && (min === undefined || value >= min) && (max === undefined || value <= max));
  return (
    within(activity.distance, filter.minMeters, filter.maxMeters) &&
    within(activity.duration, filter.minSeconds, filter.maxSeconds)
  );
}

function describeLength(filter: ActivityLengthFilter, unitSystem: UnitSystem): string {
  const range = (min: string | undefined, max: string | undefined) =>
    min && max ? `${min}–${max}` : min ? `≥ ${min}` : `≤ ${max}`;
  return [
    filter.minMeters !== undefined || filter.maxMeters !== undefined
      ? range(
          filter.minMeters !== undefined ? formatDistanceValue(filter.minMeters, unitSystem) : undefined,
          filter.maxMeters !== undefined ? formatDistanceValue(filter.maxMeters, unitSystem) : undefined
        )
      : undefined,
    filter.minSeconds !== undefined || filter.maxSeconds !== undefined
      ? range(
          filter.minSeconds !== undefined ? `${Math.round(filter.minSeconds / 60)} min` : undefined,
          filter.maxSeconds !== undefined ? `${Math.round(filter.maxSeconds / 60)} min` : undefined
        )
      : undefined
  ]
    .filter(Boolean)
    .join(", ");
}

export function parseActivitySportFamily(value: unknown): ActivitySportFamily | undefined {
  const family = String(value ?? "").trim().toLowerCase();
  return (ACTIVITY_SPORT_FAMILIES as readonly string[]).includes(family)
    ? (family as ActivitySportFamily)
    : undefined;
}

export function activitySportFamily(
  sportType: number | undefined,
  sportName?: string
): ActivitySportFamily {
  const name = (sportName ?? "").toLowerCase();
  if ((sportType !== undefined && sportType >= 100 && sportType <= 103) || /\brun/.test(name)) {
    return "run";
  }
  if (isCyclingActivity(sportType, sportName)) {
    return "bike";
  }
  if (isSwimActivity(sportType, sportName)) {
    return "swim";
  }
  if (sportType === 402 || /strength/.test(name)) {
    return "strength";
  }
  if (sportType === 104 || sportType === 105 || sportType === 900 || /walk|hike/.test(name)) {
    return "walk_hike";
  }
  return "other";
}

/** Which sections a detail call asked for. Accepts an array or "laps, zones". */
export function parseActivityDetailSections(
  args: Record<string, unknown>
): Set<ActivityDetailSection> {
  const raw = args.sections;
  const requested = (
    Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : []
  )
    .map((value) => String(value).trim().toLowerCase())
    .filter((value): value is ActivityDetailSection =>
      (ACTIVITY_DETAIL_SECTIONS as readonly string[]).includes(value)
    );
  const sections = new Set<ActivityDetailSection>(
    requested.length > 0 ? requested : DEFAULT_ACTIVITY_DETAIL_SECTIONS
  );
  // The pre-sections flag, still honoured for transcripts that carry it.
  if (args.include_series === true || args.includeSeries === true) {
    sections.add("series");
  }
  return sections;
}

async function handleListRecentActivities(
  args: Record<string, unknown>,
  unitSystem: UnitSystem
): Promise<string> {
  const window = parseActivityListWindow(args);
  const sport = parseActivitySportFamily(args.sport);
  const length = parseActivityLengthFilter(args);
  const byWeek = String(args.group_by ?? args.groupBy ?? "").trim().toLowerCase() === "week";
  if (byWeek && !window) {
    throw new Error("group_by needs a start_date.");
  }
  const sourceLimit = byWeek ? MAX_WEEKLY_ACTIVITIES : MAX_DATED_LIMIT;
  // A search by length reads as a period does: the rows that match, not a page.
  const limit = window || length
    ? Math.min(Math.max(Number(args.limit) || DEFAULT_DATED_LIMIT, 1), MAX_DATED_LIMIT)
    : Math.min(Math.max(Number(args.limit) || DEFAULT_UNDATED_LIMIT, 1), MAX_UNDATED_LIMIT);
  // A sport filter has no page. The filter is applied here, over one COROS
  // page, so "page 2" would hand back activities 101–200 rather than the next
  // ten of that sport — dates are how a filtered list is moved.
  const page = window || sport || length ? 1 : Math.max(Number(args.page) || 1, 1);

  try {
    // A sport filter is applied here, not by COROS, so an undated filtered list
    // reads one full page to have enough of that sport to fill `limit`.
    const fetched = withCoachFeels(withCoachHeraclesLoads(
      window
        ? await listTrainingHubActivities(1, sourceLimit, window.startDay, window.endDay)
        : await listTrainingHubActivities(page, sport || length ? MAX_DATED_LIMIT : limit)
    ));
    return formatActivityListForChat(fetched, unitSystem, {
      ...(window ? { window } : {}),
      ...(sport ? { sport } : {}),
      ...(length ? { length } : {}),
      ...(!window && (sport || length) && fetched.length >= MAX_DATED_LIMIT
        ? { searchedLatest: fetched.length }
        : {}),
      limit,
      ...(byWeek ? { byWeek } : {}),
      truncatedAtSource: window !== undefined && fetched.length >= sourceLimit
    });
  } catch (caught) {
    throw formatActivityToolError("list_recent_activities", caught);
  }
}

export interface ActivityListFormatOptions {
  window?: ActivityListWindow;
  sport?: ActivitySportFamily;
  length?: ActivityLengthFilter;
  limit: number;
  /** Each week's totals instead of the rows; a dated list only. */
  byWeek?: boolean;
  /** COROS returned a full page for the period, so there may be more. */
  truncatedAtSource?: boolean;
  /** An undated filter searched only this many of the latest activities. */
  searchedLatest?: number;
}

/**
 * The activity list as the coach reads it. A dated list ends with totals per
 * sport family: "how much did I run last week" is a sum over the rows, and a
 * sum the tool has already taken is one the model cannot get wrong.
 */
export function formatActivityListForChat(
  fetched: TrainingHubActivity[],
  unitSystem: UnitSystem,
  options: ActivityListFormatOptions
): string {
  const matching = fetched.filter(
    (activity) =>
      (!options.sport ||
        activitySportFamily(activity.sportType, activity.sportName) === options.sport) &&
      (!options.length || matchesLength(activity, options.length))
  );
  const shown = matching.slice(0, options.limit);

  const scope = [
    options.window
      ? `${isoFromDayKey(options.window.startDay)} → ${isoFromDayKey(options.window.endDay)}`
      : "most recent",
    options.sport ? `${SPORT_FAMILY_LABELS[options.sport]} only` : undefined,
    options.length ? describeLength(options.length, unitSystem) : undefined
  ]
    .filter(Boolean)
    .join(", ");

  if (shown.length === 0) {
    return `No activities found (${scope}).`;
  }

  if (options.byWeek && options.window) {
    return formatActivityWeeks(matching, unitSystem, scope, options.truncatedAtSource === true);
  }

  const lines = [
    `Activities (${scope}): ${shown.length}` +
      (matching.length > shown.length ? ` of ${matching.length} shown` : ""),
    ...shown.map((activity) => formatActivityListLine(activity, unitSystem))
  ];

  if (options.searchedLatest) {
    lines.push(
      `Searched the latest ${options.searchedLatest} activities only; pass start_date to search further back.`
    );
  }

  if (options.truncatedAtSource) {
    lines.push(
      "COROS returned a full page for this period, so older activities in it may be " +
        "missing — narrow the dates to see them."
    );
  }

  if (options.window || shown.length > 1) {
    // A dated list is a period, so its totals are the period's: every activity
    // in it, not only the rows `limit` let through. An undated list has no
    // period to total, only the rows on show.
    const counted = options.window ? matching : shown;
    lines.push(
      "",
      counted.length > shown.length
        ? `Totals (all ${counted.length} in the period):`
        : "Totals:",
      ...formatActivityTotals(counted, unitSystem)
    );
  }

  lines.push(
    "",
    "get_activity_detail takes an activity_id from this list for laps, zones and form."
  );
  return lines.join("\n");
}

/** The Monday (`yyyyMMdd`) of the local week an activity started in. */
function weekStartKey(startTime: number): string {
  const date = new Date(startTime * 1000);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dayKey(date);
}

/**
 * A period as its weeks: per-sport totals for each, oldest first, then the
 * period's. "How has my volume moved" is twelve sums over a hundred rows, and
 * the rows are what the model would otherwise add up.
 */
function formatActivityWeeks(
  activities: TrainingHubActivity[],
  unitSystem: UnitSystem,
  scope: string,
  truncatedAtSource: boolean
): string {
  const weeks = new Map<string, TrainingHubActivity[]>();
  for (const activity of activities) {
    if (!activity.startTime) continue;
    const week = weekStartKey(activity.startTime);
    const held = weeks.get(week);
    if (held) held.push(activity);
    else weeks.set(week, [activity]);
  }
  const lines = [`Activities by week (${scope}): ${activities.length}. Weeks run Monday to Sunday; a week with no activity is not listed.`];
  for (const week of [...weeks.keys()].sort()) {
    lines.push("", `Week of ${isoFromDayKey(week)}:`, ...formatActivityTotals(weeks.get(week) ?? [], unitSystem));
  }
  if (truncatedAtSource) {
    lines.push(
      "",
      "COROS returned as many activities as one read takes, so the oldest weeks may be short — narrow the dates."
    );
  }
  lines.push("", "Whole period:", ...formatActivityTotals(activities, unitSystem));
  return lines.join("\n");
}

function formatActivityTotals(
  activities: TrainingHubActivity[],
  unitSystem: UnitSystem
): string[] {
  const groups = new Map<
    ActivitySportFamily,
    { count: number; duration: number; distance: number; load: number; heraclesLoad: number; climb: number }
  >();
  for (const activity of activities) {
    const family = activitySportFamily(activity.sportType, activity.sportName);
    const group = groups.get(family) ?? {
      count: 0,
      duration: 0,
      distance: 0,
      load: 0,
      heraclesLoad: 0,
      climb: 0
    };
    group.count += 1;
    group.duration += activity.duration ?? 0;
    group.distance += activity.distance ?? 0;
    group.load += activity.trainingLoad ?? 0;
    group.heraclesLoad += activity.heraclesLoad?.value ?? activity.trainingLoad ?? 0;
    group.climb += activity.elevationGain ?? 0;
    groups.set(family, group);
  }

  const describe = (
    label: string,
    group: { count: number; duration: number; distance: number; load: number; heraclesLoad: number; climb: number },
    swim: boolean
  ): string =>
    [
      `${label}: ${group.count}`,
      group.duration > 0 ? formatDurationSeconds(group.duration) : undefined,
      // Distance is summed within a family only: a pool's metres added to a
      // ride's kilometres is a number that means nothing.
      group.distance > 0 && label !== "All"
        ? formatDistanceValue(group.distance, unitSystem, { swim })
        : undefined,
      group.load > 0 ? `load ${Math.round(group.load)}` : undefined,
      Math.round(group.heraclesLoad) !== Math.round(group.load)
        ? `Heracles load ${Math.round(group.heraclesLoad)}`
        : undefined,
      group.climb > 0 ? `+${formatElevationValue(group.climb, unitSystem)}` : undefined
    ]
      .filter(Boolean)
      .join(" · ");

  const rows = [...groups.entries()]
    .sort((left, right) => right[1].duration - left[1].duration)
    .map(([family, group]) =>
      `- ${describe(SPORT_FAMILY_LABELS[family], group, family === "swim")}`
    );

  if (groups.size > 1) {
    const all = [...groups.values()].reduce(
      (total, group) => ({
        count: total.count + group.count,
        duration: total.duration + group.duration,
        distance: 0,
        load: total.load + group.load,
        heraclesLoad: total.heraclesLoad + group.heraclesLoad,
        climb: total.climb + group.climb
      }),
      { count: 0, duration: 0, distance: 0, load: 0, heraclesLoad: 0, climb: 0 }
    );
    rows.push(`- ${describe("All", all, false)}`);
  }

  return rows;
}

/**
 * The stored copy of an activity. Every list call — the snapshot, the list tool,
 * the Training screen — writes one, so a detail request almost never needs to
 * fetch a page of fifty just to find the row it is about.
 */
function storedActivity(activityId: string): TrainingHubActivity | undefined {
  try {
    return getStoredTrainingActivity(activityId);
  } catch {
    return undefined;
  }
}

/** One activity's detail, with the list's row for it. `sportType` is COROS's code where the call named it. */
async function readActivity(
  activityId: string,
  namedSportType?: number
): Promise<{ sportType: number; listActivity?: TrainingHubActivity; detail: TrainingHubActivityDetail }> {
  // Only an activity no list has ever returned costs the page fetch it used
  // to cost on every call.
  const listActivity =
    storedActivity(activityId) ??
    (await listTrainingHubActivities(1, 50)).find((activity) => activity.activityId === activityId);
  const sportType = namedSportType ?? listActivity?.sportType;
  if (sportType === undefined || !Number.isFinite(sportType)) {
    throw new Error(
      "sport_type is required for an activity not listed yet. Copy it from " +
        "list_recent_activities or the training snapshot."
    );
  }
  return { sportType, listActivity, detail: await getTrainingHubActivityDetail(activityId, sportType, listActivity) };
}

/** The runs to set an activity against: an array or "id, id", each once, never itself. */
export function parseComparedIds(value: unknown, activityId: string): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const ids = raw.map((id) => String(id ?? "").trim()).filter((id) => id && id !== activityId);
  return [...new Set(ids)];
}

/**
 * The comparisons after an activity's own detail. One that cannot be made says
 * so in its place: the detail in front of it is still the answer.
 */
async function compareRuns(run: ComparedRun, others: string[], unitSystem: UnitSystem): Promise<string> {
  if (!isRun(run.activity.sportType)) {
    return "Not compared: compare_with sets runs against runs, and this activity is not one.";
  }
  const parts: string[] = [];
  for (const id of others.slice(0, MAX_COMPARED)) {
    try {
      const { sportType, listActivity, detail } = await readActivity(id);
      parts.push(
        !isRun(sportType)
          ? `Not compared with ${id}: it is not a run.`
          : !detail.laps.length && !detail.duration && !detail.distance
            ? `Not compared with ${id}: COROS returned no detail for it.`
            : formatRunComparisonForChat(
                run,
                { activity: { ...listActivity, activityId: id, sportType }, detail },
                unitSystem
              )
      );
    } catch (caught) {
      parts.push(`Not compared with ${id}: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }
  if (others.length > MAX_COMPARED) {
    parts.push(`Only the first ${MAX_COMPARED} were compared; not read: ${others.slice(MAX_COMPARED).join(", ")}.`);
  }
  return parts.join("\n\n");
}

/** "6 × 1000 m", "5 × 3:00": a repeat session in a few characters. */
export function repeatInWords(reps: readonly RepLength[]): string {
  const { count, size } = repeatFormat(reps);
  const each =
    size.unit === "meters"
      ? `${Math.max(50, Math.round(size.value / 50) * 50)} m`
      : formatDurationSeconds(size.value < 60 ? size.value : Math.round(size.value / 5) * 5);
  return `${count} × ${each}`;
}

const COMPARED_LABELS: Readonly<Record<CompareFactId, string>> = {
  distance: "Distance",
  time: "Duration",
  pace: "Avg pace",
  effortPace: "Grade-adjusted pace",
  avgHr: "Avg HR",
  maxHr: "Max HR",
  climb: "Ascent",
  load: "Training load",
  cadence: "Cadence",
  temperature: "Temperature"
};

function signedText(value: number, text: string): string {
  return `${value > 0 ? "+" : value < 0 ? "-" : ""}${text}`;
}

/** A figure as Coach reads it, and a difference taken from the two as they are written. */
function comparedText(
  id: CompareFactId,
  unitSystem: UnitSystem
): { text: (value: number) => string; difference: (a: number, b: number) => string } {
  const whole = (unit: string, shown: (value: number) => number = (value) => value) => ({
    text: (value: number) => `${Math.round(shown(value))}${unit}`,
    difference: (a: number, b: number) => {
      const apart = Math.round(shown(a)) - Math.round(shown(b));
      return signedText(apart, `${Math.abs(apart)}${unit}`);
    }
  });
  switch (id) {
    case "distance":
      return {
        text: (value) => formatDistanceValue(value, unitSystem),
        difference: (a, b) => {
          const { value, digits } = distanceDifference(a, b, unitSystem);
          return signedText(value, `${Math.abs(value).toFixed(digits)} ${distanceUnit(unitSystem)}`);
        }
      };
    case "time":
      return {
        text: formatDurationSeconds,
        difference: (a, b) => {
          const apart = Math.round(a) - Math.round(b);
          return signedText(apart, formatDurationSeconds(Math.abs(apart)));
        }
      };
    case "pace":
    case "effortPace":
      return {
        text: (value) => formatPaceSeconds(value, unitSystem),
        difference: (a, b) => {
          const apart = paceDifference(a, b, unitSystem);
          return signedText(apart, `${Math.abs(apart)} s/${distanceUnit(unitSystem)}`);
        }
      };
    case "climb":
      return whole(` ${elevationUnit(unitSystem)}`, (value) => metersToElevation(value, unitSystem));
    case "temperature":
      return whole(" °C");
    case "load":
      return whole("");
    case "cadence":
      return whole(" spm");
    default:
      return whole(" bpm");
  }
}

/**
 * A run set against another as Coach reads it, on the compare page's own
 * figures and reps (`runCompare.ts`). It states and never judges: every rep of
 * either run is set beside its counterpart with its own time, whatever the
 * sizes or the surface, and what that is worth is the coach's to say.
 */
export function formatRunComparisonForChat(a: ComparedRun, b: ComparedRun, unitSystem: UnitSystem = "metric"): string {
  const start = b.detail.startTime ?? b.activity.startTime;
  const name = b.detail.name ?? b.activity.name;
  const lines = [
    `Compared with ${[start ? formatActivityStart(start) : undefined, name ? `"${name}"` : undefined].filter(Boolean).join(" ")}` +
      ` (id ${b.activity.activityId ?? b.detail.activityId}). This run | that run | this minus that:`
  ];

  for (const { id, a: left, b: right } of comparedFigures(a, b)) {
    const { text, difference } = comparedText(id, unitSystem);
    const cells = [left !== undefined ? text(left) : "—", right !== undefined ? text(right) : "—"];
    if (left !== undefined && right !== undefined) cells.push(difference(left, right));
    lines.push(`${COMPARED_LABELS[id]}: ${cells.join(" | ")}`);
  }
  const feels = [a, b].map((run) => (run.activity.activityId ? coachFeelPart(run.activity.activityId) : undefined));
  if (feels.some(Boolean)) lines.push(`Athlete's rating: ${feels.map((feel) => feel ?? "—").join(" | ")}`);

  const own = repsOfRun(a.detail, a.activity.sportType ?? 100);
  const others = repsOfRun(b.detail, b.activity.sportType ?? 100);
  if (own.length > 0 || others.length > 0) {
    const pace = comparedText("pace", unitSystem);
    const hr = comparedText("avgHr", unitSystem);
    const set = (reps: RunRep[]) => (reps.length > 0 ? repeatInWords(reps) : "none");
    const side = (rep: RunRep | undefined) =>
      rep
        ? [
            formatDurationSeconds(rep.seconds),
            rep.pace !== undefined ? `at ${pace.text(rep.pace)}` : undefined,
            rep.avgHr !== undefined ? hr.text(rep.avgHr) : undefined
          ]
            .filter(Boolean)
            .join(" ")
        : "—";
    const { pairs, pairedCount, means } = pairInOrder(own, others);
    lines.push(
      `Reps in order, ${set(own)} | ${set(others)}:`,
      ...pairs.map((pair) => `${pair.number}: ${side(pair.a)} | ${side(pair.b)}`),
      ...(means.pace
        ? [`Mean pace of the first ${pairedCount}: ${pace.text(means.pace.a)} | ${pace.text(means.pace.b)} | ${pace.difference(means.pace.a, means.pace.b)}`]
        : []),
      ...(means.hr
        ? [`Mean HR of the first ${pairedCount}: ${hr.text(means.hr.a)} | ${hr.text(means.hr.b)} | ${hr.difference(means.hr.a, means.hr.b)}`]
        : [])
    );
  }

  const zones = compareZoneSeconds(a.detail, b.detail);
  if (zones) {
    lines.push(
      zones.recounted ? "HR zone time, both counted on this run's zone bounds:" : "HR zone time:",
      ...zones.floors.flatMap((floor, at) =>
        zones.a[at]! > 0 || zones.b[at]! > 0
          ? [
              `Z${at + 1} ${at === 0 ? `<${zones.floors[1]}` : `≥${floor}`} bpm: ` +
                `${formatDurationSeconds(zones.a[at]!)} | ${formatDurationSeconds(zones.b[at]!)}`
            ]
          : []
      )
    );
  }
  return lines.join("\n");
}

async function handleGetActivityDetail(
  args: Record<string, unknown>,
  callbacks?: ChatActivityToolCallbacks
): Promise<string> {
  const activityId = String(args.activity_id ?? args.activityId ?? "").trim();

  if (!activityId) {
    throw new Error(
      "activity_id is required. Call list_recent_activities first to find the correct ID."
    );
  }

  const sections = parseActivityDetailSections(args);
  // An explicit null or blank is no answer, not sport 0 — `Number(null)` is 0,
  // and a model that fills every optional field with null would otherwise ask
  // COROS for the activity under a sport it never was.
  const sportRaw = args.sport_type ?? args.sportType;
  const sportArg =
    sportRaw === undefined || sportRaw === null || String(sportRaw).trim() === ""
      ? Number.NaN
      : Number(sportRaw);

  try {
    const { sportType, listActivity, detail } = await readActivity(
      activityId,
      Number.isFinite(sportArg) ? sportArg : undefined
    );

    if (!detail.laps.length && !detail.duration && !detail.distance) {
      return (
        `No activity detail found for activity_id=${activityId} sport_type=${sportType}. ` +
        "Check the ID and sport type from list_recent_activities."
      );
    }

    // Only when asked for: an activity read as evidence — a test run behind a
    // prescribed pace — stood as a chart above an answer about something else.
    if (args.chart === true && callbacks?.onActivityVisual && callbacks.requestId) {
      const preview = buildActivityVisualPreview(detail, callbacks.requestId, lastKnownCorosHrZoneType());
      if (preview) {
        callbacks.onActivityVisual(preview);
      }
    }

    const unitSystem = callbacks?.unitSystem ?? "metric";
    const text = formatActivityDetailForChat(
      detail,
      sections.has("series"),
      unitSystem,
      sections,
      coachHeraclesLoad({ activityId, sportType, trainingLoad: detail.trainingLoad ?? listActivity?.trainingLoad })
    );
    // Read after the detail, which is what caches it.
    const feel = coachFeelPart(activityId);
    const rated = feel ? `${text}\n\nThe athlete's own rating on the watch: ${feel}.` : text;
    const window = parseActivityWindow(args.window);
    const read = window ? `${formatActivityWindowForChat(detail, window, unitSystem)}\n\n${rated}` : rated;
    const others = parseComparedIds(args.compare_with ?? args.compareWith, activityId);
    return others.length > 0
      ? `${read}\n\n${await compareRuns({ activity: { ...listActivity, activityId, sportType }, detail }, others, unitSystem)}`
      : read;
  } catch (caught) {
    throw formatActivityToolError("get_activity_detail", caught);
  }
}

/** An elevation that may be 0, which `formatElevationValue` reads as absent. */
function elevation(meters: number, unitSystem: UnitSystem): string {
  return meters > 0 ? formatElevationValue(meters, unitSystem) : unitSystem === "imperial" ? "0 ft" : "0 m";
}

export function parseActivityWindow(value: unknown): ActivityWindow | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  const unit = raw.unit === "km" || raw.unit === "minutes" ? raw.unit : undefined;
  const from = Number(raw.from);
  if (!unit || !Number.isFinite(from)) {
    throw new Error('window needs unit ("minutes" or "km") and a number from.');
  }
  const to = raw.to === undefined || raw.to === null || raw.to === "" ? undefined : Number(raw.to);
  if (to !== undefined && !Number.isFinite(to)) {
    throw new Error("window.to must be a number.");
  }
  return { unit, from, ...(to !== undefined ? { to } : {}) };
}

/**
 * One stretch, read off the recorded samples. Put before the summary because
 * it is the answer the call was made for.
 */
export function formatActivityWindowForChat(
  detail: TrainingHubActivityDetail,
  window: ActivityWindow,
  unitSystem: UnitSystem
): string {
  const asked = `${window.unit === "km" ? "km" : "min"} ${window.from}${window.to !== undefined ? ` to ${window.to}` : " to the end"}`;
  const stretch = summarizeActivityWindow(detail.series ?? [], detail.pauses, window);
  if (!stretch) {
    return `Stretch (${asked}): the recorded samples do not cover it${
      window.unit === "km" ? " — this activity has no distance channel" : ""
    }. Use the laps instead.`;
  }
  const reading = activityReading(detail.sportType, detail.sportName);
  const swim = reading === "swim";
  const where = [
    stretch.startMeters !== undefined && stretch.endMeters !== undefined
      ? `${formatDistanceValue(stretch.startMeters, unitSystem, { swim })}–${formatDistanceValue(stretch.endMeters, unitSystem, { swim })}`
      : undefined,
    `${formatDurationSeconds(stretch.startSeconds)}–${formatDurationSeconds(stretch.endSeconds)} activity time`
  ].filter(Boolean);
  const figures = [
    stretch.distanceMeters !== undefined
      ? `${formatDistanceValue(stretch.distanceMeters, unitSystem, { swim })} in ${formatDurationSeconds(stretch.durationSeconds)}`
      : formatDurationSeconds(stretch.durationSeconds),
    stretch.paceSecondsPerKm !== undefined
      ? formatPerformance(stretch.paceSecondsPerKm, reading, unitSystem)
      : undefined,
    stretch.adjustedPaceSecondsPerKm !== undefined && reading === "pace"
      ? `GAP ${formatPaceSeconds(stretch.adjustedPaceSecondsPerKm, unitSystem)}`
      : undefined,
    stretch.avgHr !== undefined ? `HR ${Math.round(stretch.avgHr)} avg / ${stretch.maxHr} max` : undefined,
    stretch.avgCadence !== undefined ? `cadence ${Math.round(stretch.avgCadence)}` : undefined,
    stretch.avgPower !== undefined ? `power ${Math.round(stretch.avgPower)} W` : undefined,
    stretch.ascentMeters !== undefined
      ? `+${elevation(stretch.ascentMeters, unitSystem)} / −${elevation(stretch.descentMeters ?? 0, unitSystem)}`
      : undefined
  ].filter(Boolean);
  return `Stretch (${asked}: ${where.join(", ")}; ${stretch.samples} samples): ${figures.join(" · ")}`;
}

function mapLapPoints(laps: TrainingHubActivityLap[]): ActivityVisualLapPoint[] {
  const capped = laps.slice(0, MAX_LAPS);
  const sections = lapSections(capped);
  return capped.map((lap, index) => {
    const section = sections[index];
    return {
      index: lap.index,
      avgHr: lap.avgHr,
      maxHr: lap.maxHr,
      distance: lap.distance,
      duration: lap.duration,
      pace: lap.pace,
      avgCadence: lap.avgCadence,
      ...(section ? { section } : {}),
      ...(isRecoveryLap(lap, section) ? { recovery: true } : {})
    };
  });
}

type VisualChannel = "hr" | "pace" | "power" | "cadence";

/**
 * One chart's points: where along the activity, and the channel it draws,
 * nothing else. The card stores every section separately in the transcript,
 * so handing four sections one array of every recorded channel stored that
 * array four times. "Where" is the distance, or the activity time when there
 * is none — a gym session's heart rate drew against "Point 1, Point 2…".
 */
function channelSeries(
  series: TrainingHubActivitySeriesPoint[],
  channel: VisualChannel
): TrainingHubActivitySeriesPoint[] {
  const byDistance = series.some((point) => (point.distance ?? 0) > 0);
  return series.flatMap((point) => {
    const value = point[channel];
    if (value === undefined || !Number.isFinite(value)) {
      return [];
    }
    const trimmed: TrainingHubActivitySeriesPoint = {};
    if (byDistance && point.distance !== undefined) {
      trimmed.distance = point.distance;
    } else if (!byDistance && point.elapsed !== undefined) {
      trimmed.elapsed = point.elapsed;
    }
    trimmed[channel] = value;
    return [trimmed];
  });
}

/**
 * Largest-Triangle-Three-Buckets over point order: one point per bucket, the
 * one that keeps the most area, so a summit or a dip survives where a bucket
 * mean or last value would flatten it. Order rather than distance because the
 * card's x-axis is categorical and spaces points evenly.
 */
function largestTriangleThreeBuckets<T>(
  points: T[],
  threshold: number,
  valueOf: (point: T) => number
): T[] {
  if (threshold < 3 || points.length <= threshold) {
    return points;
  }

  const every = (points.length - 2) / (threshold - 2);
  const sampled: T[] = [points[0]];
  let anchor = 0;

  for (let bucket = 0; bucket < threshold - 2; bucket += 1) {
    const nextStart = Math.floor((bucket + 1) * every) + 1;
    const nextEnd = Math.min(Math.floor((bucket + 2) * every) + 1, points.length);
    let nextX = 0;
    let nextY = 0;
    for (let index = nextStart; index < nextEnd; index += 1) {
      nextX += index;
      nextY += valueOf(points[index]);
    }
    const nextCount = Math.max(1, nextEnd - nextStart);
    nextX /= nextCount;
    nextY /= nextCount;

    const start = Math.floor(bucket * every) + 1;
    const end = Math.floor((bucket + 1) * every) + 1;
    const anchorY = valueOf(points[anchor]);
    let chosen = start;
    let largest = -1;
    for (let index = start; index < end; index += 1) {
      const area = Math.abs(
        (anchor - nextX) * (valueOf(points[index]) - anchorY) -
          (anchor - index) * (nextY - anchorY)
      );
      if (area > largest) {
        largest = area;
        chosen = index;
      }
    }
    sampled.push(points[chosen]);
    anchor = chosen;
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}

/** Distance and elevation only: the profile draws no position. */
function elevationProfile(points: TrainingHubTrackPoint[]): TrainingHubTrackPoint[] {
  const profile = points.map((point): TrainingHubTrackPoint =>
    point.distance === undefined
      ? { elevation: point.elevation }
      : { distance: point.distance, elevation: point.elevation }
  );
  return largestTriangleThreeBuckets(
    profile,
    ELEVATION_PROFILE_POINTS,
    (point) => point.elevation as number
  );
}

export function migrateActivityHrTrendPreview(
  legacy: ActivityHrTrendPreview
): ActivityVisualPreview {
  return {
    previewId: legacy.previewId,
    activityId: legacy.activityId,
    name: legacy.name,
    startTime: legacy.startTime,
    avgHr: legacy.avgHr,
    maxHr: legacy.maxHr,
    sections: {
      hr: {
        chartKind: legacy.chartKind,
        series: legacy.series,
        laps: legacy.laps
      }
    }
  };
}

export function buildActivityVisualPreview(
  detail: TrainingHubActivityDetail,
  requestId: string,
  /** The account's heart-rate model, for an activity that names none. */
  accountZoneType?: number
): ActivityVisualPreview | null {
  const activityId = detail.activityId?.trim();
  if (!activityId) {
    return null;
  }

  const downsampled =
    detail.series && detail.series.length > 0
      ? downsampleActivitySeries(detail.series)
      : [];

  const sections: ActivityVisualPreview["sections"] = {};
  // A gym session is heart rate over time: what COROS sends beside it there —
  // a cadence, a pace off the wrist — describes no movement anyone made.
  const reading = activityReading(detail.sportType, detail.sportName);
  const moves = readsMovement(reading);
  // Any other sport is read in speed, and only where it covered ground.
  const coveredGround = reading !== "effort" || (detail.distance ?? 0) > 0;

  const hrSeriesPoints = downsampled.filter(
    (point) => point.hr !== undefined && Number.isFinite(point.hr)
  );
  const hrLaps = detail.laps.filter(
    (lap) => lap.avgHr !== undefined && Number.isFinite(lap.avgHr)
  );

  // A session recorded set by set: its exercises in place of its laps, which
  // are its sets and rests with nothing to say which is which, and its heart
  // rate on the clock the sets are placed on. A Hybrid Fitness session is one
  // too, though it is read as any other sport.
  const exercises = sessionSetsCardExercises(detail.exerciseSets);
  const setsHeartRate = exercises.length > 0 ? sessionSetsHeartRate(detail.series) : [];

  if (setsHeartRate.length >= 2) {
    sections.hr = { chartKind: "series", series: setsHeartRate };
  } else if (hrSeriesPoints.length >= 2) {
    sections.hr = { chartKind: "series", series: channelSeries(downsampled, "hr") };
  } else if (hrLaps.length >= 2) {
    sections.hr = {
      chartKind: "laps",
      laps: mapLapPoints(hrLaps)
    };
  }

  const pacePoints = downsampled.filter(
    (point) => point.pace !== undefined && Number.isFinite(point.pace)
  );
  if (moves && coveredGround && pacePoints.length >= 2) {
    sections.pace = { series: channelSeries(downsampled, "pace") };
  }

  const powerPoints = downsampled.filter(
    (point) => point.power !== undefined && Number.isFinite(point.power)
  );
  if (moves && powerPoints.length >= 2) {
    sections.power = { series: channelSeries(downsampled, "power") };
  }

  // Cadence falls back to per-lap averages the way heart rate does. Plenty of
  // COROS payloads carry the form group on the laps and not as a sample
  // channel, and a cadence chart that only appears on the activities that
  // happen to record samples is a chart the athlete cannot rely on.
  const cadencePoints = downsampled.filter(
    (point) => point.cadence !== undefined && Number.isFinite(point.cadence)
  );
  const cadenceLaps = detail.laps.filter(
    (lap) => lap.avgCadence !== undefined && Number.isFinite(lap.avgCadence)
  );
  if (!moves || exercises.length > 0) {
    // No cadence for a session of sets: a lap's is a set's, of a glute bridge.
  } else if (cadencePoints.length >= 2) {
    sections.cadence = { chartKind: "series", series: channelSeries(downsampled, "cadence") };
  } else if (cadenceLaps.length >= 2) {
    sections.cadence = { chartKind: "laps", laps: mapLapPoints(cadenceLaps) };
  }

  const elevationPoints = (detail.track?.points ?? []).filter(
    (point) => point.elevation !== undefined && Number.isFinite(point.elevation)
  );
  if (moves && reading !== "swim" && elevationPoints.length >= 2) {
    sections.elevation = { points: elevationProfile(elevationPoints) };
  }

  if (exercises.length > 0) {
    sections.strength = { exercises };
  } else if (detail.laps.length > 0) {
    sections.laps = mapLapPoints(detail.laps);
  }

  // Where the session's heart rate sat, as COROS scored it — read off the
  // detail already in hand, never worked out again from the samples.
  const zones = detail.hrZones ?? [];
  if (zones.some((zone) => (zone.seconds ?? 0) > 0)) {
    const zoneType = detail.hrZoneType || accountZoneType;
    sections.zones = {
      ...(zoneType ? { zoneType } : {}),
      buckets: zones.map(({ index, low, high, seconds }) => ({
        index,
        ...(low !== undefined ? { low } : {}),
        ...(high !== undefined ? { high } : {}),
        ...(seconds !== undefined ? { seconds } : {})
      }))
    };
  }

  if (Object.keys(sections).length === 0) {
    return null;
  }

  return {
    previewId: `${activityId}:${requestId}`,
    activityId,
    sportType: detail.sportType,
    reading,
    name: detail.name,
    startTime: detail.startTime ? formatIsoDate(detail.startTime) : undefined,
    avgHr: detail.avgHr,
    maxHr: detail.maxHr,
    sections
  };
}

/** @deprecated Use buildActivityVisualPreview */
export function buildActivityHrTrendPreview(
  detail: TrainingHubActivityDetail,
  requestId: string
): ActivityHrTrendPreview | null {
  const preview = buildActivityVisualPreview(detail, requestId);
  if (!preview?.sections.hr) {
    return null;
  }

  const hr = preview.sections.hr;
  return {
    previewId: preview.previewId,
    activityId: preview.activityId,
    name: preview.name,
    startTime: preview.startTime,
    avgHr: preview.avgHr,
    maxHr: preview.maxHr,
    chartKind: hr.chartKind,
    series: hr.series,
    laps: hr.laps
  };
}

function formatActivityToolError(tool: string, caught: unknown): Error {
  const detail = caught instanceof Error ? caught.message : String(caught);
  if (/not authenticated|sign in/i.test(detail)) {
    return new Error(
      `${tool} failed: Training Hub is not signed in. Ask the athlete to connect COROS in Settings.`
    );
  }
  if (/not found|404/i.test(detail)) {
    return new Error(
      `${tool} failed: activity not found. Verify activity_id and sport_type from list_recent_activities.`
    );
  }
  return new Error(`${tool} failed: ${detail}`);
}

function isSwimActivity(sportType: number | undefined, sportName?: string): boolean {
  return sportType === 300 || sportType === 301 || /swim/i.test(sportName ?? "");
}

function isCyclingActivity(sportType: number | undefined, sportName?: string): boolean {
  return (sportType !== undefined && sportType >= 200 && sportType <= 299) ||
    /bike|cycl|ride/i.test(sportName ?? "");
}

/**
 * One activity as a list row — shared by the list tool and the training
 * snapshot, so an activity reads the same wherever the coach meets it. The
 * start is local time with the weekday: the snapshot used to date by UTC day,
 * which filed a 06:00 run in UTC+7 under the day before.
 */
export function formatActivityListLine(
  activity: TrainingHubActivity,
  unitSystem: UnitSystem
): string {
  const parts = [
    `id=${activity.activityId}`,
    `sport_type=${activity.sportType}`,
    activity.startTime ? formatActivityStart(activity.startTime) : undefined,
    activity.sportName ?? undefined,
    activity.name ?? undefined,
    activity.distance
      ? formatDistanceValue(activity.distance, unitSystem, {
          swim: isSwimActivity(activity.sportType, activity.sportName)
        })
      : undefined,
    activity.duration ? formatDurationSeconds(activity.duration) : undefined,
    activity.avgHr ? `avg HR ${activity.avgHr}` : undefined,
    activity.maxHr ? `max HR ${activity.maxHr}` : undefined,
    activity.trainingLoad ? `load ${activity.trainingLoad}` : undefined,
    formatHeraclesLoadPart(activity),
    activity.elevationGain
      ? `+${formatElevationValue(activity.elevationGain, unitSystem)}`
      : undefined,
    feelPart(activity.feelType)
  ].filter(Boolean);
  return `- ${parts.join(" · ")}`;
}

/**
 * Whether Coach reads strength in Heracles Training Load: only while the
 * athlete does (`strength.loadSource`), so Coach speaks the load the screens
 * show. Unreadable reads as COROS's, whose figure is always there.
 */
export function coachReadsHeracles(): boolean {
  try {
    return getStrengthLoadSource() === "heracles";
  } catch {
    return false;
  }
}

/** COROS's five end-of-session smileys, as the athlete's own words for the session. */
const FEEL_WORDS = ["very easy", "easy", "moderate", "hard", "very hard"];

/** "felt hard", from a COROS feelType; nothing for an unrated or unread session. */
export function feelPart(feelType: number | undefined): string | undefined {
  const word = feelType ? FEEL_WORDS[feelType - 1] : undefined;
  return word ? `felt ${word}` : undefined;
}

/** How the athlete rated one activity on the watch, where the app has read it. */
function coachFeelPart(activityId: string): string | undefined {
  try {
    return feelPart(readTrainingActivityFeelTypes([activityId])[activityId]);
  } catch {
    return undefined;
  }
}

/**
 * Activities with the athlete's own rating of each, from the cache the
 * Activities screen fills: it reached Coach only as a day's "RPE load", so a
 * hard-feeling easy run read as an easy run. Best-effort; never a request.
 */
export function withCoachFeels<T extends TrainingHubActivity>(activities: T[]): T[] {
  try {
    const feels = readTrainingActivityFeelTypes(activities.map((activity) => activity.activityId));
    return activities.map((activity) =>
      feels[activity.activityId] ? { ...activity, feelType: feels[activity.activityId] } : activity
    );
  } catch {
    return activities;
  }
}

/**
 * Strength sessions with Heracles Training Load beside COROS's, while that is
 * the athlete's load; a failure to work it out leaves the list as COROS sent
 * it, since COROS's figure is still the answer.
 */
export function withCoachHeraclesLoads<T extends TrainingHubActivity>(activities: T[]): T[] {
  if (!coachReadsHeracles()) return activities;
  try {
    return withHeraclesLoads(activities);
  } catch {
    return activities;
  }
}

/** Planned sessions the same way, a strength one carrying the estimate of its Heracles load. */
export function withCoachPlannedHeraclesLoads<T extends Parameters<typeof withPlannedHeraclesLoads>[0][number]>(
  workouts: T[]
): T[] {
  if (!coachReadsHeracles()) return workouts;
  try {
    return withPlannedHeraclesLoads(workouts);
  } catch {
    return workouts;
  }
}

function coachHeraclesLoad(
  activity: Pick<TrainingHubActivity, "activityId" | "sportType" | "trainingLoad">
): HeraclesLoad | undefined {
  if (!coachReadsHeracles()) return undefined;
  try {
    return heraclesLoadFor(activity);
  } catch {
    return undefined;
  }
}

/** What Heracles Training Load says of a session or a plan, where it says more than COROS's figure. */
function heraclesSays(
  load: HeraclesLoad | undefined,
  corosLoad: number | undefined
): HeraclesLoad | undefined {
  if (!load || load.quality === "pending" || load.quality === "conditioning") return undefined;
  return Math.round(load.value) === Math.round(corosLoad ?? 0) ? undefined : load;
}

/** A session's or a plan's Heracles load, rounded, where it says more than COROS's figure. */
export function coachHeraclesLoadValue(item: { trainingLoad?: number; heraclesLoad?: HeraclesLoad }): number | undefined {
  const load = heraclesSays(item.heraclesLoad, item.trainingLoad);
  return load ? Math.round(load.value) : undefined;
}

/** "Heracles load 203" on a list row. */
export function formatHeraclesLoadPart(item: {
  trainingLoad?: number;
  heraclesLoad?: HeraclesLoad;
}): string | undefined {
  const value = coachHeraclesLoadValue(item);
  if (value === undefined) return undefined;
  return `Heracles load ${value}`;
}

/**
 * The local dates a list of activities spans, oldest first. "Latest 25" says
 * nothing on its own — that is a fortnight for one athlete and a season for
 * another, and the difference decides what a weekly average means.
 */
export function formatActivitySpan(activities: TrainingHubActivity[]): string | undefined {
  const starts = activities
    .map((activity) => activity.startTime)
    .filter((start): start is number => start !== undefined && start > 0);
  if (starts.length === 0) {
    return undefined;
  }
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  const days =
    Math.round(
      (new Date(formatIsoDate(last)).getTime() - new Date(formatIsoDate(first)).getTime()) /
        86_400_000
    ) + 1;
  return `${formatIsoDate(first)} → ${formatIsoDate(last)}, ${days} day${days === 1 ? "" : "s"}`;
}

/** Whether an omitted section would have had anything in it. */
function sectionHasData(
  detail: TrainingHubActivityDetail,
  section: ActivityDetailSection
): boolean {
  switch (section) {
    case "laps":
      return detail.laps.length > 0;
    case "zones":
      return (detail.hrZones ?? []).some((zone) => (zone.seconds ?? 0) > 0);
    case "trend":
      return (
        detail.laps.length >= MIN_FORM_TREND_SAMPLES ||
        (detail.series?.length ?? 0) >= MIN_FORM_TREND_SAMPLES
      );
    case "elevation":
      return (
        (detail.track?.points ?? []).filter((point) => point.elevation !== undefined)
          .length >= ELEVATION_PROFILE_SEGMENTS
      );
    case "strength":
      return (detail.exerciseSets?.length ?? 0) > 0;
    default:
      return false;
  }
}

export function formatActivityDetailForChat(
  detail: TrainingHubActivityDetail,
  includeSeries: boolean,
  unitSystem: UnitSystem = "metric",
  include: ReadonlySet<ActivityDetailSection> = DEFAULT_ACTIVITY_DETAIL_SECTIONS,
  heraclesLoad?: HeraclesLoad
): string {
  const heracles = heraclesSays(heraclesLoad, detail.trainingLoad);
  const wants = (section: ActivityDetailSection): boolean =>
    section === "series" ? includeSeries || include.has("series") : include.has(section);
  const reading = activityReading(detail.sportType, detail.sportName);
  const swim = reading === "swim";
  const cycling = reading === "speed";
  const performance = detail.distance && detail.duration
    ? formatPerformance(detail.duration / (detail.distance / 1000), reading, unitSystem, "Avg ")
    : undefined;
  const summaryParts = [
    detail.name ? `Name: ${detail.name}` : undefined,
    detail.activityId ? `Activity ID: ${detail.activityId}` : undefined,
    detail.sportType !== undefined ? `Sport type: ${detail.sportType}` : undefined,
    detail.startTime ? `Start: ${formatActivityStart(detail.startTime)}` : undefined,
    detail.distance
      ? `Distance: ${formatDistanceValue(detail.distance, unitSystem, { swim })}`
      : undefined,
    detail.duration ? `Duration: ${formatDurationSeconds(detail.duration)}` : undefined,
    // `Duration` is activity time; the elapsed clock is only worth a line when
    // the pauses were real — COROS rounds the two apart on a run never stopped.
    detail.duration &&
    detail.elapsedDuration &&
    detail.elapsedDuration - detail.duration >= 60
      ? `Elapsed (pauses included): ${formatDurationSeconds(detail.elapsedDuration)}`
      : undefined,
    performance,
    detail.adjustedPace && reading === "pace"
      ? `Adjusted pace (grade-adjusted): ${formatPaceSeconds(detail.adjustedPace, unitSystem)}`
      : undefined,
    detail.avgHr ? `Avg HR: ${detail.avgHr} bpm` : undefined,
    detail.maxHr ? `Max HR: ${detail.maxHr} bpm` : undefined,
    formatElevationTotals(detail, unitSystem),
    detail.trainingLoad ? `Training load: ${detail.trainingLoad}` : undefined,
    heracles
      ? `Heracles Training Load: ${Math.round(heracles.value)} (` +
        [
          heracles.cardio !== undefined ? `cardio ${Math.round(heracles.cardio)} from COROS` : undefined,
          `muscular ${Math.round(heracles.muscular)}`
        ]
          .filter(Boolean)
          .join(", ") +
        ")"
      : undefined,
    detail.calories ? `Calories: ${Math.round(detail.calories)}` : undefined
  ].filter(Boolean);

  const sections = ["Activity detail", summaryParts.join("\n")];

  const context = [
    readsMovement(reading) ? formatActivityDynamics(detail.dynamics, cycling) : undefined,
    formatActivityEffect(detail.effect),
    formatActivityWeather(detail.weather),
    formatRecoveryHr(detail),
    detail.gear && detail.gear.length > 0 ? `Gear: ${detail.gear.map((item) => item.name).join(", ")}` : undefined,
    detail.devices && detail.devices.length > 0 ? `Recorded with: ${detail.devices.join(", ")}` : undefined
  ].filter(Boolean);
  if (context.length > 0) {
    sections.push("", context.join("\n"));
  }

  const formTrend = wants("trend")
    ? formatFormTrend(detail, unitSystem, reading)
    : undefined;
  if (formTrend) {
    sections.push("", formTrend);
  }

  const zones = wants("zones") ? formatActivityHrZones(detail.hrZones) : undefined;
  if (zones) {
    sections.push("", zones);
  }

  const elevationProfile = wants("elevation")
    ? formatElevationProfile(detail, unitSystem, swim)
    : undefined;
  if (elevationProfile) {
    sections.push("", elevationProfile);
  }

  if (wants("laps")) {
    if (detail.laps.length > 0) {
      sections.push("", formatLapTable(detail.laps, unitSystem, reading));
    } else {
      sections.push("", "Laps: none recorded for this activity.");
    }
  }

  const strength = wants("strength")
    ? formatStrengthDetailForChat(detail, unitSystem)
    : undefined;
  if (strength) {
    sections.push("", strength);
  }

  // Named so the coach knows the data exists and is one call away, rather than
  // reading its absence as "COROS did not record it".
  const omitted = ACTIVITY_DETAIL_SECTIONS.filter(
    (section) => section !== "series" && !wants(section) && sectionHasData(detail, section)
  );
  if (omitted.length > 0) {
    sections.push("", `Not included this time (request via sections): ${omitted.join(", ")}.`);
  }

  if (wants("series")) {
    sections.push("");
    if (detail.series && detail.series.length > 0) {
      sections.push(
        formatActivitySeriesForChat(
          downsampleActivitySeries(detail.series),
          unitSystem,
          reading
        )
      );
    } else {
      sections.push(
        "Time series: HR/pace samples are not available in the COROS detail response for this activity. " +
          "For full per-second data, export the FIT file from Heracles Records."
      );
    }
  }

  return sections.join("\n");
}

/**
 * Running/cycling dynamics stay in metric with the unit spelled out, in both
 * unit systems. They are reported that way by COROS and read that way in the
 * literature; converting stride length to feet or ground contact to anything
 * else would invent a convention the athlete has never seen on their watch.
 * Pace and distance still follow the athlete's chosen units.
 */
function formatActivityDynamics(
  dynamics: TrainingHubActivityDynamics | undefined,
  cycling: boolean
): string | undefined {
  if (!dynamics) {
    return undefined;
  }

  const cadenceUnit = cycling ? "rpm" : "spm";
  const parts = [
    withMax(dynamics.avgCadence, dynamics.maxCadence, `cadence`, cadenceUnit, 0),
    withMax(
      dynamics.strideLength,
      dynamics.maxStrideLength,
      "stride length",
      "m",
      2
    ),
    withMax(dynamics.groundTime, dynamics.maxGroundTime, "ground contact", "ms", 0),
    withMax(
      dynamics.verticalOscillation,
      dynamics.maxVerticalOscillation,
      "vertical oscillation",
      "cm",
      1
    ),
    withMax(
      dynamics.verticalRatio,
      dynamics.maxVerticalRatio,
      "vertical ratio",
      "%",
      1
    ),
    withMax(dynamics.avgPower, dynamics.maxPower, "power", "W", 0)
  ].filter(Boolean);

  return parts.length > 0
    ? `${cycling ? "Cycling" : "Running"} dynamics: ${parts.join(" · ")}`
    : undefined;
}

/**
 * `label average unit (max maximum)`, with the unit written once. The peak of
 * each form channel was parsed and dropped before; it is what separates a
 * steady stride from one that spiked, and the parser already refuses a maximum
 * that COROS reported below its own average.
 */
function withMax(
  average: number | undefined,
  maximum: number | undefined,
  label: string,
  unit: string,
  decimals: number
): string | undefined {
  if (average === undefined) {
    return undefined;
  }

  const separator = unit === "%" ? "" : " ";
  const base = `${label} ${average.toFixed(decimals)}${separator}${unit}`;
  return maximum === undefined
    ? base
    : `${base} (max ${maximum.toFixed(decimals)})`;
}

function formatActivityEffect(
  effect: TrainingHubActivityEffect | undefined
): string | undefined {
  if (!effect) {
    return undefined;
  }

  const parts = [
    effect.aerobic !== undefined
      ? `aerobic ${effect.aerobic.toFixed(1)}/5`
      : undefined,
    effect.anaerobic !== undefined
      ? `anaerobic ${effect.anaerobic.toFixed(1)}/5`
      : undefined,
    effect.vo2max !== undefined
      ? `VO2max ${Math.round(effect.vo2max)}`
      : undefined
  ].filter(Boolean);

  return parts.length > 0 ? `Training effect: ${parts.join(" · ")}` : undefined;
}

/** The heart rate after the stop, as COROS's app states it: at the stop, 1 and 2 minutes on. */
function formatRecoveryHr(detail: TrainingHubActivityDetail): string | undefined {
  const figures = recoveryFigures(detail.recoveryHr);
  if (!figures) {
    return undefined;
  }
  const change = (drop: number | undefined) =>
    drop === undefined ? "" : drop >= 0 ? ` (−${drop})` : ` (+${-drop}, it rose)`;
  const after = [
    figures.oneMinute !== undefined ? `${figures.oneMinute} after 1 min${change(figures.dropOneMinute)}` : undefined,
    figures.twoMinutes !== undefined ? `${figures.twoMinutes} after 2 min${change(figures.dropTwoMinutes)}` : undefined
  ].filter(Boolean);
  return `Heart rate after the stop: ${figures.atStop} bpm at the stop` + (after.length > 0 ? `, ${after.join(", ")}` : "");
}

function formatActivityWeather(
  weather: TrainingHubActivityWeather | undefined
): string | undefined {
  if (!weather) {
    return undefined;
  }

  const parts = [
    weather.temperatureC !== undefined
      ? `${weather.temperatureC.toFixed(1)} °C`
      : undefined,
    weather.feelsLikeC !== undefined
      ? `feels like ${weather.feelsLikeC.toFixed(1)} °C`
      : undefined,
    weather.humidityPct !== undefined
      ? `humidity ${Math.round(weather.humidityPct)}%`
      : undefined
  ].filter(Boolean);

  return parts.length > 0 ? `Conditions: ${parts.join(" · ")}` : undefined;
}


/**
 * Ascent and descent on one line. COROS reports both and only the climb was
 * ever shown, which reads a point-to-point descent as a flat run.
 */
function formatElevationTotals(
  detail: TrainingHubActivityDetail,
  unitSystem: UnitSystem
): string | undefined {
  const parts = [
    detail.elevationGain
      ? `+${formatElevationValue(detail.elevationGain, unitSystem)}`
      : undefined,
    detail.elevationLoss
      ? `-${formatElevationValue(detail.elevationLoss, unitSystem)}`
      : undefined
  ].filter(Boolean);

  return parts.length > 0 ? `Elevation: ${parts.join(" / ")}` : undefined;
}

const ELEVATION_PROFILE_SEGMENTS = 8;

/** Below this total spread there is no terrain worth eight lines of profile. */
const FLAT_COURSE_RANGE_METERS = 10;

/**
 * Where the climbing actually happened.
 *
 * The recorded altitude track was parsed for the chart card and never reached
 * the coach in text, so a lap that lost a minute to a hill looked like a lap
 * the athlete faded on. Eight segments is enough to place a climb without
 * turning the tool result into a terrain dump.
 */
function formatElevationProfile(
  detail: TrainingHubActivityDetail,
  unitSystem: UnitSystem,
  swim: boolean
): string | undefined {
  const points = (detail.track?.points ?? []).filter(
    (point) => point.elevation !== undefined && Number.isFinite(point.elevation)
  );
  if (points.length < ELEVATION_PROFILE_SEGMENTS) {
    return undefined;
  }

  const elevations = points.map((point) => point.elevation!);
  const lowest = Math.min(...elevations);
  const highest = Math.max(...elevations);

  // A flat course has nothing to say here, and "0 → 1 m" eight times over is
  // noise the coach has to read past.
  if (highest - lowest < FLAT_COURSE_RANGE_METERS) {
    return (
      "Elevation profile: flat — the recorded altitude varies by less than " +
      `${formatElevationValue(FLAT_COURSE_RANGE_METERS, unitSystem)} across the activity.`
    );
  }

  const size = points.length / ELEVATION_PROFILE_SEGMENTS;
  const rows: string[] = [];
  // Segments are labelled by where each one ends, carrying the previous end
  // forward as the next one's start. Reading the start off the segment's own
  // first point instead would leave the opening segment unlabelled: a track
  // begins at distance 0, which the parser reads as "not recorded".
  let previousEnd = 0;

  for (let index = 0; index < ELEVATION_PROFILE_SEGMENTS; index += 1) {
    const start = Math.floor(index * size);
    const end = Math.min(points.length, Math.floor((index + 1) * size));
    const segment = points.slice(start, end);
    if (segment.length === 0) {
      continue;
    }

    const from = segment[0]!;
    const to = segment[segment.length - 1]!;
    const label =
      to.distance !== undefined
        ? `${formatDistanceValue(previousEnd, unitSystem, { swim })}–` +
          `${formatDistanceValue(to.distance, unitSystem, { swim })}`
        : `segment ${index + 1}/${ELEVATION_PROFILE_SEGMENTS}`;
    previousEnd = to.distance ?? previousEnd;

    // Both ends are converted before the change is taken, so the bracketed
    // number is in the same unit as the two either side of the arrow.
    const fromDisplay = metersToElevation(from.elevation!, unitSystem);
    const toDisplay = metersToElevation(to.elevation!, unitSystem);
    rows.push(
      `- ${label}: ${Math.round(fromDisplay)} → ${Math.round(toDisplay)} ` +
        `${elevationUnit(unitSystem)} (${signedNumber(toDisplay - fromDisplay, 0)})`
    );
  }

  return [
    `Elevation profile (range ${formatElevationValue(lowest, unitSystem)}–` +
      `${formatElevationValue(highest, unitSystem)}):`,
    ...rows
  ].join("\n");
}

/** A signed change, with `-0.00` normalised to `0.00`. */
function signedNumber(value: number, decimals: number): string {
  const rounded = Number(value.toFixed(decimals)) || 0;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(decimals)}`;
}

interface FormTrendSample {
  value: number;
  weight: number;
}

interface FormTrendMetric {
  label: string;
  fromPoint: (point: TrainingHubActivitySeriesPoint) => number | undefined;
  fromLap: (lap: TrainingHubActivityLap) => number | undefined;
  render: (first: number, last: number, unitSystem: UnitSystem) => string;
}

function numericTrend(unit: string, decimals: number) {
  const separator = unit === "%" ? "" : " ";
  return (first: number, last: number): string =>
    `${first.toFixed(decimals)} → ${last.toFixed(decimals)}${separator}${unit} ` +
    `(${signedNumber(last - first, decimals)})`;
}

/**
 * Pace renders as pace on both sides but its change renders as plain seconds,
 * in the athlete's own distance unit: "5:12/km → 5:31/km (+19 s/km)" is a
 * number a coach can act on, where a pace-formatted difference of 0:19 reads
 * like a lap split.
 */
function paceTrend(first: number, last: number, unitSystem: UnitSystem): string {
  const change =
    secondsPerKmToDisplayPace(last, unitSystem) -
    secondsPerKmToDisplayPace(first, unitSystem);
  return (
    `${formatPaceSeconds(first, unitSystem)} → ${formatPaceSeconds(last, unitSystem)} ` +
    `(${signedNumber(change, 0)} s/${distanceUnit(unitSystem)})`
  );
}

/** Speed both sides, its change in the same unit, as `paceTrend` does for a pace. */
function speedTrend(first: number, last: number, unitSystem: UnitSystem): string {
  const change =
    kmhToDisplaySpeed(3600 / last, unitSystem) - kmhToDisplaySpeed(3600 / first, unitSystem);
  return (
    `${formatSpeedValue(3600 / first, unitSystem)} → ${formatSpeedValue(3600 / last, unitSystem)} ` +
    `(${signedNumber(change, 1)} ${speedUnit(unitSystem)})`
  );
}

/** A pace per 100 both sides, its change in seconds per 100 of the pool's unit. */
function swimPaceTrend(first: number, last: number, unitSystem: UnitSystem): string {
  const change = swimPacePer100(last, unitSystem) - swimPacePer100(first, unitSystem);
  return (
    `${formatSwimPace(first, unitSystem)} → ${formatSwimPace(last, unitSystem)} ` +
    `(${signedNumber(change, 0)} s/100${swimDistanceUnit(unitSystem)})`
  );
}

/**
 * The rows a sport's trend is read in: a gym session has heart rate and
 * nothing that moved, a ride and a hike gain speed where a run loses pace, and
 * a swim reads its pace per 100.
 */
function formTrendMetrics(reading: ActivityReading): FormTrendMetric[] {
  const cadenceUnit = reading === "speed" ? "rpm" : "spm";
  const pace: FormTrendMetric = {
    label: readsSpeed(reading) ? "speed" : "pace",
    fromPoint: (point) => point.pace,
    fromLap: (lap) => lap.pace,
    render: readsSpeed(reading) ? speedTrend : reading === "swim" ? swimPaceTrend : paceTrend
  };
  const heartRate: FormTrendMetric = {
    label: "HR",
    fromPoint: (point) => point.hr,
    fromLap: (lap) => lap.avgHr,
    render: numericTrend("bpm", 0)
  };
  if (!readsMovement(reading)) {
    return [heartRate];
  }
  return [
    pace,
    heartRate,
    {
      label: "cadence",
      fromPoint: (point) => point.cadence,
      fromLap: (lap) => lap.avgCadence,
      render: numericTrend(cadenceUnit, 0)
    },
    {
      label: "stride length",
      fromPoint: (point) => point.strideLength,
      fromLap: (lap) => lap.strideLength,
      render: numericTrend("m", 2)
    },
    {
      label: "ground contact",
      fromPoint: (point) => point.groundTime,
      fromLap: (lap) => lap.groundTime,
      render: numericTrend("ms", 0)
    },
    {
      label: "vertical oscillation",
      fromPoint: (point) => point.verticalOscillation,
      fromLap: (lap) => lap.verticalOscillation,
      render: numericTrend("cm", 1)
    },
    {
      label: "vertical ratio",
      fromPoint: (point) => point.verticalRatio,
      fromLap: (lap) => lap.verticalRatio,
      render: numericTrend("%", 1)
    },
    {
      label: "power",
      fromPoint: (point) => point.power,
      fromLap: (lap) => lap.avgPower,
      render: numericTrend("W", 0)
    }
  ];
}

const MIN_FORM_TREND_SAMPLES = 4;

/**
 * Weighted means of the first and last third of a channel. Thirds rather than
 * halves so the middle of the activity — where a negative split turns around —
 * cannot cancel the drift out.
 */
function weightedThirds(samples: FormTrendSample[]): [number, number] | undefined {
  if (samples.length < MIN_FORM_TREND_SAMPLES) {
    return undefined;
  }

  const size = Math.max(1, Math.floor(samples.length / 3));
  const mean = (slice: FormTrendSample[]): number => {
    const weight = slice.reduce((sum, sample) => sum + sample.weight, 0);
    return weight > 0
      ? slice.reduce((sum, sample) => sum + sample.value * sample.weight, 0) / weight
      : Number.NaN;
  };

  const first = mean(samples.slice(0, size));
  const last = mean(samples.slice(-size));
  return Number.isFinite(first) && Number.isFinite(last) ? [first, last] : undefined;
}

/**
 * Laps to read a whole-activity trend from.
 *
 * A structured session's laps are not comparable to each other — its first
 * third is the warm-up and its last third the cool-down, so a naive comparison
 * reports every interval workout as a collapse. Where COROS labelled the work
 * reps, only those are compared; otherwise every lap is, weighted by its own
 * duration so an auto-lap sprint does not count as much as a 10-minute block.
 */
function formTrendLaps(laps: TrainingHubActivityLap[]): {
  laps: TrainingHubActivityLap[];
  label: string;
} {
  const work = laps.filter((lap) => lap.phase === "work");
  return work.length >= MIN_FORM_TREND_SAMPLES
    ? { laps: work, label: `${work.length} work laps` }
    : { laps, label: `${laps.length} laps` };
}

/**
 * How pace, HR and the running-form group moved across the activity.
 *
 * Every one of these numbers was already being reported as a single average,
 * which cannot distinguish a run held together to the finish from one where
 * cadence fell and ground contact climbed over the last third. Read from the
 * time series when the watch recorded per-sample form, and from the lap table
 * otherwise — laps always carry the form group, so this works on any activity
 * with enough of them.
 */
function formatFormTrend(
  detail: TrainingHubActivityDetail,
  unitSystem: UnitSystem,
  reading: ActivityReading
): string | undefined {
  const metrics = formTrendMetrics(reading);
  const series = detail.series ?? [];

  const fromSeries = (metric: FormTrendMetric): FormTrendSample[] =>
    series
      .map((point) => metric.fromPoint(point))
      .filter((value): value is number => value !== undefined)
      .map((value) => ({ value, weight: 1 }));

  const trendLaps = formTrendLaps(detail.laps);
  const fromLaps = (metric: FormTrendMetric): FormTrendSample[] =>
    trendLaps.laps
      .map((lap) => ({ value: metric.fromLap(lap), weight: lap.duration ?? 1 }))
      .filter((sample): sample is FormTrendSample => sample.value !== undefined);

  // One source for the whole block, so every row is measured over the same
  // stretch of the activity and the rows can be read against each other.
  const seriesRows = countUsable(metrics, fromSeries);
  const lapRows = countUsable(metrics, fromLaps);
  if (seriesRows === 0 && lapRows === 0) {
    return undefined;
  }

  const useSeries = seriesRows >= lapRows;
  const pick = useSeries ? fromSeries : fromLaps;
  const source = useSeries
    ? `${series.length} recorded samples`
    : trendLaps.label;

  const rows = metrics
    .map((metric) => {
      const thirds = weightedThirds(pick(metric));
      return thirds
        ? `- ${metric.label}: ${metric.render(thirds[0], thirds[1], unitSystem)}`
        : undefined;
    })
    .filter(Boolean);

  if (rows.length === 0) {
    return undefined;
  }

  return [`Trend across the activity (first third → last third, ${source}):`, ...rows].join(
    "\n"
  );
}

function countUsable(
  metrics: FormTrendMetric[],
  pick: (metric: FormTrendMetric) => FormTrendSample[]
): number {
  return metrics.filter((metric) => weightedThirds(pick(metric)) !== undefined).length;
}

const MAX_STRENGTH_EXERCISES = 20;
const MAX_STRENGTH_SETS = 12;
const EXERCISE_CODE_RE = /^[TS]\d/;

/**
 * COROS labels a library exercise with a `T####`/`S####` code and only sends a
 * readable name for custom ones. The renderer resolves those codes through
 * `src/training/exerciseNames.json`, which the main process cannot import —
 * `tsconfig.electron.json` roots the build at `electron/` — so the code is
 * printed verbatim when that is all there is. The coach can still read the
 * sets, reps and load, which is what the numbers are for.
 */
function strengthExerciseLabel(exercise: { nameKey: string; rawName?: string }): string {
  const raw = exercise.rawName?.trim();
  return raw && !EXERCISE_CODE_RE.test(raw) ? raw : exercise.nameKey;
}

/**
 * `60 kg x10`, `13 reps`, or a timed set's `0:45` — `1:00 (74 reps)` where the
 * watch counted through it, `24 kg for 2:00` with a load.
 */
function formatSessionSet(set: SessionSet, unitSystem: UnitSystem): string {
  const load = set.weightKg ? formatWeightValue(set.weightKg, unitSystem) : undefined;
  if (!set.timed && set.reps !== undefined) {
    return load ? `${load} x${set.reps}` : `${set.reps} reps`;
  }
  const time = formatDurationSeconds(set.seconds);
  const counted = set.reps !== undefined ? ` (${set.reps} reps)` : "";
  return `${load ? `${load} for ${time}` : time}${counted}`;
}

/** A move to the next exercise this much longer than the set's rest is worth saying. */
const TRANSITION_OVER_REST_SECONDS = 30;

/**
 * The rest the watch gave after each set, the last one included — on COROS a
 * step's rest is also its pause before the next step — and the time actually
 * taken to start the next exercise where it ran well past that rest (setting
 * up, a pause). Without them the coach judged rest from the plan alone and
 * never saw that moving between exercises took minutes.
 */
function strengthRestNote(
  exerciseIndex: number,
  exercises: readonly { sets: readonly SessionSet[] }[]
): string | undefined {
  const sets = exercises[exerciseIndex]!.sets;
  const rests = sets.map((set) => set.restSeconds);
  const parts: string[] = [];
  if (rests.some((rest) => rest !== undefined)) {
    const first = rests[0];
    parts.push(
      rests.every((rest) => rest === first)
        ? `rest ${formatDurationSeconds(first!)} after each set`
        : `rest after each set ${rests
            .slice(0, MAX_STRENGTH_SETS)
            .map((rest) => (rest === undefined ? "–" : formatDurationSeconds(rest)))
            .join(", ")}`
    );
  }
  // On the session's clock, so a superset's alternating sets are read in the
  // order they were done.
  const last = sets.reduce((latest, set) => (set.start > latest.start ? set : latest));
  const lastEnd = last.start + last.seconds;
  const next = exercises
    .flatMap((exercise, index) => (index === exerciseIndex ? [] : exercise.sets))
    .filter((set) => set.start >= lastEnd)
    .reduce<SessionSet | undefined>((soonest, set) => (!soonest || set.start < soonest.start ? set : soonest), undefined);
  if (next) {
    const gap = next.start - lastEnd;
    if (gap - (last.restSeconds ?? 0) >= TRANSITION_OVER_REST_SECONDS) {
      parts.push(`${formatDurationSeconds(gap)} before the next exercise`);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** The reps of the sets that were counted: a timed set's watch count is no rep. */
function countedReps(sets: readonly SessionSet[]): number {
  return sets.reduce((sum, set) => sum + (set.timed ? 0 : (set.reps ?? 0)), 0);
}

/** `1 set`, `4 sets`. */
function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * The set-by-set breakdown of a session recorded exercise by exercise — a
 * strength session, a Hybrid Fitness one — as the card lists it, timed sets
 * included.
 *
 * `parseStrengthDetail` has always populated this and the chat formatter never
 * printed it, so asking the coach about a strength activity returned its
 * duration and average HR and nothing about what was lifted.
 */
function formatStrengthDetailForChat(
  detail: TrainingHubActivityDetail,
  unitSystem: UnitSystem
): string | undefined {
  const exercises = detail.exerciseSets ?? [];
  if (exercises.length === 0) {
    return undefined;
  }

  // Counted from the sets listed below, so the headline and the rows agree:
  // COROS's own totals count the reps the watch counted through a timed set
  // (451 reps over rows adding up to 156), and a set no entry stands for. The
  // volume is COROS's, which no row states.
  const summary = detail.strength?.summary;
  const setCount = exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
  const repCount = exercises.reduce((sum, exercise) => sum + countedReps(exercise.sets), 0);
  const headline = [
    countOf(exercises.length, "exercise"),
    countOf(setCount, "set"),
    repCount > 0 ? countOf(repCount, "rep") : undefined,
    summary?.totalWeightKg
      ? `${formatWeightValue(summary.totalWeightKg, unitSystem)} total volume`
      : undefined
  ].filter(Boolean);

  const rows = exercises
    .slice(0, MAX_STRENGTH_EXERCISES)
    .map((exercise, exerciseIndex) => {
      const sets = exercise.sets
        .slice(0, MAX_STRENGTH_SETS)
        .map((set) => formatSessionSet(set, unitSystem));
      if (exercise.sets.length > MAX_STRENGTH_SETS) {
        sets.push(`… ${exercise.sets.length - MAX_STRENGTH_SETS} more`);
      }

      // The work sets listed beside it, as the card counts them: COROS's
      // aggregate lap can claim a set no entry stands for.
      const reps = countedReps(exercise.sets);
      const heading = [
        strengthExerciseLabel(exercise),
        countOf(exercise.sets.length, "set"),
        reps > 0 ? countOf(reps, "rep") : undefined
      ]
        .filter(Boolean)
        .join(" — ");
      const rest = strengthRestNote(exerciseIndex, exercises);
      return `- ${heading}: ${sets.join(", ")}${rest ? ` · ${rest}` : ""}`;
    });

  if (exercises.length > MAX_STRENGTH_EXERCISES) {
    rows.push(
      `… ${exercises.length - MAX_STRENGTH_EXERCISES} more exercises omitted`
    );
  }

  return [`Strength: ${headline.join(" · ")}`, ...rows].join("\n");
}

/**
 * The activity's own zone split, which is what makes "this easy run spent a
 * third of its time in Z3" sayable. Zones with no time are dropped rather than
 * printed as rows of zeros.
 *
 * Numbered as COROS numbers them: bucket 0 is Zone 1, the one under the first
 * bound, so 155–168 on a heart-rate-reserve account is Z3 here exactly as it is
 * in `get_training_zones` and on the watch. Calling bucket 0 "Below Z1" put
 * every zone one step easier than COROS says it is.
 */
function formatActivityHrZones(
  zones: TrainingHubActivityZoneBucket[] | undefined
): string | undefined {
  const used = (zones ?? []).filter((zone) => (zone.seconds ?? 0) > 0);
  if (used.length === 0) {
    return undefined;
  }

  const rows = used.map((zone) => {
    const label =
      zone.index === 0
        ? `Z1${zone.high !== undefined ? ` <${zone.high} bpm` : ""}`
        : `Z${zone.index + 1}` +
          (zone.low !== undefined && zone.high !== undefined
            ? ` ${zone.low}–${zone.high} bpm`
            : "");
    const time = formatDurationSeconds(zone.seconds ?? 0);
    return `- ${label}: ${time}${
      zone.percent !== undefined ? ` (${Math.round(zone.percent)}%)` : ""
    }`;
  });

  return ["HR zones (this activity):", ...rows].join("\n");
}

interface LapDynamicsColumn {
  header: string;
  value: (lap: TrainingHubActivityLap) => string | undefined;
}

/**
 * Only columns some lap actually carries are added, so a pool swim or a gym
 * session keeps the narrow table it had before. Elevation gain and vertical
 * oscillation are per-lap fields the parser has always filled and this table
 * never showed — the first is what explains a slow uphill lap, and the second
 * completes the form group the other columns start.
 */
function lapDynamicsColumns(unitSystem: UnitSystem): LapDynamicsColumn[] {
  return [
    {
      header: "Climb",
      value: (lap) =>
        lap.elevationGain
          ? `+${formatElevationValue(lap.elevationGain, unitSystem)}`
          : undefined
    },
    { header: "Cad", value: (lap) => lap.avgCadence?.toFixed(0) },
    { header: "Stride (m)", value: (lap) => lap.strideLength?.toFixed(2) },
    { header: "GCT (ms)", value: (lap) => lap.groundTime?.toFixed(0) },
    { header: "VO (cm)", value: (lap) => lap.verticalOscillation?.toFixed(1) },
    { header: "Vert ratio (%)", value: (lap) => lap.verticalRatio?.toFixed(1) },
    { header: "Power (W)", value: (lap) => lap.avgPower?.toFixed(0) }
  ];
}

const LAP_PHASE_LABELS: Record<string, string> = {
  warmup: "warm-up",
  work: "work",
  recovery: "recovery",
  cooldown: "cool-down",
  set: "set",
  rest: "rest"
};

/**
 * The laps in the columns the sport is read in. A gym session's laps are its
 * sets and rests, so it has no Distance or Pace column — it had both, empty on
 * every row, which the coach then read back as figures to talk about. A sport
 * that may or may not cover ground (`effort`) shows them only when a lap did.
 */
function formatLapTable(
  laps: TrainingHubActivityLap[],
  unitSystem: UnitSystem,
  reading: ActivityReading
): string {
  const capped = laps.slice(0, MAX_LAPS);
  const swim = reading === "swim";
  const moves = readsMovement(reading);
  const dynamicsColumns = moves
    ? lapDynamicsColumns(unitSystem).filter((column) =>
        capped.some((lap) => column.value(lap) !== undefined)
      )
    : [];
  const hasPhases = capped.some((lap) => lap.phase !== undefined);
  const hasDistance =
    moves && (reading !== "effort" || capped.some((lap) => (lap.distance ?? 0) > 0));
  const header = [
    "Lap",
    ...(hasPhases ? ["Phase"] : []),
    ...(hasDistance ? ["Distance"] : []),
    "Duration",
    "Avg HR",
    "Max HR",
    ...(hasDistance ? [readsSpeed(reading) ? "Speed" : "Pace"] : []),
    ...dynamicsColumns.map((column) => column.header)
  ].join(" | ");
  const rows = capped.map((lap) => {
    const lapPace =
      lap.distance && lap.duration ? lap.duration / (lap.distance / 1000) : lap.pace;
    const cols = [
      String(lap.index),
      ...(hasPhases ? [lap.phase ? LAP_PHASE_LABELS[lap.phase] ?? lap.phase : "—"] : []),
      ...(hasDistance
        ? [lap.distance ? formatDistanceValue(lap.distance, unitSystem, { swim }) : "—"]
        : []),
      lap.duration ? formatDurationSeconds(lap.duration) : "—",
      lap.avgHr ? `${lap.avgHr}` : "—",
      lap.maxHr ? `${lap.maxHr}` : "—",
      ...(hasDistance
        ? [lapPace ? formatPerformance(lapPace, reading, unitSystem, "", false) ?? "—" : "—"]
        : []),
      ...dynamicsColumns.map((column) => column.value(lap) ?? "—")
    ];
    return cols.join(" | ");
  });

  const lines = ["Laps:", header, ...rows];
  if (laps.length > MAX_LAPS) {
    lines.push(`… ${laps.length - MAX_LAPS} more laps omitted`);
  }
  if (hasPhases) {
    // The phase comes off the COROS lap mode rather than being measured, so it
    // is offered as the watch's own labelling and the HR and pace columns are
    // left to confirm it.
    lines.push(
      "Phase is the structured-workout role COROS recorded for each lap; " +
        (moves
          ? "read it against the HR and pace columns."
          : "read it against the HR columns.")
    );
  }
  return lines.join("\n");
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * The activity's calendar date in machine-local time.
 *
 * This used to be `toISOString().slice(0, 10)`, which dates an activity by its
 * UTC day: a 06:00 run in UTC+7 came back filed under the previous date, and a
 * late evening run in UTC-5 under the next one. COROS sends an epoch and the
 * rest of the app reads it locally, so this does too.
 */
function formatIsoDate(epochSeconds: number): string {
  return isoDay(new Date(epochSeconds * 1000));
}

/**
 * Date plus time of day and weekday. The hour is what makes "ran at 13:20 in
 * 30 °C" and "third early morning session this week" sayable, and it is also
 * what separates two activities filed on the same day.
 */
function formatActivityStart(epochSeconds: number): string {
  const date = new Date(epochSeconds * 1000);
  const clock = `${padTwo(date.getHours())}:${padTwo(date.getMinutes())}`;
  return `${formatIsoDate(epochSeconds)} ${clock} (${WEEKDAY_NAMES[date.getDay()]})`;
}

function formatDurationSeconds(value: number): string {
  const total = Math.max(0, Math.round(value));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * A pace in seconds per km as the sport reads it: `pace 5:10/km`, `speed
 * 24.1 km/h`, `pace 1:52 /100m` — and nothing for a gym session. `prefix`
 * leads the label ("Avg "), and `labelled: false` gives the bare figure for a
 * table cell.
 */
function formatPerformance(
  secondsPerKm: number,
  reading: ActivityReading,
  unitSystem: UnitSystem,
  prefix = "",
  labelled = true
): string | undefined {
  if (!readsMovement(reading) || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) {
    return undefined;
  }
  const [label, value] = readsSpeed(reading)
    ? ["speed", formatSpeedValue(3600 / secondsPerKm, unitSystem)]
    : reading === "swim"
      ? ["pace", formatSwimPace(secondsPerKm, unitSystem)]
      : ["pace", formatPaceSeconds(secondsPerKm, unitSystem)];
  if (!labelled) {
    return value;
  }
  const named = prefix ? `${prefix}${label}` : label;
  return prefix ? `${named}: ${value}` : `${named} ${value}`;
}

function formatPaceSeconds(
  paceSecondsPerKm: number,
  unitSystem: UnitSystem = "metric"
): string {
  return formatPaceValue(paceSecondsPerKm, unitSystem).replace(" /", "/");
}

export { formatDurationSeconds, formatPaceSeconds };
