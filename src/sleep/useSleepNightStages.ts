import { useEffect, useRef, useState } from "react";
import { isLastNightHappenDay } from "./sleepFreshness";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { SleepNightStages } from "../../electron/types";

/**
 * Whether an answer is the night's: stages, or a settled night answered while
 * COROS could be asked (main keeps those too). An answer given while COROS was
 * unreachable, or for last night with nothing yet, is asked again next time.
 */
function worthKeeping(happenDay: string, stages: SleepNightStages): boolean {
  if (stages.periods.length > 0) return true;
  return stages.mcpState === "ready" && !stages.error && !isLastNightHappenDay(happenDay);
}

export interface SleepNightStagesState {
  stages: SleepNightStages | null;
  loading: boolean;
}

/**
 * The selected night's stages. As `useSleepNightSeries`, a night this screen
 * has seen is answered from here, so going back to it costs no frame; main
 * brings the six nights before one along, so walking down the list asks COROS
 * about once a week. `refreshKey` changes when the screen is refreshed.
 */
export function useSleepNightStages(
  api: HeraclesRecordsApi | null,
  happenDay: string | null,
  refreshKey = 0
): SleepNightStagesState {
  const [stages, setStages] = useState<SleepNightStages | null>(null);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const answered = useRef(new Map<string, SleepNightStages>());
  const lastRefresh = useRef(refreshKey);

  useEffect(() => {
    if (!api || !happenDay) {
      setStages(null);
      return;
    }
    const refresh = lastRefresh.current !== refreshKey;
    lastRefresh.current = refreshKey;
    if (refresh) answered.current.delete(happenDay);

    const mine = ++sequence.current;
    const known = answered.current.get(happenDay);
    if (known) {
      setStages(known);
      setLoading(false);
      return;
    }
    setLoading(true);
    void (async () => {
      try {
        const next = await api.getSleepNightStages({ happenDay, refresh });
        if (worthKeeping(happenDay, next)) answered.current.set(happenDay, next);
        if (sequence.current === mine) setStages(next);
      } catch {
        // No stages drawn; the rest of the night stands on its own.
        if (sequence.current === mine) setStages(null);
      } finally {
        if (sequence.current === mine) setLoading(false);
      }
    })();
  }, [api, happenDay, refreshKey]);

  return { stages, loading };
}
