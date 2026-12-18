import { useEffect, useRef } from "react";
import { AlertCircle } from "lucide-react";
import {
  formatHappenDayLabel,
  formatSleepDurationMinutes
} from "../../training/formatters";
import { sleepScoreTone } from "../sleepScore";
import { mcpShortTextOr, type McpConnectionState } from "../../mcp/mcpNotice";
import { drawableStages } from "../sleepStages";
import {
  isNapOnlyRecord,
  napMinutes,
  totalSleepMinutes
} from "../../../electron/sleepMetrics";
import type { SleepStagePeriod, TrainingHubSleepRecord } from "../../../electron/types";
import { stageTone } from "./SleepHypnogram";
import { t } from "../../i18n/core";

interface SleepNightListProps {
  records: TrainingHubSleepRecord[];
  selectedDay: string | null;
  onSelect: (happenDay: string) => void;
  loading: boolean;
  /** Turns the empty line from a watch problem into an MCP one. */
  mcpState?: McpConnectionState;
  /** Each night's main sleep stage by stage, where COROS has it (`useSleepListStages`). */
  stagesByDay?: ReadonlyMap<string, SleepStagePeriod | null>;
}

interface Stretch {
  tone: string;
  start: number;
  end: number;
}

/** A night's stretches with neighbours of one colour joined, so a row draws a run once. */
function stretchesOf(period: SleepStagePeriod): Stretch[] {
  const runs: Stretch[] = [];
  for (const interval of period.intervals) {
    const tone = stageTone(interval.stage);
    const last = runs[runs.length - 1];
    if (last && last.tone === tone && last.end === interval.startLocal) {
      last.end = interval.endLocal;
    } else {
      runs.push({ tone, start: interval.startLocal, end: interval.endLocal });
    }
  }
  return runs;
}

/**
 * The night as it went, left to right: each stretch where it fell in the main
 * sleep, so a row shows when deep came and how broken the night was, not only
 * how much of each. A night COROS has no stages for keeps the totals' bar.
 */
function StagedBar({ period }: { period: SleepStagePeriod }) {
  const span = period.endLocal - period.startLocal;
  if (span <= 0) return null;
  const share = (at: number) => ((at - period.startLocal) / span) * 100;
  return (
    <div className="sleep-night-row-bar is-staged" aria-hidden="true">
      {stretchesOf(period).map((run) => (
        <span
          key={run.start}
          className={`sleep-night-row-stretch is-${run.tone}`}
          style={{ left: `${share(run.start)}%`, width: `${share(run.end) - share(run.start)}%` }}
        />
      ))}
    </div>
  );
}

/**
 * The nights on file, newest first. Each row carries the three things worth
 * scanning down a column for — when, how long, how well — plus the stage strip,
 * which is the only way to see at a glance that a long night was mostly light
 * or broken: the night's own stages in order where COROS has them, else its
 * stage totals side by side.
 *
 * "How long" is the whole day's sleep, naps included. The strip is the main
 * sleep's stages, so a day with a nap on it shows a total the strip is shorter
 * than — which is why the nap says how much of the total it is.
 */
export function SleepNightList({
  records,
  selectedDay,
  onSelect,
  loading,
  mcpState,
  stagesByDay
}: SleepNightListProps) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  // The trend chart selects nights too, and the one it picks is usually below
  // the fold of this list. Without this the detail pane changes and the list
  // appears not to have noticed.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedDay]);

  if (records.length === 0) {
    return (
      <p className="sleep-night-list-empty">
        {loading
          ? t("sleep.loadingNights")
          : mcpShortTextOr(
              mcpState,
              t("sleep.list.noNightsShort"),
              t("sleep.list.noNights")
            )}
      </p>
    );
  }

  return (
    // Plain list, plain buttons: a listbox would need its options to be the
    // listbox's own children, and `aria-current` says "this is the one on
    // screen" more accurately than a selection role does here anyway.
    <ul className="sleep-night-list" aria-label={t("sleep.list.aria")}>
      {records.map((record) => {
        const selected = record.happenDay === selectedDay;
        const stages = drawableStages(record);
        const total = stages.reduce((sum, stage) => sum + stage.weight, 0);
        const naps = napMinutes(record) ?? 0;
        const staged = stagesByDay?.get(record.happenDay);

        return (
          <li key={`${record.happenDay}:${record.kind ?? "main"}`}>
            <button
              type="button"
              ref={selected ? selectedRef : undefined}
              className={`sleep-night-row${selected ? " is-selected" : ""}`}
              onClick={() => onSelect(record.happenDay)}
              aria-current={selected ? "true" : undefined}
            >
              <div className="sleep-night-row-head">
                <span className="sleep-night-row-date">
                  {formatHappenDayLabel(record.happenDay)}
                </span>
                <span className={`sleep-night-row-score tone-${sleepScoreTone(record.score)}`}>
                  {record.score !== undefined ? Math.round(record.score) : "–"}
                </span>
              </div>

              <div className="sleep-night-row-meta">
                <span>{formatSleepDurationMinutes(totalSleepMinutes(record))}</span>
                {naps > 0 ? (
                  <span className="sleep-night-row-nap">
                    {isNapOnlyRecord(record)
                      ? t("sleep.list.napsOnly")
                      : t("sleep.list.inclNap", { duration: formatSleepDurationMinutes(naps) })}
                  </span>
                ) : null}
                {record.completeness === "partial" ? (
                  <span className="sleep-night-row-partial">
                    <AlertCircle size={12} aria-hidden="true" />
                    {t("sleep.list.partial")}
                  </span>
                ) : null}
              </div>

              {staged ? (
                <StagedBar period={staged} />
              ) : total > 0 ? (
                <div className="sleep-night-row-bar" aria-hidden="true">
                  {stages.map((stage) => (
                    <span
                      key={stage.key}
                      className={`sleep-stage-segment ${stage.className}`}
                      style={{ flexGrow: stage.weight }}
                    />
                  ))}
                </div>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
