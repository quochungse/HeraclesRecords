import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getLocalHappenDayKey } from "../training/formatters";
import type { LabourId, LabourState } from "./labours";
import {
  markAnnounced,
  markSeen,
  readNoticeState,
  reckonNotices,
  writeNoticeState,
  type NoticeState
} from "./recordsNotices";
import type { HallOfRecordsState } from "./useHallOfRecords";
import { publishLocalStorageNow } from "../settings/localStoragePublisher";

export interface RecordsNotices {
  /** Unseen recent milestones: the Timeline's rail count. */
  freshCount: number;
  /** What the open visit to the hall marks "New" — captured as it began. */
  visitNew: ReadonlySet<string>;
  /** Stages reached and not yet seen on the Labours screen: its rail count. */
  freshStageCount: number;
  /** The stages the open visit to the Labours marks "New", as `labourStageKey`. */
  visitNewStages: ReadonlySet<string>;
  /** The labour completed, shown one at a time when two complete at once. */
  celebration: Celebration | null;
  closeCelebration: () => void;
  /** A labour complete, celebrated again on the athlete's asking. */
  celebrate: (labourId: LabourId) => void;
}

interface Celebration {
  labour: LabourState;
  /** Its place in the order the twelve were completed, from 1. */
  completed: number;
}

/**
 * Reckons what the athlete has not been told — new milestones, labour stages
 * reached — once every source has answered (`settled`), and again whenever
 * the milestones change. Opening the Timeline marks its new milestones seen,
 * and opening the Labours its new stages, each keeping them marked "New" for
 * the rest of that visit. Until then the rail counts them, across restarts: a
 * stage reached says so where the athlete will look, never in a notice that
 * comes and goes. A labour completed is celebrated there too, as the Labours
 * open, and again whenever the athlete asks (`celebrate`).
 *
 * A sample history (`records.sample`) is told against a record held in memory
 * and started empty — not the first reckoning's "all of it was lived", so the
 * last month is news and the last fortnight's stages are new — and the
 * athlete's own record is never read or written while it is on. Switching a
 * sample on again tells it all again.
 */
export function useRecordsNotices({
  records,
  onRecordsScreen,
  onLaboursScreen,
  syncedTick = 0
}: {
  records: HallOfRecordsState;
  onRecordsScreen: boolean;
  onLaboursScreen: boolean;
  /**
   * Moves when a sync pull lands the other machine's copy of the record. The
   * hall settles from local reads, often before the first pull: reckoned only
   * then, what the other machine saw stayed "new" here for the whole run.
   */
  syncedTick?: number;
}): RecordsNotices {
  const [freshCount, setFreshCount] = useState(0);
  const [visitNew, setVisitNew] = useState<ReadonlySet<string>>(() => new Set());
  const [freshStageCount, setFreshStageCount] = useState(0);
  const [visitNewStages, setVisitNewStages] = useState<ReadonlySet<string>>(() => new Set());
  const [celebrations, setCelebrations] = useState<Celebration[]>([]);
  const { result, labours, settled, sample } = records;
  const sampleState = useRef<NoticeState | null>(null);

  // Declared before the reckoning, so a switch clears the last one's news
  // before the new milestones are told.
  useEffect(() => {
    sampleState.current = sample ? { v: 1, seen: [], announced: [] } : null;
    setVisitNew(new Set());
    setVisitNewStages(new Set());
    setCelebrations([]);
  }, [sample]);

  // Each labour complete, numbered by when it was: the day its last stage was
  // reached, ties in the order of the twelve — "7 of 12", then "8 of 12" when
  // two complete at once, and the same figure when one is celebrated again.
  const celebrationOf = useMemo(() => {
    const lastDay = (labour: LabourState) =>
      labour.stages.reduce((day, stage) => (stage.reached && stage.reached.day > day ? stage.reached.day : day), "");
    const complete = labours
      .filter((labour) => labour.complete)
      .map((labour) => ({ labour, day: lastDay(labour) }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return new Map<LabourId, Celebration>(
      complete.map(({ labour }, index) => [labour.definition.id, { labour, completed: index + 1 }])
    );
  }, [labours]);

  useEffect(() => {
    if (!settled) return;
    // Read every time rather than held: a sync pull may have written the
    // other machine's copy since the last reckoning.
    const stored = sample ? sampleState.current : readNoticeState();
    const reckoning = reckonNotices(stored, result.milestones, labours, getLocalHappenDayKey());
    let next = reckoning.next ?? stored;
    let fresh = reckoning.fresh;
    if (onRecordsScreen && next && fresh.length > 0) {
      const shown = fresh;
      setVisitNew((current) => new Set([...current, ...shown]));
      next = markSeen(next, fresh) ?? next;
      fresh = [];
    }

    // Every stage waits for the Labours screen, a labour completed with them:
    // its celebration shows there, each in turn when two complete at once.
    let freshStages = reckoning.announce.map((entry) => entry.key);
    if (onLaboursScreen && next && freshStages.length > 0) {
      const shown = freshStages;
      setVisitNewStages((current) => new Set([...current, ...shown]));
      next = markAnnounced(next, freshStages) ?? next;
      freshStages = [];
      const completingIds = new Set(
        reckoning.announce.filter((entry) => entry.completes).map((entry) => entry.labourId)
      );
      const celebrated = [...completingIds]
        .flatMap((labourId) => celebrationOf.get(labourId) ?? [])
        .sort((a, b) => a.completed - b.completed);
      if (celebrated.length > 0) {
        setCelebrations((current) => [...current, ...celebrated]);
      }
    }

    // Written whenever there is a state, not only when this reckoning moved
    // it: the synced copy may be the other machine's, short of what this one
    // holds, and writing the union back is what mends it. A no-op otherwise.
    if (next && sample) sampleState.current = next;
    // Sent at once rather than on the publisher's next round: the athlete
    // who opens the Timeline and closes the app has seen it on the other
    // machine too.
    else if (next && writeNoticeState(next)) publishLocalStorageNow();
    setFreshCount(fresh.length);
    setFreshStageCount(freshStages.length);
  }, [settled, sample, result.milestones, labours, celebrationOf, onRecordsScreen, onLaboursScreen, syncedTick]);

  // Leaving a screen ends its visit: what was new on it has been seen.
  useEffect(() => {
    if (!onRecordsScreen) setVisitNew(new Set());
  }, [onRecordsScreen]);
  // The celebration belongs to the visit too.
  useEffect(() => {
    if (onLaboursScreen) return;
    setVisitNewStages(new Set());
    setCelebrations([]);
  }, [onLaboursScreen]);

  return {
    freshCount,
    visitNew,
    freshStageCount,
    visitNewStages,
    celebration: celebrations[0] ?? null,
    closeCelebration: useCallback(() => setCelebrations((current) => current.slice(1)), []),
    celebrate: useCallback(
      (labourId: LabourId) => {
        const celebration = celebrationOf.get(labourId);
        if (celebration) setCelebrations((current) => [...current, celebration]);
      },
      [celebrationOf]
    )
  };
}
