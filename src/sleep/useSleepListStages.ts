import { useEffect, useRef, useState } from "react";
import { isLastNightHappenDay } from "./sleepFreshness";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { SleepStagePeriod } from "../../electron/types";

/**
 * Pages of stages one opening of the screen may ask COROS for. A page is seven
 * nights and a settled night is kept for good (`sleepStagesService.ts`), so the
 * list's month is about five pages on a first visit, and each later one asks
 * only for what is not on this machine yet. A bound, should a page answer
 * fewer nights than it holds.
 */
export const LIST_STAGE_PAGES = 10;

/**
 * Each listed night's main sleep, stage by stage, for the list's rows: asked
 * newest first, one night at a time. Main answers a night it holds at once and
 * fetches the seven-night page a missing one is in, so walking down the list
 * costs COROS a request a week, at most `LIST_STAGE_PAGES` of them. The walk
 * stops at the first answer that is not COROS's (not connected, unreachable,
 * the tool missing): every night after it would say the same.
 *
 * A night with no stages maps to null, and its row keeps the stage totals' bar.
 * The list is drawn again once per page COROS answers and once at the end, not
 * once per night: each night held in main answers at once, and every answer
 * redrew the whole screen, charts and all.
 */
export function useSleepListStages(
  api: HeraclesRecordsApi | null,
  days: readonly string[]
): ReadonlyMap<string, SleepStagePeriod | null> {
  const [known, setKnown] = useState<ReadonlyMap<string, SleepStagePeriod | null>>(() => new Map());
  const answered = useRef(new Map<string, SleepStagePeriod | null>());
  const pagesAsked = useRef(0);
  const key = days.join(",");

  useEffect(() => {
    if (!api || days.length === 0) return undefined;
    let cancelled = false;
    let changed = false;
    const publish = () => {
      if (cancelled || !changed) return;
      changed = false;
      setKnown(new Map(answered.current));
    };
    const walk = async () => {
      for (const day of days) {
        if (cancelled) return;
        if (answered.current.has(day)) continue;
        if (pagesAsked.current >= LIST_STAGE_PAGES) return;
        let next;
        try {
          next = await api.getSleepNightStages({ happenDay: day });
        } catch {
          return;
        }
        if (!next || next.happenDay !== day) continue;
        if (next.source === "network") pagesAsked.current += 1;
        if (next.mcpState !== "ready" || next.error) {
          // What is on this machine still counts; the rest waits for COROS.
          if (next.periods.length === 0) return;
        }
        const main = next.periods.find((period) => period.kind === "main") ?? null;
        // Last night with nothing yet may be a sync still to come: asked again next time.
        if (!main && isLastNightHappenDay(day)) continue;
        answered.current.set(day, main);
        changed = true;
        if (next.source === "network") publish();
      }
    };
    void walk().finally(publish);
    return () => {
      cancelled = true;
    };
    // `key` stands for `days`: the same nights in a new array ask nothing again.
  }, [api, key]);

  return known;
}
