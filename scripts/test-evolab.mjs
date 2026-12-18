// COROS's recovery day by day, from COROS MCP's `queryEvoLab` (2026-12-17):
// the parser on the live shape, and the read held for a while so every Coach
// trend in a conversation does not ask again.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distUrl = (file) => pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;
const evoLab = await import(`${distUrl("evoLabService.js")}?cacheBust=${Date.now()}`);

// Captured live 2026-12-18, figures kept.
const live = JSON.stringify(
  "Recovery — 2026-12-05 to 2026-12-18\n2026-12-18: 95 %\n2026-12-17: 82 %\n2026-12-16: 97 %\n2026-12-05: 94 %"
);
const parsed = evoLab.parseRecoveryHistory(live);
assert.deepEqual([...parsed], [["20261218", 95], ["20261217", 82], ["20261216", 97], ["20261205", 94]]);
assert.equal(evoLab.parseRecoveryHistory("Date range must not exceed 366 days.").size, 0);
assert.equal(evoLab.parseRecoveryHistory("Recovery Status\n====\n\nRecovery: 95%\nLevel: Fresh").size, 0, "the current status is no history");

function harness({ connected = true, offered = true } = {}) {
  const state = { now: 1_000_000, calls: [] };
  const deps = {
    now: () => state.now,
    ensureConnected: async () => connected,
    offered: async () => offered,
    callTool: async (name, args) => {
      state.calls.push({ name, args });
      return live;
    }
  };
  return { state, deps };
}

{
  evoLab.clearRecoveryHistory();
  const { state, deps } = harness();
  const first = await evoLab.getRecoveryHistory(14, deps);
  assert.equal(first.get("20261217"), 82);
  assert.deepEqual(state.calls, [{ name: "queryEvoLab", args: { section: "recovery", days: 14 } }]);

  await evoLab.getRecoveryHistory(7, deps);
  assert.equal(state.calls.length, 1, "a shorter window within the hold asks nothing");
  await evoLab.getRecoveryHistory(28, deps);
  assert.deepEqual(state.calls[1].args, { section: "recovery", days: 28 }, "a longer one asks");
  state.now += evoLab.RECOVERY_TTL_MS;
  await evoLab.getRecoveryHistory(7, deps);
  assert.equal(state.calls.length, 3, "past the hold it asks again");
  await evoLab.getRecoveryHistory(1000, deps);
  assert.equal(state.calls.at(-1).args.days, evoLab.RECOVERY_MAX_DAYS, "COROS takes 366 days at most");
}

{
  evoLab.clearRecoveryHistory();
  for (const options of [{ connected: false }, { offered: false }]) {
    const { state, deps } = harness(options);
    assert.equal((await evoLab.getRecoveryHistory(14, deps)).size, 0);
    assert.equal(state.calls.length, 0);
  }
}

console.log("evolab tests passed");
