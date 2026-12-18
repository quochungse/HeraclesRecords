import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import type { TrainingHubSleepRecord, TrainingHubSleepSummary } from "../../../electron/types";
import { isNapOnlyRecord, isSleepDayRecord, totalSleepMinutes } from "../../../electron/sleepMetrics";
import { pickLastNightSleep } from "../../sleep/sleepFreshness";
import { formatSleepNightDates } from "../../sleep/sleepNightDates";
import { sleepScoreLabel, sleepScoreTone } from "../../sleep/sleepScore";
import { drawableStages } from "../../sleep/sleepStages";
import { nightRecordKey, useSleepNightStages } from "../../sleep/useSleepNightStages";
import type { HeraclesRecordsApi } from "../../heraclesrecords-api";
import { SleepClock } from "./SleepClock";
import { MCP_SLEEP_SUBJECT, mcpTextOr } from "../../mcp/mcpNotice";
import {
  formatSleepDurationMinutes,
  formatSleepNightLabel,
  getLocalHappenDayKey
} from "../formatters";
import { buildSleepWeekTotals, SLEEP_WEEK_DAYS } from "../sleepWeekTotals";
import type { TrainingTrendPoint } from "../types";
import { t } from "../../i18n/core";
import { useI18n } from "../../i18n/useI18n";

const NO_POINTS: TrainingTrendPoint[] = [];

/** Deep first, as a night is read. */
const STAGE_ORDER = ["deep", "light", "rem", "awake"];

function formatWholeMinutes(minutes: number | undefined): string {
  return minutes !== undefined && minutes > 0 ? formatSleepDurationMinutes(minutes) : "–";
}

function SleepStages({ record }: { record: TrainingHubSleepRecord }) {
  const slices = drawableStages(record).sort(
    (left, right) => STAGE_ORDER.indexOf(left.key) - STAGE_ORDER.indexOf(right.key)
  );
  return (
    <dl className="overview-sleep-stages" aria-label={t("overview.today.stages")}>
      {slices.map((slice) => (
        <div key={slice.key}>
          <dt>
            <i style={{ background: `var(--sleep-${slice.key})` }} aria-hidden="true" />
            {slice.label}
          </dt>
          <dd className="figure">{formatWholeMinutes(slice.minutes)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The newest night on record, said beside a column that has none for last night. */
function staleNightSummary(record: TrainingHubSleepRecord): string {
  const parts = [formatSleepNightLabel(record)];
  const total = totalSleepMinutes(record);
  if (total !== undefined) {
    parts.push(formatSleepDurationMinutes(total));
  }
  if (record.score !== undefined && Number.isFinite(record.score)) {
    parts.push(t("overview.sleep.score", { score: Math.round(record.score) }));
  }
  return parts.join(" · ");
}

function roundOr(value: number | undefined): string {
  return value !== undefined && Number.isFinite(value) && value > 0 ? String(Math.round(value)) : "–";
}

/**
 * Last night, as the Readiness panel's middle column: the night on a watch
 * face (`SleepClock`) with its score, time asleep and clock in the middle,
 * beside it the night's two recovery figures over its time in each stage,
 * and the seven days the night ends. The face spans the rows the week's
 * status and chart take, so it stands as tall as both.
 *
 * The heart rate is the one slept at (the sleep record's average), never
 * COROS's daytime resting HR: a resting figure moves with the whole day, a
 * night's does not.
 */
export function TodaySleep({
  api = null,
  sleep,
  points = NO_POINTS,
  connecting = false,
  refreshing = false,
  refreshRequested = false,
  onOpenDetails
}: {
  api?: HeraclesRecordsApi | null;
  sleep?: TrainingHubSleepSummary | null;
  points?: TrainingTrendPoint[];
  connecting?: boolean;
  refreshing?: boolean;
  /**
   * The athlete's own refresh is in flight. Its end asks COROS for the night's
   * stages again, as does a new reading of the night's record; the first
   * snapshot arriving is neither.
   */
  refreshRequested?: boolean;
  onOpenDetails?: () => void;
}) {
  useI18n();
  // Only last night may be shown under this heading: `sleep.latest` is the
  // newest night COROS returned, which on an unsynced watch is days old.
  const lastNight = pickLastNightSleep(sleep);
  // DEV-BUILD SCAFFOLD, as on the Sleep card this replaced: a watch that has
  // not synced today leaves the column empty, which makes the layout
  // impossible to judge, so a development build falls back to the newest main
  // sleep on record. The dates name that night's own days.
  const previewNight = import.meta.env.DEV
    ? [...(sleep?.records ?? [])]
        .filter(isSleepDayRecord)
        .sort((left, right) => right.happenDay.localeCompare(left.happenDay))[0]
    : undefined;
  const night = lastNight ?? previewNight;
  const staleNight = !night ? sleep?.latest : undefined;
  const napOnly = night !== undefined && isNapOnlyRecord(night);
  const score = night?.score !== undefined && Number.isFinite(night.score) ? Math.round(night.score) : undefined;
  const tone = sleepScoreTone(score);
  const nightPoint = night ? points.find((point) => point.date === night.happenDay) : undefined;
  const busy = connecting || refreshing;
  const endKey = night?.happenDay ?? getLocalHappenDayKey();
  const week = useMemo(
    () => buildSleepWeekTotals(sleep?.records ?? [], points, endKey),
    [sleep, points, endKey]
  );
  // The face draws the night's stages from the Sleep screen's own source and
  // cache; the athlete's refresh of the Overview asks COROS for them again.
  const [stagesRefresh, setStagesRefresh] = useState(0);
  const wasRequested = useRef(refreshRequested);
  useEffect(() => {
    if (wasRequested.current && !refreshRequested) setStagesRefresh((count) => count + 1);
    wasRequested.current = refreshRequested;
  }, [refreshRequested]);
  // So does a new reading of the night (a sync landing more of it), however it arrived.
  const { stages } = useSleepNightStages(
    api,
    night && !napOnly ? night.happenDay : null,
    `${stagesRefresh}:${night ? nightRecordKey(night) : ""}`
  );
  const mainPeriod =
    stages && night && stages.happenDay === night.happenDay
      ? stages.periods.find((period) => period.kind === "main")
      : undefined;

  return (
    <>
      <div className="overview-today-cell overview-today-head is-sleep">
        <p className="eyebrow">{t("nav.sleep")}</p>
        {night ? <span className="overview-today-date">{formatSleepNightDates(night)}</span> : null}
        {onOpenDetails ? (
          <button
            type="button"
            className="overview-today-open"
            onClick={onOpenDetails}
            aria-label={t("overview.sleep.openDetails")}
            title={t("overview.sleep.openDetails")}
          >
            {busy ? (
              <Loader2 className="spin" size={15} aria-hidden="true" />
            ) : (
              <ArrowUpRight size={15} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {night ? (
        <div className="overview-today-cell overview-today-vis is-sleep">
          <div className="overview-sleep-layout">
            {napOnly ? (
              <div className="overview-sleep-naps">
                <p className={`overview-sleep-score tone-${tone}`}>
                  <span className="figure">{score ?? "–"}</span>
                  {score !== undefined ? <span className="overview-sleep-band">{sleepScoreLabel(score)}</span> : null}
                </p>
                <p className="overview-today-note">{t("overview.sleep.napsOnlyNote")}</p>
              </div>
            ) : (
              <SleepClock record={night} period={mainPeriod} />
            )}
            <div className="overview-sleep-side">
              <dl className="overview-sleep-pair">
                <div>
                  <dt>{t("overview.today.overnightHrv")}</dt>
                  <dd>
                    <span className="figure">{roundOr(nightPoint?.avgSleepHrv)}</span>
                    <span className="overview-today-unit">ms</span>
                  </dd>
                </div>
                <div>
                  <dt>{t("overview.today.sleepHr")}</dt>
                  <dd>
                    <span className="figure">{roundOr(night.avgHr)}</span>
                    <span className="overview-today-unit">bpm</span>
                  </dd>
                </div>
              </dl>
              {napOnly ? null : <SleepStages record={night} />}
              {night.completeness === "partial" ? (
                <p className="overview-today-note">
                  {t("overview.sleep.partial", {
                    reason: night.partialReason ?? t("overview.sleep.stillSyncing")
                  })}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="overview-today-cell overview-today-body is-sleep">
          <p className="overview-today-message">
            {connecting
              ? t("overview.sleep.connecting")
              : refreshing
                ? t("overview.sleep.syncing")
                : mcpTextOr(sleep?.mcpState, MCP_SLEEP_SUBJECT, t("overview.sleep.noneYet"))}
          </p>
          {staleNight && !busy ? (
            <p className="overview-today-note">
              {t("overview.sleep.mostRecent", { summary: staleNightSummary(staleNight) })}
            </p>
          ) : null}
        </div>
      )}

      <div className="overview-today-cell overview-today-foot is-sleep">
        <p className="eyebrow">{t("overview.sleepTrend.lastDays", { days: SLEEP_WEEK_DAYS })}</p>
        <dl>
          <div>
            <dt>{t("overview.sleepWeek.avgSleep")}</dt>
            <dd className="figure">{formatWholeMinutes(week.avgSleepMinutes)}</dd>
          </div>
          <div>
            <dt>{t("overview.sleepWeek.avgScore")}</dt>
            <dd className="figure">{roundOr(week.avgScore)}</dd>
          </div>
          <div>
            <dt>{t("overview.sleepWeek.hrvRange")}</dt>
            <dd>
              <span className="figure">
                {week.hrvMin !== undefined && week.hrvMax !== undefined
                  ? `${Math.round(week.hrvMin)}–${Math.round(week.hrvMax)}`
                  : "–"}
              </span>
              {week.hrvMin !== undefined ? <span className="overview-today-unit">ms</span> : null}
            </dd>
          </div>
        </dl>
      </div>
    </>
  );
}
