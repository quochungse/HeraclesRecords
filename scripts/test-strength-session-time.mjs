import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const {
  DEFAULT_SECONDS_PER_REP,
  formatStrengthTiming,
  setPaceFromSessions,
  strengthSessionTiming
} = await import(`${pathToFileURL(path.join(repoRoot, "dist-electron", "strengthSessionTime.js")).href}?cacheBust=${Date.now()}`);

const set = (reps, workSec, extra = {}) => ({ reps, workSec, restSec: 60, weightKg: 0, calories: 0, ...extra });
const exercise = (externalId, corosKey, entries, extra = {}) => ({
  nameKey: corosKey, corosKey, externalId, corosExerciseType: 2, sets: entries.length, totalReps: 0, entries, ...extra
});
const session = (exercises) => ({ activityId: "a", sportType: 402, detail: { exercises } });

// A movement's pace is the median seconds a rep of its own sets, by id and key alike.
{
  const pace = setPaceFromSessions([
    session([
      exercise("hip", "T1289", [set(24, 102), set(24, 70)]),
      exercise("rest", "T1123", [set(0, 60, { timed: true })], { corosExerciseType: 4 }),
      exercise("plank", "T1368", [set(0, 30, { timed: true })])
    ]),
    session([exercise("hip", "T1289", [set(30, 120)]), exercise("press", "T1016", [set(10, 0)])])
  ]);
  assert.equal(pace.byMovement.get("hip"), 4); // 4.25, 2.92, 4.0 → median 4.0
  assert.equal(pace.byMovement.get("T1289"), 4);
  assert.equal(pace.byMovement.has("T1123"), false, "a rest lap is no set");
  assert.equal(pace.byMovement.has("plank"), false, "a hold has no reps");
  assert.equal(pace.byMovement.has("press"), false, "a set with no clock says nothing");
  assert.equal(pace.fallback, 4);
  assert.equal(pace.fallbackRecorded, true);
}

// Only the latest twelve sets of a movement count.
{
  const recent = Array.from({ length: 12 }, () => set(10, 50));
  const old = Array.from({ length: 12 }, () => set(10, 200));
  const pace = setPaceFromSessions([session([exercise("row", "T1053", recent)]), session([exercise("row", "T1053", old)])]);
  assert.equal(pace.byMovement.get("row"), 5);
}

// Nothing recorded: the default pace, said to be assumed.
{
  const pace = setPaceFromSessions([]);
  assert.equal(pace.fallback, DEFAULT_SECONDS_PER_REP);
  assert.equal(pace.fallbackRecorded, false);
}

const pace = {
  byMovement: new Map([["hip", 3.6], ["T1216", 4.5]]),
  fallback: 4.2,
  fallbackRecorded: true
};

// A session: every set's rest counts, the session's very last is not taken.
{
  const workout = {
    sport: "strength",
    steps: [
      { kind: "training", target_type: "reps", target_reps: 24, sets: 2, rest_value: 30, exercise_id: "x", exercise_name: "T1216" },
      { kind: "training", target_type: "time", target_duration_seconds: 30, sets: 4, rest_value: 30, exercise_name: "Copenhagen Plank" },
      { kind: "rest", target_type: "time", target_duration_seconds: 60, name: "Chuyen bai" },
      { kind: "training", target_type: "reps", target_reps: 30, sets: 2, rest_value: 45, exercise_id: "hip", exercise_name: "Hip Thrust" },
      { kind: "training", target_type: "reps", target_reps: 10, sets: 3, rest_value: 90, exercise_id: "new", exercise_name: "Pull Ups" }
    ]
  };
  const timing = strengthSessionTiming(workout, pace);
  // Sets: 2×108 + 4×30 + 2×108 + 3×42 = 678; rest: 2×30 + 4×30 + 60 + 2×45 + 3×90 − 90 = 510.
  assert.equal(Math.round(timing.setSeconds), 678);
  assert.equal(timing.restSeconds, 510);
  assert.equal(Math.round(timing.totalSeconds), 1188);
  assert.equal(timing.steps[0].label, "T1216", "a movement with no name of its own goes by its key");
  assert.equal(timing.steps[3].assumedPace, false);
  assert.equal(timing.steps[4].assumedPace, true);

  const text = formatStrengthTiming(timing);
  assert.match(text, /^≈20 min: 11 min of sets, 9 min of rest\./);
  assert.match(text, /Hip Thrust 2 × \(1:50 \+ 0:45\)/);
  assert.match(text, /Copenhagen Plank 4 × \(0:30 \+ 0:30\)/);
  assert.match(text, /rest step 1:00/);
  assert.match(text, /Pull Ups 3 × \(0:40\* \+ 1:30\)/);
  assert.match(text, /\* none recorded: 4\.2 s a rep, their pace across movements/);
}

// A calendar session read back names its steps: the step's name leads.
{
  const timing = strengthSessionTiming(
    { sport: "strength", steps: [{ kind: "training", target_type: "reps", target_reps: 10, rest_value: 60, exercise_id: "hip", exercise_name: "T1289", name: "Hip Thrust" }] },
    pace
  );
  assert.equal(timing.steps[0].label, "Hip Thrust");
}

// A superset counts each round; an open step is not counted, and says so.
{
  const timing = strengthSessionTiming(
    {
      sport: "strength",
      steps: [
        { repeat: 3, steps: [
          { kind: "training", target_type: "reps", target_reps: 10, rest_value: 0, exercise_id: "hip" },
          { kind: "training", target_type: "open", rest_value: 60, exercise_name: "Farmer Carry" }
        ] }
      ]
    },
    pace
  );
  assert.equal(timing.steps[0].sets, 3);
  assert.equal(timing.setSeconds, 108);
  assert.equal(timing.restSeconds, 120);
  assert.match(formatStrengthTiming(timing), /Farmer Carry 3 × \(open \+ 1:00\).*open steps not counted/);
}

// Another sport has no strength timing.
assert.equal(strengthSessionTiming({ sport: "run", steps: [{ kind: "training", target_type: "time", target_duration_seconds: 600 }] }, pace), undefined);
assert.equal(strengthSessionTiming({ sport: "strength", steps: [] }, pace), undefined);

console.log("strength session time tests passed");
