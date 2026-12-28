import { useState } from "react";
import { OptionGroup } from "../components/OptionGroup";
import { plural, t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { formatRepSize } from "../training/components/TrainingBenefitChip";
import { formatPaceSecondsPerKm } from "../training/formatters";
import { repeatFormat } from "../../electron/sessionIntensity";
import { repAxis, repLines, type RepMeasure } from "./repLines";
import {
  paceDifference,
  signedPaceGap,
  type CompareUnits,
  type RepComparison,
  type RunRep
} from "./runCompareModel";

interface Sides {
  a?: number;
  b?: number;
}

/** Past this many reps a column has room for the number alone. */
const NAMED_REPS = 8;

/** "+4", "−4" or "0", from the figures as they are shown. */
function signedBeats(a: number, b: number): string {
  const apart = Math.round(a) - Math.round(b);
  return `${apart > 0 ? "+" : apart < 0 ? "−" : ""}${Math.abs(apart)}`;
}

/**
 * The two sets rep against rep: a line for each run across the reps, and the
 * area between in the colour of the run that was faster, or whose heart was calmer.
 * The figures are one rep's at a time, the pointed one's, and the widest
 * apart's until one is. A rep only one run has keeps its place with one mark.
 */
export function RepPairs({
  comparison,
  a,
  b,
  days,
  units
}: {
  comparison: RepComparison;
  a: readonly RunRep[];
  b: readonly RunRep[];
  days: { a: string; b: string };
  units: CompareUnits;
}) {
  useI18n();
  const { unitSystem } = units;
  const [picked, setPicked] = useState<RepMeasure>("pace");
  const [pointed, setPointed] = useState<number>();

  if (comparison.kind === "none") return null;
  if (comparison.kind === "differentSize") {
    return (
      <section className="panel run-detail-panel">
        <p className="running-eyebrow">{t("compare.reps.title")}</p>
        <p className="compare-note">
          {t("compare.reps.differentSize", {
            a: formatRepSize(repeatFormat(a).size),
            b: formatRepSize(repeatFormat(b).size)
          })}
        </p>
      </section>
    );
  }

  const { pairs, pairedCount, means } = comparison;
  const measures = (["pace", "hr"] as const).filter((entry) => means[entry]);
  const measure = measures.includes(picked) ? picked : measures[0];
  if (!measure) return null;

  const read = (rep: RunRep | undefined) => (measure === "pace" ? rep?.pace : rep?.avgHr);
  const reps = pairs.map((pair) => ({ number: pair.number, a: read(pair.a), b: read(pair.b) }));
  const axis = repAxis(
    measure,
    reps.flatMap((rep) => [rep.a, rep.b]).filter((value) => value !== undefined),
    unitSystem
  );
  if (!axis) return null;
  const placed = (run: "a" | "b") =>
    reps.map((rep) => (rep[run] === undefined ? undefined : axis.place(rep[run])));
  const lines = repLines(placed("a"), placed("b"));

  /** The unit is the switch's to say; a figure is the number alone. */
  const figure = (value: number | undefined) =>
    value === undefined
      ? "—"
      : measure === "pace"
        ? formatPaceSecondsPerKm(value, unitSystem).split(" ")[0]!
        : String(Math.round(value));
  /** a − b as the figures read; the lower of the two is the better, a pace or a heart rate. */
  const apart = ({ a: ours, b: theirs }: Sides) =>
    ours === undefined || theirs === undefined
      ? undefined
      : measure === "pace"
        ? paceDifference(ours, theirs, unitSystem)
        : Math.round(ours) - Math.round(theirs);
  const difference = (sides: Sides) => {
    const gap = apart(sides);
    if (gap === undefined) return "—";
    return measure === "pace" ? signedPaceGap(gap, unitSystem).split("/")[0]!.trim() : signedBeats(sides.a!, sides.b!);
  };

  const gaps = reps.map(apart);
  const widest = gaps.reduce<number>(
    (best, gap, at) => (Math.abs(gap ?? 0) > Math.abs(gaps[best] ?? 0) ? at : best),
    0
  );
  const at = pointed !== undefined && pointed < reps.length ? pointed : widest;
  const shown = reps[at]!;

  const won = { a: gaps.filter((gap) => gap && gap < 0).length, b: gaps.filter((gap) => gap && gap > 0).length };
  const leader = won.b > won.a ? "b" : "a";

  const rows: (Sides & { name: string })[] = [
    ...reps.map((rep) => ({ name: String(rep.number), a: rep.a, b: rep.b })),
    { name: t("strength.stat.average"), ...means[measure] }
  ];

  return (
    <section className="panel run-detail-panel compare-reps">
      <div className="compare-chart-head">
        <p className="running-eyebrow">{t("compare.reps.title")}</p>
        {measures.length > 1 ? (
          <OptionGroup
            label={t("compare.chart.channel")}
            value={measure}
            options={measures.map((value) => ({
              value: value as RepMeasure,
              label: value === "pace" ? t("activity.m.pace") : t("activity.m.avgHr")
            }))}
            onChange={setPicked}
          />
        ) : null}
      </div>
      <div className="compare-rep-head">
        {won[leader] > 0 ? (
          <p>
            {t(measure === "pace" ? "compare.reps.fasterIn" : "compare.reps.lowerIn", {
              date: days[leader],
              count: won[leader],
              total: gaps.filter((gap) => gap !== undefined).length
            })}
          </p>
        ) : null}
        <div className="compare-rep-readout" aria-hidden="true">
          <span>
            {t("compare.reps.rep")} {shown.number}
          </span>
          {(["a", "b"] as const).map((run) => (
            <b key={run}>
              <i className={`compare-swatch is-${run}`} />
              {figure(shown[run])}
            </b>
          ))}
          <strong>{difference(shown)}</strong>
        </div>
      </div>
      <div className="compare-rep-chart" aria-hidden="true">
        <div className="compare-rep-scale">
          {axis.ticks.map((tick) => (
            <span key={tick} style={{ top: `${axis.place(tick)}%` }}>
              {figure(tick)}
            </span>
          ))}
        </div>
        <div className="compare-rep-plot" onPointerLeave={() => setPointed(undefined)}>
          <i
            className="compare-rep-band"
            style={{ left: `${(at / reps.length) * 100}%`, width: `${100 / reps.length}%` }}
          />
          {axis.ticks.map((tick) => (
            <i key={tick} className="compare-rep-rule" style={{ top: `${axis.place(tick)}%` }} />
          ))}
          <svg viewBox={`0 0 ${reps.length} 100`} preserveAspectRatio="none">
            {lines.areas.map(({ upper, path }) => {
              // A faster pace is up and a calmer heart is down.
              const better = (measure === "pace") === (upper === "a") ? "a" : "b";
              return <path key={path} className={`compare-rep-area is-${better}`} d={path} />;
            })}
            {(["b", "a"] as const).map((run) => (
              <path key={run} className={`compare-rep-line is-${run}`} d={lines[run]} />
            ))}
          </svg>
          <div className="compare-rep-columns">
            {reps.map((rep, index) => {
              // Two that read the same share a place: side by side, or one would hide the other.
              const level = gaps[index] === 0;
              return (
                <div
                  key={rep.number}
                  className={`compare-rep${index === at ? " is-shown" : ""}${level ? " is-level" : ""}`}
                  onPointerEnter={() => setPointed(index)}
                >
                  {(["b", "a"] as const).map((run) =>
                    rep[run] === undefined ? null : (
                      <i
                        key={run}
                        className={`compare-dot is-${run}`}
                        style={{ top: `${axis.place(rep[run])}%` }}
                      />
                    )
                  )}
                  <span>
                    {reps.length > NAMED_REPS ? rep.number : `${t("compare.reps.rep")} ${rep.number}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="compare-chart-keys">
        <RunKey run="a" day={days.a} />
        <RunKey run="b" day={days.b} />
      </div>
      {/* The box is what is hidden: a table keeps its own width past `.sr-only`'s. */}
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th scope="col">{t("compare.reps.rep")}</th>
              <th scope="col">{days.a}</th>
              <th scope="col">{days.b}</th>
              <th scope="col">{t("compare.difference")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td>{figure(row.a)}</td>
                <td>{figure(row.b)}</td>
                <td>{difference(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="compare-note">
        {t(measure === "pace" ? "compare.reps.paceNote" : "compare.reps.hrNote")}
        {pairs.length !== pairedCount ? ` ${plural("compare.reps.paired", pairedCount)}` : null}
      </p>
    </section>
  );
}

/** The mark a run wears everywhere on the page, beside its day. */
export function RunKey({ run, day }: { run: "a" | "b"; day: string }) {
  return (
    <span className="compare-key">
      <i className={`compare-swatch is-${run}`} aria-hidden="true" />
      {day}
    </span>
  );
}
