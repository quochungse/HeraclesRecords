// COROS's Running Fitness as Personal shows it and the macOS widget hands on: the score's six
// levels and the four abilities COROS scored, each with the pace it trains at.

import type { TrainingHubDashboard, TrainingHubRacePredictor } from "../../electron/types";
import type { UnitSystem } from "../../electron/types";
import { t } from "../i18n/core";
import { buildRunningFitnessPaceLabels } from "./formatters";

/**
 * COROS's six Running Fitness levels, as the upper bound of each — its
 * Training Hub's `RunningAbility` card cuts both the dial and the bars at
 * [0, 40, 60, 75, 85, 95, 100], each part as long as its range.
 */
export const FITNESS_LEVEL_BOUNDS = [40, 60, 75, 85, 95, 100] as const;

export interface RunningFitnessAbility {
  label: string;
  value?: number;
  paceLabel?: string;
}

export function hasFitnessValue(value?: number): value is number {
  return value !== undefined && Number.isFinite(value);
}

/** Endurance, Threshold, Speed and Sprint, those COROS scored. */
export function runningFitnessAbilities(
  predictor: TrainingHubRacePredictor | null,
  dashboard: TrainingHubDashboard | null,
  unitSystem: UnitSystem
): RunningFitnessAbility[] {
  const paceLabels = buildRunningFitnessPaceLabels(dashboard?.ltspZonesDefault ?? [], unitSystem);
  return [
    {
      label: t("activity.scores.endurance"),
      value: predictor?.aerobicEnduranceScore,
      paceLabel: paceLabels.Endurance
    },
    {
      label: t("activity.scores.threshold"),
      value: predictor?.lactateThresholdCapacityScore,
      paceLabel: paceLabels.Threshold
    },
    {
      label: t("activity.scores.speed"),
      value: predictor?.anaerobicEnduranceScore,
      paceLabel: paceLabels.Speed
    },
    {
      label: t("activity.scores.sprint"),
      value: predictor?.anaerobicCapacityScore,
      paceLabel: paceLabels.Sprint
    }
  ].filter((ability) => hasFitnessValue(ability.value));
}
