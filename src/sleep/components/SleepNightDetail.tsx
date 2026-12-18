import { AlarmClock, Moon } from "lucide-react";
import {
  formatHappenDayLabel,
  formatSleepClockRange,
  formatSleepDurationMinutes,
  formatSleepPercent
} from "../../training/formatters";
import { sleepScoreLabel, sleepScoreTone } from "../sleepScore";
import {
  sleepEfficiencyPercent,
  stageBreakdown,
  timeInBedMinutes
} from "../sleepStages";
import { SleepNightCurve } from "./SleepNightCurve";
import { SleepNightTimeline } from "./SleepNightTimeline";
import { mcpShortTextOr, type McpConnectionState } from "../../mcp/mcpNotice";
import {
  isNapOnlyRecord,
  napMinutes,
  totalSleepMinutes
} from "../../../electron/sleepMetrics";
import { nightCourse, REM_PERIOD_GAP_MINUTES, stageMinutesOf } from "../../../electron/sleepStageFacts";
import { sleepWindowBounds } from "../../../electron/sleepSeriesParser";
import { formatNapValue, napClocks, napHover } from "../napSummary";
import { SleepMetricValue } from "./SleepMetricValue";
import { nightTimeOfDay } from "./nightFrame";
import type { NightHeartPoint } from "../useSleepNightHeart";
import type {
  SleepNightSeries,
  SleepNightStages,
  TrainingHubSleepRecord
} from "../../../electron/types";
import type { TrainingTrendPoint } from "../../training/types";
import { t } from "../../i18n/core";

interface SleepNightDetailProps {
  record: TrainingHubSleepRecord | null;
  series: SleepNightSeries | null;
  seriesLoading: boolean;
  /** The night's stages, interval by interval (`querySleepStages`). */
  stages?: SleepNightStages | null;
  stagesLoading?: boolean;
  /** The heart rate a minute across the days the night touches (`useSleepNightHeart`). */
  heart?: readonly NightHeartPoint[] | null;
  heartLoading?: boolean;
  /** The night list is still loading, so there is nothing to pick yet. */
  pending?: boolean;
  /** False when COROS returned no nights at all — a different empty to a
   *  night simply not being picked. */
  hasNights?: boolean;
  /** Explains the "no nights" case when the server is the reason. */
  mcpState?: McpConnectionState;
  /**
   * The training snapshot's row for this night's morning, whose HRV and
   * baseline stand in until the night's own series has answered — the
   * figure is in the header, and it should not wait on the curve.
   */
  trendPoint?: TrainingTrendPoint;
}

function finite(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** "+4", "−2", "±0": a whole-number change, signed as the eye reads it. */
function signedDelta(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${Math.abs(rounded)}` : "±0";
}

/**
 * One cell of the header's figure box: a label, the figure, and a line under
 * it. A missing figure is a dash, so the three cells keep their places.
 */
function Figure({
  kind,
  label,
  value,
  unit,
  note,
  hover
}: {
  kind: "hrv" | "hr" | "score";
  label: string;
  value?: number;
  unit?: string;
  note?: string;
  hover?: string;
}) {
  return (
    <div className={`sleep-detail-figure is-${kind}`} title={hover}>
      <dt>{label}</dt>
      <dd>
        <strong>{value !== undefined ? Math.round(value) : "–"}</strong>
        {value !== undefined && unit ? <span> {unit}</span> : null}
      </dd>
      <dd className="sleep-detail-figure-note">{note ?? "\u00a0"}</dd>
    </div>
  );
}

interface NightFact {
  key: string;
  label: string;
  value: string;
  hover?: string;
}

function Fact({ label, value, hover }: Omit<NightFact, "key">) {
  return (
    <div className="sleep-detail-fact">
      <dt>{label}</dt>
      <SleepMetricValue label={label} value={value} hover={hover} />
    </div>
  );
}

/**
 * What the night's course says, read off its stages (`nightCourse`, the one
 * reading Coach gives too): when sleep came, how long deep took to come and its
 * longest stretch, the REM periods. Then COROS's own wake-ups and efficiency,
 * and the naps on a day that had them. A fact the night cannot answer — no
 * stages yet, or none at all for an old night — is left out rather than shown
 * as a dash: a row of dashes reads as a broken night, not a missing one.
 */
function nightFacts(record: TrainingHubSleepRecord, stages: SleepNightStages | null | undefined): NightFact[] {
  const facts: NightFact[] = [];
  const period =
    stages?.happenDay === record.happenDay ? stages.periods.find((item) => item.kind === "main") : undefined;
  const course = period ? nightCourse(period) : undefined;
  const onset = course?.onset;

  if (period && onset) {
    const latency = stageMinutesOf({ startLocal: period.startLocal, endLocal: onset.startLocal });
    facts.push({
      key: "asleep",
      label: t("sleep.fact.fellAsleep"),
      value: nightTimeOfDay(onset.startLocal),
      hover: latency > 0 ? t("sleep.fact.fellAsleepNote", { duration: formatSleepDurationMinutes(latency) }) : undefined
    });
  }
  if (onset && course?.firstDeep) {
    facts.push({
      key: "toDeep",
      label: t("sleep.fact.toDeep"),
      value: formatSleepDurationMinutes(
        stageMinutesOf({ startLocal: onset.startLocal, endLocal: course.firstDeep.startLocal })
      ),
      hover: t("sleep.fact.toDeepNote", { time: nightTimeOfDay(course.firstDeep.startLocal) })
    });
  }
  if (course && course.longestDeep > 0) {
    const longest = period!.intervals.find(
      (interval) => interval.stage === "deep" && stageMinutesOf(interval) === course.longestDeep
    );
    facts.push({
      key: "longestDeep",
      label: t("sleep.fact.longestDeep"),
      value: formatSleepDurationMinutes(course.longestDeep),
      hover: longest ? `${nightTimeOfDay(longest.startLocal)} – ${nightTimeOfDay(longest.endLocal)}` : undefined
    });
  }
  if (course && course.firstRem) {
    facts.push({
      key: "rem",
      label: t("sleep.fact.remPeriods"),
      value: String(course.remPeriods),
      hover: t("sleep.fact.remNote", {
        time: nightTimeOfDay(course.firstRem.startLocal),
        minutes: REM_PERIOD_GAP_MINUTES
      })
    });
  }

  // COROS's own count, as its app gives it; the stages say how the time awake fell.
  const awake = course?.wakes.reduce((total, interval) => total + stageMinutesOf(interval), 0) ?? 0;
  const wakeNote =
    course?.longestWake && awake > 0
      ? t("sleep.fact.wakeNote", {
          duration: formatSleepDurationMinutes(awake),
          longest: formatSleepDurationMinutes(stageMinutesOf(course.longestWake)),
          time: nightTimeOfDay(course.longestWake.startLocal)
        })
      : undefined;
  const overFive =
    record.awakeCountOverFiveMinutes ?? course?.wakes.filter((interval) => stageMinutesOf(interval) > 5).length;
  if (overFive !== undefined) {
    facts.push({ key: "wakeUps", label: t("sleep.m.wakeUps"), value: String(overFive), hover: wakeNote });
  }

  const efficiency = sleepEfficiencyPercent(record);
  if (efficiency !== undefined) {
    facts.push({ key: "efficiency", label: t("sleep.m.efficiency"), value: formatSleepPercent(efficiency) });
  }

  // A day with naps: the header's length is the whole day's, so the main
  // sleep is said apart from them.
  if ((napMinutes(record) ?? 0) > 0) {
    if (!isNapOnlyRecord(record) && record.totalMinutes !== undefined) {
      facts.push({ key: "main", label: t("sleep.m.main"), value: formatSleepDurationMinutes(record.totalMinutes) });
    }
    facts.push({ key: "naps", label: t("sleep.m.naps"), value: formatNapValue(record), hover: napHover(record) });
  }
  return facts;
}

export function SleepNightDetail({
  record,
  series,
  seriesLoading,
  stages: nightStages,
  stagesLoading,
  heart = null,
  heartLoading = false,
  pending = false,
  hasNights = true,
  mcpState,
  trendPoint
}: SleepNightDetailProps) {
  if (!record) {
    const empty = hasNights
      ? t("sleep.detail.pick")
      : mcpShortTextOr(
          mcpState,
          t("sleep.detail.noNightsShort"),
          t("sleep.detail.noNights")
        );

    return (
      <div className="sleep-detail-empty">
        <Moon size={28} aria-hidden="true" />
        <p>{pending ? t("sleep.detail.loading") : empty}</p>
      </div>
    );
  }

  const napOnly = isNapOnlyRecord(record);
  const window = formatSleepClockRange(record.sleepStart, record.sleepEnd);
  // A day with no main sleep has no window of its own, so the naps' own clocks
  // stand where it would have been — the one line on the card with room for
  // all of them.
  const napWindowLine = napOnly ? napClocks(record).join(" · ") : "";
  // The night's own assessment once its series has answered for this night —
  // a series still on screen from the night before must not lend its figure.
  const assessment =
    series?.happenDay === record.happenDay ? series.assessment : undefined;
  const hrvAvg = finite(assessment?.avg) ?? finite(trendPoint?.avgSleepHrv);
  const hrvBaseline = finite(assessment?.baseline) ?? finite(trendPoint?.sleepHrvBase);
  const hrvHover = [
    assessment?.evaluation,
    assessment?.normalLow !== undefined && assessment.normalHigh !== undefined
      ? t("sleep.curve.normal", {
          low: Math.round(assessment.normalLow),
          high: Math.round(assessment.normalHigh)
        })
      : undefined
  ]
    .filter(Boolean)
    .join(" · ");
  const sleepHr = finite(record.avgHr);
  const sleepHrLow = finite(record.minHr);
  const sleepHrHigh = finite(record.maxHr);
  const inBed = timeInBedMinutes(record);
  const facts = nightFacts(record, nightStages);

  return (
    <div className={`sleep-detail tone-${sleepScoreTone(record.score)}`}>
      <header className="sleep-detail-header">
        <div>
          <p className="sleep-detail-date">{formatHappenDayLabel(record.happenDay)}</p>
          {/* The whole day's sleep. The stage split below is the main sleep's,
              which is why the naps are named rather than silently added. */}
          <h2>{formatSleepDurationMinutes(totalSleepMinutes(record))}</h2>
          <p className="sleep-detail-window">
            {window ? (
              <>
                <Moon size={13} aria-hidden="true" />
                {window}
                <AlarmClock size={13} aria-hidden="true" />
                {inBed !== undefined ? (
                  <span className="sleep-detail-inbed">
                    {t("sleep.detail.inBed", { duration: formatSleepDurationMinutes(inBed) })}
                  </span>
                ) : null}
              </>
            ) : napOnly ? (
              // Deliberately without the moon-and-alarm pair the window line
              // wears: those read "went to bed" and "woke up", which is not
              // what a nap is.
              `${t("sleep.detail.napsOnly")}${napWindowLine ? ` · ${napWindowLine}` : ""}`
            ) : (
              t("sleep.detail.noWindow")
            )}
          </p>
        </div>
        {/* What the night did for recovery, beside how it scored — one box,
            so it reads as one glance and never outweighs the night's length. */}
        <dl className="sleep-detail-figures">
          <Figure
            kind="hrv"
            label={t("sleep.curve.hrvAvg")}
            value={hrvAvg}
            unit="ms"
            note={
              hrvAvg !== undefined && hrvBaseline !== undefined
                ? t("sleep.figure.vsBaseline", { delta: signedDelta(hrvAvg - hrvBaseline) })
                : assessment?.evaluation
            }
            hover={hrvHover || undefined}
          />
          <Figure
            kind="hr"
            label={t("sleep.m.hr")}
            value={sleepHr}
            unit="bpm"
            note={
              sleepHrLow !== undefined
                ? t("sleep.figure.lowest", { bpm: Math.round(sleepHrLow) })
                : undefined
            }
            hover={
              sleepHrLow !== undefined && sleepHrHigh !== undefined
                ? `${Math.round(sleepHrLow)}–${Math.round(sleepHrHigh)} bpm`
                : undefined
            }
          />
          <Figure
            kind="score"
            label={t("sleep.trend.score")}
            value={record.score}
            note={sleepScoreLabel(record.score)}
          />
        </dl>
      </header>

      {record.completeness === "partial" ? (
        <p className="sleep-detail-partial">
          {t("sleep.detail.partial", { reason: record.partialReason ?? t("sleep.detail.stillSyncing") })}
        </p>
      ) : null}

      {napOnly ? (
        <p className="sleep-detail-naps-only">
          {t("sleep.detail.napsOnlyNote")}
        </p>
      ) : null}

      {/* The night as COROS staged it over its HRV and heart rate, on one
          clock with one cursor; each stage's total beside its lane. A day of
          naps alone has no staged night. */}
      {napOnly ? (
        <SleepNightCurve series={series} loading={seriesLoading} />
      ) : (
        <SleepNightTimeline
          happenDay={record.happenDay}
          series={series}
          seriesLoading={seriesLoading}
          stages={nightStages}
          stagesLoading={stagesLoading ?? false}
          heart={heart}
          heartLoading={heartLoading}
          bounds={sleepWindowBounds(record)}
          breakdown={stageBreakdown(record)}
        />
      )}

      {facts.length > 0 ? (
        <dl className="sleep-detail-facts" aria-label={t("sleep.detail.aria")}>
          {facts.map((fact) => (
            <Fact key={fact.key} label={fact.label} value={fact.value} hover={fact.hover} />
          ))}
        </dl>
      ) : null}
    </div>
  );
}
