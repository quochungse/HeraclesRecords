// What is new behind a rail row that the Hall's notices do not cover: a
// session not yet seen on a list that holds it, a personal record not yet seen
// on Personal Records, a place not yet seen on Where you've been. Each is a dot
// at the row's end until the athlete opens a screen that shows it.
//
// Kept as one small record in localStorage, `personal` tier, so what was seen
// on one machine is not new on the other — and, like the Hall's notices
// (`recordsNotices.ts`), in two copies read as their union: sync carries a
// value whole and the last writer wins, so the other machine's copy, written
// before it had pulled this one, would bring back dots this machine had
// cleared. Both only ever grow (but for what ages out), so a union loses
// nothing.
//
// Rules, each held by test:rail-news:
//
//  * **The first reckoning of a kind announces nothing.** Everything there
//    when a kind is first reckoned is history the athlete lived, not news.
//  * **News is recent.** An item from more than `RAIL_NEWS_WITHIN_DAYS` ago —
//    a session from last year a slow list has only now read, a place split off
//    an old one — is never news. So nothing older needs remembering, and the
//    record forgets each id as it ages past that window.
//  * **A dot is drawn on one row; any screen that lists it sees it.** A new
//    run is a dot on Running, not on Activities too — Activities dots only a
//    session with no sport screen on the rail — but opening Activities, which
//    lists every session, sees it as well.

import type { PrimaryView } from "./primaryNav";

export const RAIL_NEWS_STORAGE_KEY = "heraclesrecords.rail.news.v1";
/** This machine's own copy of the same record, for the union. */
const RAIL_NEWS_LOCAL_KEY = "heraclesrecords.rail.news.local.v1";
export const RAIL_NEWS_WITHIN_DAYS = 30;

export type RailNewsKind = "activities" | "personalRecords" | "places";

export interface RailNewsState {
  v: 1;
  /**
   * What the athlete has seen, or what was never news, by kind: id → the
   * local `YYYYMMDD` it is from, so it can be forgotten once it ages out. A
   * kind absent has never been reckoned.
   */
  seen: Partial<Record<RailNewsKind, Record<string, string>>>;
}

export interface RailNewsItem {
  id: string;
  /** Local `YYYYMMDD`. */
  day: string;
  /** The rail rows that show it as new. */
  views: readonly PrimaryView[];
  /** The rail rows whose screens list it, opening any of which sees it; `views` when absent. */
  seenOn?: readonly PrimaryView[];
}

export interface RailNewsReckoning {
  /** What to store; `undefined` when nothing moved. */
  next: RailNewsState | undefined;
  /** Recent items not yet seen. */
  fresh: RailNewsItem[];
}

function dateOfDay(day: string): number {
  return new Date(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8))).getTime();
}

function daysAgo(day: string, today: string): number {
  return Math.round((dateOfDay(today) - dateOfDay(day)) / 86_400_000);
}

const isDay = (day: unknown): day is string => typeof day === "string" && /^\d{8}$/.test(day);

/**
 * Compare one kind's items with what the athlete has seen. Pure: the caller
 * stores `next`. Items a screen on show (`activeView`) holds are seen as they
 * arrive.
 */
export function reckonRailNews(
  state: RailNewsState | null,
  kind: RailNewsKind,
  items: readonly RailNewsItem[],
  today: string,
  activeView: PrimaryView | null
): RailNewsReckoning {
  const recent = items.filter((item) => isDay(item.day) && daysAgo(item.day, today) <= RAIL_NEWS_WITHIN_DAYS);
  const held = state?.seen[kind];
  if (!held) {
    const seen: Record<string, string> = {};
    for (const item of recent) seen[item.id] = item.day;
    return { next: { v: 1, seen: { ...state?.seen, [kind]: seen } }, fresh: [] };
  }

  let moved = false;
  const seen: Record<string, string> = {};
  for (const [id, day] of Object.entries(held)) {
    if (daysAgo(day, today) > RAIL_NEWS_WITHIN_DAYS) moved = true;
    else seen[id] = day;
  }
  const fresh: RailNewsItem[] = [];
  for (const item of recent) {
    if (item.id in seen) continue;
    if (activeView && (item.seenOn ?? item.views).includes(activeView)) {
      seen[item.id] = item.day;
      moved = true;
    } else {
      fresh.push(item);
    }
  }
  return {
    next: moved ? { v: 1, seen: { ...state!.seen, [kind]: seen } } : undefined,
    fresh
  };
}

/** How many fresh items each rail row shows. */
export function railNewsCounts(fresh: readonly RailNewsItem[]): Partial<Record<PrimaryView, number>> {
  const counts: Partial<Record<PrimaryView, number>> = {};
  for (const item of fresh) {
    for (const view of new Set(item.views)) counts[view] = (counts[view] ?? 0) + 1;
  }
  return counts;
}

export function parseRailNewsState(raw: string | null): RailNewsState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RailNewsState>;
    if (parsed.v !== 1 || !parsed.seen || typeof parsed.seen !== "object") return null;
    const seen: RailNewsState["seen"] = {};
    for (const [kind, ids] of Object.entries(parsed.seen)) {
      if (!ids || typeof ids !== "object" || Array.isArray(ids)) continue;
      const kept: Record<string, string> = {};
      for (const [id, day] of Object.entries(ids)) {
        if (isDay(day)) kept[id] = day;
      }
      seen[kind as RailNewsKind] = kept;
    }
    return { v: 1, seen };
  } catch {
    return null;
  }
}

/** Every id either copy holds, and every kind either has reckoned. */
export function unionRailNewsStates(
  left: RailNewsState | null,
  right: RailNewsState | null
): RailNewsState | null {
  if (!left) return right;
  if (!right) return left;
  const seen: RailNewsState["seen"] = { ...left.seen };
  for (const [kind, ids] of Object.entries(right.seen) as Array<[RailNewsKind, Record<string, string>]>) {
    seen[kind] = { ...seen[kind], ...ids };
  }
  return { v: 1, seen };
}

function sameRailNewsState(left: RailNewsState, right: RailNewsState): boolean {
  const kinds = new Set([...Object.keys(left.seen), ...Object.keys(right.seen)]) as Set<RailNewsKind>;
  for (const kind of kinds) {
    const a = left.seen[kind];
    const b = right.seen[kind];
    if (!a || !b) return false;
    const ids = Object.keys(a);
    if (ids.length !== Object.keys(b).length || ids.some((id) => !(id in b))) return false;
  }
  return true;
}

function readKey(key: string): RailNewsState | null {
  try {
    return parseRailNewsState(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** The synced copy and this machine's own, as one. */
export function readRailNewsState(): RailNewsState | null {
  return unionRailNewsStates(readKey(RAIL_NEWS_STORAGE_KEY), readKey(RAIL_NEWS_LOCAL_KEY));
}

/**
 * Write to both copies, each only where it differs — an unchanged write is not
 * a sync change, and the synced copy is rewritten exactly when the other
 * machine's version of it lacked something this one holds. Answers whether
 * the synced copy was written: something for the other machine.
 */
export function writeRailNewsState(state: RailNewsState): boolean {
  let syncedWritten = false;
  try {
    const synced = readKey(RAIL_NEWS_STORAGE_KEY);
    if (!synced || !sameRailNewsState(synced, state)) {
      window.localStorage.setItem(RAIL_NEWS_STORAGE_KEY, JSON.stringify(state));
      syncedWritten = true;
    }
    const local = readKey(RAIL_NEWS_LOCAL_KEY);
    if (!local || !sameRailNewsState(local, state)) {
      window.localStorage.setItem(RAIL_NEWS_LOCAL_KEY, JSON.stringify(state));
    }
  } catch {
    // Private storage or a full quota: the rail only forgets what was seen,
    // and the next reckoning starts from scratch.
  }
  return syncedWritten;
}
