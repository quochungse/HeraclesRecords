import type { StrengthDataSource, StrengthSession } from "../../electron/types";
import type { MacWidgetMuscleRegion, MacWidgetMuscleRow, MacWidgetMuscles } from "../../electron/macWidgetSnapshot";
import { plural, t } from "../i18n/core";
import { readSelectionPreference } from "../preferences/selectionPreferences";
import { MUSCLE_BY_ID, type MuscleId } from "../strength/muscles";
import { buildExerciseRows, buildStrengthSessionIndex, sessionHeat } from "../strength/sessionAnalytics";
import { buildStrengthAnalytics, exerciseLabel, heatLevel, roundSets, type MuscleStat } from "../strength/strengthAnalytics";
import { formatExerciseFacts, formatTopSet } from "../strength/strengthFormat";
import { STRENGTH_SOURCE_PREFERENCE } from "../strength/useStrengthData";
import type { MacWidgetStrengthReader } from "./macWidgetSnapshot";

/*
 * The macOS widget's strength, read as the Strength screen reads it: a session as its row's figure
 * lights it (`sessionHeat`, in sets) and its exercise table states its movements, a stretch as the
 * body map lights a window and its muscle panel counts the sets. Loaded by the publisher only once
 * there are strength sessions, so Strength's analytics stay out of the main bundle.
 */

/** Each muscle worked as 1–5 of the busiest one; none when nothing was worked. */
function levels(muscleById: Record<MuscleId, MuscleStat>, max: number): MacWidgetMuscles | undefined {
  const lit = Object.entries(muscleById).flatMap(([muscle, stat]) => {
    const level = heatLevel(stat.sets, max);
    return level > 0 ? [[muscle, level] as const] : [];
  });
  return lit.length > 0 ? Object.fromEntries(lit) : undefined;
}

const REGION_NAMES: ReadonlyArray<{ region: MacWidgetMuscleRegion["region"]; name: () => string }> = [
  { region: "upper", name: () => t("widget.muscles.upper") },
  { region: "lower", name: () => t("widget.muscles.lower") },
  { region: "core", name: () => t("strength.pattern.core") }
];

/**
 * The sets credited to each region's muscles, as shares in whole percents that add up to 100 (the
 * largest remainders rounded up). A region that comes to nothing is left out; none when no muscle
 * was identified.
 */
function regions(muscleById: Record<MuscleId, MuscleStat>): MacWidgetMuscleRegion[] | undefined {
  const sums = REGION_NAMES.map(({ region, name }) => ({
    region,
    name: name(),
    sets: Object.values(muscleById).reduce(
      (sum, stat) => sum + (MUSCLE_BY_ID[stat.muscle].region === region ? stat.sets : 0),
      0
    )
  }));
  const total = sums.reduce((sum, { sets }) => sum + sets, 0);
  if (total <= 0) return undefined;
  const exact = sums.map(({ sets }) => (sets / total) * 100);
  const whole = exact.map(Math.floor);
  const left = 100 - whole.reduce((sum, share) => sum + share, 0);
  exact
    .map((share, index) => ({ index, rest: share - whole[index]! }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, left)
    .forEach(({ index }) => (whole[index]! += 1));
  return sums.flatMap((sum, index) =>
    whole[index]! > 0 ? [{ ...sum, sets: Math.round(sum.sets * 100) / 100, share: `${whole[index]}%` }] : []
  );
}

/** The sessions the Strength screen reads: COROS's, Hevy's or both, as it is set. */
export function macWidgetStrengthSource(): StrengthDataSource {
  return readSelectionPreference(STRENGTH_SOURCE_PREFERENCE).value;
}

export function macWidgetStrength(sessions: readonly StrengthSession[]): MacWidgetStrengthReader {
  const index = buildStrengthSessionIndex([...sessions]);
  return {
    session(activityId, unitSystem) {
      const entry = index.byId.get(activityId);
      if (!entry) return undefined;
      const heat = sessionHeat(entry, "sets");
      return {
        muscles: levels(heat.muscleById, heat.max),
        // Never `heat`'s: a Full Body session's figure is lit all over, and says no muscle.
        regions: regions(entry.analytics.muscleById),
        exercises: buildExerciseRows(entry).map((row) => ({
          name: exerciseLabel(row.name),
          ...(row.label ? { label: row.label } : {}),
          sets: formatExerciseFacts(row),
          top: formatTopSet(row, unitSystem)
        }))
      };
    },
    window(from, to, days) {
      const within = sessions.filter((session) => {
        const at = (session.startTime ?? 0) * 1000;
        return at >= from && at < to;
      });
      if (within.length === 0) return undefined;
      const analytics = buildStrengthAnalytics(within, days);
      const max = analytics.muscleMax.sets;
      return {
        muscles: levels(analytics.muscleById, max),
        worked: analytics.muscles
          .filter((stat) => heatLevel(stat.sets, max) > 0)
          .sort((a, b) => b.sets - a.sets)
          .map(
            (stat): MacWidgetMuscleRow => ({
              name: MUSCLE_BY_ID[stat.muscle].label,
              sets: plural("strength.sets", roundSets(stat.sets)),
              level: heatLevel(stat.sets, max)
            })
          )
      };
    }
  };
}
