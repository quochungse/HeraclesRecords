// Renderer preferences on their way out.
//
// Theme, units, sport colours and every view selection live only in
// localStorage, which the main process cannot read. They are published by
// comparison instead: the renderer hands over everything policy allows, and the
// main process works out what moved.
//
// The claim worth a suite is the one that was wrong. `publishSyncedLocalStorage`
// answers `syncing: false` when no loop is running — an honest, cheap answer,
// and not delivery. Recorded as delivery, switching sync on mid-session
// published nothing at all: none of these preferences would have changed since
// the answer that was mistaken for it, so nothing looked new, and a machine's
// theme and units simply never reached the other one.
//
// Runs under Electron because this repo's Node is built without Amaro and
// cannot strip types; the module graph has extensionless imports, so the
// resolver hook comes along too.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");

// Minimal DOM the publisher needs.
const store = new Map();
const timers = [];
globalThis.window = {
  localStorage: {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  },
  setInterval: (fn) => { timers.push(fn); return timers.length; },
  clearInterval: () => {}
};
globalThis.document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  visibilityState: "visible"
};

const { publishLocalStorageNow, startLocalStoragePublisher } = await import(
  pathToFileURL(
    path.join(repoRoot, "src/settings/localStoragePublisher.ts")
  ).href
);

store.set("coros-theme", "paper");
// `derived` tier, so it must NOT travel: the unit is the COROS account's own
// Measurement field and every machine of one account resolves the same answer
// from the account itself. Publishing the cache would let a machine that has
// not refreshed yet write a stale unit over one that has.
store.set("heraclesrecords.unitSystem", "metric");

const calls = [];
let syncing = false;
const api = {
  publishSyncedLocalStorage: (entries) => {
    calls.push(entries);
    return Promise.resolve({ syncing, published: syncing ? 1 : 0 });
  }
};

const tick = async () => {
  for (const fn of timers) fn();
  await new Promise((r) => setTimeout(r, 0));
};

const stop = startLocalStoragePublisher(api);
await new Promise((r) => setTimeout(r, 0));
assert.equal(calls.length, 1, "publishes once on start");

// Sync is still off. Nothing has changed, but the answer was not delivery.
await tick();
assert.equal(
  calls.length, 2,
  "with sync off it keeps offering, rather than recording a non-delivery as sent"
);

// Sync comes on mid-session. The preferences have not changed — this is the
// exact case that used to publish nothing at all.
syncing = true;
await tick();
assert.equal(calls.length, 3, "and the moment sync is on, it hands them over");
assert.deepEqual(
  calls[2],
  { "coros-theme": "paper" },
  "with every preference in it, none of which had changed, and no derived key"
);

// Now that it has been delivered, an unchanged set is silent again.
await tick();
assert.equal(calls.length, 3, "an unchanged set after delivery costs nothing");

// A real edit still goes.
store.set("coros-theme", "dark");
await tick();
assert.equal(calls.length, 4, "a real edit is published");

console.log("ok  preferences reach a vault switched on mid-session");

// What the athlete has seen is asked to go at once: closed inside the
// interval, it stayed on this machine until the next launch, and the other
// machine kept its "new".
const NOTICES = "heraclesrecords.records.notices.v1";
const settle = () => new Promise((r) => setTimeout(r, 0));
store.set(NOTICES, JSON.stringify({ v: 1, seen: ["a"], announced: [] }));
publishLocalStorageNow();
await settle();
assert.equal(calls.length, 5, "a write asked to go now does not wait for the interval");
assert.ok(NOTICES in calls[4], "and carries what was seen");

// Asked while a pass is in the air, it runs once that pass is back: the pass
// in the air read localStorage before the second write.
const releases = [];
api.publishSyncedLocalStorage = (entries) => {
  calls.push(entries);
  return new Promise((r) => releases.push(() => r({ syncing: true, published: 1 })));
};
store.set(NOTICES, JSON.stringify({ v: 1, seen: ["a", "b"], announced: [] }));
publishLocalStorageNow();
store.set(NOTICES, JSON.stringify({ v: 1, seen: ["a", "b", "c"], announced: [] }));
publishLocalStorageNow();
assert.equal(calls.length, 6, "one pass in the air at a time");
releases.shift()();
await settle();
await settle();
assert.equal(calls.length, 7, "the pass asked for meanwhile runs once it is back");
assert.deepEqual(JSON.parse(calls[6][NOTICES]).seen, ["a", "b", "c"]);
releases.shift()();
await settle();

stop();
store.set("coros-theme", "paper");
publishLocalStorageNow();
await settle();
assert.equal(calls.length, 7, "a stopped publisher sends nothing");
console.log("ok  what the athlete has seen goes at once");
console.log("\nsync preference publishing tests passed");
