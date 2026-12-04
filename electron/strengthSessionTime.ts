/**
 * How long a strength session takes, worked out for Coach to read: each
 * movement's set beside the rest after it, the rest steps between movements,
 * and the whole session. COROS keeps its own estimate of a saved program
 * (`estimatedTime`) as one figure, and the app's own arithmetic counts a set
 * of reps at nothing, so a draft had no time at all and no figure said that a
 * 1:50 set was followed by 30 s of rest.
 *
 * A set of reps takes the athlete's own pace on that movement — the median
 * seconds a rep of their latest recorded sets, the time on the watch from the
 * set's start to its lap, setup included — and a movement they have no sets of
 * takes their pace across every movement. Free of `node:` imports.
 */
import type { PlanWorkoutEntryInput, RunWorkoutCreateStep, StrengthSession } from "./types";

/** Seconds a rep takes, by movement: COROS exercise id and COROS key alike. */
export interface SetPace {
  byMovement: ReadonlyMap<string, number>;
  /** For a movement with no recorded sets. */
  fallback: number;
  /** Whether `fallback` is the athlete's own pace rather than the default. */
  fallbackRecorded: boolean;
}

/** A rep with nothing recorded at all: the athletes' sets here run 3.5–6 s a rep, setup included. */
export const DEFAULT_SECONDS_PER_REP = 4;
/** The latest sets a movement's pace is the median of. */
const SETS_PER_MOVEMENT = 12;

function median(values: readonly number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The athlete's pace by movement, from sessions newest first. */
export function setPaceFromSessions(sessions: readonly StrengthSession[]): SetPace {
  const samples = new Map<string, number[]>();
  const all: number[] = [];
  for (const session of sessions) {
    for (const exercise of session.detail?.exercises ?? []) {
      if (exercise.corosExerciseType === 4) continue;
      const keys = [exercise.externalId, exercise.corosKey].filter((key): key is string => Boolean(key));
      for (const set of exercise.entries ?? []) {
        if (set.timed || !(set.reps > 0) || !(set.workSec > 0)) continue;
        const seconds = set.workSec / set.reps;
        all.push(seconds);
        for (const key of keys) {
          const list = samples.get(key) ?? [];
          if (list.length < SETS_PER_MOVEMENT) list.push(seconds);
          samples.set(key, list);
        }
      }
    }
  }
  const byMovement = new Map<string, number>();
  for (const [key, list] of samples) byMovement.set(key, median(list)!);
  const own = median(all);
  return { byMovement, fallback: own ?? DEFAULT_SECONDS_PER_REP, fallbackRecorded: own !== undefined };
}

export interface StrengthStepTiming {
  label: string;
  /** A rest step between movements has no sets. */
  rest: boolean;
  sets: number;
  /** One set's work; absent for an open set or a rest step. */
  setSeconds?: number;
  /** The rest after each set, or a rest step's length. */
  restSeconds: number;
  /** A set of reps of a movement the athlete has no recorded sets of. */
  assumedPace: boolean;
  /** A set or rest step with no length to count. */
  open: boolean;
}

export interface StrengthSessionTiming {
  totalSeconds: number;
  setSeconds: number;
  restSeconds: number;
  steps: StrengthStepTiming[];
  pace: SetPace;
}

function stepLabel(step: RunWorkoutCreateStep): string {
  // A movement goes by the name given it where there is one (a calendar
  // session read back names its steps), else by the movement itself.
  const name = step.name?.trim();
  if (step.exercise_id && name) return name;
  return step.exercise_name?.trim() || name || (step.kind === "rest" ? "rest" : step.kind ?? "set");
}

function stepTiming(step: RunWorkoutCreateStep, rounds: number, pace: SetPace): StrengthStepTiming {
  const timed = step.target_type === "time" && (step.target_duration_seconds ?? 0) > 0;
  if (step.kind === "rest") {
    return {
      label: stepLabel(step),
      rest: true,
      sets: 0,
      restSeconds: timed ? step.target_duration_seconds! : 0,
      assumedPace: false,
      open: !timed
    };
  }
  const reps = step.target_type === "reps" ? step.target_reps ?? 0 : 0;
  const known = [step.exercise_id, step.exercise_name?.trim().toUpperCase()]
    .map((key) => (key ? pace.byMovement.get(key) : undefined))
    .find((value) => value !== undefined);
  const setSeconds = timed ? step.target_duration_seconds! : reps > 0 ? reps * (known ?? pace.fallback) : undefined;
  return {
    label: stepLabel(step),
    rest: false,
    sets: Math.max(1, step.sets ?? 1) * rounds,
    ...(setSeconds !== undefined ? { setSeconds } : {}),
    restSeconds: Math.max(0, step.rest_value ?? 0),
    assumedPace: !timed && reps > 0 && known === undefined,
    open: setSeconds === undefined
  };
}

/**
 * A strength session's time, or undefined for any other sport. The watch rests
 * after a step's last set too — that is the move to the next step — so every
 * set's rest counts but the session's very last, where the athlete stops.
 */
export function strengthSessionTiming(
  workout: Pick<PlanWorkoutEntryInput, "sport" | "steps">,
  pace: SetPace
): StrengthSessionTiming | undefined {
  if (workout.sport !== "strength" || !workout.steps?.length) return undefined;
  const steps: StrengthStepTiming[] = [];
  for (const node of workout.steps) {
    if ("steps" in node) {
      const rounds = Math.max(1, node.repeat);
      for (const step of node.steps) steps.push(stepTiming(step, rounds, pace));
    } else {
      steps.push(stepTiming(node, 1, pace));
    }
  }
  let setSeconds = 0;
  let restSeconds = 0;
  for (const step of steps) {
    if (step.rest) {
      restSeconds += step.restSeconds;
      continue;
    }
    setSeconds += step.sets * (step.setSeconds ?? 0);
    restSeconds += step.sets * step.restSeconds;
  }
  const last = steps[steps.length - 1];
  if (last && !last.rest) restSeconds -= last.restSeconds;
  return { totalSeconds: setSeconds + restSeconds, setSeconds, restSeconds: Math.max(0, restSeconds), steps, pace };
}

/** m:ss, to five seconds: a set's time is no closer than that. */
function clock(seconds: number): string {
  const total = Math.round(seconds / 5) * 5;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

/**
 * The timing as a line Coach reads: the whole, then each movement's set and
 * the rest after it in step order. "*" marks a set at the assumed pace.
 */
export function formatStrengthTiming(timing: StrengthSessionTiming): string {
  const parts = timing.steps.map((step) => {
    if (step.rest) return step.open ? "rest step (open)" : `rest step ${clock(step.restSeconds)}`;
    const set = step.setSeconds === undefined ? "open" : `${clock(step.setSeconds)}${step.assumedPace ? "*" : ""}`;
    return `${step.label} ${step.sets} × (${set} + ${clock(step.restSeconds)})`;
  });
  const notes = [
    "Set times from the athlete's recorded sets on that movement",
    timing.steps.some((step) => step.assumedPace)
      ? `* none recorded: ${timing.pace.fallback.toFixed(1)} s a rep, ${timing.pace.fallbackRecorded ? "their pace across movements" : "assumed"}`
      : undefined,
    timing.steps.some((step) => step.open) ? "open steps not counted" : undefined
  ].filter(Boolean);
  return (
    `≈${minutes(timing.totalSeconds)}: ${minutes(timing.setSeconds)} of sets, ${minutes(timing.restSeconds)} of rest. ` +
    `Each set + the rest after it: ${parts.join("; ")}. ${notes.join("; ")}.`
  );
}
