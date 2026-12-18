import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) =>
  pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;

const {
  formatSleepSummaryForChat,
  formatSleepNightForChat,
  formatStressDayForChat,
  formatHeartDayForChat,
  parseSleepNights,
  parseSleepNightArgument
} = await import(`${distUrl("chatSleepTools.js")}?cacheBust=${Date.now()}`);

// Friday 11 September 2026, local. Every key below is built from it with the
// same local getters the formatter uses, so the suite holds in any timezone.
const today = new Date(2026, 8, 11);
const key = (offset) => {
  const date = new Date(today);
  date.setDate(date.getDate() - offset);
  return (
    `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}` +
    `${String(date.getDate()).padStart(2, "0")}`
  );
};
const night = (offset, minutes, extra = {}) => ({
  happenDay: key(offset),
  kind: "main",
  completeness: "complete",
  totalMinutes: minutes,
  score: 80,
  deepPercent: 20,
  lightPercent: 55,
  remPercent: 20,
  awakePercent: 5,
  awakeCountOverFiveMinutes: 1,
  sleepStart: "23:10",
  sleepEnd: "06:30",
  avgHr: 50,
  minHr: 44,
  ...extra
});

// --- A week with last night still syncing ---
// `getSleepHistory` hands records newest first; the table reads oldest first.
const week = formatSleepSummaryForChat(
  {
    records: [
      night(0, 400, { completeness: "partial" }),
      night(1, 420),
      night(2, 480),
      night(3, 450)
    ],
    mcpState: "ready",
    source: "cache"
  },
  7,
  today
);

assert.match(
  week,
  /Sleep, last 7 nights \(dated by wake-up day, so the night after a day's training is the next date; 4 of 7 recorded\):/
);
// Averages and the deficit are taken over settled nights only: a night still
// syncing reads as a short one and would put debt on the athlete that is not
// there. 420 + 480 + 450 over three nights, against 3 × 8 h.
assert.match(
  week,
  /- Average per settled night: 7h30 · score 80 · deep 20% · REM 20% · overnight HR 50 bpm/
);
assert.match(week, /- Net against 8 h a night over 3 settled nights: 1h30 short/);
assert.match(week, /Nights marked partial were still syncing/);
assert.doesNotMatch(week, /Last night is not in yet/);
assert.match(
  week,
  /Night \| Total \| Score \| Deep\/Light\/REM\/Awake % \| Wake-ups >5 min \| Window \| HR avg \(min\)\n/
);
assert.doesNotMatch(week, /\| Nap/, "no night had a nap, so no column of dashes");
assert.doesNotMatch(
  week,
  /\| Main sleep/,
  "and no column repeating the total it would equal"
);
assert.match(week, /09-11 Fri \| 6h40 \(partial\) \| 80 \| 20\/55\/20\/5 \| 1 \| 23:10–06:30 \| 50 \(44\)/);
assert.ok(week.indexOf("09-08 Tue") < week.indexOf("09-11 Fri"), "oldest night first");

// A surplus nets out as a surplus, not as a negative deficit.
assert.match(
  formatSleepSummaryForChat(
    { records: [night(0, 540), night(1, 540)], mcpState: "ready", source: "cache" },
    7,
    today
  ),
  /over 2 settled nights: 2h00 over/
);

// Stage shares fall back to minutes when COROS sent no percentages.
assert.match(
  formatSleepSummaryForChat(
    {
      records: [
        night(0, 480, {
          deepPercent: undefined,
          lightPercent: undefined,
          remPercent: undefined,
          awakePercent: undefined,
          deepMinutes: 96
        })
      ],
      mcpState: "ready",
      source: "cache"
    },
    7,
    today
  ),
  /\| 20\/—\/—\/— \|/
);

// --- The states that are not a week of sleep ---
assert.match(
  formatSleepSummaryForChat({ records: [], mcpState: "disconnected", source: "cache" }, 7, today),
  /COROS MCP is not connected/
);
// A server that is connected and did not answer must not be reported as one
// the athlete has yet to connect — there is nothing for them to do in Settings.
{
  const unreachable = formatSleepSummaryForChat(
    { records: [], mcpState: "unreachable", source: "cache" },
    7,
    today
  );
  assert.match(unreachable, /did not answer/);
  assert.doesNotMatch(unreachable, /is not connected/);
}
assert.match(
  formatSleepSummaryForChat(
    { records: [], mcpState: "ready", source: "cache", error: "boom" },
    7,
    today
  ),
  /No sleep recorded in the last 7 nights\. The latest COROS fetch failed \(boom\)/
);
assert.match(
  formatSleepSummaryForChat(
    { records: [night(1, 450)], mcpState: "ready", source: "cache" },
    7,
    today
  ),
  /Last night is not in yet/
);

// --- A long window is rolled up by week, last seven nights kept ---
const month = formatSleepSummaryForChat(
  {
    records: Array.from({ length: 20 }, (_, offset) => night(offset, 450)),
    mcpState: "ready",
    source: "cache"
  },
  30,
  today
);
assert.match(month, /Weekly \(Mon–Sun, averages over settled nights\):/);
assert.match(month, /Week of \| Nights \| Avg total \| Avg score \| Deep % \| REM % \| HR avg/);
assert.match(month, /09-07 Mon \| 5 \| 7h30 \| 80 \| 20 \| 20 \| 50/);
assert.match(month, /Last 7 nights:\nNight \|/);
assert.equal(
  month.split("\n").filter((line) => /^\d\d-\d\d \w{3} \| 7h30 \|/.test(line)).length,
  7,
  "the nightly tail holds exactly seven nights"
);

// --- One night in depth ---
//
// The samples are summarised, not listed: a night carries around a hundred HRV
// points, and a coach reads the shape. COROS's own verdict is passed through
// rather than recomputed, so the app never invents a second opinion.
const point = (value, index) => ({
  at: index,
  localAt: index,
  clock: "01:00",
  value
});
const nightDetail = formatSleepNightForChat(key(1), night(1, 420), {
  happenDay: key(1),
  hrv: [50, 52, 55, 58, 60, 62, 64, 66, 68].map(point),
  stress: [20, 22, 25, 30].map(point),
  assessment: {
    happenDay: key(1),
    avg: 62,
    normalLow: 55,
    normalHigh: 70,
    baseline: 64,
    evaluation: "Balanced"
  },
  source: "cache",
  mcpState: "ready"
});
assert.match(nightDetail, /^Sleep detail for 09-10 Thu \(wake-up day\):/);
// A single night reads once, so it is written the way it would be said rather
// than as a row of table cells.
assert.match(
  nightDetail,
  /- Night: 7h00 · score 80 · deep\/light\/REM\/awake 20\/55\/20\/5% · 1 wake-up >5 min · window 23:10–06:30 · HR 50 avg \(44 min\)/
);
assert.match(
  nightDetail,
  /- HRV through the night: average 59 · low 50 · high 68 · first third 52 → last third 66 \(9 samples\)/
);
assert.match(
  nightDetail,
  /- COROS HRV assessment: average 62 · normal range 55–70 · baseline 64 · Balanced/
);
assert.match(nightDetail, /- Stress while asleep: average 24 · peak 30 \(4 samples\)/);

// COROS keeps these samples about a week, so an older night legitimately has
// none — and saying so beats an empty answer that reads like a failure.
assert.match(
  formatSleepNightForChat(key(30), night(30, 450), {
    happenDay: key(30),
    hrv: [],
    stress: [],
    source: "cache",
    mcpState: "ready"
  }),
  /COROS keeps them about a week/
);
assert.match(
  formatSleepNightForChat(key(1), undefined, {
    happenDay: key(1),
    hrv: [],
    stress: [],
    source: "cache",
    mcpState: "disconnected"
  }),
  /- No sleep record for this night\.[\s\S]*COROS MCP is not connected/
);
{
  const unreachable = formatSleepNightForChat(key(1), undefined, {
    happenDay: key(1),
    hrv: [],
    stress: [],
    source: "cache",
    mcpState: "unreachable"
  });
  assert.match(unreachable, /did not answer/);
  assert.doesNotMatch(unreachable, /is not connected/);
}

// The window answer points at the detail, or nothing would ever ask for it.
assert.match(week, /night=YYYYMMDD/);

assert.equal(parseSleepNightArgument("2026-09-10"), "20260910");
assert.equal(parseSleepNightArgument(""), undefined);
assert.equal(parseSleepNightArgument(undefined), undefined);
assert.throws(() => parseSleepNightArgument("last tuesday"), /YYYYMMDD/);

assert.equal(parseSleepNights(undefined), 7);
assert.equal(parseSleepNights("14"), 14);
assert.equal(parseSleepNights(500), 90);
assert.equal(parseSleepNights(0), 7);

// --- Naps count toward the day's sleep -------------------------------------
//
// The coach reads these totals to say whether the athlete is rested and to net
// out a sleep debt. Reading the main sleep alone put debt on a day that had an
// afternoon of sleep in it, and lost a day of nothing but naps entirely.
const withNaps = formatSleepSummaryForChat(
  {
    records: [
      night(0, 400, { napMinutes: 60 }),
      {
        happenDay: key(1),
        kind: "nap-only",
        completeness: "complete",
        napMinutes: 278
      },
      night(2, 480)
    ],
    mcpState: "ready",
    source: "cache"
  },
  7,
  today
);

// 460 + 278 + 480 = 1218 over three days, against 3 × 8 h = 1440.
assert.match(withNaps, /- Average per settled night: 6h46/);
assert.match(withNaps, /- Net against 8 h a night over 3 settled nights: 3h42 short/);
// The naps are named rather than silently added: the stage shares and the score
// on the same row describe the main sleep, not the total.
assert.match(withNaps, /Night \| Total \| Main sleep \|/);
assert.match(withNaps, /\| 7h40 \| 6h40 \|[^\n]*\| 1h00$/m);
assert.match(
  withNaps,
  /4h38 \(naps only\)/,
  "a day with no main sleep says so instead of reading as a short night"
);

// --- stress_day: a whole day's stress, summarised rather than handed over -----
{
  // 2026-09-27 00:00 local (UTC+7, COROS timezone 28 = 28 quarter-hours).
  const midnightLocal = Date.UTC(2026, 8, 27) - 7 * 3600_000;
  const point = (minutes, value) => {
    const at = midnightLocal + minutes * 60_000;
    const localAt = at + 7 * 3600_000;
    const shifted = new Date(localAt);
    return {
      at,
      localAt,
      clock: `${String(shifted.getUTCHours()).padStart(2, "0")}:${String(shifted.getUTCMinutes()).padStart(2, "0")}`,
      value
    };
  };
  const points = [point(0, 10), point(5, 20), point(10, 30), point(60, 80), point(65, 60)];
  const text = formatStressDayForChat("20260927", points);
  assert.match(text, /^Stress on 09-27 Sun \(COROS, 0–100, 5 samples every ~5 min, 00:00–01:05; sleep is included\):/);
  assert.match(text, /- Average 40, peak 80 at 01:00/);
  // 10 and 20 are rest, 30 low, 60 medium, 80 high — five minutes a sample.
  assert.match(text, /- Time in COROS's bands: rest 0h10, low 0h05, medium 0h05, high 0h05/);
  assert.match(text, /Hour \| Avg \| Peak\n00 \| 20 \| 30\n01 \| 70 \| 80$/);
  assert.match(formatStressDayForChat("20260927", []), /^No stress samples for 09-27 Sun/);
  assert.throws(() => parseSleepNightArgument("27/09", "stress_day"), /stress_day must be YYYYMMDD/);
}

// A night's stages, interval by interval (querySleepStages): when sleep came,
// first deep and REM, the wake-ups after falling asleep, and hour by hour.
{
  const t = (clock, day = "2026-09-10") => Date.parse(`${day}T${clock}:00Z`);
  const interval = (stage, from, to, fromDay, toDay) => ({
    stage,
    startLocal: t(from, fromDay ?? (from >= "12:00" ? "2026-09-09" : "2026-09-10")),
    endLocal: t(to, toDay ?? (to >= "12:00" ? "2026-09-09" : "2026-09-10"))
  });
  const stages = {
    happenDay: key(1),
    periods: [
      {
        kind: "main",
        startLocal: t("23:30", "2026-09-09"),
        endLocal: t("01:30"),
        intervals: [
          interval("awake", "23:30", "23:42"),
          interval("light", "23:42", "00:10", "2026-09-09", "2026-09-10"),
          interval("deep", "00:10", "00:40"),
          interval("awake", "00:40", "00:45"),
          interval("rem", "00:45", "01:20"),
          interval("light", "01:20", "01:30")
        ]
      },
      {
        kind: "nap",
        startLocal: t("13:00", "2026-09-10"),
        endLocal: t("13:20", "2026-09-10"),
        intervals: [interval("light", "13:00", "13:20", "2026-09-10", "2026-09-10")]
      }
    ],
    source: "cache",
    mcpState: "ready"
  };
  const text = formatSleepNightForChat(key(1), night(1, 420), {
    happenDay: key(1),
    hrv: [],
    stress: [],
    source: "cache",
    mcpState: "ready"
  }, stages);
  assert.match(
    text,
    /- Stages \(COROS, interval by interval\), main sleep 23:30–01:30: asleep at 23:42 \(12 min after the window opened\); first deep 00:10; first REM 00:45; 1 wake-up after falling asleep \(5 min in all, longest 5 min at 00:40\); deep in 1 blocks, longest 30 min; REM in 1 blocks, longest 35 min/
  );
  assert.match(text, /Hour \| Deep \| Light \| REM \| Awake \(minutes\)\n23 \| – \| 18 \| – \| 12\n00 \| 30 \| 10 \| 15 \| 5\n01 \| – \| 10 \| 20 \| –/);
  assert.match(text, /- Nap 13:00–13:20: light 20 min/);
  // The older samples' note still stands on its own.
  assert.match(text, /COROS keeps them about a week/);
  assert.match(formatSleepNightForChat(key(1), undefined, { happenDay: key(1), hrv: [], stress: [], source: "cache", mcpState: "ready" }, { ...stages, periods: [], error: "querySleepStages: timeout" }), /- Stages: querySleepStages: timeout/);
}

// A day's heart rate a minute, as hour rows.
{
  const minutes = Array.from({ length: 1440 }, () => null);
  minutes[3 * 60 + 12] = 44;
  minutes[3 * 60 + 13] = 46;
  minutes[18 * 60 + 47] = 168;
  minutes[18 * 60 + 48] = 150;
  const text = formatHeartDayForChat("20260927", { days: [{ day: "20260927", minutes }], mcpState: "ready" });
  assert.match(text, /^Heart rate on 09-27 Sun \(COROS, bpm, a reading a minute — 4 minutes read, 03:12–18:48;/);
  assert.match(text, /- Lowest 44 at 03:12, highest 168 at 18:47/);
  assert.match(text, /Hour \| Low \| Avg \| High \| Minutes read\n03 \| 44 \| 45 \| 46 \| 2\n18 \| 150 \| 159 \| 168 \| 2$/);
  assert.match(
    formatHeartDayForChat("20260927", { days: [], mcpState: "ready", error: "queryHeartRateTimeSeries: not offered by the COROS MCP server" }),
    /^No heart rate readings for 09-27 Sun \(queryHeartRateTimeSeries: not offered/
  );
  assert.throws(() => parseSleepNightArgument("27/09", "heart_day"), /heart_day must be YYYYMMDD/);
}

console.log("test-chat-sleep-tools: ok");
