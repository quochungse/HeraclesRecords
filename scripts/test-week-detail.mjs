/**
 * What a week's Statistics dialog says beyond its totals (`weekDetail` in
 * src/calendar/weekDetail.ts), worked out from the day views the calendar
 * already built:
 *
 *   - **Load by day** stacks what was done by sport, and adds what is still
 *     planned only on a day not gone — a missed plan is the plan list's to say.
 *   - **The plan, session by session**: done, missed, today or ahead.
 *   - **By sport** shares the week out by load, or by time where nothing
 *     carries a load; a week nothing has been done in shares out its plan.
 *   - **Against last week**: a week under way is held against the same days of
 *     last week, never all of it — Wednesday against a whole week read as a
 *     collapse every Monday. A week not begun is held against nothing.
 *   - **Fitness and recovery** end where the week's last reading does, and a 0
 *     from COROS is "not measured", never averaged in.
 *   - Every load is the chosen one, on both sides of a comparison.
 *
 * Run: npm run test:week-detail
 *
 * Launched through Electron rather than plain `node` only so the suite survives
 * a Node built without Amaro; it touches no SQLite and needs no window.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const load = async (...segments) => {
  const url = pathToFileURL(path.join(repoRoot, ...segments));
  return import(`${url.href}?cacheBust=${Date.now()}`);
};

const { weekDetail } = await load("src", "calendar", "weekDetail.ts");

/* --- fixtures -------------------------------------------------------------- */

const KEYS = ["20261130", "20261201", "20261202", "20261203", "20261204", "20261205", "20261206"];
const LAST_KEYS = ["20261123", "20261124", "20261125", "20261126", "20261127", "20261128", "20261129"];

/** Seven days, `todayIndex` the day it is (-1: a week gone, 7: a week ahead). */
function week(keys, todayIndex, fill = {}) {
  return keys.map((dateKey, index) => ({
    dateKey,
    inMonth: true,
    isToday: index === todayIndex,
    isPast: todayIndex === -1 || (todayIndex < 7 && index < todayIndex),
    scheduled: [],
    activities: [],
    pairs: [],
    unplannedActivities: [],
    ...(fill[index] ?? {})
  }));
}

let nextId = 1;
const run = (load, seconds, meters, extra = {}) => ({
  activityId: String(nextId++),
  name: `Run ${nextId}`,
  sportType: 100,
  trainingLoad: load,
  duration: seconds,
  distance: meters,
  ...extra
});
const strength = (load, seconds, extra = {}) => ({
  activityId: String(nextId++),
  name: `Gym ${nextId}`,
  sportType: 402,
  trainingLoad: load,
  duration: seconds,
  ...extra
});
const planned = (name, sportType, load) => ({
  planId: "plan",
  idInPlan: String(nextId++),
  name,
  sportType,
  happenDay: "",
  trainingLoad: load,
  rawProgram: {}
});
const pair = (scheduled, activity, extra = {}) => ({
  scheduled,
  ...(activity ? { activity } : {}),
  targets: { plannedSeconds: 1800, distanceMark: "exact", durationMark: "exact", ...extra }
});
const metric = (values) => ({ happenDay: "", ...values });

/* --- load by day, and the plan ---------------------------------------------- */
{
  const doneRun = run(60, 3600, 10000);
  const doneGym = strength(30, 2700);
  const missedPlan = planned("Intervals", 1, 70);
  const todayPlan = planned("Easy", 1, 40);
  const aheadPlan = planned("Long run", 1, 120);
  const donePlan = planned("Tempo", 1, 55);
  const days = week(KEYS, 3, {
    0: { activities: [doneRun], pairs: [pair(donePlan, doneRun, {})] },
    1: { activities: [doneGym] },
    2: { pairs: [pair(missedPlan)] },
    3: { pairs: [pair(todayPlan)] },
    6: { pairs: [pair(aheadPlan)] }
  });
  const detail = weekDetail(days, undefined, "coros");

  assert.deepEqual(
    detail.days.map((day) => [day.doneLoad, day.plannedLoad]),
    [[60, 0], [30, 0], [0, 0], [0, 40], [0, 0], [0, 0], [0, 120]],
    "a day holds what was done, and what is still planned only where the day is not gone"
  );
  assert.deepEqual(detail.days[0].done, [{ category: "run", load: 60 }]);
  assert.deepEqual(detail.days[1].done, [{ category: "strength", load: 30 }]);
  assert.equal(detail.days[3].isToday, true);

  assert.deepEqual(
    detail.plan.map((item) => [item.pair.scheduled.name, item.status]),
    [
      ["Tempo", "done"],
      ["Intervals", "missed"],
      ["Easy", "today"],
      ["Long run", "upcoming"]
    ],
    "the plan, session by session, in the order of the week"
  );

  assert.equal(detail.sportsPlanned, false);
  assert.deepEqual(
    detail.sports.map((sport) => [sport.category, sport.sessions, sport.seconds, sport.meters, sport.load]),
    [
      ["run", 1, 3600, 10000, 60],
      ["strength", 1, 2700, 0, 30]
    ],
    "what was done, by sport, largest first"
  );
  assert.ok(Math.abs(detail.sports[0].share - 60 / 90) < 1e-9, "shared out by load");

  assert.equal(detail.longest.activity, doneRun);
  assert.equal(detail.heaviest.activity, doneRun, "one session can be both, and the screen says it once");
  assert.equal(detail.change, undefined, "with no week before it there is nothing to compare");
}

/* --- a week ahead reads as its plan ----------------------------------------- */
{
  const days = week(KEYS, 7, {
    1: { pairs: [pair(planned("Easy", 1, 40), undefined, { distanceMeters: 8000 })] },
    3: { pairs: [pair(planned("Legs", 4, 50), undefined, { plannedSeconds: 3600 })] }
  });
  const previous = week(LAST_KEYS, 7, { 0: { activities: [run(80, 3600, 12000)] } });
  const detail = weekDetail(days, previous, "coros");
  assert.equal(detail.sportsPlanned, true, "nothing done yet: the sports are the plan's");
  assert.deepEqual(
    detail.sports.map((sport) => [sport.category, sport.sessions, sport.load]),
    [
      ["strength", 1, 50],
      ["run", 1, 40]
    ]
  );
  assert.equal(detail.change, undefined, "a week not begun is held against nothing");
  assert.deepEqual(detail.days.map((day) => day.plannedLoad), [0, 40, 0, 50, 0, 0, 0]);

  // A planned line is marked as its sessions' figures are: one short of a
  // step leaves the sport's sum at least that (the root rule for workout figures).
  const marked = weekDetail(
    week(KEYS, 7, {
      1: { pairs: [pair(planned("Easy", 1, 40), undefined, { distanceMeters: 8000, distanceMark: "estimated" })] },
      2: { pairs: [pair(planned("Float", 1, 30), undefined, { distanceMeters: 5000, distanceMark: "atLeast", plannedSeconds: undefined, hiddenSeconds: 600 })] }
    }),
    undefined,
    "coros"
  );
  assert.deepEqual(
    marked.sports.map((sport) => [sport.category, sport.meters, sport.metersMark, sport.seconds, sport.secondsMark]),
    [["run", 13000, "atLeast", 2400, "atLeast"]],
    "the least certain mark of the sessions it sums, and a session with no time leaves the time at least"
  );
}

/* --- against last week ------------------------------------------------------ */
{
  // Under way: today is Wednesday, so last week counts Monday to Wednesday too.
  const days = week(KEYS, 2, {
    0: { activities: [run(50, 3000, 8000)] },
    2: { activities: [run(70, 4000, 12000)] }
  });
  const previous = week(LAST_KEYS, -1, {
    1: { activities: [run(100, 5000, 16000)] },
    5: { activities: [run(300, 9000, 30000)] }
  });
  const detail = weekDetail(days, previous, "coros");
  assert.equal(detail.change.sameDaysOnly, true);
  assert.ok(Math.abs(detail.change.load - 0.2) < 1e-9, "120 against the 100 of the same days, not against 400");
  assert.ok(Math.abs(detail.change.seconds - 0.4) < 1e-9);
  assert.ok(Math.abs(detail.change.meters - 0.25) < 1e-9);

  // A week gone against the whole of the week before it.
  const gone = week(KEYS, -1, { 0: { activities: [run(200, 6000, 20000)] } });
  const whole = weekDetail(gone, previous, "coros");
  assert.equal(whole.change.sameDaysOnly, false);
  assert.ok(Math.abs(whole.change.load - (200 - 400) / 400) < 1e-9);

  // Nothing last week: no figure to say "up from nothing".
  const empty = weekDetail(days, week(LAST_KEYS, -1), "coros");
  assert.equal(empty.change, undefined);
}

/* --- the chosen load, on both sides ----------------------------------------- */
{
  const heracles = (cardio, value) => ({ value, cardio, muscular: value - cardio, quality: "sets" });
  const days = week(KEYS, -1, { 0: { activities: [strength(20, 3000, { heraclesLoad: heracles(20, 80) })] } });
  const previous = week(LAST_KEYS, -1, { 0: { activities: [strength(20, 3000, { heraclesLoad: heracles(20, 40) })] } });
  assert.equal(weekDetail(days, previous, "coros").change.load, 0, "COROS's figures: no change");
  assert.equal(weekDetail(days, previous, "heracles").change.load, 1, "Heracles's on both sides: doubled");
  assert.equal(weekDetail(days, previous, "heracles").days[0].doneLoad, 80);
}

/* --- fitness and recovery --------------------------------------------------- */
{
  const days = week(KEYS, 4, {
    0: { metric: metric({ ati: 60, cti: 50, trainingLoadRatio: 1.2, rhr: 48, avgSleepHrv: 60, sleepHrvBase: 58 }) },
    1: { metric: metric({ ati: 62, cti: 51, rhr: 0, avgSleepHrv: 0 }) },
    2: { metric: metric({ ati: 64, cti: 52, trainingLoadRatio: 1.23, rhr: 50, avgSleepHrv: 64 }) },
    3: { activities: [run(10, 600, 1000)] }
  });
  const previous = week(LAST_KEYS, -1, {
    6: { metric: metric({ ati: 58, cti: 49.6, rhr: 51 }) },
    5: { metric: metric({ rhr: 53 }) }
  });
  const { fitness, recovery } = weekDetail(days, previous, "coros");
  assert.deepEqual(
    fitness,
    { loadImpact: 64, baseFitness: 52, loadRatio: 1.23, loadImpactChange: 6, baseFitnessChange: 2 },
    "the week's last reading, and how far it moved since last week's"
  );
  assert.deepEqual(
    recovery,
    { restingHr: 49, restingHrChange: -3, hrv: 62, hrvBase: 58 },
    "a 0 is not measured: averaged over the days that have it"
  );
}

/* --- highlights ------------------------------------------------------------- */
{
  const long = run(40, 7200, 20000, { calories: 900.4 });
  const hard = run(95, 3600, 12000, { calories: 700 });
  const days = week(KEYS, -1, { 1: { activities: [long] }, 4: { activities: [hard] } });
  const detail = weekDetail(days, undefined, "coros");
  assert.equal(detail.longest.activity, long);
  assert.equal(detail.heaviest.activity, hard);
  assert.equal(detail.calories, 1600);
}

console.log(
  "week detail OK — load by day by sport with the plan still ahead, the plan by status, sports shared by load or the plan's, last week's same days for a week under way, the chosen load on both sides, fitness and recovery from what COROS measured, and the sessions that stood out"
);
