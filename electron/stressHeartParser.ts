import type {
  HeartDaySeries,
  StressDaySeries,
  StressHeartDay,
  StressLevelMinutes
} from "./types";

/**
 * Parsers for the COROS MCP answers behind Stress level and Heart rate. All
 * answer in prose, dated in the athlete's COROS timezone. Shapes captured live
 * on 2026-12-18 (COROS MCP of 2026-12-17, which folded `queryStressLevel`,
 * `queryAvgHeartRate` and `queryRestingHeartRate` into `queryDailyHealthData`):
 *
 *   Daily Health Data — 20261210 to 20261218      (metrics=stress)
 *
 *   --- 20261217 ---
 *   Average Stress: 16
 *   Relaxed: 7h 45m (89%)
 *   Low: 15m (3%)
 *   Medium: 10m (2%)
 *   High: 30m (6%)
 *
 *   --- 20261217 ---                              (metrics=heartRate)
 *   Heart Rate: Avg 65 bpm | Min 44 bpm | Max 162 bpm
 *   Test RHR: 52 bpm
 *
 * A day COROS has nothing for yet says "No data" on each line. The series:
 *
 *   Stress Time Series — 2026-11-17 to 2026-11-23
 *   ========================
 *
 *   2026-11-17:
 *     timestamp=1794848690, timezone=28, stress=9, score=1, stressHrv=0, stressHr=0
 *
 *   Heart rate 2026-12-17 (UTC+07:00), 1-minute samples, 568 points; "-" = no sample
 *   00:00 55 60 58 56 … (sixty one-minute slots an hour)
 *
 * Node-free: the renderer reads the level bands and the day keys from here.
 */

/** How many five-minute slots a day of stress readings has. */
export const STRESS_SLOTS_PER_DAY = 288;

/** A day with no reading yet: every slot `null`. */
export function emptyStressSlots(): Array<number | null> {
  return Array.from({ length: STRESS_SLOTS_PER_DAY }, () => null);
}

// --- Day keys: local calendar days, written `YYYYMMDD` ----------------------

export function dayKeyOf(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

/** A day key's local midnight. */
export function dayDate(day: string): Date {
  return new Date(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
}

/** The day `days` calendar days after `day` (before it when negative). */
export function shiftDay(day: string, days: number): string {
  const date = dayDate(day);
  date.setDate(date.getDate() + days);
  return dayKeyOf(date);
}

/** Every day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    out.push(day);
  }
  return out;
}

export type StressLevelKey = keyof StressLevelMinutes;

/** COROS's four levels, calmest first, each with the highest reading it holds. */
export const STRESS_LEVELS: ReadonlyArray<{ key: StressLevelKey; max: number }> = [
  { key: "relaxed", max: 25 },
  { key: "low", max: 50 },
  { key: "medium", max: 75 },
  { key: "high", max: 100 }
];

/** The level a reading or an average falls in, by COROS's own bands. */
export function stressLevelOf(value: number): StressLevelKey {
  return (STRESS_LEVELS.find((level) => value <= level.max) ?? STRESS_LEVELS[3]).key;
}

/** Measured minutes across the four levels. */
export function measuredMinutes(levels: StressLevelMinutes | undefined): number {
  return levels ? levels.relaxed + levels.low + levels.medium + levels.high : 0;
}

/** COROS counts its offset in quarter-hours: 28 is UTC+7. */
const TIMEZONE_UNIT_MS = 15 * 60 * 1000;

function unwrap(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"')) {
    return trimmed;
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return typeof parsed === "string" ? parsed : trimmed;
  } catch {
    return trimmed;
  }
}

function keyOfIso(iso: string): string {
  return iso.replace(/-/g, "");
}

/** A figure COROS reports as 0 or below is one it did not measure. */
function measured(value: number): number | undefined {
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * The response cut into its day blocks, keyed `YYYYMMDD`. A block runs from its
 * `YYYY-MM-DD:` heading to the next one, so a day's lines are never read into
 * the day before it.
 */
function dayBlocks(response: string): Map<string, string> {
  const text = unwrap(response);
  const blocks = new Map<string, string>();
  const heading = /^\s*(\d{4}-\d{2}-\d{2}):[ \t]*(.*)$/gm;
  const starts: Array<{ day: string; at: number; from: number; rest: string }> = [];

  for (const match of text.matchAll(heading)) {
    const at = match.index ?? 0;
    starts.push({ day: keyOfIso(match[1]), at, from: at + match[0].length, rest: match[2] });
  }

  starts.forEach((start, index) => {
    const end = index + 1 < starts.length ? starts[index + 1].at : text.length;
    blocks.set(start.day, `${start.rest}\n${text.slice(start.from, end)}`);
  });

  return blocks;
}

/** "7h 20m", "1h", "45m", "0m" → minutes. */
function durationMinutes(value: string): number | undefined {
  const hours = value.match(/(\d+)\s*h/i);
  const minutes = value.match(/(\d+)\s*m(?!s)/i);
  if (!hours && !minutes) {
    return undefined;
  }
  return Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0);
}

/**
 * `queryDailyHealthData`'s day blocks, keyed `YYYYMMDD`: each runs from its
 * `--- YYYYMMDD ---` heading to the next one.
 */
function dailyHealthBlocks(response: string): Map<string, string> {
  const text = unwrap(response);
  const blocks = new Map<string, string>();
  const heading = /^\s*---\s*(\d{8})\s*---\s*$/gm;
  const starts = [...text.matchAll(heading)].map((match) => ({
    day: match[1],
    at: match.index ?? 0,
    from: (match.index ?? 0) + match[0].length
  }));

  starts.forEach((start, index) => {
    const end = index + 1 < starts.length ? starts[index + 1].at : text.length;
    blocks.set(start.day, text.slice(start.from, end));
  });

  return blocks;
}

/**
 * The days a `queryDailyHealthData` answer speaks of: a `--- yyyyMMdd ---`
 * block holding a line this parser reads, figures or "No data". An answer in
 * other words (an error, a format not seen) states no day, and a day it does
 * not state is not known to be empty.
 */
export function dailyHealthDaysStated(response: string): Set<string> {
  const known = /^\s*(?:Average Stress|Relaxed|Low|Medium|High|Heart Rate|Test RHR)\s*:/im;
  return new Set([...dailyHealthBlocks(response)].filter(([, block]) => known.test(block)).map(([day]) => day));
}

/** What `queryDailyHealthData` says about one day's stress and heart rate. */
export type DailyHealthFigures = Pick<
  StressHeartDay,
  "stressAvg" | "levels" | "avgHr" | "minHr" | "maxHr" | "restingHr"
>;

/**
 * `queryDailyHealthData` with `metrics` `stress`, `heartRate` or `all`: each
 * day's average stress and time in each level, its average, lowest and highest
 * heart rate, and its resting rate (`Test RHR`, the web's `testRhr`). Only the
 * day's own lines are read — `all` also carries the night's "Sleep HR: Avg …",
 * which is not the day's. A day with nothing measured is left out.
 */
export function parseDailyHealthFigures(response: string): Map<string, DailyHealthFigures> {
  const out = new Map<string, DailyHealthFigures>();

  for (const [day, block] of dailyHealthBlocks(response)) {
    const average = block.match(/^\s*Average Stress:\s*(-?\d+(?:\.\d+)?)/im);
    const level = (name: string) => {
      const match = block.match(new RegExp(`^\\s*${name}:\\s*([^(\\n]*)`, "im"));
      return match ? durationMinutes(match[1]) : undefined;
    };
    const relaxed = level("Relaxed");
    const low = level("Low");
    const medium = level("Medium");
    const high = level("High");
    const levels: StressLevelMinutes | undefined =
      relaxed !== undefined || low !== undefined || medium !== undefined || high !== undefined
        ? { relaxed: relaxed ?? 0, low: low ?? 0, medium: medium ?? 0, high: high ?? 0 }
        : undefined;
    const heart = block.match(/^\s*Heart Rate:\s*([^\n]*)/im)?.[1] ?? "";
    const figure = (pattern: RegExp, text: string) => {
      const match = text.match(pattern);
      return match ? measured(Number(match[1])) : undefined;
    };
    const record: DailyHealthFigures = {
      stressAvg: average ? measured(Number(average[1])) : undefined,
      levels: measuredMinutes(levels) > 0 ? levels : undefined,
      avgHr: figure(/Avg\s*(\d+(?:\.\d+)?)/i, heart),
      minHr: figure(/Min\s*(\d+(?:\.\d+)?)/i, heart),
      maxHr: figure(/Max\s*(\d+(?:\.\d+)?)/i, heart),
      restingHr: figure(/^\s*Test RHR:\s*(\d+(?:\.\d+)?)/im, block)
    };

    if (Object.values(record).some((value) => value !== undefined)) {
      out.set(day, record);
    }
  }

  return out;
}

/**
 * `queryStressTimeSeries`: each day block's readings on its five-minute grid.
 *
 * A reading is placed by the wall clock COROS stamped it with (its own offset
 * folded in), counted from the midnight of the block it sat under — so a day is
 * the day COROS filed it as, even read on a machine in another timezone. A
 * negative reading is COROS saying it could not measure. `stressHrv` and
 * `stressHr` are always 0 (probed over 7 days), so only `stress` is read.
 */
/** Whether a `queryStressTimeSeries` answer is one: its heading, or a day's block. */
export function isStressSeriesAnswer(response: string): boolean {
  return /^\s*Stress Time Series\b/im.test(unwrap(response)) || dayBlocks(response).size > 0;
}

export function parseStressDaySeries(response: string): StressDaySeries[] {
  const out: StressDaySeries[] = [];
  const point = /timestamp=(\d+),\s*timezone=(-?\d+),\s*stress=(-?\d+(?:\.\d+)?)/gi;

  for (const [day, block] of dayBlocks(response)) {
    const midnight = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
    const slots = emptyStressSlots();

    for (const match of block.matchAll(point)) {
      const value = Number(match[3]);
      if (!Number.isFinite(value) || value < 0) {
        continue;
      }
      const localAt = Number(match[1]) * 1000 + Number(match[2]) * TIMEZONE_UNIT_MS;
      const slot = Math.floor((localAt - midnight) / (5 * 60 * 1000));
      if (slot >= 0 && slot < STRESS_SLOTS_PER_DAY) {
        slots[slot] = Math.round(value);
      }
    }

    out.push({ day, slots });
  }

  return out.sort((left, right) => left.day.localeCompare(right.day));
}

/** How many one-minute slots a day of heart rate has. */
export const HEART_MINUTES_PER_DAY = 24 * 60;

/**
 * A gap between minute readings longer than this breaks a drawn heart-rate
 * line rather than bridging it: the Heart rate screen's day and the Sleep
 * screen's night draw the same readings by the same rule.
 */
export const BRIDGED_HEART_MINUTES = 3;

/** A day with no reading yet: every minute `null`. */
export function emptyHeartMinutes(): Array<number | null> {
  return Array.from({ length: HEART_MINUTES_PER_DAY }, () => null);
}

/**
 * One slot of `queryHeartRateTimeSeries`: `-` is no reading, `/` separates
 * several readings in the minute (their mean is the minute's), and `+seconds`
 * after a reading is its offset within the minute, which a one-minute slot
 * does not need.
 */
function heartSlot(token: string): number | null {
  if (token === "-" || token === "") return null;
  const readings = token
    .split("/")
    .map((part) => Number(part.match(/^\d+(?:\.\d+)?/)?.[0] ?? Number.NaN))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (readings.length === 0) return null;
  return Math.round(readings.reduce((total, value) => total + value, 0) / readings.length);
}

/**
 * `queryHeartRateTimeSeries`: a day per page, an hour a row of sixty slots,
 * read by the wall clock COROS states in the day's heading (its own offset),
 * so a day is the day COROS filed it as on any machine. A day COROS has
 * nothing for answers "No heart rate samples on YYYY-MM-DD." and is kept as an
 * empty day. The cursor lines for further days are not followed here: the
 * caller asks for a day at a time.
 */
export function parseHeartDaySeries(response: string): HeartDaySeries[] {
  const text = unwrap(response);
  const heading = /^\s*(?:Heart rate|No heart rate samples on)\s+(\d{4})-(\d{2})-(\d{2})\b.*$/gim;
  const starts = [...text.matchAll(heading)].map((match) => ({
    day: `${match[1]}${match[2]}${match[3]}`,
    at: match.index ?? 0,
    from: (match.index ?? 0) + match[0].length
  }));
  const byDay = new Map<string, HeartDaySeries>();

  starts.forEach((start, index) => {
    const end = index + 1 < starts.length ? starts[index + 1].at : text.length;
    const block = text.slice(start.from, end);
    const minutes = byDay.get(start.day)?.minutes ?? emptyHeartMinutes();
    for (const row of block.matchAll(/^\s*(\d{2}):(\d{2})[ \t]+([^\n]*)$/gm)) {
      const first = Number(row[1]) * 60 + Number(row[2]);
      row[3]
        .trim()
        .split(/\s+/)
        .forEach((token, offset) => {
          const minute = first + offset;
          if (minute >= 0 && minute < HEART_MINUTES_PER_DAY) {
            const value = heartSlot(token);
            if (value !== null) minutes[minute] = value;
          }
        });
    }
    byDay.set(start.day, { day: start.day, minutes });
  });

  return [...byDay.values()].sort((left, right) => left.day.localeCompare(right.day));
}
