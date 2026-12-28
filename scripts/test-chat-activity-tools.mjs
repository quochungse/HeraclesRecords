import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) =>
  pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;

const {
  formatActivityDetailForChat,
  buildActivityVisualPreview,
  buildActivityHrTrendPreview,
  formatActivityListForChat,
  formatActivityListLine,
  formatActivitySpan,
  parseActivityListWindow,
  parseActivityDetailSections,
  parseActivityWindow,
  parseActivityLengthFilter,
  formatActivityWindowForChat,
  activitySportFamily,
  formatRunComparisonForChat,
  parseComparedIds,
  repeatInWords,
  DEFAULT_ACTIVITY_DETAIL_SECTIONS
} = await import(`${distUrl("chatActivityTools.js")}?cacheBust=${Date.now()}`);
const {
  parseActivityDetail,
  downsampleActivitySeries,
  formatActivitySeriesForChat,
  parseScheduledExercises,
  formatScheduledExercisesForChat
} = await import(`${distUrl("trainingHubService.js")}?cacheBust=${Date.now()}`);

const trailDetailFixture = {
  labelId: "act-trail-1",
  summary: {
    name: "Track Intervals",
    sportType: 101,
    totalTime: 3600000,
    distance: 10000000,
    avgHr: 160,
    maxHr: 182
  },
  lapList: [
    {
      distance: 400000,
      totalTime: 90000,
      avgHr: 170,
      maxHr: 182,
      avgPace: 225000
    },
    {
      distance: 400000,
      totalTime: 92000,
      avgHr: 168,
      maxHr: 180,
      avgPace: 230000
    }
  ],
  graphList: [
    {
      heartRateList: [120, 130, 140, 150, 160],
      distanceList: [0, 1000, 2000, 3000, 4000],
      avgPaceList: [240000, 235000, 230000, 228000, 225000]
    }
  ]
};

const detail = parseActivityDetail(trailDetailFixture);
assert.equal(detail.laps.length, 2);
assert.ok(detail.series && detail.series.length > 0);

const formatted = formatActivityDetailForChat(detail, false);
assert.match(formatted, /Laps:/);
assert.match(formatted, /4\.00 km/);
assert.match(formatted, /170/);

const withSeries = formatActivityDetailForChat(detail, true);
assert.match(withSeries, /Time series/);

// Duration and pace are activity time; the elapsed clock gets a line only when
// the pauses were real. The numbers are a real road run's: 10.2 km, 4 190 s
// running, 7 102 s start to finish.
const pausedFormatted = formatActivityDetailForChat(
  parseActivityDetail({ summary: { sportType: 100, totalTime: 710202, workoutTime: 419028, distance: 1020014 } }),
  false
);
assert.match(pausedFormatted, /Duration: 1:09:50/);
assert.match(pausedFormatted, /Elapsed \(pauses included\): 1:58:22/);
assert.match(pausedFormatted, /Avg pace: 6:51\/km/);
assert.doesNotMatch(
  formatActivityDetailForChat(
    parseActivityDetail({ summary: { sportType: 100, totalTime: 514870, workoutTime: 514860, distance: 1221694 } }),
    false
  ),
  /Elapsed/,
  "a second of rounding is not a pause"
);

const imperialFormatted = formatActivityDetailForChat(detail, true, "imperial");
assert.match(imperialFormatted, /62\.1 mi/);
assert.match(imperialFormatted, /Avg pace: 9:39\/mi/);
assert.match(imperialFormatted, /2\.49 mi/);

const bikeDetail = {
  activityId: "bike-1",
  name: "Ten mile ride",
  sportType: 200,
  sportName: "Bike",
  distance: 16_093.44,
  duration: 3_600,
  laps: [{ index: 1, distance: 16_093.44, duration: 3_600, pace: 223.694 }],
  series: [
    { distance: 8_046.72, pace: 223.694 },
    { distance: 16_093.44, pace: 223.694 }
  ],
  raw: {}
};
const imperialBike = formatActivityDetailForChat(bikeDetail, true, "imperial");
assert.match(imperialBike, /Avg speed: 10\.0 mph/);
assert.match(imperialBike, /Max HR \| Speed/);
assert.match(imperialBike, /Distance \| HR \| Speed \| Power/);
assert.match(imperialBike, /10\.0 mph/);
assert.match(
  formatActivitySeriesForChat(bikeDetail.series, "metric", "speed"),
  /16\.1 km\/h/
);

const imperialSwim = formatActivityDetailForChat({
  activityId: "swim-1",
  name: "Pool",
  sportType: 300,
  distance: 100,
  duration: 120,
  laps: [{ index: 1, distance: 100, duration: 120 }],
  raw: {}
}, false, "imperial");
assert.match(imperialSwim, /Distance: 109 yd/);
assert.match(imperialSwim, /1 \| 109 yd/);

const downsampled = downsampleActivitySeries(detail.series ?? [], 3);
assert.ok(downsampled.length <= 3);

// Shaped like the live API: reps are targetType 3, and the load lives in the
// step's intensity in grams. Both were read wrongly here — reps from targetType
// 1 (Open, which carries no value) and the weight from targetType 6, a bare
// training-load integer — so a real strength plan reached the coach with no
// reps and an 80000 kg squat.
const exercises = parseScheduledExercises({
  exercises: [
    {
      name: "Back Squat",
      sets: 4,
      targetType: 3,
      targetValue: 8,
      intensityType: 1,
      intensityCustom: 0,
      intensityValue: 80_000,
      intensityDisplayUnit: 6
    },
    {
      name: "Farmer's Carry",
      sets: 1,
      targetType: 2,
      targetValue: 120,
      intensityType: 1,
      intensityCustom: 0,
      intensityValue: 24_000,
      intensityDisplayUnit: 6
    }
  ]
});
assert.equal(exercises.length, 2);
assert.equal(exercises[0].reps, 8);
assert.equal(exercises[0].weight, 80);
assert.equal(exercises[1].weight, 24);
assert.equal(
  formatScheduledExercisesForChat(exercises),
  "Back Squat · 4 sets · 8 reps · 80.0 kg; Farmer's Carry · 2:00 · 24.0 kg"
);

const visualPreview = buildActivityVisualPreview(detail, "req-1");
assert.ok(visualPreview);
assert.ok(visualPreview.sections.hr);
assert.equal(visualPreview.sections.hr?.chartKind, "series");
assert.ok(visualPreview.sections.laps && visualPreview.sections.laps.length > 0);
assert.equal(visualPreview.previewId, `${detail.activityId}:req-1`);
assert.equal(visualPreview.sportType, 101);

const bikePreview = buildActivityVisualPreview(bikeDetail, "req-bike");
assert.equal(bikePreview?.sportType, 200);
assert.ok(bikePreview?.sections.pace);

const legacyPreview = buildActivityHrTrendPreview(detail, "req-legacy");
assert.ok(legacyPreview);
assert.equal(legacyPreview.chartKind, "series");

const lapsOnlyFixture = {
  labelId: "act-laps-1",
  summary: {
    name: "Easy Run",
    sportType: 102,
    totalTime: 1800000,
    distance: 5000000,
    avgHr: 145,
    maxHr: 158
  },
  lapList: [
    { distance: 1000000, totalTime: 360000, avgHr: 140, maxHr: 150 },
    { distance: 1000000, totalTime: 350000, avgHr: 146, maxHr: 155 },
    { distance: 1000000, totalTime: 345000, avgHr: 150, maxHr: 158 }
  ]
};
const lapsDetail = parseActivityDetail(lapsOnlyFixture);
const lapsPreview = buildActivityVisualPreview(lapsDetail, "req-2");
assert.ok(lapsPreview);
assert.equal(lapsPreview.sections.hr?.chartKind, "laps");
assert.equal(lapsPreview.sections.laps?.length, 3);

const noHrFixture = {
  labelId: "act-nohr-1",
  summary: { name: "Walk", sportType: 102, totalTime: 900000, distance: 1000000 },
  lapList: [{ distance: 500000, totalTime: 450000 }]
};
const noHrDetail = parseActivityDetail(noHrFixture);
const noHrPreview = buildActivityVisualPreview(noHrDetail, "req-3");
assert.ok(noHrPreview);
assert.equal(noHrPreview.sections.hr, undefined);
assert.equal(noHrPreview.sections.laps?.length, 1);

assert.equal(
  buildActivityVisualPreview(
    parseActivityDetail({
      labelId: "act-empty-1",
      summary: { name: "Empty", sportType: 102 }
    }),
    "req-4"
  ),
  null
);

// --- Dynamics, zones, effect and weather in the chat rendering ---
const dynamicsChatFixture = {
  labelId: "act-dyn-1",
  summary: {
    name: "Easy 9 km",
    sportType: 100,
    totalTime: 457125,
    distance: 1041026,
    avgHr: 152,
    maxHr: 160,
    adjustedPace: 430,
    avgCadence: 163,
    maxCadence: 170,
    avgStepLen: 84,
    avgGroundTime: 0,
    avgVertVibration: 0,
    avgVertRatio: 0,
    avgPower: 160,
    maxPower: 201,
    aerobicEffect: 3.8,
    anaerobicEffect: 0.2,
    currentVo2Max: 47
  },
  weather: { temperature: 304, bodyFeelTemp: 317, humidity: 610 },
  // As COROS sent them for a run on 2026-12-17: two minutes a second after the
  // stop (0 a gap), the shoes linked to it, the watch.
  recoveryHr: {
    stopTimestamp: 1797510209,
    hrList: [164, 164, 163, 0, 0, ...Array.from({ length: 54 }, () => 150), 146, ...Array.from({ length: 59 }, () => 141), 139]
  },
  usedGearList: [{ brandName: "Adidas Evo SL", gearId: "482209312102875136", gearName: "Adidas Evo SL", type: 1 }],
  deviceList: [{ name: "COROS PACE 4 C831DC", type: 41, vendorId: 0, version: "" }],
  zoneList: [
    {
      type: 126,
      zoneItemList: [
        { leftScope: 133, rightScope: 154, second: 66, percent: 1, zoneIndex: 0 },
        { leftScope: 133, rightScope: 154, second: 2871, percent: 63, zoneIndex: 1 },
        { leftScope: 155, rightScope: 168, second: 1634, percent: 36, zoneIndex: 2 },
        { leftScope: 169, rightScope: 173, second: 0, percent: 0, zoneIndex: 3 }
      ]
    }
  ],
  graphList: [
    { key: "groundTime", graphItem: { avg: 303 } },
    { key: "verticalVibration", graphItem: { avg: 85 } },
    { key: "verticalStrideRatio", graphItem: { avg: 100 } }
  ],
  lapList: [
    {
      type: 10,
      lapItemList: [
        {
          distance: 100000,
          time: 42267,
          avgHr: 139,
          maxHr: 151,
          avgPace: 422.68,
          avgCadence: 163,
          avgStrideLength: 87,
          strideRatio: 97,
          groundTime: 285,
          avgPower: 167
        }
      ]
    }
  ]
};

const dynamicsText = formatActivityDetailForChat(
  parseActivityDetail(dynamicsChatFixture),
  false,
  "metric"
);

// The card carries the session's time in each heart-rate zone, as COROS
// scored it, and the model to name the bands by: the activity's own, or the
// account's where the activity says 0.
{
  const scored = parseActivityDetail(dynamicsChatFixture);
  const card = buildActivityVisualPreview(scored, "req-zones", 2);
  assert.deepEqual(
    card?.sections.zones?.buckets.map((bucket) => bucket.seconds),
    scored.hrZones.map((zone) => zone.seconds),
    "every bucket, reached or not"
  );
  assert.equal(card?.sections.zones?.zoneType, scored.hrZoneType || 2);
  assert.equal(
    buildActivityVisualPreview({ ...scored, hrZoneType: 1 }, "req-own", 2)?.sections.zones?.zoneType,
    1,
    "the activity's own model first"
  );
  assert.equal(
    buildActivityVisualPreview({ ...scored, hrZones: [] }, "req-none")?.sections.zones,
    undefined,
    "no zones without a score"
  );
  const { parseChatTranscriptJson } = await import(`${distUrl("chatHistoryStore.js")}?cacheBust=${Date.now()}`);
  const [stored] = parseChatTranscriptJson(JSON.stringify([{ kind: "activityVisual", preview: card }]));
  assert.deepEqual(stored.preview.sections.zones, card.sections.zones, "and it survives the store");
}

assert.match(dynamicsText, /Adjusted pace \(grade-adjusted\): 7:10\/km/);
assert.match(dynamicsText, /Running dynamics: cadence 163 spm \(max 170\)/);
assert.match(dynamicsText, /stride length 0\.84 m/);
assert.match(dynamicsText, /ground contact 303 ms/);
assert.match(dynamicsText, /vertical oscillation 8\.5 cm/);
assert.match(dynamicsText, /vertical ratio 10\.0%/);
assert.match(dynamicsText, /power 160 W \(max 201\)/);
assert.match(dynamicsText, /Training effect: aerobic 3\.8\/5 · anaerobic 0\.2\/5 · VO2max 47/);
assert.match(dynamicsText, /Conditions: 30\.4 °C · feels like 31\.7 °C · humidity 61%/);
assert.match(dynamicsText, /Heart rate after the stop: 164 bpm at the stop, 146 after 1 min \(−18\), 139 after 2 min \(−25\)/);
assert.match(dynamicsText, /Gear: Adidas Evo SL\nRecorded with: COROS PACE 4 C831DC/);
{
  const parsed = parseActivityDetail(dynamicsChatFixture);
  assert.equal(parsed.recoveryHr.stoppedAt, 1797510209000);
  assert.equal(parsed.recoveryHr.bpm.length, 120);
  assert.deepEqual(parsed.recoveryHr.bpm.slice(2, 6), [163, null, null, 150], "COROS's 0 is a gap");
  assert.deepEqual(parsed.gear, [{ name: "Adidas Evo SL", type: 1 }]);
  assert.deepEqual(parsed.devices, ["COROS PACE 4 C831DC"]);
}
assert.match(dynamicsText, /HR zones \(this activity\):/);
// COROS's numbering, as get_training_zones prints it: bucket 0 is Z1.
assert.match(dynamicsText, /- Z1 <133 bpm: 1:06 \(1%\)/);
assert.match(dynamicsText, /- Z2 133–154 bpm: 47:51 \(63%\)/);
assert.match(dynamicsText, /- Z3 155–168 bpm: 27:14 \(36%\)/);
assert.doesNotMatch(dynamicsText, /Below Z1/);
assert.doesNotMatch(dynamicsText, /- Z4/, "a zone with no time is not printed");
assert.match(
  dynamicsText,
  /Lap \| Distance \| Duration \| Avg HR \| Max HR \| Pace \| Cad \| Stride \(m\) \| GCT \(ms\) \| Vert ratio \(%\) \| Power \(W\)/
);
assert.match(dynamicsText, /1 \| 1\.00 km \| 7:03 \| 139 \| 151 \| 7:03\/km \| 163 \| 0\.87 \| 285 \| 9\.7 \| 167/);

// A gym session keeps the narrow table and gains no empty sections.
const gymText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-gym-1",
    summary: {
      name: "Strength",
      sportType: 402,
      totalTime: 382800,
      avgHr: 107,
      maxHr: 136,
      avgCadence: 0,
      avgPower: 0,
      aerobicEffect: 1.6
    },
    lapList: [{ type: 2, lapItemList: [{ time: 4712, avgHr: 104, maxHr: 136 }] }]
  }),
  false,
  "metric"
);

assert.doesNotMatch(gymText, /dynamics:/);
assert.doesNotMatch(gymText, /Conditions:/);
assert.doesNotMatch(gymText, /HR zones/);
assert.match(gymText, /Training effect: aerobic 1\.6\/5/);
// Its laps are sets and rests: no Distance or Pace column of dashes for the
// coach to read back as figures.
assert.match(gymText, /Lap \| Duration \| Avg HR \| Max HR\n/);
assert.match(gymText, /1 \| 0:47 \| 104 \| 136$/m, "a 47 s gym lap is not 1:18:32");
assert.doesNotMatch(gymText, /Pace|Distance|Speed/);

// A hike reads km/h, as Hiking does, never 19:40/km.
const hikeText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-hike-1",
    summary: { name: "Hike", sportType: 104, totalTime: 1080000, distance: 1200000 },
    lapList: [{ type: 2, lapItemList: [{ time: 120000, distance: 100000, avgHr: 120, maxHr: 130 }] }]
  }),
  false,
  "metric"
);
assert.match(hikeText, /Avg speed: 4\.0 km\/h/);
assert.match(hikeText, /Lap \| Distance \| Duration \| Avg HR \| Max HR \| Speed\n/);
assert.doesNotMatch(hikeText, /\/km\b/);

// A swim reads a pace per 100 m.
const swimText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-swim-1",
    summary: { name: "Pool", sportType: 300, totalTime: 180000, distance: 150000 },
    lapList: [{ type: 2, lapItemList: [{ time: 12000, distance: 10000, avgHr: 130, maxHr: 140 }] }]
  }),
  false,
  "metric"
);
assert.match(swimText, /Avg pace: 2:00 \/100m/);
assert.match(swimText, /1 \| 100 m \| 2:00 \| 130 \| 140 \| 2:00 \/100m/);

// Cycling labels cadence as rpm.
const bikeText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-bike-1",
    summary: {
      name: "Ride",
      sportType: 200,
      totalTime: 360000,
      distance: 3000000,
      avgCadence: 85,
      avgPower: 190
    }
  }),
  false,
  "metric"
);

assert.match(bikeText, /Cycling dynamics: cadence 85 rpm/);

// --- Local start time, with the hour and the weekday ---
//
// 2026-03-01T23:30Z is 2026-03-02 in UTC+7 and 2026-03-01 in UTC-5, so the
// expected date is built from the same local getters the formatter uses rather
// than hard-coded. What is asserted is that an hour is printed at all and that
// the date is the local one, which `toISOString().slice(0, 10)` got wrong.
const startEpoch = Date.UTC(2026, 2, 1, 23, 30) / 1000;
const startLocal = new Date(startEpoch * 1000);
const pad = (value) => String(value).padStart(2, "0");
const expectedStart =
  `${startLocal.getFullYear()}-${pad(startLocal.getMonth() + 1)}-` +
  `${pad(startLocal.getDate())} ${pad(startLocal.getHours())}:` +
  `${pad(startLocal.getMinutes())}`;

const startText = formatActivityDetailForChat(
  {
    activityId: "start-1",
    name: "Night run",
    sportType: 100,
    startTime: startEpoch,
    distance: 5000,
    duration: 1800,
    laps: [],
    hrZones: [],
    raw: {}
  },
  false,
  "metric"
);
assert.match(startText, new RegExp(`Start: ${expectedStart} \\((Mon|Sun)\\)`));

// --- Lap phase column, climb column and vertical oscillation column ---
const structuredText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-structured-1",
    summary: {
      name: "8x400",
      sportType: 100,
      totalTime: 300000,
      distance: 900000,
      ascent: 4500,
      descent: 4100
    },
    lapList: [
      {
        type: 10,
        lapItemList: [
          { mode: 4, distance: 100000, time: 50000, avgHr: 130, avgPace: 330, ascent: 1200, strideHeight: 84 },
          { mode: 2, distance: 100000, time: 20000, avgHr: 172, avgPace: 210, ascent: 300, strideHeight: 85 },
          { mode: 3, distance: 100000, time: 50000, avgHr: 142, avgPace: 330, ascent: 300, strideHeight: 86 },
          { mode: 5, distance: 100000, time: 50000, avgHr: 128, avgPace: 330, ascent: 300, strideHeight: 87 }
        ]
      }
    ]
  }),
  false,
  "metric"
);

assert.match(structuredText, /Elevation: \+45 m \/ -41 m/);
assert.match(structuredText, /Lap \| Phase \| Distance/);
assert.match(structuredText, /Climb \| VO \(cm\)/);
assert.match(structuredText, /1 \| warm-up \|/);
assert.match(structuredText, /2 \| work \|/);
assert.match(structuredText, /3 \| recovery \|/);
assert.match(structuredText, /4 \| cool-down \|/);
assert.match(structuredText, /Phase is the structured-workout role COROS recorded/);

// An unstructured run carries no modes, so neither column nor legend appears.
assert.doesNotMatch(dynamicsText, /\| Phase \|/);
assert.doesNotMatch(dynamicsText, /Phase is the structured-workout role/);

// --- Trend across the activity ---
//
// Ten laps of an easy run whose cadence falls and ground contact climbs. The
// laps are equal length, so the first and last thirds are directly comparable.
const driftFixture = {
  labelId: "act-drift-1",
  summary: {
    name: "Long run",
    sportType: 100,
    totalTime: 3600000,
    distance: 1800000
  },
  lapList: [
    {
      type: 10,
      lapItemList: Array.from({ length: 9 }, (_, index) => ({
        distance: 100000,
        time: 36000,
        avgHr: 140 + index * 2,
        avgPace: 360 + index * 3,
        avgCadence: 172 - index,
        avgStrideLength: 112 - index,
        groundTime: 240 + index * 3,
        strideHeight: 84 + index,
        strideRatio: 90 + index
      }))
    }
  ]
};
const driftText = formatActivityDetailForChat(
  parseActivityDetail(driftFixture),
  false,
  "metric"
);

assert.match(driftText, /Trend across the activity \(first third → last third, 9 laps\):/);
assert.match(driftText, /- HR: 142 → 154 bpm \(\+12\)/);
assert.match(driftText, /- cadence: 171 → 165 spm \(-6\)/);
assert.match(driftText, /- ground contact: 243 → 261 ms \(\+18\)/);
assert.match(driftText, /- vertical ratio: 9\.1 → 9\.7% \(\+0\.6\)/);
assert.match(driftText, /- pace: 6:03\/km → 6:21\/km \(\+18 s\/km\)/);

// A ride's speed and a swim's pace per 100 state their change too, so the
// coach reads it rather than working it out.
const asSport = (sportType) =>
  formatActivityDetailForChat(
    parseActivityDetail({ ...driftFixture, summary: { ...driftFixture.summary, sportType } }),
    false,
    "metric"
  );
assert.match(asSport(200), /- speed: 9\.9 km\/h → 9\.4 km\/h \(-0\.5 km\/h\)/);
assert.match(asSport(300), /- pace: 0:36 \/100m → 0:38 \/100m \(\+2 s\/100m\)/);

// A structured session compares its work reps to each other. Comparing the
// first third to the last third of every lap would put the warm-up against the
// cool-down and report every interval workout as a collapse.
const intervalTrendText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-interval-1",
    summary: { name: "Reps", sportType: 100, totalTime: 300000, distance: 900000 },
    lapList: [
      {
        type: 10,
        lapItemList: [
          { mode: 4, distance: 200000, time: 90000, avgHr: 120, avgPace: 450, avgCadence: 160 },
          ...Array.from({ length: 6 }, (_, index) => ({
            mode: 2,
            distance: 40000,
            time: 9000,
            avgHr: 170 + index,
            avgPace: 225,
            avgCadence: 184 - index
          })),
          { mode: 5, distance: 200000, time: 90000, avgHr: 118, avgPace: 450, avgCadence: 158 }
        ]
      }
    ]
  }),
  false,
  "metric"
);
assert.match(intervalTrendText, /first third → last third, 6 work laps/);
assert.match(intervalTrendText, /- cadence: 184 → 180 spm \(-4\)/);

// --- Elevation profile ---
const profileText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-hill-1",
    summary: { name: "Hills", sportType: 100, totalTime: 300000, distance: 800000 },
    frequencyList: Array.from({ length: 16 }, (_, index) => ({
      distance: index * 50000,
      altitude: 12000 + index * 800
    }))
  }),
  false,
  "metric"
);
assert.match(profileText, /Elevation profile \(range 120 m–240 m\):/);
assert.match(profileText, /- 0 km–0\.50 km: 120 → 128 m \(\+8\)/);
assert.match(profileText, /- 6\.50 km–7\.50 km: 232 → 240 m \(\+8\)/);

// A flat course says so in one line instead of eight rows of noise.
const flatText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-flat-1",
    summary: { name: "Track", sportType: 100, totalTime: 180000, distance: 500000 },
    frequencyList: Array.from({ length: 16 }, (_, index) => ({
      distance: index * 30000,
      altitude: 1200 + (index % 3)
    }))
  }),
  false,
  "metric"
);
assert.match(flatText, /Elevation profile: flat — the recorded altitude varies by less than 10 m/);

// --- Strength sets reach the coach ---
const strengthDetail = parseActivityDetail({
    labelId: "act-gym-3",
    summary: {
      name: "Lower body",
      sportType: 402,
      totalTime: 382800,
      avgHr: 112,
      sets: 4,
      totalReps: 42,
      totalWeight: 4200000,
      exercises: 2
    },
    lapList: [
      {
        type: 2,
        // Per exercise: one row per work set, plus the roll-up row COROS
        // marks with `sets`, whose `reps` is the exercise total.
        lapItemList: [
          { mode: 14, exerciseIndex: 0, exerciseNameKey: "T1041", time: 4000, reps: 10, weight: 60000 },
          { mode: 14, exerciseIndex: 0, exerciseNameKey: "T1041", time: 4000, reps: 8, weight: 70000 },
          { mode: 16, exerciseIndex: 0, exerciseNameKey: "T1041", time: 8000, sets: 2, reps: 18 },
          // The rest between exercises, a minute on the clock.
          { mode: 17, exerciseIndex: 0, exerciseNameKey: "S3618", time: 6000 },
          { mode: 14, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", time: 4000, reps: 12, weight: 20000 },
          { mode: 14, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", time: 4000, reps: 12, weight: 20000 },
          { mode: 16, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", time: 8000, sets: 2, reps: 24 }
        ]
      }
    ]
  });
const strengthText = formatActivityDetailForChat(strengthDetail, false, "metric");
assert.match(strengthText, /Strength: 2 exercises · 4 sets · 42 reps · 4,?200 kg total volume/);
assert.match(strengthText, /- T1041 — 2 sets — 18 reps: 60 kg x10, 70 kg x8/);
assert.match(
  strengthText,
  /- Bulgarian Split Squat — 2 sets — 24 reps: 20 kg x12, 20 kg x12/,
  "a custom exercise is named, a library code is printed as the code"
);

// The rest the watch gave after each set — the last one included, the pause
// before the next exercise — and the time the next exercise actually took to
// start where it ran well past that rest. Without them the coach judged rest
// from the plan alone. Stamps are hundredths of a second.
{
  const at = (seconds) => 500000 + seconds * 100;
  const restDetail = parseActivityDetail({
    labelId: "act-gym-rest",
    summary: { name: "Rests", sportType: 402, startTimestamp: at(0), totalTime: 60000, sets: 4, totalReps: 42, exercises: 2 },
    lapList: [{
      type: 2,
      lapItemList: [
        { mode: 14, exerciseIndex: 0, exerciseNameKey: "T1041", startTimestamp: at(0), time: 4000, reps: 10, weight: 60000 },
        { mode: 15, exerciseIndex: 0, exerciseNameKey: "T1041", startTimestamp: at(40), time: 9000 },
        { mode: 14, exerciseIndex: 0, exerciseNameKey: "T1041", startTimestamp: at(130), time: 4000, reps: 8, weight: 70000 },
        { mode: 15, exerciseIndex: 0, exerciseNameKey: "T1041", startTimestamp: at(170), time: 9000 },
        // Set up for the next movement: it starts at 400 s, 3:50 after the
        // last set, against the 1:30 the watch rested.
        { mode: 14, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", startTimestamp: at(400), time: 4000, reps: 12, weight: 20000 },
        { mode: 15, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", startTimestamp: at(440), time: 6000 },
        { mode: 14, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", startTimestamp: at(500), time: 4000, reps: 12, weight: 20000 },
        { mode: 15, exerciseIndex: 1, exerciseNameKey: "S9999", name: "Bulgarian Split Squat", startTimestamp: at(540), time: 7500 }
      ]
    }]
  });
  const restText = formatActivityDetailForChat(restDetail, false, "metric");
  assert.match(
    restText,
    /- T1041 — 2 sets — 18 reps: 60 kg x10, 70 kg x8 · rest 1:30 after each set · 3:50 before the next exercise\n/
  );
  assert.match(
    restText,
    /- Bulgarian Split Squat — 2 sets — 24 reps: 20 kg x12, 20 kg x12 · rest after each set 1:00, 1:15(\n|$)/,
    "rests that differ are listed set by set, and the last exercise has no next one"
  );
}

// The card lists the exercises in place of the laps, which are sets and rests
// with nothing to say which is which.
const strengthPreview = buildActivityVisualPreview(strengthDetail, "req-gym-3");
assert.equal(strengthPreview?.reading, "sets");
assert.equal(strengthPreview?.sections.laps, undefined);
assert.deepEqual(
  strengthPreview?.sections.strength?.exercises[0]?.setList,
  [
    { start: 0, seconds: 40, reps: 10, weightKg: 60 },
    { start: 40, seconds: 40, reps: 8, weightKg: 70 }
  ],
  "each exercise carries its sets, placed one after another where COROS stamped no time"
);
assert.equal(
  strengthPreview?.sections.strength?.exercises[1]?.setList?.[0]?.start,
  140,
  "and the rest between exercises takes its time on that clock, where the roll-up takes none"
);
assert.deepEqual(strengthPreview?.sections.strength?.exercises.map(({ setList: _sets, ...row }) => row), [
  { nameKey: "T1041", sets: 2, reps: 18, minWeightKg: 60, maxWeightKg: 70, volumeKg: 1160 },
  {
    nameKey: "S9999",
    rawName: "Bulgarian Split Squat",
    sets: 2,
    reps: 24,
    minWeightKg: 20,
    maxWeightKg: 20,
    volumeKg: 480
  }
]);

// --- A session recorded set by set, read by the mode COROS gives each item ---
// Hybrid Fitness carries its set's reps on the rest after it, which read by
// reps alone was a second set; a plank records no reps, and a minute of high
// knees counts them while being held for a time. Two exercises may share an
// index. Stamps are hundredths of a second, like the samples'.
const hybridStart = 178421631874;
const hybridDetail = parseActivityDetail({
  labelId: "act-hybrid-1",
  // COROS's `totalReps` counts the 74 the watch counted through the timed set,
  // which no row lists.
  summary: { name: "Core & Breath", sportType: 1200, totalTime: 60000, startTimestamp: hybridStart, totalReps: 104 },
  frequencyList: Array.from({ length: 61 }, (_, index) => ({
    timestamp: hybridStart + index * 1000,
    heart: 90 + (index % 7)
  })),
  lapList: [
    {
      type: 2,
      lapItemList: [
        { mode: 14, exerciseIndex: 1, exerciseNameKey: "T1132", reps: 15, time: 3000, targetType: 3, startTimestamp: hybridStart, avgHr: 92, avgCadence: 110 },
        { mode: 15, exerciseIndex: 1, exerciseNameKey: "T1132", reps: 15, time: 2000, targetType: 1, startTimestamp: hybridStart + 3000, avgCadence: 104 },
        { mode: 14, exerciseIndex: 1, exerciseNameKey: "T1132", reps: 15, time: 3000, targetType: 3, startTimestamp: hybridStart + 5000 },
        { mode: 16, exerciseIndex: 1, exerciseNameKey: "T1132", sets: 2, reps: 30, time: 6000 },
        { mode: 17, exerciseIndex: 1, exerciseNameKey: "S3618", sets: 2, time: 2000 },
        { mode: 14, exerciseIndex: 2, exerciseNameKey: "T1010", reps: 0, time: 4500, targetType: 1, startTimestamp: hybridStart + 10000 },
        { mode: 14, exerciseIndex: 2, exerciseNameKey: "T1013", reps: 74, time: 6000, targetType: 2, startTimestamp: hybridStart + 16000 }
      ]
    }
  ]
});
assert.deepEqual(
  hybridDetail.exerciseSets?.map((exercise) => [exercise.nameKey, exercise.sets]),
  [
    ["T1132", [
      { start: 0, seconds: 30, reps: 15, avgHr: 92, restSeconds: 20 },
      { start: 50, seconds: 30, reps: 15 }
    ]],
    ["T1010", [{ start: 100, seconds: 45, timed: true }]],
    ["T1013", [{ start: 160, seconds: 60, reps: 74, timed: true }]]
  ]
);
const hybridPreview = buildActivityVisualPreview(hybridDetail, "req-hybrid");
assert.equal(hybridPreview?.reading, "effort", "Hybrid Fitness is still read as any other sport");
assert.equal(hybridPreview?.sections.laps, undefined, "its laps give way to its exercises");
assert.equal(hybridDetail.laps.filter((lap) => lap.avgCadence).length, 2);
assert.equal(hybridPreview?.sections.cadence, undefined, "a set's cadence describes no movement");
assert.deepEqual(
  hybridPreview?.sections.strength?.exercises.map(({ nameKey, sets, reps }) => [nameKey, sets, reps]),
  [["T1132", 2, 30], ["T1010", 1, 0], ["T1013", 1, 0]],
  "a timed set adds no reps to its exercise"
);
assert.ok(
  hybridPreview?.sections.hr?.series?.every((point) => Object.keys(point).sort().join() === "elapsed,hr"),
  "the heart rate under the sets runs on their clock"
);
const hybridText = formatActivityDetailForChat(hybridDetail, false, "metric");
assert.match(
  hybridText,
  /Strength: 3 exercises · 4 sets · 30 reps\n/,
  "the headline counts the reps the rows list, not the watch's count through a timed set"
);
assert.match(hybridText, /- T1132 — 2 sets — 30 reps: 15 reps, 15 reps/);
assert.match(hybridText, /- T1010 — 1 set: 0:45/);
assert.match(hybridText, /- T1013 — 1 set: 1:00 \(74 reps\)/);

// A run's laps carry an exercise key too, under a mode no set has.
assert.equal(
  parseActivityDetail({
    labelId: "act-run-keys",
    summary: { sportType: 100, totalTime: 60000 },
    lapList: [{ type: 2, lapItemList: [{ mode: 0, exerciseNameKey: "S4208", time: 60000, reps: 0 }] }]
  }).exerciseSets,
  undefined
);

// --- A structured run's laps are headed by the part of the workout they fell in ---
// COROS names no step on a lap, only its mode (4 warm-up, 2 work, 3 recovery,
// 5 cool-down); a lap run after the last step is mode 2 with step index 255.
const tempoPreview = buildActivityVisualPreview(
  parseActivityDetail({
    labelId: "act-tempo",
    summary: { name: "Tempo 3 × 8'", sportType: 100, totalTime: 300000, distance: 600000 },
    lapList: [{ type: 10, lapItemList: [
      { mode: 4, programExerciseIndex: 0, time: 30000, distance: 100000, avgHr: 130 },
      { mode: 2, programExerciseIndex: 1, time: 30000, distance: 100000, avgHr: 160 },
      { mode: 3, programExerciseIndex: 2, time: 18000, distance: 40000, avgHr: 140 },
      { mode: 2, programExerciseIndex: 1, time: 30000, distance: 100000, avgHr: 162 },
      { mode: 5, programExerciseIndex: 3, time: 30000, distance: 100000, avgHr: 135 },
      { mode: 2, programExerciseIndex: 255, time: 30000, distance: 100000, avgHr: 138 }
    ] }]
  }),
  "req-tempo"
);
assert.deepEqual(
  tempoPreview?.sections.laps?.map((lap) => [lap.section, lap.recovery ?? false]),
  [
    ["warmup", false],
    ["training", false],
    ["training", true],
    ["training", false],
    ["cooldown", false],
    ["after", false]
  ]
);
// A run of one step has nothing to tell apart.
assert.ok(
  buildActivityVisualPreview(
    parseActivityDetail({
      labelId: "act-easy",
      summary: { name: "Easy", sportType: 100, totalTime: 120000, distance: 400000 },
      lapList: [{ type: 10, lapItemList: [
        { mode: 2, programExerciseIndex: 0, time: 60000, distance: 200000, avgHr: 130 },
        { mode: 2, programExerciseIndex: 0, time: 60000, distance: 200000, avgHr: 132 }
      ] }]
    }),
    "req-easy"
  )?.sections.laps?.every((lap) => lap.section === undefined && lap.recovery === undefined)
);

// A custom sport is read by its name, which only the main process has: the
// card stores the reading so the renderer does not fall back to the code.
assert.equal(
  buildActivityVisualPreview(
    parseActivityDetail({
      labelId: "act-custom-run",
      summary: { name: "Beach", sportType: 98, sportName: "Beach Run", totalTime: 300000, distance: 1000000 },
      lapList: [{ type: 2, lapItemList: [{ time: 30000, distance: 100000, avgHr: 140 }] }]
    }),
    "req-custom"
  )?.reading,
  "pace"
);

// A run has no strength breakdown and gains no empty section.
assert.doesNotMatch(driftText, /Strength:/);

// --- Series table gains a column only when a sample carries it ---
const seriesDetailForChat = parseActivityDetail({
  labelId: "act-series-1",
  summary: { totalTime: 300000, distance: 1000000 },
  frequencyList: Array.from({ length: 8 }, (_, index) => ({
    time: index * 42857,
    distance: index * 125000,
    heartRate: 140 + index,
    pace: 300,
    altitude: 12000 + index * 200,
    cadence: 175 - index,
    groundTime: 240 + index
  }))
});
const seriesTable = formatActivitySeriesForChat(
  seriesDetailForChat.series,
  "metric",
  "pace"
);
assert.match(seriesTable, /Time \| Distance \| HR \| Pace \| Power \| Alt \(m\) \| Cad \| GCT \(ms\)/);
assert.doesNotMatch(seriesTable, /Stride \(m\)/, "an unrecorded channel gets no column");
assert.doesNotMatch(seriesTable, /Vert ratio/);

// A gym session's series is heart rate over time: no Distance, Pace, Power
// or altitude column of dashes.
const gymSeriesTable = formatActivitySeriesForChat(
  parseActivityDetail({
    labelId: "act-gym-series",
    summary: { sportType: 402, totalTime: 300000 },
    frequencyList: Array.from({ length: 8 }, (_, index) => ({
      time: index * 42857,
      heartRate: 100 + index,
      altitude: 1200
    }))
  }).series,
  "metric",
  "sets"
);
assert.match(gymSeriesTable, /^Time \| HR$/m);

// A sport that covered no ground (an indoor climb) carries no Distance or
// Speed column of dashes either.
const climbSeriesTable = formatActivitySeriesForChat(
  parseActivityDetail({
    labelId: "act-climb-series",
    summary: { sportType: 800, totalTime: 300000 },
    frequencyList: Array.from({ length: 8 }, (_, index) => ({
      time: index * 42857,
      heartRate: 120 + index
    }))
  }).series,
  "metric",
  "effort"
);
assert.match(climbSeriesTable, /^Time \| HR\b/m);
assert.doesNotMatch(climbSeriesTable, /Distance|Speed|Pace/);

// And its card draws heart rate against the clock, with nothing else beside it.
const gymPreview = buildActivityVisualPreview(
  parseActivityDetail({
    labelId: "act-gym-card",
    summary: { name: "Full vai tay", sportType: 402, totalTime: 300000 },
    frequencyList: Array.from({ length: 10 }, (_, index) => ({
      time: index * 30000,
      heartRate: 100 + index,
      pace: 900,
      cadence: 20,
      altitude: 1200 + index * 500
    })),
    lapList: [{ type: 2, lapItemList: [
      { time: 4700, avgHr: 104, maxHr: 136 },
      { time: 6100, avgHr: 110, maxHr: 127 }
    ] }]
  }),
  "req-gym"
);
assert.deepEqual(Object.keys(gymPreview?.sections ?? {}).sort(), ["hr", "laps"]);
assert.equal(gymPreview?.sections.hr?.chartKind, "series");
assert.ok(
  gymPreview?.sections.hr?.series?.every(
    (point) => point.elapsed !== undefined && point.distance === undefined
  ),
  "a gym session's heart rate runs along activity time"
);

// Imperial: the bracketed change follows the unit printed either side of the
// arrow. Computing it in metres and printing it beside feet, or in seconds per
// kilometre beside a per-mile pace, is the bug this pins down.
const imperialProfileText = formatActivityDetailForChat(
  parseActivityDetail({
    labelId: "act-hill-2",
    summary: { name: "Hills", sportType: 100, totalTime: 300000, distance: 800000 },
    frequencyList: Array.from({ length: 16 }, (_, index) => ({
      distance: index * 50000,
      altitude: 12000 + index * 800
    }))
  }),
  false,
  "imperial"
);
assert.match(imperialProfileText, /- 0 mi–0\.31 mi: 394 → 420 ft \(\+26\)/);

const imperialDriftText = formatActivityDetailForChat(
  parseActivityDetail(driftFixture),
  false,
  "imperial"
);
assert.match(imperialDriftText, /- pace: 9:44\/mi → 10:13\/mi \(\+29 s\/mi\)/);

// --- Cadence reaches the chart card ---
//
// From the sample stream when the watch recorded one.
const cadenceSeriesPreview = buildActivityVisualPreview(
  parseActivityDetail({
    labelId: "act-cad-1",
    summary: { name: "Easy", sportType: 100, totalTime: 300000, distance: 1000000 },
    frequencyList: Array.from({ length: 10 }, (_, index) => ({
      distance: index * 100000,
      heartRate: 140 + index,
      cadence: 175 - index
    }))
  }),
  "req-cadence"
);
assert.equal(cadenceSeriesPreview?.sections.cadence?.chartKind, "series");
assert.ok(
  cadenceSeriesPreview?.sections.cadence?.series?.some(
    (point) => point.cadence !== undefined
  )
);

// From the lap averages otherwise, which is what most COROS payloads carry.
const cadenceLapPreview = buildActivityVisualPreview(
  parseActivityDetail({
    labelId: "act-cad-2",
    summary: { name: "Easy", sportType: 100, totalTime: 300000, distance: 500000 },
    lapList: [
      {
        type: 10,
        lapItemList: Array.from({ length: 5 }, (_, index) => ({
          distance: 100000,
          time: 60000,
          avgHr: 140 + index,
          avgCadence: 172 - index
        }))
      }
    ]
  }),
  "req-cadence-laps"
);
assert.equal(cadenceLapPreview?.sections.cadence?.chartKind, "laps");
assert.deepEqual(
  cadenceLapPreview?.sections.cadence?.laps?.map((lap) => lap.avgCadence),
  [172, 171, 170, 169, 168]
);
// The lap table on the card carries it too, so the chart and the rows agree.
assert.equal(cadenceLapPreview?.sections.laps?.[0]?.avgCadence, 172);

// An activity with no cadence anywhere gains no empty section.
assert.equal(visualPreview.sections.cadence, undefined);

// --- Sections: the coach asks for what the question needs ---
//
// The summary is always there; everything else is on request, so comparing
// five activities can cost five summaries rather than five lap tables.
const lapsOnlyText = formatActivityDetailForChat(
  parseActivityDetail(driftFixture),
  false,
  "metric",
  new Set(["laps"])
);
assert.match(lapsOnlyText, /^Activity detail\nName: Long run/);
assert.match(lapsOnlyText, /Laps:/);
assert.doesNotMatch(lapsOnlyText, /Trend across the activity/);
// An omitted section that has data is named, so its absence is not read as
// "COROS did not record it". Zones, elevation and strength have none here.
assert.match(lapsOnlyText, /Not included this time \(request via sections\): trend\./);
assert.doesNotMatch(driftText, /Not included this time/, "the default omits nothing but series");

const trendOnlyText = formatActivityDetailForChat(
  parseActivityDetail(driftFixture),
  false,
  "metric",
  new Set(["trend"])
);
assert.match(trendOnlyText, /Trend across the activity/);
assert.doesNotMatch(trendOnlyText, /Laps:/);
assert.doesNotMatch(trendOnlyText, /Laps: none recorded/, "an unasked lap table is not reported as empty");

assert.match(
  formatActivityDetailForChat(detail, false, "metric", new Set(["series"])),
  /Time series/,
  "series can be asked for through sections"
);

assert.deepEqual([...parseActivityDetailSections({ sections: "laps, zones" })], ["laps", "zones"]);
assert.deepEqual(
  [...parseActivityDetailSections({})].sort(),
  [...DEFAULT_ACTIVITY_DETAIL_SECTIONS].sort()
);
assert.equal(parseActivityDetailSections({}).has("series"), false);
assert.equal(
  parseActivityDetailSections({ sections: ["bogus"] }).size,
  DEFAULT_ACTIVITY_DETAIL_SECTIONS.size,
  "nothing valid asked for means the default, not an empty detail"
);
assert.ok(
  parseActivityDetailSections({ include_series: true }).has("series"),
  "the pre-sections flag still works for stored transcripts"
);

// --- The activity list: periods, sport families, totals ---
const at = (month, day, hour) => new Date(2026, month - 1, day, hour, 0).getTime() / 1000;
const listFixture = [
  {
    activityId: "a1",
    sportType: 100,
    sportName: "Run",
    name: "Easy",
    startTime: at(9, 7, 6),
    distance: 10_000,
    duration: 3_000,
    avgHr: 145,
    maxHr: 160,
    trainingLoad: 80,
    elevationGain: 40
  },
  {
    activityId: "a2",
    sportType: 102,
    sportName: "Trail Run",
    name: "Hills",
    startTime: at(9, 5, 7),
    distance: 15_000,
    duration: 6_000,
    trainingLoad: 150,
    elevationGain: 600
  },
  {
    activityId: "a3",
    sportType: 402,
    sportName: "Strength",
    startTime: at(9, 3, 18),
    duration: 2_700,
    trainingLoad: 40
  },
  {
    activityId: "a4",
    sportType: 300,
    sportName: "Pool Swim",
    startTime: at(9, 1, 19),
    distance: 2_000,
    duration: 2_400,
    trainingLoad: 50
  }
];

const weekText = formatActivityListForChat(listFixture, "metric", {
  window: { startDay: "20260901", endDay: "20260907" },
  limit: 50
});
assert.match(weekText, /^Activities \(2026-09-01 → 2026-09-07\): 4\n/);
// Totals per family, largest first, so "how much did I run" is read off rather
// than summed by the model. Distance stays inside a family: metres of pool
// added to kilometres of trail is a number that means nothing.
assert.match(weekText, /Totals:\n- Run: 2 · 2:30:00 · 25[.0]* km · load 230 · \+640 m\n/);
assert.match(weekText, /- Strength: 1 · 45:00 · load 40\n/);
assert.match(weekText, /- Swim: 1 · 40:00 · 2,?000 m · load 50\n/);
assert.match(weekText, /- All: 4 · 3:55:00 · load 320 · \+640 m\n/);
assert.doesNotMatch(weekText, /- All: .* km/);

// The same period by its weeks: each week's totals and the period's, no rows.
const byWeekText = formatActivityListForChat(listFixture, "metric", {
  window: { startDay: "20260901", endDay: "20260907" },
  limit: 50,
  byWeek: true
});
assert.match(byWeekText, /^Activities by week \(2026-09-01 → 2026-09-07\): 4\. Weeks run Monday to Sunday/);
assert.match(byWeekText, /Week of 2026-08-31:\n- Run: 1 · 1:40:00 · 15[.0]* km · load 150 · \+600 m\n/, "Tuesday to Saturday fall in the week their Monday opens");
assert.match(byWeekText, /Week of 2026-09-07:\n- Run: 1 · 50:00 · 10[.0]* km · load 80 · \+40 m\n/);
assert.ok(byWeekText.indexOf("Week of 2026-08-31") < byWeekText.indexOf("Week of 2026-09-07"), "oldest week first");
assert.match(byWeekText, /Whole period:\n- Run: 2 · 2:30:00 · 25[.0]* km · load 230 · \+640 m\n/);
assert.doesNotMatch(byWeekText, /activity_id|Hills|narrow the dates/, "no rows, and no warning for a period read whole");
assert.match(
  formatActivityListForChat(listFixture, "metric", {
    window: { startDay: "20260901", endDay: "20260907" },
    limit: 50,
    byWeek: true,
    truncatedAtSource: true
  }),
  /the oldest weeks may be short — narrow the dates/
);

// How a session felt is the athlete's own word for it, on its line; unrated says nothing.
assert.match(formatActivityListLine({ ...listFixture[0], feelType: 4 }, "metric"), / · felt hard$/);
assert.doesNotMatch(formatActivityListLine({ ...listFixture[0], feelType: 0 }, "metric"), /felt/);
assert.doesNotMatch(formatActivityListLine(listFixture[0], "metric"), /felt/);

const runsText = formatActivityListForChat(listFixture, "metric", { sport: "run", limit: 10 });
assert.match(runsText, /^Activities \(most recent, Run only\): 2\n/, "trail counts as a run");
assert.doesNotMatch(runsText, /Strength|Swim|- All:/);

assert.match(
  formatActivityListForChat(listFixture, "metric", { limit: 2 }),
  /^Activities \(most recent\): 2 of 4 shown\n/
);
assert.match(
  formatActivityListForChat([], "metric", {
    window: { startDay: "20260901", endDay: "20260907" },
    limit: 50
  }),
  /^No activities found \(2026-09-01 → 2026-09-07\)\.$/
);
assert.match(
  formatActivityListForChat(listFixture, "metric", {
    window: { startDay: "20260901", endDay: "20260907" },
    limit: 50,
    truncatedAtSource: true
  }),
  /older activities in it may be missing/
);
// A dated list's totals are the period's, not only the rows `limit` let
// through: "how much did I run last week" must not shrink with the row cap.
const cappedWeek = formatActivityListForChat(listFixture, "metric", {
  window: { startDay: "20260901", endDay: "20260907" },
  limit: 2
});
assert.match(cappedWeek, /^Activities \(2026-09-01 → 2026-09-07\): 2 of 4 shown\n/);
assert.match(cappedWeek, /Totals \(all 4 in the period\):\n/);
assert.match(cappedWeek, /- All: 4 · 3:55:00 · load 320 · \+640 m\n/);

// The snapshot and the list tool share this row, climb included.
assert.match(formatActivityListLine(listFixture[0], "metric"), /· load 80 · \+40 m$/);
assert.match(formatActivityListLine(listFixture[0], "metric"), /2026-09-07 06:00 \(Mon\)/);
assert.equal(formatActivitySpan(listFixture), "2026-09-01 → 2026-09-07, 7 days");
assert.equal(formatActivitySpan([]), undefined);

const listToday = new Date(2026, 8, 11);
assert.deepEqual(parseActivityListWindow({ start_date: "2026-09-01" }, listToday), {
  startDay: "20260901",
  endDay: "20260911"
});
assert.equal(parseActivityListWindow({}, listToday), undefined);
assert.throws(() => parseActivityListWindow({ end_date: "20260901" }, listToday), /needs a start_date/);
assert.throws(() => parseActivityListWindow({ start_date: "Sept 1" }, listToday), /YYYYMMDD/);
assert.throws(
  () => parseActivityListWindow({ start_date: "20260910", end_date: "20260901" }, listToday),
  /before start_date/
);

assert.equal(activitySportFamily(101), "run");
assert.equal(activitySportFamily(103), "run");
assert.equal(activitySportFamily(98, "Custom Run"), "run");
assert.equal(activitySportFamily(204), "bike");
assert.equal(activitySportFamily(301), "swim");
assert.equal(activitySportFamily(402), "strength");
assert.equal(activitySportFamily(900), "walk_hike");
assert.equal(activitySportFamily(701, "Indoor Rowing"), "other");

// --- The chart card stores what it draws, and no more ---
//
// A card is a transcript entry, and a transcript is synced as a whole row on
// every save. Each chart used to carry the full downsampled array — every
// recorded channel — so four charts stored it four times, and the elevation
// profile carried the whole GPS track, lat/lon included, which it never draws.
// That was ~30k characters a card, 75% of the largest conversations.
{
  const { parseChatTranscriptJson } = await import(
    `${distUrl("chatHistoryStore.js")}?cacheBust=${Date.now()}`
  );
  const samples = Array.from({ length: 3_600 }, (_, index) => ({
    elapsed: index,
    distance: index * 2.8,
    hr: 140 + (index % 20),
    pace: 350 + (index % 15),
    power: 250 + (index % 30),
    altitude: 10 + Math.sin(index / 300) * 5,
    cadence: 170 + (index % 6),
    strideLength: 1.1,
    groundTime: 240,
    verticalOscillation: 8.1,
    verticalRatio: 7.4
  }));
  // A rolling course with one sharp summit and one sharp dip, each a single
  // point: the samples a bucket mean or a bucket's last value would lose.
  const track = Array.from({ length: 400 }, (_, index) => ({
    lat: 10.7 + index / 10_000,
    lon: 106.7 + index / 10_000,
    distance: index * 25,
    elevation: index === 137 ? 95 : index === 288 ? -12 : 20 + Math.sin(index / 25) * 8
  }));
  const fullDetail = {
    activityId: "act-full-1",
    name: "Long run",
    sportType: 100,
    distance: 10_000,
    duration: 3_600,
    avgHr: 150,
    maxHr: 172,
    laps: Array.from({ length: 10 }, (_, index) => ({
      index: index + 1,
      distance: 1_000,
      duration: 360,
      avgHr: 148,
      maxHr: 160,
      pace: 360,
      avgCadence: 172
    })),
    series: samples,
    track: { points: track },
    raw: {}
  };
  const preview = buildActivityVisualPreview(fullDetail, "req-full");
  const downsampledFull = downsampleActivitySeries(samples);

  for (const channel of ["hr", "pace", "power", "cadence"]) {
    const series = preview.sections[channel].series;
    for (const point of series) {
      assert.deepEqual(
        Object.keys(point).filter((key) => key !== "distance" && key !== channel),
        [],
        `the ${channel} chart stores only distance and ${channel}`
      );
    }
    // What the chart draws is unchanged: the same (distance, value) pairs the
    // untrimmed array gave it.
    assert.deepEqual(
      series.map((point) => [point.distance, point[channel]]),
      downsampledFull
        .filter((point) => point[channel] !== undefined)
        .map((point) => [point.distance, point[channel]]),
      `the ${channel} chart draws the same points`
    );
  }

  const profile = preview.sections.elevation.points;
  assert.ok(profile.length <= 120, "the profile keeps what a 600px chart can show");
  assert.ok(
    profile.every((point) => point.lat === undefined && point.lon === undefined),
    "no position reaches the transcript"
  );
  assert.deepEqual(profile[0], { distance: 0, elevation: track[0].elevation });
  assert.deepEqual(profile.at(-1), { distance: 399 * 25, elevation: track[399].elevation });
  assert.ok(profile.some((point) => point.elevation === 95), "the summit survives");
  assert.ok(profile.some((point) => point.elevation === -12), "the dip survives");
  assert.ok(
    profile.every((point, index) => index === 0 || point.distance > profile[index - 1].distance),
    "the profile stays in course order"
  );

  // The old shape: every section holding the whole array, the whole track.
  const untrimmedSize = JSON.stringify({
    ...preview,
    sections: {
      ...preview.sections,
      hr: { chartKind: "series", series: downsampledFull },
      pace: { series: downsampledFull },
      power: { series: downsampledFull },
      cadence: { chartKind: "series", series: downsampledFull },
      elevation: { points: track }
    }
  }).length;
  const trimmedSize = JSON.stringify(preview).length;
  assert.ok(
    trimmedSize * 3 < untrimmedSize,
    `a card is a fraction of its old size (${trimmedSize} vs ${untrimmedSize})`
  );

  // A trimmed card survives a save and reload untouched, on this build's
  // parser — which is also the parser an older build on another machine runs.
  const [restored] = parseChatTranscriptJson(
    JSON.stringify([{ kind: "activityVisual", preview }])
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(restored.preview)),
    JSON.parse(JSON.stringify(preview))
  );
}

// --- window: one stretch of an activity, on activity time ----------------------
{
  const { summarizeActivityWindow } = await import(`${distUrl("activityMetrics.js")}?cacheBust=${Date.now()}`);
  // Ten minutes at 4:00/km, sampled each minute, with a two-minute stop after
  // minute 5: the wall clock runs to 12 min, the activity clock to 10.
  const series = Array.from({ length: 11 }, (_, minute) => ({
    elapsed: (minute <= 5 ? minute : minute + 2) * 60,
    distance: minute * 250,
    hr: 140 + minute,
    cadence: 180,
    altitude: 10 + (minute % 2)
  }));
  const pauses = [{ start: 300, duration: 120 }];

  const last1km = summarizeActivityWindow(series, pauses, { unit: "km", from: -1 });
  assert.equal(last1km.startMeters, 1500);
  assert.equal(last1km.endMeters, 2500);
  assert.equal(last1km.durationSeconds, 240, "the pause is not in the stretch's time");
  assert.equal(last1km.paceSecondsPerKm, 240);
  assert.equal(last1km.maxHr, 150);
  assert.equal(last1km.avgHr, 148);

  const firstMinutes = summarizeActivityWindow(series, pauses, { unit: "minutes", from: 0, to: 6 });
  assert.equal(firstMinutes.endSeconds, 360, "activity minute 6 is wall-clock minute 8");
  assert.equal(firstMinutes.distanceMeters, 1500);
  assert.equal(summarizeActivityWindow([], pauses, { unit: "km", from: -1 }), undefined);

  const detail = { sportType: 100, sportName: "Run", series, pauses, laps: [] };
  assert.equal(
    formatActivityWindowForChat(detail, { unit: "km", from: -1 }, "metric"),
    "Stretch (km -1 to the end: 1.50 km–2.50 km, 6:00–10:00 activity time; 5 samples): " +
      "1.00 km in 4:00 · pace 4:00/km · HR 148 avg / 150 max · cadence 180 · +2 m / −2 m"
  );
  assert.match(
    formatActivityWindowForChat({ ...detail, series: [] }, { unit: "km", from: -1 }, "metric"),
    /do not cover it — this activity has no distance channel/
  );
  assert.deepEqual(parseActivityWindow({ unit: "km", from: -5 }), { unit: "km", from: -5 });
  assert.equal(parseActivityWindow(undefined), undefined);
  assert.throws(() => parseActivityWindow({ unit: "miles", from: 1 }), /window needs unit/);
}

// A swim has no per-km pace, as its summary has none.
{
  const series = Array.from({ length: 11 }, (_, minute) => ({ elapsed: minute * 60, distance: minute * 50, hr: 130 }));
  const swim = formatActivityWindowForChat(
    { sportType: 200, sportName: "Pool Swim", series, pauses: [], laps: [] },
    { unit: "minutes", from: -5 },
    "metric"
  );
  assert.doesNotMatch(swim, /pace|GAP/);
  assert.match(swim, /HR 130 avg/);
}

// --- min/max_km and min/max_minutes: sessions by length -------------------------
{
  assert.equal(parseActivityLengthFilter({}), undefined);
  assert.deepEqual(parseActivityLengthFilter({ min_km: 15, max_minutes: 90 }), { minMeters: 15000, maxSeconds: 5400 });
  const runs = [
    { activityId: "a", sportType: 100, name: "Long", distance: 21000, duration: 6000, startTime: "2026-09-20T06:00:00" },
    { activityId: "b", sportType: 100, name: "Easy", distance: 8000, duration: 2700, startTime: "2026-09-21T06:00:00" }
  ];
  const long = formatActivityListForChat(runs, "metric", { length: { minMeters: 15000 }, limit: 10 });
  assert.match(long, /^Activities \(most recent, ≥ 15\.0 km\): 1/);
  assert.doesNotMatch(long, /Easy/);
  // An undated search reads the latest page only, and says where it stopped.
  assert.match(
    formatActivityListForChat(runs, "metric", { length: { minMeters: 15000 }, limit: 10, searchedLatest: 100 }),
    /Searched the latest 100 activities only; pass start_date to search further back\./
  );
}

// A strength session also states Heracles Training Load where it says more
// than COROS's figure; totals add it up beside COROS's, never in its place.
{
  const lift = {
    activityId: "h1",
    sportType: 402,
    sportName: "Strength",
    startTime: at(9, 4, 18),
    duration: 3_000,
    trainingLoad: 25,
    heraclesLoad: { value: 160.4, cardio: 25, muscular: 135.4, quality: "sets" }
  };
  assert.match(formatActivityListLine(lift, "metric"), /· load 25 · Heracles load 160$/);
  assert.match(
    formatActivityListLine({ ...lift, heraclesLoad: { ...lift.heraclesLoad, quality: "estimate" } }, "metric"),
    /Heracles load 160$/
  );
  for (const quality of ["pending", "conditioning"]) {
    assert.doesNotMatch(
      formatActivityListLine({ ...lift, heraclesLoad: { value: 25, cardio: 25, muscular: 0, quality } }, "metric"),
      /Heracles/,
      `${quality}: COROS's figure is all there is to say`
    );
  }
  const week = formatActivityListForChat([listFixture[0], lift], "metric", {
    window: { startDay: "20260901", endDay: "20260907" },
    limit: 10
  });
  assert.match(week, /- Strength: 1 · 50:00 · load 25 · Heracles load 160\n/);
  assert.match(week, /- All: 2 · 1:40:00 · load 105 · Heracles load 240 · \+40 m\n/);
  assert.doesNotMatch(week, /- Run: .*Heracles/, "a run's two loads are one");

  const detailText = formatActivityDetailForChat(strengthDetail, false, "metric", DEFAULT_ACTIVITY_DETAIL_SECTIONS, {
    value: 203,
    cardio: 65,
    muscular: 138,
    quality: "sets"
  });
  assert.match(detailText, /Heracles Training Load: 203 \(cardio 65 from COROS, muscular 138\)/);
  assert.doesNotMatch(formatActivityDetailForChat(strengthDetail, false, "metric"), /Heracles/);
}

// --- compare_with: a run set against another ---------------------------------
{
  const lapsOf = ({ reps, meters = 1000, pace = 240, hr = 170 }) => {
    const laps = [];
    const lap = (phase, distance, duration, avgHr) =>
      laps.push({ index: laps.length + 1, phase, distance, duration, avgHr });
    lap("warmup", 1500, 600, 130);
    for (let at = 0; at < reps; at += 1) {
      // A second either side, as reps are run: their distance is what holds.
      lap("work", meters, ((pace + (at % 2 ? -1 : 1)) * meters) / 1000, hr);
      if (at < reps - 1) lap("recovery", 300, 120, 140);
    }
    lap("cooldown", 1500, 600, 135);
    return laps;
  };
  const zones = (floors, seconds) =>
    seconds.map((value, index) => ({ index, seconds: value, ...(index > 0 ? { low: floors[index - 1] } : {}) }));
  const run = (id, { laps = [], sportType = 100, ...detail } = {}) => ({
    activity: { activityId: id, sportType },
    detail: {
      activityId: id,
      name: id,
      sportType,
      startTime: at(9, 4, 18),
      distance: 12_000,
      duration: 3_600,
      avgHr: 150,
      laps,
      hrZones: [],
      ...detail
    }
  });
  const a = run("a", { laps: lapsOf({ reps: 6, pace: 235, hr: 168 }), hrZones: zones([120, 150], [60, 600, 900]) });
  const b = run("b", {
    laps: lapsOf({ reps: 5, pace: 242, hr: 172 }),
    distance: 11_800,
    avgHr: 155,
    hrZones: zones([120, 150], [0, 700, 800])
  });

  const paired = formatRunComparisonForChat(a, b);
  assert.match(paired, /^Compared with \d{4}-09-04 18:00 \(\w{3}\) "b" \(id b\)\. This run \| that run \| this minus that:\n/);
  assert.match(paired, /\nDistance: 12\.0 km \| 11\.8 km \| \+0\.2 km\n/);
  assert.match(paired, /\nAvg HR: 150 bpm \| 155 bpm \| -5 bpm\n/);
  assert.match(paired, /\nReps in order, 6 × 1000 m \| 5 × 1000 m:\n1: 3:56 at 3:56\/km 168 bpm \| 4:03 at 4:03\/km 172 bpm\n/);
  assert.match(paired, /\n6: 3:54 at 3:54\/km 168 bpm \| —\n/, "a rep with no partner is stated");
  assert.match(paired, /\nMean pace of the first 5: 3:55\/km \| 4:02\/km \| -7 s\/km\n/);
  assert.match(paired, /\nMean HR of the first 5: 168 bpm \| 172 bpm \| -4 bpm\n/);
  assert.match(paired, /\nHR zone time:\nZ1 <120 bpm: 1:00 \| 0:00\nZ2 ≥120 bpm: 10:00 \| 11:40\nZ3 ≥150 bpm: 15:00 \| 13:20$/);
  assert.match(formatRunComparisonForChat(a, b, "imperial"), /Mean pace of the first 5: 6:19\/mi \| 6:30\/mi \| -11 s\/mi/);

  // Reps are always set side by side with their own time: what they are worth is Coach's to say.
  const sizes = formatRunComparisonForChat(a, run("short", { laps: lapsOf({ reps: 10, meters: 400, pace: 220 }) }));
  assert.match(sizes, /\nReps in order, 6 × 1000 m \| 10 × 400 m:\n1: 3:56 at 3:56\/km 168 bpm \| 1:28 at 3:41\/km 170 bpm\n/);
  assert.match(sizes, /\n10: — \| 1:28 at 3:39\/km 170 bpm\nMean pace of the first 6: 3:55\/km \| 3:40\/km \| \+15 s\/km\n/);
  const strides = run("strides", { laps: lapsOf({ reps: 6, meters: 60, pace: 200 }) });
  assert.match(formatRunComparisonForChat(strides, strides), /\nReps in order, 6 × 0:12 \| 6 × 0:12:\n1: 0:12 at 3:21\/km/);
  assert.match(formatRunComparisonForChat(run("easy"), a), /\nReps in order, none \| 6 × 1000 m:\n1: — \| 3:56 at 3:56\/km/);
  assert.doesNotMatch(formatRunComparisonForChat(run("easy"), run("easy2")), /Reps/);
  const trail = (id, elevationGain) => run(id, { sportType: 102, elevationGain, laps: lapsOf({ reps: 6 }) });
  const hills = formatRunComparisonForChat(trail("t1", 600), trail("t2", 200));
  assert.match(hills, /\nAvg pace: 5:00\/km \| 5:00\/km \| 0 s\/km\n/);
  assert.match(hills, /\nReps in order, 6 × 1000 m \| 6 × 1000 m:\n/, "on a trail too");
  for (const text of [sizes, hills]) assert.doesNotMatch(text, /not compar|Note:/i);

  const warm = run("warm", { weather: { temperatureC: 31 } });
  assert.match(
    formatRunComparisonForChat(warm, run("cool", { weather: { temperatureC: 22 } })),
    /Temperature: 31 °C \| 22 °C \| \+9 °C$/
  );

  assert.deepEqual(parseComparedIds(["b", " b ", "a", null, "c"], "a"), ["b", "c"], "each once, never itself");
  assert.deepEqual(parseComparedIds("b, c", "a"), ["b", "c"]);
  assert.deepEqual(parseComparedIds(undefined, "a"), []);
  const timed = [1, 2, 3, 4, 5].map((step) => ({ seconds: 180, meters: 700 + step * 20 }));
  assert.equal(repeatInWords(timed), "5 × 3:00");

  // The whole point: one call says less than two detail reads, and more.
  const read = (one) => formatActivityDetailForChat(one.detail, false).length;
  assert.ok(paired.length < read(b), "a comparison is shorter than reading the other run");
}

console.log("test-chat-activity-tools: ok");
