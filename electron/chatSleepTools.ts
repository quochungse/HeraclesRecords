import { dateFromDayKey, dayKey, dayKeyDaysAgo, dayLabel } from "./chatDayKeys";
import { SLEEP_TARGET_MINUTES } from "./coachThresholdMetrics";
import { callCorosMcpTool, getCorosMcpTools, isCorosMcpUsable } from "./corosMcpService";
import { getCachedSleepNight, getSleepHistory } from "./sleepHistoryService";
import { getSleepNightSeries } from "./sleepSeriesService";
import { getSleepNightStages } from "./sleepStagesService";
import { getHeartSeries } from "./stressHeartService";
import { nightCourse, stageMinutesOf } from "./sleepStageFacts";
import { parseStressSeries } from "./sleepSeriesParser";
import {
  isNapOnlyRecord,
  isSleepDayRecord,
  napMinutes,
  totalSleepMinutes
} from "./sleepMetrics";
import type {
  CorosMcpTool,
  HeartSeriesSnapshot,
  SleepHistorySnapshot,
  SleepNightSeries,
  SleepNightStages,
  SleepSeriesPoint,
  SleepStageName,
  SleepStagePeriod,
  TrainingHubSleepRecord
} from "./types";

/**
 * Sleep for the coach, read through the Sleep screen's cache.
 *
 * Before this the only way to sleep was the raw COROS MCP tool, which keeps
 * about nine weeks, answers in prose, rejects any date that is not `yyyyMMdd`,
 * and costs a network round trip for nights that cannot have changed.
 * `getSleepHistory` already holds every night the app has seen for 400 days,
 * refetches only last night and partial ones, and has sleep heart rate folded
 * in from the daily-health feed.
 */

export const CHAT_SLEEP_TOOL_NAMES = ["get_sleep_summary"] as const;

export type ChatSleepToolName = (typeof CHAT_SLEEP_TOOL_NAMES)[number];

export function isChatSleepTool(name: string): name is ChatSleepToolName {
  return (CHAT_SLEEP_TOOL_NAMES as readonly string[]).includes(name);
}

const DEFAULT_SLEEP_NIGHTS = 7;
const MAX_SLEEP_NIGHTS = 90;
/** Up to this many nights are listed one by one; a longer window by week. */
const NIGHTLY_TABLE_MAX = 14;
const NIGHTLY_TAIL = 7;

export function getChatSleepTools(): CorosMcpTool[] {
  if (!isCorosMcpUsable()) {
    return [];
  }

  return [
    {
      name: "get_sleep_summary",
      description:
        "Nightly sleep from COROS: duration, sleep score, deep/light/REM/awake " +
        "share, wake-ups, sleep window, overnight HR and naps, led by window " +
        "averages and the net deficit against 8 h a night. Totals are the whole " +
        "day's sleep, main sleep plus naps; the stage shares and the score " +
        "describe the main sleep alone, and a day the athlete only napped has " +
        "neither. Served from the app's " +
        "sleep cache, which keeps nights COROS drops after ~9 weeks. Nights are " +
        "dated by wake-up day, so today's date is last night. Windows over 14 " +
        "nights are rolled up by week with the last 7 nights listed. Pass night " +
        "for one night's stages, HRV and stress detail instead, stress_day for a " +
        "whole day's stress by hour, or heart_day for a whole day's heart rate by hour.",
      inputSchema: {
        type: "object",
        properties: {
          days: {
            type: "integer",
            minimum: 1,
            maximum: MAX_SLEEP_NIGHTS,
            description: `Nights back from today (default ${DEFAULT_SLEEP_NIGHTS}, max ${MAX_SLEEP_NIGHTS}).`
          },
          night: {
            type: "string",
            description:
              "One night as YYYYMMDD (its wake-up day) for that night's stages " +
              "in order (falling asleep, first deep and REM, wake-ups, hour by " +
              "hour), HRV course, COROS's own HRV assessment and sleeping " +
              "stress. COROS keeps stages for months, HRV and stress samples " +
              "about a week."
          },
          stress_day: {
            type: "string",
            description:
              "One calendar day as YYYYMMDD for its stress course, sleep included: " +
              "average, peak, time in COROS's bands and hour by hour. About a week back."
          },
          heart_day: {
            type: "string",
            description:
              "One calendar day as YYYYMMDD for its heart rate a minute, sessions " +
              "included at their average workout heart rate: lowest and highest " +
              "with their times, and each hour's low, average and high. COROS keeps months."
          }
        }
      }
    }
  ];
}

export function parseSleepNights(value: unknown): number {
  const nights = Math.round(Number(value));
  return Number.isFinite(nights) && nights >= 1
    ? Math.min(nights, MAX_SLEEP_NIGHTS)
    : DEFAULT_SLEEP_NIGHTS;
}

/** The night asked for, as `yyyyMMdd`, or undefined when the window was asked for. */
export function parseSleepNightArgument(
  value: unknown,
  field: "night" | "stress_day" | "heart_day" = "night"
): string | undefined {
  const night = String(value ?? "").trim().replace(/-/g, "");
  if (!night) {
    return undefined;
  }
  if (!/^\d{8}$/.test(night)) {
    throw new Error(
      field === "night" ? "night must be YYYYMMDD (the wake-up day)." : `${field} must be YYYYMMDD.`
    );
  }
  return night;
}

/** Nights back from today a given day sits. */
function nightsBackFrom(night: string, today: Date): number {
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(
    Math.round((midnight.getTime() - dateFromDayKey(night).getTime()) / 86_400_000) + 1,
    1
  );
}

/** How far back COROS still answers for a night. Older ones live only on disk. */
const COROS_SLEEP_RETENTION_NIGHTS = 63;

/**
 * The row for one night: from disk when it is there, and otherwise from a fill
 * — but only for a night COROS can still answer for. Asking for a 60-night
 * window to find one settled row is the wasteful shape this avoids, and past
 * COROS's retention the fill could not have returned it anyway.
 */
async function sleepNightRecord(
  night: string,
  today: Date
): Promise<TrainingHubSleepRecord | undefined> {
  const cached = getCachedSleepNight(night);
  const back = nightsBackFrom(night, today);
  if (cached || back > COROS_SLEEP_RETENTION_NIGHTS) {
    return cached;
  }
  const filled = await getSleepHistory({ days: back });
  return filled.records.find((record) => record.happenDay === night);
}

export async function handleChatSleepTool(
  _name: ChatSleepToolName,
  args: Record<string, unknown>
): Promise<string> {
  try {
    // Parsed inside the try, so a malformed night reads as this tool's failure
    // like every other one rather than as a bare message with no tool named.
    const night = parseSleepNightArgument(args.night);
    const stressDay = parseSleepNightArgument(args.stress_day, "stress_day");
    const heartDay = parseSleepNightArgument(args.heart_day, "heart_day");
    const nights = parseSleepNights(args.days);
    if (stressDay) {
      return formatStressDayForChat(stressDay, await readStressDay(stressDay));
    }
    if (heartDay) {
      return formatHeartDayForChat(heartDay, await getHeartSeries({ fromDay: heartDay, toDay: heartDay }));
    }
    if (night) {
      const today = new Date();
      // The night's own row and its samples are two different caches, and
      // neither can stand in for the other.
      const [record, series, stages] = await Promise.all([
        sleepNightRecord(night, today),
        getSleepNightSeries({ happenDay: night }),
        // The stages are a third cache; a failure there leaves the rest.
        getSleepNightStages({ happenDay: night }).catch(() => undefined)
      ]);
      return formatSleepNightForChat(night, record, series, stages);
    }
    return formatSleepSummaryForChat(await getSleepHistory({ days: nights }), nights);
  } catch (caught) {
    const detail = caught instanceof Error ? caught.message : String(caught);
    throw new Error(`get_sleep_summary failed: ${detail}`);
  }
}

const STRESS_TOOL = "queryStressTimeSeries";

/**
 * One day's stress samples. The remote tool answers with every 5-minute point
 * of the day — ~21k characters a day handed to the model — so it is not
 * offered to Coach, and this reads it and hands back the shape instead.
 */
async function readStressDay(day: string): Promise<SleepSeriesPoint[]> {
  if (!getCorosMcpTools().some((tool) => tool.name === STRESS_TOOL)) {
    throw new Error("the COROS MCP server offers no stress series.");
  }
  const response = await callCorosMcpTool(STRESS_TOOL, { startDate: day, endDate: day, days: 1 });
  return parseStressSeries(response).filter((point) => localDayKey(point.localAt) === day);
}

function localDayKey(localAt: number): string {
  const date = new Date(localAt);
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(
    date.getUTCDate()
  ).padStart(2, "0")}`;
}

/** COROS's stress bands, as its app draws them: 0–25, 26–50, 51–75, 76–100. */
const STRESS_BANDS = [
  { label: "rest", max: 25 },
  { label: "low", max: 50 },
  { label: "medium", max: 75 },
  { label: "high", max: Number.POSITIVE_INFINITY }
] as const;

/** The spacing COROS samples at, from the samples themselves. */
function sampleSeconds(points: SleepSeriesPoint[]): number {
  const gaps = points
    .slice(1)
    .map((point, index) => (point.at - points[index]!.at) / 1000)
    .filter((gap) => gap > 0)
    .sort((left, right) => left - right);
  return gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)]! : 300;
}

export function formatStressDayForChat(day: string, points: SleepSeriesPoint[]): string {
  if (points.length === 0) {
    return `No stress samples for ${dayLabel(day)}. COROS keeps them about a week, and a day the watch was off has none.`;
  }

  const step = sampleSeconds(points);
  const values = points.map((point) => point.value);
  const average = values.reduce((total, value) => total + value, 0) / values.length;
  const peak = points.reduce((best, point) => (point.value > best.value ? point : best), points[0]!);
  const bands = STRESS_BANDS.map((band, index) => {
    const floor = index === 0 ? Number.NEGATIVE_INFINITY : STRESS_BANDS[index - 1]!.max;
    const count = values.filter((value) => value > floor && value <= band.max).length;
    return count > 0 ? `${band.label} ${formatSleepMinutes((count * step) / 60)}` : undefined;
  }).filter(Boolean);

  const hours = new Map<number, number[]>();
  for (const point of points) {
    const hour = new Date(point.localAt).getUTCHours();
    hours.set(hour, [...(hours.get(hour) ?? []), point.value]);
  }
  const hourly = [...hours.entries()]
    .sort(([left], [right]) => left - right)
    .map(([hour, readings]) => {
      const mean = readings.reduce((total, value) => total + value, 0) / readings.length;
      return `${String(hour).padStart(2, "0")} | ${Math.round(mean)} | ${Math.max(...readings)}`;
    });

  return [
    `Stress on ${dayLabel(day)} (COROS, 0–100, ${points.length} samples every ~${Math.round(step / 60)} min, ` +
      `${points[0]!.clock}–${points[points.length - 1]!.clock}; sleep is included):`,
    `- Average ${Math.round(average)}, peak ${Math.round(peak.value)} at ${peak.clock}`,
    `- Time in COROS's bands: ${bands.join(", ")}`,
    "",
    "Hour | Avg | Peak",
    ...hourly
  ].join("\n");
}

// ----- Formatting -----------------------------------------------------------

/** "7h12" — a night's length at a glance, and short enough for a table cell. */
function formatSleepMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, "0")}`;
}

function share(
  percent: number | undefined,
  minutes: number | undefined,
  total: number | undefined
): number | undefined {
  if (percent !== undefined && Number.isFinite(percent)) {
    return percent;
  }
  return minutes !== undefined && total ? (minutes / total) * 100 : undefined;
}

function stages(record: TrainingHubSleepRecord): string | undefined {
  const values = [
    share(record.deepPercent, record.deepMinutes, record.totalMinutes),
    share(record.lightPercent, record.lightMinutes, record.totalMinutes),
    share(record.remPercent, record.remMinutes, record.totalMinutes),
    share(record.awakePercent, record.awakeMinutes, record.totalMinutes)
  ];
  return values.some((value) => value !== undefined)
    ? values.map((value) => (value === undefined ? "—" : String(Math.round(value)))).join("/")
    : undefined;
}

function mean(values: (number | undefined)[]): number | undefined {
  const present = values.filter(
    (value): value is number => value !== undefined && Number.isFinite(value)
  );
  return present.length > 0
    ? present.reduce((total, value) => total + value, 0) / present.length
    : undefined;
}

/**
 * A day whose numbers are final — what averages and the deficit are taken over.
 *
 * Measured on the whole day's sleep, so a day of nothing but naps counts as
 * the sleep it was rather than as a night that never happened.
 */
function isSettled(record: TrainingHubSleepRecord): boolean {
  return record.completeness !== "partial" && (totalSleepMinutes(record) ?? 0) > 0;
}

interface Column {
  header: string;
  value: (record: TrainingHubSleepRecord) => string | undefined;
}

const NIGHT_COLUMNS: Column[] = [
  {
    // The whole day's sleep. A column is dropped when no night fills it, so on
    // the ordinary window — no naps anywhere — this stays the only duration
    // column and the table reads exactly as it did.
    header: "Total",
    value: (record) => {
      const total = totalSleepMinutes(record);
      if (total === undefined) {
        return undefined;
      }
      return `${formatSleepMinutes(total)}${
        record.completeness === "partial" ? " (partial)" : ""
      }${isNapOnlyRecord(record) ? " (naps only)" : ""}`;
    }
  },
  {
    // Only where it says something Total does not: the stage shares and the
    // score beside it are this figure's, not the total's.
    header: "Main sleep",
    value: (record) =>
      (napMinutes(record) ?? 0) > 0 && record.totalMinutes !== undefined
        ? formatSleepMinutes(record.totalMinutes)
        : undefined
  },
  { header: "Score", value: (record) => (record.score !== undefined ? String(Math.round(record.score)) : undefined) },
  { header: "Deep/Light/REM/Awake %", value: stages },
  {
    header: "Wake-ups >5 min",
    value: (record) =>
      record.awakeCountOverFiveMinutes !== undefined ? String(record.awakeCountOverFiveMinutes) : undefined
  },
  {
    header: "Window",
    value: (record) =>
      record.sleepStart && record.sleepEnd ? `${record.sleepStart}–${record.sleepEnd}` : undefined
  },
  {
    header: "HR avg (min)",
    value: (record) =>
      record.avgHr !== undefined
        ? `${Math.round(record.avgHr)}${record.minHr !== undefined ? ` (${Math.round(record.minHr)})` : ""}`
        : undefined
  },
  {
    header: "Nap",
    value: (record) => {
      const naps = napMinutes(record) ?? 0;
      if (naps <= 0) {
        return undefined;
      }
      const count = record.napWindows?.length ?? 0;
      // Same form as every other duration in the table: a nap can be four
      // hours, and "278 min" reads as a number rather than as a length.
      return `${formatSleepMinutes(naps)}${count > 1 ? ` ×${count}` : ""}`;
    }
  }
];

function nightTable(nights: TrainingHubSleepRecord[]): string[] {
  const used = NIGHT_COLUMNS.filter((column) => nights.some((night) => column.value(night) !== undefined));
  return [
    ["Night", ...used.map((column) => column.header)].join(" | "),
    ...nights.map((night) =>
      [dayLabel(night.happenDay), ...used.map((column) => column.value(night) ?? "—")].join(" | ")
    )
  ];
}

function weekTable(nights: TrainingHubSleepRecord[]): string[] {
  const weeks = new Map<string, TrainingHubSleepRecord[]>();
  for (const night of nights) {
    const monday = dateFromDayKey(night.happenDay);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const key = dayKey(monday);
    weeks.set(key, [...(weeks.get(key) ?? []), night]);
  }

  const rows = [...weeks.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([start, week]) => {
      const settled = week.filter(isSettled);
      const total = mean(settled.map((night) => totalSleepMinutes(night)));
      const score = mean(settled.map((night) => night.score));
      const deep = mean(settled.map((night) => share(night.deepPercent, night.deepMinutes, night.totalMinutes)));
      const rem = mean(settled.map((night) => share(night.remPercent, night.remMinutes, night.totalMinutes)));
      const hr = mean(settled.map((night) => night.avgHr));
      return [
        dayLabel(start),
        String(settled.length),
        total !== undefined ? formatSleepMinutes(total) : "—",
        score !== undefined ? String(Math.round(score)) : "—",
        deep !== undefined ? String(Math.round(deep)) : "—",
        rem !== undefined ? String(Math.round(rem)) : "—",
        hr !== undefined ? String(Math.round(hr)) : "—"
      ].join(" | ");
    });

  return ["Week of | Nights | Avg total | Avg score | Deep % | REM % | HR avg", ...rows];
}

/**
 * Sleep as the coach reads it: averages and the net deficit first — both taken
 * over settled nights only, since a night still syncing reads as a short one —
 * then the nights themselves.
 */
export function formatSleepSummaryForChat(
  snapshot: SleepHistorySnapshot,
  nights: number,
  today: Date = new Date()
): string {
  // Windowed here as well as by the caller: `getSleepHistory` already returns
  // the window, but a formatter that trusts its input silently prints thirty
  // rows under a "last 7 nights" heading the day some caller forgets to.
  const from = dayKeyDaysAgo(today, nights - 1);
  const records = snapshot.records
    .filter((record) => isSleepDayRecord(record) && record.happenDay >= from)
    .sort((left, right) => left.happenDay.localeCompare(right.happenDay));
  const errorNote = snapshot.error
    ? `The latest COROS fetch failed (${snapshot.error}), so only cached nights are shown.`
    : undefined;

  if (records.length === 0) {
    if (snapshot.mcpState === "disconnected") {
      return (
        "No sleep data: COROS MCP is not connected. Ask the athlete to connect it " +
        "in Settings → MCP Servers."
      );
    }
    if (snapshot.mcpState === "unreachable") {
      // The error, where there is one, belongs here rather than in the generic
      // line below: this is the branch where a failed fetch is the whole story.
      return [
        "No sleep data: the COROS MCP server is connected but did not answer.",
        "It may be offline; nothing needs connecting.",
        errorNote
      ]
        .filter(Boolean)
        .join(" ");
    }
    return [`No sleep recorded in the last ${nights} nights.`, errorNote].filter(Boolean).join(" ");
  }

  const settled = records.filter(isSettled);
  const lines = [
    `Sleep, last ${nights} nights (dated by wake-up day, so the night after a day's training ` +
      `is the next date; ${records.length} of ${nights} recorded):`
  ];

  if (settled.length > 0) {
    const total = mean(settled.map((night) => totalSleepMinutes(night)));
    const score = mean(settled.map((night) => night.score));
    const deep = mean(settled.map((night) => share(night.deepPercent, night.deepMinutes, night.totalMinutes)));
    const rem = mean(settled.map((night) => share(night.remPercent, night.remMinutes, night.totalMinutes)));
    const hr = mean(settled.map((night) => night.avgHr));
    const average = [
      total !== undefined ? formatSleepMinutes(total) : undefined,
      score !== undefined ? `score ${Math.round(score)}` : undefined,
      deep !== undefined ? `deep ${Math.round(deep)}%` : undefined,
      rem !== undefined ? `REM ${Math.round(rem)}%` : undefined,
      hr !== undefined ? `overnight HR ${Math.round(hr)} bpm` : undefined
    ].filter(Boolean);
    lines.push(`- Average per settled night: ${average.join(" · ")}`);

    // Nets out, as the sleep-debt trigger does: a long night pays back a short
    // one, and a night with no reading counts on neither side.
    const slept = settled.reduce((sum, night) => sum + (totalSleepMinutes(night) ?? 0), 0);
    const deficit = settled.length * SLEEP_TARGET_MINUTES - slept;
    lines.push(
      `- Net against 8 h a night over ${settled.length} settled night${settled.length === 1 ? "" : "s"}: ` +
        (deficit > 0
          ? `${formatSleepMinutes(deficit)} short`
          : `${formatSleepMinutes(-deficit)} over`)
    );
  }

  if (settled.length < records.length) {
    lines.push("- Nights marked partial were still syncing and are left out of the averages.");
  }
  if (!records.some((record) => record.happenDay === dayKey(today))) {
    lines.push("- Last night is not in yet (the watch may not have synced).");
  }
  if (errorNote) {
    lines.push(`- ${errorNote}`);
  }

  lines.push(
    "- One night's HRV course and sleeping stress: call again with night=YYYYMMDD."
  );

  if (nights <= NIGHTLY_TABLE_MAX) {
    lines.push("", ...nightTable(records));
  } else {
    lines.push(
      "",
      "Weekly (Mon–Sun, averages over settled nights):",
      ...weekTable(records),
      "",
      `Last ${NIGHTLY_TAIL} nights:`,
      ...nightTable(records.slice(-NIGHTLY_TAIL))
    );
  }

  return lines.join("\n");
}

/**
 * The night itself, in prose rather than as a row of table cells: a single
 * night reads once, so it is written the way it would be said.
 */
function nightHighlights(record: TrainingHubSleepRecord): string {
  const stageShares = stages(record);
  const wakeUps = record.awakeCountOverFiveMinutes;
  const total = totalSleepMinutes(record);
  const naps = napMinutes(record) ?? 0;
  return [
    total !== undefined
      ? `${formatSleepMinutes(total)}${
          naps > 0 && record.totalMinutes !== undefined
            ? ` total (${formatSleepMinutes(record.totalMinutes)} main sleep)`
            : ""
        }${record.completeness === "partial" ? " (partial)" : ""}${
          isNapOnlyRecord(record) ? " of naps, no main sleep" : ""
        }`
      : undefined,
    record.score !== undefined ? `score ${Math.round(record.score)}` : undefined,
    stageShares ? `deep/light/REM/awake ${stageShares}%` : undefined,
    wakeUps !== undefined ? `${wakeUps} wake-up${wakeUps === 1 ? "" : "s"} >5 min` : undefined,
    record.sleepStart && record.sleepEnd
      ? `window ${record.sleepStart}–${record.sleepEnd}`
      : undefined,
    record.avgHr !== undefined
      ? `HR ${Math.round(record.avgHr)} avg${
          record.minHr !== undefined ? ` (${Math.round(record.minHr)} min)` : ""
        }`
      : undefined,
    // Not on a nap-only day: the duration above is already those naps, and
    // "4h38 of naps, no main sleep · nap 278 min" says it twice.
    naps > 0 && !isNapOnlyRecord(record) ? `nap ${Math.round(naps)} min` : undefined
  ]
    .filter(Boolean)
    .join(" · ");
}

function seriesStats(points: SleepSeriesPoint[]):
  | { average: number; low: number; high: number; first: number; last: number; count: number }
  | undefined {
  const values = points
    .map((point) => point.value)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (values.length === 0) {
    return undefined;
  }
  // Thirds rather than halves, for the same reason the activity form trend
  // takes thirds: the middle of the night must not cancel a drift out.
  const size = Math.max(1, Math.floor(values.length / 3));
  const mean = (slice: number[]) =>
    slice.reduce((total, value) => total + value, 0) / slice.length;
  return {
    average: mean(values),
    low: Math.min(...values),
    high: Math.max(...values),
    first: mean(values.slice(0, size)),
    last: mean(values.slice(-size)),
    count: values.length
  };
}

/**
 * One night in depth: the row from the night list, then what the two series
 * inside the sleep window did.
 *
 * The samples are summarised rather than listed — a night carries roughly a
 * hundred HRV points and three hundred stress points, and a coach reads the
 * shape, not the points. COROS's own HRV verdict is passed through untouched:
 * it is their assessment against their baseline, and recomputing it here would
 * quietly invent a second opinion.
 */
export function formatSleepNightForChat(
  night: string,
  record: TrainingHubSleepRecord | undefined,
  series: SleepNightSeries,
  stages?: SleepNightStages
): string {
  const lines = [`Sleep detail for ${dayLabel(night)} (wake-up day):`];

  if (record) {
    lines.push(`- Night: ${nightHighlights(record)}`);
  } else {
    lines.push("- No sleep record for this night.");
  }

  const staged = stages ? stageLines(stages) : [];
  lines.push(...staged);

  const hrv = seriesStats(series.hrv);
  if (hrv) {
    lines.push(
      `- HRV through the night: average ${Math.round(hrv.average)} · low ${Math.round(hrv.low)} · ` +
        `high ${Math.round(hrv.high)} · first third ${Math.round(hrv.first)} → last third ` +
        `${Math.round(hrv.last)} (${hrv.count} samples)`
    );
  }

  const assessment = series.assessment;
  if (assessment) {
    const parts = [
      assessment.avg !== undefined ? `average ${Math.round(assessment.avg)}` : undefined,
      assessment.normalLow !== undefined && assessment.normalHigh !== undefined
        ? `normal range ${Math.round(assessment.normalLow)}–${Math.round(assessment.normalHigh)}`
        : undefined,
      assessment.baseline !== undefined
        ? `baseline ${Math.round(assessment.baseline)}`
        : undefined,
      assessment.evaluation
    ].filter(Boolean);
    if (parts.length > 0) {
      lines.push(`- COROS HRV assessment: ${parts.join(" · ")}`);
    }
  }

  const stress = seriesStats(series.stress);
  if (stress) {
    lines.push(
      `- Stress while asleep: average ${Math.round(stress.average)} · peak ${Math.round(stress.high)} ` +
        `(${stress.count} samples)`
    );
  }

  if (!hrv && !stress) {
    lines.push(
      series.mcpState === "ready"
        ? "- No HRV or stress samples for this night. COROS keeps them about a week, so " +
            "older nights have none."
        : series.mcpState === "unreachable"
          ? "- No samples: the COROS MCP server did not answer."
          : "- No samples: COROS MCP is not connected."
    );
  }
  if (series.error) {
    lines.push(`- ${series.error}`);
  }
  if (stages?.error) {
    lines.push(`- Stages: ${stages.error}`);
  }

  return lines.join("\n");
}

// ----- A night's stages -------------------------------------------------------

/** A stage's stretch in the athlete's own clock ("23:41"). */
function stageClock(localAt: number): string {
  const date = new Date(localAt);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

function minutesOf(start: number, end: number): number {
  return stageMinutesOf({ startLocal: start, endLocal: end });
}

/** One period's course: when sleep came, when deep and REM first did, the wake-ups. */
function periodCourse(period: SleepStagePeriod): string {
  const course = nightCourse(period);
  const { onset, firstDeep: deep, firstRem: rem, wakes, longestWake } = course;

  const parts = [
    onset
      ? `asleep at ${stageClock(onset.startLocal)} (${minutesOf(period.startLocal, onset.startLocal)} min after the window opened)`
      : "never scored as asleep",
    deep ? `first deep ${stageClock(deep.startLocal)}` : "no deep",
    rem ? `first REM ${stageClock(rem.startLocal)}` : "no REM",
    wakes.length > 0
      ? `${wakes.length} wake-up${wakes.length === 1 ? "" : "s"} after falling asleep (${wakes
          .reduce((total, interval) => total + minutesOf(interval.startLocal, interval.endLocal), 0)} min in all` +
        (longestWake
          ? `, longest ${minutesOf(longestWake.startLocal, longestWake.endLocal)} min at ${stageClock(longestWake.startLocal)})`
          : ")")
      : "no wake-ups after falling asleep",
    deep ? `deep in ${course.deepBlocks} blocks, longest ${course.longestDeep} min` : undefined,
    rem ? `REM in ${course.remBlocks} blocks, longest ${course.longestRem} min` : undefined
  ].filter(Boolean);
  return parts.join("; ");
}

/** Each clock hour's minutes per stage, in the order the night went. */
function hourTable(period: SleepStagePeriod): string[] {
  const hours = new Map<number, Partial<Record<SleepStageName, number>>>();
  for (const interval of period.intervals) {
    for (let at = interval.startLocal; at < interval.endLocal; ) {
      const hourStart = Math.floor(at / 3_600_000) * 3_600_000;
      const until = Math.min(interval.endLocal, hourStart + 3_600_000);
      const row = hours.get(hourStart) ?? {};
      row[interval.stage] = (row[interval.stage] ?? 0) + (until - at) / 60_000;
      hours.set(hourStart, row);
      at = until;
    }
  }
  const cell = (value: number | undefined) => (value && value >= 0.5 ? String(Math.round(value)) : "–");
  return [
    "Hour | Deep | Light | REM | Awake (minutes)",
    ...[...hours.entries()]
      .sort(([left], [right]) => left - right)
      .map(([hourStart, row]) =>
        [
          stageClock(hourStart).slice(0, 2),
          cell(row.deep),
          cell(row.light),
          cell(row.rem),
          cell((row.awake ?? 0) + (row.off ?? 0) + (row.active ?? 0) + (row.unclear ?? 0))
        ].join(" | ")
      )
  ];
}

function stageLines(stages: SleepNightStages): string[] {
  if (stages.periods.length === 0) return [];
  const lines: string[] = [];
  for (const period of stages.periods) {
    const window = `${stageClock(period.startLocal)}–${stageClock(period.endLocal)}`;
    if (period.kind === "main") {
      lines.push(`- Stages (COROS, interval by interval), main sleep ${window}: ${periodCourse(period)}`);
      lines.push("", ...hourTable(period), "");
    } else {
      const minutes = new Map<SleepStageName, number>();
      for (const interval of period.intervals) {
        minutes.set(interval.stage, (minutes.get(interval.stage) ?? 0) + minutesOf(interval.startLocal, interval.endLocal));
      }
      lines.push(
        `- Nap ${window}: ${[...minutes.entries()].map(([stage, value]) => `${stage} ${value} min`).join(", ")}`
      );
    }
  }
  return lines;
}

// ----- A day's heart rate -----------------------------------------------------

/**
 * A day's heart rate a minute, as hour rows: 1,440 readings would be ~10k
 * characters handed to the model, an hour a row is ~600.
 */
export function formatHeartDayForChat(day: string, snapshot: HeartSeriesSnapshot): string {
  const series = snapshot.days.find((entry) => entry.day === day);
  const read = series?.minutes.flatMap((bpm, minute) => (bpm === null ? [] : [{ minute, bpm }])) ?? [];
  if (read.length === 0) {
    const why = snapshot.error
      ? ` (${snapshot.error})`
      : snapshot.mcpState === "unreachable"
        ? " (the COROS MCP server did not answer)"
        : snapshot.mcpState === "disconnected"
          ? " (COROS MCP is not connected)"
          : "";
    return `No heart rate readings for ${dayLabel(day)}${why}. A day the watch was off has none.`;
  }
  const clock = (minute: number) =>
    `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  const low = read.reduce((best, entry) => (entry.bpm < best.bpm ? entry : best));
  const high = read.reduce((best, entry) => (entry.bpm > best.bpm ? entry : best));
  const hours = new Map<number, number[]>();
  for (const entry of read) {
    const hour = Math.floor(entry.minute / 60);
    hours.set(hour, [...(hours.get(hour) ?? []), entry.bpm]);
  }
  const rows = [...hours.entries()]
    .sort(([left], [right]) => left - right)
    .map(([hour, values]) => {
      const mean = values.reduce((total, value) => total + value, 0) / values.length;
      return `${String(hour).padStart(2, "0")} | ${Math.min(...values)} | ${Math.round(mean)} | ${Math.max(...values)} | ${values.length}`;
    });
  return [
    `Heart rate on ${dayLabel(day)} (COROS, bpm, a reading a minute — ${read.length} minutes read, ` +
      `${clock(read[0]!.minute)}–${clock(read[read.length - 1]!.minute)}; a session's minutes are its average workout heart rate):`,
    `- Lowest ${low.bpm} at ${clock(low.minute)}, highest ${high.bpm} at ${clock(high.minute)}`,
    "",
    "Hour | Low | Avg | High | Minutes read",
    ...rows
  ].join("\n");
}
