import { useEffect, useRef, useState } from "react";
import { isLastNightHappenDay } from "./sleepFreshness";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { HeartSeriesSnapshot, McpAvailability } from "../../electron/types";

/** A minute's heart rate, placed in the night's own frame (local time written as UTC). */
export interface NightHeartPoint {
  /** The middle of the minute it was read in, as the day's heart curve places it. */
  localAt: number;
  /** The minute's start, for the clock it is quoted at. */
  minuteAt: number;
  bpm: number;
}

export interface SleepNightHeartState {
  /** Every reading of the two days a night can touch, oldest first; the curve takes the window's. */
  points: NightHeartPoint[] | null;
  loading: boolean;
  mcpState?: McpAvailability;
  error?: string;
}

function shiftDay(day: string, offset: number): string {
  const date = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8))));
  date.setUTCDate(date.getUTCDate() + offset);
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
}

/** A day's minutes as points: day d, minute m stands at d's midnight plus m minutes, in the night's frame. */
export function heartPointsOf(snapshot: HeartSeriesSnapshot): NightHeartPoint[] {
  const points: NightHeartPoint[] = [];
  for (const series of [...snapshot.days].sort((left, right) => left.day.localeCompare(right.day))) {
    const midnight = Date.UTC(
      Number(series.day.slice(0, 4)),
      Number(series.day.slice(4, 6)) - 1,
      Number(series.day.slice(6, 8))
    );
    series.minutes.forEach((bpm, minute) => {
      if (bpm === null || !Number.isFinite(bpm)) return;
      const minuteAt = midnight + minute * 60_000;
      points.push({ localAt: minuteAt + 30_000, minuteAt, bpm });
    });
  }
  return points;
}

/**
 * Whether an answer is the night's for good: both days answered while COROS
 * could be asked, and the night over. Last night's morning is still filling,
 * and an answer given while COROS was unreachable is asked again next time.
 */
function worthKeeping(happenDay: string, snapshot: HeartSeriesSnapshot): boolean {
  return snapshot.days.length === 2 && snapshot.mcpState === "ready" && !snapshot.error && !isLastNightHappenDay(happenDay);
}

/**
 * The heart rate a minute across the selected night (`queryHeartRateTimeSeries`):
 * the evening before the wake-up day and the wake-up day itself, which every
 * night's window falls inside. Asked as soon as a night is picked, without
 * waiting for its window. As `useSleepNightStages`, a night this screen has
 * seen is answered from here; main keeps settled days too.
 */
export function useSleepNightHeart(
  api: HeraclesRecordsApi | null,
  happenDay: string | null,
  enabled: boolean,
  refreshKey = 0
): SleepNightHeartState {
  const [state, setState] = useState<SleepNightHeartState & { day: string | null }>({
    day: null,
    points: null,
    loading: false
  });
  const sequence = useRef(0);
  const answered = useRef(new Map<string, SleepNightHeartState>());
  const lastRefresh = useRef(refreshKey);

  useEffect(() => {
    if (!api || !happenDay || !enabled) {
      setState({ day: happenDay, points: null, loading: false });
      return;
    }
    const refresh = lastRefresh.current !== refreshKey;
    lastRefresh.current = refreshKey;
    if (refresh) answered.current.delete(happenDay);

    const mine = ++sequence.current;
    const known = answered.current.get(happenDay);
    if (known) {
      setState({ ...known, day: happenDay, loading: false });
      return;
    }
    setState({ day: happenDay, points: null, loading: true });
    void (async () => {
      try {
        const snapshot = await api.getHeartSeries({
          fromDay: shiftDay(happenDay, -1),
          toDay: happenDay,
          ...(refresh ? { refresh: true } : {})
        });
        const next: SleepNightHeartState = {
          points: heartPointsOf(snapshot),
          loading: false,
          mcpState: snapshot.mcpState,
          ...(snapshot.error ? { error: snapshot.error } : {})
        };
        if (worthKeeping(happenDay, snapshot)) answered.current.set(happenDay, next);
        if (sequence.current === mine) setState({ ...next, day: happenDay });
      } catch {
        // No heart curve; the HRV and the stages stand on their own.
        if (sequence.current === mine) setState({ day: happenDay, points: [], loading: false });
      }
    })();
  }, [api, happenDay, enabled, refreshKey]);

  // A state still holding the night before is not this night's.
  return state.day === happenDay ? state : { points: null, loading: enabled && !!happenDay };
}
