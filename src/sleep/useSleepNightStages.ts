import { useEffect, useRef, useState } from "react";
import { isLastNightHappenDay } from "./sleepFreshness";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { SleepNightStages, TrainingHubSleepRecord } from "../../electron/types";

/**
 * Whether an answer is the night's: stages, or a settled night answered while
 * COROS could be asked (main keeps those too). An answer given while COROS was
 * unreachable, or for last night with nothing yet, is asked again next time.
 */
function worthKeeping(happenDay: string, stages: SleepNightStages): boolean {
  if (stages.periods.length > 0) return true;
  return stages.mcpState === "ready" && !stages.error && !isLastNightHappenDay(happenDay);
}

/**
 * What COROS's record of a night says, as a key: it changes when a sync lands
 * more of the night, and the night's stages may then have changed too. Passed
 * in a `refreshKey`, it reads them again past the caches.
 */
export function nightRecordKey(record: TrainingHubSleepRecord): string {
  return [
    record.happenDay,
    record.sleepStart,
    record.sleepEnd,
    record.windowMinutes,
    record.totalMinutes,
    record.completeness
  ].join("|");
}

export interface SleepNightStagesState {
  stages: SleepNightStages | null;
  loading: boolean;
}

interface Held extends SleepNightStagesState {
  day: string | null;
}

/**
 * The selected night's stages. As `useSleepNightSeries`, a night this screen
 * has seen is answered from here, so going back to it costs no frame; main
 * brings the six nights before one along, so walking down the list asks COROS
 * about once a week. A change of `refreshKey` on the same night reads it again
 * past the caches (the screen refreshed, or the night's record changed). What
 * is returned is always the asked night's: a night just picked is loading,
 * never another night's answer or none.
 */
export function useSleepNightStages(
  api: HeraclesRecordsApi | null,
  happenDay: string | null,
  refreshKey: number | string = 0
): SleepNightStagesState {
  const [held, setHeld] = useState<Held>({ day: null, stages: null, loading: false });
  const sequence = useRef(0);
  const answered = useRef(new Map<string, SleepNightStages>());
  const last = useRef({ day: happenDay, refreshKey });

  useEffect(() => {
    if (!api || !happenDay) {
      setHeld({ day: happenDay, stages: null, loading: false });
      return;
    }
    const refresh = last.current.day === happenDay && last.current.refreshKey !== refreshKey;
    last.current = { day: happenDay, refreshKey };
    if (refresh) answered.current.delete(happenDay);

    const mine = ++sequence.current;
    const known = answered.current.get(happenDay);
    if (known) {
      setHeld({ day: happenDay, stages: known, loading: false });
      return;
    }
    // A night read again keeps what it showed until the answer lands.
    setHeld((before) => ({ day: happenDay, stages: before.day === happenDay ? before.stages : null, loading: true }));
    void (async () => {
      let next: SleepNightStages | null = null;
      try {
        next = await api.getSleepNightStages({ happenDay, ...(refresh ? { refresh: true } : {}) });
        if (worthKeeping(happenDay, next)) answered.current.set(happenDay, next);
      } catch {
        // No stages drawn; the rest of the night stands on its own.
      }
      if (sequence.current === mine) setHeld({ day: happenDay, stages: next, loading: false });
    })();
  }, [api, happenDay, refreshKey]);

  const current = held.day === happenDay;
  return {
    stages: current ? held.stages : null,
    loading: current ? held.loading : Boolean(api && happenDay)
  };
}
