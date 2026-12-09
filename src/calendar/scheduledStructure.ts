import type {
  RunWorkoutEditorDraft,
  RunWorkoutEditorStep,
  RunWorkoutEditorTarget,
  TrainingHubScheduledExercise,
  TrainingHubScheduledWorkoutEntry,
  UnitSystem,
  WorkoutExerciseOption,
  WorkoutIntensityInput
} from "../../electron/types";
import {
  POUNDS_PER_KILOGRAM,
  formatDistanceValue,
  formatElevationValue,
  kilogramsToDisplayWeight,
  kmhToDisplaySpeed,
  speedUnit,
  weightUnit
} from "../units/units";
import { decodeCorosIntensity } from "../../electron/workoutCapabilities";
import { markFigure, type FigureMark } from "../../electron/workoutFigures";
import { workoutIntensityText } from "../i18n/workoutWords";
import { sameExerciseName } from "../training/exerciseNames";
import { formatCount, formatDecimal, messageRecord, plural, t } from "../i18n/core";

/**
 * View-model builder for the scheduled-workout detail panel. Prefers the raw
 * COROS program payload (step kinds, repeat groups, pace/HR intensity) and
 * falls back to the pre-parsed exercise list when the payload is missing.
 */

export type ScheduledStepKind =
  | "warmup"
  | "training"
  | "rest"
  | "cooldown"
  | "sendOff";

export interface ScheduledStepView {
  id: string;
  kind: ScheduledStepKind;
  /** The movement, for a step that is one; otherwise the step's own name or its kind. */
  name: string;
  /**
   * The name the step was given, when it is a movement named in words of its
   * own ("KĐ Bench 40 kg", "Bench 60 kg 4x6-10") that say more than the
   * movement's. Drawn under the movement, never in its place.
   */
  label?: string;
  /**
   * What was written for the step (its `overview`), read in full only here:
   * the watch never shows it, and COROS's phone app only on a movement. Not
   * COROS's own text for the row — a `sid_…` key, or a movement's catalog line.
   */
  note?: string;
  /** Compact target text — "800 m", "10:00", "12 reps", "Open". */
  targetLabel?: string;
  /** Intensity text decoded from the raw payload — "140–150 bpm", "5:00–5:10/km". */
  intensityLabel?: string;
  /** Bar-chart magnitude: meters for distance targets, seconds for time. */
  magnitude?: number;
  magnitudeType?: "distance" | "time";
  /**
   * The COROS catalog id this step's exercise came from, where there is one.
   * A surface that holds the exercise catalog uses it to reach the movement's
   * demonstration clip; one that does not simply has no media to draw.
   */
  exerciseId?: string;
  /** Strength metadata. */
  sets?: number;
  reps?: number;
  weight?: number;
  weightUnit?: "kg" | "lb";
  /**
   * Seconds rested after each set. Only a timed rest (COROS's `restType` 1)
   * is carried: 3 is "none" and 0 is climbing's, and neither is a pause.
   */
  restSeconds?: number;
}

export interface ScheduledRepeatView {
  type: "repeat";
  id: string;
  name: string;
  repeat: number;
  steps: ScheduledStepView[];
  /** Aggregate magnitude of ONE repetition (dominant unit across children). */
  magnitude?: number;
  magnitudeType?: "distance" | "time";
}

export type ScheduledNodeView =
  | { type: "step"; step: ScheduledStepView }
  | ScheduledRepeatView;

export interface ScheduledStructureTotals {
  distanceMeters?: number;
  durationSeconds?: number;
  /** Leaf steps (repeat children counted once each). */
  stepCount: number;
  /** Of those, the steps written in time — `durationSeconds` is the whole session only when this is all of them. */
  timedSteps: number;
  /** And the steps written in distance, which `distanceMeters` is the whole session for only when this is all of them. */
  distanceSteps: number;
  repeatGroups: number;
}

export interface ScheduledStructureView {
  nodes: ScheduledNodeView[];
  totals: ScheduledStructureTotals;
  /** Where the structure came from — raw COROS payload or parsed exercises. */
  source: "raw" | "parsed";
}

const EXERCISE_TYPE_TO_KIND: Record<number, ScheduledStepKind> = {
  1: "warmup",
  2: "training",
  3: "cooldown",
  4: "rest",
  5: "sendOff"
};

const FRIENDLY_KIND_NAME = messageRecord<ScheduledStepKind>({
  warmup: "workout.step.warmup",
  training: "workout.step.training",
  rest: "workout.step.rest",
  cooldown: "workout.step.cooldown",
  sendOff: "workout.step.sendOff"
});

/** The names this app writes for a step nobody named, as COROS stores them. */
const STORED_KIND_NAME: Record<ScheduledStepKind, string> = {
  warmup: "Warm Up", // i18n-ignore: a stored name, matched
  training: "Training", // i18n-ignore: a stored name, matched
  rest: "Rest", // i18n-ignore: a stored name, matched
  cooldown: "Cool Down", // i18n-ignore: a stored name, matched
  sendOff: "Send-off" // i18n-ignore: a stored name, matched
};

function finiteNumber(value: unknown): number | undefined {
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function formatStepTimeLabel(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function formatStepDistanceLabel(
  meters: number,
  unitSystem: UnitSystem,
  swim = false
): string {
  if (unitSystem === "imperial" || swim) {
    return formatDistanceValue(meters, unitSystem, {
      swim,
      digits: swim ? 0 : meters >= 16_093.44 ? 1 : 2
    });
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  return `${formatDecimal(km, km >= 10 ? 1 : 2)} km`;
}

interface ParsedTarget {
  label?: string;
  magnitude?: number;
  magnitudeType?: "distance" | "time";
}

/** Mirror of the editor's parseTarget — COROS schedule distances are centimeters. */
function parseRawTarget(
  exercise: Record<string, unknown>,
  kind: ScheduledStepKind,
  unitSystem: UnitSystem,
  swim: boolean
): ParsedTarget {
  const targetType = finiteNumber(exercise.targetType);
  const targetValue = finiteNumber(exercise.targetValue) ?? 0;

  switch (targetType) {
    case 1:
      return { label: t("workout.open") };
    case 2:
      return targetValue > 0
        ? {
            label: formatStepTimeLabel(targetValue),
            magnitude: targetValue,
            magnitudeType: "time"
          }
        : { label: t("workout.open") };
    case 3:
      return { label: plural("workout.reps", Math.round(targetValue)) };
    case 5: {
      const meters = targetValue / 100;
      return meters > 0
        ? {
            label: formatStepDistanceLabel(meters, unitSystem, swim),
            magnitude: meters,
            magnitudeType: "distance"
          }
        : { label: t("workout.open") };
    }
    case 6:
      return { label: t("units.trainingLoadShort", { value: Math.round(targetValue) }) };
    case 7:
      return kind === "rest"
        ? { label: t("workout.untilBpm", { bpm: Math.round(targetValue) }) }
        : { label: `${Math.round(targetValue)} bpm` };
    case 8:
      return {
        label: t("workout.gain", { value: formatElevationValue(targetValue / 100, unitSystem, "0") })
      };
    case 9:
      return { label: plural("workout.routes", Math.round(targetValue)) };
    default:
      return {};
  }
}

interface DecodedIntensity {
  label?: string;
  weightValue?: number;
  weightUnit?: "kg" | "lb";
}

function decodeIntensity(
  exercise: Record<string, unknown>,
  unitSystem: UnitSystem
): DecodedIntensity {
  try {
    const { intensity } = decodeCorosIntensity(exercise);
    return localizeIntensity(intensity, unitSystem);
  } catch {
    return {};
  }
}

/**
 * One intensity, in the reader's own units.
 *
 * Split out of `decodeIntensity` so the editor draft can spend it too: a draft
 * carries the same `WorkoutIntensityInput` the COROS payload decodes to, and a
 * second formatter beside this one is how the day drawer and the library view
 * would start disagreeing about what a pace means.
 */
function localizeIntensity(
  intensity: WorkoutIntensityInput,
  unitSystem: UnitSystem
): DecodedIntensity {
  if (intensity.type === "none") {
    return {};
  }
  if (intensity.type === "pace" || intensity.type === "effortPace") {
    const formatted = workoutIntensityText({
      ...intensity,
      displayUnit: unitSystem === "imperial" ? "mi" : "km"
    });
    return { label: formatted };
  }
  if (intensity.type === "speed") {
    const lowKmh = intensity.unit === "mph" ? intensity.low * 1.609344 : intensity.low;
    const highKmh = intensity.unit === "mph" ? intensity.high * 1.609344 : intensity.high;
    const formatted = workoutIntensityText({
      ...intensity,
      low: kmhToDisplaySpeed(lowKmh, unitSystem),
      high: kmhToDisplaySpeed(highKmh, unitSystem),
      unit: speedUnit(unitSystem)
    });
    return { label: formatted };
  }
  if (intensity.type === "weight" && intensity.mode === "weight") {
    // COROS writes a weight of 0 for an exercise with no load prescribed —
    // it has `bodyweight` for the other case — so "0.0 kg" on the row is not
    // a figure, it is the absence of one.
    if (!(intensity.value > 0)) {
      return {};
    }
    const weightValue = intensity.unit === "lb"
      ? intensity.value / POUNDS_PER_KILOGRAM
      : intensity.value;
    const displayWeight = kilogramsToDisplayWeight(weightValue, unitSystem);
    const formatted = workoutIntensityText({
      ...intensity,
      value: Number(displayWeight.toFixed(1)),
      unit: weightUnit(unitSystem)
    });
    return {
      label: formatted,
      weightValue,
      weightUnit: "kg"
    };
  }
  const formatted = workoutIntensityText(intensity);
  const label = formatted;
  return { label };
}

/** A set's rest when it is a timed one; see `ScheduledStepView.restSeconds`. */
function timedRest(
  kind: ScheduledStepKind,
  restType: number | undefined,
  restValue: number | undefined
): Pick<ScheduledStepView, "restSeconds"> {
  if (kind !== "training" || (restType !== undefined && restType !== 1)) return {};
  return restValue !== undefined && restValue > 0 ? { restSeconds: Math.round(restValue) } : {};
}

function friendlyStepName(rawName: string, kind: ScheduledStepKind): string {
  const trimmed = rawName.trim();
  // COROS template steps carry opaque names like "T3001" — swap in the kind.
  if (!trimmed || /^T\d+$/i.test(trimmed) || trimmed === STORED_KIND_NAME[kind]) {
    return FRIENDLY_KIND_NAME[kind];
  }
  return trimmed;
}

/**
 * A movement step's title and the name it was given.
 *
 * The movement is the step's identity — its clip, its muscles, its history —
 * so it is the title whenever it is known: the catalog's name, else the
 * movement words the step carries (`exerciseName`, a plan step's resolved
 * name). A name of the step's own (Coach writes "KĐ Bench 40 kg" for a warm-up
 * set, "A1 …" for a superset's first half) is kept as `label` when it says
 * more than the movement's name; a key, the kind's stored name and the
 * movement's own words are not names of its own. A step with no movement is
 * drawn as before, by its own name or its kind.
 */
function stepTitle(
  ownName: string,
  movement: string | undefined,
  kind: ScheduledStepKind
): Pick<ScheduledStepView, "name" | "label"> {
  const own = ownName.trim();
  const title = movement?.trim() && !/^[TS]\d+$/i.test(movement.trim()) ? movement.trim() : undefined;
  if (!title) return { name: friendlyStepName(own, kind) };
  const named = own && !isKindName(own) && !sameExerciseName(own, title);
  return { name: title, ...(named ? { label: own } : {}) };
}

/** The catalog fields a step view reads: the movement's name, and its row's own text. */
type CatalogEntry = Pick<WorkoutExerciseOption, "name" | "rowOverview">;

/**
 * A step's note: its `overview` when someone wrote it, not when it is what
 * COROS put there — a `sid_…` key, or the movement row's own line of text
 * (`rowOverview`, T1016's Chinese), which a step carries when nobody wrote.
 */
function stepNote(overview: unknown, entry: CatalogEntry | undefined): string | undefined {
  const note = typeof overview === "string" ? overview.trim() : "";
  if (!note || /^sid_[a-z0-9_]+$/i.test(note) || note === entry?.rowOverview) return undefined;
  return note;
}

/**
 * A name nobody gave: a key, a kind as COROS stores it or as it is drawn, or a
 * plan step's bare kind ("warmup").
 */
function isKindName(name: string): boolean {
  if (/^[TS]\d+$/i.test(name)) return true;
  return (Object.keys(STORED_KIND_NAME) as ScheduledStepKind[]).some((kind) =>
    sameExerciseName(name, kind) ||
    sameExerciseName(name, STORED_KIND_NAME[kind]) ||
    sameExerciseName(name, FRIENDLY_KIND_NAME[kind])
  );
}

function parseRawStep(
  exercise: Record<string, unknown>,
  index: number,
  unitSystem: UnitSystem,
  swim: boolean,
  exercises?: ReadonlyMap<string, CatalogEntry>
): ScheduledStepView {
  const exerciseType = finiteNumber(exercise.exerciseType) ?? 2;
  const kind = EXERCISE_TYPE_TO_KIND[exerciseType] ?? "training";
  const target = parseRawTarget(exercise, kind, unitSystem, swim);
  const intensity = decodeIntensity(exercise, unitSystem);
  const id =
    exercise.id !== undefined ? String(exercise.id) : `step-${index}`;
  const targetType = finiteNumber(exercise.targetType);
  const targetValue = finiteNumber(exercise.targetValue) ?? 0;

  // COROS keeps the catalog id of the movement a step was built from on
  // `originId`; `id` is the step's own. "0" is its way of saying none.
  const originId = exercise.originId === undefined || exercise.originId === null
    ? undefined
    : String(exercise.originId);
  const catalogEntry = originId && originId !== "0"
    ? exercises?.get(originId)
    : undefined;
  const note = stepNote(exercise.overview, catalogEntry);

  // A raw step carries no movement words but the catalog's: until it is in
  // hand the step's own name stands alone, as COROS stores it.
  return {
    id,
    kind,
    ...stepTitle(String(exercise.name ?? ""), catalogEntry?.name, kind),
    ...(note ? { note } : {}),
    targetLabel: target.label,
    intensityLabel: intensity.label,
    magnitude: target.magnitude,
    magnitudeType: target.magnitudeType,
    ...(originId && originId !== "0" ? { exerciseId: originId } : {}),
    sets: finiteNumber(exercise.sets),
    reps: targetType === 3 && targetValue > 0 ? Math.round(targetValue) : undefined,
    weight: intensity.weightValue,
    weightUnit: intensity.weightUnit,
    ...timedRest(kind, finiteNumber(exercise.restType), finiteNumber(exercise.restValue))
  };
}

function dominantMagnitude(
  steps: ScheduledStepView[]
): Pick<ScheduledRepeatView, "magnitude" | "magnitudeType"> {
  const distance = steps
    .filter((step) => step.magnitudeType === "distance")
    .reduce((sum, step) => sum + (step.magnitude ?? 0), 0);
  const time = steps
    .filter((step) => step.magnitudeType === "time")
    .reduce((sum, step) => sum + (step.magnitude ?? 0), 0);
  if (distance > 0) {
    return { magnitude: distance, magnitudeType: "distance" };
  }
  if (time > 0) {
    return { magnitude: time, magnitudeType: "time" };
  }
  return {};
}

function buildFromRawProgram(
  program: Record<string, unknown>,
  unitSystem: UnitSystem,
  swim: boolean,
  catalog?: ReadonlyMap<string, CatalogEntry>
): ScheduledNodeView[] {
  const rawExercises = Array.isArray(program.exercises)
    ? program.exercises
        .map(objectRecord)
        .filter((item): item is Record<string, unknown> => Boolean(item))
    : [];
  const exercises = [...rawExercises].sort(
    (left, right) =>
      (finiteNumber(left.sortNo) ?? 0) - (finiteNumber(right.sortNo) ?? 0)
  );

  const groupedIds = new Set(
    exercises
      .filter((exercise) => Boolean(exercise.isGroup))
      .map((exercise) => (exercise.id !== undefined ? String(exercise.id) : ""))
      .filter(Boolean)
  );
  const consumed = new Set<Record<string, unknown>>();
  const nodes: ScheduledNodeView[] = [];

  exercises.forEach((exercise, index) => {
    if (consumed.has(exercise)) {
      return;
    }
    const id = exercise.id !== undefined ? String(exercise.id) : "";

    if (Boolean(exercise.isGroup)) {
      const children = exercises.filter(
        (candidate) =>
          !candidate.isGroup && String(candidate.groupId ?? "") === id
      );
      children.forEach((child) => consumed.add(child));
      const steps = children.map((child, childIndex) =>
        parseRawStep(child, childIndex, unitSystem, swim, catalog)
      );
      const repeat = Math.max(
        1,
        Math.min(99, Math.round(finiteNumber(exercise.sets) ?? 1))
      );
      nodes.push({
        type: "repeat",
        id: id || `group-${index}`,
        name: String(exercise.name ?? "Repeat"), // i18n-ignore: COROS's own name for a group
        repeat,
        steps,
        ...dominantMagnitude(steps)
      });
      consumed.add(exercise);
      return;
    }

    const groupId = String(exercise.groupId ?? "");
    if (groupId && groupId !== "0" && groupedIds.has(groupId)) {
      return; // child consumed by its group
    }
    nodes.push({
      type: "step",
      step: parseRawStep(exercise, index, unitSystem, swim, catalog)
    });
    consumed.add(exercise);
  });

  return nodes;
}

/** Name-based kind guess for the pre-parsed fallback path. */
function classifyParsedExercise(name: string): ScheduledStepKind {
  const normalized = name.trim().toLowerCase();
  if (/warm[\s-]?up/.test(normalized)) {
    return "warmup";
  }
  if (/cool[\s-]?down/.test(normalized)) {
    return "cooldown";
  }
  if (/\b(rest|recover|recovery)\b/.test(normalized)) {
    return "rest";
  }
  return "training";
}

function magnitudeFromLabel(
  label?: string
): Pick<ScheduledStepView, "magnitude" | "magnitudeType"> {
  if (!label) {
    return {};
  }
  const kmMatch = label.match(/([\d.]+)\s*km/i);
  if (kmMatch) {
    const km = Number(kmMatch[1]);
    if (Number.isFinite(km) && km > 0) {
      return { magnitude: km * 1000, magnitudeType: "distance" };
    }
  }
  const mMatch = label.match(/([\d.]+)\s*m\b/i);
  if (mMatch && !/min|gain/i.test(label)) {
    const meters = Number(mMatch[1]);
    if (Number.isFinite(meters) && meters > 0) {
      return { magnitude: meters, magnitudeType: "distance" };
    }
  }
  const timeMatch = label.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (timeMatch) {
    const hours = Number(timeMatch[1] ?? 0);
    const minutes = Number(timeMatch[2]);
    const seconds = Number(timeMatch[3]);
    const total = hours * 3600 + minutes * 60 + seconds;
    if (total > 0) {
      return { magnitude: total, magnitudeType: "time" };
    }
  }
  return {};
}

/**
 * The main process writes a parsed target in English ("12 reps", "180 load",
 * `formatScheduledExerciseTarget`); the two it words itself are said again in
 * the language on screen. A time ("0:45") and COROS's own intensity text are
 * drawn as they came.
 */
function parsedTargetLabel(label?: string): string | undefined {
  const reps = label ? /^(\d+) reps$/.exec(label) : null;
  if (reps) return plural("workout.reps", Number(reps[1]));
  const load = label ? /^(\d+) load$/.exec(label) : null;
  if (load) return t("units.trainingLoadShort", { value: formatCount(Number(load[1])) });
  return label;
}

function buildFromParsedExercises(
  exercises: TrainingHubScheduledExercise[],
  unitSystem: UnitSystem,
  swim: boolean
): ScheduledNodeView[] {
  return exercises.map((exercise, index) => {
    const magnitude = magnitudeFromLabel(exercise.targetLabel);
    return {
      type: "step" as const,
      step: {
      id: `parsed-${index}`,
      kind: classifyParsedExercise(exercise.name),
      name: exercise.name,
      targetLabel:
        magnitude.magnitudeType === "distance" && magnitude.magnitude
          ? formatStepDistanceLabel(magnitude.magnitude, unitSystem, swim)
          : parsedTargetLabel(exercise.targetLabel),
      ...magnitude,
      sets: exercise.sets,
      reps: exercise.reps,
      weight: exercise.weight,
      weightUnit: exercise.weight !== undefined ? "kg" : undefined
      }
    };
  });
}

function computeTotals(nodes: ScheduledNodeView[]): ScheduledStructureTotals {
  let distanceMeters = 0;
  let durationSeconds = 0;
  let stepCount = 0;
  let timedSteps = 0;
  let distanceSteps = 0;
  let repeatGroups = 0;

  const accumulate = (step: ScheduledStepView, factor: number) => {
    stepCount += 1;
    if (step.magnitudeType === "distance" && step.magnitude) {
      distanceMeters += step.magnitude * factor;
      distanceSteps += 1;
    } else if (step.magnitudeType === "time" && step.magnitude) {
      durationSeconds += step.magnitude * factor;
      timedSteps += 1;
    }
  };

  for (const node of nodes) {
    if (node.type === "step") {
      accumulate(node.step, 1);
    } else {
      repeatGroups += 1;
      for (const step of node.steps) {
        accumulate(step, node.repeat);
      }
    }
  }

  return {
    distanceMeters: distanceMeters > 0 ? distanceMeters : undefined,
    durationSeconds: durationSeconds > 0 ? durationSeconds : undefined,
    stepCount,
    timedSteps,
    distanceSteps,
    repeatGroups
  };
}

export function buildScheduledWorkoutView(
  entry: Pick<
    TrainingHubScheduledWorkoutEntry,
    "exercises" | "rawProgram" | "sportType"
  >,
  unitSystem: UnitSystem,
  /**
   * The COROS exercise catalog, keyed by id — see `buildEditorDraftView`. A
   * scheduled strength session carries the same localization keys a library
   * one does, so without this the day drawer read "Training" once per
   * exercise while the Calendar's workout view named every one of them.
   */
  exercises?: ReadonlyMap<string, CatalogEntry>
): ScheduledStructureView {
  const rawProgram = objectRecord(entry.rawProgram);
  const hasRawExercises =
    rawProgram !== undefined &&
    Array.isArray(rawProgram.exercises) &&
    rawProgram.exercises.length > 0;

  const swim = Number(entry.sportType) === 3;
  const nodes = hasRawExercises
    ? buildFromRawProgram(rawProgram, unitSystem, swim, exercises)
    : buildFromParsedExercises(entry.exercises ?? [], unitSystem, swim);

  return {
    nodes,
    totals: computeTotals(nodes),
    source: hasRawExercises ? "raw" : "parsed"
  };
}

/**
 * What one exercise asks for, in one line: the sets, and what each set holds.
 *
 * `targetLabel` already says what a set is — "12 reps", "0:45", "Open" — so
 * the set count multiplies that rather than the reps alone. Built from `reps`
 * only, the line was empty for every timed exercise and every open one, and
 * the set count appeared on neither.
 */
export function liftSchemeLabel(step: ScheduledStepView): string | undefined {
  const sets = Math.max(1, Math.round(step.sets ?? 1));
  const per = step.targetLabel ?? (step.reps ? plural("workout.reps", step.reps) : undefined);
  if (!per) {
    return sets > 1 ? plural("workout.sets", sets) : undefined;
  }
  return sets > 1 ? `${sets} × ${per}` : per;
}

/**
 * The pause after each set — "Rest 1:30" — beside the scheme. Stated for a
 * single set too: there it is the pause before the next exercise.
 */
export function liftRestLabel(step: ScheduledStepView): string | undefined {
  return step.restSeconds
    ? t("workout.view.rest", { time: formatStepTimeLabel(step.restSeconds) })
    : undefined;
}

/**
 * The same view, built from an editor draft instead of a COROS payload.
 *
 * A library workout is only ever read through the editor's document, which
 * hands back a draft rather than the raw program — so without this the
 * Calendar had no way to show one except as the edit form with its controls
 * switched off. The draft carries exactly what the raw path parses out, in
 * decoded form, so the mapping is a rename rather than a second reading of
 * COROS: `targetType: 5` has already become `{ type: "distance", meters }`,
 * and the intensity is already a `WorkoutIntensityInput`.
 *
 * Distances are metres here, not the centimetres the schedule payload uses.
 */
export function buildEditorDraftView(
  draft: Pick<RunWorkoutEditorDraft, "nodes" | "sport">,
  unitSystem: UnitSystem,
  /**
   * The COROS exercise catalog, keyed by id. A strength step's own
   * `exerciseName` is a localization key — the live library answers `T1041`
   * for a bench press — so without the catalog every exercise in a session
   * reads as the step kind, which is the same word nine times.
   *
   * Typed by the two fields it reads (the name, and the row's own text a
   * step's note is told from), so the caller passes the catalog it already
   * holds rather than building a second map beside it.
   */
  exercises?: ReadonlyMap<string, CatalogEntry>
): ScheduledStructureView {
  const swim = draft.sport === "swim";
  const nodes: ScheduledNodeView[] = draft.nodes.map((node, index) => {
    if (node.nodeType === "step") {
      return {
        type: "step",
        step: draftStepView(node, index, unitSystem, swim, exercises)
      };
    }
    const steps = node.steps.map((step, childIndex) =>
      draftStepView(step, childIndex, unitSystem, swim, exercises)
    );
    return {
      type: "repeat",
      id: node.id,
      name: node.name,
      repeat: Math.max(1, Math.round(node.repeat)),
      steps,
      ...dominantMagnitude(steps)
    };
  });

  return { nodes, totals: computeTotals(nodes), source: "raw" };
}

function draftStepView(
  step: RunWorkoutEditorStep,
  index: number,
  unitSystem: UnitSystem,
  swim: boolean,
  exercises?: ReadonlyMap<string, CatalogEntry>
): ScheduledStepView {
  const target = draftTargetView(step.target, step.kind, unitSystem, swim);
  const intensity = localizeIntensity(step.intensity, unitSystem);
  // A strength step read from COROS has the kind ("Training") or a name of
  // its own for `name`, and its `exerciseName` is a COROS key or that same
  // name; a plan's step has the movement's words there. So the catalog is
  // asked first, then `exerciseName`, and `stepTitle` turns a key into the
  // kind rather than showing it.
  const catalogEntry = step.exerciseId
    ? exercises?.get(step.exerciseId)
    : undefined;
  const note = stepNote(step.overview, catalogEntry);

  return {
    id: step.id || `step-${index}`,
    kind: step.kind,
    ...stepTitle(step.name, catalogEntry?.name ?? step.exerciseName, step.kind),
    ...(note ? { note } : {}),
    targetLabel: target.label,
    intensityLabel: intensity.label,
    magnitude: target.magnitude,
    magnitudeType: target.magnitudeType,
    ...(step.exerciseId ? { exerciseId: step.exerciseId } : {}),
    sets: step.sets,
    reps: step.target.type === "reps" ? step.target.count : undefined,
    weight: intensity.weightValue,
    weightUnit: intensity.weightUnit,
    ...timedRest(step.kind, step.restType, step.restValue)
  };
}

function draftTargetView(
  target: RunWorkoutEditorTarget,
  kind: ScheduledStepKind,
  unitSystem: UnitSystem,
  swim: boolean
): ParsedTarget {
  switch (target.type) {
    case "time":
      return target.seconds > 0
        ? {
            label: formatStepTimeLabel(target.seconds),
            magnitude: target.seconds,
            magnitudeType: "time"
          }
        : { label: t("workout.open") };
    case "distance":
      return target.meters > 0
        ? {
            label: formatStepDistanceLabel(target.meters, unitSystem, swim),
            magnitude: target.meters,
            magnitudeType: "distance"
          }
        : { label: t("workout.open") };
    case "load":
      return { label: t("units.trainingLoadShort", { value: Math.round(target.load) }) };
    case "hrRecovery":
      return kind === "rest"
        ? { label: t("workout.untilBpm", { bpm: Math.round(target.bpm) }) }
        : { label: `${Math.round(target.bpm)} bpm` };
    case "reps":
      return { label: plural("workout.reps", Math.round(target.count)) };
    case "elevationGain":
      return { label: t("workout.gain", { value: formatElevationValue(target.meters, unitSystem, "0") }) };
    case "routes":
      return { label: plural("workout.routes", Math.round(target.count)) };
    case "open":
    default:
      return { label: t("workout.open") };
  }
}

/**
 * What a planned workout asks for, as one phrase: its distance, then its
 * time — the session's own figures (`plannedSessionFigures`), never a sum of
 * some of its steps — and only then the main process's `volume` string, which
 * is the answer for a strength workout, where sets are the volume.
 */
export function formatPlannedVolume(
  /*
   * Typed by the two figures it reads rather than by `ScheduledStructureTotals`,
   * so the calendar can pass the `PlannedTargets` it already computed while
   * pairing instead of rebuilding the whole structure view for a chip.
   */
  totals: Pick<ScheduledStructureTotals, "distanceMeters" | "durationSeconds"> & {
    /** How each is known (`PlannedTargets`): "≈" worked out, "+" only at least. */
    distanceMark?: FigureMark;
    durationMark?: FigureMark;
  },
  unitSystem: UnitSystem,
  swim: boolean,
  /* Lazy: COROS's string is only formatted when the steps had nothing to say. */
  fallback: () => string
): string {
  if (totals.distanceMeters) {
    return markFigure(formatStepDistanceLabel(totals.distanceMeters, unitSystem, swim), totals.distanceMark);
  }
  if (totals.durationSeconds) {
    return markFigure(formatStepTimeLabel(totals.durationSeconds), totals.durationMark, "end");
  }
  return fallback();
}
