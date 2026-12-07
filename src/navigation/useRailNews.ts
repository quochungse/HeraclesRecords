import { useEffect, useMemo, useState } from "react";
import type { TrainingHubActivity } from "../../electron/types";
import type { RecordBoard } from "../records/personalBests";
import type { HallOfRecordsState } from "../records/useHallOfRecords";
import { getLocalHappenDayKey, happenDayFromTimestamp } from "../training/formatters";
import type { PlaceCluster } from "../trainingMap/placeClusters";
import type { PrimaryView } from "./primaryNav";
import {
  railNewsCounts,
  readRailNewsState,
  reckonRailNews,
  writeRailNewsState,
  type RailNewsItem,
  type RailNewsKind
} from "./railNews";
import { sportScreenFor } from "./sportScreens";
import { publishLocalStorageNow } from "../settings/localStoragePublisher";

export type RailNewsCounts = Partial<Record<PrimaryView, number>>;

/**
 * A session is new on its sport's screen while that screen is on the rail, on
 * Activities only when it is not; Activities lists every session, so opening it
 * sees them all.
 */
function activityNews(
  activities: readonly TrainingHubActivity[],
  hiddenViews: readonly PrimaryView[]
): RailNewsItem[] {
  return activities.flatMap((activity): RailNewsItem[] => {
    const day = happenDayFromTimestamp(activity.startTime);
    if (!day) return [];
    const screen = sportScreenFor(activity.sportType);
    if (!screen) return [{ id: activity.activityId, day, views: ["training"] }];
    const shown = !hiddenViews.includes(screen);
    return [
      {
        id: activity.activityId,
        day,
        views: shown ? [screen] : ["training"],
        seenOn: ["training", screen]
      }
    ];
  });
}

/**
 * Every all-time mark on Personal Records, named by what it is and the session
 * that set it: a record falling is a new id, the same record read again is not.
 */
function recordBoardNews(board: RecordBoard): RailNewsItem[] {
  const items: RailNewsItem[] = [];
  const views: PrimaryView[] = ["personalRecords"];
  const mark = (what: string, day: string, activityId: string | undefined) =>
    items.push({ id: `${what}:${activityId ?? day}`, day, views });
  for (const distance of board.distances) {
    const best = distance.best.all;
    if (best) mark(`distance:${distance.key}`, best.day, best.activity?.activityId);
  }
  if (board.longestRun) mark("longestRun", board.longestRun.day, board.longestRun.activity?.activityId);
  if (board.mostClimb) mark("mostClimb", board.mostClimb.day, board.mostClimb.activity?.activityId);
  for (const { key, mark: held } of board.beyond) mark(`beyond:${key}`, held.day, held.activity?.activityId);
  for (const { key, mark: held } of board.climbing) mark(`climbing:${key}`, held.day, held.activity?.activityId);
  return items;
}

/** A place is from the day of its first session, whose id is its key. */
function placeNews(
  places: readonly PlaceCluster[],
  activities: readonly TrainingHubActivity[]
): RailNewsItem[] {
  if (places.length === 0) return [];
  const startOf = new Map(activities.map((activity) => [activity.activityId, activity.startTime]));
  return places.flatMap((place) => {
    const day = happenDayFromTimestamp(startOf.get(place.activityIds[0] ?? ""));
    return day ? [{ id: place.key, day, views: ["places"] as PrimaryView[] }] : [];
  });
}

function sameCounts(left: RailNewsCounts, right: RailNewsCounts): boolean {
  const views = Object.keys(left) as PrimaryView[];
  return views.length === Object.keys(right).length && views.every((view) => left[view] === right[view]);
}

/**
 * The rail's dots for what the Hall's notices do not cover (`railNews.ts`): a
 * session not yet seen, on its sport's screen (Activities when it has none on
 * the rail), a personal record
 * not yet seen on Personal Records, a place not yet seen on Where you've been.
 *
 * Each kind is reckoned only once what it is read from has answered — the list
 * for sessions, the settled hall for records and places — or the half not yet
 * read would arrive later as news. A sample history in the hall is not the
 * athlete's, so its records and places are told nothing.
 */
export function useRailNews({
  activities,
  activitiesReady,
  hall,
  activeView,
  hiddenViews,
  syncedTick = 0
}: {
  activities: readonly TrainingHubActivity[];
  /** The whole list has answered for a signed-in account. */
  activitiesReady: boolean;
  hall: HallOfRecordsState;
  activeView: PrimaryView;
  /** Sport screens off the rail (`readHiddenSportScreens`): their sessions are new on Activities. */
  hiddenViews: readonly PrimaryView[];
  /** Moves when a sync pull lands the other machine's copy of the record: reckon again. */
  syncedTick?: number;
}): RailNewsCounts {
  const [counts, setCounts] = useState<RailNewsCounts>({});
  const activityItems = useMemo(() => activityNews(activities, hiddenViews), [activities, hiddenViews]);
  const { board, places } = hall.result;
  const recordItems = useMemo(() => recordBoardNews(board), [board]);
  const placeItems = useMemo(() => placeNews(places, activities), [places, activities]);
  const hallReady = hall.settled && hall.sample === null;
  const recordsReady = hallReady && hall.recordsRead;

  useEffect(() => {
    const kinds: Array<[RailNewsKind, RailNewsItem[]]> = [];
    if (activitiesReady) kinds.push(["activities", activityItems]);
    if (recordsReady) kinds.push(["personalRecords", recordItems]);
    if (hallReady) kinds.push(["places", placeItems]);
    // Read every time rather than held: a sync pull may have written the
    // other machine's copy since the last reckoning.
    let state = kinds.length > 0 ? readRailNewsState() : null;
    const today = getLocalHappenDayKey();
    const fresh: RailNewsItem[] = [];
    for (const [kind, items] of kinds) {
      const reckoning = reckonRailNews(state, kind, items, today, activeView);
      state = reckoning.next ?? state;
      fresh.push(...reckoning.fresh);
    }
    // Written whenever there is a state, not only when this reckoning moved
    // it: the synced copy may be the other machine's, short of this one's.
    // Sent at once, so what was seen goes out even if the app closes now.
    if (state && writeRailNewsState(state)) publishLocalStorageNow();
    const next = railNewsCounts(fresh);
    setCounts((current) => (sameCounts(current, next) ? current : next));
  }, [activitiesReady, activityItems, recordsReady, recordItems, hallReady, placeItems, activeView, syncedTick]);

  return counts;
}
