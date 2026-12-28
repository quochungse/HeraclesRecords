// Two runs set against each other: which reps are paired, what is averaged,
// where the other run's clock is laid, and what a difference is taken from.
// Runs under Electron because this repo's Node is built without Amaro.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const load = (...parts) => import(`${pathToFileURL(path.join(repoRoot, ...parts)).href}?cacheBust=${Date.now()}`);
const {
  alignByReps,
  compareFacts,
  compareSuggestions,
  compareZones,
  paceAxis,
  paceDifference,
  pairReps,
  runDayLabels,
  runReps,
  signedPaceGap,
  temperaturesApart
} = await load("src", "running", "runCompareModel.ts");

const { repAxis, repLines } = await load("src", "running", "repLines.ts");

const METRIC = { unitSystem: "metric", temperatureUnit: "celsius" };

/** A structured session: warm-up, `reps` × `meters`, recoveries, cool-down. */
function workout({ reps, meters = 1000, pace = 240, hr = 170, warmUp = 600, rest = 120, splitKm = false }) {
  const laps = [];
  const lap = (phase, distance, duration, avgHr) =>
    laps.push({ index: laps.length + 1, phase, distance, duration, avgHr });
  lap("warmup", warmUp / 0.36, warmUp, 130);
  for (let rep = 0; rep < reps; rep += 1) {
    const own = Array.isArray(pace) ? pace[rep] : pace;
    const seconds = (own * meters) / 1000;
    if (splitKm) {
      lap("work", meters / 2, seconds / 2, hr);
      lap("work", meters / 2, seconds / 2, hr);
    } else lap("work", meters, seconds, hr);
    if (rep < reps - 1) lap("recovery", rest / 0.4, rest, 140);
  }
  lap("cooldown", 1500, 600, 135);
  return laps;
}
const repsOf = (options, sportType = 100) => runReps({ laps: workout(options) }, sportType);

// The reps' phase names are the parser's own: a wrong one here would test nothing.
assert.equal(repsOf({ reps: 6 }).length, 6, "the fixture is a repeat session");

// ------------------------------------------------------------------- pairing
{
  const same = pairReps(repsOf({ reps: 6, pace: 235, hr: 168 }), repsOf({ reps: 6, pace: 242, hr: 172 }));
  assert.equal(same.kind, "paired");
  assert.equal(same.pairedCount, 6);
  assert.equal(Math.round(same.means.pace.a), 235);
  assert.equal(Math.round(same.means.pace.b), 242);
  assert.deepEqual([Math.round(same.means.hr.a), Math.round(same.means.hr.b)], [168, 172]);

  // The sixth rep has no partner: shown, and in no average.
  const uneven = pairReps(repsOf({ reps: 6, pace: [240, 240, 240, 240, 240, 200] }), repsOf({ reps: 5, pace: 250 }));
  assert.equal(uneven.pairs.length, 6);
  assert.equal(uneven.pairedCount, 5);
  assert.equal(uneven.pairs[5].b, undefined);
  assert.equal(uneven.pairs[5].a.number, 6);
  assert.equal(Math.round(uneven.means.pace.a), 240, "the unpaired rep is not averaged");

  assert.equal(pairReps(repsOf({ reps: 6 }), repsOf({ reps: 10, meters: 400, pace: 220 })).kind, "differentSize");
  assert.equal(pairReps(repsOf({ reps: 6 }), []).kind, "none");
  assert.equal(pairReps([], []).kind, "none");

  // A set run in the other order has the same median rep and pairs nothing.
  const rep = (number, meters) => ({ number, meters, seconds: meters * 0.24, pace: 240 });
  const up = [400, 800, 1200].map((meters, at) => rep(at + 1, meters));
  const down = [1200, 800, 400].map((meters, at) => rep(at + 1, meters));
  assert.equal(pairReps(up, down).kind, "differentSize");
  // One rep cut short does not undo the other five.
  const cut = [1000, 1000, 1000, 1000, 1000, 600].map((meters, at) => rep(at + 1, meters));
  assert.equal(pairReps(cut, repsOf({ reps: 6 })).kind, "paired");
  // Set by time: the distances differ, the minutes do not.
  const timed = (pace) => [1, 2, 3, 4].map((number) => ({ number, seconds: 180, meters: 180000 / pace, pace }));
  assert.equal(pairReps(timed(230), timed(260)).kind, "paired");
}

// ------------------------------------------------------- where reps are read
{
  assert.deepEqual(repsOf({ reps: 6 }, 102), [], "a trail rep's pace is the hill's");
  assert.deepEqual(
    runReps({ laps: Array.from({ length: 8 }, (_, at) => ({ index: at + 1, distance: 1000, duration: 330, avgHr: 140 })) }, 100),
    [],
    "an even run has no reps"
  );

  // A step COROS cut into two laps is one rep, and its place spans both.
  const split = repsOf({ reps: 4, splitKm: true });
  assert.equal(split.length, 4);
  assert.equal(split[0].meters, 1000);
  assert.deepEqual(split[0].span, { from: 600, to: 840 });
  assert.deepEqual(split[1].span, { from: 960, to: 1200 });

  // Pressed by hand, with a lap too short to read among them: places still count every lap.
  const manual = [
    { index: 1, distance: 1500, duration: 600, avgHr: 130 },
    { index: 2, distance: 4, duration: 3, avgHr: 130 },
    ...[0, 1, 2, 3].flatMap((at) => [
      { index: 3 + at * 2, distance: 1000, duration: 240, avgHr: 170 },
      { index: 4 + at * 2, distance: 300, duration: 120, avgHr: 140 }
    ])
  ];
  const pressed = runReps({ laps: manual }, 100);
  assert.equal(pressed.length, 4);
  assert.deepEqual(pressed[0].span, { from: 603, to: 843 });

  // Past a lap with no time the places are not known, the figures still are.
  const broken = workout({ reps: 4 });
  delete broken[2].duration;
  const partial = runReps({ laps: broken }, 100);
  assert.ok(partial.length >= 2);
  assert.equal(partial.at(-1).span, undefined);
}

// ----------------------------------------------------------------- alignment
{
  const a = repsOf({ reps: 6, pace: 235, warmUp: 600 });
  const b = repsOf({ reps: 5, pace: 250, warmUp: 900, rest: 180 });
  const place = alignByReps(pairReps(a, b));
  for (let at = 0; at < 5; at += 1) {
    assert.ok(Math.abs(place(b[at].span.from) - a[at].span.from) < 1e-6, `rep ${at + 1} starts together`);
    assert.ok(Math.abs(place(b[at].span.to) - a[at].span.to) < 1e-6, `rep ${at + 1} ends together`);
  }
  assert.equal(place(0), 0);
  assert.ok(Math.abs(place(b[4].span.to + 300) - (a[4].span.to + 300)) < 1e-6, "after the last pair it only moves");
  let last = -Infinity;
  for (let second = 0; second < 4000; second += 7) {
    assert.ok(place(second) >= last, "the clock never runs back");
    last = place(second);
  }

  // No warm-up on the other run: its first rep still lands on this run's.
  const cold = b.map((rep) => ({ ...rep, span: { from: rep.span.from - 900, to: rep.span.to - 900 } }));
  const fromCold = alignByReps(pairReps(a, cold));
  assert.equal(fromCold(0), a[0].span.from);
  assert.ok(Math.abs(fromCold(cold[0].span.to) - a[0].span.to) < 1e-6);

  assert.equal(alignByReps({ kind: "none" }), undefined);
  assert.equal(alignByReps(pairReps(a, b.map(({ span: _span, ...rep }) => rep))), undefined, "no places, no alignment");
}

// ---------------------------------------------------------------- pace axis
{
  // Two seconds of standing start among an hour of reps and jogging.
  const paces = [1200, 1100, ...Array.from({ length: 300 }, (_, at) => (at % 2 ? 235 + (at % 9) : 380 + (at % 11)))];
  const axis = paceAxis(paces, "metric");
  assert.ok(axis.domain[1] < 480, "a standing start does not set the scale");
  assert.ok(axis.domain[0] <= 235 && axis.domain[1] >= 390, "the running is all on it");
  assert.ok(axis.ticks.every((tick) => tick % 30 === 0), "marked on round paces");
  assert.ok(axis.ticks.length >= 3 && axis.ticks.length <= 8);
  const miles = paceAxis(paces, "imperial");
  assert.ok(miles.ticks.every((tick) => Math.abs((tick * 1.609344) / 30 - Math.round((tick * 1.609344) / 30)) < 1e-6));
  const even = paceAxis([300, 300, 300], "metric");
  assert.ok(even.domain[1] > even.domain[0], "one pace still has an axis");
  assert.equal(paceAxis([], "metric"), undefined);
}

// ----------------------------------------------------------------- rep lines
{
  // An outlier among many reps is still on the axis; the chart's own leaves its tail off.
  const paces = [...Array.from({ length: 39 }, () => 240), 290];
  const pace = repAxis("pace", paces, "metric");
  assert.ok(pace.ticks[0] <= 240 && pace.ticks.at(-1) >= 290, "every rep is on it");
  assert.ok(pace.place(240) < pace.place(290), "a faster pace is up");
  const hr = repAxis("hr", [160, 170], "metric");
  assert.ok(hr.place(170) < hr.place(160), "and so is a higher heart rate");
  assert.ok(hr.place(170) >= 0 && hr.place(160) <= 100);
  const close = repAxis("pace", [240, 241], "metric");
  assert.ok(Math.abs(close.place(241) - close.place(240)) < 10, "a second apart is drawn as little");
  assert.equal(repAxis("hr", [], "metric"), undefined);

  const points = (path) => path.match(/[-\d.]+ [-\d.]+/g).map((pair) => pair.split(" ").map(Number));
  // b leads the first rep, a the rest.
  const crossed = repLines([40, 20, 60, 30], [20, 50, 80, 70]);
  assert.deepEqual(crossed.areas.map(({ upper }) => upper), ["b", "a"], "the area changes hands where the lines cross");
  const met = points(crossed.areas[1].path)[0];
  assert.ok(met[0] > 0.5 && met[0] < 1.5 && points(crossed.areas[0].path).some(([x, y]) => x === met[0] && y === met[1]));
  const drawn = points(crossed.a);
  assert.deepEqual(
    drawn.filter(([x]) => x % 1 === 0.5),
    [[0.5, 40], [1.5, 20], [2.5, 60], [3.5, 30]],
    "through every rep"
  );
  assert.ok(drawn.every(([, y]) => y >= 20 && y <= 60), "and past none of them");

  const spare = repLines([10, 10, 10], [20, 20, undefined]);
  assert.equal(points(spare.a).at(-1)[0], 2.5, "a rep of one run alone carries its own line on");
  assert.equal(points(spare.b).at(-1)[0], 1.5);
  assert.equal(Math.max(...points(spare.areas[0].path).map(([x]) => x)), 1.5, "with nothing shaded beside it");
  const broken = repLines([10, undefined, 10, 12], [20, 20, 20, 20]);
  assert.equal(broken.a.match(/M/g).length, 1);
  assert.equal(points(broken.a)[0][0], 2.5, "no line is drawn through a rep without a value");
  assert.deepEqual(repLines([10, 10], [10, 10]).areas, [], "two that read the same have nothing between");
}

// ---------------------------------------------------------------------- days
{
  const at = (...date) => ({ startTime: new Date(...date).getTime() / 1000 });
  const now = new Date(2026, 11, 28);
  assert.deepEqual(runDayLabels(at(2026, 11, 8, 6), at(2026, 10, 24, 6), now), { a: "Dec 8", b: "Nov 24" });
  assert.deepEqual(runDayLabels(at(2026, 11, 8, 6), at(2025, 11, 8, 6), now), { a: "Dec 8, 2026", b: "Dec 8, 2025" });
  const twice = runDayLabels(at(2026, 11, 8, 6), at(2026, 11, 8, 18), now);
  assert.notEqual(twice.a, twice.b, "two runs in one day are told apart by the hour");
}

// ------------------------------------------------------------------- figures
{
  const run = (activity, detail = {}) => ({
    activity: { activityId: "x", sportType: 100, ...activity },
    detail: { laps: [], hrZones: [], ...detail }
  });
  const facts = (a, b, units = METRIC) => Object.fromEntries(compareFacts(a, b, units).map((fact) => [fact.id, fact]));

  // 4:59.6 and 4:52.4 read 5:00 and 4:52: apart by 8, not by the 7 the raw figures round to.
  assert.equal(paceDifference(299.6, 292.4, "metric"), 8);
  const figures = facts(
    run({ distance: 10_000, duration: 2996, avgHr: 151, maxHr: 170 }, { trainingLoad: 99.6, weather: { temperatureC: 24.4 } }),
    run({ distance: 9_984, duration: 2919, avgHr: 156 }, { trainingLoad: 104.4, weather: { temperatureC: 17.6 } })
  );
  assert.equal(figures.pace.a, "5:00 /km");
  assert.equal(figures.pace.b, "4:52 /km");
  assert.equal(figures.pace.difference, "+8 s/km");
  assert.equal(figures.distance.a, "10.0 km");
  assert.equal(figures.distance.b, "9.98 km");
  assert.equal(figures.distance.difference, "+0.02 km");
  assert.equal(figures.time.difference, "+1:17");
  assert.equal(figures.avgHr.difference, "−5 bpm");
  assert.equal(figures.load.difference, "−4");
  assert.equal(figures.temperature.difference, "+6°C");
  assert.equal(figures.maxHr.a, "170 bpm");
  assert.equal(figures.maxHr.b, undefined);
  assert.equal(figures.maxHr.difference, undefined, "one side missing has no difference");
  assert.equal(figures.cadence, undefined, "a figure neither run has is not a row");

  // The bar leans toward the better figure, and stands still where the two read the same.
  assert.ok(figures.pace.lean < 0, "the faster pace");
  assert.ok(figures.avgHr.lean > 0, "the lower heart rate");
  assert.ok(figures.distance.lean > 0, "the longer distance");
  assert.ok(figures.time.lean < 0 && figures.load.lean > 0, "over one distance, the shorter time and the lighter load");
  assert.equal(figures.maxHr.lean, undefined);
  assert.ok(Math.abs(figures.temperature.lean + 0.68) < 1e-9, "a temperature leans to the cooler, by degrees");
  const near = facts(run({ avgHr: 150.2, distance: 5000, duration: 1500 }), run({ avgHr: 149.8, distance: 9000, duration: 2700 }));
  assert.equal(near.avgHr.difference, "0 bpm");
  assert.equal(near.avgHr.lean, 0, "no lean the figures do not show");
  assert.equal(near.distance.lean, -1, "and none past the end");
  assert.equal(near.time.lean, -1, "a longer run's longer time is not a slower one");
  assert.equal(figures.climb, undefined);

  const flat = facts(run({ elevationGain: 0, distance: 5000, duration: 1500 }), run({ elevationGain: 80, distance: 5000, duration: 1500 }));
  assert.equal(flat.climb.a, "0 m");
  assert.equal(flat.climb.difference, "−80 m");
  assert.equal(flat.pace.difference, "0 s/km");
  assert.ok(flat.climb.lean < 0);
  assert.equal(facts(run({ elevationGain: 0 }), run({ elevationGain: 0 })).climb, undefined);
  const level = facts(run({ elevationGain: 28 }), run({ elevationGain: 26 })).climb;
  assert.equal(level.difference, "+2 m");
  assert.equal(level.lean, 0, "two metres are the altimeter's, not a better run");

  // Off-road the hill decides a pace: no side is better unless it is one course.
  const hill = (elevationGain, distance, duration, sportType = 102) => run({ sportType, elevationGain, distance, duration }, { adjustedPace: duration / 12 });
  const hills = facts(hill(470, 10_000, 4200), hill(930, 10_100, 5400));
  assert.equal(hills.pace.lean, 0, "a flatter trail is not a faster runner");
  assert.equal(hills.time.lean, 0);
  assert.ok(hills.effortPace.lean > 0, "the pace the hill is taken out of still says");
  assert.equal(facts(hill(470, 10_000, 4200), hill(20, 10_000, 3600, 100)).pace.lean, 0, "nor a trail run against a road run");
  assert.ok(facts(hill(900, 10_000, 4200), hill(930, 10_100, 5400)).pace.lean > 0, "one course run twice compares");
  assert.equal(hills.pace.difference, "−1:55 /km", "from a minute on, a pace apart is minutes and seconds");
  assert.equal(signedPaceGap(59, "metric"), "+59 s/km");
  assert.equal(signedPaceGap(-60, "imperial"), "−1:00 /mi");

  const miles = facts(run({ distance: 16_093.44, duration: 4800 }), run({ distance: 8046.72, duration: 2460 }), {
    unitSystem: "imperial",
    temperatureUnit: "fahrenheit"
  });
  assert.equal(miles.pace.a, "8:00 /mi");
  assert.equal(miles.pace.b, "8:12 /mi");
  assert.equal(miles.pace.difference, "−12 s/mi");
  assert.equal(miles.distance.difference, "+5.00 mi");
  assert.equal(signedPaceGap(0, "metric"), "0 s/km");

  const at = (temperatureC) => ({ weather: { temperatureC } });
  assert.deepEqual(temperaturesApart(at(30), at(24)), { a: 30, b: 24 });
  assert.equal(temperaturesApart(at(27), at(24)), undefined);
  assert.equal(temperaturesApart(at(30), {}), undefined);
}

// --------------------------------------------------------------------- zones
{
  const zones = (floors, seconds) =>
    seconds.map((value, index) => ({
      index,
      low: index === 0 ? floors[0] : floors[index - 1],
      high: floors[index] ?? 255,
      seconds: value
    }));
  const steady = (hr) => Array.from({ length: 601 }, (_, elapsed) => ({ elapsed, hr }));
  const a = { laps: [], hrZoneType: 2, hrZones: zones([120, 150, 165], [10, 500, 90, 0]), series: steady(140) };
  const b = { laps: [], hrZoneType: 2, hrZones: zones([120, 150, 165], [0, 300, 200, 100]), series: steady(155) };
  const scored = compareZones(a, b, undefined);
  assert.equal(scored.recounted, false);
  assert.deepEqual(scored.a, [10, 500, 90, 0]);
  assert.deepEqual(scored.b, [0, 300, 200, 100]);

  const moved = compareZones(a, { ...b, hrZones: zones([120, 158, 170], [0, 600, 0, 0]) }, undefined);
  assert.equal(moved.recounted, true);
  assert.deepEqual(moved.a, [0, 600, 0, 0], "both are counted by one method");
  assert.deepEqual(moved.b, [0, 0, 600, 0], "on the open run's bounds");

  assert.equal(compareZones({ ...a, hrZones: [] }, b, undefined), null);
  assert.equal(compareZones(a, { ...b, hrZones: [], series: [] }, undefined), null);
}

// --------------------------------------------------------------- suggestions
{
  const DAY = 86_400;
  const intensity = (count, meters, paceBucket = 5) => ({
    seconds: 3600,
    hr: [0, 3000, 0, 0, 600, 0],
    reps: Array.from({ length: count }, (_, at) => ({
      seconds: (meters * 0.24) + at * 3,
      meters,
      hrBucket: 4,
      paceBucket
    }))
  });
  const easy = { seconds: 3600, hr: [0, 3500, 0, 0, 0, 0] };
  const { trainingBenefit } = await load("src", "training", "trainingBenefit.ts");
  const runs = [];
  const summaries = new Map();
  const add = (activityId, day, value, sportType = 100) => {
    runs.push({ activityId, sportType, startTime: day * DAY });
    if (value) summaries.set(activityId, { activityId, intensity: value });
  };
  add("open", 100, intensity(6, 1000));
  add("easy", 99, easy);
  add("trail", 98, intensity(6, 1000), 102);
  add("five", 97, intensity(5, 1000));
  add("unread", 96, null);
  add("four-hundreds", 95, intensity(12, 400));
  add("same-old", 60, intensity(6, 1000));
  add("same-near", 86, intensity(6, 1000));
  const reading = trainingBenefit(100, intensity(6, 1000), "restingHr");
  assert.equal(reading.format.kind, "intervals");
  const own = repsOf({ reps: 6 });
  const suggest = (id, from, reps = own) =>
    compareSuggestions(runs.find((run) => run.activityId === id), from, reps, runs, (key) => summaries.get(key), "restingHr");
  const offered = suggest("open", reading);
  assert.deepEqual(
    offered.map((entry) => [entry.activity.activityId, entry.reason]),
    [["same-near", "sameFormat"], ["same-old", "sameFormat"], ["five", "sameSize"]]
  );
  const easyReading = trainingBenefit(100, easy, "restingHr");
  assert.deepEqual(suggest("easy", easyReading, []), [], "nothing like it, nothing suggested");
  assert.deepEqual(suggest("open", undefined), [], "no label yet, no suggestion");
  assert.ok(suggest("trail", reading).every((entry) => entry.activity.sportType === 102));
}

console.log("test:run-compare passed");
