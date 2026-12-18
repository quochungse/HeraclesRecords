// The Sleep screen's night curve, mounted for real in Electron's Chromium.
//
// Two things about picking a night, neither of which type-checks and neither of
// which a main-process test can see:
//
// - **The curve's box must not shrink while a night's samples are on their
//   way.** The three states are three sizes — a chart is 210px of plot plus its
//   heading, an answered "no samples" is a short dashed strip — so swapping
//   through the short one on the way between two charts dropped the detail pane
//   156px and sprang it back, measured at 7–12 ms, on every single selection.
// - **A night this screen has already been shown must not be asked for
//   again.** The main process serves a settled night out of `sleep_night_series`
//   in a few milliseconds, so the round trip bought nothing and cost exactly
//   that flash — including when the athlete clicked back onto the night that
//   had just been on screen.
// - **The Naps fact's hover note has to carry what the fact could not fit, and
//   stay inside the row.** COROS sends a window per nap, so a day of several is
//   a list; the fact has room for a count. And the facts wrap, so a note
//   anchored to the wrong side of the last one in a row hangs off the panel.
//
// - **The night's stages sit on the curve's clock**, a chart of their own
//   above it, and keep their height and their gutters (each stage's name and
//   total) when a night has none. A pointer over either crosses both with its
//   moment and reads out the chart it is over only.
// - **Each gutter is one column down both charts**: the names end where the
//   heart rate's numbers end, the totals start where HRV's start, the units
//   sit at their columns' foot, and both axes step on the same grid lines.
// - **The curve's second line is the heart rate a minute**, broken where the
//   readings stop, and the readout quotes the minute under the cursor.
// - **The facts under the night are read off its stages**, and a row in the
//   list draws its night's own stages where COROS has them.
//
// Layout is asserted in a hidden window, which lays out but does not paint.
// Every transition is frozen before anything is measured.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { app, BrowserWindow } = require("electron");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

app.commandLine.appendSwitch("no-sandbox");
app.disableHardwareAcceleration();

const DAYS = ["20260916", "20260915", "20260914"];

function night(happenDay, extra = {}) {
  return {
    happenDay,
    kind: "main",
    completeness: "complete",
    score: 61,
    totalMinutes: 400,
    deepMinutes: 60,
    lightMinutes: 260,
    remMinutes: 80,
    awakeMinutes: 30,
    deepPercent: 14,
    lightPercent: 60,
    remPercent: 19,
    awakePercent: 7,
    windowMinutes: 430,
    sleepStart: "23:30",
    sleepEnd: "06:40",
    napMinutes: 0,
    ...extra
  };
}

/**
 * The middle night carries two naps, the shape that has nowhere to go on the
 * tile. The clocks are the ones COROS sent for 2026-09-15, whose two windows
 * sum to its reported 4h 38m total exactly.
 */
const TWO_NAPS = {
  napMinutes: 278,
  napWindows: [
    { start: "00:19", end: "02:20", startDay: "20260915", endDay: "20260915" },
    { start: "05:05", end: "07:42", startDay: "20260915", endDay: "20260915" }
  ],
  napStart: "00:19",
  napEnd: "02:20"
};

const SNAPSHOT = {
  records: DAYS.map((day, index) =>
    night(day, {
      sleepStart: `2${index}:00`,
      sleepEnd: `0${index + 4}:30`,
      ...(index === 1 ? TWO_NAPS : {})
    })
  ),
  mcpState: "ready",
  source: "cache",
  fetchedAt: Date.UTC(2026, 8, 16, 8, 0)
};

/**
 * A night's samples. The window is stated rather than inferred so each night's
 * curve heading reads differently — that heading is how the driver tells which
 * night is on screen without trusting the order of anything.
 */
function series(happenDay, hourOfDay) {
  const base = Date.UTC(2026, 8, 16, hourOfDay, 0);
  const points = Array.from({ length: 12 }, (_value, index) => ({
    at: base + index * 600_000,
    localAt: base + index * 600_000,
    clock: "00:00",
    value: 50 + index
  }));

  return {
    happenDay,
    hrv: points,
    stress: points,
    windowStart: base,
    windowEnd: base + 11 * 600_000,
    source: "cache",
    mcpState: "ready"
  };
}

/** The first night's stages, over the window its curve is drawn on (22:00 + 110 min). */
const STAGE_BASE = Date.UTC(2026, 8, 16, 22, 0);
const STAGES = {
  happenDay: DAYS[0],
  periods: [
    {
      kind: "main",
      startLocal: STAGE_BASE,
      endLocal: STAGE_BASE + 110 * 60_000,
      intervals: [
        { stage: "awake", startLocal: STAGE_BASE, endLocal: STAGE_BASE + 5 * 60_000 },
        { stage: "light", startLocal: STAGE_BASE + 5 * 60_000, endLocal: STAGE_BASE + 40 * 60_000 },
        { stage: "deep", startLocal: STAGE_BASE + 40 * 60_000, endLocal: STAGE_BASE + 80 * 60_000 },
        { stage: "rem", startLocal: STAGE_BASE + 80 * 60_000, endLocal: STAGE_BASE + 110 * 60_000 }
      ]
    }
  ],
  source: "cache",
  mcpState: "ready"
};

/**
 * The heart rate a minute COROS answers for the first night's two days: 48 bpm
 * from 22:00 to 23:49 on the 16th, with nothing read from 23:30 to 23:39, a
 * gap the curve must break at rather than bridge.
 */
function heartDay(day, read) {
  return { day, minutes: Array.from({ length: 1440 }, (_value, minute) => read(minute)) };
}
const HEART = {
  days: [
    heartDay("20260915", () => null),
    heartDay("20260916", (minute) =>
      minute >= 1320 && minute < 1430 && !(minute >= 1410 && minute < 1420) ? 48 : null
    )
  ],
  mcpState: "ready"
};

let win;

function harness(method, ...args) {
  const list = args.map((value) => JSON.stringify(value)).join(", ");
  return win.webContents
    .executeJavaScript(`window.__harness.${method}(${list})`, true)
    .catch((error) => {
      throw new Error(`harness ${method} failed: ${error.message}`);
    });
}

async function waitFor(read, what, timeoutMs = 8_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  for (;;) {
    last = await read();
    if (last) return last;
    if (Date.now() > deadline) {
      assert.fail(`timed out waiting for: ${what} (last saw ${JSON.stringify(last)})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function settle() {
  for (let pass = 0; pass < 4; pass += 1) {
    await win.webContents.executeJavaScript(
      "new Promise((resolve) => setTimeout(resolve, 50))",
      true
    );
  }
}

/** Answers the night request the screen is currently waiting on. */
async function answerSeries(happenDay, hourOfDay) {
  await waitFor(
    () => harness("exists", ".sleep-curve.is-empty"),
    `the curve waits for ${happenDay}`
  );
  assert.equal(
    await harness("resolvePending", "getSleepNightSeries", series(happenDay, hourOfDay)),
    true,
    `a request for ${happenDay} was in flight to answer`
  );
  await waitFor(
    () => harness("exists", '.sleep-curve[role="figure"]'),
    `${happenDay} draws its curve`
  );
  await settle();
}

/** One metric tile by its label, with whatever its hover note holds. */
async function tileNamed(label) {
  return harness("metricTile", label);
}

async function selectNight(happenDay) {
  const rows = await harness("count", ".sleep-night-row");
  const index = DAYS.indexOf(happenDay);
  assert.ok(index >= 0 && index < rows, `night ${happenDay} is in the list`);
  assert.equal(await harness("clickNth", ".sleep-night-row", index), true);
  await settle();
}

async function main() {
  await app.whenReady();
  win = new BrowserWindow({
    show: false,
    width: 1400,
    height: 1000,
    webPreferences: { backgroundThrottling: false }
  });
  win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^(https?|wss?):/.test(details.url) });
  });
  await win.loadFile(path.join(repoRoot, "dist-harness", "index.html"));
  assert.equal(await harness("dev"), true, "the harness must be the dev build");
  assert.equal(await harness("freezeAnimations"), true);

  // A stated column width, not the window's: the metric tiles are an `auto-fit`
  // grid, so this is what decides how many land in a row and which one sits at
  // the edge a hover note can be pushed off.
  await harness("mount", "SleepDetailsView", { width: 1000 }, {
    getSleepHistory: SNAPSHOT,
    // Held open so the driver decides when a night's samples land, which is the
    // only way to measure what the screen looks like *while* it waits.
    getSleepNightSeries: "__pending",
    getSleepNightStages: STAGES,
    getHeartSeries: HEART
  });
  await waitFor(() => harness("appStylesReady"), "the app stylesheet loads");
  await waitFor(
    async () => (await harness("count", ".sleep-night-row")) === DAYS.length,
    "the nights arrive"
  );

  // The newest night is selected for the athlete, so the first wait is already
  // on screen. Nothing has been drawn yet, so the box is whatever CSS says.
  await answerSeries(DAYS[0], 22);
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const chart = await harness("rect", ".sleep-curve");
  assert.ok(chart.height > 150, `a drawn curve is a tall box, got ${chart.height}px`);

  // Every hour label stands centred on its hour, the edge ones too (the
  // fixture's night opens on the hour, so its first mark is the plot's left
  // edge): a label pinned inward stood beside the stages' hour rule, not on it.
  const hourLabel = ".sleep-curve .recharts-xAxis-tick-labels text";
  assert.deepEqual(
    await js("[...document.querySelectorAll('.sleep-curve .recharts-xAxis-tick-labels text')].map((text) => text.getAttribute('text-anchor'))"),
    ["middle", "middle"],
    "every hour centred on its hour"
  );

  // The night as COROS staged it, above the curve on one frame: a stretch a
  // stage, a step where the stage changes, an hour rule down the lanes where
  // the curve's hour is, and the curve's clock as the night's only one.
  await waitFor(async () => (await harness("count", ".sleep-hypnogram-stage")) === 4, "the night's stages are drawn");
  assert.equal(await harness("count", ".sleep-hypnogram-step"), 3);
  assert.equal(await harness("count", ".sleep-hypnogram-stage.is-deep"), 1);
  assert.equal(await harness("count", ".sleep-hypnogram-tick"), 0, "the curve's clock is the night's");
  // 23:00, the second hour: a centred label, so its middle is the hour's x.
  const curveHour = await harness("rect", hourLabel, 1);
  const curveHourX = curveHour.left + curveHour.width / 2;
  const stagesHourX = await js(
    "(() => { const line = document.querySelectorAll('.sleep-hypnogram-hour')[1]; return line.getBoundingClientRect().left; })()"
  );
  assert.ok(Math.abs(stagesHourX - curveHourX) <= 1, `the hours line up (${stagesHourX} vs ${curveHourX})`);

  // Two charts, apart: a gap between the stages and the curve.
  const lanes = await harness("rect", ".sleep-hypnogram-svg");
  const curveBox = await harness("rect", ".sleep-curve");
  assert.ok(curveBox.top - (lanes.top + lanes.height) >= 12, `the charts stand apart (${JSON.stringify({ lanes, curveBox })})`);

  // A pointer over the stages at 23:00 (just past the hour's rule, so a pixel's
  // rounding cannot make it 22:59) draws its moment through both charts and a
  // readout of the stages alone.
  await js(`document.querySelector('.sleep-hypnogram-svg').dispatchEvent(
    new PointerEvent("pointermove", { bubbles: true, clientX: ${stagesHourX + 0.5}, clientY: ${lanes.top + 30} }))`);
  const readout = await waitFor(
    () => js("document.querySelector('.sleep-night-readout')?.innerText ?? null"),
    "the moment's readout"
  );
  assert.match(readout, /^23:00/, readout);
  assert.match(readout, /Deep\s+22:40–23:20\s+40m/, readout);
  assert.doesNotMatch(readout, /HRV|Heart rate|Stress/, `the stages' readout says the stage only: ${readout}`);
  assert.equal(await harness("count", ".sleep-hypnogram-stage.is-current.is-deep"), 1, "the stretch the moment is in");
  assert.equal(await harness("exists", ".sleep-hypnogram-svg.has-current"), true, "and stands out from the rest");
  const stagesCursor = await js("document.querySelector('.sleep-night-cursor-line').getBoundingClientRect().left");
  const curveCursor = await js("document.querySelector('.sleep-night-cursor-rule').getBoundingClientRect().left");
  assert.ok(Math.abs(stagesCursor - curveHourX) <= 1, `the stages' line is at 23:00 (${stagesCursor} vs ${curveHourX})`);
  assert.ok(Math.abs(curveCursor - curveHourX) <= 1, `the curve's line is at 23:00 (${curveCursor} vs ${curveHourX})`);
  const plot = await js(
    "(() => { const b = document.querySelector('.sleep-curve .recharts-cartesian-grid').getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; })()"
  );
  const rule = await harness("rect", ".sleep-night-cursor-rule");
  assert.ok(Math.abs(rule.top - plot.top) <= 1 && Math.abs(rule.top + rule.height - plot.bottom) <= 1, "the rule spans the plot");

  // The same moment over the curve: the line still crosses both, the readout
  // says the heart rate and HRV nearest, and the stages step back for nobody.
  await js(`document.elementFromPoint(${stagesHourX + 0.5}, ${plot.top + 20}).dispatchEvent(
    new PointerEvent("pointermove", { bubbles: true, clientX: ${stagesHourX + 0.5}, clientY: ${plot.top + 20} }))`);
  const curveReadout = await waitFor(async () => {
    const text = await js("document.querySelector('.sleep-night-readout')?.innerText ?? ''");
    return /Heart rate/.test(text) ? text : null;
  }, "the curve's readout");
  assert.match(curveReadout, /^23:00/, curveReadout);
  assert.match(curveReadout, /Heart rate\s+48 bpm/, curveReadout);
  assert.match(curveReadout, /HRV\s+56 ms/, curveReadout);
  assert.doesNotMatch(curveReadout, /Deep|Stress/, `the curve's readout says the curve only: ${curveReadout}`);
  assert.equal(await harness("exists", ".sleep-night-cursor-line"), true, "the moment still crosses the stages");
  assert.equal(await harness("exists", ".sleep-hypnogram-svg.has-current"), false, "which stay as they are");
  await js(`document.querySelector('.sleep-night-timeline').dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body }))`);
  await waitFor(async () => !(await harness("exists", ".sleep-night-readout")), "the readout goes with the pointer");
  assert.equal(await harness("exists", ".sleep-night-cursor-rule"), false);
  const stagesHeight = (await harness("rect", ".sleep-hypnogram")).height;

  // The heart rate is drawn as read: one line, broken at the ten minutes with
  // no reading, while HRV stays one smooth line.
  const segments = await js(
    "[...document.querySelectorAll('.sleep-curve .recharts-line-curve')].map((path) => (path.getAttribute('d').match(/M/g) ?? []).length).sort()"
  );
  assert.deepEqual(segments, [1, 2], `HRV one line, the heart rate two (${segments})`);
  // The heart rate's axis on the left and HRV's on the right, in as many
  // steps, so both axes' numbers stand on the same grid lines; each gutter is
  // one column down both charts — the stage names end where the heart rate's
  // numbers end, the totals start where HRV's start, and each unit sits at the
  // foot of its column, under the clock.
  const columns = await js(`(() => {
    const box = (element) => element.getBoundingClientRect();
    const plot = box(document.querySelector('.sleep-curve .recharts-cartesian-grid'));
    const hour = box(document.querySelector('.sleep-curve .recharts-xAxis-tick-labels text'));
    const ticks = [...document.querySelectorAll('.sleep-curve .recharts-yAxis-tick-labels text')].map(box);
    const left = ticks.filter((tick) => tick.right <= plot.left);
    const right = ticks.filter((tick) => tick.left >= plot.right);
    const unit = (selector) => ({ text: document.querySelector(selector).textContent, ...JSON.parse(JSON.stringify(box(document.querySelector(selector)))) });
    const names = [...document.querySelectorAll('.sleep-hypnogram-name')].map((element) => {
      const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().right;
    });
    const totals = [...document.querySelectorAll('.sleep-hypnogram-total')].map((element) => {
      const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().left;
    });
    const unitEdge = (selector, side) => {
      const range = document.createRange(); range.selectNodeContents(document.querySelector(selector)); return range.getBoundingClientRect()[side];
    };
    return {
      plotBottom: plot.bottom, hourBottom: hour.bottom,
      leftYs: left.map((tick) => tick.top + tick.height / 2), rightYs: right.map((tick) => tick.top + tick.height / 2),
      leftEdge: Math.max(...left.map((tick) => tick.right)), rightEdge: Math.min(...right.map((tick) => tick.left)),
      names, totals,
      hr: unit('.sleep-curve-unit.is-hr'), hrv: unit('.sleep-curve-unit.is-hrv'),
      hrEnd: unitEdge('.sleep-curve-unit.is-hr', 'right'), hrvStart: unitEdge('.sleep-curve-unit.is-hrv', 'left')
    };
  })()`);
  const seen = JSON.stringify(columns);
  assert.equal(columns.hr.text, "HR (bpm)");
  assert.equal(columns.hrv.text, "HRV (ms)");
  assert.ok(columns.leftYs.length >= 2 && columns.leftYs.length === columns.rightYs.length, `as many steps on both axes: ${seen}`);
  columns.leftYs.forEach((y, index) =>
    assert.ok(Math.abs(y - columns.rightYs[index]) <= 1, `both axes' numbers on one grid line: ${seen}`)
  );
  for (const end of [...columns.names, columns.hrEnd]) {
    assert.ok(Math.abs(end - columns.leftEdge) <= 1, `the left gutter is one column (${end} vs ${columns.leftEdge}): ${seen}`);
  }
  for (const start of [...columns.totals, columns.hrvStart]) {
    assert.ok(Math.abs(start - columns.rightEdge) <= 1, `the right gutter is one column (${start} vs ${columns.rightEdge}): ${seen}`);
  }
  assert.ok(columns.hr.top >= columns.hourBottom && columns.hrv.top >= columns.hourBottom, `the units under the clock: ${seen}`);

  // Each lane names its stage on the left and states COROS's total on the right.
  const legend = await js(
    "[...document.querySelectorAll('.sleep-hypnogram-legend li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim())"
  );
  assert.deepEqual(
    legend,
    ["Awake 30m 7%", "REM 1h 20m 19%", "Light 4h 20m 60%", "Deep 1h 00m 14%"],
    `the lanes are their own legend (${JSON.stringify(legend)})`
  );
  assert.equal(await harness("exists", ".sleep-stage-table"), false, "so the table beside a donut is gone");
  assert.match(
    await js("document.querySelector('.sleep-detail-window')?.innerText ?? ''"),
    /7h 10m in bed$/,
    "the window line says the time in bed"
  );

  // The facts under the night, read off its stages: asleep at 10:05 PM (five
  // minutes awake first), deep 35 minutes later for 40, one REM period. Their
  // times are written as the night's window above them is, not as a chart's.
  const fact = async (label) => {
    const tile = await tileNamed(label);
    assert.ok(tile, `a "${label}" fact`);
    return tile;
  };
  assert.deepEqual(await fact("Fell asleep"), {
    label: "Fell asleep",
    value: "10:05 PM",
    note: "5m after going to bed"
  });
  assert.deepEqual(await fact("Time to deep"), { label: "Time to deep", value: "35m", note: "Deep from 10:40 PM" });
  assert.deepEqual(await fact("Longest deep"), { label: "Longest deep", value: "40m", note: "10:40 PM – 11:20 PM" });
  assert.equal((await fact("REM periods")).value, "1");
  assert.equal((await fact("Wake-ups > 5m")).value, "0", "no wake-up after falling asleep");
  assert.equal((await fact("Efficiency")).value, "93%");
  assert.equal(await tileNamed("Naps"), null, "a night with no naps names none");

  // The list draws the night's own stages in order where COROS has them, and
  // the stage totals side by side for the nights it does not.
  await waitFor(
    async () => (await harness("count", ".sleep-night-row-bar.is-staged")) === 1,
    "the first night's row draws its stages"
  );
  assert.equal(await harness("count", ".sleep-night-row-stretch"), 4, "a stretch a run of one stage");
  assert.equal(
    await js("document.querySelector('.sleep-night-row-stretch').style.left"),
    "0%",
    "from the night's start"
  );
  assert.equal(await harness("count", ".sleep-night-row-bar:not(.is-staged)"), DAYS.length - 1);

  // -------------------------------------------------------------------------
  // 1. Waiting for the next night holds the box open
  // -------------------------------------------------------------------------
  await selectNight(DAYS[1]);
  assert.equal(
    await harness("exists", ".sleep-curve.is-empty"),
    true,
    "the second night has to be fetched, so the curve says it is waiting"
  );
  const waiting = await harness("rect", ".sleep-curve");
  assert.equal(
    waiting.height,
    chart.height,
    `the waiting box keeps the drawn box's height (was ${waiting.height}px against ${chart.height}px)`
  );
  assert.equal(
    await harness("attr", ".sleep-curve", "aria-busy"),
    "true",
    "and says it is busy rather than empty"
  );

  await answerSeries(DAYS[1], 1);
  assert.equal((await harness("rect", ".sleep-curve")).height, chart.height);
  // A night with no stages keeps the stages' height.
  assert.equal(await harness("exists", ".sleep-hypnogram.is-empty"), true);
  assert.equal((await harness("rect", ".sleep-hypnogram")).height, stagesHeight, "no stages, same height");

  // -------------------------------------------------------------------------
  // 2. A night already seen is not asked for again
  // -------------------------------------------------------------------------
  // The curve names its window; that is what tells one night's from another's.
  const curveName = () => harness("attr", '.sleep-curve[role="figure"]', "aria-label");
  const secondTitle = await curveName();
  await harness("clearCalls");
  await selectNight(DAYS[0]);

  assert.equal(
    await harness("callCount", "getSleepNightSeries"),
    0,
    "the first night was answered once and is still answered"
  );
  assert.equal(
    await harness("exists", ".sleep-curve.is-empty"),
    false,
    "so nothing ever said it was loading"
  );
  const backTitle = await curveName();
  assert.notEqual(backTitle, secondTitle, "and the curve is the first night's again");
  assert.equal((await harness("rect", ".sleep-curve")).height, chart.height);

  // Back to the second, also from memory: the cache holds every night seen, not
  // just the last one.
  await harness("clearCalls");
  await selectNight(DAYS[1]);
  assert.equal(await harness("callCount", "getSleepNightSeries"), 0);
  assert.equal(await curveName(), secondTitle);

  // -------------------------------------------------------------------------
  // 3. Refresh goes past the memory, because that is what it is for
  // -------------------------------------------------------------------------
  await harness("clearCalls");
  assert.equal(await harness("click", ".sleep-refresh-button"), true);
  await settle();
  assert.equal(
    await harness("callCount", "getSleepNightSeries"),
    1,
    "Refresh re-asks for the night on screen"
  );
  assert.deepEqual(
    (await harness("calls", "getSleepNightSeries"))[0].args[0],
    { happenDay: DAYS[1], refresh: true },
    "and asks past every freshness check"
  );

  // -------------------------------------------------------------------------
  // 4. The Naps fact's note carries what the fact could not fit
  // -------------------------------------------------------------------------
  //
  // The second night is the one with two naps, and it is the one on screen.
  const napTile = await tileNamed("Naps");
  assert.equal(
    napTile.value,
    "4h 38m · 2 naps",
    "the fact counts them, because two clocks do not fit one line"
  );
  assert.equal((await tileNamed("Main sleep")).value, "6h 40m", "and the main sleep is said apart from them");
  assert.equal(await tileNamed("Fell asleep"), null, "no stages, no facts read off them");
  assert.ok(napTile.note, "the naps fact carries a hover note");
  assert.deepEqual(
    napTile.note.split("\n"),
    ["Nap 1 · 12:19 AM – 2:20 AM (2h 01m)", "Nap 2 · 5:05 AM – 7:42 AM (2h 37m)"],
    "and hover spells out every nap COROS sent a window for"
  );

  // The note has to sit inside the row it belongs to. The facts wrap, so the
  // side it opens to is decided by where the fact landed, not by a rule a
  // stylesheet could hold.
  const bounds = await harness("noteBounds", ".sleep-detail-facts");
  assert.equal(bounds.length, 1, `one note on this night, saw ${bounds.length}`);
  assert.ok(
    bounds[0].left >= bounds[0].rowLeft - 1 && bounds[0].right <= bounds[0].rowRight + 1,
    `the note left the row: ${JSON.stringify(bounds[0])}`
  );

  // -------------------------------------------------------------------------
  // 5. What is remembered is what the main process would have remembered
  // -------------------------------------------------------------------------
  //
  // A day the athlete only napped has no sleep window, so it never has a curve
  // — a permanent fact the main process caches like any other settled night.
  // Refusing to remember an answer because it carries that message put the
  // loading flash back on exactly that day, on every click.
  await harness("clearCalls");
  await selectNight(DAYS[2]);
  await waitFor(
    () => harness("exists", ".sleep-curve.is-empty"),
    "the third night is fetched"
  );
  assert.equal(
    await harness("resolvePending", "getSleepNightSeries", {
      happenDay: DAYS[2],
      hrv: [],
      stress: [],
      source: "network",
      mcpState: "ready",
      error: "This night has no sleep window, so nothing can be placed on a clock."
    }),
    true
  );
  await settle();

  await selectNight(DAYS[0]);
  await harness("clearCalls");
  await selectNight(DAYS[2]);
  assert.equal(
    await harness("callCount", "getSleepNightSeries"),
    0,
    "a night that has no curve and never will is answered from memory"
  );

  // An answer given while COROS was unreachable is not the night's. Remembering
  // it left a night looked at during a reconnect reading "no overnight samples"
  // for the life of the screen.
  await harness("clearCalls");
  assert.equal(await harness("click", ".sleep-refresh-button"), true);
  await settle();
  assert.equal(
    await harness("resolvePending", "getSleepNightSeries", {
      happenDay: DAYS[2],
      hrv: [],
      stress: [],
      source: "cache",
      mcpState: "disconnected"
    }),
    true,
    "Refresh re-asked past the memory"
  );
  await settle();

  await selectNight(DAYS[0]);
  await harness("clearCalls");
  await selectNight(DAYS[2]);
  assert.equal(
    await harness("callCount", "getSleepNightSeries"),
    1,
    "so it is asked again rather than kept"
  );
  assert.equal(
    await harness("resolvePending", "getSleepNightSeries", {
      happenDay: DAYS[2],
      hrv: [],
      stress: [],
      source: "network",
      mcpState: "ready",
      error: "This night has no sleep window, so nothing can be placed on a clock."
    }),
    true
  );
  await settle();

  // A night with no naps names none.
  await selectNight(DAYS[0]);
  assert.equal(await tileNamed("Naps"), null);

  // Stages nobody could ask for are not stages COROS lacks: the box names the
  // cause, never "COROS has no sleep stages" beside "not connected".
  await harness("mount", "SleepDetailsView", { width: 1000 }, {
    getSleepHistory: SNAPSHOT,
    getSleepNightSeries: "__pending",
    getSleepNightStages: { happenDay: DAYS[0], periods: [], source: "cache", mcpState: "disconnected" },
    getHeartSeries: HEART
  });
  await waitFor(
    async () => /No sleep stages\./.test((await js("document.querySelector('.sleep-hypnogram')?.textContent ?? ''")) ?? ""),
    "the stages box says none, neutrally"
  );
  assert.doesNotMatch(
    await js("document.querySelector('.sleep-hypnogram').textContent"),
    /COROS has no sleep stages/,
    "a disconnected server is not COROS having none"
  );

  const errors = await harness("consoleErrors");
  assert.deepEqual(errors, [], `the screen logged: ${errors.join(" | ")}`);

  console.log("sleep renderer: all assertions passed");
  app.exit(0);
}

main().catch((error) => {
  console.error(error);
  app.exit(1);
});
