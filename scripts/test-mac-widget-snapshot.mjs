/**
 * What the macOS widget is handed (src/widget/macWidgetSnapshot.ts): Coming up
 * day by day as Overview reads it, recovery as a reading the widget runs on,
 * last night, This week, the latest session of any sport and of each, the Training
 * stretches every sport and each alone with every figure a widget may focus on,
 * Strength's muscles and movements (the reader itself too), Personal's running
 * cards, and nothing at all while signed out;
 * the edges of each (units, a clock change, a heavy account).
 *
 * Run through Electron (`ELECTRON_RUN_AS_NODE=1 electron
 * --experimental-strip-types`): this machine's Node is built without Amaro, so
 * plain `node --experimental-strip-types` fails with ERR_NO_TYPESCRIPT.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const moduleUrl = pathToFileURL(path.join(repoRoot, "src", "widget", "macWidgetSnapshot.ts"));
const {
  buildMacWidgetSnapshot,
  MAC_WIDGET_DAYS,
  macWidgetLatestActivities,
  macWidgetReadSettled,
  newestActivity
} = await import(`${moduleUrl.href}?cacheBust=${Date.now()}`);
const { decodeRoute, encodeRoute } = await import(
  `${pathToFileURL(path.join(repoRoot, "src", "widget", "polyline.ts")).href}?cacheBust=${Date.now()}`
);
const { MAC_WIDGET_MAX_BYTES } = await import(
  `${pathToFileURL(path.join(repoRoot, "electron", "macWidgetSnapshot.ts")).href}?cacheBust=${Date.now()}`
);
const { SWIM_SUMMARY_VERSION } = await import(
  `${pathToFileURL(path.join(repoRoot, "electron", "swimDetail.ts")).href}?cacheBust=${Date.now()}`
);
const { buildLabours } = await import(
  `${pathToFileURL(path.join(repoRoot, "src", "records", "labours.ts")).href}?cacheBust=${Date.now()}`
);

// Thursday 10 December 2026, 8 am, local time.
const now = new Date(2026, 11, 10, 8, 0);
const readAt = new Date(2026, 11, 10, 7, 30).getTime();
const HOUR = 3_600_000;

/** A Training widget's columns as heights: one base-36 digit each, "z" (35) the tallest. */
const heights = (text) => [...text].map((digit) => parseInt(digit, 36));
/** What columns of these amounts are handed as: heights of the tallest, anything at all at least 1. */
const scaled = (amounts) => {
  const top = Math.max(...amounts);
  return amounts.map((value) => (value > 0 ? Math.max(1, Math.round((value / top) * 35)) : 0));
};
/** `count` empty columns with amounts at some of them: { index: amount }. */
const columnsOf = (count, at) => Array.from({ length: count }, (_, index) => at[index] ?? 0);

const tempo = {
  happenDay: "20261210",
  name: "Tempo run",
  sportType: 1,
  volume: "11.5 km",
  distanceMeters: 11_500,
  durationSeconds: 3_420,
  durationMark: "estimated",
  trainingLoad: 130,
  exercises: [
    { name: "Warm Up", targetLabel: "2 km", corosExerciseType: 1 },
    { name: "Training", targetLabel: "8 km", corosExerciseType: 2 },
    { name: "Cool Down", targetLabel: "1.5 km", corosExerciseType: 3 }
  ]
};
const upcoming = [
  tempo,
  { happenDay: "20261211", name: "Easy run", sportType: 1, volume: "9 km", distanceMeters: 9_000, trainingLoad: 90 },
  { happenDay: "20261213", name: "Long run 20 km", sportType: 1, volume: "20 km", distanceMeters: 20_000, trainingLoad: 206 },
  { happenDay: "20261215", name: "Upper body", sportType: 4, trainingLoad: 60 }
];
const snapshot = {
  summary: { recoveryPct: 57.6 },
  trendPoints: [{ date: "20261210", label: "Dec 10", avgSleepHrv: 71.6 }],
  racePredictor: null,
  dashboard: { fullRecoveryHours: 14, lthrZones: [], ltspZonesDefault: [], personalRecords: [] },
  analytics: null,
  dailyMetrics: null,
  sleep: {
    latest: {
      happenDay: "20261210",
      kind: "main",
      completeness: "complete",
      totalMinutes: 452,
      score: 81,
      deepMinutes: 91,
      lightMinutes: 246,
      remMinutes: 115,
      awakeMinutes: 9,
      avgHr: 53.4,
      sleepStart: "23:39",
      sleepEnd: "07:19"
    },
    records: []
  }
};
const SPORT_COLORS = {
  strength: "#e5484d",
  hiking: "#4c8dff",
  run: "#2fbe91",
  bike: "#e6b800",
  swim: "#36c2f0",
  climb: "#e07b39",
  other: "#7fd8cf"
};

function build(overrides = {}) {
  return buildMacWidgetSnapshot({
    now,
    signedIn: true,
    unitSystem: "metric",
    loadSource: "coros",
    sportColors: SPORT_COLORS,
    upcomingWorkouts: upcoming,
    activities: [],
    snapshot,
    dashboardReadAt: readAt,
    ...overrides
  });
}

// --- Signed out: the words and the colours, and nothing to show.
{
  const out = build({ signedIn: false });
  assert.equal(out.version, 1);
  assert.equal(out.signedIn, false);
  assert.equal(out.readiness, undefined);
  assert.equal(out.comingUp, undefined);
  assert.equal(out.labels.connectFirst, "Connect COROS first");
  assert.equal(out.sportColors.run, "#2fbe91");
  // Nothing of an account at all.
  assert.deepEqual(Object.keys(out).sort(), ["labels", "locale", "signedIn", "sportColors", "version"]);
}

// --- Sent only once COROS has been read: never while signing back in, never over a failed list.
{
  const signedIn = { authenticated: true, restoring: false };
  assert.equal(macWidgetReadSettled(null, "ready", "ready"), false);
  assert.equal(macWidgetReadSettled({ authenticated: false, restoring: true }, "pending", "pending"), false);
  assert.equal(macWidgetReadSettled(signedIn, "pending", "ready"), false);
  assert.equal(macWidgetReadSettled(signedIn, "ready", "pending"), false);
  assert.equal(macWidgetReadSettled(signedIn, "ready", "failed"), false);
  assert.equal(macWidgetReadSettled(signedIn, "failed", "ready"), false);
  assert.equal(macWidgetReadSettled(signedIn, "ready", "ready"), true);
  // Double-checking a session still held is signed in.
  assert.equal(macWidgetReadSettled({ authenticated: true, restoring: true }, "ready", "ready"), true);
  // Signed out: said at once, whatever was being read.
  assert.equal(macWidgetReadSettled({ authenticated: false, restoring: false }, "pending", "failed"), true);
}

// --- An account with nothing yet: no session, so none to show, in the app's own words.
{
  const out = build();
  assert.equal(out.lastSession, undefined);
  assert.equal(out.labels.lastSessionNone, "No activities yet. They appear here once your watch syncs.");
}

// --- The words are the app's.
{
  const { labels } = build();
  assert.equal(labels.readiness, "Readiness");
  assert.equal(labels.comingUp, "Coming up");
  assert.equal(labels.muscleSplit, "Muscle distribution");
  assert.equal(labels.restDay, "Rest day");
  assert.equal(labels.distance, "Distance");
}

// --- Recovery: COROS's reading, when it was read, and when it reaches 100%.
{
  const { readiness } = build();
  assert.equal(readiness.day, "20261210");
  assert.equal(readiness.recovery.percent, 58);
  assert.equal(readiness.recovery.readAt, readAt);
  assert.equal(readiness.recovery.fullAt, readAt + 14 * HOUR);
  // COROS's three bands, found from recoveryTone itself.
  assert.deepEqual(readiness.recovery.bands, [
    { from: 0, word: "Recover" },
    { from: 40, word: "Moderate" },
    { from: 70, word: "Ready" }
  ]);

  // No time from COROS, or already full: it stands still.
  const still = build({ snapshot: { ...snapshot, dashboard: { ...snapshot.dashboard, fullRecoveryHours: 0 } } });
  assert.equal(still.readiness.recovery.fullAt, undefined);
  const full = build({ snapshot: { ...snapshot, summary: { recoveryPct: 100 } } });
  assert.equal(full.readiness.recovery.fullAt, undefined);
  // A reading taken yesterday, by an app left open since, is yesterday's.
  const yesterday = build({ dashboardReadAt: readAt - 24 * HOUR });
  assert.equal(yesterday.readiness.day, "20261209");
  // No reading at all: no recovery, rather than 0%.
  const none = build({ snapshot: { ...snapshot, summary: {} } });
  assert.equal(none.readiness.recovery, undefined);
}

// --- Last night, as Overview's Sleep column reads it.
{
  const { sleep } = build().readiness;
  assert.equal(sleep.total, "7h 32m");
  assert.equal(sleep.score, 81);
  assert.equal(sleep.scoreWord, "Good");
  assert.equal(sleep.tone, "good");
  assert.equal(sleep.hrv, "72");
  assert.deepEqual(
    sleep.stages.map((stage) => [stage.key, stage.weight, stage.name, stage.value]),
    [["deep", 91, "Deep", "1h 31m"], ["light", 246, "Light", "4h 06m"], ["rem", 115, "REM", "1h 55m"], ["awake", 9, "Awake", "9m"]]
  );
  // The night's own heart rate.
  assert.equal(sleep.sleepHr, "53");
  // No stages and no window: the face draws nothing of the night.
  assert.equal(sleep.night, undefined);
  const windowed = { ...snapshot, sleep: { ...snapshot.sleep, latest: { ...snapshot.sleep.latest, windowMinutes: 460 } } };
  assert.deepEqual(build({ snapshot: windowed }).readiness.sleep.night, { start: 23 * 60 + 39, minutes: 460 }, "the window alone");

  // The night's stages, two minutes a letter, the shallower of each two (as Overview's face).
  const at = (hours, minutes) => Date.UTC(2026, 11, 9, hours, minutes);
  const stage = (name, from, to) => ({ stage: name, startLocal: at(...from), endLocal: at(...to) });
  const main = {
    kind: "main",
    startLocal: at(23, 39),
    endLocal: at(23, 50),
    intervals: [
      stage("light", [23, 39], [23, 42]),
      stage("awake", [23, 42], [23, 43]),
      stage("deep", [23, 43], [23, 47]),
      stage("rem", [23, 47], [23, 50])
    ]
  };
  const nap = { kind: "nap", startLocal: at(13, 0), endLocal: at(13, 20), intervals: [stage("light", [13, 0], [13, 20])] };
  const stages = (happenDay, periods) => ({ happenDay, periods, source: "cache", mcpState: "ready" });
  assert.deepEqual(
    build({ snapshot: windowed, lastNightStages: stages("20261210", [nap, main]) }).readiness.sleep.night,
    { start: 23 * 60 + 39, minutes: 11, ticks: "laddrr" },
    "the main sleep's, never a nap's"
  );
  assert.deepEqual(
    build({ snapshot: windowed, lastNightStages: stages("20261209", [main]) }).readiness.sleep.night,
    { start: 23 * 60 + 39, minutes: 460 },
    "another night's stages are not this one's"
  );
  assert.equal(build({ snapshot: { ...snapshot, sleep: { records: [] } } }).readiness.sleep, undefined);
}

// --- Coming up: a week of days, each read as that day.
{
  const { comingUp } = build();
  assert.equal(comingUp.length, MAC_WIDGET_DAYS);
  assert.deepEqual(
    comingUp.map((day) => day.day),
    ["20261210", "20261211", "20261212", "20261213", "20261214", "20261215", "20261216"]
  );

  const [today, tomorrow] = comingUp;
  assert.equal(today.dateLabel, "Thu, Dec 10");
  assert.equal(today.ahead, "4 workouts · 40.5 km · 486 TL");
  assert.equal(today.today.length, 1);
  const lead = today.today[0];
  assert.equal(lead.done, false);
  assert.equal(lead.title, "Tempo run");
  assert.equal(lead.when, "Today");
  assert.equal(lead.sport, "run");
  // The plan's own figures, the time marked as worked out.
  assert.deepEqual(lead.figures, [
    { label: "Distance", value: "11.5 km" },
    { label: "Time", value: "≈57m" },
    // Under its label, the load is the count alone.
    { label: "Load", value: "130" }
  ]);
  // The steps as the Calendar reads them, each as long as it takes: metres at a run's weighing speed.
  assert.deepEqual(lead.steps, [
    { kind: "warmup", weight: 720 },
    { kind: "training", weight: 2880 },
    { kind: "cooldown", weight: 540 }
  ]);
  assert.deepEqual(
    lead.legend.map((word) => [word.kind, word.name]),
    [["warmup", "Warm Up"], ["training", "Training"], ["cooldown", "Cool Down"]]
  );
  assert.match(lead.stepsLabel, /^Warm Up 2(\.00)? km, Training 8(\.00)? km, Cool Down 1\.5(0)? km$/);

  assert.deepEqual(
    today.later.map((session) => [session.title, session.when, session.weekday, session.dayOfMonth]),
    [
      ["Easy run", "Tomorrow", "Fri", "11"],
      ["Long run 20 km", "Sun", "Sun", "13"],
      ["Upper body", "Tue", "Tue", "15"]
    ]
  );
  // The week ahead: this day and the six after, each day's sessions as marks, a rest day none.
  assert.deepEqual(
    today.days.map((day) => [day.day, day.weekday, day.dayOfMonth, day.sessions.map((mark) => mark.sport)]),
    [
      ["20261210", "Thu", "10", ["run"]],
      ["20261211", "Fri", "11", ["run"]],
      ["20261212", "Sat", "12", []],
      ["20261213", "Sun", "13", ["run"]],
      ["20261214", "Mon", "14", []],
      ["20261215", "Tue", "15", ["strength"]],
      ["20261216", "Wed", "16", []]
    ]
  );
  assert.ok(today.days.every((day) => day.sessions.every((mark) => mark.done === false)));
  // Read a day later, the week ahead moves on with it.
  assert.equal(tomorrow.days[0].day, "20261211");
  assert.equal(tomorrow.days[6].day, "20261217");
  // Only the lead and the first of the days after carry figures and steps.
  assert.deepEqual(today.later[0].figures, [
    { label: "Distance", value: "9.00 km" },
    { label: "Load", value: "90" }
  ]);
  assert.equal(today.later[1].figures, undefined);
  assert.equal(today.later[0].stats, "9.00 km · 90 TL");

  // Tomorrow, read on its own day: the easy run is today's, Sunday's is next.
  assert.equal(tomorrow.today[0].title, "Easy run");
  assert.equal(tomorrow.today[0].when, "Today");
  assert.equal(tomorrow.later[0].title, "Long run 20 km");
  assert.equal(tomorrow.later[0].when, "Sun");

  // Saturday holds nothing: a rest day, with Sunday tomorrow.
  const saturday = comingUp[2];
  assert.deepEqual(saturday.today, []);
  assert.equal(saturday.later[0].when, "Tomorrow");

  // Strength draws no step bar, whatever it carries.
  const tuesday = comingUp[5];
  assert.equal(tuesday.today[0].steps, undefined);
  assert.equal(tuesday.today[0].sport, "strength");
}

// --- A session done today answers its plan: the lead is what was done.
{
  const run = {
    activityId: "a1",
    name: "Morning Run",
    sportType: 100,
    startTime: new Date(2026, 11, 10, 6, 30).getTime() / 1000,
    distance: 11_820,
    duration: 3_480,
    trainingLoad: 142
  };
  const { comingUp } = build({ activities: [run] });
  const [done] = comingUp[0].today;
  assert.equal(done.done, true);
  assert.equal(done.title, "Tempo run");
  assert.equal(done.stats, "11.8 km · 58m · 142 TL");
  assert.deepEqual(done.figures.map((figure) => figure.value), ["11.8 km", "58m", "142"]);
  // Done is behind, not ahead.
  assert.equal(comingUp[0].ahead, "3 workouts · 29 km · 356 TL");
  // On the week ahead, today's run is marked done.
  assert.deepEqual(comingUp[0].days[0].sessions, [{ sport: "run", done: true }]);
}

// --- Steps in time and in distance are weighed alike; one with no length takes the others' average.
{
  const mixed = {
    ...tempo,
    exercises: [
      { name: "Warm Up", targetLabel: "2 km", corosExerciseType: 1 },
      { name: "Tempo", targetLabel: "15:00", corosExerciseType: 2 },
      { name: "Jog", targetLabel: "3:00", corosExerciseType: 4 },
      { name: "Drill", corosExerciseType: 2 }
    ]
  };
  const [lead] = build({ upcomingWorkouts: [mixed] }).comingUp[0].today;
  assert.deepEqual(lead.steps.map((step) => step.weight), [720, 900, 180, 600]);
}

// --- This week, as Overview's week reads it in time: the plan hatched, COROS's status and load.
{
  const dayList = ["20261207", "20261208", "20261209"].map((happenDay, index) => ({
    happenDay,
    trainingLoad: 100 + index * 10,
    trainingLoadRatio: 1.08,
    ati: 185,
    cti: 172,
    recommendedLoadMin: 1202,
    recommendedLoadMax: 1562
  }));
  const run = {
    activityId: "w1",
    name: "Easy",
    sportType: 100,
    startTime: new Date(2026, 11, 8, 6, 0).getTime() / 1000,
    distance: 8_000,
    duration: 2_880,
    trainingLoad: 110
  };
  const weeks = build({
    snapshot: { ...snapshot, dailyMetrics: { dayList, weekList: [] } },
    activities: [run]
  }).week;
  assert.equal(weeks.length, MAC_WIDGET_DAYS);
  const week = weeks[0];
  assert.equal(week.day, "20261210");
  assert.match(week.dates, /^Dec 7\s?[–-]\s?13$/);
  assert.equal(week.days.length, 7);
  assert.deepEqual(week.days.map((day) => day.label), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(week.days[1].doneSeconds, 2_880);
  assert.equal(week.days[1].value, "48m");
  // Today's plan, worked out: hatched, marked.
  assert.equal(week.days[3].plannedSeconds, 3_420);
  assert.equal(week.days[3].value, "≈57m");
  assert.equal(week.total, "48m");
  assert.deepEqual(week.trend, { percent: 108, word: "Optimized", band: 3, marker: week.trend.marker });
  assert.ok(week.trend.marker > 0.6 && week.trend.marker < 0.8);
  assert.deepEqual(week.bands, ["Decreasing", "Resuming", "Maintaining", "Optimized", "Excessive"]);
  assert.equal(week.loadImpact, "185");
  assert.equal(week.baseFitness, "172");
  assert.equal(week.range, "Recommended 1,202–1,562");
  // Read on Friday, Thursday's plan left undone is no longer drawn; what was done stays.
  assert.equal(weeks[1].day, "20261211");
  assert.equal(weeks[1].days[3].plannedSeconds, 0);
  assert.equal(weeks[1].days[1].doneSeconds, 2_880);
  // On Monday the next week, nothing done in it yet.
  assert.equal(weeks[4].day, "20261214");
  assert.match(weeks[4].dates, /^Dec 14\s?[–-]\s?20$/);
  assert.equal(weeks[4].total, undefined);
  // Nothing from COROS yet: the columns and no status.
  const bare = build().week[0];
  assert.equal(bare.trend, undefined);
  assert.equal(bare.days.length, 7);
}

// --- The Labours come only with a settled hall.
{
  assert.equal(build().labours, undefined);
  const milestones = [
    { id: "boar:1", day: "20260301", title: "1,500 m in a day", category: "lifetime", labour: { id: "boar", stage: 1 } },
    { id: "boar:2", day: "20260601", title: "10,000 m in a month", category: "lifetime", labour: { id: "boar", stage: 2 } },
    { id: "lion:1", day: "20260801", title: "20 days of strength", category: "lifetime", labour: { id: "lion", stage: 1 } },
    { id: "boar:3", day: "20261209", title: "An Everest climbed in 30 days", detail: "8,910 m since Nov 10", category: "lifetime", labour: { id: "boar", stage: 3 } }
  ];
  const labours = buildLabours(milestones, new Map());
  const withinReach = [
    { id: "mares:2", label: "Mares of Diomedes · II", title: "A 60% age grade", value: "Best 53.6%", hint: "", ratio: 0.893, labour: { id: "mares", stage: 2 } },
    { id: "bull:3", label: "Cretan Bull · III", title: "50 km in one run", value: "Best 42.4 km", hint: "", ratio: 0.848, labour: { id: "bull", stage: 3 } },
    { id: "lifetime:run", label: "Lifetime running", title: "5,000 km", value: "4,100 / 5,000 km", hint: "", ratio: 0.82 }
  ];
  const result = build({ hall: { labours, withinReach } });
  assert.equal(result.labours.stages, 4);
  assert.equal(result.labours.total, 36);
  assert.equal(result.labours.completeLine, "1 of 12 complete");
  assert.equal(result.labours.countLine, "of 36 stages · 1 of 12 labours complete");
  assert.equal(result.labours.labours.length, 12);
  assert.deepEqual(result.labours.labours.find((labour) => labour.id === "boar"), { id: "boar", name: "Erymanthian Boar", reached: 3 });
  // The nearest two, best first, with the emblem's labour.
  assert.deepEqual(
    result.labours.reach.map((reach) => [reach.labour, reach.label, reach.percent]),
    [["mares", "Mares of Diomedes · II", "89%"], ["bull", "Cretan Bull · III", "85%"]]
  );
}

// --- The latest session: its figures, the medium's four, its zones, effect and route.
{
  const older = { activityId: "old", sportType: 100, startTime: new Date(2026, 11, 1, 6, 0).getTime() / 1000, distance: 5_000 };
  const run = {
    activityId: "r1",
    name: "6 × 1 km intervals",
    sportType: 100,
    sportName: "Road Run",
    startTime: new Date(2026, 11, 9, 5, 31).getTime() / 1000,
    distance: 12_400,
    duration: 4_193,
    avgHr: 143,
    maxHr: 178,
    trainingLoad: 144
  };
  const summaries = new Map([["r1", { activityId: "r1", zoneSeconds: [680, 1660, 730, 630, 425, 68] }]]);
  const session = build({ activities: [older, run], summaries }).lastSession;
  assert.equal(session.id, "r1");
  assert.equal(session.title, "6 × 1 km intervals");
  assert.match(session.when, /^Road Run · Dec 9, 5:31\s?AM$/);
  assert.deepEqual(
    session.stats.map((stat) => [stat.label, stat.value, stat.brief]),
    [
      ["Distance", "12.4 km", true],
      ["Time", "1h 10m", false],
      ["Pace", "5:38 /km", true],
      ["Avg HR", "143 bpm", true],
      ["Max HR", "178 bpm", false],
      ["Load", "144", true]
    ]
  );
  // Before the detail is read, the stored zone seconds; Z1 first in the zone bar's colours.
  assert.deepEqual(session.zones.map((zone) => zone.seconds), [680, 1660, 730, 630, 425, 68]);
  assert.equal(session.zones[0].color, "#6b7280");
  assert.equal(session.track, undefined);
  // With the detail: its route where it ran, and the training effect.
  const detail = {
    hrZones: [{ index: 0, seconds: 100 }, { index: 1, seconds: 300 }],
    effect: { aerobic: 3.5, anaerobic: 1.2 },
    track: { points: [{ lat: 21.05, lon: 105.80 }, { lat: 21.06, lon: 105.80 }, { lat: 21.06, lon: 105.82 }] }
  };
  const read = build({ activities: [older, run], summaries, lastDetails: { r1: detail } }).lastSession;
  assert.deepEqual(read.zones.map((zone) => zone.seconds), [100, 300]);
  assert.equal(read.effect, "Aerobic TE 3.5 · Anaerobic TE 1.2");
  assert.deepEqual(decodeRoute(read.track), [[21.05, 105.8], [21.06, 105.8], [21.06, 105.82]]);
  // A route that never moved draws nothing.
  const still = { track: { points: [{ lat: 21.05, lon: 105.8 }, { lat: 21.05, lon: 105.8 }] } };
  assert.equal(build({ activities: [older, run], summaries, lastDetails: { r1: still } }).lastSession.track, undefined);
  // A strength session: time leads the medium.
  const lift = { activityId: "s1", sportType: 402, startTime: run.startTime + 3600, duration: 2_700, avgHr: 110, trainingLoad: 60 };
  const strength = build({ activities: [run, lift] }).lastSession;
  assert.deepEqual(strength.stats.filter((stat) => stat.brief).map((stat) => stat.label), ["Time", "Avg HR", "Load"]);
  // The newest of each sport a Latest session widget may be set to, each with its own detail;
  // none of a sport not done, and hiking is none of the four.
  const hike = { activityId: "h1", sportType: 104, startTime: run.startTime + 7200, distance: 9_000, duration: 9_000 };
  const ride = { activityId: "b1", sportType: 200, startTime: run.startTime - 86_400, distance: 40_000, duration: 5_400 };
  const all = [older, run, lift, hike, ride];
  const rideDetail = { track: { points: [{ lat: 21.0, lon: 105.8 }, { lat: 21.1, lon: 105.9 }] } };
  const each = build({ activities: all, summaries, lastDetails: { r1: detail, b1: rideDetail } });
  assert.equal(each.lastSession.id, "h1");
  assert.deepEqual(Object.keys(each.lastSessions).sort(), ["bike", "run", "strength"]);
  assert.equal(each.lastSessions.run.id, "r1");
  assert.equal(each.lastSessions.run.effect, "Aerobic TE 3.5 · Anaerobic TE 1.2");
  assert.equal(each.lastSessions.strength.id, "s1");
  assert.equal(decodeRoute(each.lastSessions.bike.track).length, 2);
  // Their details are read once each: the newest of any sport, then each sport's.
  assert.deepEqual(macWidgetLatestActivities(all).map((activity) => activity.activityId), ["h1", "r1", "s1", "b1"]);
  assert.deepEqual(macWidgetLatestActivities([run]).map((activity) => activity.activityId), ["r1"]);
  assert.deepEqual(build().lastSessions, {});
}

// --- Training: the last 7, 30 and 365 days, today included, every sport and each of four alone,
// each read again on the days after.
{
  const at = (year, month, day, hour = 7) => new Date(year, month, day, hour).getTime() / 1000;
  const sessions = [
    { activityId: "t1", sportType: 100, startTime: at(2026, 11, 10, 6), distance: 11_820, duration: 3_480, trainingLoad: 142, elevationGain: 120 },
    { activityId: "t2", sportType: 100, startTime: at(2026, 11, 4), distance: 8_000, duration: 2_880, trainingLoad: 80 },
    { activityId: "t3", sportType: 100, startTime: at(2026, 11, 3), distance: 10_000, duration: 3_300, trainingLoad: 95 },
    // The thirtieth day back.
    { activityId: "t4", sportType: 402, startTime: at(2026, 10, 11), duration: 2_700, trainingLoad: 60 },
    { activityId: "t5", sportType: 200, startTime: at(2026, 0, 1), distance: 40_000, duration: 5_400, trainingLoad: 110 },
    // A year and a day back.
    { activityId: "t6", sportType: 100, startTime: at(2025, 11, 10), distance: 5_000, duration: 1_800, trainingLoad: 40 }
  ];
  const { training } = build({ activities: sessions });
  const period = (day, sport, days) => day.periods.find((entry) => entry.sport === sport && entry.days === days);
  assert.equal(training.length, MAC_WIDGET_DAYS);
  assert.equal(training[0].day, "20261210");
  // Five readings (every sport, then four alone) at three stretches.
  assert.deepEqual(
    training[0].periods.map((entry) => `${entry.sport}:${entry.days}`),
    ["all", "run", "strength", "bike", "swim"].flatMap((sport) => [7, 30, 365].map((days) => `${sport}:${days}`))
  );
  // Seven days: today and the six before, Dec 4 to 10.
  const week = period(training[0], "all", 7);
  assert.equal(week.count, 2);
  assert.match(week.dates, /^Dec 4\s?[–-]\s?10$/);
  assert.equal(week.distance, "19.8 km");
  assert.equal(week.daysTrained, 2);
  // A week has no columns: its figures take their room.
  const runWeek = period(training[0], "run", 7);
  assert.equal(runWeek.columns, undefined);
  assert.equal(runWeek.distance, "19.8 km");
  const month = period(training[0], "all", 30);
  const year = period(training[0], "all", 365);
  assert.deepEqual([month.count, year.count], [4, 5]);
  assert.match(month.dates, /^Nov 11\s?[–-]\s?Dec 10$/);
  assert.match(year.dates, /^Dec 2025\s?[–-]\s?Dec 2026$/);
  assert.equal(month.sessions, "4 sessions");
  assert.equal(month.time, "3h 26m");
  assert.equal(month.distance, "29.8 km");
  assert.equal(month.elevation, "120 m");
  assert.equal(month.load, "377");
  assert.equal(month.daysTrained, 4);
  // Every sport: most time first, each sport's own distance, load and ascent; strength has no
  // distance. Each figure as a number to weigh them by. No columns.
  assert.deepEqual(
    month.sports.map((sport) => [sport.sport, sport.name, sport.sessions, sport.time, sport.distance, sport.load, sport.ascent]),
    [
      ["run", "Running", "3 sessions", "2h 41m", "29.8 km", "317", "120 m"],
      ["strength", "Strength", "1 session", "45m", undefined, "60", undefined]
    ]
  );
  assert.deepEqual(month.sports[0].amounts, { time: 9_660, distance: 29_820, sessions: 3, load: 317, ascent: 120 });
  assert.deepEqual(month.sports[1].amounts, { time: 2_700, distance: 0, sessions: 1, load: 60, ascent: 0 });
  assert.equal(month.columns, undefined);
  assert.equal(month.pace, undefined);
  // Running alone: its own figures, its average pace, and a column a day ending today.
  const run = period(training[0], "run", 30);
  assert.equal(run.count, 3);
  assert.equal(run.distance, "29.8 km");
  assert.equal(run.time, "2h 41m");
  assert.equal(run.pace.label, "Avg pace");
  assert.match(run.pace.value, /^5:24\s?\/km$/);
  assert.deepEqual(run.sports, []);
  // Its columns in every figure it holds, each as heights of its own tallest: 11.82, 8 and 10 km;
  // 58, 48 and 55 minutes; one session each; a load of 142, 80 and 95; the one climb.
  assert.deepEqual(Object.keys(run.columns), ["time", "distance", "sessions", "load", "ascent"]);
  assert.equal(run.columns.distance.length, 30);
  // Columns are heights of the tallest, a digit each: 10 km and 8 km beside 11.82 km.
  assert.match(run.columns.distance, /^0{22}[1-9a-y]{2}0{5}z$/);
  const days = (today, sixBack, sevenBack) => scaled(columnsOf(30, { 29: today, 23: sixBack, 22: sevenBack }));
  assert.deepEqual(heights(run.columns.distance), days(11_820, 8_000, 10_000));
  assert.deepEqual(heights(run.columns.time), days(3_480, 2_880, 3_300));
  assert.deepEqual(heights(run.columns.sessions), days(1, 1, 1));
  assert.deepEqual(heights(run.columns.load), days(142, 80, 95));
  assert.deepEqual(heights(run.columns.ascent), days(120, 0, 0));
  // Strength: no distance or ascent to draw, no average; the thirtieth day back is the first column.
  const strength = period(training[0], "strength", 30);
  assert.equal(strength.count, 1);
  assert.deepEqual(Object.keys(strength.columns), ["time", "sessions", "load"]);
  assert.deepEqual(heights(strength.columns.time), scaled(columnsOf(30, { 0: 2_700 })));
  assert.deepEqual(heights(strength.columns.load), scaled(columnsOf(30, { 0: 60 })));
  assert.equal(strength.pace, undefined);
  // Cycling over a year: its average speed, a column a week, the newest ending today.
  const bike = period(training[0], "bike", 365);
  assert.equal(bike.count, 1);
  assert.equal(bike.pace.label, "Avg speed");
  assert.match(bike.pace.value, /^26\.7\s?km\/h$/);
  assert.equal(bike.columns.distance.length, 52);
  assert.deepEqual(heights(bike.columns.distance), scaled(columnsOf(52, { 2: 40_000 })));
  // No swim in the stretch: nothing but the count, and no columns.
  const swim = period(training[0], "swim", 30);
  assert.equal(swim.count, 0);
  assert.equal(swim.distance, undefined);
  assert.equal(swim.pace, undefined);
  assert.deepEqual(swim.columns, {});
  // Tomorrow thirty days reach back to Nov 12: the strength session has left them.
  assert.equal(training[1].day, "20261211");
  assert.equal(period(training[1], "all", 30).count, 3);
  assert.deepEqual(
    heights(period(training[1], "run", 30).columns.distance),
    scaled(columnsOf(30, { 28: 11_820, 22: 8_000, 21: 10_000 }))
  );
  // Seven days the next day: the run of Dec 4 has left them.
  assert.equal(period(training[1], "run", 7).count, 1);
  // Nothing in a stretch: no figures but the count and the time.
  const empty = period(build().training[0], "all", 30);
  assert.equal(empty.count, 0);
  assert.equal(empty.distance, undefined);
  assert.equal(empty.load, undefined);
  assert.deepEqual(empty.sports, []);
}

// --- Running fitness: COROS's score and the abilities it scored, as Personal shows them.
{
  const ltspZonesDefault = [420, 370, 330, 305, 290, 265, 200].map((pace, index) => ({ index, pace }));
  const racePredictor = {
    staminaLevel: 78,
    aerobicEnduranceScore: 82,
    lactateThresholdCapacityScore: 76,
    anaerobicEnduranceScore: 70.5,
    runScoreList: []
  };
  const { runningFitness } = build({
    snapshot: { ...snapshot, dashboard: { ...snapshot.dashboard, ltspZonesDefault, racePredictor } }
  });
  assert.equal(runningFitness.score, 78);
  assert.equal(runningFitness.scoreText, "78");
  assert.deepEqual(runningFitness.levels, [40, 60, 75, 85, 95, 100]);
  // Sprint was not scored, so it is not there.
  assert.deepEqual(
    runningFitness.abilities.map((ability) => [ability.name, ability.score, ability.text]),
    [["Endurance", 82, "82"], ["Threshold", 76, "76"], ["Speed", 70.5, "70.5"]]
  );
  // Only what a small or medium widget draws: no pace.
  assert.deepEqual(Object.keys(runningFitness.abilities[0]).sort(), ["name", "score", "text"]);
  // Read, with nothing scored: there, with nothing in it.
  const none = build().runningFitness;
  assert.equal(none.score, undefined);
  assert.deepEqual(none.abilities, []);
  // Not read yet: absent.
  assert.equal(build({ snapshot: null }).runningFitness, undefined);
}

// --- Running engine: VO2 max rated for age and sex, its last step and plateaus, read each day.
{
  const vo2Module = await import(
    `${pathToFileURL(path.join(repoRoot, "src", "training", "vo2Level.ts")).href}?cacheBust=${Date.now()}`
  );
  const dayList = [
    { happenDay: "20260901", vo2max: 47 },
    { happenDay: "20261001", vo2max: 48 },
    { happenDay: "20261107", vo2max: 49 }
  ];
  const athlete = { birthday: 19900626, sex: 0 };
  const engines = build({
    snapshot: { ...snapshot, dailyMetrics: { dayList, weekList: [] } },
    athlete
  }).runningEngine;
  assert.equal(engines.length, MAC_WIDGET_DAYS);
  const [today, tomorrow] = engines;
  assert.equal(today.day, "20261210");
  assert.equal(today.value, 49);
  const edges = vo2Module.vo2LevelEdges(36, 0);
  const level = vo2Module.vo2LevelOf(49, edges);
  assert.equal(today.level, vo2Module.VO2_LEVELS.indexOf(level) + 1);
  assert.equal(today.position, vo2Module.vo2DialPosition(49, edges));
  assert.equal(today.levelName, vo2Module.VO2_LEVEL_NAMES[level]);
  assert.match(today.updated, /Nov 7/);
  // The step to 49, and how long it has held: a day longer tomorrow.
  const held = (engine) => Number(/^\+1 · (\d+)d ago$/.exec(engine.lastStep)[1]);
  assert.equal(held(tomorrow), held(today) + 1);
  assert.equal(today.trend.delta, "+2");
  assert.equal(today.trend.direction, 1);
  assert.deepEqual(today.trend.plateaus.map((plateau) => plateau.value), [47, 48, 49]);
  assert.equal(today.trend.plateaus[0].strength, 0.32);
  assert.equal(today.trend.plateaus[2].strength, 1);
  // Each share to four places, so the whole within their rounding.
  assert.ok(Math.abs(today.trend.plateaus.reduce((sum, plateau) => sum + plateau.share, 0) - 1) < 1e-3);
  assert.ok(today.trend.plateaus.every((plateau) => String(plateau.share).length <= 6));
  assert.deepEqual(Object.keys(today.trend.plateaus[0]).sort(), ["share", "strength", "value"]);
  // Not read: absent (the cases between are below).
  assert.equal(build({ snapshot: null }).runningEngine, undefined);
}

// --- Training: each sport's average as its own screen states it, a swim in metres, the starts
// a list may carry, and the same in imperial units.
{
  const at = (month, day, hour = 7) => new Date(2026, month, day, hour).getTime() / 1000;
  const sessions = [
    // A run, and a treadmill run that recorded no distance: Running's pace is over all its time.
    { activityId: "r1", sportType: 100, startTime: at(11, 9), distance: 10_000, duration: 3_000, elevationGain: 40 },
    { activityId: "r2", sportType: 101, startTime: at(11, 8), distance: 0, duration: 1_800 },
    // Its start in milliseconds, as some lists carry it: the same day as any other.
    { activityId: "r3", sportType: 100, startTime: new Date(2026, 11, 10, 6).getTime(), distance: 5_000, duration: 1_500 },
    // No start: in no stretch.
    { activityId: "r4", sportType: 100, distance: 5_000, duration: 1_500 },
    // A ride, and an indoor ride with no distance: Cycling's speed is over the time that recorded distance.
    { activityId: "b1", sportType: 200, startTime: at(11, 7), distance: 30_000, duration: 3_600 },
    { activityId: "b2", sportType: 201, startTime: at(11, 6), distance: 0, duration: 3_600 },
    // A pool swim: its pace is over the swimming once its summary is read, rests out.
    { activityId: "s1", sportType: 300, startTime: at(11, 5), distance: 2_000, duration: 2_400 }
  ];
  const summaries = new Map([["s1", { swimVersion: SWIM_SUMMARY_VERSION, swim: { swimSeconds: 2_100 } }]]);
  const period = (out, sport, days = 30) =>
    out.training[0].periods.find((entry) => entry.sport === sport && entry.days === days);
  const metric = build({ activities: sessions, summaries });
  assert.equal(period(metric, "all").count, 6);
  const run = period(metric, "run");
  assert.deepEqual([run.count, run.distance, run.time], [3, "15.0 km", "1h 45m"]);
  assert.match(run.pace.value, /^7:00\s?\/km$/);
  assert.equal(run.elevation, "40 m");
  const bike = period(metric, "bike");
  assert.deepEqual([bike.count, bike.distance, bike.time], [2, "30.0 km", "2h"]);
  assert.match(bike.pace.value, /^30\.0\s?km\/h$/);
  const swim = period(metric, "swim");
  assert.equal(swim.count, 1);
  assert.equal(swim.distance, "2000 m");
  assert.equal(swim.pace.label, "Avg pace");
  assert.match(swim.pace.value, /^1:45\s?\/100m$/);
  // Every sport's shares say a swim in metres too.
  assert.equal(period(metric, "all").sports.find((sport) => sport.sport === "swim").distance, "2000 m");
  // Before its summary is read, over its whole time.
  assert.match(period(build({ activities: sessions }), "swim").pace.value, /^2:00\s?\/100m$/);
  // The latest session is the newest start, whichever way the list wrote it.
  assert.equal(newestActivity(sessions).activityId, "r3");
  assert.equal(metric.lastSession.id, "r3");
  // A swim's own pace on the latest session, over the swimming.
  const swimOnly = build({ activities: [sessions[6]], summaries }).lastSession;
  assert.match(swimOnly.stats.find((stat) => stat.label === "Pace").value, /^1:45\s?\/100m$/);
  // Imperial: miles, feet, minutes a mile, miles an hour, yards.
  const imperial = build({ activities: sessions, summaries, unitSystem: "imperial" });
  const runMi = period(imperial, "run");
  assert.match(runMi.distance, /mi$/);
  assert.match(runMi.elevation, /ft$/);
  assert.match(runMi.pace.value, /^11:16\s?\/mi$/);
  assert.match(period(imperial, "bike").pace.value, /mph$/);
  assert.match(period(imperial, "swim").distance, /yd$/);
  assert.match(period(imperial, "swim").pace.value, /\/100yd$/);
}

// --- Training: the edges of a stretch. Thirty days and 365 end on the day read and reach back
// whole days; the year's oldest column takes the day left over.
{
  const daysBack = (back, hour = 12) => new Date(2026, 11, 10 - back, hour).getTime() / 1000;
  const sessions = [0, 6, 7, 29, 30, 363, 364, 365].map((back) => ({
    activityId: `y${back}`,
    sportType: 100,
    startTime: daysBack(back),
    distance: 1_000 * (back + 1),
    duration: 600
  }));
  // The first and last moments of the thirty days.
  sessions.push({ activityId: "early", sportType: 100, startTime: daysBack(29, 0), distance: 100, duration: 60 });
  sessions.push({ activityId: "late", sportType: 100, startTime: new Date(2026, 11, 10, 23, 59).getTime() / 1000, distance: 100, duration: 60 });
  const day = build({ activities: sessions }).training[0];
  const run = (days) => day.periods.find((entry) => entry.sport === "run" && entry.days === days);
  assert.equal(run(30).count, 6);
  assert.deepEqual(
    heights(run(30).columns.distance),
    scaled(columnsOf(30, { 29: 1_100, 23: 7_000, 22: 8_000, 0: 30_100 }))
  );
  assert.deepEqual(heights(run(30).columns.sessions), scaled(columnsOf(30, { 29: 2, 23: 1, 22: 1, 0: 2 })));
  // Seven days: today and six back, the first column six back; seven back is outside.
  assert.equal(run(7).count, 3);
  assert.equal(run(7).distance, "8.10 km");
  assert.equal(run(7).columns, undefined);
  assert.equal(run(365).count, 9);
  // Today and six days back are the newest week; seven back the one before; 29 and 30 back share
  // one. 363 and 364 days back are the oldest column, its eight days; 365 back is outside.
  assert.deepEqual(
    heights(run(365).columns.distance),
    scaled(columnsOf(52, { 51: 8_100, 50: 8_000, 47: 30_100 + 31_000, 0: 364_000 + 365_000 }))
  );
  assert.deepEqual(heights(run(365).columns.sessions), scaled(columnsOf(52, { 51: 3, 50: 1, 47: 3, 0: 2 })));
  // Next to the oldest column's 729 km, the newest week's 8.1 km is still drawn.
  assert.equal(heights(run(365).columns.distance)[51], 1);
  assert.match(run(365).dates, /^Dec 2025\s?[–-]\s?Dec 2026$/);
}

// --- Running fitness: every ability COROS scores, a score with no abilities, abilities with no
// score.
{
  const ltspZonesDefault = [420, 370, 330, 305, 290, 265, 200].map((pace, index) => ({ index, pace }));
  const fitness = (racePredictor) =>
    build({
      snapshot: { ...snapshot, dashboard: { ...snapshot.dashboard, ltspZonesDefault, racePredictor } }
    }).runningFitness;
  const all = fitness(
    {
      staminaLevel: 99.4,
      aerobicEnduranceScore: 100,
      lactateThresholdCapacityScore: 0,
      anaerobicEnduranceScore: 41,
      anaerobicCapacityScore: 39,
      runScoreList: []
    }
  );
  assert.deepEqual(all.abilities.map((ability) => ability.name), ["Endurance", "Threshold", "Speed", "Sprint"]);
  // A 0 is a score COROS gave, at the bottom of the first level; a fraction is written as Personal writes it.
  assert.equal(all.abilities[1].score, 0);
  assert.equal(all.scoreText, "99.4");
  const scoreOnly = fitness({ staminaLevel: 64, runScoreList: [] });
  assert.deepEqual([scoreOnly.score, scoreOnly.abilities], [64, []]);
  const abilitiesOnly = fitness({ aerobicEnduranceScore: 70, anaerobicCapacityScore: 52, runScoreList: [] });
  assert.equal(abilitiesOnly.score, undefined);
  assert.deepEqual(abilitiesOnly.abilities.map((ability) => ability.name), ["Endurance", "Sprint"]);
}

// --- Running engine: one reading, a fall, no profile, COROS's days from analytics alone, days not
// read, and a long history of small steps.
{
  const engines = (days, overrides = {}) =>
    build({ snapshot: { ...snapshot, dailyMetrics: { dayList: days, weekList: [] } }, ...overrides }).runningEngine;
  // One reading: no step to it, one plateau, held since.
  const [single] = engines([{ happenDay: "20261120", vo2max: 51 }]);
  assert.equal(single.lastStep, undefined);
  assert.equal(single.trend.plateaus.length, 1);
  assert.deepEqual([single.trend.delta, single.trend.direction], ["0", 0]);
  assert.equal(single.trend.plateaus[0].strength, 1);
  assert.equal(single.trend.plateaus[0].share, 1);
  // A fall: a step down, said as one.
  const [fall] = engines([
    { happenDay: "20261001", vo2max: 50 },
    { happenDay: "20261120", vo2max: 48 }
  ]);
  assert.deepEqual([fall.trend.delta, fall.trend.direction], ["-2", -1]);
  assert.match(fall.lastStep, /^-2 · \d+d ago$/);
  // No profile: still rated, on the table's own edges.
  assert.ok(fall.level >= 1 && fall.level <= 5);
  assert.ok(fall.position >= 0 && fall.position <= 1);
  assert.ok(fall.levelName.length > 0);
  // The same VO2 max reads lower for a younger athlete than an older one.
  const young = engines([{ happenDay: "20261120", vo2max: 48 }], { athlete: { birthday: 20000101, sex: 1 } })[0];
  const older = engines([{ happenDay: "20261120", vo2max: 48 }], { athlete: { birthday: 19600101, sex: 1 } })[0];
  assert.ok(young.position < older.position);
  // From analytics alone.
  const fromAnalytics = build({
    snapshot: { ...snapshot, analytics: { dayList: [{ happenDay: "20261120", vo2max: 47 }] } }
  }).runningEngine;
  assert.equal(fromAnalytics[0].value, 47);
  // COROS's days not read: not "none yet", nothing at all.
  assert.equal(build().runningEngine, undefined);
  // Read, with no VO2 max in them: none yet.
  assert.deepEqual(engines([{ happenDay: "20261120", trainingLoad: 80 }]), []);
  // Two years of small steps: every plateau there, their shares the whole.
  const history = Array.from({ length: 104 }, (_, week) => {
    const date = new Date(2024, 11, 14 + week * 7);
    const key = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
    return { happenDay: key, vo2max: 47 + (week % 2) };
  });
  const [long] = engines(history);
  assert.equal(long.trend.plateaus.length, 104);
  assert.ok(Math.abs(long.trend.plateaus.reduce((sum, plateau) => sum + plateau.share, 0) - 1) < 0.01);
}

// --- A clock change inside a stretch: the days are still whole days (New York, spring forward on
// 8 March 2026), and the week of days handed over has no day twice or missing.
{
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.notEqual(new Date(2026, 0, 15).getTimezoneOffset(), new Date(2026, 6, 15).getTimezoneOffset());
    const local = (month, day, hour, minute = 0) => new Date(2026, month, day, hour, minute).getTime() / 1000;
    const sessions = [
      { activityId: "d1", sportType: 100, startTime: local(2, 8, 23, 30), distance: 8_000, duration: 2_400 },
      // The first day of the thirty, just after midnight, and the day before it.
      { activityId: "d2", sportType: 100, startTime: local(1, 8, 0, 30), distance: 6_000, duration: 1_800 },
      { activityId: "d3", sportType: 100, startTime: local(1, 7, 23, 30), distance: 4_000, duration: 1_200 }
    ];
    const { training } = build({ now: new Date(2026, 2, 9, 8), activities: sessions });
    assert.deepEqual(
      training.map((entry) => entry.day),
      ["20260309", "20260310", "20260311", "20260312", "20260313", "20260314", "20260315"]
    );
    const run = (entry) => entry.periods.find((p) => p.sport === "run" && p.days === 30);
    assert.equal(run(training[0]).count, 2);
    assert.match(run(training[0]).dates, /^Feb 8\s?[–-]\s?Mar 9$/);
    assert.deepEqual(heights(run(training[0]).columns.distance), scaled(columnsOf(30, { 0: 6_000, 28: 8_000 })));
    // The next day the first of them has left.
    assert.equal(run(training[1]).count, 1);
    assert.deepEqual(heights(run(training[1]).columns.distance), scaled(columnsOf(30, { 27: 8_000 })));
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
}

// --- The polyline a route is handed in: Google's own example, both ways; a string cut short
// gives the points it holds, never half a point.
{
  const google = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]];
  assert.equal(encodeRoute(google), "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.deepEqual(decodeRoute("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), google);
  assert.deepEqual(decodeRoute("_p~iF~ps|U_ulL"), [[38.5, -120.2]]);
}

// --- Strength: a session's muscles and movements, a stretch's muscles and the most worked, none
// for another sport, nothing before the sessions are read.
{
  const at = (month, day, hour = 7) => new Date(2026, month, day, hour).getTime() / 1000;
  const activities = [
    { activityId: "h1", sportType: 100, startTime: at(11, 10), distance: 5_000, duration: 1_500 },
    { activityId: "s1", sportType: 402, startTime: at(11, 9, 18), duration: 2_700, trainingLoad: 60 }
  ];
  const windows = [];
  const units = [];
  const exercise = (index) => ({
    name: `Lift ${index}`,
    ...(index === 0 ? { label: "Warm-up 40 kg" } : {}),
    sets: "3 sets · 30 reps",
    top: "60 kg × 10"
  });
  const ranked = (index) => ({ name: `Muscle ${index}`, sets: `${12 - index} sets`, level: 5 });
  // More than a widget is handed: the session's first eight movements, the stretch's six most worked.
  const strength = {
    session: (id, unitSystem) => {
      units.push(unitSystem);
      return id === "s1"
        ? {
            muscles: { chest: 5, triceps: 3 },
            regions: [{ region: "upper", name: "Upper", sets: 9, share: "100%" }],
            exercises: Array.from({ length: 10 }, (_, index) => exercise(index))
          }
        : undefined;
    },
    window: (from, to, days) => {
      windows.push([from, to, days]);
      return { muscles: { chest: 4 }, worked: Array.from({ length: 9 }, (_, index) => ranked(index)) };
    }
  };
  // Time in zones recorded for both: the run's alone is handed over, the strength session's sets by
  // region standing in its place, read or not.
  const summaries = new Map(["h1", "s1"].map((id) => [id, { zoneSeconds: [60, 120, 300, 0, 0, 0] }]));
  const out = build({ activities, strength, summaries });
  assert.deepEqual(out.lastSessions.run.zones.map((zone) => zone.seconds), [60, 120, 300, 0, 0, 0]);
  assert.equal(out.lastSessions.run.regions, undefined);
  assert.equal(out.lastSessions.strength.zones, undefined);
  assert.deepEqual(out.lastSessions.strength.regions, [{ region: "upper", name: "Upper", sets: 9, share: "100%" }]);
  const waiting = build({ activities, summaries }).lastSessions.strength;
  assert.equal(waiting.zones, undefined);
  assert.equal(waiting.regions, undefined);
  const period = (sport, days, day = 0) => out.training[day].periods.find((p) => p.sport === sport && p.days === days);
  // Its session's, worded in the unit chosen; the newest of any sport is the run, which has none.
  assert.deepEqual(out.lastSessions.strength.muscles, { chest: 5, triceps: 3 });
  assert.deepEqual(out.lastSessions.strength.exercises, Array.from({ length: 8 }, (_, index) => exercise(index)));
  assert.ok(units.length > 0 && units.every((unit) => unit === "metric"));
  assert.equal(out.lastSession.id, "h1");
  assert.equal(out.lastSession.muscles, undefined);
  assert.equal(out.lastSession.exercises, undefined);
  // Each stretch's from its own days, today's midnight to the next; Strength's alone.
  assert.deepEqual(period("strength", 7).muscles, { chest: 4 });
  assert.deepEqual(period("strength", 30).worked, Array.from({ length: 6 }, (_, index) => ranked(index)));
  for (const sport of ["all", "run", "bike", "swim"]) {
    assert.equal(period(sport, 30).muscles, undefined, sport);
    assert.equal(period(sport, 30).worked, undefined, sport);
  }
  assert.ok(
    windows.some(
      ([from, to, days]) =>
        days === 7 && from === new Date(2026, 11, 4).getTime() && to === new Date(2026, 11, 11).getTime()
    )
  );
  // A session read with nothing to say, and a stretch with no muscle worked, hand nothing.
  const quiet = build({ activities, strength: { session: () => ({ exercises: [] }), window: () => ({ worked: [] }) } });
  assert.deepEqual(Object.keys(quiet.lastSessions.strength).filter((key) => key === "muscles" || key === "exercises"), []);
  assert.equal(quiet.training[0].periods.find((p) => p.sport === "strength" && p.days === 30).worked, undefined);
  // Nothing read yet: no muscles.
  const unread = build({ activities });
  assert.equal(unread.lastSessions.strength.muscles, undefined);
  assert.equal(unread.training[0].periods.find((p) => p.sport === "strength" && p.days === 7).muscles, undefined);
}

// --- The strength reader itself (macWidgetStrength.ts), on a session as the Strength screen holds
// it: the exercise table's words, the muscles ranked by sets with the panel's rounding.
{
  const { macWidgetStrength } = await import(
    `${pathToFileURL(path.join(repoRoot, "src", "widget", "macWidgetStrength.ts")).href}?cacheBust=${Date.now()}`
  );
  const set = (reps, weightKg, extra = {}) => ({ reps, weightKg, workSec: 40, restSec: 90, calories: 5, ...extra });
  const startTime = new Date(2026, 11, 9, 18).getTime() / 1000;
  const reader = macWidgetStrength([
    {
      activityId: "s1",
      source: "hevy",
      sportType: 402,
      startTime,
      duration: 3_600,
      detail: {
        summary: {},
        exercises: [
          {
            nameKey: "Bench Press",
            primaryMuscleGroup: "chest",
            secondaryMuscleGroups: ["triceps", "shoulders"],
            sets: 3,
            totalReps: 24,
            entries: [set(8, 60), set(8, 62.5), set(8, 60)]
          },
          { nameKey: "Push-up", primaryMuscleGroup: "chest", sets: 2, totalReps: 30, entries: [set(15, 0), set(15, 0)] },
          {
            nameKey: "Plank",
            primaryMuscleGroup: "abdominals",
            sets: 2,
            totalReps: 0,
            entries: [set(0, 0, { workSec: 60, timed: true }), set(0, 0, { workSec: 45, timed: true })]
          }
        ]
      }
    }
  ]);
  const session = reader.session("s1", "metric");
  assert.deepEqual(session.exercises, [
    { name: "Bench Press", sets: "3 sets · 24 reps", top: "62.5 kg × 8" },
    { name: "Push-up", sets: "2 sets · 30 reps", top: "Bodyweight" },
    { name: "Plank", sets: "2 sets · 1:45", top: "Bodyweight" }
  ]);
  assert.equal(reader.session("s1", "imperial").exercises[0].top, "137.8 lb × 8");
  assert.equal(session.muscles.chest, 5);
  // The same sets by region: chest, shoulders and triceps against the plank's abs, no leg worked.
  assert.deepEqual(
    session.regions.map(({ region, name, share }) => [region, name, share]),
    [
      ["upper", "Upper", "71%"],
      ["core", "Core", "29%"]
    ]
  );
  // Upper body, lower body, core, in that order, in whole percents that add up to 100.
  const sets = (nameKey, primaryMuscleGroup, count) => ({
    nameKey,
    primaryMuscleGroup,
    sets: count,
    totalReps: count * 10,
    entries: Array.from({ length: count }, () => set(10, 40))
  });
  const oneSession = (exercises) =>
    macWidgetStrength([
      { activityId: "r1", source: "hevy", sportType: 402, startTime, duration: 3_600, detail: { summary: {}, exercises } }
    ]).session("r1", "metric");
  const thirds = oneSession([sets("Crunch", "abdominals", 2), sets("Leg Extension", "quadriceps", 2), sets("Bicep Curl", "biceps", 2)]);
  assert.deepEqual(thirds.regions.map(({ region }) => region), ["upper", "lower", "core"]);
  assert.equal(thirds.regions.reduce((sum, { share }) => sum + Number.parseInt(share, 10), 0), 100);
  // Full Body alone names no muscle: the figure is lit faintly all over, and no region is claimed.
  const fullBody = oneSession([{ ...sets("Full Body", undefined, 3), corosKey: "S4208" }]);
  assert.equal(fullBody.regions, undefined);
  assert.equal(reader.session("s2", "metric"), undefined);
  const stretch = reader.window(new Date(2026, 11, 4).getTime(), new Date(2026, 11, 11).getTime(), 7);
  assert.deepEqual(
    stretch.worked.map(({ name, sets, level }) => [name, sets, level]),
    [
      // A helper muscle counts part of a set, as the muscle panel says it.
      ["Chest", "3.6 sets", 5],
      ["Abs", "2 sets", 3],
      ["Shoulders", "0.7 sets", 1],
      ["Triceps", "0.7 sets", 1]
    ]
  );
  assert.deepEqual(stretch.muscles, { chest: 5, abs: 3, shoulders: 1, triceps: 1 });
  // A stretch the session is not in.
  assert.equal(reader.window(new Date(2026, 11, 10).getTime(), new Date(2026, 11, 11).getTime(), 7), undefined);
}

// --- A heavy account: six years of sessions most days, a fortnight of long structured plans, two
// years of VO2 max and every muscle worked. Well under what main
// writes, every period's columns whole.
{
  const sports = [100, 100, 100, 102, 200, 201, 300, 402, 104];
  const activities = [];
  for (let back = 0; back < 6 * 365; back += 1) {
    for (let index = 0; index < (back % 3 === 0 ? 2 : 1); index += 1) {
      const sportType = sports[(back + index) % sports.length];
      activities.push({
        activityId: `h${back}-${index}`,
        name: `Session ${back}`,
        sportType,
        startTime: new Date(2026, 11, 10 - back, 6 + index * 10).getTime() / 1000,
        distance: sportType === 402 ? 0 : 5_000 + (back % 17) * 700,
        duration: 1_800 + (back % 11) * 300,
        elevationGain: back % 5 === 0 ? 120 : 0,
        trainingLoad: 40 + (back % 9) * 12,
        avgHr: 140,
        maxHr: 170
      });
    }
  }
  const step = (index) => ({ name: `Step ${index}`, targetLabel: `${index % 5 + 1} km`, corosExerciseType: 2 });
  const upcomingWorkouts = Array.from({ length: 28 }, (_, index) => {
    // From tomorrow: today's two runs would answer today's plans.
    const date = new Date(2026, 11, 11 + Math.floor(index / 2));
    const key = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
    return {
      happenDay: key,
      name: `Plan ${index}`,
      sportType: 1,
      volume: "12 km",
      distanceMeters: 12_000,
      durationSeconds: 3_600,
      trainingLoad: 120,
      exercises: Array.from({ length: 40 }, (_, at) => step(at))
    };
  });
  const dayList = Array.from({ length: 730 }, (_, back) => {
    const date = new Date(2026, 11, 10 - back);
    const key = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
    return { happenDay: key, trainingLoad: 100, ati: 180, cti: 170, vo2max: 45 + Math.floor(back / 14) % 4 };
  }).reverse();
  const everyMuscle = Object.fromEntries(
    ["neck", "traps", "shoulders", "chest", "lats", "biceps", "triceps", "forearms", "abs", "obliques", "lowerBack",
      "glutes", "quads", "hamstrings", "adductors", "abductors", "calves"].map((muscle, index) => [muscle, (index % 5) + 1])
  );
  const out = build({
    activities,
    upcomingWorkouts,
    snapshot: { ...snapshot, dailyMetrics: { dayList, weekList: [] } },
    strength: {
      session: () => ({
        muscles: everyMuscle,
        regions: ["upper", "lower", "core"].map((region) => ({ region, name: "Unterkörper", sets: 12.25, share: "33%" })),
        exercises: Array.from({ length: 12 }, (_, index) => ({
          name: `Barbell Bulgarian Split Squat ${index}`,
          label: "Warm-up to a top set",
          sets: "5 sets · 50 reps",
          top: "102.5 kg × 10"
        }))
      }),
      window: () => ({
        muscles: everyMuscle,
        worked: Object.keys(everyMuscle).map(() => ({ name: "Hamstrings", sets: "38 sets", level: 5 }))
      })
    }
  });
  const bytes = Buffer.byteLength(JSON.stringify({ ...out, updatedAt: Date.now() }));
  assert.ok(bytes < MAC_WIDGET_MAX_BYTES / 2, `a heavy account's snapshot is ${bytes} bytes`);
  console.log(`  a heavy account's snapshot: ${bytes} bytes`);
  for (const day of out.training) {
    assert.equal(day.periods.length, 15);
    // A week has no columns.
    for (const entry of day.periods.filter((p) => p.days === 7)) assert.equal(entry.columns, undefined);
    for (const entry of day.periods.filter((p) => p.sport !== "all" && p.days !== 7)) {
      // A stretch with a session has its time and sessions at least; one with none, no columns.
      assert.equal(Boolean(entry.columns.time && entry.columns.sessions), entry.count > 0, `${entry.sport} ${entry.days}`);
      for (const text of Object.values(entry.columns)) {
        assert.match(text, /^[0-9a-z]+$/);
        assert.equal(text.length, entry.days === 365 ? 52 : entry.days);
        assert.equal(Math.max(...heights(text)), 35);
      }
    }
  }
  assert.deepEqual(Object.keys(out.lastSessions).sort(), ["bike", "run", "strength", "swim"]);
  assert.equal(out.runningEngine.length, MAC_WIDGET_DAYS);
  // A plan of forty steps is drawn as forty, named in words, with no legend.
  const lead = out.comingUp[1].today.find((session) => session.steps);
  assert.equal(lead.steps.length, 40);
  assert.equal(lead.legend, undefined);
}

// --- The widgets' "Edit Widget" words: the Swift literals are the English messages that key the
// extension's Localizable.strings (scripts/mac-widget-strings.mjs), each text one message only,
// and every language says each of them.
{
  const fs = await import("node:fs");
  const { INTENT_MESSAGES } = await import(
    `${pathToFileURL(path.join(repoRoot, "scripts", "mac-widget-strings.mjs")).href}?cacheBust=${Date.now()}`
  );
  const messages = async (locale) =>
    (
      await import(
        `${pathToFileURL(path.join(repoRoot, "src", "i18n", "messages", locale, "index.ts")).href}?cacheBust=${Date.now()}`
      )
    ).default;
  const english = await messages("en");
  const swift = fs.readFileSync(path.join(repoRoot, "native", "macos-widget", "Widget", "WidgetSettings.swift"), "utf8");
  const code = swift.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  const literals = [...code.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]);
  const words = INTENT_MESSAGES.map((key) => english[key]);
  assert.ok(words.every((word) => typeof word === "string" && word.length > 0));
  assert.equal(new Set(words).size, words.length);
  assert.deepEqual([...new Set(literals)].sort(), [...words].sort());
  for (const locale of fs.readdirSync(path.join(repoRoot, "src", "i18n", "messages"))) {
    const said = await messages(locale);
    for (const key of INTENT_MESSAGES) assert.ok(said[key], `${locale} ${key}`);
  }
}

// --- The widget's English fallback names every label the app hands it (Snapshot.swift).
{
  const fs = await import("node:fs");
  const swift = fs.readFileSync(path.join(repoRoot, "native", "macos-widget", "Widget", "Snapshot.swift"), "utf8");
  const open = swift.indexOf("= [", swift.indexOf("static let englishWords"));
  const block = swift.slice(open, open + swift.slice(open).search(/\n\s*\]/));
  const names = [...block.matchAll(/^\s*"(\w+)":/gm)].map((match) => match[1]).sort();
  assert.deepEqual(names, Object.keys(build().labels).sort());
}

console.log("mac widget snapshot tests passed");
