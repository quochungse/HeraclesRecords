import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { LockKeyhole } from "lucide-react";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { StressHeartDay, TrainingHubActivity, TrainingHubThresholdZone } from "../../electron/types";
import { mcpNotice, mcpShortTextOr } from "../mcp/mcpNotice";
import { useTodayKey } from "../training/useTodayKey";
import { sportColorCategory } from "../training/sportColors";
import { useHeartRateZoneModel } from "../training/useHeartRateZoneModel";
import { useActivityDetailSummariesState } from "../training/useActivityDetailSummaries";
import { activityStartTimeMs } from "../training/activityWindow";
import { useI18n } from "../i18n/useI18n";
import { DayList, type DayListRow } from "./components/DayList";
import { ExerciseZonesPanel } from "./components/ExerciseZonesPanel";
import { HeartDayDetail } from "./components/HeartDayDetail";
import { HeartTrendPanel } from "./components/HeartTrends";
import { ScreenHeader } from "./components/ScreenHeader";
import {
  DAY_LIST_DAYS,
  dayDate,
  dayHeartRange,
  heartScaleAt,
  listedDays,
  sessionsOnDay,
  sleepHeartByDay,
  sleepOnDay
} from "./stressHeartModel";
import { useCachedSleepRecords, useHeartSeries, useSessionDetails, useStressHeartDays } from "./useStressHeart";
import "./stressHeart.css";

interface HeartRateViewProps {
  api: HeraclesRecordsApi | null;
  connected: boolean;
  activities: TrainingHubActivity[];
  /** The dashboard's LTHR zones, for an account whose own model has not come back. */
  lthrZones: TrainingHubThresholdZone[];
  onOpenOverview: () => void;
}

/**
 * Heart rate: the day's resting, average and range from COROS MCP, its heart
 * rate a minute (read when the day is chosen), the heart rate asleep from the
 * nights this machine keeps, and time in the athlete's own heart-rate zones
 * from the sessions' details.
 */
export function HeartRateView({ api, connected, activities, lthrZones, onOpenOverview }: HeartRateViewProps) {
  const { t } = useI18n();
  const today = useTodayKey();
  const days = useStressHeartDays(api, connected);
  // The nights of the listed days: a row's strip and the day's ladder are all
  // that read them.
  const sleepRecords = useCachedSleepRecords(api, connected, DAY_LIST_DAYS + 2);
  const { model: zoneModel } = useHeartRateZoneModel({ api, corosConnected: connected });
  const [chosenDay, setChosenDay] = useState<string | null>(null);

  const records = useMemo(() => days.snapshot?.days ?? [], [days.snapshot]);
  const byDay = useMemo(() => new Map<string, StressHeartDay>(records.map((record) => [record.day, record])), [records]);
  const nights = useMemo(() => sleepHeartByDay(sleepRecords), [sleepRecords]);
  // The month, as Sleep and Stress level list it.
  const listDays = useMemo(() => listedDays(today), [today]);
  const selectedDay = chosenDay && listDays.includes(chosenDay) ? chosenDay : today;
  const sessions = useMemo(() => sessionsOnDay(selectedDay, activities), [selectedDay, activities]);
  const sleep = useMemo(() => sleepOnDay(selectedDay, sleepRecords), [selectedDay, sleepRecords]);
  const curve = useHeartSeries(api, connected, selectedDay);
  const { refresh: refreshDays } = days;
  const { refresh: refreshCurve } = curve;
  // One button, the whole day: the figures and the curve a minute, which keeps
  // filling today with every sync.
  const refreshAll = useCallback(() => {
    refreshDays();
    refreshCurve();
  }, [refreshDays, refreshCurve]);
  // Every listed day's sessions, newest first, for their highest heart rate:
  // the list COROS sends has none, so it is read once from each session's
  // detail into its stored summary (`requireHeartRate`) and from there after.
  const listFrom = listDays[listDays.length - 1];
  const listSessions = useMemo(() => {
    const from = listFrom ? dayDate(listFrom).getTime() : Number.POSITIVE_INFINITY;
    return activities
      .filter((activity) => (activityStartTimeMs(activity) ?? 0) >= from && activity.avgHr !== undefined)
      .sort((left, right) => (activityStartTimeMs(right) ?? 0) - (activityStartTimeMs(left) ?? 0));
  }, [activities, listFrom]);
  // Each listed day's sessions, for its strip: placed once, not again each
  // time a session's highest heart rate lands.
  const listSessionsByDay = useMemo(
    () => new Map(listDays.map((day) => [day, sessionsOnDay(day, listSessions)])),
    [listDays, listSessions]
  );
  const { summaries } = useActivityDetailSummariesState({
    api,
    activities: listSessions,
    enabled: connected,
    requireHeartRate: true
  });
  const sessionActivities = useMemo(() => sessions.map((session) => session.activity), [sessions]);
  const { details, answers } = useSessionDetails(api, sessionActivities);

  const mcpState = days.snapshot?.mcpState ?? curve.mcpState;
  const banner = mcpNotice("heart", mcpState);
  const errors = [...new Set([days.error, curve.error].filter((error): error is string => Boolean(error)))];

  const rows = useMemo(
    () =>
      listDays.map((day): DayListRow => {
        const record = byDay.get(day);
        const range = dayHeartRange(record);
        const resting = record?.restingHr !== undefined ? Math.round(record.restingHr) : "–";
        const meta = !range
          ? t("heart.list.noReadings")
          : day === today || record?.avgHr === undefined
            ? t("heart.list.metaToday", { resting })
            : t("heart.list.meta", { avg: Math.round(record.avgHr), resting });
        // The day's ladder in small, on its scale: the night's range, and each
        // session from its average to its highest (its stored summary's, or
        // its detail's once the day is opened); a mark at its average while
        // neither has answered yet.
        const night = nights.get(day);
        return {
          day,
          // The day's lowest to highest leads the row; resting and average follow.
          figure: range ? `${Math.round(range[0])}–${Math.round(range[1])}` : undefined,
          tone: "is-plain",
          meta,
          strip: range ? (
            <span className="heart-day-row-range" aria-hidden="true">
              <i
                className="is-day"
                style={{
                  left: heartScaleAt(range[0]),
                  width: `calc(${heartScaleAt(range[1])} - ${heartScaleAt(range[0])})`
                }}
              />
              {night?.minHr !== undefined && night.maxHr !== undefined ? (
                <i
                  className="is-sleep"
                  style={{
                    left: heartScaleAt(night.minHr),
                    width: `calc(${heartScaleAt(night.maxHr)} - ${heartScaleAt(night.minHr)})`
                  }}
                />
              ) : null}
              {(listSessionsByDay.get(day) ?? []).map((session) => {
                const known = summaries.get(session.activity.activityId)?.heartRate;
                const average = known?.avg ?? session.activity.avgHr!;
                const highest = details.get(session.activity.activityId)?.maxHr ?? known?.max;
                const color = {
                  "--heart-session-color": `var(--sport-${sportColorCategory(session.activity.sportType)})`
                } as CSSProperties;
                return highest !== undefined && highest > average ? (
                  <i
                    key={session.activity.activityId}
                    className="is-session"
                    style={{
                      ...color,
                      left: heartScaleAt(average),
                      width: `calc(${heartScaleAt(highest)} - ${heartScaleAt(average)})`
                    }}
                  />
                ) : (
                  <b key={session.activity.activityId} className="is-session" style={{ ...color, left: heartScaleAt(average) }} />
                );
              })}
            </span>
          ) : undefined
        };
      }),
    // `answers`: a session's detail arriving lets its strip reach its highest.
    [listDays, byDay, nights, listSessionsByDay, today, t, details, answers, summaries]
  );

  if (!connected) {
    return (
      <section className="panel data-connect-panel">
        <LockKeyhole size={24} aria-hidden="true" />
        <div>
          <h3>{t("common.connectFirst.title")}</h3>
          <p>{t("heart.connectBody")}</p>
        </div>
        <button type="button" className="primary-button" onClick={onOpenOverview}>
          {t("common.openOverview")}
        </button>
      </section>
    );
  }

  return (
    <div className="stack stress-heart-view heart-rate-view">
      <ScreenHeader
        title={t("heart.title")}
        snapshot={days.snapshot}
        loading={days.loading}
        refreshing={days.refreshing}
        refreshLabel={t("heart.refresh")}
        refreshingLabel={t("heart.refreshing")}
        onRefresh={refreshAll}
      />

      {errors.map((error) => (
        <p key={error} className="stress-details-error">
          {t("stress.corosError", { error })}
        </p>
      ))}
      {banner ? <p className="stress-details-error">{banner}</p> : null}

      <section className="panel stress-day-panel">
        <div className="stress-day-split">
          <div className="stress-day-list-pane">
            <h2 className="stress-pane-title">{t("stress.recent")}</h2>
            <div className="stress-day-list-scroll">
              <DayList
                rows={rows}
                today={today}
                selectedDay={selectedDay}
                onSelect={setChosenDay}
                ariaLabel={t("stress.list.aria")}
                empty={
                  records.length > 0
                    ? undefined
                    : days.loading
                      ? t("stress.loadingDays")
                      : mcpShortTextOr(mcpState, t("stress.list.noneShort"), t("stress.list.none"))
                }
              />
            </div>
          </div>
          <div className="stress-day-main">
            <HeartDayDetail
              day={selectedDay}
              record={byDay.get(selectedDay)}
              byDay={byDay}
              night={nights.get(selectedDay)}
              series={curve.byDay.get(selectedDay)}
              seriesLoading={curve.loading}
              sleep={sleep}
              sessions={sessions}
              details={details}
              summaries={summaries}
              accountFamily={zoneModel?.family}
              isToday={selectedDay === today}
            />
          </div>
        </div>
      </section>

      {records.length > 1 ? <HeartTrendPanel days={records} byDay={byDay} today={today} /> : null}

      <ExerciseZonesPanel api={api} activities={activities} zoneModel={zoneModel} lthrZones={lthrZones} />
    </div>
  );
}
