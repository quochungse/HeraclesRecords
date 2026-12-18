// Sleep stages (`querySleepStages`, COROS MCP of 2026-12-17): the parser on
// its live shapes, and the cache — a page of seven nights a request, a night
// over kept, last night asked again past its TTL, nothing kept for a night
// with no stages yet. And the night's course read off them (`nightCourse`),
// which Coach and the Sleep screen's facts both state.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (name) => import(pathToFileURL(path.join(repoRoot, "dist-electron", name)).href + "?cacheBust=" + Date.now());
const parser = await load("sleepStagesParser.js");
const service = await load("sleepStagesService.js");
const facts = await load("sleepStageFacts.js");

const at = (text) => Date.parse(`${text}Z`);

// Live, 2026-12-18: a night over midnight, a stage of no length, a page's
// tail with a night not synced and the cursor.
const PAGE = JSON.stringify(
  [
    "Sleep stages, wake-up day 2026-12-16",
    "Main sleep 2026-12-15 22:46:00 – 2026-12-16 05:58:00 (+07:00, 7h12m)",
    "  22:46:00–22:47:00 awake 1m",
    "  22:47:00–23:53:00 light 66m",
    "  23:53:00–00:19:00 deep 26m",
    "  00:19:00–00:19:00 awake 0s",
    "  00:19:00–05:58:00 rem 5h39m (manual)",
    "",
    "Sleep stages, wake-up day 2026-12-17",
    "Main sleep 2026-12-17 00:55:00 – 2026-12-17 06:52:00 (+07:00, 5h57m)",
    "  00:55:00–00:58:00 awake 3m",
    "  00:58:00–06:52:00 light 5h54m",
    "Nap 2026-12-17 13:10:00 – 2026-12-17 13:40:00 (+07:00, 30m)",
    "  13:10:00–13:40:00 light 30m",
    "",
    "Sleep detail is not available for wake-up day 2026-12-18.",
    "Next cursor: 20261219:20261219",
    "Call querySleepStages again with cursor set to this exact value for the next page."
  ].join("\n")
);

{
  const days = parser.parseSleepStages(PAGE);
  assert.deepEqual(days.map((day) => day.happenDay), ["20261216", "20261217", "20261218"]);
  const [night] = days[0].periods;
  assert.equal(night.kind, "main");
  assert.equal(night.startLocal, at("2026-12-15T22:46:00"));
  assert.equal(night.endLocal, at("2026-12-16T05:58:00"));
  assert.deepEqual(
    night.intervals.map((interval) => interval.stage),
    ["awake", "light", "deep", "rem"],
    "a stage of no length is left out"
  );
  assert.equal(night.intervals[2].startLocal, at("2026-12-15T23:53:00"));
  assert.equal(night.intervals[2].endLocal, at("2026-12-16T00:19:00"), "an interval across midnight ends the next day");
  assert.equal(night.intervals[3].startLocal, at("2026-12-16T00:19:00"), "past midnight is the next day");
  assert.equal(night.intervals[3].manual, true);
  const minutes = {};
  for (const interval of night.intervals) {
    minutes[interval.stage] = (minutes[interval.stage] ?? 0) + (interval.endLocal - interval.startLocal) / 60_000;
  }
  assert.deepEqual(minutes, { awake: 1, light: 66, deep: 26, rem: 339 }, "the stretches add up to the night");

  assert.deepEqual(days[1].periods.map((period) => period.kind), ["main", "nap"]);
  assert.equal(days[1].periods[1].intervals[0].startLocal, at("2026-12-17T13:10:00"));
  assert.deepEqual(days[2].periods, [], "a night not synced is stated, empty");

  // A heading whose night reads as nothing states nothing: it is not an empty night.
  const unread = parser.parseSleepStages(
    "Sleep stages, wake-up day 2026-12-12\nMain sleep 2026-12-11 22:46 – 2026-12-12 05:58\n  22:46–05:58 light"
  );
  assert.deepEqual(unread, [], "a night in words the parser does not know is left out");
}

// --- The cache -------------------------------------------------------------

const NOW = new Date(2026, 11, 18, 9, 0).getTime();

function harness({ tools = ["querySleepStages"], answer = () => PAGE } = {}) {
  const state = { now: NOW, calls: [], rows: new Map(), connected: true };
  const deps = {
    now: () => state.now,
    ensureConnected: async () => state.connected,
    listTools: async () => {},
    toolNames: () => tools,
    callTool: async (name, args) => {
      state.calls.push({ name, args });
      return answer(args);
    },
    readCache: () => [...state.rows.values()],
    writeCache: (rows) => rows.forEach((row) => state.rows.set(row.day, row)),
    pruneCache: () => {},
    mcpState: () => "ready",
    failureState: () => "unreachable"
  };
  return { state, deps };
}

{
  service.clearSleepStagesCache();
  const { state, deps } = harness();
  const first = await service.getSleepNightStages({ happenDay: "20261216" }, deps);
  assert.deepEqual(state.calls, [{ name: "querySleepStages", args: { startDate: "20261210", endDate: "20261216" } }], "a page of seven nights");
  assert.equal(first.source, "network");
  assert.equal(first.periods[0].intervals.length, 4);
  assert.deepEqual([...state.rows.keys()], ["20261216"], "only the nights the page states are kept");

  // A night the page did not state is not known to be empty: asked for again.
  const before = await service.getSleepNightStages({ happenDay: "20261213" }, deps);
  assert.equal(state.calls.length, 2);
  assert.deepEqual(state.calls[1].args, { startDate: "20261207", endDate: "20261213" });
  assert.equal(before.source, "network");
  assert.ok(!state.rows.has("20261213"), "and still not kept when the page leaves it out");

  // Last night with nothing yet is not kept, so it is asked again — but not by
  // every reader that looks in the next few minutes, unless refreshed.
  await service.getSleepNightStages({ happenDay: "20261218" }, deps);
  assert.equal(state.calls.at(-1).args.endDate, "20261218");
  assert.ok(!state.rows.has("20261218"), "last night with no stages is not kept");
  await service.getSleepNightStages({ happenDay: "20261218" }, deps);
  assert.equal(state.calls.length, 3, "not asked again at once");
  await service.getSleepNightStages({ happenDay: "20261218", refresh: true }, deps);
  assert.equal(state.calls.length, 4, "a refresh asks again");
  state.now = NOW + service.UNANSWERED_RETRY_MS;
  await service.getSleepNightStages({ happenDay: "20261218" }, deps);
  assert.equal(state.calls.length, 5, "and so does a reader after a while");

  // A settled night is never asked again, even past the TTL.
  state.now = NOW + service.UNSETTLED_STAGES_TTL_MS * 4;
  await service.getSleepNightStages({ happenDay: "20261216" }, deps);
  assert.equal(state.calls.length, 5);
}

{
  // A night COROS no longer has keeps the stages read before; a night the
  // answer does not mention says so; a night read on its own wake-up day is
  // read again the next day, however settled the day looks by then.
  service.clearSleepStagesCache();
  const { state, deps } = harness();
  await service.getSleepNightStages({ happenDay: "20261216" }, deps);
  const gone = harness({ answer: () => "Sleep detail is not available for wake-up day 2026-12-16." });
  gone.state.rows = state.rows;
  const kept = await service.getSleepNightStages({ happenDay: "20261216", refresh: true }, gone.deps);
  assert.equal(kept.periods.length, 1, "not available does not undo stages kept");
  assert.equal(state.rows.get("20261216").payload.includes("rem"), true);

  service.clearSleepStagesCache();
  const quiet = harness({ answer: () => "Sleep stages, wake-up day 2026-12-15\nSleep detail is not available for wake-up day 2026-12-15." });
  const unsaid = await service.getSleepNightStages({ happenDay: "20261216" }, quiet.deps);
  assert.match(unsaid.error ?? "", /no word of 20261216/, "a night the answer leaves out is not an empty night");

  service.clearSleepStagesCache();
  const early = harness();
  early.state.now = new Date(2026, 11, 16, 7, 0).getTime();
  await service.getSleepNightStages({ happenDay: "20261216" }, early.deps);
  early.state.now = new Date(2026, 11, 16, 7, 10).getTime();
  await service.getSleepNightStages({ happenDay: "20261216" }, early.deps);
  assert.equal(early.state.calls.length, 1, "within the TTL on its own day");
  early.state.now = new Date(2026, 11, 17, 9, 0).getTime();
  await service.getSleepNightStages({ happenDay: "20261216" }, early.deps);
  assert.equal(early.state.calls.length, 2, "read on its own day, asked again once the day is over");
  early.state.now = new Date(2026, 11, 20, 9, 0).getTime();
  await service.getSleepNightStages({ happenDay: "20261216" }, early.deps);
  assert.equal(early.state.calls.length, 2, "then final");
}

{
  // Readers asking at once share one request.
  service.clearSleepStagesCache();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const { state, deps } = harness({ answer: async () => (await gate, PAGE) });
  const both = Promise.all([
    service.getSleepNightStages({ happenDay: "20261216" }, deps),
    service.getSleepNightStages({ happenDay: "20261216" }, deps)
  ]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  const [left, right] = await both;
  assert.equal(state.calls.length, 1, "one request for two readers");
  assert.deepEqual(left, right);
}

{
  // A settled night the page states as not available is kept empty; an answer
  // in words the parser does not know keeps nothing at all.
  service.clearSleepStagesCache();
  const stated = harness({ answer: () => "Sleep detail is not available for wake-up day 2026-12-12." });
  const empty = await service.getSleepNightStages({ happenDay: "20261212" }, stated.deps);
  assert.deepEqual(empty.periods, []);
  assert.ok(stated.state.rows.has("20261212"), "stated empty, kept empty");
  await service.getSleepNightStages({ happenDay: "20261212" }, stated.deps);
  assert.equal(stated.state.calls.length, 1, "and not asked again");

  service.clearSleepStagesCache();
  const garbled = harness({ answer: () => "Rate limit exceeded, try again later." });
  await service.getSleepNightStages({ happenDay: "20261212" }, garbled.deps);
  assert.equal(garbled.state.rows.size, 0, "an answer that states no night keeps none");
  garbled.state.now = NOW + service.UNANSWERED_RETRY_MS;
  await service.getSleepNightStages({ happenDay: "20261212" }, garbled.deps);
  assert.equal(garbled.state.calls.length, 2, "so the night is asked for again");
}

{
  service.clearSleepStagesCache();
  const offline = harness();
  offline.state.connected = false;
  const answer = await service.getSleepNightStages({ happenDay: "20261216" }, offline.deps);
  assert.equal(answer.mcpState, "unreachable");
  assert.deepEqual(answer.periods, []);

  service.clearSleepStagesCache();
  const old = harness({ tools: ["querySleepOverview"] });
  const missing = await service.getSleepNightStages({ happenDay: "20261216" }, old.deps);
  assert.match(missing.error ?? "", /querySleepStages: not offered/);
  assert.equal(old.state.calls.length, 0);

  // A failed call keeps what was there and says why.
  service.clearSleepStagesCache();
  const failing = harness({ answer: () => { throw new Error("timeout"); } });
  const failed = await service.getSleepNightStages({ happenDay: "20261216" }, failing.deps);
  assert.match(failed.error ?? "", /querySleepStages: timeout/);
}

// The night's course: awake before sleep is not a wake-up, nor is awake after
// the last of it; REM a minute of light apart is one period, REM half an hour
// apart is two.
{
  const m = (minute) => at("2026-12-15T22:00:00") + minute * 60_000;
  const stretch = (stage, from, to) => ({ stage, startLocal: m(from), endLocal: m(to) });
  const course = facts.nightCourse({
    intervals: [
      stretch("awake", 0, 10),
      stretch("light", 10, 40),
      stretch("deep", 40, 70),
      stretch("awake", 70, 78),
      stretch("deep", 78, 90),
      stretch("rem", 90, 110),
      stretch("light", 110, 111),
      stretch("rem", 111, 120),
      stretch("light", 120, 160),
      stretch("rem", 160, 180),
      stretch("awake", 180, 190)
    ]
  });
  assert.equal(course.onset.startLocal, m(10), "asleep when the first light came");
  assert.equal(course.firstDeep.startLocal, m(40));
  assert.deepEqual(course.wakes.map((wake) => wake.startLocal), [m(70)], "only the stir between sleep counts");
  assert.equal(course.longestWake.startLocal, m(70));
  assert.equal(course.longestDeep, 30);
  assert.equal(course.deepBlocks, 2);
  assert.equal(course.remBlocks, 3);
  assert.equal(course.remPeriods, 2, "REM a minute apart is one period, forty minutes apart two");
  assert.equal(facts.nightCourse({ intervals: [stretch("awake", 0, 30)] }).onset, undefined);
}

console.log("sleep stages tests passed");
