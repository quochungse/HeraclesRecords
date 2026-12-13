import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) =>
  pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;

const {
  applyWorkoutCalculation,
  buildEasyRun,
  buildIntervalWorkout,
  buildWorkoutPayload,
  buildWorkoutPayloadFromEntry,
  formatEntryStepsSummary,
  buildRunWorkoutPayload,
  buildPlanPreview,
  metersToCorosDistance,
  parsePace,
  resetProgramForCreate,
  validatePlanDraft
} = await import(`${distUrl("corosWorkoutBuilder.js")}?cacheBust=${Date.now()}`);
const { corosUtf8Length, clampCorosUtf8, corosCopyName } = await import(distUrl("corosTextLimits.js"));

const imperialContext = {
  distanceUnit: "imperial",
  paceUnit: "mi",
  zones: {},
  lthrZones: [],
  defaultPoolLength: { value: 25, unit: "yd" },
  climbSystems: {}
};

assert.equal(metersToCorosDistance(7000), 700000);

const pace = parsePace("5:00/km");
assert.equal(pace.intensity_type, 3);
assert.equal(pace.intensity_value, 300000);
assert.equal(pace.intensity_value_extend, 300000);
assert.equal(pace.intensity_display_unit, 1);
assert.equal(pace.intensity_multiplier, 1000);

const milePace = parsePace("8:00/mi");
assert.equal(milePace.intensity_value, 298258);
assert.equal(milePace.intensity_display_unit, 2);

const paceRange = parsePace("4:05-4:15/km");
assert.equal(paceRange.intensity_value, 245000);
assert.equal(paceRange.intensity_value_extend, 255000);
assert.equal(paceRange.intensity_display_unit, 1);

const easy = buildEasyRun({ name: "7km Easy", distanceKm: 7 });
assert.equal(easy.name, "7km Easy");
assert.equal(easy.simple, true);
// A distance run must carry ONE real exercise carrying the distance target —
// mirroring the official web app. With exercises: [] COROS zeroes the stored
// program.distance and the calendar reads back Volume "--".
assert.equal(easy.distance, "700000.00");
assert.equal(Array.isArray(easy.exercises), true);
assert.equal(easy.exercises.length, 1);
const easyExercise = easy.exercises[0];
assert.equal(easyExercise.exerciseType, 2);
assert.equal(easyExercise.targetType, 5);
assert.equal(easyExercise.targetValue, 700000);
assert.equal(easyExercise.targetDisplayUnit, 1);
// Program-level target fields are empty strings; the target lives on the exercise.
assert.equal(easy.targetType, "");
assert.equal(easy.targetValue, "");
assert.equal(Array.isArray(easy.exerciseBarChart), true);
assert.equal(easy.exerciseBarChart[0].targetValue, 700000);

// Session notes reach COROS for structured workouts and the distance shorthand.
const coachingNotes = "Thả lỏng vai; giữ sức cho buổi tập tiếp theo.";
for (const sport of ["run", "trailRun"]) {
  for (const target of [
    { distance_km: 7 },
    { steps: [{ kind: "training", target_type: "distance", target_distance_meters: 7000 }] }
  ]) {
    const program = buildWorkoutPayloadFromEntry({
      key: "easy", name: "Easy", sport, description: `  ${coachingNotes}  `, ...target
    });
    assert.equal(program.overview, coachingNotes);
    assert.equal(program.exercises[0].targetValue, 700000);
  }
}

// Names and notes count UTF-8 bytes. Reject an overlong note
// instead of silently losing the end of the coach's instructions.
for (const [text, bytes] of [["A", 1], ["Â", 2], ["Ấ", 3], ["😀", 4], ["A\u0302", 3]]) {
  assert.equal(corosUtf8Length(text), bytes, `iOS-compatible byte count for ${text}`);
}
const unicodeName = "ế".repeat(30);
assert.equal(corosUtf8Length(unicodeName), 90);
assert.equal(clampCorosUtf8(`${unicodeName}ế`, 90), unicodeName);
assert.equal(clampCorosUtf8("a".repeat(89) + "😀", 90), "a".repeat(89), "never split an emoji");
assert.equal(clampCorosUtf8("a".repeat(86) + "ế", 89), "a".repeat(86), "never split a letter from its marks");
assert.equal(clampCorosUtf8("a".repeat(80) + "👨‍👩‍👧", 90), "a".repeat(80), "never split a joined emoji");
const copyName = corosCopyName(unicodeName);
assert.ok(corosUtf8Length(copyName) <= 90);
assert.ok(copyName.endsWith(" Copy"));
for (const target of [
  { distance_km: 7 },
  { steps: [{ kind: "training", target_type: "distance", target_distance_meters: 7000 }] }
]) {
  const entry = { key: "limits", name: unicodeName, description: "x".repeat(500), ...target };
  assert.equal(buildWorkoutPayloadFromEntry(entry).overview.length, 500);
  assert.equal(buildWorkoutPayloadFromEntry({ ...entry, name: `  ${unicodeName}  ` }).name, unicodeName, "validate and submit the same trimmed name");
  assert.throws(() => buildWorkoutPayloadFromEntry({ ...entry, description: "x".repeat(501) }), /500 UTF-8 bytes/);
  assert.throws(() => buildWorkoutPayloadFromEntry({ ...entry, name: `${unicodeName}ế` }), /90 UTF-8 bytes/);
  assert.equal(validatePlanDraft({ name: "Plan", workouts: [{ ...entry, name: `${unicodeName}ế` }] }).ok, false);
  for (const description of ["A".repeat(500), "Â".repeat(250), "Ấ".repeat(166) + "Â", "😀".repeat(125)]) {
    const described = { ...entry, description };
    assert.equal(corosUtf8Length(description), 500);
    assert.equal(buildWorkoutPayloadFromEntry(described).overview, description, "all 500 bytes are preserved");
    assert.equal(validatePlanDraft({ name: "Plan", workouts: [described] }).ok, true);
    assert.throws(() => buildWorkoutPayloadFromEntry({ ...described, description: description + "A" }), /500 UTF-8 bytes/);
    assert.equal(validatePlanDraft({ name: "Plan", workouts: [{ ...described, description: description + "A" }] }).ok, false);
  }
  assert.throws(() => buildWorkoutPayloadFromEntry({ ...entry, description: "Ấ".repeat(167) }), /500 UTF-8 bytes/, "167 Vietnamese characters already occupy 501 bytes");
}
const stepWithNotes = { kind: "training", target_type: "time", target_duration_seconds: 600, overview: "Ấ".repeat(166) + "Â" };
assert.equal(buildWorkoutPayload("Notes", [stepWithNotes]).exercises[0].overview, stepWithNotes.overview);
assert.equal(buildWorkoutPayload("Notes", [{ repeat: 2, steps: [stepWithNotes] }]).exercises[1].overview, stepWithNotes.overview);
for (const steps of [
  [{ ...stepWithNotes, overview: "Ấ".repeat(167) }],
  [{ repeat: 2, steps: [{ ...stepWithNotes, overview: "Ấ".repeat(167) }] }],
  [{ repeat: 2, overview: "Ấ".repeat(167), steps: [stepWithNotes] }]
]) {
  assert.throws(() => buildWorkoutPayload("Notes", steps), /500 UTF-8 bytes/);
}

const intervals = buildIntervalWorkout({
  name: "Rolling 400s",
  warmup: {
    kind: "warmup",
    target_type: "distance",
    target_distance_meters: 2000
  },
  repeats: 6,
  work: {
    kind: "training",
    target_type: "distance",
    target_distance_meters: 400,
    pace: "4:30/km"
  },
  rest: {
    kind: "rest",
    target_type: "time",
    target_duration_seconds: 90
  },
  cooldown: {
    kind: "cooldown",
    target_type: "distance",
    target_distance_meters: 1500
  }
});
assert.equal(intervals.name, "Rolling 400s");
assert.equal(intervals.sportType, 1);
assert.ok(Array.isArray(intervals.exercises));
assert.ok((intervals.exercises).length > 2);
const intervalWork = intervals.exercises.find(
  (exercise) => exercise.exerciseType === 2 && exercise.targetValue === 40000
);
assert.equal(intervalWork.targetDisplayUnit, 2);
assert.equal(intervalWork.intensityValue, 270000);
assert.equal(intervalWork.intensityDisplayUnit, 1);
assert.equal(intervalWork.intensityMultiplier, 1000);

const imperialRun = buildWorkoutPayload(
  "Imperial run",
  [
    {
      kind: "training",
      target_type: "distance",
      target_distance_meters: 1609.344,
      intensity: {
        type: "pace",
        lowSecondsPerKm: 300,
        highSecondsPerKm: 300,
        displayUnit: "km"
      }
    },
    {
      kind: "training",
      target_type: "elevationGain",
      target_elevation_gain_meters: 100
    }
  ],
  "trailRun",
  undefined,
  imperialContext
);
assert.equal(imperialRun.distanceDisplayUnit, 3);
assert.equal(imperialRun.exercises[0].targetValue, 160934);
assert.equal(imperialRun.exercises[0].targetDisplayUnit, 3);
assert.equal(imperialRun.exercises[0].intensityValue, 300000);
assert.equal(imperialRun.exercises[0].intensityDisplayUnit, 2);
assert.equal(imperialRun.exercises[1].targetValue, 10000);
assert.equal(imperialRun.exercises[1].targetDisplayUnit, 5);

const imperialBike = buildWorkoutPayload(
  "Imperial bike",
  [{
    kind: "training",
    target_type: "time",
    target_duration_seconds: 600,
    intensity: { type: "speed", low: 16.09344, high: 32.18688, unit: "km/h" }
  }],
  "bike",
  undefined,
  imperialContext
);
assert.equal(imperialBike.exercises[0].intensityValue, 1609);
assert.equal(imperialBike.exercises[0].intensityValueExtend, 3219);
assert.equal(imperialBike.exercises[0].intensityDisplayUnit, 5);

const imperialStrength = buildWorkoutPayload(
  "Imperial strength",
  [{
    kind: "training",
    target_type: "reps",
    target_reps: 10,
    exercise_id: "T5067",
    intensity: { type: "weight", mode: "weight", value: 10, unit: "kg" }
  }],
  "strength",
  undefined,
  imperialContext
);
// COROS stores a weight in grams and uses intensityDisplayUnit only to say how
// to print it, so an imperial athlete's 10 kg step is still 10000 with unit 7.
assert.equal(imperialStrength.exercises[0].intensityValue, 10_000);
assert.equal(imperialStrength.exercises[0].intensityDisplayUnit, 7);

const imperialSwim = buildWorkoutPayload(
  "Imperial swim",
  [{
    kind: "training",
    target_type: "distance",
    target_distance_meters: 91.44,
    intensity: { type: "swimStroke", stroke: "freestyle" }
  }],
  "swim",
  undefined,
  imperialContext
);
assert.equal(imperialSwim.poolLength, 2286);
assert.equal(imperialSwim.poolLengthUnit, 4);
assert.equal(imperialSwim.distanceDisplayUnit, 4);
assert.equal(imperialSwim.exercises[0].targetValue, 9144);
assert.equal(imperialSwim.exercises[0].targetDisplayUnit, 4);

assert.equal(
  formatEntryStepsSummary({
    key: "imperial-summary",
    name: "Imperial summary",
    sport: "run",
    steps: [{
      kind: "training",
      target_type: "distance",
      target_distance_meters: 1609.344,
      intensity: {
        type: "pace",
        lowSecondsPerKm: 300,
        highSecondsPerKm: 310,
        displayUnit: "km"
      }
    }]
  }, "imperial"),
  "training 1.00 mi @ 8:03–8:19/mi"
);
assert.equal(
  formatEntryStepsSummary({
    key: "imperial-bike-summary",
    name: "Imperial bike summary",
    sport: "bike",
    steps: [{
      kind: "training",
      target_type: "time",
      target_duration_seconds: 600,
      intensity: {
        type: "speed",
        low: 16.09344,
        high: 32.18688,
        unit: "km/h"
      }
    }]
  }, "imperial"),
  "training 10 min @ 10–20 mph"
);
assert.equal(
  formatEntryStepsSummary({
    key: "imperial-strength-summary",
    name: "Imperial strength summary",
    sport: "strength",
    steps: [{
      kind: "training",
      target_type: "reps",
      target_reps: 10,
      exercise_id: "T5067",
      intensity: { type: "weight", mode: "weight", value: 10, unit: "kg" }
    }]
  }, "imperial"),
  "training 10 reps @ 22 lb"
);

const payload = buildRunWorkoutPayload("Tempo 5k", [
  {
    kind: "training",
    target_type: "distance",
    target_distance_meters: 5000
  }
]);
assert.equal(payload.estimatedDistance, 500000);
assert.equal(payload.distanceDisplayUnit, 1);
assert.equal(payload.exercises[0].targetDisplayUnit, 1);

// Upstream CorosLink #124: long metric land targets must use km to avoid the iOS meter cap.
for (const [meters, expectedUnit] of [[400, 2], [1000, 2], [1001, 1], [2000, 1]]) {
  const step = { kind: "training", target_type: "distance", target_distance_meters: meters };
  for (const sport of ["run", "trailRun", "bike"]) {
    const program = buildWorkoutPayload("Distance boundary", [step], sport);
    assert.equal(program.exercises[0].targetValue, meters * 100);
    assert.equal(program.exercises[0].targetDisplayUnit, expectedUnit);
  }
}
for (const [sport, context, expectedUnit] of [
  ["run", imperialContext, 3],
  ["swim", undefined, 2],
  ["swim", imperialContext, 4]
]) {
  const program = buildWorkoutPayload("Long distance units", [
    { kind: "training", target_distance_meters: 2000 }
  ], sport, undefined, context);
  assert.equal(program.exercises[0].targetValue, 200000);
  assert.equal(program.exercises[0].targetDisplayUnit, expectedUnit);
}
const explicitMeters = buildRunWorkoutPayload("Explicit meters", [
  { kind: "training", target_distance_meters: 2000, target_display_unit: 2 }
]);
assert.equal(explicitMeters.exercises[0].targetDisplayUnit, 1);
const explicitKilometers = buildRunWorkoutPayload("Explicit kilometers", [
  { kind: "training", target_distance_meters: 400, target_display_unit: 1 }
]);
assert.equal(explicitKilometers.exercises[0].targetDisplayUnit, 1);
for (const [distances, expectedUnit] of [[[400], 2], [[600, 600], 1], [[2000, 400], 1]]) {
  const program = buildRunWorkoutPayload("Repeat distance", [{
    repeat: 4,
    steps: distances.map((meters) => ({ kind: "training", target_distance_meters: meters }))
  }]);
  const lapMeters = distances.reduce((sum, meters) => sum + meters, 0);
  assert.equal(program.exercises[0].targetValue, lapMeters * 100);
  assert.equal(program.exercises[0].targetDisplayUnit, expectedUnit);
  assert.equal(program.estimatedDistance, lapMeters * 100 * 4);
  for (const [index, meters] of distances.entries()) {
    assert.equal(program.exercises[index + 1].targetValue, meters * 100);
    assert.equal(program.exercises[index + 1].targetDisplayUnit, meters > 1000 ? 1 : 2);
  }
}

// Load target (COROS targetType 6): raw integer, no unit scaling.
const loadPayload = buildRunWorkoutPayload("Load Block", [
  { kind: "training", target_type: "load", target_load: 45 }
]);
const loadExercise = loadPayload.exercises[0];
assert.equal(loadExercise.targetType, 6);
assert.equal(loadExercise.targetValue, 45);
// A load step contributes no distance/time to the estimate.
assert.equal(loadPayload.estimatedDistance, 0);
assert.equal(loadPayload.estimatedTime, 0);

// Open / manual-end target (COROS targetType 1): run until lap, no value.
const openPayload = buildRunWorkoutPayload("Open Warmup", [
  { kind: "warmup", target_type: "open" }
]);
const openExercise = openPayload.exercises[0];
assert.equal(openExercise.targetType, 1);
assert.equal(openExercise.targetValue, 0);

const recoveryPayload = buildRunWorkoutPayload("HR Recovery", [
  {
    kind: "rest",
    target_type: "hrRecovery",
    target_hr_recovery_bpm: 118
  }
]);
assert.equal(recoveryPayload.exercises[0].targetType, 7);
assert.equal(recoveryPayload.exercises[0].targetValue, 118);
assert.throws(
  () => buildRunWorkoutPayload("Invalid HR Recovery", [
    {
      kind: "training",
      target_type: "hrRecovery",
      target_hr_recovery_bpm: 118
    }
  ]),
  /only supported on Rest/
);

const calculated = applyWorkoutCalculation(payload, {
  planDistance: "500000.00",
  planDuration: 1500,
  planTrainingLoad: 42,
  planSets: 1,
  planPitch: 0,
  distanceDisplayUnit: 1,
  exerciseBarChart: [{ exerciseId: "1", targetValue: 500000 }]
});
assert.equal(calculated.distance, "500000.00");
assert.equal(calculated.duration, 1500);
assert.equal(calculated.trainingLoad, 42);
assert.equal(calculated.sets, 1);
assert.equal(calculated.totalSets, 1);
assert.equal(calculated.distanceDisplayUnit, 1);
assert.equal(calculated.exerciseBarChart[0].targetValue, 500000);

const valid = validatePlanDraft({
  name: "Test Week",
  workouts: [
    {
      key: "easy-mon",
      name: "Easy Run",
      distance_km: 7,
      schedule_date: "20991201"
    },
    {
      key: "interval-thu",
      name: "Intervals",
      steps: [
        {
          repeat: 4,
          steps: [
            {
              kind: "training",
              target_type: "distance",
              target_distance_meters: 1000
            },
            {
              kind: "rest",
              target_type: "time",
              target_duration_seconds: 120
            }
          ]
        }
      ],
      schedule_date: "20991204"
    }
  ]
});
assert.equal(valid.ok, true);

const invalid = validatePlanDraft({
  name: "",
  workouts: []
});
assert.equal(invalid.ok, false);
assert.ok(invalid.errors.length > 0);

const invalidDestination = validatePlanDraft({
  name: "No-op plan",
  workouts: [
    {
      key: "no-op",
      name: "Nowhere",
      distance_km: 5,
      save_to_library: false
    }
  ]
});
assert.equal(invalidDestination.ok, false);
assert.match(invalidDestination.errors.join(" "), /scheduled or saved/);

const invalidDate = validatePlanDraft({
  name: "Bad date",
  workouts: [
    {
      key: "bad-date",
      name: "Impossible day",
      distance_km: 5,
      schedule_date: "20990231"
    }
  ]
});
assert.equal(invalidDate.ok, false);
assert.match(invalidDate.errors.join(" "), /valid YYYYMMDD/);

const invalidRepeat = validatePlanDraft({
  name: "Bad repeat",
  workouts: [
    {
      key: "bad-repeat",
      name: "Zero repeats",
      steps: [
        {
          repeat: 0,
          steps: [
            {
              kind: "training",
              target_type: "distance",
              target_distance_meters: 400
            }
          ]
        }
      ]
    }
  ]
});
assert.equal(invalidRepeat.ok, false);
assert.match(invalidRepeat.errors.join(" "), /repeat between 1 and 99/);

// An interval is a training step wherever training is written, a movement
// included: Coach may write either, and the builder writes a step inside a
// repeat as an interval. Read off the raw kind, a strength step or a HYROX
// station written as an interval went to COROS as the generic training row.
{
  const bench = (kind) => ({
    kind,
    exercise_id: "469656087885430784",
    exercise_name: "Dumbbell Bench Press",
    target_type: "reps",
    target_reps: 10,
    sets: 1,
    rest_type: 1,
    rest_value: 30,
    intensity: { type: "weight", mode: "weight", value: 40, unit: "kg" }
  });
  for (const kind of ["training", "interval"]) {
    for (const [label, steps, at] of [
      ["alone", [{ ...bench(kind), sets: 3 }], 0],
      ["in a repeat", [{ repeat: 3, steps: [bench(kind)] }], 1]
    ]) {
      const step = buildWorkoutPayload("Superset", steps, "strength").exercises[at];
      assert.equal(step.originId, "469656087885430784", `a strength ${kind} ${label} keeps its movement`);
      assert.equal(step.exerciseType, 2);
      assert.equal(step.restType, 1);
      assert.equal(step.restValue, 30);
    }
    const station = buildWorkoutPayload("Stations", [{
      repeat: 2,
      steps: [{ kind, exercise_id: "476760420131192832", exercise_name: "SkiErg", exercise_kind: 1, target_type: "distance", target_distance_meters: 1000 }]
    }], "hyrox").exercises[1];
    assert.equal(station.originId, "476760420131192832", `a HYROX station written as ${kind} keeps its station`);
    assert.equal(station.exerciseKind, 1);
    assert.equal(station.hyroxTrainingMode, "strength");
  }
  assert.throws(
    () => buildWorkoutPayload("Nameless", [{ kind: "interval", target_type: "reps", target_reps: 10 }], "strength"),
    /Strength training steps require exercise_id or exercise_name/,
    "an interval with no movement is refused as a training step is"
  );
  const preview = buildPlanPreview("draft-superset", {
    name: "Superset",
    workouts: [{
      key: "superset",
      name: "Superset",
      sport: "strength",
      steps: [{ repeat: 3, steps: [bench("interval"), { ...bench("interval"), exercise_id: "425827615547506689", exercise_name: "Pull Ups" }] }]
    }]
  });
  assert.equal(preview.entries[0]?.volume, "6 sets", "an interval's sets count, round by round");
  // A one-set step's rest is the move to the next step, and in a superset the
  // only place that move is written, so the summary Coach reads back states it.
  assert.equal(
    preview.entries[0]?.stepsSummary,
    "3x (Dumbbell Bench Press 10 reps @ 40 kg (30 sec rest), Pull Ups 10 reps @ 40 kg (30 sec rest))"
  );
  assert.equal(
    formatEntryStepsSummary({
      key: "no-rest",
      name: "No rest",
      sport: "strength",
      steps: [{ ...bench("training"), rest_value: 0 }]
    }),
    "Dumbbell Bench Press 10 reps @ 40 kg",
    "a one-set step with no rest says none"
  );
}

assert.throws(() => parsePace("4:70/km"), /Could not parse pace/);

const preview = buildPlanPreview("draft-1", {
  name: "Test Week",
  workouts: [
    {
      key: "easy-mon",
      name: "Easy Run",
      distance_km: 7,
      schedule_date: "20991201"
    }
  ]
});
assert.equal(preview.draftId, "draft-1");
assert.equal(preview.entries.length, 1);
assert.equal(preview.entries[0]?.volume, "7.00 km");
assert.ok(preview.entries[0]?.source);

const imperialPreview = buildPlanPreview("draft-imperial", {
  name: "Imperial Week",
  workouts: [
    {
      key: "five-mile-run",
      name: "Five mile run",
      distance_km: 8.04672,
      schedule_date: "20991201"
    },
    {
      key: "hundred-yard-swim",
      name: "Hundred yard swim",
      sport: "swim",
      steps: [{
        kind: "training",
        target_type: "distance",
        target_distance_meters: 91.44
      }],
      schedule_date: "20991202"
    }
  ]
}, { unitSystem: "imperial" });
assert.equal(imperialPreview.entries[0]?.volume, "5.00 mi");
assert.equal(imperialPreview.entries[1]?.volume, "100 yd");
assert.ok(imperialPreview.entries.every((entry) => entry.source));

const strengthPreview = buildPlanPreview("draft-strength", {
  name: "Push plan",
  workouts: [{
    key: "push",
    name: "Push day",
    sport: "strength",
    steps: [{
      kind: "training",
      exercise_id: "bench-press",
      exercise_name: "Bench Press",
      target_type: "reps",
      target_reps: 8,
      sets: 4,
      rest_type: 1,
      rest_value: 90,
      intensity: { type: "weight", mode: "weight", value: 70, unit: "kg" }
    }]
  }]
});
assert.equal(strengthPreview.entries[0]?.volume, "4 sets");
assert.equal(
  strengthPreview.entries[0]?.stepsSummary,
  "Bench Press 4 × 8 reps @ 70 kg (90 sec rest)"
);

const reset = resetProgramForCreate({
  id: "old",
  idInPlan: "99",
  name: "Test",
  exercises: [{ id: 5, groupId: "0" }]
});
assert.equal(reset.id, "0");
assert.equal((reset.exercises)[0]?.id, "1");

// A step that states no target takes its sport's default rather than
// refusing. Every arm of `resolveRunTarget` throws on a missing figure, so
// this is what lets the coach write `{"kind": "warmup"}` and mean it.
const defaulted = buildWorkoutPayload(
  "Untargeted",
  [{ kind: "warmup" }, { kind: "training" }, { kind: "rest" }, { kind: "cooldown" }],
  "run"
);
const defaultedSteps = defaulted.exercises;
// targetType 2 is time, 5 is distance; 10 minutes of warm-up in COROS seconds.
assert.equal(defaultedSteps[0]?.targetType, 2);
assert.equal(defaultedSteps[0]?.targetValue, 600);
assert.equal(defaultedSteps[2]?.targetValue, 120, "a rest is two minutes");
assert.equal(defaultedSteps[3]?.targetValue, 600);

// Inside a repeat a step is one rep, and so is its rest: the group is what
// makes the session, so a training step there does not take twenty minutes.
const repeated = buildWorkoutPayload(
  "Untargeted intervals",
  [{ repeat: 5, steps: [{ kind: "training" }, { kind: "rest" }] }],
  "run"
);
const [, rep, repRest] = repeated.exercises;
assert.equal(rep?.targetType, 5, "a rep is a distance");
assert.equal(rep?.targetValue, 40000, "400 m, in COROS centimetres");
assert.equal(repRest?.targetValue, 90, "the rest between reps is ninety seconds, not two minutes");

// A Strength step takes the figures its movement implies.
const defaultedStrength = buildWorkoutPayload(
  "Untargeted strength",
  [{ kind: "training", exercise_name: "Barbell Deadlift", exercise_id: "1" }],
  "strength"
);
assert.equal(defaultedStrength.exercises[0]?.targetType, 3, "reps");
assert.equal(defaultedStrength.exercises[0]?.targetValue, 6);

// Naming a target type and omitting its figure is still a half-written step.
assert.throws(
  () => buildWorkoutPayload(
    "Half-written",
    [{ kind: "training", target_type: "distance" }],
    "run"
  ),
  /target_distance_meters/
);

console.log("coros workout builder tests passed");
