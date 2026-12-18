import type { SleepStageInterval, SleepStageName, SleepStagePeriod } from "./types";

/**
 * `querySleepStages` (COROS MCP of 2026-12-17), as it answers (probed
 * 2026-12-18):
 *
 * ```
 * Sleep stages, wake-up day 2026-12-16
 * Main sleep 2026-12-15 22:46:00 – 2026-12-16 05:58:00 (+07:00, 7h12m)
 *   22:46:00–22:47:00 awake 1m
 *   22:47:00–22:59:00 light 12m
 * …
 * Sleep detail is not available for wake-up day 2026-12-18.
 * Next cursor: 20261208:20261210
 * ```
 *
 * A page holds up to seven wake-up days. A period's heading names its own
 * dates; an interval names only its clock, so it is placed on the period's
 * first day and moves to the next one when the clock goes back past midnight.
 * Every heading other than "Main sleep" is a nap (none has been seen; COROS's
 * docs say naps are listed). Node-free: the renderer may import it.
 */

const STAGES: ReadonlySet<string> = new Set<SleepStageName>(["awake", "light", "deep", "rem", "off", "active", "unclear"]);

const DAY_MS = 24 * 60 * 60 * 1000;

function unwrap(response: string): string {
  const trimmed = response.trim();
  if (trimmed.startsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed === "string") return parsed;
    } catch {
      // Not a JSON string: read as it is.
    }
  }
  return response;
}

/** A wall clock on a day, as epoch ms read as UTC. */
function localMillis(day: string, clock: string): number | undefined {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const time = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(clock);
  if (!date || !time) return undefined;
  return Date.UTC(
    Number(date[1]),
    Number(date[2]) - 1,
    Number(date[3]),
    Number(time[1]),
    Number(time[2]),
    Number(time[3] ?? 0)
  );
}

function clockMillis(clock: string): number {
  const [hours, minutes, seconds] = clock.split(":").map(Number);
  return ((hours ?? 0) * 60 + (minutes ?? 0)) * 60_000 + (seconds ?? 0) * 1000;
}

export interface ParsedSleepStageDay {
  happenDay: string;
  periods: SleepStagePeriod[];
}

/**
 * Every wake-up day the page states, oldest first: with its stages, or empty
 * where COROS says "not available". A heading whose periods read as nothing
 * (words this parser does not know) states nothing, so it is left out.
 */
export function parseSleepStages(response: string): ParsedSleepStageDay[] {
  const text = unwrap(response);
  const days = new Map<string, SleepStagePeriod[]>();
  const notAvailable = new Set<string>();
  let current: SleepStagePeriod[] | undefined;
  let period: SleepStagePeriod | undefined;
  let dayStart = 0;
  let lastStart = 0;

  for (const line of text.split(/\r?\n/)) {
    const heading = /^\s*Sleep stages, wake-up day (\d{4})-(\d{2})-(\d{2})\b/.exec(line);
    if (heading) {
      const key = `${heading[1]}${heading[2]}${heading[3]}`;
      current = days.get(key) ?? [];
      days.set(key, current);
      period = undefined;
      continue;
    }
    const missing = /not available for wake-up day (\d{4})-(\d{2})-(\d{2})/.exec(line);
    if (missing) {
      const key = `${missing[1]}${missing[2]}${missing[3]}`;
      notAvailable.add(key);
      if (!days.has(key)) days.set(key, []);
      current = undefined;
      period = undefined;
      continue;
    }
    const opening =
      /^\s*(\S.*?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)\s*[–-]\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)\s*\(/.exec(
        line
      );
    if (opening && current) {
      const startLocal = localMillis(opening[2]!, opening[3]!);
      const endLocal = localMillis(opening[4]!, opening[5]!);
      if (startLocal === undefined || endLocal === undefined || endLocal <= startLocal) {
        period = undefined;
        continue;
      }
      period = {
        kind: /^main sleep$/i.test(opening[1]!) ? "main" : "nap",
        startLocal,
        endLocal,
        intervals: []
      };
      current.push(period);
      dayStart = startLocal - clockMillis(opening[3]!);
      lastStart = startLocal;
      continue;
    }
    const interval =
      /^\s+(\d{2}:\d{2}(?::\d{2})?)\s*[–-]\s*(\d{2}:\d{2}(?::\d{2})?)\s+([a-z]+)\b(.*)$/i.exec(line);
    if (interval && period) {
      const stage = interval[3]!.toLowerCase();
      if (!STAGES.has(stage)) continue;
      let startLocal = dayStart + clockMillis(interval[1]!);
      // The clock went back past midnight: the next day.
      while (startLocal < lastStart - 60_000) {
        dayStart += DAY_MS;
        startLocal += DAY_MS;
      }
      let endLocal = dayStart + clockMillis(interval[2]!);
      if (endLocal < startLocal) endLocal += DAY_MS;
      lastStart = startLocal;
      // COROS lists stages of no length ("04:06:00–04:06:00 awake 0s").
      if (endLocal === startLocal) continue;
      const entry: SleepStageInterval = { stage: stage as SleepStageName, startLocal, endLocal };
      if (/manual/i.test(interval[4] ?? "")) entry.manual = true;
      period.intervals.push(entry);
    }
  }

  return [...days.entries()]
    .map(([happenDay, periods]) => ({
      happenDay,
      // Main sleep first, then naps by the clock.
      periods: periods
        .filter((item) => item.intervals.length > 0)
        .sort((left, right) =>
          left.kind === right.kind ? left.startLocal - right.startLocal : left.kind === "main" ? -1 : 1
        )
    }))
    .filter((day) => day.periods.length > 0 || notAvailable.has(day.happenDay))
    .sort((left, right) => left.happenDay.localeCompare(right.happenDay));
}
