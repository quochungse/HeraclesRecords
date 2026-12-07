// The rail's dots for sessions, personal records and places not yet seen
// (src/navigation/railNews.ts): the first reckoning announces nothing, news
// is recent, a dot is drawn on one row while any screen listing it sees it,
// and two machines' copies are read as one.
//
// Run with: npm run test:rail-news
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  },
};

const {
  RAIL_NEWS_STORAGE_KEY,
  RAIL_NEWS_WITHIN_DAYS,
  parseRailNewsState,
  railNewsCounts,
  readRailNewsState,
  reckonRailNews,
  unionRailNewsStates,
  writeRailNewsState,
} = await import(
  `${pathToFileURL(path.join(repoRoot, "src", "navigation", "railNews.ts")).href}?cacheBust=${Date.now()}`
);
const LOCAL_KEY = "heraclesrecords.rail.news.local.v1";

const TODAY = "20261207";
// Running and Cycling on the rail: a session is new on its own screen, and
// Activities, which lists every session, sees it too.
const run = (id, day = TODAY) => ({ id, day, views: ["running"], seenOn: ["training", "running"] });
const ride = (id, day = TODAY) => ({ id, day, views: ["cycling"], seenOn: ["training", "cycling"] });
// A session with no sport screen on the rail is new on Activities.
const yoga = (id, day = TODAY) => ({ id, day, views: ["training"] });

// --- The first reckoning announces nothing ----------------------------------
{
  const first = reckonRailNews(null, "activities", [run("a"), ride("b", "20250101")], TODAY, null);
  assert.deepEqual(first.fresh, []);
  // Only what could still be news is kept: last year's ride never will be.
  assert.deepEqual(first.next.seen.activities, { a: TODAY });

  // Another kind's first reckoning is its own, whatever the others hold.
  const places = reckonRailNews(first.next, "places", [{ id: "place:x", day: TODAY, views: ["places"] }], TODAY, null);
  assert.deepEqual(places.fresh, []);
  assert.deepEqual(places.next.seen.activities, { a: TODAY }, "a kind's first reckoning leaves the others alone");
  assert.deepEqual(places.next.seen.places, { "place:x": TODAY });
}

// --- A session arriving later is news, on its own screen alone ----------------
{
  const state = { v: 1, seen: { activities: { a: TODAY } } };
  const sessions = [run("a"), run("c"), ride("d"), yoga("e")];
  const later = reckonRailNews(state, "activities", sessions, TODAY, null);
  assert.equal(later.next, undefined, "nothing moved: nothing to store");
  assert.deepEqual(later.fresh.map((item) => item.id), ["c", "d", "e"]);
  assert.deepEqual(
    railNewsCounts(later.fresh),
    { running: 1, cycling: 1, training: 1 },
    "a run is a dot on Running, not on Activities too"
  );

  // Opening Running sees the run; the ride stays new on Cycling.
  const onRunning = reckonRailNews(state, "activities", sessions, TODAY, "running");
  assert.deepEqual(onRunning.fresh.map((item) => item.id), ["d", "e"]);
  assert.deepEqual(railNewsCounts(onRunning.fresh), { cycling: 1, training: 1 });
  assert.deepEqual(onRunning.next.seen.activities, { a: TODAY, c: TODAY });

  // Opening Activities sees every session, those dotted elsewhere too.
  const onActivities = reckonRailNews(onRunning.next, "activities", sessions, TODAY, "training");
  assert.deepEqual(onActivities.fresh, []);
  assert.deepEqual(Object.keys(onActivities.next.seen.activities).sort(), ["a", "c", "d", "e"]);

  // A screen that does not show it sees nothing.
  const elsewhere = reckonRailNews(state, "activities", [ride("d")], TODAY, "places");
  assert.deepEqual(elsewhere.fresh.map((item) => item.id), ["d"]);
  assert.equal(elsewhere.next, undefined);
}

// --- News is recent, and what ages out is forgotten --------------------------
{
  const state = { v: 1, seen: { activities: { a: "20261120", old: "20261001" } } };
  const reckoning = reckonRailNews(
    state,
    "activities",
    [run("late", "20261001"), run("edge", "20261107"), run("past", "20261106")],
    TODAY,
    null
  );
  assert.equal(RAIL_NEWS_WITHIN_DAYS, 30);
  // A session from more than 30 days ago that a slow list has only now read is
  // history; one from exactly 30 days ago still counts.
  assert.deepEqual(reckoning.fresh.map((item) => item.id), ["edge"]);
  assert.deepEqual(reckoning.next.seen.activities, { a: "20261120" }, "an id past the window is forgotten");
}

// --- The two copies, read as one ----------------------------------------------
{
  store.clear();
  assert.equal(readRailNewsState(), null);
  const mine = { v: 1, seen: { activities: { a: TODAY, b: TODAY } } };
  assert.equal(writeRailNewsState(mine), true, "a first write is for the other machine");
  assert.deepEqual(JSON.parse(store.get(RAIL_NEWS_STORAGE_KEY)), mine);
  assert.deepEqual(JSON.parse(store.get(LOCAL_KEY)), mine);

  // The other machine's copy lands, written before it had pulled this one's.
  store.set(RAIL_NEWS_STORAGE_KEY, JSON.stringify({ v: 1, seen: { activities: { c: TODAY }, places: {} } }));
  const read = readRailNewsState();
  assert.deepEqual(Object.keys(read.seen.activities).sort(), ["a", "b", "c"], "the other copy cannot bring back a dot");
  assert.deepEqual(read.seen.places, {}, "a kind the other machine reckoned is reckoned here too");

  // Writing the union mends the synced copy; an unchanged write is no write.
  writeRailNewsState(read);
  assert.deepEqual(parseRailNewsState(store.get(RAIL_NEWS_STORAGE_KEY)), read);
  let writes = 0;
  const setItem = window.localStorage.setItem;
  window.localStorage.setItem = (key, value) => {
    writes += 1;
    setItem(key, value);
  };
  assert.equal(writeRailNewsState(readRailNewsState()), false, "nothing new for the other machine");
  assert.equal(writes, 0, "writing what is already held is not a sync change");
  window.localStorage.setItem = setItem;

  assert.equal(unionRailNewsStates(null, mine), mine);
  assert.equal(parseRailNewsState("{"), null);
  assert.equal(parseRailNewsState(JSON.stringify({ v: 2, seen: {} })), null);
  assert.deepEqual(
    parseRailNewsState(JSON.stringify({ v: 1, seen: { activities: { a: TODAY, bad: 7 }, places: [] } })),
    { v: 1, seen: { activities: { a: TODAY } } },
    "what is not an id and a day is dropped, not trusted"
  );
}

console.log("rail news: ok");
