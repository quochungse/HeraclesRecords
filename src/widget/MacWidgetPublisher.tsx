import { useEffect, useMemo, useRef, useState } from "react";
import type {
  SleepNightStages,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  TrainingHubStatus,
  TrainingHubUpcomingWorkout
} from "../../electron/types";
import type { HallOfRecordsState } from "../records/useHallOfRecords";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import { useI18n } from "../i18n/useI18n";
import { isNapOnlyRecord } from "../../electron/sleepMetrics";
import { pickLastNightSleep } from "../sleep/sleepFreshness";
import { nightRecordKey } from "../sleep/useSleepNightStages";
import { useLoadSource } from "../training/loadSource";
import { readStoredSportColors, sportColorCategory } from "../training/sportColors";
import type { TrainingHubLoadStatus, TrainingHubSnapshot } from "../training/types";
import { useTodayKey } from "../training/useTodayKey";
import { useUnitSystem } from "../units/UnitSystemProvider";
import {
  buildMacWidgetSnapshot,
  macWidgetLatestActivities,
  macWidgetReadSettled,
  newestActivity,
  type MacWidgetHall,
  type MacWidgetStrengthReader
} from "./macWidgetSnapshot";

/** Data lands in pieces; one snapshot once they have. */
const PUBLISH_DELAY_MS = 1_500;
/** Rounds of Strength's breakdowns read for the widget's year, as its screen drains them. */
const STRENGTH_ROUNDS = 8;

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
  // Whether a widget has been placed (main wrote a snapshot into its container): only then is
  // anything read from COROS for the widget alone.
  const [placed, setPlaced] = useState(false);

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

  // The Labours once the hall has settled, and never its samples.
  const { labours, result, settled: hallSettled, sample, summaries } = hall;
  const hallReading = useMemo<MacWidgetHall | undefined>(
    () =>
      hallSettled && !sample
        ? { labours, withinReach: result.withinReach }
        : undefined,
    [hallSettled, sample, labours, result]
  );

  // The latest sessions' routes, zones and training effect (the newest of any sport and of each
  // sport a Latest session widget may be set to): each one's detail, read once per session.
  const latest = useMemo(() => macWidgetLatestActivities(activities), [activities]);
  const [lastDetails, setLastDetails] = useState<Readonly<Record<string, TrainingHubActivityDetail>>>({});
  useEffect(() => {
    if (!api || api.platform !== "darwin") return;
    const unread = latest.filter((activity) => !(activity.activityId in lastDetails));
    if (unread.length === 0) return;
    let live = true;
    void Promise.all(
      unread.map((activity) =>
        api.getTrainingHubActivityDetail(activity.activityId, activity.sportType, activity).then(
          (detail) => [activity.activityId, detail] as const,
          () => undefined
        )
      )
    ).then((read) => {
      const found = read.filter((pair): pair is readonly [string, TrainingHubActivityDetail] => pair !== undefined);
      if (!live || found.length === 0) return;
      // Only the sessions still drawn are kept.
      const kept = new Set(latest.map((activity) => activity.activityId));
      setLastDetails((held) => ({
        ...Object.fromEntries(Object.entries(held).filter(([id]) => kept.has(id))),
        ...Object.fromEntries(found)
      }));
    });
    return () => {
      live = false;
    };
  }, [api, latest, lastDetails]);

  // Strength's muscles and movements, from the sessions its screen reads (COROS's, Hevy's or both,
  // as set there), over the widget's year: once a widget is placed, again when a strength session
  // is added.
  const newestStrength = useMemo(
    () => newestActivity(activities.filter((activity) => sportColorCategory(activity.sportType) === "strength"))?.activityId,
    [activities]
  );
  const [strength, setStrength] = useState<MacWidgetStrengthReader>();
  useEffect(() => {
    if (!api || !placed || newestStrength === undefined) return;
    let live = true;
    void (async () => {
      const reader = await import("./macWidgetStrength");
      const source = reader.macWidgetStrengthSource();
      let history = await api.syncStrengthHistory({ days: 365, source }).catch(() => undefined);
      for (let round = 0; live && history && history.pending > 0 && round < STRENGTH_ROUNDS; round += 1) {
        const next = await api.syncStrengthHistory({ days: 365, source }).catch(() => undefined);
        if (!next) break;
        history = next;
        if ((next.fetched ?? 0) === 0) break;
      }
      if (live && history) setStrength(reader.macWidgetStrength(history.sessions));
    })();
    return () => {
      live = false;
    };
  }, [api, placed, newestStrength]);

  // Last night's stages, for the Sleep widgets' face: read from the Sleep screen's cache (Overview
  // has usually asked already) once a widget is placed, and again when the window comes to the
  // front. A new reading of the night's record (a sync landing more of it) reads them past the
  // caches — a night read half-synced is not kept all day. The snapshot's other changes ask
  // nothing: a load rebuilds it several times over, and each asked COROS again while last night
  // had no stages yet.
  const lastNight = pickLastNightSleep(snapshot?.sleep);
  const stagedDay = lastNight && !isNapOnlyRecord(lastNight) ? lastNight.happenDay : undefined;
  const nightKey = lastNight && stagedDay !== undefined ? nightRecordKey(lastNight) : undefined;
  const nightKeyRead = useRef<string | undefined>(undefined);
  const [lastNightStages, setLastNightStages] = useState<SleepNightStages>();
  useEffect(() => {
    if (!api || !placed || stagedDay === undefined || nightKey === undefined) return;
    const before = nightKeyRead.current;
    const refresh = before !== undefined && before !== nightKey && before.startsWith(`${stagedDay}|`);
    nightKeyRead.current = nightKey;
    let live = true;
    api.getSleepNightStages({ happenDay: stagedDay, ...(refresh ? { refresh: true } : {}) }).then(
      (stages) => {
        if (!live || stages.happenDay !== stagedDay) return;
        // The same answer again (a focus within the cache's life) rebuilds no snapshot.
        setLastNightStages((held) =>
          held?.happenDay === stages.happenDay &&
          held.fetchedAt === stages.fetchedAt &&
          held.periods.length === stages.periods.length
            ? held
            : stages
        );
      },
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [api, placed, stagedDay, nightKey, focusCount]);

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
        lastDetails,
        summaries,
        athlete: { birthday, sex },
        strength,
        lastNightStages
      });
      api.publishMacWidget(built).then(
        (result) => {
          // A development build has no widget but keeps publishing, as if one were placed: main
          // writes each snapshot for the preview.
          if (result === "published" || result === "unchanged" || (result === "no-widget" && import.meta.env.DEV)) {
            setPlaced(true);
          }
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
    lastDetails,
    summaries,
    strength,
    lastNightStages,
    birthday,
    sex,
    locale,
    todayKey,
    focusCount
  ]);

  return null;
}
