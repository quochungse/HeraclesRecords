import type { StrengthDataSource, StrengthSession } from "../../electron/types";
import type { MacWidgetMuscleRow, MacWidgetMuscles } from "../../electron/macWidgetSnapshot";
import { plural } from "../i18n/core";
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
