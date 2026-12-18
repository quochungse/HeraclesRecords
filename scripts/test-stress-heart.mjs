// The Stress level and Heart rate screens' data: the COROS MCP parsers and the day cache.
// What it pins is which days may still cost a request — a day is settled once
// it was read a whole day after it ended — and that a failed tool or a server
// that went away never empties what is already on file.
//
// Payloads are in COROS's shape (probed 2026-11-23, the days again 2026-12-18) with
// made-up figures.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) => pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;
const bust = `?cacheBust=${Date.now()}`;

const parser = await import(`${distUrl("stressHeartParser.js")}${bust}`);
const service = await import(`${distUrl("stressHeartService.js")}${bust}`);

const NOW = new Date(2026, 10, 23, 11, 20, 0).getTime(); // Mon 2026-11-23, 11:20
const MINUTE = 60 * 1000;

function dayKey(offsetDays, from = NOW) {
  const date = new Date(from);
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}
const iso = (key) => `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`;

// --- Parsers ----------------------------------------------------------------

// `queryDailyHealthData` (COROS MCP of 2026-12-17), verbatim in shape: the
// stress and heart-rate segments, a day with nothing yet ("No data"), and the
// `all` answer whose night carries a "Sleep HR" line that is not the day's.
const dailyStressText = JSON.stringify(
  "Daily Health Data — 20261121 to 20261123\n\n" +
    "--- 20261123 ---\nAverage Stress: No data\nRelaxed: No data\nLow: No data\nMedium: No data\nHigh: No data\n\n" +
    "--- 20261122 ---\nAverage Stress: 33\nRelaxed: 9h (55%)\nLow: 4h 5m (25%)\nMedium: 2h 10m (13%)\nHigh: 1h 5m (7%)\n\n" +
    "--- 20261121 ---\nAverage Stress: 18\nRelaxed: 6h 10m (95%)\nLow: 15m (4%)\nMedium: 5m (1%)\nHigh: 0m (0%)"
);
const stressDays = parser.parseDailyHealthFigures(dailyStressText);
assert.equal(stressDays.has("20261123"), false, "a day with no data is no record");
assert.deepEqual(stressDays.get("20261122"), {
  stressAvg: 33,
  levels: { relaxed: 540, low: 245, medium: 130, high: 65 },
  avgHr: undefined,
  minHr: undefined,
  maxHr: undefined,
  restingHr: undefined
}, "an hour with no minutes");
assert.deepEqual(stressDays.get("20261121")?.levels, { relaxed: 370, low: 15, medium: 5, high: 0 });

const dailyHeartText =
  "Daily Health Data — Last 3 days\n\n" +
  "--- 20261123 ---\nHeart Rate: No data\nTest RHR: 53 bpm\n\n" +
  "--- 20261122 ---\nHeart Rate: Avg 65 bpm | Min 44 bpm | Max 162 bpm\nTest RHR: 52 bpm\n\n" +
  "--- 20261121 ---\nHeart Rate: Avg 0 bpm | Min 0 bpm | Max 0 bpm\nTest RHR: No data";
const heartDays = parser.parseDailyHealthFigures(dailyHeartText);
assert.deepEqual(
  { ...heartDays.get("20261122") },
  { stressAvg: undefined, levels: undefined, avgHr: 65, minHr: 44, maxHr: 162, restingHr: 52 }
);
assert.equal(heartDays.get("20261123")?.restingHr, 53, "the night's resting rate before the day's figures");
assert.equal(heartDays.get("20261123")?.avgHr, undefined);
assert.equal(heartDays.has("20261121"), false, "0 bpm is not a heart rate");

const dailyAllText =
  "Daily Health Data — Last 2 days | Resting HR (current): 49 bpm | HRV Baseline: 34 ms\n" +
  "Note: sleep entries are dated by their wake-up day.\n\n" +
  "--- 20261122 ---\nSteps: 9,404 | Calories: 664 kcal | Exercise: 51 min\nAverage Stress: 16\n" +
  "Relaxed: 7h 45m (89%)\nLow: 15m (3%)\nMedium: 10m (2%)\nHigh: 30m (6%)\n" +
  "Sleep Summary:\n  Total: 5h 57min | Deep: 51 min | Light: 3h 4min | REM: 1h 32min | Awake: 30 min\n" +
  "  Sleep HR: Avg 50 bpm | Min 44 bpm | Max 76 bpm";
const allDays = parser.parseDailyHealthFigures(dailyAllText);
assert.equal(allDays.get("20261122")?.stressAvg, 16);
assert.equal(allDays.get("20261122")?.avgHr, undefined, "the night's Sleep HR is not the day's heart rate");

// Readings stamped in UTC with COROS's offset (28 quarter-hours = UTC+7): a
// reading at 00:04 local sits in slot 0, one at 23:59 in the last.
const midnightUtc = Date.UTC(2026, 10, 22) - 7 * 3600 * 1000; // 2026-11-22 00:00 at UTC+7
const stamp = (minutes) => Math.round((midnightUtc + minutes * MINUTE) / 1000);
const seriesText =
  "Stress Time Series — 2026-11-22 to 2026-11-23\n========================\n\n" +
  "2026-11-22:\n" +
  `  timestamp=${stamp(4)}, timezone=28, stress=9, score=1, stressHrv=0, stressHr=0\n` +
  `  timestamp=${stamp(9)}, timezone=28, stress=-1, score=1, stressHrv=0, stressHr=0\n` +
  `  timestamp=${stamp(14)}, timezone=28, stress=80, score=4, stressHrv=0, stressHr=0\n` +
  `  timestamp=${stamp(1439)}, timezone=28, stress=21, score=1, stressHrv=0, stressHr=0\n\n` +
  "2026-11-23:\n" +
  `  timestamp=${stamp(1440 + 61)}, timezone=28, stress=40, score=2, stressHrv=0, stressHr=0`;
const series = parser.parseStressDaySeries(seriesText);
assert.deepEqual(series.map((day) => day.day), ["20261122", "20261123"]);
assert.equal(series[0].slots.length, parser.STRESS_SLOTS_PER_DAY);
assert.equal(series[0].slots[0], 9);
assert.equal(series[0].slots[1], null, "a negative reading is no reading");
assert.equal(series[0].slots[2], 80);
assert.equal(series[0].slots[287], 21);
assert.equal(series[1].slots[12], 40, "01:01 is the 01:00 slot of its own day");

// `queryHeartRateTimeSeries` (COROS MCP of 2026-12-17), in its live shape: a
// day a page, an hour a row of sixty one-minute slots on the day's own clock.
{
  const row = (hour, slots) => `${String(hour).padStart(2, "0")}:00 ${slots.join(" ")}`;
  const dashes = (count) => Array.from({ length: count }, () => "-");
  const heartText = JSON.stringify(
    'Heart rate 2026-12-17 (UTC+07:00), 1-minute samples, 6 points; "-" = no sample\n' +
      row(0, [55, 60, "58/62", ...dashes(56), 53]) + "\n" +
      row(18, [...dashes(20), "81+30", 92, "0", ...dashes(37)]) + "\n" +
      row(23, dashes(60)) + "\n" +
      "Remaining days in range: 1\nNext cursor: 20261218:20261218\n" +
      "Call queryHeartRateTimeSeries again with cursor set to this exact value for the next day."
  );
  const [day] = parser.parseHeartDaySeries(heartText);
  assert.equal(day.day, "20261217");
  assert.equal(day.minutes.length, parser.HEART_MINUTES_PER_DAY);
  assert.deepEqual(day.minutes.slice(0, 4), [55, 60, 60, null], "two readings in a minute are its mean");
  assert.equal(day.minutes[59], 53);
  assert.equal(day.minutes[18 * 60 + 20], 81, "an offset in the minute is still the minute's reading");
  assert.equal(day.minutes[18 * 60 + 21], 92);
  assert.equal(day.minutes[18 * 60 + 22], null, "0 bpm is no reading");
  assert.equal(day.minutes.filter((value) => value !== null).length, 6);

  const none = parser.parseHeartDaySeries("No heart rate samples on 2026-12-18.");
  assert.deepEqual(none.map((series) => series.day), ["20261218"]);
  assert.ok(none[0].minutes.every((value) => value === null), "a day with nothing is an empty day");
}

assert.equal(parser.stressLevelOf(25), "relaxed");
assert.equal(parser.stressLevelOf(26), "low");
assert.equal(parser.stressLevelOf(75), "medium");
assert.equal(parser.stressLevelOf(76), "high");

// --- A fake main process ----------------------------------------------------

/** `queryDailyHealthData` for `metrics` over the account's `historyDays`, newest first. */
function dailyHealthResponse(args, historyDays, now) {
  const first = dayKey(-(historyDays - 1), now);
  const keys = [];
  for (let key = args.endDate; key >= args.startDate && key >= first; key = dayKey(-1, new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8)).getTime())) {
    keys.push(key);
  }
  const block =
    args.metrics === "stress"
      ? "Average Stress: 30\nRelaxed: 8h (70%)\nLow: 2h (18%)\nMedium: 1h (9%)\nHigh: 20m (3%)"
      : "Heart Rate: Avg 70 bpm | Min 48 bpm | Max 140 bpm\nTest RHR: 54 bpm";
  return (
    `Daily Health Data — ${args.startDate} to ${args.endDate}\n\n` +
    keys.map((key) => `--- ${key} ---\n${block}`).join("\n\n")
  );
}

function harness({ historyDays = 20, connected = true, failing = [], tools } = {}) {
  service.clearStressHeartCache();
  const state = {
    now: NOW,
    calls: [],
    dayRows: new Map(),
    seriesRows: new Map(),
    heartRows: new Map(),
    historyDays
  };
  const deps = {
    now: () => state.now,
    ensureConnected: async () => connected,
    listTools: async () => {},
    toolNames: () => tools ?? ["queryDailyHealthData", "queryStressTimeSeries", "queryHeartRateTimeSeries"],
    callTool: async (name, args) => {
      state.calls.push({ name, args });
      if (failing.includes(args.metrics ?? name)) throw new Error(`${args.metrics ?? name} failed`);
      if (name === "queryHeartRateTimeSeries") {
        const key = args.startDate;
        return key === "20261120"
          ? `No heart rate samples on ${iso(key)}.`
          : `Heart rate ${iso(key)} (UTC+07:00), 1-minute samples, 2 points; "-" = no sample\n06:00 51 52`;
      }
      if (name === "queryStressTimeSeries") {
        const days = [];
        for (let key = args.startDate; key <= args.endDate; key = dayKey(1, new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8)).getTime())) {
          days.push(key);
        }
        return (
          "Stress Time Series\n========================\n\n" +
          days
            .filter((key) => key !== "20261120") // a day the watch was off
            .map((key) => {
              const midnight = new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8)).getTime();
              const offset = -new Date(midnight).getTimezoneOffset() / 15;
              return `${iso(key)}:\n  timestamp=${Math.round((midnight + 60 * MINUTE) / 1000)}, timezone=${offset}, stress=30, score=2, stressHrv=0, stressHr=0`;
            })
            .join("\n\n")
        );
      }
      // The account has `historyDays` days; asking for more answers those.
      return dailyHealthResponse(args, state.historyDays, state.now);
    },
    readDays: () => [...state.dayRows.values()],
    writeDays: (rows) => rows.forEach((row) => state.dayRows.set(row.day, row)),
    readSeries: () => [...state.seriesRows.values()],
    writeSeries: (rows) => rows.forEach((row) => state.seriesRows.set(row.day, row)),
    pruneSeries: () => {},
    readHeartSeries: () => [...state.heartRows.values()],
    writeHeartSeries: (rows) => rows.forEach((row) => state.heartRows.set(row.day, row)),
    pruneHeartSeries: () => {},
    mcpState: () => (connected ? "ready" : "disconnected"),
    failureState: () => "unreachable"
  };
  return { state, deps };
}

const asked = (calls) => calls.map((call) => `${call.args.metrics} ${call.args.startDate}–${call.args.endDate}`);

// The first fill asks for each metric once, for a year, and keeps only history.
{
  const { state, deps } = harness();
  const snapshot = await service.getStressHeartDays({}, deps);
  const yearAgo = dayKey(-(service.FIRST_FILL_DAYS - 1));
  assert.deepEqual(asked(state.calls), [`stress ${yearAgo}–${dayKey(0)}`, `heartRate ${yearAgo}–${dayKey(0)}`]);
  assert.ok(state.calls.every((call) => call.name === "queryDailyHealthData"));
  assert.equal(snapshot.days.length, 20, "no empty days before the account's first");
  assert.equal(snapshot.days[0].day, dayKey(-19));
  assert.equal(snapshot.days.at(-1).day, dayKey(0));
  assert.deepEqual(snapshot.days.at(-1), {
    day: dayKey(0),
    stressAvg: 30,
    levels: { relaxed: 480, low: 120, medium: 60, high: 20 },
    avgHr: 70,
    minHr: 48,
    maxHr: 140,
    restingHr: 54
  });
  assert.equal(snapshot.source, "network");
  assert.equal(state.dayRows.size, 20);

  // Within the TTL: no request.
  state.now = NOW + 5 * MINUTE;
  state.calls = [];
  assert.equal((await service.getStressHeartDays({}, deps)).source, "cache");
  assert.equal(state.calls.length, 0);

  // Past it: only the days that may still change — yesterday and today were
  // read today, so both are asked again; nothing older.
  state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  await service.getStressHeartDays({}, deps);
  assert.deepEqual(asked(state.calls), [`stress ${dayKey(-1)}–${dayKey(0)}`, `heartRate ${dayKey(-1)}–${dayKey(0)}`]);

  // Two days on, the fill starts at the oldest day not yet read a whole day
  // after it ended — Sunday, last read on Monday — and runs to today.
  state.now = NOW + 2 * 24 * 60 * MINUTE;
  state.calls = [];
  await service.getStressHeartDays({}, deps);
  assert.deepEqual(asked(state.calls), [`stress ${dayKey(-1)}–${dayKey(2)}`, `heartRate ${dayKey(-1)}–${dayKey(2)}`]);

  // A fresh process reads the table and asks nothing within the TTL.
  service.clearStressHeartCache();
  state.calls = [];
  const reread = await service.getStressHeartDays({}, deps);
  assert.equal(state.calls.length, 0);
  assert.equal(reread.days.length, 22);
}

// A metric that fails keeps what was known; the other still lands.
{
  const { state, deps } = harness();
  await service.getStressHeartDays({}, deps);
  state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  const fail = harness({ failing: ["heartRate"] });
  // Same table, failing heart rate.
  fail.state.dayRows = state.dayRows;
  fail.state.now = state.now;
  service.clearStressHeartCache();
  const snapshot = await service.getStressHeartDays({}, fail.deps);
  assert.equal(snapshot.days.at(-1).restingHr, 54, "resting HR kept from the cache");
  assert.equal(snapshot.days.at(-1).stressAvg, 30, "stress still read");
  assert.match(snapshot.error ?? "", /queryDailyHealthData \(heartRate\): heartRate failed/);
  assert.equal(snapshot.mcpState, "ready");
}

// An answer in other words states no day: what was known stands, unsettled,
// and is asked for again — never a span of empty days marked read.
{
  const { state, deps } = harness();
  await service.getStressHeartDays({}, deps);
  const words = harness();
  words.state.dayRows = state.dayRows;
  words.state.now = NOW + 2 * 24 * 60 * MINUTE;
  words.deps.callTool = async (name, args) => {
    words.state.calls.push({ name, args });
    return "Please try again later.";
  };
  service.clearStressHeartCache();
  const snapshot = await service.getStressHeartDays({}, words.deps);
  assert.equal(snapshot.days.find((day) => day.day === dayKey(0)).restingHr, 54, "the day read before stands");
  assert.match(snapshot.error ?? "", /queryDailyHealthData \(stress\): no day in COROS's answer/);
  assert.equal(state.dayRows.get(dayKey(1)), undefined, "no day the answer did not state is written");
  words.state.calls = [];
  await service.getStressHeartDays({}, words.deps);
  assert.ok(words.state.calls.length > 0, "and the days are asked for again");

  const series = harness();
  series.deps.callTool = async () => "Please try again later.";
  const none = await service.getStressSeries({ fromDay: "20261110", toDay: "20261116" }, series.deps);
  assert.equal(none.days.length, 0, "no stress series kept from an answer that is not one");
  assert.match(none.error ?? "", /no stress series/);
}

// A server that no longer offers the tool: the cache stands, the error names it.
{
  const { state, deps } = harness();
  await service.getStressHeartDays({}, deps);
  const old = harness({ tools: ["queryStressTimeSeries"] });
  old.state.dayRows = state.dayRows;
  old.state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  service.clearStressHeartCache();
  const snapshot = await service.getStressHeartDays({}, old.deps);
  assert.equal(snapshot.days.length, 20);
  assert.equal(old.state.calls.length, 0);
  assert.match(snapshot.error ?? "", /queryDailyHealthData: not offered/);
}

// A server that is not there: the cache stands, the state says why.
{
  const { state, deps } = harness();
  await service.getStressHeartDays({}, deps);
  const offline = harness({ connected: false });
  offline.state.dayRows = state.dayRows;
  offline.state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  service.clearStressHeartCache();
  const snapshot = await service.getStressHeartDays({}, offline.deps);
  assert.equal(snapshot.days.length, 20);
  assert.equal(snapshot.mcpState, "unreachable");
  assert.equal(offline.state.calls.length, 0);
}

// The series: one request per 7 days, a day with no block kept as empty, a
// settled day never asked again, today asked again past the TTL.
{
  const { state, deps } = harness();
  const answer = await service.getStressSeries({ fromDay: "20261110", toDay: "20261123" }, deps);
  assert.deepEqual(
    state.calls.map((call) => [call.args.startDate, call.args.endDate]),
    [["20261110", "20261116"], ["20261117", "20261123"]]
  );
  assert.equal(answer.days.length, 14);
  const off = answer.days.find((day) => day.day === "20261120");
  assert.ok(off && off.slots.every((slot) => slot === null), "an empty day is kept as empty");
  assert.equal(answer.days.find((day) => day.day === "20261115").slots[12], 30);

  state.calls = [];
  await service.getStressSeries({ fromDay: "20261110", toDay: "20261123" }, deps);
  assert.equal(state.calls.length, 0, "within the TTL nothing is asked");

  state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  await service.getStressSeries({ fromDay: "20261110", toDay: "20261123" }, deps);
  assert.deepEqual(
    state.calls.map((call) => [call.args.startDate, call.args.endDate]),
    [["20261122", "20261123"]],
    "only yesterday and today, read today, are asked again"
  );

  // A span past the cap is cut to its latest weeks; a future day is today.
  state.calls = [];
  const capped = await service.getStressSeries({ fromDay: "20260101", toDay: "20261230" }, deps);
  assert.equal(capped.days[0].day, dayKey(-(service.MAX_SERIES_SPAN_DAYS - 1), state.now));
  assert.equal(capped.days.at(-1).day, "20261123");
}

// The heart rate a minute: a request a day, a day with nothing kept empty, a
// settled day never asked again, today asked again past the TTL, a week at most.
{
  const { state, deps } = harness();
  const answer = await service.getHeartSeries({ fromDay: "20261120", toDay: "20261121" }, deps);
  assert.deepEqual(
    state.calls.map((call) => [call.name, call.args.startDate, call.args.endDate]),
    [["queryHeartRateTimeSeries", "20261120", "20261120"], ["queryHeartRateTimeSeries", "20261121", "20261121"]]
  );
  assert.ok(answer.days[0].minutes.every((value) => value === null), "a day with nothing is kept empty");
  assert.equal(answer.days[1].minutes[360], 51);
  assert.equal(answer.days[1].minutes[361], 52);
  assert.equal(state.heartRows.size, 2);

  state.calls = [];
  state.now = NOW + service.UNSETTLED_TTL_MS + MINUTE;
  await service.getHeartSeries({ fromDay: "20261120", toDay: "20261123" }, deps);
  assert.deepEqual(
    state.calls.map((call) => call.args.startDate),
    ["20261122", "20261123"],
    "settled days are not asked again; yesterday and today are"
  );

  state.calls = [];
  const capped = await service.getHeartSeries({ fromDay: "20261101", toDay: "20261130" }, deps);
  assert.equal(capped.days[0].day, dayKey(-(service.MAX_HEART_SPAN_DAYS - 1), state.now));
  assert.equal(capped.days.at(-1).day, "20261123", "a future day is today");

  // An answer that states no day is not an empty day: nothing is kept, the
  // failure is said, and the day is asked for again.
  const garbled = harness();
  const ask = garbled.deps.callTool;
  garbled.deps.callTool = async (name, args) =>
    name === "queryHeartRateTimeSeries" ? (garbled.state.calls.push({ name, args }), "Rate limit exceeded.") : ask(name, args);
  const lost = await service.getHeartSeries({ fromDay: "20261120", toDay: "20261120" }, garbled.deps);
  assert.equal(lost.days.length, 0);
  assert.match(lost.error ?? "", /no reading of 20261120/);
  assert.equal(garbled.state.heartRows.size, 0, "a day the answer did not state is not stored");
  await service.getHeartSeries({ fromDay: "20261120", toDay: "20261120" }, garbled.deps);
  assert.equal(garbled.state.calls.length, 2, "and is asked for again");

  const old = harness({ tools: ["queryDailyHealthData"] });
  service.clearStressHeartCache();
  const missing = await service.getHeartSeries({ fromDay: "20261123", toDay: "20261123" }, old.deps);
  assert.equal(missing.days.length, 0);
  assert.match(missing.error ?? "", /queryHeartRateTimeSeries: not offered/);
}

// --- The day curve's resting label ------------------------------------------
// It stands beside the dashed line where no reading crosses it: the evening
// sits a few beats over the resting rate and once drew straight over it.
{
  const { placeRestingLabel } = await import(`${pathToFileURL(path.join(repoRoot, "src/stressHeart/restingLabel.ts")).href}${bust}`);
  const frame = { left: 32, right: 990, top: 10, bottom: 158, dayMinutes: 1440 };
  frame.y = (bpm) => frame.bottom - Math.min(1, Math.max(0, (bpm - 30) / 180)) * (frame.bottom - frame.top);
  const day = (valueAt) => Array.from({ length: 1440 }, (_, minute) => valueAt(minute));
  const place = (minutes, resting = 53, width = 64) => placeRestingLabel(minutes, resting, width, frame, 3);

  const empty = place(day(() => null));
  assert.deepEqual([empty.x, empty.side, empty.clear], [986, "below", true], "nothing read: the right end, under the line");

  // An evening a few beats over the resting rate: over the line is crossed, under it is clear.
  const evening = place(day((minute) => (minute < 420 ? 50 + (minute % 6) : 54 + (minute % 6))));
  assert.deepEqual([evening.x, evening.side, evening.clear], [986, "below", true]);
  assert.ok(evening.baseline > frame.y(53), "under the line");

  // A night either side of the line until midnight: the label moves left to the day, clear of both.
  const night = place(day((minute) => (minute >= 1260 ? (minute % 2 ? 42 : 60) : minute >= 480 ? 75 + (minute % 10) : null)));
  assert.equal(night.clear, true);
  assert.ok(night.x < frame.left + (1260 / 1440) * (frame.right - frame.left), "left of the night");

  // Crossed everywhere: the right end, marked for its halo.
  const everywhere = place(day((minute) => (minute % 2 ? 35 : 75)));
  assert.deepEqual([everywhere.x, everywhere.clear], [986, false]);

  // A resting rate near the plot's floor leaves no room under the line.
  const low = place(day(() => null), 34);
  assert.equal(low.side, "above");
  assert.ok(low.baseline < frame.y(34));
}

console.log("stress & heart tests passed");
