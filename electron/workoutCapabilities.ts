import type {
  RunWorkoutEditorStepKind,
  RunWorkoutEditorStep,
  RunWorkoutEditorTarget,
  RunWorkoutEditorDraft,
  WorkoutClimbSystem,
  WorkoutEditorContext,
  WorkoutFtpPreset,
  WorkoutHeartRateBasis,
  WorkoutHeartRatePreset,
  WorkoutIntensityInput,
  WorkoutExerciseMedia,
  WorkoutExerciseOption,
  WorkoutPacePreset,
  WorkoutSport,
  WorkoutSwimStroke,
  WorkoutZone
} from "./types";
import {
  COROS_NAME_MAX_BYTES,
  COROS_PLAN_DESCRIPTION_MAX_BYTES,
  COROS_WORKOUT_DESCRIPTION_MAX_BYTES,
  COROS_STEP_DESCRIPTION_MAX_BYTES,
  corosTextLimitError
} from "./corosTextLimits";

export type WorkoutIntensityType = Exclude<WorkoutIntensityInput["type"], "lthrPercent">;
export type WorkoutTargetType = RunWorkoutEditorTarget["type"];

export interface SportCapability {
  sport: WorkoutSport;
  sportType: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  label: string;
  pbVersion: number;
  referExercise: Readonly<Record<string, unknown>>;
  stepKinds: readonly RunWorkoutEditorStepKind[];
  targets: readonly WorkoutTargetType[];
  restTargets: readonly WorkoutTargetType[];
  intensities: readonly WorkoutIntensityType[];
  defaultIntensity: WorkoutIntensityInput;
  requiresExercise?: boolean;
  supportsPoolLength?: boolean;
  supportsGradingSystem?: boolean;
}

const STANDARD_KINDS = ["warmup", "training", "rest", "cooldown"] as const;
const ENDURANCE_TARGETS = ["time", "distance", "load", "open"] as const;
const ENDURANCE_REST_TARGETS = [
  "time",
  "distance",
  "load",
  "hrRecovery",
  "open"
] as const;
const RUN_INTENSITIES = [
  "none",
  "heartRate",
  "heartRatePercent",
  "thresholdPacePercent",
  "pace",
  "effortPacePercent",
  "effortPace",
  "power",
  "cadence"
] as const;

const HYROX_FUNCTIONAL_INTENSITIES: Readonly<Record<number, readonly WorkoutIntensityType[]>> = {
  1: ["cadence", "rpe", "none"],
  2: ["weight", "rpe"],
  3: ["weight", "rpe"],
  4: ["weight", "rpe"],
  5: ["cadence", "rpe", "none"],
  6: ["weight", "rpe"],
  7: ["weight", "rpe"],
  8: ["weight", "rpe"],
  11: ["weight", "rpe"]
};

const HYROX_FUNCTIONAL_TARGETS: Readonly<Record<number, readonly WorkoutTargetType[]>> = {
  1: ["distance", "time", "open"],
  2: ["distance", "time", "open"],
  3: ["distance", "time", "open"],
  4: ["distance", "reps", "time", "open"],
  5: ["distance", "time", "open"],
  6: ["distance", "time", "open"],
  7: ["distance", "time", "open"],
  8: ["reps", "time", "open"]
};

export const WORKOUT_SPORT_CAPABILITIES: Readonly<Record<WorkoutSport, SportCapability>> = {
  run: {
    sport: "run",
    sportType: 1,
    label: "Run",
    pbVersion: 2,
    referExercise: { intensityType: 0, hrType: 0, valueType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: ENDURANCE_TARGETS,
    restTargets: ENDURANCE_REST_TARGETS,
    intensities: RUN_INTENSITIES,
    defaultIntensity: { type: "none" }
  },
  bike: {
    sport: "bike",
    sportType: 2,
    label: "Bike",
    pbVersion: 2,
    referExercise: { intensityType: 0, hrType: 0, valueType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: ENDURANCE_TARGETS,
    restTargets: ENDURANCE_REST_TARGETS,
    intensities: [
      "none",
      "heartRate",
      "heartRatePercent",
      "ftpPercent",
      "speed",
      "power",
      "cadence"
    ],
    defaultIntensity: { type: "none" }
  },
  swim: {
    sport: "swim",
    sportType: 3,
    label: "Pool Swim",
    pbVersion: 2,
    referExercise: { intensityType: 0, hrType: 0 },
    stepKinds: [...STANDARD_KINDS, "sendOff"],
    targets: ENDURANCE_TARGETS,
    restTargets: ENDURANCE_REST_TARGETS,
    intensities: ["none", "swimStroke"],
    defaultIntensity: { type: "swimStroke", stroke: "freestyle" },
    supportsPoolLength: true
  },
  strength: {
    sport: "strength",
    sportType: 4,
    label: "Strength",
    pbVersion: 2,
    referExercise: { intensityType: 0, hrType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: ["reps", "time", "open"],
    restTargets: ["time", "hrRecovery", "open"],
    intensities: ["none", "weight"],
    defaultIntensity: { type: "weight", mode: "bodyweight" },
    requiresExercise: true
  },
  trailRun: {
    sport: "trailRun",
    sportType: 5,
    label: "Trail Run",
    pbVersion: 4,
    referExercise: { intensityType: 0, hrType: 0, valueType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: [...ENDURANCE_TARGETS, "elevationGain"],
    restTargets: [...ENDURANCE_REST_TARGETS, "elevationGain"],
    intensities: RUN_INTENSITIES,
    defaultIntensity: { type: "none" }
  },
  indoorClimb: {
    sport: "indoorClimb",
    sportType: 6,
    label: "Indoor Climb",
    pbVersion: 7,
    referExercise: { intensityType: 10, hrType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: ["routes", "time", "open"],
    restTargets: ["routes", "time", "open"],
    intensities: ["climbGrade"],
    defaultIntensity: { type: "climbGrade", system: "yds", relativeToOnsight: 0 },
    supportsGradingSystem: true
  },
  bouldering: {
    sport: "bouldering",
    sportType: 7,
    label: "Bouldering",
    pbVersion: 7,
    referExercise: { intensityType: 10, hrType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: ["routes", "time", "open"],
    restTargets: ["routes", "time", "open"],
    intensities: ["climbGrade"],
    defaultIntensity: { type: "climbGrade", system: "vScale", relativeToOnsight: 0 },
    supportsGradingSystem: true
  },
  xcSki: {
    sport: "xcSki",
    sportType: 8,
    label: "XC Ski",
    pbVersion: 9,
    referExercise: { intensityType: 0, hrType: 0, valueType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: [...ENDURANCE_TARGETS, "elevationGain"],
    restTargets: [...ENDURANCE_REST_TARGETS, "elevationGain"],
    intensities: ["none", "heartRate", "heartRatePercent", "speed"],
    defaultIntensity: { type: "none" }
  },
  hyrox: {
    sport: "hyrox",
    sportType: 9,
    label: "Hybrid Fitness",
    pbVersion: 9,
    referExercise: { intensityType: 0, hrType: 0, valueType: 0 },
    stepKinds: STANDARD_KINDS,
    targets: [...ENDURANCE_TARGETS, "reps"],
    restTargets: ["time", "hrRecovery", "open"],
    intensities: [...RUN_INTENSITIES, "weight", "rpe", "speed"],
    defaultIntensity: { type: "none" },
    requiresExercise: true
  }
};

export const WORKOUT_SPORTS = Object.keys(WORKOUT_SPORT_CAPABILITIES) as WorkoutSport[];

/**
 * A zone's percentage band, written the way COROS writes it.
 *
 * The first zone of a family is "under X" and the last is "over Y" — COROS
 * stores the last one's ceiling as a sentinel (404 bpm, 900 W, a 2:44/km
 * pace), so a zone that printed both bounds would be printing a number nobody
 * can reach.
 */
export function zoneOptionLabel(
  definition: { label: string; low: number; high: number },
  index: number,
  total: number,
  configured?: WorkoutZone
): string {
  const openEnd = configured?.openEnd
    ?? (index === 0 ? "low" : index === total - 1 ? "high" : undefined);
  const band = zonePercentLabel({
    index: index + 1,
    id: 0,
    key: "",
    label: definition.label,
    lowPercent: configured?.lowPercent ?? definition.low,
    highPercent: configured?.highPercent ?? definition.high,
    ...(openEnd ? { openEnd } : {})
  });
  return `${definition.label} · ${band}`;
}

export function zonePercentLabel(zone: WorkoutZone): string {
  if (zone.openEnd === "low") return `<${zone.highPercent}%`;
  if (zone.openEnd === "high") return `>${Math.max(0, zone.lowPercent - 1)}%`;
  return `${zone.lowPercent}-${zone.highPercent}%`;
}

export interface WorkoutExerciseResolution {
  match?: Record<string, unknown>;
  candidates: string[];
}

function humanizeExerciseOverview(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const normalized = value.trim().replace(/^sid_[a-z]+_/i, "");
  if (normalized === value.trim()) return "";
  return normalized
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toLocaleUpperCase())
    .trim();
}

export function workoutExerciseName(row: Record<string, unknown>): string {
  const codePattern = /^[TS]\d+$/i;
  for (const key of ["displayName", "exerciseName", "nameText", "name"]) {
    const value = row[key];
    if (typeof value !== "string" || !value.trim()) continue;
    const humanizedName = humanizeExerciseOverview(value);
    if (humanizedName) return humanizedName;
    if (!codePattern.test(value.trim())) return value.trim();
  }
  const overviewName = humanizeExerciseOverview(row.overview);
  if (overviewName) return overviewName;
  const rawName = row.name;
  if (typeof rawName === "string" && rawName.trim()) return rawName.trim();
  return "";
}

export function workoutExerciseId(row: Record<string, unknown>): string | undefined {
  const value = row.originId ?? row.exerciseId ?? row.id;
  return value === undefined || value === null || String(value).trim() === ""
    ? undefined
    : String(value);
}

export function normalizeWorkoutExerciseName(value: string): string {
  const singularize = (token: string): string => {
    if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
    if (token.length > 4 && /(ches|shes|xes|zes)$/.test(token)) return token.slice(0, -2);
    if (token.length > 3 && token.endsWith("s") && !/(ss|us|is)$/.test(token)) {
      return token.slice(0, -1);
    }
    return token;
  };
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(singularize)
    .join(" ");
}

function workoutExerciseNameTokens(value: string): string[] {
  return normalizeWorkoutExerciseName(value).split(" ").filter(Boolean);
}

function workoutExerciseTokenKey(value: string): string {
  return [...new Set(workoutExerciseNameTokens(value))].sort().join(" ");
}

/**
 * Token-aware similarity for user/AI exercise phrasing. COROS frequently puts
 * equipment at the end ("Chest Press Machine") while natural language puts it
 * first ("machine chest press"), so ordered substring matching is insufficient.
 */
export function workoutExerciseNameSimilarity(
  requestedName: string,
  catalogName: string
): number {
  const requested = [...new Set(workoutExerciseNameTokens(requestedName))];
  const candidate = [...new Set(workoutExerciseNameTokens(catalogName))];
  if (requested.length === 0 || candidate.length === 0) return 0;
  if (workoutExerciseTokenKey(requestedName) === workoutExerciseTokenKey(catalogName)) {
    return 1;
  }

  const candidateTokens = new Set(candidate);
  const overlap = requested.filter((token) => candidateTokens.has(token)).length;
  if (overlap === 0) return 0;
  const recall = overlap / requested.length;
  const precision = overlap / candidate.length;
  const orderedRequested = normalizeWorkoutExerciseName(requestedName);
  const orderedCandidate = normalizeWorkoutExerciseName(catalogName);
  const containmentBonus =
    orderedRequested.includes(orderedCandidate) || orderedCandidate.includes(orderedRequested)
      ? 0.08
      : 0;
  return Math.min(0.99, recall * 0.68 + precision * 0.32 + containmentBonus);
}

const COROS_EXERCISE_IMAGE_PREFIX = "/source/exercise_img/";
const COROS_EXERCISE_VIDEO_PREFIX = "/source/exercise_gif/";

function officialCorosExerciseMediaUrl(
  value: unknown,
  kind: "cover" | "video"
): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.hostname !== "s3.coros.com") return undefined;
    const expectedPrefix = kind === "cover"
      ? COROS_EXERCISE_IMAGE_PREFIX
      : COROS_EXERCISE_VIDEO_PREFIX;
    if (!url.pathname.startsWith(expectedPrefix)) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function mediaUrlList(value: unknown, kind: "cover" | "video"): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((entry) => officialCorosExerciseMediaUrl(entry, kind))
    .filter((entry): entry is string => Boolean(entry));
}

function videoInfoRows(value: unknown): Record<string, unknown>[] {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed)
    ? parsed.filter(
      (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object"
    )
    : [];
}

export function workoutExerciseMedia(row: Record<string, unknown>): WorkoutExerciseMedia[] {
  const structured = videoInfoRows(row.videoInfos).flatMap((entry) => {
    const coverUrl = officialCorosExerciseMediaUrl(entry.coverUrl, "cover");
    const videoUrl = officialCorosExerciseMediaUrl(entry.videoUrl, "video");
    return coverUrl || videoUrl ? [{ ...(coverUrl ? { coverUrl } : {}), ...(videoUrl ? { videoUrl } : {}) }] : [];
  });
  const coverUrls = [...new Set([
    officialCorosExerciseMediaUrl(row.thumbnailUrl, "cover"),
    officialCorosExerciseMediaUrl(row.sourceUrl, "cover"),
    ...mediaUrlList(row.coverUrlArrStr, "cover")
  ].filter((entry): entry is string => Boolean(entry)))];
  const videoUrls = [...new Set([
    ...mediaUrlList(row.videoUrlArrStr, "video"),
    officialCorosExerciseMediaUrl(row.videoUrl, "video")
  ].filter((entry): entry is string => Boolean(entry)))];
  const merged = [...structured];
  const count = Math.max(coverUrls.length, videoUrls.length);
  for (let index = 0; index < count; index += 1) {
    const coverUrl = coverUrls[index];
    const videoUrl = videoUrls[index];
    if (coverUrl || videoUrl) merged.push({ ...(coverUrl ? { coverUrl } : {}), ...(videoUrl ? { videoUrl } : {}) });
  }
  return [...new Map(merged.map((entry) => [
    `${entry.coverUrl ?? ""}|${entry.videoUrl ?? ""}`,
    entry
  ])).values()];
}

/**
 * The muscle codes COROS files a movement under: `muscle` is the ones it works
 * hardest, `muscleRelevance` every one that takes part. Both arrive as arrays
 * of small integers (the Training Hub's own muscle table); anything else — a
 * row without them, a non-array — is an empty list rather than a guess.
 */
export function workoutExerciseMuscles(
  row: Record<string, unknown>
): { primary: number[]; involved: number[] } {
  const codes = (value: unknown): number[] =>
    Array.isArray(value)
      ? [...new Set(
        value.map(Number).filter((code) => Number.isInteger(code) && code > 0)
      )]
      : [];
  return { primary: codes(row.muscle), involved: codes(row.muscleRelevance) };
}

/**
 * What a catalog row says about how a movement is loaded: its equipment codes,
 * whether it counts reps (`targetType` 3) or holds for time (2), and the
 * default working weight COROS attaches to it. Each is left out when the row
 * does not state it.
 */
export function workoutExerciseLoading(
  row: Record<string, unknown>
): { equipment: number[]; targetType?: number; defaultLoad?: number } {
  const equipment = Array.isArray(row.equipment)
    ? [...new Set(row.equipment.map(Number).filter((code) => Number.isInteger(code) && code > 0))]
    : [];
  const targetType = Number(row.targetType);
  const defaultLoad = Number(row.intensityValue);
  return {
    equipment,
    ...(Number.isInteger(targetType) && targetType > 0 ? { targetType } : {}),
    ...(Number.isFinite(defaultLoad) && row.intensityValue != null ? { defaultLoad } : {})
  };
}

/**
 * One catalog row as the picker, the Exercises Library and a workout's reader
 * take it, or nothing for a row with no id or name. Node-free, so the
 * screenshot demo reads its saved catalogue through the same door.
 */
export function workoutExerciseOption(row: Record<string, unknown>): WorkoutExerciseOption | undefined {
  const id = workoutExerciseId(row);
  const name = workoutExerciseName(row);
  if (!id || !name) return undefined;
  const kind = typeof row.exerciseKind === "string" && row.exerciseKind.trim()
    ? Number(row.exerciseKind)
    : row.exerciseKind;
  const exerciseKind = typeof kind === "number" && Number.isFinite(kind) ? kind : undefined;
  const media = workoutExerciseMedia(row);
  const thumbnailUrl = media.find((entry) => entry.coverUrl)?.coverUrl;
  const muscles = workoutExerciseMuscles(row);
  const loading = workoutExerciseLoading(row);
  const corosKey = typeof row.name === "string" && /^[TS]\d+$/i.test(row.name.trim())
    ? row.name.trim()
    : undefined;
  const rowOverview = typeof row.overview === "string" && !/^sid_[a-z0-9_]+$/i.test(row.overview.trim())
    ? row.overview.trim()
    : "";
  return {
    id,
    name,
    ...(exerciseKind !== undefined ? { exerciseKind } : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(media.length ? { media } : {}),
    ...(corosKey ? { corosKey } : {}),
    ...(muscles.primary.length ? { primaryMuscles: muscles.primary } : {}),
    ...(muscles.involved.length ? { involvedMuscles: muscles.involved } : {}),
    ...(loading.equipment.length ? { equipmentCodes: loading.equipment } : {}),
    ...(loading.targetType !== undefined ? { targetType: loading.targetType } : {}),
    ...(loading.defaultLoad !== undefined ? { defaultLoad: loading.defaultLoad } : {}),
    ...(rowOverview ? { rowOverview } : {})
  };
}

export function resolveWorkoutExerciseName(
  catalog: readonly Record<string, unknown>[],
  requestedName: string
): WorkoutExerciseResolution {
  const literal = (value: string): string => value.trim().toLocaleLowerCase();
  const queryLiteral = literal(requestedName);
  const query = normalizeWorkoutExerciseName(requestedName);
  if (!query) return { candidates: [] };
  const literalExact = catalog.filter(
    (row) => literal(workoutExerciseName(row)) === queryLiteral
  );
  const canonicalExact = catalog.filter((row) => {
    const candidate = normalizeWorkoutExerciseName(workoutExerciseName(row));
    return candidate === query || candidate.replace(/\s/g, "") === query.replace(/\s/g, "");
  });
  const tokenExact = catalog.filter(
    (row) => workoutExerciseTokenKey(workoutExerciseName(row)) === workoutExerciseTokenKey(requestedName)
  );
  const ranked = catalog
    .map((row) => ({
      row,
      score: workoutExerciseNameSimilarity(requestedName, workoutExerciseName(row))
    }))
    .filter(({ score }) => score >= 0.48)
    .sort(
      (left, right) =>
        right.score - left.score ||
        workoutExerciseName(left.row).localeCompare(workoutExerciseName(right.row))
    )
    .map(({ row }) => row);
  const matches = literalExact.length
    ? literalExact
    : canonicalExact.length
      ? canonicalExact
      : tokenExact.length
        ? tokenExact
        : ranked;
  const unique = [...new Map(
    matches.map((row) => [workoutExerciseId(row) ?? workoutExerciseName(row), row])
  ).values()];
  return {
    ...(unique.length === 1 ? { match: unique[0] } : {}),
    candidates: unique.slice(0, 8).map(workoutExerciseName).filter(Boolean)
  };
}

export function workoutSportFromType(value: unknown): WorkoutSport | undefined {
  const sportType = Number(value);
  return WORKOUT_SPORTS.find(
    (sport) => WORKOUT_SPORT_CAPABILITIES[sport].sportType === sportType
  );
}

export function workoutSportType(sport: WorkoutSport | undefined): SportCapability["sportType"] {
  return WORKOUT_SPORT_CAPABILITIES[sport ?? "run"].sportType;
}

export function requiredWorkoutPbVersion(
  sport: WorkoutSport,
  exercises: readonly Record<string, unknown>[],
  current = 0
): number {
  let version = Math.max(current, WORKOUT_SPORT_CAPABILITIES[sport].pbVersion);
  if (exercises.some((exercise) => finiteNumber(exercise.intensityType) === 8)) {
    version = Math.max(version, 3);
  }
  if (exercises.some((exercise) => [6, 7].includes(finiteNumber(exercise.intensityCustom) ?? 0))) {
    version = Math.max(version, 5);
  }
  if (exercises.some((exercise) => finiteNumber(exercise.intensityType) === 9)) {
    version = Math.max(version, 6);
  }
  if (
    sport === "swim" &&
    exercises.some((exercise) =>
      (finiteNumber(exercise.intensityType) === 5 && finiteNumber(exercise.intensityValue) === 6) ||
      finiteNumber(exercise.exerciseType) === 5 ||
      (finiteNumber(exercise.exerciseType) === 2 && finiteNumber(exercise.subType) === 1)
    )
  ) {
    version = Math.max(version, 8);
  }
  if (sport === "xcSki" || sport === "hyrox") version = Math.max(version, 9);
  return version;
}

/*
 * The zone tables COROS ships, used when an account has none of its own.
 *
 * Read off the COROS app's own Settings screens on 2026-09-22 (Max HR 190,
 * resting 52, LTHR 168, threshold pace 5'22", FTP 180) and checked back
 * against the `/account/query` payload each screen is drawn from.
 *
 * Two things to keep straight.
 *
 * **COROS names its zones twice.** The Max HR family is the old consumer
 * wording — Warm Up, Fat Burn, Aerobic — and every other family uses the
 * training wording — Aerobic Endurance, Aerobic Power, Threshold, Anaerobic
 * Endurance, Anaerobic Power. This file used the first set for all three
 * heart-rate families, so on Heart Rate Reserve and LTHR five of the six
 * zones carried a name COROS gives to a different zone: what COROS calls
 * Threshold was labelled "Aerobic Endurance", two bands below. A threshold
 * session prescribed as an easy one is the worst way for this to be wrong.
 *
 * **The first zone is open below and the last is open above.** COROS writes
 * them "<50%" and ">90%", so the low bound of the first and the high bound of
 * the last are presentation only; `openEnd` on a `WorkoutZone` carries that.
 *
 * `id` is what travels to COROS as `intensityCustom`. It is deliberately left
 * as it was: nothing in this repo establishes where the numbering came from,
 * and renaming a zone does not touch it, while guessing at it would send a
 * workout to the watch in the wrong band.
 */
export const HEART_RATE_PRESETS: Readonly<Record<
  WorkoutHeartRateBasis,
  readonly { preset: WorkoutHeartRatePreset; id: number; label: string; low: number; high: number }[]
>> = {
  maxHr: [
    { preset: "recovery", id: 6, label: "Recovery", low: 0, high: 50 },
    { preset: "warmUp", id: 1, label: "Warm Up", low: 50, high: 60 },
    { preset: "fatBurn", id: 2, label: "Fat Burn", low: 61, high: 70 },
    { preset: "aerobic", id: 3, label: "Aerobic", low: 71, high: 80 },
    { preset: "threshold", id: 4, label: "Threshold", low: 81, high: 90 },
    { preset: "anaerobic", id: 5, label: "Anaerobic", low: 91, high: 100 }
  ],
  reserve: [
    { preset: "recovery", id: 6, label: "Recovery", low: 0, high: 59 },
    { preset: "aerobicEndurance", id: 1, label: "Aerobic Endurance", low: 59, high: 74 },
    { preset: "aerobicPower", id: 2, label: "Aerobic Power", low: 75, high: 84 },
    { preset: "threshold", id: 3, label: "Threshold", low: 85, high: 88 },
    { preset: "anaerobicEndurance", id: 4, label: "Anaerobic Endurance", low: 89, high: 95 },
    { preset: "anaerobicPower", id: 5, label: "Anaerobic Power", low: 96, high: 100 }
  ],
  lthr: [
    { preset: "recovery", id: 6, label: "Recovery", low: 0, high: 80 },
    { preset: "aerobicEndurance", id: 1, label: "Aerobic Endurance", low: 80, high: 90 },
    { preset: "aerobicPower", id: 2, label: "Aerobic Power", low: 91, high: 95 },
    { preset: "threshold", id: 3, label: "Threshold", low: 96, high: 102 },
    { preset: "anaerobicEndurance", id: 4, label: "Anaerobic Endurance", low: 103, high: 106 },
    { preset: "anaerobicPower", id: 5, label: "Anaerobic Power", low: 107, high: 120 }
  ]
};

/**
 * Running pace zones, as percentages of threshold **speed** — so a higher
 * percentage is a faster pace, and the band COROS puts the threshold itself
 * in ends at 102%.
 *
 * Every row of this table was wrong (0-77 / 78-87 / 88-94 / 95-108 / 109-118 /
 * 119-200), and because `parseWorkoutEditorContext` asked for `ltspZone` under
 * two names COROS does not use, this table — not the athlete's zones — is what
 * the workout builder drew for every pace target it has ever shown.
 */
export const PACE_PRESETS: readonly {
  preset: WorkoutPacePreset;
  id: number;
  label: string;
  low: number;
  high: number;
}[] = [
  { preset: "recovery", id: 7, label: "Recovery", low: 0, high: 69 },
  { preset: "aerobicEndurance", id: 1, label: "Aerobic Endurance", low: 69, high: 82 },
  { preset: "aerobicPower", id: 2, label: "Aerobic Power", low: 83, high: 91 },
  { preset: "threshold", id: 3, label: "Threshold", low: 92, high: 102 },
  { preset: "anaerobicEndurance", id: 5, label: "Anaerobic Endurance", low: 103, high: 113 },
  { preset: "anaerobicPower", id: 6, label: "Anaerobic Power", low: 114, high: 200 }
];

/** Cycling power zones. The only family COROS gives seven of, Sprint being the seventh. */
export const FTP_PRESETS: readonly {
  preset: WorkoutFtpPreset;
  id: number;
  label: string;
  low: number;
  high: number;
}[] = [
  { preset: "recovery", id: 1, label: "Recovery", low: 0, high: 56 },
  { preset: "aerobicEndurance", id: 2, label: "Aerobic Endurance", low: 56, high: 75 },
  { preset: "aerobicPower", id: 3, label: "Aerobic Power", low: 76, high: 90 },
  { preset: "threshold", id: 4, label: "Threshold", low: 91, high: 105 },
  { preset: "anaerobicEndurance", id: 5, label: "Anaerobic Endurance", low: 106, high: 120 },
  { preset: "anaerobicPower", id: 6, label: "Anaerobic Power", low: 121, high: 150 },
  { preset: "sprint", id: 7, label: "Sprint", low: 151, high: 300 }
];

export const SWIM_STROKE_IDS: Readonly<Record<WorkoutSwimStroke, number>> = {
  notSet: 0,
  freestyle: 1,
  breaststroke: 2,
  backstroke: 3,
  butterfly: 4,
  drills: 6,
  individualMedley: 7,
  mix: 255
};

export const CLIMB_SYSTEM_IDS: Readonly<Record<WorkoutClimbSystem, number>> = {
  yds: 1,
  french: 2,
  vScale: 7,
  font: 8,
  uiaa: 9,
  ewbank: 10
};

export const CLIMB_GRADES: Readonly<Record<WorkoutClimbSystem, readonly string[]>> = {
  yds: [
    "5.6", "5.7", "5.8", "5.9", "5.10a", "5.10b", "5.10c", "5.10d",
    "5.11a", "5.11b", "5.11c", "5.11d", "5.12a", "5.12b", "5.12c", "5.12d",
    "5.13a", "5.13b", "5.13c", "5.13d", "5.14a", "5.14b", "5.14c", "5.14d", "5.15a"
  ],
  french: [
    "4a", "4b", "4c", "5a", "5b", "5c", "6a", "6a+", "6b", "6b+", "6c", "6c+",
    "7a", "7a+", "7b", "7b+", "7c", "7c+", "8a", "8a+", "8b", "8b+", "8c", "8c+",
    "9a", "9a+", "9b", "9b+"
  ],
  uiaa: ["IV", "V", "VI", "VI+", "VII-", "VII", "VII+", "VIII-", "VIII", "VIII+", "IX-", "IX", "IX+", "X-", "X", "X+", "XI-", "XI", "XI+", "XII-", "XII"],
  ewbank: Array.from({ length: 28 }, (_, index) => String(index + 12)),
  vScale: Array.from({ length: 18 }, (_, index) => `V${index}`),
  font: ["4", "4+", "5", "5+", "6A", "6A+", "6B", "6B+", "6C", "6C+", "7A", "7A+", "7B", "7B+", "7C", "7C+", "8A", "8A+", "8B", "8B+", "8C", "8C+", "9A"]
};

const HR_TYPE: Readonly<Record<WorkoutHeartRateBasis, number>> = {
  maxHr: 1,
  reserve: 2,
  lthr: 3
};

function finiteNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function range(low: number, high: number): [number, number] {
  return [Math.min(low, high), Math.max(low, high)];
}

export function decodeCorosPercent(value: unknown): number | undefined {
  const number = finiteNumber(value);
  if (number === undefined) return undefined;
  return Math.abs(number) > 500 ? number / 1_000 : number;
}

export function encodeCorosPercent(value: number): number {
  return Math.round(value * 1_000);
}

/**
 * COROS stores a weight intensity in **grams**, the same scaling its strength
 * activity laps use (`electron/strengthDetail.ts`). Nothing in the payload says
 * so — there is no unit field to branch on, and the scale is fixed here rather
 * than sniffed. What it was read off is the live API: a 10 kg kettlebell press
 * arrives as `intensityValue: 10000`, and every weight in that plan is a
 * multiple of 1000 between 6000 and 102000.
 *
 * Taking that number for kilograms put a 10 kg press on the screen as 10,000 kg,
 * and writing kilograms into it sent COROS 10 grams. A round trip through this
 * codec cannot catch either — both halves were wrong by the same factor, so the
 * intensity test round-tripped cleanly for as long as the bug lived. The suite
 * now asserts the scale against a verbatim COROS exercise in both directions.
 *
 * **`intensityDisplayUnit` (6=kg, 7=lb) is read for the label only, and the
 * pound half of that is inferred rather than measured.** Every sample to hand
 * was an athlete on metric, so displayUnit 6; none was 7. The inference is the
 * rule the rest of this struct already follows and that the shipping pace and
 * speed paths depend on — pace is stored as seconds per kilometre ×1000 and
 * speed as km/h ×100 whether displayUnit says min/mi or mph, so the field is
 * presentation and the stored figure is canonical metric. If COROS instead
 * stores pounds ×1000 under displayUnit 7, this is wrong by one factor of
 * 2.2046 in each direction for a pound athlete: their 45 lb step would read as
 * 99.2 lb, and a 45 lb step written from here would reach the watch as 20.4 lb.
 * A round trip inside this app stays self-consistent either way, so only a
 * reading taken against the COROS app can settle it. Settling it costs one
 * capture: prescribe a known weight with the account set to pounds and read
 * back `intensityValue`. If it comes back 45000 rather than 20412, the pound
 * branches of `encodeCorosIntensity`/`decodeCorosIntensity` skip the 2.2046
 * conversion and scale by 1000 alone.
 */
const GRAMS_PER_KILOGRAM = 1_000;

function contextZones(
  context: WorkoutEditorContext | undefined,
  key: keyof WorkoutEditorContext["zones"],
  fallback: readonly { id: number; label: string; low: number; high: number }[]
): WorkoutZone[] {
  const configured = context?.zones?.[key];
  if (configured?.length) return configured;
  return fallback.map((zone, index) => ({
    index: index + 1,
    id: zone.id,
    key: String(zone.id),
    label: zone.label,
    lowPercent: zone.low,
    highPercent: zone.high
  }));
}

function findZone(
  zones: readonly WorkoutZone[],
  id: number | undefined,
  preset: string | undefined
): WorkoutZone | undefined {
  return zones.find((zone) => zone.id === id || zone.key === preset || zone.label === preset);
}

function setPercentFields(
  result: Record<string, unknown>,
  low: number,
  high: number,
  reference?: number,
  reserveResting?: number
): void {
  const [minimum, maximum] = range(low, high);
  result.intensityPercent = encodeCorosPercent(minimum);
  result.intensityPercentExtend = encodeCorosPercent(maximum);
  if (reference) {
    if (reserveResting !== undefined) {
      const reserve = reference - reserveResting;
      result.intensityValue = Math.round(reserveResting + reserve * minimum / 100);
      result.intensityValueExtend = Math.round(reserveResting + reserve * maximum / 100);
    } else {
      result.intensityValue = Math.round(reference * minimum / 100);
      result.intensityValueExtend = Math.round(reference * maximum / 100);
    }
  }
}

export function encodeCorosIntensity(
  intensity: WorkoutIntensityInput,
  context?: WorkoutEditorContext
): Record<string, unknown> {
  const result: Record<string, unknown> = {
    intensityType: 0,
    hrType: 0,
    isIntensityPercent: false,
    intensityCustom: 0,
    intensityValue: 0,
    intensityValueExtend: 0,
    intensityDisplayUnit: 0,
    intensityMultiplier: 0,
    intensityPercent: 0,
    intensityPercentExtend: 0
  };
  if (intensity.type === "none") return result;

  if (intensity.type === "heartRate") {
    const [low, high] = range(intensity.lowBpm, intensity.highBpm);
    return {
      ...result,
      intensityType: 2,
      // COROS uses 2 for absolute Heart Rate as well as HR Reserve. The percent
      // flag disambiguates the two modes. This is the issue #72 regression fix.
      hrType: 2,
      isIntensityPercent: false,
      intensityCustom: 0,
      intensityValue: Math.round(low),
      intensityValueExtend: Math.round(high)
    };
  }

  if (intensity.type === "heartRatePercent" || intensity.type === "lthrPercent") {
    const basis = intensity.type === "lthrPercent" ? "lthr" : intensity.basis;
    const definitions = HEART_RATE_PRESETS[basis];
    const zones = contextZones(context, basis, definitions);
    const preset = "preset" in intensity ? intensity.preset : undefined;
    const definition = definitions.find((entry) => entry.preset === preset);
    const selected = findZone(zones, intensity.zoneId ?? definition?.id, preset);
    const low = "lowPercent" in intensity && intensity.lowPercent !== undefined
      ? intensity.lowPercent
      : selected?.lowPercent ?? definition?.low ?? 0;
    const high = "highPercent" in intensity && intensity.highPercent !== undefined
      ? intensity.highPercent
      : selected?.highPercent ?? definition?.high ?? low;
    Object.assign(result, {
      intensityType: 2,
      hrType: HR_TYPE[basis],
      isIntensityPercent: true,
      intensityCustom: selected?.id ?? definition?.id ?? intensity.zoneId ?? 0
    });
    const reference = basis === "maxHr" ? context?.maxHr : basis === "lthr" ? context?.lthrBpm : context?.maxHr;
    setPercentFields(result, low, high, reference, basis === "reserve" ? context?.restingHr : undefined);
    return result;
  }

  if (intensity.type === "pace" || intensity.type === "effortPace") {
    const [low, high] = range(intensity.lowSecondsPerKm, intensity.highSecondsPerKm);
    return {
      ...result,
      intensityType: intensity.type === "pace" ? 3 : 8,
      intensityValue: Math.round(low * 1_000),
      intensityValueExtend: Math.round(high * 1_000),
      intensityDisplayUnit: intensity.displayUnit === "mi" ? 2 : 1,
      intensityMultiplier: 1_000
    };
  }

  if (intensity.type === "thresholdPacePercent" || intensity.type === "effortPacePercent") {
    const definition = PACE_PRESETS.find((entry) => entry.preset === intensity.preset);
    const zones = contextZones(context, "thresholdPace", PACE_PRESETS);
    const selected = findZone(zones, intensity.zoneId ?? definition?.id, intensity.preset);
    const low = intensity.lowPercent ?? selected?.lowPercent ?? definition?.low ?? 0;
    const high = intensity.highPercent ?? selected?.highPercent ?? definition?.high ?? low;
    Object.assign(result, {
      intensityType: intensity.type === "thresholdPacePercent" ? 3 : 8,
      isIntensityPercent: true,
      intensityCustom: selected?.id ?? definition?.id ?? intensity.zoneId ?? 0
    });
    setPercentFields(result, low, high);
    if (context?.thresholdPaceSecondsPerKm) {
      // Faster pace has a smaller seconds/km value.
      result.intensityValue = Math.round(context.thresholdPaceSecondsPerKm * 100 / high * 1_000);
      result.intensityValueExtend = Math.round(context.thresholdPaceSecondsPerKm * 100 / low * 1_000);
      result.intensityMultiplier = 1_000;
      result.intensityDisplayUnit = context.paceUnit === "mi" ? 2 : 1;
    }
    return result;
  }

  if (intensity.type === "ftpPercent") {
    const definition = FTP_PRESETS.find((entry) => entry.preset === intensity.preset);
    const zones = contextZones(context, "ftp", FTP_PRESETS);
    const selected = findZone(zones, intensity.zoneId ?? definition?.id, intensity.preset);
    const low = intensity.lowPercent ?? selected?.lowPercent ?? definition?.low ?? 0;
    const high = intensity.highPercent ?? selected?.highPercent ?? definition?.high ?? low;
    Object.assign(result, {
      intensityType: 9,
      isIntensityPercent: true,
      intensityCustom: selected?.id ?? definition?.id ?? intensity.zoneId ?? 0
    });
    setPercentFields(result, low, high, context?.ftp);
    return result;
  }

  if (intensity.type === "power") {
    const [low, high] = range(intensity.lowWatts, intensity.highWatts);
    return {
      ...result,
      intensityType: 6,
      intensityValue: Math.round(low),
      intensityValueExtend: Math.round(high)
    };
  }

  if (intensity.type === "speed") {
    const toKmh = (value: number) => intensity.unit === "mph" ? value * 1.609344 : value;
    const [low, high] = range(toKmh(intensity.low), toKmh(intensity.high));
    return {
      ...result,
      intensityType: 4,
      intensityValue: Math.round(low * 100),
      intensityValueExtend: Math.round(high * 100),
      intensityDisplayUnit: intensity.unit === "mph" ? 5 : 4
    };
  }

  if (intensity.type === "cadence") {
    const [low, high] = range(intensity.low, intensity.high);
    return {
      ...result,
      intensityType: 7,
      intensityValue: Math.round(low),
      intensityValueExtend: Math.round(high),
      intensityPercent: encodeCorosPercent(low),
      intensityPercentExtend: encodeCorosPercent(high)
    };
  }

  if (intensity.type === "swimStroke") {
    return { ...result, intensityType: 5, intensityValue: SWIM_STROKE_IDS[intensity.stroke] };
  }

  if (intensity.type === "weight") {
    if (intensity.mode === "bodyweight") {
      return { ...result, intensityType: 1, intensityCustom: 1 };
    }
    const kg = intensity.unit === "lb" ? intensity.value / 2.2046226218 : intensity.value;
    const grams = Math.round(kg * GRAMS_PER_KILOGRAM);
    return {
      ...result,
      intensityType: 1,
      intensityCustom: 0,
      intensityValue: grams,
      intensityValueExtend: grams,
      intensityDisplayUnit: intensity.unit === "lb" ? 7 : 6
    };
  }

  if (intensity.type === "rpe") {
    return { ...result, intensityType: 11, intensityValue: Math.round(intensity.value) };
  }

  const systemId = CLIMB_SYSTEM_IDS[intensity.system];
  if ("relativeToOnsight" in intensity && intensity.relativeToOnsight !== undefined) {
    return {
      ...result,
      intensityType: 10,
      gradeSystem: systemId,
      onsightGradeOffset: 32 + intensity.relativeToOnsight
    };
  }
  const gradeIndex = CLIMB_GRADES[intensity.system].indexOf(intensity.absoluteGrade);
  return {
    ...result,
    intensityType: 10,
    gradeSystem: systemId,
    onsightGradeOffset: 0,
    intensityValue: gradeIndex < 0 ? 0 : gradeIndex + 1
  };
}

function reverseKey<T extends string>(mapping: Readonly<Record<T, number>>, value: number): T | undefined {
  return (Object.keys(mapping) as T[]).find((key) => mapping[key] === value);
}

export function decodeCorosIntensity(
  exercise: Record<string, unknown>,
  _context?: WorkoutEditorContext
): { intensity: WorkoutIntensityInput; reason?: string } {
  const type = finiteNumber(exercise.intensityType) ?? 0;
  const value = finiteNumber(exercise.intensityValue) ?? 0;
  const valueExtend = finiteNumber(exercise.intensityValueExtend) ?? value;
  const custom = finiteNumber(exercise.intensityCustom) ?? 0;
  const percentLow = decodeCorosPercent(exercise.intensityPercent) ?? decodeCorosPercent(value) ?? 0;
  const percentHigh = decodeCorosPercent(exercise.intensityPercentExtend) ?? decodeCorosPercent(valueExtend) ?? percentLow;
  if (type === 0) return { intensity: { type: "none" } };
  if (type === 1) {
    if (custom === 1) return { intensity: { type: "weight", mode: "bodyweight" } };
    const pounds = finiteNumber(exercise.intensityDisplayUnit) === 7;
    const kg = value / GRAMS_PER_KILOGRAM;
    return {
      intensity: {
        type: "weight",
        mode: "weight",
        value: Number((pounds ? kg * 2.2046226218 : kg).toFixed(2)),
        unit: pounds ? "lb" : "kg"
      }
    };
  }
  if (type === 2) {
    if (!Boolean(exercise.isIntensityPercent)) {
      const [lowBpm, highBpm] = range(value, valueExtend);
      return { intensity: { type: "heartRate", lowBpm, highBpm } };
    }
    const basis: WorkoutHeartRateBasis = finiteNumber(exercise.hrType) === 1
      ? "maxHr"
      : finiteNumber(exercise.hrType) === 3 ? "lthr" : "reserve";
    const definition = HEART_RATE_PRESETS[basis].find((entry) => entry.id === custom);
    if (custom && definition) {
      return { intensity: { type: "heartRatePercent", basis, preset: definition.preset, zoneId: custom } };
    }
    const [lowPercent, highPercent] = range(percentLow, percentHigh);
    return { intensity: { type: "heartRatePercent", basis, lowPercent, highPercent } };
  }
  if (type === 3 || type === 8) {
    if (Boolean(exercise.isIntensityPercent)) {
      const definition = PACE_PRESETS.find((entry) => entry.id === custom);
      const intensityType = type === 3 ? "thresholdPacePercent" : "effortPacePercent";
      return definition && custom
        ? { intensity: { type: intensityType, preset: definition.preset, zoneId: custom } }
        : { intensity: { type: intensityType, lowPercent: Math.min(percentLow, percentHigh), highPercent: Math.max(percentLow, percentHigh) } };
    }
    const multiplier = finiteNumber(exercise.intensityMultiplier) || 1_000;
    const [lowSecondsPerKm, highSecondsPerKm] = range(value / multiplier, valueExtend / multiplier);
    return {
      intensity: {
        type: type === 3 ? "pace" : "effortPace",
        lowSecondsPerKm,
        highSecondsPerKm,
        displayUnit: finiteNumber(exercise.intensityDisplayUnit) === 2 ? "mi" : "km"
      }
    };
  }
  if (type === 4) {
    const mph = finiteNumber(exercise.intensityDisplayUnit) === 5;
    const [low, high] = range(value / 100, valueExtend / 100);
    return { intensity: { type: "speed", low: mph ? low / 1.609344 : low, high: mph ? high / 1.609344 : high, unit: mph ? "mph" : "km/h" } };
  }
  if (type === 5) {
    const stroke = reverseKey(SWIM_STROKE_IDS, value);
    return stroke
      ? { intensity: { type: "swimStroke", stroke } }
      : { intensity: { type: "none" }, reason: `Unknown COROS swim stroke ${value} is preserved but locked.` };
  }
  if (type === 6) {
    const [lowWatts, highWatts] = range(value, valueExtend);
    return { intensity: { type: "power", lowWatts, highWatts } };
  }
  if (type === 7) {
    const [low, high] = range(value, valueExtend);
    return { intensity: { type: "cadence", low, high, unit: "rpm" } };
  }
  if (type === 9) {
    const definition = FTP_PRESETS.find((entry) => entry.id === custom);
    return definition && custom
      ? { intensity: { type: "ftpPercent", preset: definition.preset, zoneId: custom } }
      : { intensity: { type: "ftpPercent", lowPercent: Math.min(percentLow, percentHigh), highPercent: Math.max(percentLow, percentHigh) } };
  }
  if (type === 10) {
    const system = reverseKey(CLIMB_SYSTEM_IDS, finiteNumber(exercise.gradeSystem) ?? 1) ?? "yds";
    const offset = finiteNumber(exercise.onsightGradeOffset) ?? 0;
    if (offset) return { intensity: { type: "climbGrade", system, relativeToOnsight: offset - 32 } };
    const grades = CLIMB_GRADES[system];
    const absoluteGrade = grades[Math.max(0, Math.round(value) - 1)];
    return absoluteGrade
      ? { intensity: { type: "climbGrade", system, absoluteGrade } }
      : { intensity: { type: "none" }, reason: `Unknown COROS ${system} grade ${value} is preserved but locked.` };
  }
  if (type === 11) return { intensity: { type: "rpe", value: Math.round(value || custom || 5) } };
  return { intensity: { type: "none" }, reason: `COROS intensity type ${type} is preserved but locked.` };
}

function validRange(low: number, high: number, minimum: number, maximum: number): boolean {
  return Number.isFinite(low) && Number.isFinite(high) && low >= minimum && high <= maximum && low <= high;
}

export function validateWorkoutIntensity(
  sport: WorkoutSport,
  intensity: WorkoutIntensityInput,
  stepKind: RunWorkoutEditorStepKind = "training",
  exerciseKind?: number
): string | undefined {
  const normalizedType = intensity.type === "lthrPercent" ? "heartRatePercent" : intensity.type;
  const capability = WORKOUT_SPORT_CAPABILITIES[sport];
  if (!capability) return `Unsupported workout sport "${String(sport)}".`;
  if (!workoutIntensitiesForStep(sport, stepKind, exerciseKind).includes(normalizedType)) {
    return `${formatWorkoutSport(sport)} does not support ${formatIntensityType(normalizedType)} intensity.`;
  }
  if (sport === "strength" && stepKind !== "training" && normalizedType !== "none") {
    return "Strength warm-up, rest, and cool-down steps do not accept intensity.";
  }
  if (intensity.type === "heartRatePercent") {
    if (!(intensity.basis in HEART_RATE_PRESETS)) return "Unsupported heart-rate percentage basis.";
    if (intensity.preset && !HEART_RATE_PRESETS[intensity.basis].some((entry) => entry.preset === intensity.preset)) {
      return `Unsupported ${intensity.basis} heart-rate preset.`;
    }
  }
  if (intensity.type === "heartRate" && !validRange(intensity.lowBpm, intensity.highBpm, 30, 250)) {
    return "Heart rate must be a range from 30 to 250 bpm.";
  }
  if (["heartRatePercent", "lthrPercent", "thresholdPacePercent", "effortPacePercent", "ftpPercent"].includes(intensity.type)) {
    const preset = "preset" in intensity && intensity.preset !== undefined;
    const custom = "lowPercent" in intensity && intensity.lowPercent !== undefined && intensity.highPercent !== undefined;
    if (preset === custom) return "Percentage intensity requires exactly one preset or custom percentage range.";
    if (custom && !validRange(intensity.lowPercent!, intensity.highPercent!, 1, 300)) {
      return "Percentage intensity must be a range from 1% to 300%.";
    }
  }
  if ((intensity.type === "thresholdPacePercent" || intensity.type === "effortPacePercent") && intensity.preset && !PACE_PRESETS.some((entry) => entry.preset === intensity.preset)) {
    return "Unsupported pace preset.";
  }
  if (intensity.type === "ftpPercent" && intensity.preset && !FTP_PRESETS.some((entry) => entry.preset === intensity.preset)) {
    return "Unsupported FTP preset.";
  }
  if ((intensity.type === "pace" || intensity.type === "effortPace") && !validRange(intensity.lowSecondsPerKm, intensity.highSecondsPerKm, 1, 3_600)) {
    return "Pace must be a valid range.";
  }
  if (intensity.type === "power" && !validRange(intensity.lowWatts, intensity.highWatts, 0, 3_000)) {
    return "Power must be a range from 0 to 3000 watts.";
  }
  if ((intensity.type === "speed" || intensity.type === "cadence") && !validRange(intensity.low, intensity.high, 0, intensity.type === "speed" ? 200 : 300)) {
    return `${formatIntensityType(intensity.type)} is outside the supported range.`;
  }
  if (intensity.type === "weight" && intensity.mode === "weight" && (!Number.isFinite(intensity.value) || intensity.value < 0 || intensity.value > 2_000)) {
    return "Weight must be from 0 to 2000.";
  }
  if (intensity.type === "swimStroke" && !(intensity.stroke in SWIM_STROKE_IDS)) {
    return "Unsupported swim stroke.";
  }
  if (intensity.type === "rpe" && (!Number.isInteger(intensity.value) || intensity.value < 1 || intensity.value > 10)) {
    return "RPE must be a whole number from 1 to 10.";
  }
  if (intensity.type === "climbGrade") {
    if (!(intensity.system in CLIMB_SYSTEM_IDS)) return "Unsupported climbing grading system.";
    if (
      "relativeToOnsight" in intensity &&
      intensity.relativeToOnsight !== undefined &&
      (intensity.relativeToOnsight < -8 || intensity.relativeToOnsight > 4)
    ) {
      return "Relative climb grade must be from -8 through +4.";
    }
    if (
      "absoluteGrade" in intensity &&
      intensity.absoluteGrade !== undefined &&
      !CLIMB_GRADES[intensity.system].includes(intensity.absoluteGrade)
    ) {
      return `${intensity.absoluteGrade} is not a supported ${intensity.system} grade.`;
    }
  }
  return undefined;
}

export function validateWorkoutTarget(
  sport: WorkoutSport,
  stepKind: RunWorkoutEditorStepKind,
  target: RunWorkoutEditorTarget,
  exerciseKind?: number
): string | undefined {
  const targets = workoutTargetsForStep(sport, stepKind, exerciseKind);
  if (!targets.includes(target.type)) {
    return `${formatWorkoutSport(sport)} ${stepKind} steps do not support ${target.type}.`;
  }
  if (target.type === "time" && (!Number.isFinite(target.seconds) || target.seconds <= 0 || target.seconds > 86_399)) return "Time must be from 1 second to 23:59:59.";
  if (target.type === "distance" && (!Number.isFinite(target.meters) || target.meters <= 0)) return "Distance must be greater than zero.";
  if (target.type === "load" && (!Number.isInteger(target.load) || target.load < 0 || target.load > 999)) return "Training Load must be a whole number from 0 to 999.";
  if (target.type === "hrRecovery" && (stepKind !== "rest" || target.bpm < 30 || target.bpm > 180)) return "HR Recovery is available only for Rest and must be from 30 to 180 bpm.";
  if (target.type === "reps" && (!Number.isInteger(target.count) || target.count < 1 || target.count > 500)) return "Reps must be from 1 to 500.";
  if (target.type === "routes" && (!Number.isInteger(target.count) || target.count < 1 || target.count > 20)) return "Routes must be from 1 to 20.";
  if (target.type === "elevationGain" && (!Number.isFinite(target.meters) || target.meters < 20 || target.meters > 10_000)) return "Elevation gain must be from 20 to 10,000 meters.";
  return undefined;
}

export function workoutTargetsForStep(
  sport: WorkoutSport,
  stepKind: RunWorkoutEditorStepKind,
  exerciseKind?: number
): readonly WorkoutTargetType[] {
  const capability = WORKOUT_SPORT_CAPABILITIES[sport];
  if (sport === "strength" && stepKind !== "training") {
    return stepKind === "rest" ? capability.restTargets : ["time", "open"];
  }
  if (sport === "swim" && stepKind === "sendOff") return ["distance"];
  if (sport === "hyrox" && stepKind === "training" && exerciseKind && HYROX_FUNCTIONAL_TARGETS[exerciseKind]) {
    return HYROX_FUNCTIONAL_TARGETS[exerciseKind];
  }
  return stepKind === "rest" ? capability.restTargets : capability.targets;
}

export function workoutIntensitiesForStep(
  sport: WorkoutSport,
  stepKind: RunWorkoutEditorStepKind,
  exerciseKind?: number
): readonly WorkoutIntensityType[] {
  const capability = WORKOUT_SPORT_CAPABILITIES[sport];
  if (sport === "strength" && stepKind !== "training") return ["none"];
  if (sport === "hyrox" && stepKind === "training" && exerciseKind) {
    return HYROX_FUNCTIONAL_INTENSITIES[exerciseKind] ?? ["weight", "rpe"];
  }
  return capability.intensities;
}

export function validateWorkoutSportOptions(
  sport: WorkoutSport,
  options: RunWorkoutEditorDraft["sportOptions"]
): string[] {
  if (!options) return [];
  const errors: string[] = [];
  if (options.poolLength) {
    if (sport !== "swim") errors.push("Pool length is only supported for Pool Swim workouts.");
    if (!Number.isFinite(options.poolLength.value) || options.poolLength.value <= 0) {
      errors.push("Pool length must be greater than zero.");
    }
    if (options.poolLength.unit !== "m" && options.poolLength.unit !== "yd") {
      errors.push("Pool length unit must be meters or yards.");
    }
  }
  if (options.gradingSystem) {
    if (sport !== "indoorClimb" && sport !== "bouldering") {
      errors.push("Climbing grading system is only supported for climbing workouts.");
    }
    if (!(options.gradingSystem in CLIMB_SYSTEM_IDS)) {
      errors.push("Unsupported climbing grading system.");
    }
  }
  return errors;
}

/**
 * The text a workout already holds on COROS. COROS's own editors count their
 * limits otherwise (300 characters for a description, 200 UTF-16 units for a
 * custom exercise's note), so a limit applies to text written here and never
 * to text carried through unchanged — the builder has no field to shorten a
 * step's note, and an edit of anything else would be refused for good.
 */
export function carriedWorkoutText(draft: RunWorkoutEditorDraft | undefined): ReadonlySet<string> {
  const texts = new Set<string>();
  const add = (value: string | undefined) => {
    const text = value?.trim();
    if (text) texts.add(text);
  };
  if (!draft) return texts;
  add(draft.name);
  add(draft.overview);
  for (const node of draft.nodes) {
    add(node.name);
    if (node.nodeType === "step") add(node.overview);
    else node.steps.forEach((step) => { add(step.name); add(step.overview); });
  }
  return texts;
}

export function validateWorkoutDraftShared(
  draft: RunWorkoutEditorDraft,
  /** `carriedWorkoutText` of the workout as read, when this edits one. */
  carried: ReadonlySet<string> = new Set()
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const limitError = (value: string | undefined, label: string, limit: number) =>
    carried.has(value?.trim() ?? "") ? undefined : corosTextLimitError(value, label, limit);
  if (!draft.name.trim()) errors.name = "Name is required.";
  const nameError = limitError(draft.name.trim(), "Name", COROS_NAME_MAX_BYTES);
  if (nameError) errors.name = nameError;
  const descriptionError = limitError(draft.overview.trim(), "Description", COROS_WORKOUT_DESCRIPTION_MAX_BYTES);
  if (descriptionError) errors.overview = descriptionError;
  if (!draft.nodes.length) errors.nodes = "Add at least one workout step.";
  const capability = WORKOUT_SPORT_CAPABILITIES[draft.sport];
  if (!capability || capability.sportType !== draft.sportType) {
    errors.sport = "Workout sport and COROS sport type do not match.";
  }
  const optionErrors = validateWorkoutSportOptions(draft.sport, draft.sportOptions);
  if (optionErrors.length) errors.sportOptions = optionErrors.join(" ");
  if (!capability) return { valid: false, errors };
  const checkStep = (step: RunWorkoutEditorStep, path: string): void => {
    if (!step.editable) return;
    const nameError = limitError(step.name, "Step name", COROS_NAME_MAX_BYTES);
    if (nameError) errors[`${path}.name`] = nameError;
    const overviewError = limitError(step.overview, "Step instructions", COROS_STEP_DESCRIPTION_MAX_BYTES);
    if (overviewError) errors[`${path}.overview`] = overviewError;
    const targetError = validateWorkoutTarget(draft.sport, step.kind, step.target, step.exerciseKind);
    if (targetError) errors[`${path}.target`] = targetError;
    const intensityError = validateWorkoutIntensity(draft.sport, step.intensity, step.kind, step.exerciseKind);
    if (intensityError) errors[`${path}.intensity`] = intensityError;
    const needsExercise = draft.sport === "strength" ||
      (draft.sport === "hyrox" && step.exerciseKind !== undefined);
    if (needsExercise && step.kind === "training" && !step.exerciseId) {
      errors[`${path}.exercise`] = `Select an exact COROS exercise for this ${capability.label} step.`;
    }
    if (draft.sport === "strength" && step.kind === "training") {
      const sets = step.sets ?? 1;
      if (!Number.isInteger(sets) || sets < 1 || sets > 99) {
        errors[`${path}.sets`] = "Sets must be a whole number from 1 to 99.";
      }
      const restValue = step.restValue ?? 0;
      if (!Number.isInteger(restValue) || restValue < 0 || restValue > 3_600) {
        errors[`${path}.rest`] = "Rest between sets must be from 0 to 3600 seconds.";
      }
    }
  };
  draft.nodes.forEach((node, index) => {
    if (node.nodeType === "step") return checkStep(node, `nodes.${index}`);
    const nameError = limitError(node.name, "Repeat group name", COROS_NAME_MAX_BYTES);
    if (nameError) errors[`nodes.${index}.name`] = nameError;
    if (!Number.isInteger(node.repeat) || node.repeat < 1 || node.repeat > 99) errors[`nodes.${index}.repeat`] = "Repeat count must be from 1 to 99.";
    if (!node.steps.length) errors[`nodes.${index}.steps`] = "Repeat groups need at least one step.";
    node.steps.forEach((step, childIndex) => checkStep(step, `nodes.${index}.steps.${childIndex}`));
  });
  return { valid: Object.keys(errors).length === 0, errors };
}

export function formatWorkoutSport(sport: WorkoutSport): string {
  return WORKOUT_SPORT_CAPABILITIES[sport].label;
}

export function formatIntensityType(type: WorkoutIntensityType): string {
  const labels: Record<WorkoutIntensityType, string> = {
    none: "Not set",
    heartRate: "Heart Rate",
    heartRatePercent: "% Heart Rate",
    pace: "Pace",
    effortPace: "Effort Pace",
    thresholdPacePercent: "% Threshold Pace",
    effortPacePercent: "% Effort Pace",
    ftpPercent: "% FTP",
    power: "Power",
    speed: "Speed",
    cadence: "Cadence",
    swimStroke: "Stroke",
    weight: "Weight",
    rpe: "RPE",
    climbGrade: "Grade"
  };
  return labels[type];
}

export function formatWorkoutIntensity(intensity: WorkoutIntensityInput): string {
  if (intensity.type === "none") return "Not set";
  if (intensity.type === "heartRate") return `${intensity.lowBpm}–${intensity.highBpm} bpm`;
  if (intensity.type === "heartRatePercent") return intensity.preset
    ? `${intensity.preset} · % ${intensity.basis}`
    : `${intensity.lowPercent}–${intensity.highPercent}% ${intensity.basis}`;
  if (intensity.type === "lthrPercent") return `${intensity.lowPercent}–${intensity.highPercent}% LTHR`;
  if (intensity.type === "pace" || intensity.type === "effortPace") return `${formatPace(intensity.lowSecondsPerKm, intensity.displayUnit)}–${formatPace(intensity.highSecondsPerKm, intensity.displayUnit)}/${intensity.displayUnit}`;
  if (intensity.type === "thresholdPacePercent" || intensity.type === "effortPacePercent" || intensity.type === "ftpPercent") return intensity.preset ? intensity.preset : `${intensity.lowPercent}–${intensity.highPercent}%`;
  if (intensity.type === "power") return `${intensity.lowWatts}–${intensity.highWatts} W`;
  if (intensity.type === "speed" || intensity.type === "cadence") return `${intensity.low}–${intensity.high} ${intensity.unit}`;
  if (intensity.type === "swimStroke") return intensity.stroke;
  if (intensity.type === "weight") return intensity.mode === "bodyweight" ? "Bodyweight" : `${intensity.value} ${intensity.unit}`;
  if (intensity.type === "rpe") return `RPE ${intensity.value}`;
  return "relativeToOnsight" in intensity && intensity.relativeToOnsight !== undefined
    ? `${intensity.relativeToOnsight >= 0 ? "+" : ""}${intensity.relativeToOnsight} from onsight`
    : `${intensity.absoluteGrade} (${intensity.system})`;
}

function formatPace(secondsPerKm: number, unit: "km" | "mi"): string {
  const seconds = Math.round(unit === "mi" ? secondsPerKm / 0.621371192 : secondsPerKm);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** JSON Schema used by the MCP tool. Runtime validation still uses this registry. */
export function buildDraftTrainingPlanInputSchema(): Record<string, unknown> {
  // An intensity is one shape per way of stating it, not one per combination:
  // a percentage takes a preset or a range in the same shape, as does every
  // basis of a heart-rate percentage. Spelled out per combination this block
  // was 22 shapes and three fifths of each draft schema, on every round. What
  // a merged shape cannot say — exactly one of a preset or a range, which
  // presets a basis has — its description says, and `validateWorkoutIntensity`
  // holds, with the reason handed back to the model.
  const variant = (
    type: string | readonly string[],
    fields: Record<string, unknown>,
    required: readonly string[],
    description?: string
  ) => ({
    type: "object",
    ...(description ? { description } : {}),
    properties: {
      type: typeof type === "string" ? { const: type } : { type: "string", enum: type },
      ...fields
    },
    required: ["type", ...required]
  });
  const number = { type: "number" };
  const percentRange = {
    lowPercent: { type: "number", minimum: 1, maximum: 300 },
    highPercent: { type: "number", minimum: 1, maximum: 300 }
  };
  const presetNames = (entries: readonly { preset: string }[]) => entries.map((entry) => entry.preset);
  // Bases that share their presets share a shape, and each shape keeps its
  // presets as an enum: named only in a description, a zone asked for by name
  // ("my fat burn zone") was written as a guessed percentage range (probed).
  const heartRateBasesByPresets = new Map<string, WorkoutHeartRateBasis[]>();
  for (const basis of Object.keys(HEART_RATE_PRESETS) as WorkoutHeartRateBasis[]) {
    const names = presetNames(HEART_RATE_PRESETS[basis]).join(",");
    heartRateBasesByPresets.set(names, [...(heartRateBasesByPresets.get(names) ?? []), basis]);
  }
  const heartRatePercentShapes = [...heartRateBasesByPresets.values()].map((bases) =>
    variant(
      "heartRatePercent",
      {
        basis: bases.length === 1 ? { const: bases[0] } : { type: "string", enum: bases },
        preset: { type: "string", enum: presetNames(HEART_RATE_PRESETS[bases[0]]) },
        ...percentRange
      },
      ["basis"],
      "Either preset, or lowPercent and highPercent."
    )
  );
  const pacePresets = presetNames(PACE_PRESETS);
  const ftpOnlyPresets = presetNames(FTP_PRESETS).filter((preset) => !pacePresets.includes(preset));
  const paceRange = {
    lowSecondsPerKm: number,
    highSecondsPerKm: number,
    displayUnit: { type: "string", enum: ["km", "mi"] }
  };
  const intensity = {
    oneOf: [
      variant("none", {}, []),
      variant("heartRate", { lowBpm: number, highBpm: number }, ["lowBpm", "highBpm"]),
      ...heartRatePercentShapes,
      variant(["pace", "effortPace"], paceRange, Object.keys(paceRange)),
      variant(
        ["thresholdPacePercent", "effortPacePercent", "ftpPercent"],
        {
          preset: {
            type: "string",
            enum: [...pacePresets, ...ftpOnlyPresets],
            ...(ftpOnlyPresets.length > 0 ? { description: `${ftpOnlyPresets.join(", ")}: ftpPercent only.` } : {})
          },
          ...percentRange
        },
        [],
        "Either preset, or lowPercent and highPercent."
      ),
      variant("power", { lowWatts: number, highWatts: number }, ["lowWatts", "highWatts"]),
      variant("speed", { low: number, high: number, unit: { type: "string", enum: ["km/h", "mph"] } }, ["low", "high", "unit"]),
      variant("cadence", { low: number, high: number, unit: { type: "string", enum: ["spm", "rpm"] } }, ["low", "high", "unit"]),
      variant("swimStroke", { stroke: { type: "string", enum: Object.keys(SWIM_STROKE_IDS) } }, ["stroke"]),
      variant(
        "weight",
        {
          mode: { type: "string", enum: ["bodyweight", "weight"] },
          value: { type: "number", minimum: 0 },
          unit: { type: "string", enum: ["kg", "lb"] }
        },
        ["mode"],
        "mode weight states value and unit."
      ),
      variant("rpe", { value: { type: "integer", minimum: 1, maximum: 10 } }, ["value"]),
      variant(
        "climbGrade",
        {
          system: { type: "string", enum: Object.keys(CLIMB_SYSTEM_IDS) },
          relativeToOnsight: { type: "integer", minimum: -8, maximum: 4 },
          absoluteGrade: { type: "string" }
        },
        ["system"],
        "Either relativeToOnsight or absoluteGrade."
      )
    ]
  };
  const step = {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["warmup", "training", "interval", "rest", "cooldown", "sendOff"] },
      name: { type: "string", maxLength: COROS_NAME_MAX_BYTES, description: "At most 90 UTF-8 bytes." },
      target_type: { type: "string", enum: ["distance", "time", "load", "hrRecovery", "open", "reps", "elevationGain", "routes"] },
      target_distance_meters: { type: "number", exclusiveMinimum: 0 },
      target_duration_seconds: { type: "number", exclusiveMinimum: 0 },
      target_load: { type: "integer", minimum: 0, maximum: 999 },
      target_hr_recovery_bpm: { type: "integer", minimum: 30, maximum: 180 },
      target_reps: { type: "integer", minimum: 1, maximum: 500 },
      target_elevation_gain_meters: { type: "number", minimum: 20, maximum: 10000 },
      target_routes: { type: "integer", minimum: 1, maximum: 20 },
      send_off_seconds: { type: "integer", minimum: 1, maximum: 86399 },
      intensity,
      exercise_id: { type: "string" },
      exercise_name: { type: "string" },
      exercise_kind: { type: "integer" },
      sets: { type: "integer", minimum: 1, maximum: 99, description: "Strength sets for this exercise." },
      rest_type: { type: "integer", enum: [1], description: "Timed recovery after each Strength set." },
      rest_value: {
        type: "integer",
        minimum: 0,
        maximum: 3600,
        description:
          "Recovery seconds after each set of this step, the last one included: on the watch it is also the pause " +
          "before the next step. A rest step placed after it adds to that pause."
      },
      overview: { type: "string", maxLength: COROS_STEP_DESCRIPTION_MAX_BYTES, description: `Optional step instructions, at most ${COROS_STEP_DESCRIPTION_MAX_BYTES} UTF-8 bytes.` }
    },
    required: ["kind", "target_type"]
  };
  // One step definition for all nine sports, not one per sport.
  //
  // This schema used to branch `oneOf` over every sport, narrowing each one's
  // step kinds, targets and intensity variants — and because a repeat group
  // carries steps of its own, the whole step schema appeared twice inside each
  // branch. Measured on 2026-09-11 that came to 67 kB of JSON across the two
  // draft tools, roughly 33,700 tokens, re-sent on every request round of every
  // conversation, including the ones that never mention a workout. It was 93%
  // of what the local tool definitions cost and about 80% of the whole fixed
  // per-turn context.
  //
  // What the branching bought was refusing, at schema level, a pace target on a
  // pool swim. That is already refused twice over: `validateWorkoutDraftShared`
  // checks kind, target, intensity and sport options against the same registry
  // and the draft tools return its per-step errors to the model, which can fix
  // them inside the same turn; and `buildCoachSportCapabilityGuide` puts each
  // sport's kinds, targets and intensities in the system prompt as prose, where
  // it costs a few hundred tokens once rather than tens of thousands per round.
  // A repeat's steps are steps, but their intensity is named rather than
  // spelled out again: the block is four fifths of a step, and written here
  // too it was sent four times across the two draft tools on every round. The
  // validator checks a nested intensity exactly as it checks an outer one.
  // Nor are a field's notes said twice: a repeat's step has the outer step's
  // fields and limits, and reads their descriptions there.
  const undescribed = Object.fromEntries(
    Object.entries(step.properties).map(([name, property]) => {
      const { description: _description, ...rest } = property as { description?: string };
      return [name, rest];
    })
  );
  const repeatedStep = {
    ...step,
    description: "A step as outside a repeat; a repeat holds no repeat.",
    properties: {
      ...undescribed,
      intensity: {
        type: "object",
        properties: { type: { type: "string" } },
        required: ["type"],
        description: "The same shapes as a step's intensity outside a repeat."
      }
    }
  };
  const repeatGroup = {
    type: "object",
    properties: {
      repeat: { type: "integer", minimum: 1, maximum: 99 },
      name: { type: "string", maxLength: COROS_NAME_MAX_BYTES, description: "At most 90 UTF-8 bytes." },
      steps: { type: "array", minItems: 1, items: repeatedStep }
    },
    required: ["repeat", "steps"]
  };
  const workout = {
    type: "object",
    properties: {
      key: { type: "string" },
      name: { type: "string", maxLength: COROS_NAME_MAX_BYTES, description: "At most 90 UTF-8 bytes." },
      description: {
        type: "string",
        maxLength: COROS_WORKOUT_DESCRIPTION_MAX_BYTES,
        description:
          "Coaching notes for this session: technique, pacing strategy, fueling, recovery or other reminders. " +
          `Becomes the workout's overview on COROS. At most ${COROS_WORKOUT_DESCRIPTION_MAX_BYTES} UTF-8 bytes, including spaces and line breaks.`
      },
      sport: {
        type: "string",
        enum: [...WORKOUT_SPORTS],
        default: "run",
        description:
          "Whose rules this workout follows. Set it for anything that is not a " +
          "Run — an omitted sport files the workout as a Run. The capability " +
          "guide in the system prompt lists the step kinds, targets and " +
          "intensity types each sport accepts."
      },
      sport_options: {
        type: "object",
        properties: {
          poolLength: {
            type: "object",
            properties: {
              value: { type: "number", exclusiveMinimum: 0 },
              unit: { type: "string", enum: ["m", "yd"] }
            },
            required: ["value", "unit"],
            description: "Pool Swim only."
          },
          gradingSystem: {
            type: "string",
            enum: Object.keys(CLIMB_SYSTEM_IDS),
            description: "Indoor Climb and Bouldering only."
          }
        }
      },
      distance_km: { type: "number", exclusiveMinimum: 0, description: "Legacy Run/Trail Run shorthand; omit when using steps." },
      schedule_date: {
        type: "string",
        pattern: "^\\d{8}$",
        description: "For sessions this week or in the next few days. Every session has one, or none does."
      },
      week: {
        type: "integer",
        minimum: 1,
        maximum: 52,
        description: "For a programme to start later: the session's week, from 1. With day, instead of schedule_date."
      },
      day: { type: "string", enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] },
      sort_no: { type: "integer", minimum: 1 },
      save_to_library: { type: "boolean" },
      library_workout_id: {
        type: "string",
        description:
          "A workout_id from get_workout_library: this session is that workout, copied by the app. " +
          "Omit steps and sport; give steps only to change it."
      },
      steps: {
        type: "array",
        minItems: 1,
        items: { oneOf: [step, repeatGroup] }
      }
    },
    required: ["key", "name"]
  };
  return {
    type: "object",
    properties: {
      name: { type: "string", maxLength: COROS_NAME_MAX_BYTES, description: "Plan name, at most 90 UTF-8 bytes." },
      description: {
        type: "string",
        maxLength: COROS_PLAN_DESCRIPTION_MAX_BYTES,
        description: "What the plan is for and how it is built; becomes the plan's overview on COROS. At most 800 UTF-8 bytes."
      },
      week_stages: {
        type: "array",
        description: "COROS's stage for each week that has one, week 1 being the week of the first session.",
        items: {
          type: "object",
          properties: {
            week: { type: "integer", minimum: 1 },
            stage: { type: "string", enum: ["preparation", "base", "build", "peak", "race", "transition"] }
          },
          required: ["week", "stage"]
        }
      },
      workouts: { type: "array", minItems: 1, items: workout }
    },
    required: ["name", "workouts"]
  };
}

/** JSON Schema for a single reusable workout, without plan/calendar fields. */
export function buildDraftWorkoutInputSchema(): Record<string, unknown> {
  const planSchema = buildDraftTrainingPlanInputSchema() as {
    properties: {
      workouts: {
        items: {
          type: string;
          properties: Record<string, unknown>;
          required: string[];
        };
      };
    };
  };
  const {
    schedule_date: _scheduleDate,
    week: _week,
    day: _day,
    sort_no: _sortNo,
    save_to_library: _saveToLibrary,
    library_workout_id: _libraryWorkoutId,
    ...properties
  } = planSchema.properties.workouts.items.properties;

  return {
    type: "object",
    properties: {
      workout: {
        ...planSchema.properties.workouts.items,
        properties,
        description:
          "One complete standalone workout. Do not include schedule_date or save_to_library; the athlete chooses Workout Library or Calendar from the confirmation card."
      },
      calendar_date: {
        type: "string",
        pattern: "^\\d{8}$",
        description:
          "Optional suggested calendar date (YYYYMMDD) when the athlete explicitly asks for a day. The athlete can change it before confirming."
      }
    },
    required: ["workout"]
  };
}
