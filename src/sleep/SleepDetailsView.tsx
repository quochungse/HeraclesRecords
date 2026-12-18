import { useCallback, useEffect, useMemo, useState } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { SleepNightDetail } from "./components/SleepNightDetail";
import { SleepNightList } from "./components/SleepNightList";
import { SleepTrendChart } from "./components/SleepTrendChart";
import { SLEEP_HISTORY_DAYS, useSleepHistory } from "./useSleepHistory";
import { useSleepNightSeries } from "./useSleepNightSeries";
import { nightRecordKey, useSleepNightStages } from "./useSleepNightStages";
import { useSleepNightHeart } from "./useSleepNightHeart";
import { useSleepListStages } from "./useSleepListStages";
import { isNapOnlyRecord } from "../../electron/sleepMetrics";
import { HrvBaselineChart } from "../training/components/HrvBaselineChart";
import { MCP_SLEEP_SUBJECT, mcpNotice } from "../mcp/mcpNotice";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { TrainingTrendPoint } from "../training/types";
import { getIntlLocale, plural, t } from "../i18n/core";
import "./sleep.css";

interface SleepDetailsViewProps {
  api: HeraclesRecordsApi | null;
  connected: boolean;
  /**
   * Nightly HRV and its baseline, from the training snapshot App.tsx already
   * holds. They arrive as a prop rather than through `useSleepHistory` because
   * COROS sends no HRV with a sleep record at all — it lives in daily metrics.
   */
  trendPoints: TrainingTrendPoint[];
  /** Whether that snapshot has arrived; `[]` alone cannot say. */
  trendPointsLoading?: boolean;
  onOpenOverview: () => void;
}

function formatFetchedAt(fetchedAt?: number): string | null {
  if (fetchedAt === undefined || !Number.isFinite(fetchedAt)) {
    return null;
  }

  return new Intl.DateTimeFormat(getIntlLocale(), {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric"
  }).format(new Date(fetchedAt));
}

export function SleepDetailsView({
  api,
  connected,
  trendPoints,
  trendPointsLoading = false,
  onOpenOverview
}: SleepDetailsViewProps) {
  const { snapshot, loading, refreshing, error, refresh } = useSleepHistory(
    api,
    connected
  );
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const records = useMemo(() => snapshot?.records ?? [], [snapshot]);
  // Re-answered on every read, cache hits included — as current as the screen.
  const mcpState = snapshot?.mcpState;
  const mcpBanner = mcpNotice(MCP_SLEEP_SUBJECT, mcpState);

  // Follow the newest night until the athlete picks one, and let go of a
  // selection whose night has fallen out of the window.
  useEffect(() => {
    if (records.length === 0) {
      setSelectedDay(null);
      return;
    }

    setSelectedDay((current) =>
      current && records.some((record) => record.happenDay === current)
        ? current
        : records[0].happenDay
    );
  }, [records]);

  const selected =
    records.find((record) => record.happenDay === selectedDay) ?? null;
  const {
    series,
    loading: seriesLoading,
    refresh: refreshSeries
  } = useSleepNightSeries(api, selectedDay);
  const [stagesRefresh, setStagesRefresh] = useState(0);
  // A refresh, or a new reading of the night from COROS, reads its stages again.
  const { stages, loading: stagesLoading } = useSleepNightStages(
    api,
    selectedDay,
    `${stagesRefresh}:${selected ? nightRecordKey(selected) : ""}`
  );
  const stagedDays = useMemo(
    () => records.filter((record) => !isNapOnlyRecord(record)).map((record) => record.happenDay),
    [records]
  );
  const walkedStages = useSleepListStages(api, stagedDays);
  // The night open is read again on a refresh; its row draws what it shows.
  const listStages = useMemo(() => {
    const main = stages?.periods.find((period) => period.kind === "main");
    if (!stages || !main || walkedStages.get(stages.happenDay) === main) return walkedStages;
    return new Map(walkedStages).set(stages.happenDay, main);
  }, [walkedStages, stages]);
  // A day of naps alone has no night to lay a heart rate over.
  const { points: heart, loading: heartLoading } = useSleepNightHeart(
    api,
    selectedDay,
    !!selected && !isNapOnlyRecord(selected),
    stagesRefresh
  );

  // One button, the whole screen: refreshing the nights but leaving the curve
  // on a cached copy would have the two halves of the panel describing
  // different fetches.
  const refreshAll = useCallback(() => {
    refresh();
    refreshSeries();
    setStagesRefresh((count) => count + 1);
  }, [refresh, refreshSeries]);
  const fetchedAtLabel = formatFetchedAt(snapshot?.fetchedAt);

  if (!connected) {
    return (
      <section className="panel data-connect-panel">
        <LockKeyhole size={24} aria-hidden="true" />
        <div>
          <h3>{t("common.connectFirst.title")}</h3>
          <p>{t("sleep.connectBody")}</p>
        </div>
        <button type="button" className="primary-button" onClick={onOpenOverview}>
          {t("common.openOverview")}
        </button>
      </section>
    );
  }

  const countLabel =
    records.length === 0
      ? loading
        ? t("sleep.loadingNights")
        : t("sleep.noNights")
      : plural("sleep.nightsOnFile", records.length);

  return (
    // Deliberately not `stack-fill`: this screen is a document that grows past
    // the window — a list, a night, a month of trend — and the fill variant
    // pins it to the viewport, which is what was clipping the detail pane.
    <div className="stack sleep-details-view">
      <header className="sleep-page-header">
        <div className="sleep-page-heading">
          <p className="eyebrow">COROS</p>
          <h1>{t("sleep.title")}</h1>
          <p className="sleep-page-subtitle">
            {countLabel}
            {fetchedAtLabel ? (
              <>
                <span aria-hidden="true"> · </span>
                {snapshot?.source === "cache"
                  ? t("sleep.cachedAt", { time: fetchedAtLabel })
                  : t("sleep.updatedAt", { time: fetchedAtLabel })}
              </>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          className="icon-button sleep-refresh-button"
          onClick={refreshAll}
          disabled={refreshing || loading}
          aria-label={refreshing ? t("sleep.refreshing") : t("sleep.refresh")}
          title={t("common.refresh")}
        >
          <RefreshCw
            size={16}
            className={refreshing ? "spin" : undefined}
            aria-hidden="true"
          />
        </button>
      </header>

      {error ? (
        <p className="sleep-details-error">
          {t("sleep.corosError", { error })}
        </p>
      ) : null}

      {/* The one place here that says where to connect; the empties inside
          name the cause and stop. */}
      {mcpBanner ? (
        <p className="sleep-details-error">{mcpBanner}</p>
      ) : null}

      <section className="panel sleep-details-panel">
        <div className="sleep-details-split">
          <div className="sleep-details-list">
            <h2 className="sleep-pane-title">{t("sleep.recent")}</h2>
            <div className="sleep-night-list-scroll">
              <SleepNightList
                records={records}
                selectedDay={selectedDay}
                onSelect={setSelectedDay}
                loading={loading}
                mcpState={mcpState}
                stagesByDay={listStages}
              />
            </div>
          </div>

          <div className="sleep-details-main">
            <SleepNightDetail
              record={selected}
              series={series}
              seriesLoading={seriesLoading}
              stages={stages}
              stagesLoading={stagesLoading}
              heart={heart}
              heartLoading={heartLoading}
              pending={loading && records.length === 0}
              hasNights={records.length > 0}
              mcpState={mcpState}
              trendPoint={trendPoints.find((point) => point.date === selectedDay)}
            />
          </div>
        </div>
      </section>

      <section className="panel sleep-trend-panel">
        <h2 className="sleep-pane-title">{t("sleep.trendTitle")}</h2>
        <SleepTrendChart
          records={records}
          selectedDay={selectedDay ?? undefined}
          onSelectDay={setSelectedDay}
          mcpState={mcpState}
          loading={loading && records.length === 0}
        />
      </section>

      <HrvBaselineChart
        points={trendPoints}
        loading={trendPointsLoading}
        days={SLEEP_HISTORY_DAYS}
      />
    </div>
  );
}
