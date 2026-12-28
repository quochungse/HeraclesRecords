import { t, type MessageKey } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { RunKey } from "./RepPairs";
import type { CompareFact, CompareFactId } from "./runCompareModel";

const FACT_KEYS: Readonly<Record<CompareFactId, MessageKey>> = {
  distance: "activity.m.distance",
  time: "activity.m.time",
  pace: "activity.m.pace",
  effortPace: "run.detail.gap",
  avgHr: "activity.m.avgHr",
  maxHr: "activity.m.maxHr",
  climb: "activity.m.climb",
  load: "overview.tiles.load",
  cadence: "activity.m.cadence",
  temperature: "run.detail.temperature"
};

const GROUPS: readonly { title: MessageKey; ids: readonly CompareFactId[] }[] = [
  { title: "compare.facts.result", ids: ["distance", "time", "pace", "effortPace", "climb"] },
  { title: "compare.facts.effort", ids: ["avgHr", "maxHr", "load", "cadence", "temperature"] }
];

/**
 * The two runs' figures facing each other, a bar between them leaning toward
 * the better one in that run's colour (`leanOf` says which that is).
 */
export function CompareFacts({ facts, days }: { facts: readonly CompareFact[]; days: { a: string; b: string } }) {
  useI18n();
  if (facts.length === 0) return null;
  return (
    <section className="panel run-detail-panel compare-facts">
      <div className="compare-ledger">
        {GROUPS.map(({ title, ids }) => {
          const rows = ids.flatMap((id) => facts.filter((fact) => fact.id === id));
          if (rows.length === 0) return null;
          return (
            <div className="compare-ledger-group" key={title}>
              <header>
                <RunKey run="a" day={days.a} />
                <h3>{t(title)}</h3>
                <RunKey run="b" day={days.b} />
              </header>
              <ul>
                {rows.map((fact) => (
                  <li key={fact.id} data-fact={fact.id}>
                    <strong>
                      <span className="sr-only">{days.a} </span>
                      {fact.a ?? "—"}
                    </strong>
                    <div>
                      <p>
                        {t(FACT_KEYS[fact.id])}
                        {fact.difference ? <em>{fact.difference}</em> : null}
                      </p>
                      <LeanBar lean={fact.lean} />
                    </div>
                    <strong>
                      <span className="sr-only">{days.b} </span>
                      {fact.b ?? "—"}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LeanBar({ lean }: { lean: number | undefined }) {
  return (
    <span className="compare-lean" aria-hidden="true">
      {lean ? (
        <i
          className={lean > 0 ? "is-a" : "is-b"}
          // A difference the figures show is never too small a bar to see.
          style={{ width: `${Math.max(1.5, Math.abs(lean) * 50)}%` }}
        />
      ) : null}
    </span>
  );
}
