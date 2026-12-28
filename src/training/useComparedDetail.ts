import { useCallback, useEffect, useState } from "react";
import type { TrainingHubActivity, TrainingHubActivityDetail } from "../../electron/types";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import type { TrainingHubLoadStatus } from "./types";

export interface ComparedDetail {
  /** Only ever the asked-for session's, never one left from the session before it. */
  detail: TrainingHubActivityDetail | null;
  status: TrainingHubLoadStatus;
  retry: () => void;
}

/**
 * The detail of the session set beside the open one. The app holds a single
 * detail, the open session's, so the second is held here for as long as the
 * comparison is on screen. A reply for a session no longer asked for is
 * dropped: two can be in flight, and they need not land in order.
 */
export function useComparedDetail(
  api: HeraclesRecordsApi | null,
  activity: TrainingHubActivity | null
): ComparedDetail {
  const [answer, setAnswer] = useState<{
    activityId: string;
    attempt: number;
    detail: TrainingHubActivityDetail | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const activityId = activity?.activityId;

  useEffect(() => {
    if (!api || !activity || !activityId) {
      setAnswer(null);
      return;
    }
    let cancelled = false;
    const settle = (detail: TrainingHubActivityDetail | null) => {
      if (!cancelled) setAnswer({ activityId, attempt, detail });
    };
    api.getTrainingHubActivityDetail(activityId, activity.sportType, activity).then(settle, () => settle(null));
    return () => {
      cancelled = true;
    };
    // Keyed by the id: every activity list call hands over a new object for the same session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, activityId, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const own = answer && answer.activityId === activityId && answer.attempt === attempt ? answer : null;
  return {
    detail: own?.detail ?? null,
    status: !own ? "pending" : own.detail ? "ready" : "failed",
    retry
  };
}
