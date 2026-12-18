import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) =>
  pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;

const { parseDailyHealthDataResponse, pickLatestDailyHealthRecord } = await import(
  `${distUrl("dailyHealthDataService.js")}?cacheBust=${Date.now()}`
);

const structuredPayload = JSON.stringify({
  dailyHealthDataList: [
    {
      happenDay: "20260707",
      steps: 9284,
      calories: 2387
    }
  ]
});
const structuredRecords = parseDailyHealthDataResponse(
  structuredPayload,
  "20260707"
);
assert.equal(structuredRecords.length, 1);
assert.equal(structuredRecords[0].happenDay, "20260707");
assert.equal(structuredRecords[0].steps, 9284);
assert.equal(structuredRecords[0].calories, 2387);

const nestedPayload = JSON.stringify({
  data: {
    date: "2026-07-07",
    summary: {
      stepCount: "9,284",
      totalCalories: "2,387 kcal"
    }
  }
});
const nestedRecords = parseDailyHealthDataResponse(nestedPayload, "20260707");
assert.equal(nestedRecords.length, 1);
assert.equal(nestedRecords[0].steps, 9284);
assert.equal(nestedRecords[0].calories, 2387);

const wrappedPayload = JSON.stringify({
  text: JSON.stringify(
    [
      "Daily Health Data",
      "========================",
      "",
      "2026-07-07",
      "Steps: 9,284",
      "Calories: 2,387 kcal"
    ].join("\n")
  )
});
const wrappedRecords = parseDailyHealthDataResponse(wrappedPayload, "20260707");
assert.equal(wrappedRecords.length, 1);
assert.equal(wrappedRecords[0].happenDay, "20260707");
assert.equal(wrappedRecords[0].steps, 9284);
assert.equal(wrappedRecords[0].calories, 2387);

const latest = pickLatestDailyHealthRecord([
  { happenDay: "20260706", steps: 10000, calories: 2400 },
  { happenDay: "20260707", steps: 9284 }
]);
assert.equal(latest?.happenDay, "20260707");
assert.equal(latest?.steps, 9284);
assert.equal(latest?.calories, undefined);

assert.deepEqual(parseDailyHealthDataResponse("", "20260707"), []);

// --- The night's heart rate, which lives only in this feed -----------------
//
// Captured live on 2026-09-09. querySleepData carries no heart rate at all, so
// this block is the only place a night's bpm comes from.
const sleepHrPayload = [
  "Daily Health Data — Last 2 days | Resting HR: 46 bpm | HRV Baseline: 42 ms",
  "Note: sleep entries are dated by their wake-up day.",
  "",
  "--- 20260907 ---",
  "Steps: 3,694 | Calories: 138 kcal | Exercise: 2 min",
  "Stress: Avg 22",
  "Sleep Summary:",
  "  Total: 7h 29min | Deep: 46 min | Light: 4h 35min | REM: 1h 29min | Awake: 39 min",
  "  Sleep HR: Avg 52 bpm | Min 45 bpm | Max 73 bpm",
  "",
  "--- 20260908 ---",
  "Steps: 10,331 | Calories: 690 kcal | Exercise: 52 min",
  "Stress: Avg 23",
  "Sleep Summary:",
  "  Total: 5h 20min | Deep: 24 min | Light: 3h 22min | REM: 1h 8min | Awake: 26 min",
  "  Sleep HR: Avg 50 bpm | Min 44 bpm | Max 71 bpm"
].join("\n");

const sleepHrRecords = parseDailyHealthDataResponse(sleepHrPayload);
assert.equal(sleepHrRecords.length, 2);

const sep8 = sleepHrRecords.find((record) => record.happenDay === "20260908");
assert.equal(sep8?.sleepAvgHr, 50);
assert.equal(sep8?.sleepMinHr, 44);
assert.equal(sep8?.sleepMaxHr, 71);
assert.equal(sep8?.steps, 10331, "the steps this feed already carried still parse");
assert.equal(sep8?.calories, 690);

const sep7 = sleepHrRecords.find((record) => record.happenDay === "20260907");
assert.equal(sep7?.sleepAvgHr, 52, "each day keeps its own night, not the first one's");
assert.equal(sep7?.sleepMaxHr, 73);

// The resting HR in the header belongs to no single day and must not be read
// as one — it would otherwise land on whichever block parsed first.
assert.ok(
  sleepHrRecords.every((record) => record.sleepAvgHr !== 46),
  "the header's resting HR is not a night's sleep HR"
);

// A day whose only news is the night's heart rate still counts as a day.
const hrOnly = parseDailyHealthDataResponse(
  ["--- 20260906 ---", "Sleep Summary:", "  Sleep HR: Avg 48 bpm | Min 42 bpm | Max 66 bpm"].join("\n")
);
assert.equal(hrOnly.length, 1);
assert.equal(hrOnly[0].sleepAvgHr, 48);
assert.equal(hrOnly[0].steps, undefined);

// Exercise minutes and average stress, which Coach's fitness trends read in
// place of COROS MCP's own daily-health, stress-level and average-HR tools.
// Verbatim from the live feed, probed 2026-09-28.
const wellnessLive = [
  "Daily Health Data — Last 3 days | Resting HR: 54 bpm | HRV Baseline: 42 ms",
  "Note: sleep entries are dated by their wake-up day.",
  "",
  "--- 20260926 ---",
  "Steps: 23,316 | Calories: 1,649 kcal | Exercise: 1h 47min",
  "Stress: Avg 40",
  "Sleep Summary:",
  "  Total: 4h 58min | Deep: 40 min | Light: 3h 3min | REM: 59 min | Awake: 16 min",
  "  Sleep HR: Avg 50 bpm | Min 46 bpm | Max 74 bpm",
  "",
  "--- 20260708 ---",
  "Steps: 220 | Calories: 29 kcal | Exercise: 3 min",
  "Stress: Avg 39"
].join("\n");
const wellness = new Map(parseDailyHealthDataResponse(wellnessLive).map((record) => [record.happenDay, record]));
assert.equal(wellness.get("20260926").exerciseMinutes, 107);
assert.equal(wellness.get("20260926").stressAvg, 40);
assert.equal(wellness.get("20260926").steps, 23316);
assert.equal(wellness.get("20260926").sleepAvgHr, 50, "the sleep line is still read");
assert.equal(wellness.get("20260708").exerciseMinutes, 3);
assert.equal(wellness.get("20260708").stressAvg, 39);

// The night's stages in whole minutes, off the "Sleep Summary" line of the
// same feed — the sleep feed has them only as rounded percentages.
{
  const night = wellness.get("20260926");
  assert.equal(night.sleepTotalMinutes, 298, "the period, awake included");
  assert.equal(night.sleepDeepMinutes, 40);
  assert.equal(night.sleepLightMinutes, 183);
  assert.equal(night.sleepRemMinutes, 59);
  assert.equal(night.sleepAwakeMinutes, 16);
  assert.equal(wellness.get("20260708").sleepTotalMinutes, undefined, "a day with no sleep line has none");
}

// COROS MCP of 2026-12-17, captured live 2026-12-18 (`metrics` all): the
// stress is "Average Stress" over the time in each level, the day's heart rate
// has a line of its own, and today, not yet synced, says "No data".
{
  const live = [
    "Daily Health Data — Last 2 days | Resting HR (current): 49 bpm | HRV Baseline: 34 ms",
    "Note: sleep entries are dated by their wake-up day.",
    "",
    "--- 20261218 ---",
    "Steps: 0 | Calories: 0 kcal | Exercise: 0 min",
    "Average Stress: No data",
    "Relaxed: No data",
    "Heart Rate: No data",
    "Test RHR: No data",
    "",
    "--- 20261217 ---",
    "Steps: 9,404 | Calories: 664 kcal | Exercise: 51 min",
    "Average Stress: 16",
    "Relaxed: 7h 45m (89%)",
    "Low: 15m (3%)",
    "Medium: 10m (2%)",
    "High: 30m (6%)",
    "Heart Rate: Avg 65 bpm | Min 44 bpm | Max 162 bpm",
    "Test RHR: 52 bpm",
    "Sleep Summary:",
    "  Total: 5h 57min | Deep: 51 min | Light: 3h 4min | REM: 1h 32min | Awake: 30 min",
    "  Sleep HR: Avg 50 bpm | Min 44 bpm | Max 76 bpm"
  ].join("\n");
  const days = new Map(parseDailyHealthDataResponse(live).map((record) => [record.happenDay, record]));
  const day = days.get("20261217");
  assert.equal(day.stressAvg, 16, "Average Stress, not Stress: Avg");
  assert.equal(day.steps, 9404);
  assert.equal(day.exerciseMinutes, 51);
  assert.equal(day.sleepAvgHr, 50, "the night's heart rate, not the day's");
  assert.equal(day.sleepMinHr, 44);
  assert.equal(day.sleepMaxHr, 76);
  assert.equal(day.sleepTotalMinutes, 357);
  assert.equal(day.sleepRemMinutes, 92);
  assert.equal(days.get("20261218")?.stressAvg, undefined, "No data is no figure");
}

console.log("daily health data parser tests passed");
