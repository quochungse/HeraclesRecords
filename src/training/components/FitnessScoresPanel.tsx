import { BarChart3 } from "lucide-react";
import type {
  TrainingHubDashboard,
  TrainingHubRacePredictor
} from "../../../electron/types";
import { formatOptionalNumber } from "../formatters";
import { useUnitSystem } from "../../units/UnitSystemProvider";
import { t } from "../../i18n/core";
import {
  FITNESS_LEVEL_BOUNDS,
  hasFitnessValue as hasValue,
  runningFitnessAbilities,
  type RunningFitnessAbility as AbilityItem
} from "../runningFitness";
import { SegmentedDial } from "./SegmentedDial";

interface FitnessScoresPanelProps {
  dashboard: TrainingHubDashboard | null;
  racePredictor: TrainingHubRacePredictor | null;
}

const FITNESS_LEVELS = FITNESS_LEVEL_BOUNDS.map((to, index) => ({
  from: index === 0 ? 0 : FITNESS_LEVEL_BOUNDS[index - 1],
  to
}));
const FITNESS_LEVEL_WEIGHTS = FITNESS_LEVELS.map((level) => level.to - level.from);

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, value));
}

/** A score on the six levels: each level filled as far as the score reaches into it. */
function LevelBar({ value }: { value?: number }) {
  const score = hasValue(value) ? clampScore(value) : 0;

  return (
    <div className="running-fitness-levels" aria-hidden="true">
      {FITNESS_LEVELS.map((level) => {
        const share = Math.max(0, Math.min(1, (score - level.from) / (level.to - level.from)));

        return (
          <span
            key={level.to}
            className="running-fitness-level"
            style={{ flexGrow: level.to - level.from }}
          >
            <span className="running-fitness-level-fill" style={{ width: `${share * 100}%` }} />
          </span>
        );
      })}
    </div>
  );
}

function Ability({ label, value, paceLabel }: AbilityItem) {
  return (
    <div className="running-fitness-ability">
      <div className="running-fitness-ability-head">
        <span>{label}</span>
        <strong className="figure">{formatOptionalNumber(value)}</strong>
      </div>
      <LevelBar value={value} />
      {paceLabel ? <span className="running-fitness-ability-pace">{paceLabel}</span> : null}
    </div>
  );
}

export function FitnessScoresPanel({
  dashboard,
  racePredictor
}: FitnessScoresPanelProps) {
  const { unitSystem } = useUnitSystem();
  const predictor = racePredictor ?? dashboard?.racePredictor ?? null;
  const abilities: AbilityItem[] = runningFitnessAbilities(predictor, dashboard, unitSystem);
  // COROS's Running Fitness score is `staminaLevel`; it sends no other total.
  const total = predictor?.staminaLevel;
  const loaded = Boolean(dashboard || predictor);
  const hasFitness = abilities.length > 0 || hasValue(total);

  return (
    <section className="panel training-scores-panel running-fitness-panel">
      <header className="training-scores-header">
        <div className="training-scores-heading">
          <p className="eyebrow">{t("activity.scores.eyebrow")}</p>
          <h2>{loaded ? t("activity.scores.running") : t("activity.scores.notLoaded")}</h2>
        </div>
        <BarChart3 size={22} aria-hidden="true" />
      </header>

      {hasValue(total) ? (
        <SegmentedDial
          weights={FITNESS_LEVEL_WEIGHTS}
          position={clampScore(total) / 100}
          value={formatOptionalNumber(total)}
          label={t("activity.scores.total", { value: formatOptionalNumber(total) })}
        />
      ) : null}

      {abilities.length > 0 ? (
        <div className="running-fitness-abilities">
          {abilities.map((ability) => (
            <Ability key={ability.label} {...ability} />
          ))}
        </div>
      ) : null}

      {hasFitness ? null : (
        <p className="training-empty-chart">{t("activity.scores.failed")}</p>
      )}
    </section>
  );
}
