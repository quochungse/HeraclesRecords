import type { UnitSystem } from "../../electron/types";
import { t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { formatPaceSecondsPerKm } from "../training/formatters";
import { formatTemperatureValue } from "../units/units";
import {
  paceDifference,
  paceGapText,
  type CompareFact,
  type CompareUnits,
  type RepComparison
} from "./runCompareModel";

interface Both {
  a: number;
  b: number;
}

/** A short date can end on its own full stop ("8. Dez."), and a sentence ending on it takes no second. */
function sentence(text: string): string {
  return text.replace(/\.\.$/, ".");
}

function bpm(value: number): string {
  return `${Math.round(value)} bpm`;
}

function paceSentence(pace: Both, date: string, of: "reps" | "run", unitSystem: UnitSystem): string {
  const apart = paceDifference(pace.a, pace.b, unitSystem);
  const own = formatPaceSecondsPerKm(pace.a, unitSystem);
  return sentence(
    apart === 0
      ? t(`compare.${of}.paceSame` as const, { pace: own, date })
      : t(apart < 0 ? (`compare.${of}.paceFaster` as const) : (`compare.${of}.paceSlower` as const), {
          pace: own,
          diff: paceGapText(apart, unitSystem),
          date
        })
  );
}

function hrSentence(hr: Both, date: string): string {
  const apart = Math.round(hr.a) - Math.round(hr.b);
  return sentence(
    apart === 0
      ? t("compare.reps.hrSame", { hr: bpm(hr.a), date })
      : t(apart < 0 ? "compare.reps.hrLower" : "compare.reps.hrHigher", {
          hr: bpm(hr.a),
          diff: bpm(Math.abs(apart)),
          date
        })
  );
}

/**
 * What the page comes to, said before its figures: the reps' pace and heart
 * rate where they pair, else the whole run's. Two different kinds of run get
 * no pace set against pace, and a trail run none either: its pace is the hill's.
 */
export function CompareVerdict({
  comparison,
  facts,
  kinds,
  trail,
  days,
  temperatures,
  units
}: {
  comparison: RepComparison;
  facts: readonly CompareFact[];
  /** The two labels, when they differ. */
  kinds?: { a: string; b: string };
  trail: boolean;
  days: { a: string; b: string };
  /** Both days', when they are far enough apart to move a heart rate. */
  temperatures?: Both;
  units: CompareUnits;
}) {
  useI18n();
  const { unitSystem, temperatureUnit } = units;
  const paired = comparison.kind === "paired";
  const different = kinds ? t("compare.differentKinds", kinds) : undefined;
  const valuesOf = (id: CompareFact["id"]) => facts.find((fact) => fact.id === id)?.values;
  const pace = paired ? comparison.means.pace : trail ? undefined : valuesOf("pace");
  const hr = paired ? comparison.means.hr : valuesOf("avgHr");
  const said =
    different && !paired
      ? [different]
      : [
          pace ? paceSentence(pace, days.b, paired ? "reps" : "run", unitSystem) : undefined,
          hr ? hrSentence(hr, days.b) : undefined
        ].filter((line) => line !== undefined);
  if (said.length === 0) return null;

  return (
    <section className="panel compare-verdict">
      <div className="compare-summary">
        {said.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {temperatures ? (
        <p className="compare-note">
          {t("compare.reps.temperature", {
            a: formatTemperatureValue(temperatures.a, temperatureUnit),
            dateA: days.a,
            b: formatTemperatureValue(temperatures.b, temperatureUnit),
            dateB: days.b
          })}
        </p>
      ) : null}
      {different && paired ? <p className="compare-note">{different}</p> : null}
    </section>
  );
}
