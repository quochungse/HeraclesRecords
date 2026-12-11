import { useEffect, useMemo, useRef, useState } from "react";
import type {
  TrainingHubActivity,
  TrainingHubActivityDetail,
  TrainingHubStatus,
  TrainingHubUpcomingWorkout
} from "../../electron/types";
import type { HallOfRecordsState } from "../records/useHallOfRecords";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import { useI18n } from "../i18n/useI18n";
import { useLoadSource } from "../training/loadSource";
import { readStoredSportColors } from "../training/sportColors";
import type { TrainingHubLoadStatus, TrainingHubSnapshot } from "../training/types";
import { useTodayKey } from "../training/useTodayKey";
import { useUnitSystem } from "../units/UnitSystemProvider";
import {
  buildMacWidgetSnapshot,
  macWidgetReadSettled,
  newestActivity,
  type MacWidgetHall
} from "./macWidgetSnapshot";

/** Data lands in pieces; one snapshot once they have. */
const PUBLISH_DELAY_MS = 1_500;

/**
 * Hands the macOS widget what Overview holds, whenever it changes, the day
 * turns over, the language, unit or load changes, or the window comes to the
 * front (a widget added meanwhile has nothing yet). Draws nothing.
 *
 * Nothing is sent while COROS is still being read or could not be read: an
 * empty list then is not an empty calendar, and the widget keeps what it last
 * had rather than say "Rest day". Off macOS, or in a build without the widget,
 * main says so once and nothing is sent again.
 */
export function MacWidgetPublisher({
  api,
  status,
  snapshotStatus,
  activitiesStatus,
  upcomingWorkouts,
  activities,
  snapshot,
  hall,
  athlete
}: {
  api: HeraclesRecordsApi | undefined;
  status: TrainingHubStatus | null;
  snapshotStatus: TrainingHubLoadStatus;
  activitiesStatus: TrainingHubLoadStatus;
  upcomingWorkouts: TrainingHubUpcomingWorkout[];
  activities: TrainingHubActivity[];
  snapshot: TrainingHubSnapshot | null;
  hall: HallOfRecordsState;
  /** COROS's profile, once read: Running engine rates VO2 max for age and sex. */
  athlete: { birthday?: number; sex?: number };
}) {
  const { locale } = useI18n();
  const { unitSystem } = useUnitSystem();
  const { source: loadSource } = useLoadSource();
  const todayKey = useTodayKey();
  const stopped = useRef(false);
  const { birthday, sex } = athlete;
  const [focusCount, setFocusCount] = useState(0);

  // COROS's dashboard is read afresh on every load, never from a cache: the
  // moment a new one arrives is when its recovery reading was taken.
  const readTimes = useRef(new WeakMap<object, number>());
  const dashboard = snapshot?.dashboard ?? null;
  const dashboardReadAt = useMemo(() => {
    if (!dashboard) return undefined;
    const known = readTimes.current.get(dashboard);
    if (known !== undefined) return known;
    const now = Date.now();
    readTimes.current.set(dashboard, now);
    return now;
  }, [dashboard]);

  // The Labours and the newest milestone once the hall has settled, and never its samples.
  const { labours, result, settled: hallSettled, sample, summaries } = hall;
  const hallReading = useMemo<MacWidgetHall | undefined>(
    () =>
      hallSettled && !sample
        ? { labours, withinReach: result.withinReach, milestones: result.milestones }
        : undefined,
    [hallSettled, sample, labours, result]
  );

  // The latest session's route, zones and training effect: its detail, read once per session.
  const latest = useMemo(() => newestActivity(activities), [activities]);
  const [lastDetail, setLastDetail] = useState<{ activityId: string; detail: TrainingHubActivityDetail }>();
  useEffect(() => {
    if (!api || api.platform !== "darwin" || !latest || lastDetail?.activityId === latest.activityId) return;
    let live = true;
    api.getTrainingHubActivityDetail(latest.activityId, latest.sportType, latest).then(
      (detail) => {
        if (live) setLastDetail({ activityId: latest.activityId, detail });
      },
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [api, latest, lastDetail?.activityId]);

  useEffect(() => {
    const onFocus = () => setFocusCount((count) => count + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const signedIn = Boolean(status?.authenticated);
  const settled = macWidgetReadSettled(status, snapshotStatus, activitiesStatus);

  useEffect(() => {
    if (!api || api.platform !== "darwin" || typeof api.publishMacWidget !== "function") return;
    if (stopped.current || !settled) return;
    const timer = window.setTimeout(() => {
      const built = buildMacWidgetSnapshot({
        now: new Date(),
        signedIn,
        unitSystem,
        loadSource,
        sportColors: readStoredSportColors(),
        upcomingWorkouts,
        activities,
        snapshot,
        dashboardReadAt,
        hall: hallReading,
        lastDetail,
        summaries,
        athlete: { birthday, sex }
      });
      api.publishMacWidget(built).then(
        (result) => {
          // A development build keeps publishing: main writes each snapshot for the preview.
          if (result === "not-mac" || (result === "no-widget" && !import.meta.env.DEV)) {
            stopped.current = true;
          }
        },
        () => undefined
      );
    }, PUBLISH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [
    api,
    settled,
    signedIn,
    unitSystem,
    loadSource,
    upcomingWorkouts,
    activities,
    snapshot,
    dashboardReadAt,
    hallReading,
    lastDetail,
    summaries,
    birthday,
    sex,
    locale,
    todayKey,
    focusCount
  ]);

  return null;
}
