// The Running screen, mounted for real in Electron's Chromium.
//
// Everything asserted here has already gone wrong once, in a way that type-
// checked and threw nothing:
//
// - An empty activity list reads three ways — still loading, failed, never ran
//   — and the screen used to take all three for "no runs", showing a row of
//   zeros on every launch until COROS answered.
// - The run list rendered two pixels tall. A grid item with `overflow: hidden`
//   loses its automatic minimum size, and in a column that cannot grow the
//   track shrinks to it. Every row was in the DOM; none was on screen.
// - A seven-column table in a two-column grid pushed its track past `1fr` and
//   gave the whole page a horizontal scrollbar.
// - Coming back from a run could land far above where the list was left.
// - The route map drew over the lap table. Its panel carried `min-height: 0`,
//   the same zero minimum as the list, and was squeezed to its padding.
// - A paused run's chart ran on the wall clock: the laps drifted off their own
//   boundaries and "Whole run" reported the wait as running.
//
// Layout is asserted in a hidden window, which lays out but does not paint:
// boxes and scroll positions are real there, animations are not.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { app, BrowserWindow } = require("electron");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

app.commandLine.appendSwitch("no-sandbox");
// Pinned as Cycling's and Hiking's suites pin it: on a display scaled to 125%
// every box is a few thousandths of a pixel off, and "Expand holds the corner"
// compares two of them exactly.
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.disableHardwareAcceleration();

const DAY_SECONDS = 86_400;
const nowSeconds = Math.floor(Date.now() / 1000);

/** A road run `daysAgo` days back; the screen's default window is 90 days. */
function run(index, overrides = {}) {
  return {
    activityId: `run-${index}`,
    name: `Run ${index}`,
    sportType: 100,
    startTime: nowSeconds - (index + 1) * DAY_SECONDS * 2,
    duration: 3600,
    distance: 10_000,
    avgHr: 150,
    maxHr: 170,
    trainingLoad: 90,
    elevationGain: 20,
    ...overrides
  };
}

const RUNS = Array.from({ length: 30 }, (_, index) => run(index));
const RIDE = {
  activityId: "ride-1",
  name: "Ride",
  sportType: 200,
  startTime: nowSeconds - DAY_SECONDS,
  duration: 3600,
  distance: 30_000
};

/**
 * Zone ceilings, as the dashboard sends them. Without these the intensity panel
 * says it has no zones and draws nothing — which is its own correct behaviour,
 * and not what the summary block below is about.
 */
const SNAPSHOT_WITH_ZONES = {
  dashboard: {
    lthrZones: [
      { index: 1, hr: 133 },
      { index: 2, hr: 154 },
      { index: 3, hr: 168 },
      { index: 4, hr: 173 },
      { index: 5, hr: 183 }
    ]
  }
};

let win;
/** Where the back button sits on a run with no route, for the cover to match. */
let backOffsetWithoutCover;

function harness(method, ...args) {
  const list = args.map((value) => JSON.stringify(value)).join(", ");
  return win.webContents
    .executeJavaScript(`window.__harness.${method}(${list})`, true)
    .catch((error) => {
      throw new Error(`harness ${method} failed: ${error.message}`);
    });
}

async function waitFor(read, what, timeoutMs = 5_000) {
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
      "new Promise((resolve) => setTimeout(resolve, 60))",
      true
    );
  }
}

async function mountRunning(options, script = {}) {
  await harness("mount", "RunningView", options, script);
  await waitFor(() => harness("appStylesReady"), "the app stylesheet loads");
  await waitFor(() => harness("exists", ".running-page-header"), "the page renders");
  await settle();
}

async function hasText(text) {
  return win.webContents.executeJavaScript(
    `document.body.textContent.includes(${JSON.stringify(text)})`,
    true
  );
}

async function main() {
  await app.whenReady();
  win = new BrowserWindow({
    show: false,
    width: 1400,
    height: 900,
    webPreferences: { backgroundThrottling: false }
  });
  // Nothing here needs the network, and the route map would otherwise fetch
  // real tiles — a suite that fails offline is a suite nobody trusts.
  win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: /^(https?|wss?):/.test(details.url) });
  });
  await win.loadFile(path.join(repoRoot, "dist-harness", "index.html"));
  assert.equal(await harness("dev"), true, "the harness must be the dev build");

  // -------------------------------------------------------------------------
  // An empty list says nothing by itself — the status decides which screen.
  // -------------------------------------------------------------------------
  {
    await mountRunning({ activities: [], activitiesStatus: "pending" });
    assert.equal(await harness("exists", ".run-skeleton"), true, "loading shows the placeholder");
    assert.equal(await hasText("No runs"), false, "loading is not 'no runs'");
    assert.equal(
      await harness("exists", ".running-totals"),
      false,
      "no figures before the list arrives — a zero reads as a fact"
    );

    await mountRunning({ activities: [], activitiesStatus: "failed" });
    assert.equal(await hasText("did not load"), true, "a failed load says so");
    assert.equal(await harness("exists", ".run-skeleton"), false);
    assert.equal(await harness("clickText", "button", "Try again"), true);
    assert.equal(await harness("callCount", "prop:onRetryActivities"), 1, "retry reloads");

    await mountRunning({ activities: [], activitiesStatus: "ready" });
    assert.equal(await hasText("No runs yet"), true, "a loaded, empty history is 'no runs yet'");

    await mountRunning({ activities: [RIDE], activitiesStatus: "ready" });
    assert.equal(
      await hasText("No runs yet"),
      true,
      "a history with only rides in it has no runs either"
    );

    // A refresh in flight keeps what is already on screen: `pending` only holds
    // back an empty list.
    await mountRunning({ activities: RUNS, activitiesStatus: "pending" });
    assert.equal(await harness("exists", ".run-skeleton"), false);
    assert.equal(await harness("count", ".running-list-panel tbody tr"), RUNS.length);
  }

  // -------------------------------------------------------------------------
  // The list is on screen at its full height, and the page scrolls as one.
  // -------------------------------------------------------------------------
  {
    await mountRunning({ activities: RUNS, activitiesStatus: "ready", height: 700 });
    const rows = await harness("count", ".running-list-panel tbody tr");
    assert.equal(rows, RUNS.length);

    // A MotionFigure is a span: a stylesheet's `.stat span` rule meant for a
    // label must not restyle the figure beside it (Strength's did).
    assert.ok(await win.webContents.executeJavaScript(`document.querySelectorAll(".motion-figure").length`, true) > 0);
    assert.deepEqual(
      await win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".motion-figure")].flatMap((figure) => {
          const own = getComputedStyle(figure), parent = getComputedStyle(figure.parentElement);
          return ["fontSize", "fontWeight", "color"].filter((p) => own[p] !== parent[p]).map((p) => figure.textContent + " " + p + " " + own[p] + " ≠ " + parent[p]);
        })`,
        true
      ),
      [],
      "every figure looks like what holds it"
    );

    const panel = await harness("rect", ".running-list-panel");
    assert.ok(
      panel.height >= rows * 40,
      `the list panel is ${panel.height}px for ${rows} rows — a collapsed grid track`
    );

    // The panel keeping its own height proves nothing if a box above it has
    // collapsed and clips it away — which is what a clipping grid item in this
    // column does. The scroll has to reach all of it.
    const reach = await win.webContents.executeJavaScript(
      `document.querySelector(".running-view").scrollHeight`,
      true
    );
    assert.ok(
      reach >= panel.height,
      `the page scrolls ${reach}px but the list alone is ${panel.height}px — something above it collapsed`
    );

    const scroll = await harness("rect", ".running-view");
    assert.ok(scroll.height <= 700, "the page is bounded by its column");
    await harness("scrollTo", ".running-view", 500);
    const header = await harness("rect", ".running-page-header");
    assert.ok(
      header.top < 0,
      "the title and filters scroll away with the page instead of staying pinned"
    );
  }

  // -------------------------------------------------------------------------
  // No horizontal scroll, from a wide column down to the app's minimum.
  // -------------------------------------------------------------------------
  //
  // The window is at least 900px wide (main.ts); with the sidebar expanded that
  // leaves the page a column of roughly 620px, the app's own 28px side padding
  // included. The column is sized directly — a hidden window does not take a
  // resize, which is how an earlier version of this loop ran all three widths
  // at 1400px and proved nothing.
  for (const width of [1344, 1000, 620]) {
    await mountRunning({ activities: RUNS, activitiesStatus: "ready", height: 900, width });
    const page = await harness("rect", ".running-view");
    assert.ok(
      page.width <= width,
      `the column really is ${width}px wide (page measured ${page.width}px)`
    );
    const overflow = await harness("overflowX", ".running-view");
    if (overflow !== 0) {
      // Name the culprits: "it overflows" is the easy half of a layout bug.
      const offenders = await win.webContents.executeJavaScript(
        `(() => {
          const view = document.querySelector(".running-view");
          const limit = view.getBoundingClientRect().right + 1;
          const describe = (el) => el.tagName + "." + String(el.className).split(" ").join(".") +
            " right=" + Math.round(el.getBoundingClientRect().right) +
            " width=" + Math.round(el.getBoundingClientRect().width) +
            " overflowX=" + getComputedStyle(el).overflowX;
          const offenders = [...view.querySelectorAll("*")]
            .filter((el) => el.getBoundingClientRect().right > limit);
          // The outermost offender is the one to fix; everything inside it is
          // only following. Its parent chain shows which box let it through.
          // An offender inside a box that scrolls on its own is not the page's
          // problem, so those are left out.
          const clippedAway = (el) => {
            for (let up = el.parentElement; up && up !== view; up = up.parentElement) {
              if (getComputedStyle(up).overflowX !== "visible") return true;
            }
            return false;
          };
          const outermost = offenders.filter(
            (el) => !offenders.includes(el.parentElement) && !clippedAway(el)
          );
          const columns = [...document.querySelectorAll(".running-list-panel thead th")].map(
            (th) => th.textContent.trim() + ":" + getComputedStyle(th).display + ":" + Math.round(th.getBoundingClientRect().width)
          );
          const panel = document.querySelector(".running-list-panel");
          const containerInfo = panel
            ? "container-type=" + getComputedStyle(panel).containerType + " width=" + Math.round(panel.getBoundingClientRect().width)
            : "no panel";
          return ["list columns: " + columns.join(" | "), containerInfo, ...outermost.slice(0, 6).flatMap((el) => {
            const chain = [];
            for (let up = el; up && up !== view; up = up.parentElement) chain.push(describe(up));
            return ["--", ...chain];
          })];
        })()`,
        true
      );
      assert.fail(
        `the page scrolls sideways by ${overflow}px in a ${width}px column:\n  ${offenders.join("\n  ")}`
      );
    }
  }

  // -------------------------------------------------------------------------
  // A run's detail: placeholder while it loads, a real failure when it fails.
  // -------------------------------------------------------------------------
  {
    const target = RUNS[0];
    await mountRunning({
      activities: RUNS,
      activitiesStatus: "ready",
      detailRequest: { activityId: target.activityId, status: "pending" },
      busy: `training-detail:${target.activityId}`
    });
    await harness("scrollTo", ".running-view", 1200);
    const leftAt = await harness("scrollTop", ".running-view");
    assert.ok(leftAt > 1000, "the page is long enough to test a return position");

    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].find((row) => row.textContent.includes(${JSON.stringify(target.name)})).click()`,
      true
    );
    await waitFor(() => harness("exists", ".run-detail"), "the run opens");
    assert.equal(await harness("callCount", "prop:onSelectActivity"), 1);
    assert.equal(
      await harness("exists", ".run-detail-skeleton"),
      true,
      "a run still loading shows the placeholder"
    );
    assert.equal(await hasText("did not load"), false);

    // `busy` is one string for the whole app: something else clearing or
    // replacing it says nothing about this run's request, which is still out.
    await harness("setProps", { busy: null });
    await settle();
    assert.equal(
      await harness("exists", ".run-detail-skeleton"),
      true,
      "a cleared busy flag is not a finished request"
    );
    assert.equal(await hasText("did not load"), false);

    // A reply for a run opened earlier is not this run's, whatever it says.
    await harness("setProps", {
      detailRequest: { activityId: RUNS[5].activityId, status: "failed" }
    });
    await settle();
    assert.equal(await hasText("did not load"), false, "another run's failure is not this one's");

    // This run's request failed.
    await harness("setProps", {
      detailRequest: { activityId: target.activityId, status: "failed" }
    });
    await settle();
    assert.equal(await harness("exists", ".run-detail-skeleton"), false);
    assert.equal(await hasText("detail did not load"), true);
    assert.equal(await harness("clickText", "button", "Try again"), true);
    assert.equal(
      await harness("callCount", "prop:onSelectActivity"),
      2,
      "retry fetches this run again"
    );

    // A detail for a different run is not this run's detail.
    await harness("setProps", {
      detail: { activityId: RUNS[5].activityId, laps: [], hrZones: [] }
    });
    await settle();
    assert.equal(await hasText("detail did not load"), true);

    await harness("setProps", {
      detail: {
        activityId: target.activityId,
        distance: target.distance,
        duration: target.duration,
        laps: [],
        hrZones: []
      }
    });
    await settle();
    assert.equal(await hasText("detail did not load"), false, "this run's detail arrived");
    assert.equal(await harness("exists", ".run-detail-skeleton"), false);

    assert.equal(await harness("text", ".run-detail-back"), "Running", "Back from a run opened here names the list");
    await harness("click", ".run-detail-back");
    await waitFor(() => harness("exists", ".running-list-panel"), "back on the list");
    await settle();
    const returnedTo = await harness("scrollTop", ".running-view");
    assert.ok(
      Math.abs(returnedTo - leftAt) <= 2,
      `the list returns to where it was left (left ${leftAt}, back at ${returnedTo})`
    );
    assert.equal(await harness("callCount", "prop:onReturn"), 0, "and stays on this screen");
  }

  // -------------------------------------------------------------------------
  // A run handed over from another screen — Activities' "Open in Running" —
  // goes Back to that screen, and its button says so. The mouse's back button
  // is Back too; Escape is not, since the page has no close button.
  // -------------------------------------------------------------------------
  {
    const target = RUNS[3];
    await harness("mount", "RunningView", {
      activities: RUNS,
      activitiesStatus: "ready",
      openRequest: { view: "running", activityId: target.activityId, from: "training" }
    });
    await waitFor(() => harness("appStylesReady"), "the app stylesheet loads");
    await waitFor(() => harness("exists", ".run-detail"), "the handed-over run opens");
    // Taken, as the app takes it.
    await harness("setProps", { openRequest: null });
    await settle();
    assert.equal(await harness("text", ".run-detail-back"), "Activities", "Back names the screen it returns to");
    win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
    await settle();
    assert.equal(await harness("exists", ".run-detail"), true, "Escape leaves the page open");
    assert.equal(await harness("callCount", "prop:onReturn"), 0, "and goes nowhere");
    const cancelled = await win.webContents.executeJavaScript(
      `(() => {
        const event = new MouseEvent("mouseup", { button: 3, bubbles: true, cancelable: true });
        document.querySelector(".run-detail-stats").dispatchEvent(event);
        return event.defaultPrevented;
      })()`,
      true
    );
    await settle();
    assert.deepEqual(
      (await harness("calls", "prop:onReturn")).map((call) => call.args),
      [["training"]],
      "the mouse's back button returns there"
    );
    assert.equal(cancelled, true, "in place of the window's own history");
  }

  // -------------------------------------------------------------------------
  // The detail page in the narrowest column: seven lap columns, form stats and
  // effect cards must not take the page sideways either.
  // -------------------------------------------------------------------------
  {
    const target = RUNS[1];
    const laps = Array.from({ length: 10 }, (_, index) => ({
      // The parser counts laps from one.
      index: index + 1,
      distance: 1000,
      duration: 360,
      pace: 360,
      avgHr: 150 + index,
      elevationGain: 3,
      avgCadence: 170
    }));
    await mountRunning({
      activities: RUNS,
      activitiesStatus: "ready",
      width: 620,
      height: 900,
      detail: {
        activityId: target.activityId,
        distance: target.distance,
        duration: target.duration,
        avgHr: 150,
        maxHr: 170,
        elevationGain: 30,
        trainingLoad: 90,
        adjustedPace: 355,
        laps,
        hrZones: [],
        dynamics: {
          avgCadence: 170,
          strideLength: 0.9,
          groundTime: 280,
          verticalOscillation: 8.2,
          verticalRatio: 9.4,
          avgPower: 210
        },
        effect: { aerobic: 3.1, anaerobic: 0.4, vo2max: 50 },
        weather: { temperatureC: 27, humidityPct: 80 },
        gear: [{ name: "Adidas Evo SL", type: 1 }],
        recoveryHr: {
          stoppedAt: Date.now(),
          bpm: [164, 164, 163, null, null, ...Array.from({ length: 54 }, () => 150), 146, ...Array.from({ length: 59 }, () => 141), 139]
        }
      }
    });
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].find((row) => row.textContent.includes(${JSON.stringify(target.name)})).click()`,
      true
    );
    await waitFor(() => harness("exists", ".run-lap-table"), "the laps render");
    await settle();
    assert.equal(await harness("count", ".run-lap-table tbody tr"), laps.length);
    assert.equal(await harness("exists", ".run-detail-cover"), false, "no track, no cover");
    // The heart rate after the stop: three figures, the falls signed, the
    // curve broken where the watch read nothing; the shoes among the conditions.
    assert.equal(await harness("count", ".hr-recovery-figures > div"), 3);
    assert.deepEqual(
      await win.webContents.executeJavaScript(`[...document.querySelectorAll(".hr-recovery-drop")].map((n) => n.textContent)`, true),
      ["−18", "−25"]
    );
    assert.equal(await harness("count", ".hr-recovery-line"), 2, "a gap breaks the line");
    assert.ok(
      await win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".running-stat")].some((n) => n.textContent === "GearAdidas Evo SL")`,
        true
      ),
      "the shoes are among the conditions"
    );
    backOffsetWithoutCover =
      (await harness("rect", ".run-detail-back")).top - (await harness("rect", ".running-view")).top;
    assert.equal(
      await harness("overflowX", ".running-view"),
      0,
      "the detail page scrolls sideways in a 620px column"
    );
  }

  // -------------------------------------------------------------------------
  // The filter chips are the load heatmap's, pressed state included.
  // -------------------------------------------------------------------------
  {
    await mountRunning({ activities: RUNS, activitiesStatus: "ready", width: 1000 });
    const pressed = () =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".running-controls .option-group button[aria-checked=true]")].map((chip) => chip.textContent.trim())`,
        true
      );
    assert.equal(await harness("count", ".running-controls .option-group"), 2);
    assert.deepEqual(await pressed(), ["All", "3 months"]);
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-period button")].find((chip) => chip.textContent.trim() === "1 year").click()`,
      true
    );
    await settle();
    assert.deepEqual(await pressed(), ["All", "1 year"]);
  }

  // -------------------------------------------------------------------------
  // A paused run with a route: activity time throughout, and every panel as
  // tall as what it holds.
  // -------------------------------------------------------------------------
  {
    const target = RUNS[2];
    // A real run's clocks: 10.2 km, 7 102 s start to finish, 4 190 s running,
    // stopped at 1 120 s for 694 s and at 2 524 s for 2 218 s.
    const pauses = [
      { start: 1120, duration: 694 },
      { start: 2524, duration: 2218 }
    ];
    const activeAt = (t) =>
      t - pauses.reduce((sum, p) => sum + (p.start < t ? Math.min(p.duration, t - p.start) : 0), 0);
    const series = [];
    for (let t = 0; t <= 7102; t += 2) {
      if (pauses.some((p) => t > p.start && t < p.start + p.duration)) continue;
      series.push({ elapsed: t, distance: (activeAt(t) / 4190) * 10_200, hr: 150, pace: 411 });
    }
    const laps = Array.from({ length: 10 }, (_, index) => ({
      index: index + 1,
      distance: 1000,
      duration: 411,
      pace: 411,
      avgHr: 150
    }));
    const track = {
      points: Array.from({ length: 60 }, (_, index) => ({
        lat: 10.748 + index * 0.0005,
        lon: 106.724 + Math.sin(index / 6) * 0.002
      }))
    };
    const activities = RUNS.map((entry) =>
      entry.activityId === target.activityId
        ? { ...entry, distance: 10_200, duration: 4190, elapsedDuration: 7102 }
        : entry
    );

    await mountRunning({
      activities,
      activitiesStatus: "ready",
      width: 1000,
      height: 800,
      detail: {
        activityId: target.activityId,
        distance: 10_200,
        duration: 4190,
        elapsedDuration: 7102,
        pauses,
        avgHr: 150,
        laps,
        hrZones: [],
        series,
        track
      }
    });
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].find((row) => row.textContent.includes(${JSON.stringify(target.name)})).click()`,
      true
    );
    await waitFor(() => harness("exists", ".activity-chart-segment"), "the chart renders");
    await waitFor(() => harness("exists", ".run-detail-cover .activity-route-map-canvas"), "the route cover renders");
    await settle();

    const stats = await win.webContents.executeJavaScript(
      `Object.fromEntries([...document.querySelectorAll(".run-detail-hero .run-detail-stats .running-stat")].map((stat) => [stat.querySelector("span").textContent, stat.querySelector("strong").textContent]))`,
      true
    );
    assert.equal(stats.Time, "1:09:50", "Time is the running, not the wait");
    assert.equal(stats["Total time"], "1:58:22", "start to finish still has its place");
    assert.equal(stats.Pace, "6:51 /km");

    const wholeRun = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".activity-chart-segment span")].map((span) => span.textContent).find((text) => /^\\d+:\\d\\d(:\\d\\d)?$/.test(text))`,
      true
    );
    assert.ok(wholeRun, "the segment states a duration");
    assert.equal(wholeRun, "1:09:50", "the whole run is COROS's activity time, read directly");

    assert.equal(
      await win.webContents.executeJavaScript(
        `document.querySelector(".run-lap-table tbody tr td").textContent`,
        true
      ),
      "1",
      "laps count from one"
    );

    // The axis is a row of Chart settings, behind the button at the chart's head.
    assert.equal(await harness("count", ".activity-chart-head .activity-chart-axis"), 0, "the head holds no axis choice");
    await harness("click", ".activity-chart-settings > button");
    await settle();
    const pressedAxis = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".activity-chart-settings-menu .activity-chart-axis button[aria-checked=true]")].map((chip) => chip.textContent.trim())`,
      true
    );
    assert.deepEqual(pressedAxis, ["Time"]);
    assert.equal(
      await harness("count", ".activity-chart-settings-menu input[role=switch]:checked"),
      await harness("count", ".activity-chart-settings-menu input[role=switch]"),
      "every channel has its chip until one is put away, and each is a switch, not a chip"
    );
    await harness("click", ".activity-chart-settings > button");
    await settle();
    assert.equal(await harness("exists", ".activity-chart-settings-menu"), false, "the button closes it again");
    assert.equal(await harness("count", ".activity-chart-chips button[aria-pressed=true]"), 2, "pace and heart rate open");

    // "Try again" re-fetches the same run and hands back a new detail object
    // with the same readings. That is not a different run, and the athlete's
    // chip choice survives it — the reset used to key on the object.
    await win.webContents.executeJavaScript(
      `document.querySelectorAll(".activity-chart-chips button[aria-pressed=true]")[1].click()`,
      true
    );
    await settle();
    assert.equal(await harness("count", ".activity-chart-chips button[aria-pressed=true]"), 1, "one channel turned off");
    await harness("setProps", {
      detail: {
        activityId: target.activityId,
        distance: 10_200,
        duration: 4190,
        elapsedDuration: 7102,
        pauses: pauses.map((pause) => ({ ...pause })),
        avgHr: 150,
        laps: laps.map((lap) => ({ ...lap })),
        hrZones: [],
        series: series.map((point) => ({ ...point })),
        track
      }
    });
    await settle();
    assert.equal(
      await harness("count", ".activity-chart-chips button[aria-pressed=true]"),
      1,
      "the same run's detail arriving again keeps the channels the athlete chose"
    );
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".activity-chart-chips button[aria-pressed=false]")][0].click()`,
      true
    );
    await settle();
    assert.equal(await harness("count", ".activity-chart-chips button[aria-pressed=true]"), 2);

    // No panel's content reaches past its own bottom edge — which is what a
    // squeezed grid row looks like, whatever squeezed it. Content inside
    // something that clips (Leaflet's panes are far larger than the map) is
    // not on screen to overlap anything, so it does not count.
    const spills = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".run-detail > *")].flatMap((panel) => {
        const bottom = panel.getBoundingClientRect().bottom;
        const clipped = (child) => {
          for (let up = child.parentElement; up && up !== panel; up = up.parentElement) {
            if (getComputedStyle(up).overflow !== "visible") return true;
          }
          return false;
        };
        return [...panel.querySelectorAll("*")]
          // The route cover's faded tail hangs under the next panel by design.
          .filter((child) => !child.closest(".run-detail-cover"))
          .filter((child) => !clipped(child) && child.getBoundingClientRect().bottom > bottom + 1)
          .slice(0, 1)
          .map((child) => panel.className + " is " + Math.round(panel.getBoundingClientRect().height) + "px but holds " + child.className + " down to " + Math.round(child.getBoundingClientRect().bottom - bottom) + "px below it");
      })`,
      true
    );
    assert.deepEqual(spills, [], "a panel was squeezed below its content");
    // The route is a cover under the heading, not a panel of its own.
    assert.equal(await harness("exists", ".run-detail-map"), false);
    const view = await harness("rect", ".running-view");
    const cover = await harness("rect", ".run-detail-cover");
    assert.ok(
      cover.height >= Math.floor(cover.width / 3),
      `the cover is ${cover.width}×${cover.height}, shorter than three to one`
    );
    // Ten stats wrap onto two rows in this column, and the map grows to lie
    // under the second as well as the first.
    const statRows = await win.webContents.executeJavaScript(
      `new Set([...document.querySelectorAll(".run-detail-hero .running-stat")].map((stat) => Math.round(stat.getBoundingClientRect().top))).size`,
      true
    );
    assert.ok(statRows >= 2, `the fixture should wrap the stats (got ${statRows} row)`);
    const statsBox = await harness("rect", ".run-detail-hero .run-detail-stats");
    assert.ok(
      cover.top + cover.height >= statsBox.top + statsBox.height + 60,
      `the map ends at ${cover.top + cover.height}, above the stats' last row (${statsBox.top + statsBox.height})`
    );
    assert.equal(cover.top, view.top, "the cover starts at the top of the page");
    const back = await harness("rect", ".run-detail-back");
    assert.equal(back.top - view.top, backOffsetWithoutCover, "the back button has not moved");
    const title = await harness("rect", ".run-detail-title");
    assert.ok(
      // The clear band is 15% of the width however tall the cover grows.
      title.top - cover.top >= cover.width * 0.13 && title.top < cover.top + cover.height,
      `the title starts ${title.top - cover.top}px into a ${cover.width}×${cover.height} cover — it should leave the top of the map showing and still sit on it`
    );

    // The tile credit: required, so never left out, but folded into an (i)
    // from the start, as the OSM attribution guidelines allow.
    const credit = () =>
      win.webContents.executeJavaScript(
        // Read off the state class, not computed visibility: the fade is a
        // transition, and a hidden window never gets the frames to finish one.
        `(() => { const el = document.querySelector(".run-detail-cover .leaflet-control-attribution"); return el && { text: el.textContent, shown: Boolean(el.closest(".run-detail-cover.is-credit-open")) }; })()`,
        true
      );
    const first = await credit();
    assert.equal(first.shown, false, "the credit starts folded");
    assert.ok(first.text.includes("OpenStreetMap"), `the credit names OpenStreetMap: ${first.text}`);
    assert.equal(first.text.includes("Leaflet"), false, "no Leaflet prefix");
    await harness("click", ".activity-route-cover-credit");
    await waitFor(async () => (await credit()).shown, "the (i) brings it back");
    assert.equal(await harness("exists", ".activity-route-modal"), false, "the (i) does not open the map");

    // Expand, the layer picker and the (i) hold the corner, the two buttons in
    // the side-panel map's look.
    const corner = await win.webContents.executeJavaScript(
      `(() => {
        const cover = document.querySelector(".run-detail-cover");
        const box = (el) => {
          const rect = el?.getBoundingClientRect();
          return rect && { top: rect.top, bottom: rect.bottom, right: rect.right, width: rect.width, height: rect.height };
        };
        return {
          cover: box(cover),
          expand: box(cover.querySelector(".map-expand.basemap-toggle")),
          layer: box(cover.querySelector(".basemap-control .basemap-toggle")),
          credit: box(cover.querySelector(".activity-route-cover-credit")),
          label: cover.querySelector(".map-expand")?.getAttribute("aria-label")
        };
      })()`,
      true
    );
    assert.ok(corner.expand && corner.layer, `Expand and the layer picker are on the cover: ${JSON.stringify(corner)}`);
    assert.equal(corner.label, "Expand map", "Expand is named for a screen reader");
    assert.equal(corner.expand.right, corner.cover.right - 12, "Expand holds the corner");
    assert.ok(
      corner.expand.bottom < corner.layer.top && corner.layer.bottom < corner.credit.top,
      `Expand, then the picker, then the (i): ${JSON.stringify(corner)}`
    );
    assert.ok(
      corner.expand.width === 34 && corner.layer.width === 34 && corner.layer.right === corner.expand.right,
      `both at the side-panel map's 34px: ${JSON.stringify(corner)}`
    );

    // The picker offers only how the route is coloured — the cover is drawn on
    // the theme's own base map — and nothing in it opens the full map.
    const coverMenuOpen = () => harness("exists", ".run-detail-cover .basemap-control.is-open");
    await harness("click", ".run-detail-cover .basemap-control .basemap-toggle");
    await waitFor(coverMenuOpen, "the cover's layer menu opens");
    const coverMenu = await win.webContents.executeJavaScript(
      `(() => {
        const options = [...document.querySelectorAll(".run-detail-cover .basemap-option")];
        const last = options.at(-1).getBoundingClientRect();
        const hit = document.elementFromPoint(last.left + last.width / 2, last.top + last.height / 2);
        return {
          heads: [...document.querySelectorAll(".run-detail-cover .basemap-head span")].map((head) => head.textContent),
          options: options.map((option) => option.querySelector("strong").textContent),
          lastOnTop: hit?.closest(".basemap-option") === options.at(-1)
        };
      })()`,
      true
    );
    assert.deepEqual(coverMenu.heads, ["Route"], "one section, and no base map");
    assert.deepEqual(
      coverMenu.options,
      ["Route", "Pace", "Heart rate", "Elevation", "Heatmap"],
      "each thing recorded along the route is an entry of the menu itself, not a second picker"
    );
    assert.equal(coverMenu.lastOnTop, true, "the menu stands over the heading, not under it or clipped");
    assert.equal(await harness("exists", ".activity-route-modal"), false, "opening the picker opens no map");
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".run-detail-cover .basemap-option")].find((option) => option.textContent.startsWith("Heatmap")).click()`,
      true
    );
    await waitFor(() => harness("exists", ".run-detail-cover .activity-route-glow"), "the cover redraws as a heatmap");
    assert.equal(await coverMenuOpen(), false, "picking closes the menu");
    assert.equal(await harness("exists", ".activity-route-modal"), false, "and opens no map");

    // With the menu open, a press on the map closes the menu and only the menu.
    await harness("click", ".run-detail-cover .basemap-control .basemap-toggle");
    await waitFor(coverMenuOpen, "the cover's layer menu opens again");
    await win.webContents.executeJavaScript(
      `(() => {
        const box = document.querySelector(".run-detail-cover").getBoundingClientRect();
        const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.2);
        target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        target.click();
      })()`,
      true
    );
    await waitFor(async () => !(await coverMenuOpen()), "a press on the map closes the menu");
    await settle();
    assert.equal(await harness("exists", ".activity-route-modal"), false, "and does not open the full map too");
    await harness("click", ".run-detail-cover .basemap-control .basemap-toggle");
    await waitFor(coverMenuOpen, "the menu opens to put the route back");
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".run-detail-cover .basemap-option")].find((option) => option.textContent.startsWith("Route")).click()`,
      true
    );
    await waitFor(async () => !(await harness("exists", ".run-detail-cover .activity-route-glow")), "one line again");

    // A click on the showing part of the map — found by hit-testing, so a
    // heading that swallowed the click would fail here — opens the full map.
    const hit = await win.webContents.executeJavaScript(
      `(() => {
        const box = document.querySelector(".run-detail-cover").getBoundingClientRect();
        const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.2);
        const onCover = Boolean(target?.closest(".run-detail-cover"));
        target?.click();
        return onCover;
      })()`,
      true
    );
    assert.equal(hit, true, "the top of the cover is not covered by the heading");
    await waitFor(() => harness("exists", ".activity-route-modal"), "the full map opens");

    // The full map opens folded too, with its (i).
    await waitFor(
      () => harness("exists", ".activity-route-modal .leaflet-control-attribution"),
      "the full map credits its tiles"
    );
    assert.equal(
      (await harness("text", ".activity-route-modal .leaflet-control-attribution")).includes("Leaflet"),
      false,
      "no Leaflet prefix on the full map either"
    );
    assert.equal(
      await harness("exists", ".activity-route-modal-map.is-credit-open"),
      false,
      "the full map starts folded"
    );
    await harness("click", ".activity-route-modal .map-credit-toggle");
    assert.equal(await harness("exists", ".activity-route-modal-map.is-credit-open"), true, "its (i) brings it back");
    assert.equal(await harness("exists", ".activity-route-modal"), true, "and leaves the map open");

    // One Escape closes one thing: an open layer menu first, handing focus
    // back to its button, and only then the map.
    const pressEscape = () => {
      win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
    };
    await harness("click", ".activity-route-modal .basemap-toggle:not(.map-replay)");
    await waitFor(() => harness("exists", ".activity-route-modal .basemap-control.is-open"), "the layer menu opens");
    pressEscape();
    await waitFor(
      async () => !(await harness("exists", ".activity-route-modal .basemap-control.is-open")),
      "Escape closes the layer menu"
    );
    await settle();
    assert.equal(await harness("exists", ".activity-route-modal"), true, "and leaves the map open");
    assert.equal(
      await win.webContents.executeJavaScript(
        `document.activeElement?.matches(".activity-route-modal .basemap-toggle:not(.map-replay)") ?? false`,
        true
      ),
      true,
      "focus returns to the layer button"
    );

    // The next Escape closes the map and leaves the run open.
    pressEscape();
    await waitFor(async () => !(await harness("exists", ".activity-route-modal")), "Escape closes the map");
    await settle();
    assert.equal(await harness("exists", ".run-detail"), true, "and only the map");

    // A backdrop click closes it for good rather than bubbling back into the
    // cover and opening it again.
    await harness("click", ".run-detail-cover .map-expand");
    await waitFor(() => harness("exists", ".activity-route-modal"), "Expand opens it too");
    await harness("click", ".activity-route-modal-backdrop");
    await settle();
    assert.equal(await harness("exists", ".activity-route-modal"), false, "the backdrop closes it");

    // Only the either/or switches are a segmented control; the channel chips
    // are a pick-any-two set and keep their own look, coloured by channel.
    // Both go through `OptionGroup.tsx` now, so what separates them is which
    // export they came from: a radiogroup whose chips answer `aria-checked`,
    // or a group of toggles that answer `aria-pressed`. The old spelling of
    // this check counted a class that no longer exists anywhere, which passes
    // for free and says nothing.
    assert.equal(
      await harness("count", ".activity-chart-chips.option-chips"),
      1,
      "the channel chips are a multi-select set, not a segmented control"
    );
    assert.equal(
      await harness("count", ".activity-chart-chips.option-group"),
      0
    );
    assert.equal(
      await harness("count", ".activity-chart-chips button[aria-checked]"),
      0,
      "and no channel chip pretends to be one of a set of alternatives"
    );
    // The channel's colour arrives as `--option-chip-color` and is spent by
    // `.option-chips button[aria-pressed="true"]`, so what has to be read is
    // what the chip paints, not what its `style` attribute spells: an inline
    // `borderColor` is what the hand-written chips used to set, and reading
    // that again would pass for as long as the property merely exists. The
    // border eases in over --dur-fast, and a harness window without frames
    // holds that transition at its start, so it is finished before reading.
    const chipColours = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".activity-chart-chips button[aria-pressed=true]")].map((chip) => {
        chip.getAnimations().forEach((animation) => animation.finish());
        return {
          declared: chip.style.getPropertyValue("--option-chip-color").trim(),
          painted: getComputedStyle(chip).borderTopColor
        };
      })`,
      true
    );
    assert.equal(chipColours.length, 2);
    assert.ok(
      chipColours.every((chip) => chip.declared),
      "a pressed channel chip is handed its channel's colour"
    );
    assert.equal(
      new Set(chipColours.map((chip) => chip.painted)).size,
      2,
      "and two channels do not paint the same border"
    );
  }

  // -------------------------------------------------------------------------
  // Detail summaries: the two figures a run list cannot get from the list.
  //
  // They arrive after the rows do — a detail is 2.5 MB, so they are computed
  // once and kept as a row per run — which is exactly why the screen must be
  // complete without them and must not wait.
  // -------------------------------------------------------------------------
  {
    const summarised = RUNS.slice(0, 2).map((activity, index) => ({
      activityId: activity.activityId,
      fingerprint: "fp",
      summaryVersion: 1,
      // Mostly zone 1-2 on the first, mostly zone 4 on the second.
      zoneSeconds: index === 0 ? [0, 1800, 1500, 300, 0, 0] : [0, 0, 300, 600, 2400, 300],
      decouplingPercent: index === 0 ? 4.25 : -1.5,
      computedAt: Date.now()
    }));

    await mountRunning(
      { activities: RUNS, activitiesStatus: "ready", snapshot: SNAPSHOT_WITH_ZONES },
      {
        getActivityDetailSummaries: summarised,
        syncActivityDetailSummaries: { computed: 0, remaining: 0, failed: 0, summaries: [] }
      }
    );
    await settle();

    assert.equal(await hasText("Drift"), true, "the list carries a drift column");
    const drift = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].map(
         (row) => row.lastElementChild.textContent
       )`,
      true
    );
    assert.equal(drift.length, RUNS.length);
    assert.equal(drift[0], "+4.3%", "a run that drifted reads with its sign");
    assert.equal(drift[1], "-1.5%", "and one that did not is not shown as drift");
    assert.equal(
      drift.filter((value) => value === "—").length,
      RUNS.length - 2,
      "every run without a summary reads as a dash rather than a zero"
    );

    // An eighth column, and the narrow width is where a table stops fitting.
    // The earlier seven already pushed the page into a horizontal scrollbar
    // once, and "—" in every drift cell is not the width that matters: a filled
    // column is wider than an empty one.
    await mountRunning(
      {
        activities: RUNS,
        activitiesStatus: "ready",
        snapshot: SNAPSHOT_WITH_ZONES,
        height: 900,
        width: 620
      },
      {
        getActivityDetailSummaries: RUNS.map((activity, index) => ({
          activityId: activity.activityId,
          fingerprint: "fp",
          summaryVersion: 1,
          zoneSeconds: [0, 1800, 1500, 300, 0, 0],
          decouplingPercent: index % 2 === 0 ? 12.75 : -8.5,
          computedAt: Date.now()
        })),
        syncActivityDetailSummaries: { computed: 0, remaining: 0, failed: 0, summaries: [] }
      }
    );
    await settle();
    assert.equal(
      await harness("overflowX", ".running-view"),
      0,
      "a drift column with a value in every row still fits the narrow page"
    );

    await mountRunning(
      { activities: RUNS, activitiesStatus: "ready", snapshot: SNAPSHOT_WITH_ZONES },
      {
        getActivityDetailSummaries: summarised,
        syncActivityDetailSummaries: { computed: 0, remaining: 0, failed: 0, summaries: [] }
      }
    );
    await settle();

    // The backfill is asked for, and for the runs on screen.
    const sweeps = await harness("calls", "syncActivityDetailSummaries");
    assert.ok(sweeps.length > 0, "missing summaries are asked for");
    assert.equal(
      sweeps[0].args[0].length,
      RUNS.length,
      "the sweep covers the list on screen"
    );
    assert.deepEqual(
      sweeps[0].args[2],
      { requireIntensity: true, requirePerformance: true, requireSwim: false, requireClimb: false, requireHeartRate: false },
      "and asks for the labels its rows wear and the performance curves the road and track runs need, and no swim's lengths, climbs or heart rate"
    );

    // The year the performance scale is read over is a read of its own, after
    // the screen's, and opening a run's page and coming back never reads it
    // again: keyed with the screen's runs, every page read a whole year back
    // out of SQLite, on the way in and on the way out. The year here is all
    // thirty runs; a page reads its run and the six weeks before it.
    const yearSweep = (call) =>
      call.args[2].requireIntensity === false && call.args[0].length === RUNS.length;
    assert.deepEqual(
      sweeps.find(yearSweep)?.args[2],
      { requireIntensity: false, requirePerformance: true, requireSwim: false, requireClimb: false, requireHeartRate: false },
      "the scale's year is swept for its performance curves"
    );
    assert.ok(sweeps.findIndex(yearSweep) > 0, "once the screen's own sweep has been asked for, not racing it");
    const sweptBefore = sweeps.length;
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].find((row) => row.textContent.includes(${JSON.stringify(RUNS[0].name)})).click()`,
      true
    );
    await waitFor(() => harness("exists", ".run-detail"), "a run opens");
    await harness("setProps", {
      detail: { activityId: RUNS[0].activityId, distance: RUNS[0].distance, duration: RUNS[0].duration, laps: [], hrZones: [] }
    });
    await settle();
    await harness("click", ".run-detail-back");
    await waitFor(() => harness("exists", ".running-list-panel"), "back on the list");
    await settle();
    const sweptAfter = (await harness("calls", "syncActivityDetailSummaries")).slice(sweptBefore);
    assert.ok(
      sweptAfter.some((call) => call.args[0][0] === RUNS[0].activityId && call.args[0].length < RUNS.length),
      "the page sweeps its run and the six weeks before it"
    );
    assert.equal(sweptAfter.filter(yearSweep).length, 0, "and leaves the year as it was read");

    assert.equal(
      await hasText("2 of 30 runs are split by their time in each zone"),
      true,
      "the intensity panel says which reading each run got"
    );

    // Zone time and average heart rate disagree on purpose: all 30 runs average
    // 150 bpm, which is easy, and the one summarised as mostly zone 4 must move
    // its time out of the easy band.
    const hard = await win.webContents.executeJavaScript(
      `document.querySelector(".run-intensity-row .run-intensity-seg.tone-hard") !== null`,
      true
    );
    assert.equal(hard, true, "a run scored into zone 4 shows up as hard time");
  }

  // -------------------------------------------------------------------------
  // Every block reads one window. The period filter cut at now − N days while
  // the charts bucket by calendar week, so on any day but Monday the totals
  // strip counted runs no bar held. And "a year ago" must not overlap the bars.
  // -------------------------------------------------------------------------
  {
    const periodRuns = [
      ...Array.from({ length: 40 }, (_, index) =>
        run(index, { startTime: nowSeconds - index * DAY_SECONDS })
      ),
      // One run a year and a bit back, inside "3 months" seen a year earlier.
      run(90, { startTime: nowSeconds - 400 * DAY_SECONDS }),
      // And one over two years back, which any comparison window "All" might
      // shift to would find — so hiding the aside is the rule, not the data.
      run(91, { startTime: nowSeconds - 800 * DAY_SECONDS })
    ];
    const readTotals = () =>
      win.webContents.executeJavaScript(
        `(() => {
          const strip = [...document.querySelectorAll(".running-totals .running-stat")]
            .find((stat) => stat.querySelector("span").textContent === "Distance");
          const heading = [...document.querySelectorAll(".run-block")]
            .find((block) => block.textContent.includes("Weekly volume"));
          return {
            strip: parseFloat(strip.querySelector("strong").textContent),
            chart: parseFloat(heading.querySelector("h3").textContent),
            yearAgo: heading.textContent.includes("Same span a year ago")
          };
        })()`,
        true
      );
    const pickPeriod = (label) =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".running-period button")].find((chip) => chip.textContent.trim() === ${JSON.stringify(label)}).click()`,
        true
      );

    await mountRunning({ activities: periodRuns, activitiesStatus: "ready", width: 1000 });
    await pickPeriod("4 weeks");
    await settle();
    const fourWeeks = await readTotals();
    assert.ok(
      Math.abs(fourWeeks.strip - fourWeeks.chart) < 1,
      `the totals strip and the volume chart count the same runs (${fourWeeks.strip} vs ${fourWeeks.chart})`
    );

    await pickPeriod("3 months");
    await settle();
    assert.equal((await readTotals()).yearAgo, true, "a three-month window has a year-ago twin");

    await pickPeriod("All");
    await settle();
    assert.equal(
      (await readTotals()).yearAgo,
      false,
      "a two-year chart has no 'same span a year ago' that is not half itself"
    );
  }

  // -------------------------------------------------------------------------
  // The blocks that sort runs by zone wait for the account's own zones. This
  // view remounts on every visit, and the dashboard's LTHR zones it drew from
  // in the meantime are a different population: on a heart-rate-reserve account
  // with no run under the LTHR easy ceiling, the efficiency headline read "All
  // runs" and then switched to "Easy runs" once the profile answered. The
  // performance block that replaced it waits on the same answer, for the
  // maximum and resting heart rate it is read on.
  // -------------------------------------------------------------------------
  {
    // Every fixture run averages 150 bpm: moderate on these, easy on the next.
    const lthrOnly = {
      dashboard: {
        lthrZones: [134, 145, 160, 171, 178, 218].map((hr, index) => ({ index, hr }))
      }
    };
    const reserveProfile = {
      profile: {
        hrZoneType: 2,
        thresholds: {
          maxHr: 190,
          restingHr: 52,
          zones: {
            maxHr: [],
            restingHr: [133, 154, 168, 173, 183, 404].map((bpm, index) => ({ index, bpm })),
            lthr: []
          },
          ranges: {}
        }
      },
      dashboard: null,
      cachedAt: new Date().toISOString()
    };
    const noSummaries = {
      getActivityDetailSummaries: [],
      syncActivityDetailSummaries: { computed: 0, remaining: 0, failed: 0, summaries: [] }
    };

    await mountRunning(
      { activities: RUNS, activitiesStatus: "ready", snapshot: lthrOnly },
      { ...noSummaries, getCorosProfileSnapshot: "__pending" }
    );
    assert.equal(
      await hasText("Running efficiency"),
      false,
      "no performance figure while the account's profile is on its way"
    );
    assert.equal(await hasText("Intensity mix"), false, "nor an intensity split");
    assert.equal(
      await harness("count", '[aria-label="Loading your heart rate zones"]'),
      2,
      "both zone-sorted blocks hold their place"
    );

    assert.equal(await harness("resolvePending", "getCorosProfileSnapshot", reserveProfile), true);
    await waitFor(() => hasText("Running efficiency"), "the performance block draws once the profile lands");
    assert.equal(
      await hasText("Set your maximum and resting heart rate"),
      false,
      "read on the profile's own maximum and resting heart rate"
    );
    assert.equal(await hasText("Road and track runs"), true);
    assert.equal(await hasText("Heart Rate Reserve zones."), true);

    // A profile that cannot be read settles too — onto the dashboard's zones,
    // rather than a skeleton that never resolves.
    await mountRunning(
      { activities: RUNS, activitiesStatus: "ready", snapshot: lthrOnly },
      noSummaries
    );
    await waitFor(() => hasText("Running efficiency"), "a failed profile read still draws the block");
    assert.equal(
      await hasText("Set your maximum and resting heart rate on COROS to read your running efficiency."),
      true,
      "and says what it needs rather than guessing a maximum"
    );
  }

  const errors = await harness("consoleErrors");
  assert.deepEqual(errors, [], "the page logged errors");

  // -------------------------------------------------------------------------
  // The Trail filter is a way of reading, not only a narrower list: hours and
  // height where the road reads kilometres and pace, the load ratio still over
  // every run, and no pace-per-heartbeat figure the gradient would decide.
  // -------------------------------------------------------------------------
  {
    const trailRun = (index, overrides = {}) =>
      run(100 + index, {
        activityId: `trail-${index}`,
        name: `Trail ${index}`,
        sportType: 102,
        startTime: nowSeconds - (index * 3 + 1) * DAY_SECONDS,
        duration: 5400,
        distance: 12_000,
        elevationGain: 700,
        ...overrides
      });
    const trails = Array.from({ length: 8 }, (_, index) => trailRun(index));
    const target = trails[0];

    // Flat, 300 m up a 10% climb, and back down it, run and not walked.
    const series = [];
    let t = 0;
    let d = 0;
    let alt = 300;
    const go = (meters, grade, speed) => {
      for (let s = 0; s < Math.round(meters / speed); s += 1) {
        series.push({
          elapsed: t,
          distance: d,
          altitude: alt,
          hr: grade > 0 ? 165 : 140,
          pace: 1000 / speed,
          adjustedPace: 330,
          cadence: 170
        });
        t += 1;
        d += speed;
        alt += speed * grade;
      }
    };
    go(1000, 0, 3.3);
    go(3000, 0.1, 2.2);
    go(3000, -0.1, 3.5);
    const detail = {
      activityId: target.activityId,
      name: target.name,
      sportType: 102,
      duration: series.length,
      distance: Math.round(d),
      avgHr: 152,
      elevationGain: 300,
      elevationLoss: 300,
      adjustedPace: 330,
      trainingLoad: 120,
      laps: [],
      hrZones: [],
      series
    };

    const pressedIn = (scope) =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(${JSON.stringify(`${scope} button[aria-checked=true]`)})].map((chip) => chip.textContent.trim())`,
        true
      );
    const pickSurface = (label) =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".running-controls .option-group button")].find((chip) => chip.textContent.trim() === ${JSON.stringify(label)}).click()`,
        true
      );
    const listHeads = () =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".running-list-panel thead th")].map((th) => th.textContent.trim())`,
        true
      );
    const volumeHeading = () =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".run-block")].find((block) => block.textContent.includes("Weekly volume")).querySelector("h3").textContent`,
        true
      );

    await mountRunning({ activities: [...RUNS, ...trails], activitiesStatus: "ready", width: 1000, detail });
    assert.deepEqual(await pressedIn(".sport-volume-aside"), ["Distance"], "the road reads its week in kilometres");
    assert.equal(await hasText("VO₂max"), true);

    await pickSurface("Trail");
    await settle();
    for (const label of ["Climb this week", "Climb per hour · 12 weeks", "Load ratio · all runs"]) {
      assert.equal(await hasText(label), true, `the trail hero states ${label}`);
    }
    assert.equal(await hasText("VO₂max"), false, "VO₂max and threshold pace are the road's");
    assert.equal(await hasText("Threshold"), false);
    assert.equal(await hasText("Running efficiency"), false, "on a trail the ground decides the pace");
    assert.equal(await hasText("Avg pace"), false, "an average pace over gradients says how hilly, not how run");
    assert.deepEqual(await pressedIn(".sport-volume-aside"), ["Time"], "a trail week opens in hours");
    assert.match(await volumeHeading(), /^\d+ h/, "and the heading counts them");
    const heads = await listHeads();
    assert.ok(heads.includes("Climb/h") && heads.includes("Climb"), `the list reads the height: ${heads}`);
    assert.ok(!heads.includes("EF") && !heads.includes("Drift"), `and drops pace-per-beat: ${heads}`);
    assert.equal(await harness("count", ".running-list-panel tbody tr"), trails.length);

    await pickSurface("All");
    await settle();
    assert.deepEqual(await pressedIn(".sport-volume-aside"), ["Distance"], "leaving Trail gives the road's measure back");
    assert.equal(await hasText("VO₂max"), true);
    assert.ok((await listHeads()).includes("Drift"));

    await pickSurface("Trail");
    await settle();
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".running-list-panel tbody tr")].find((row) => row.textContent.includes(${JSON.stringify(target.name)})).click()`,
      true
    );
    await waitFor(() => harness("exists", ".activity-chart-chips"), "the trail run's chart draws");
    await settle();
    assert.equal(await harness("exists", ".run-detail.is-trail"), true);
    const chips = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll(".activity-chart-chips button")].map((b) => b.textContent.trim())`,
      true
    );
    assert.ok(chips.includes("Climbing rate"), `a trail run's chart reads the climbing rate: ${chips}`);
    assert.ok(chips.includes("Effort pace") && chips.includes("Pace"), `and pace, as a run: ${chips}`);
    assert.ok(!chips.includes("Speed"), `never a km/h: ${chips}`);
    for (const label of ["Terrain", "Descending", "Highest point", "Climbing rate", "1 ascent · 1 descent"]) {
      assert.equal(await hasText(label), true, `the trail page states ${label}`);
    }
    assert.equal(await harness("count", ".terrain-leg-dir"), 2);
    assert.equal(await hasText("Decoupling"), false, "the halves of a hill run differ by their gradient");

    // Mounted afresh at each width, as the hike page's check is: a hidden
    // window fires no resize observer, so a chart laid out at 1000px keeps
    // that width through a narrowing and reads as overflow that is not there.
    for (const width of [1000, 620]) {
      await mountRunning({
        activities: [...RUNS, ...trails],
        activitiesStatus: "ready",
        width,
        openRequest: { view: "running", activityId: target.activityId },
        detail,
        detailRequest: { activityId: target.activityId, status: "ready" }
      });
      await waitFor(() => harness("exists", ".terrain-leg-dir"), "the trail page draws its climbs");
      const overflow = await harness("overflowX", ".running-view");
      assert.equal(overflow, 0, `the trail page scrolls sideways by ${overflow}px in a ${width}px column`);
    }
  }

  // -------------------------------------------------------------------------
  // Two runs side by side: Compare on a run's page, and the page it opens.
  // -------------------------------------------------------------------------
  {
    /** 10 min easy, `reps` × `meters` with 2 min between, 10 min easy, and its samples. */
    const intervals = (activity, { reps = 6, meters = 1000, pace = 240, hr = 168, celsius = 24 } = {}) => {
      const laps = [];
      const series = [];
      let elapsed = 0;
      let distance = 0;
      const lap = (phase, seconds, lapPace, lapHr) => {
        laps.push({
          index: laps.length + 1,
          phase,
          duration: seconds,
          distance: (seconds / lapPace) * 1000,
          pace: lapPace,
          avgHr: lapHr
        });
        for (let second = 0; second < seconds; second += 2) {
          series.push({ elapsed: elapsed + second, distance: distance + (second / lapPace) * 1000, pace: lapPace, hr: lapHr });
        }
        elapsed += seconds;
        distance += (seconds / lapPace) * 1000;
      };
      lap("warmup", 600, 360, 130);
      for (let rep = 0; rep < reps; rep += 1) {
        lap("work", (pace * meters) / 1000, pace, hr);
        if (rep < reps - 1) lap("recovery", 120, 420, 140);
      }
      lap("cooldown", 600, 360, 135);
      return {
        activityId: activity.activityId,
        distance,
        duration: elapsed,
        avgHr: 150,
        laps,
        series,
        weather: { temperatureC: celsius },
        hrZones: [120, 140, 155, 165, 175].map((low, index) => ({ index, low, high: low + 15, seconds: 300 + index }))
      };
    };
    const [target, last, older] = [RUNS[0], RUNS[1], RUNS[2]];
    const own = intervals(target, { pace: 235, hr: 166, celsius: 30 });
    const lastDetail = intervals(last, { reps: 5, pace: 242, hr: 171, celsius: 22 });
    const olderDetail = intervals(older, { reps: 10, meters: 400, pace: 215 });
    const reps = (count, meters, paceBucket = 5) => ({
      version: 1,
      seconds: 3600,
      hr: [0, 3000, 0, 0, 600, 0],
      reps: Array.from({ length: count }, (_, at) => ({ seconds: meters * 0.24 + at * 3, meters, hrBucket: 4, paceBucket }))
    });
    const summary = (activity, intensity) => ({
      activityId: activity.activityId,
      fingerprint: "fp",
      summaryVersion: 1,
      intensityVersion: 1,
      intensity,
      computedAt: Date.now()
    });
    const open = (details, options = {}) =>
      mountRunning2(
        {
          activities: RUNS,
          activitiesStatus: "ready",
          openRequest: { view: "running", activityId: target.activityId },
          detail: own,
          detailRequest: { activityId: target.activityId, status: "ready" },
          railReselect: 0,
          ...options
        },
        {
          getActivityDetailSummaries: [summary(older, reps(10, 400)), summary(last, reps(5, 1000)), summary(RUNS[4], reps(6, 1000)), summary(RUNS[6], reps(3, 2000, 3))],
          syncActivityDetailSummaries: { computed: 0, remaining: 0, failed: 0, summaries: [] },
          __byArg: { getTrainingHubActivityDetail: details }
        }
      );
    async function mountRunning2(options, script) {
      await harness("mount", "RunningView", options, script);
      await waitFor(() => harness("appStylesReady"), "the app stylesheet loads");
      await waitFor(() => harness("exists", ".run-detail .activity-compare"), "the run offers Compare");
      await harness("setProps", { openRequest: null });
      await settle();
    }
    const pick = async (activity) => {
      await harness("click", ".activity-compare");
      await waitFor(() => harness("exists", ".compare-picker"), "the picker opens");
      await win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".compare-choices:not(.is-suggested) .compare-choice")].find((row) => row.querySelector("strong").textContent === ${JSON.stringify(activity.name)}).click()`,
        true
      );
      await waitFor(() => harness("exists", ".run-compare"), "the comparison opens");
      await settle();
    };
    const texts = (selector) =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent.trim())`,
        true
      );

    // The picker: what is most like this run first, with why; search; Escape.
    await open({ [JSON.stringify(last.activityId)]: "__pending" });
    await harness("click", ".activity-compare");
    await waitFor(() => harness("exists", ".compare-picker"), "the picker opens");
    assert.deepEqual(await texts(".is-suggested strong"), [RUNS[4].name, last.name, RUNS[6].name]);
    assert.deepEqual(await texts(".is-suggested em"), ["Same session", "Same rep size", "Same kind of run"]);
    assert.equal(
      (await texts(".compare-choices:not(.is-suggested) strong")).includes(target.name),
      false,
      "a run is not offered itself"
    );
    await harness("setValue", ".compare-search input", "run 29");
    await settle();
    assert.deepEqual(await texts(".compare-choice strong"), ["Run 29"], "search reads the whole list");
    const when = await win.webContents.executeJavaScript(
      `document.querySelector(".compare-choice-when").firstChild.textContent`,
      true
    );
    await harness("setValue", ".compare-search input", when);
    await settle();
    assert.ok((await texts(".compare-choice strong")).includes("Run 29"), `and the dates as the rows write them (${when})`);
    await harness("setValue", ".compare-search input", "nothing like this");
    await settle();
    assert.equal(await hasText("No run matches this search"), true);
    await harness("keyDown", ".compare-search input", "Escape");
    await settle();
    assert.equal(await harness("exists", ".compare-picker"), false, "Escape closes the picker");
    assert.equal(await harness("exists", ".run-detail"), true, "and leaves the run open");
    assert.equal(await harness("callCount", "getTrainingHubActivityDetail"), 0, "the picker asks COROS for nothing");

    // Loading: both runs named, no figure stated.
    await pick(last);
    assert.equal(await harness("count", ".compare-run"), 2);
    assert.equal(await harness("exists", ".run-detail-skeleton"), true, "the second run is on its way");
    assert.equal(await harness("exists", ".compare-facts"), false, "no figures before it arrives");
    assert.equal(await hasText("did not load"), false);

    // Changed while the first is still out: the late reply is not this run's.
    await harness("setScript", {
      __byArg: {
        getTrainingHubActivityDetail: {
          [JSON.stringify(last.activityId)]: "__pending",
          [JSON.stringify(older.activityId)]: olderDetail
        }
      }
    });
    await pick(older);
    await waitFor(() => harness("exists", ".compare-facts"), "the newly chosen run's figures");
    assert.equal(await hasText("so they are not paired"), true, "1000 m against 400 m is not paired");
    assert.equal(await harness("exists", ".compare-reps"), false);
    assert.equal(await harness("resolvePending", "getTrainingHubActivityDetail", lastDetail), true);
    await settle();
    assert.equal(await hasText("so they are not paired"), true, "a late reply for the run before is dropped");
    assert.deepEqual(await texts(".compare-run h2"), [target.name, older.name]);

    // The rail's Running goes to the list, and the comparison does not come back with the run.
    await harness("setProps", { railReselect: 1 });
    await waitFor(() => harness("exists", ".running-list-panel"), "the rail goes to the list");
    await harness("setProps", { openRequest: { view: "running", activityId: target.activityId } });
    await waitFor(() => harness("exists", ".run-detail"), "the run opens again on its own page");
    assert.equal(await harness("exists", ".run-compare"), false);

    // Failed, then tried again.
    await open({ [JSON.stringify(last.activityId)]: { __reject: "COROS did not answer" } });
    await pick(last);
    await waitFor(() => hasText("The other run did not load"), "the failure is said");
    assert.equal(await harness("exists", ".compare-facts"), false);
    await harness("setScript", {
      __byArg: { getTrainingHubActivityDetail: { [JSON.stringify(last.activityId)]: lastDetail } }
    });
    assert.equal(await harness("clickText", "button", "Try again"), true);
    await waitFor(() => harness("exists", ".compare-reps"), "the second run arrives");

    // Six reps against five.
    const repRows = () =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".compare-reps tbody tr")].map((row) => [...row.cells].map((cell) => cell.textContent))`,
        true
      );
    let read = await repRows();
    assert.equal(read.length, 7, "six reps and their average");
    assert.deepEqual(read[0], ["1", "3:55", "4:02", "−7 s"]);
    assert.deepEqual(read[5].slice(2), ["—", "—"], "the sixth rep has no partner");
    assert.deepEqual(read[6].slice(1), ["3:55", "4:02", "−7 s"], "what the paired reps come to");
    assert.equal(await harness("count", ".compare-rep"), 6, "a place for each rep");
    assert.equal(await harness("count", ".compare-rep .compare-dot"), 11, "and one mark at the spare one");
    assert.equal(await harness("count", ".compare-rep-line"), 2);
    assert.equal(await harness("exists", ".compare-rep-area.is-a"), true, "the area is the faster run's");
    assert.equal(await harness("exists", ".compare-rep-area.is-b"), false);
    assert.equal(await hasText("was faster in 5 of 5 reps"), true);
    // The figures follow the pointer, and say a rep of one run alone as what it is.
    const readout = async () => (await texts(".compare-rep-readout > *")).join(" ");
    assert.match(await readout(), /^Rep \d 3:55 4:02 −7 s$/);
    const point = (type, selector, at) =>
      win.webContents.executeJavaScript(
        `document.querySelectorAll(${JSON.stringify(selector)})[${at}].dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { bubbles: true }))`,
        true
      );
    const atRest = await readout();
    await point("pointerover", ".compare-rep", 5);
    await settle();
    assert.equal(await readout(), "Rep 6 3:55 — —");
    await point("pointerout", ".compare-rep-plot", 0);
    await settle();
    assert.equal(await readout(), atRest, "and go back when it leaves");
    assert.equal(await harness("clickText", ".compare-reps .option-group button", "Avg HR"), true);
    await settle();
    read = await repRows();
    assert.deepEqual(read[0], ["1", "166", "171", "−5"]);
    assert.equal(await harness("exists", ".compare-rep-area.is-a"), true, "and in heart rate the lower one's");
    assert.equal(await harness("exists", ".compare-rep-area.is-b"), false);
    assert.equal(await hasText("in 5 of 5 reps"), true);
    assert.equal(
      await win.webContents.executeJavaScript(
        `Boolean(document.querySelector(".compare-facts").compareDocumentPosition(document.querySelector(".compare-reps")) & Node.DOCUMENT_POSITION_FOLLOWING)`,
        true
      ),
      true,
      "the whole run's figures come first"
    );
    const summaryLines = await texts(".compare-summary p");
    assert.equal(summaryLines.length, 2);
    assert.match(summaryLines[0], /3:55 \/km, 7 s\/km faster than/);
    assert.match(summaryLines[1], /166 bpm, 5 bpm lower than/);
    assert.equal(await hasText("It was 30°C on"), true, "eight degrees apart is said beside the heart rate");
    assert.equal(await hasText("The averages count the 5 reps"), true);
    assert.equal(await harness("count", ".compare-chart .recharts-line-curve"), 2, "a line for each run");
    assert.equal(await hasText("drawn over the same rep"), true, "a repeat session opens lined up by rep");
    assert.equal(await harness("count", ".compare-zones li"), 5);
    assert.equal(await harness("count", ".compare-zone-bar"), 2, "a zone bar for each run");

    // The figures face each other, and a bar leans toward the better.
    assert.equal(await harness("count", ".compare-ledger-group"), 2);
    assert.equal(await harness("exists", '[data-fact="temperature"] .compare-lean .is-b'), true, "the cooler run");
    const apart = (await texts(".compare-ledger-group em")).filter((said) => /^[+−]/.test(said));
    assert.equal(await harness("count", ".compare-lean i"), apart.length, "a bar for each difference stated, and no other");

    // Every channel is a press away, one at a time.
    const channelChips = ".compare-chart .option-chips button";
    assert.ok((await harness("count", channelChips)) >= 2);
    assert.equal(await harness("clickText", channelChips, "Heart rate"), true);
    await settle();
    assert.deepEqual(await texts(`${channelChips}[aria-pressed="true"]`), ["Heart rate"]);
    assert.equal(await harness("count", ".compare-chart .recharts-line-curve"), 2);

    // Asking Mentor sends both.
    await harness("click", ".activity-ask-coach");
    const asked = (await harness("calls", "prop:onAskCoach"))[0].args[0];
    assert.deepEqual(asked.scheduleRefs.map((ref) => ref.activityId), [target.activityId, last.activityId]);

    // Back is the run's page, by the button and by the mouse.
    await harness("click", ".run-detail-back");
    await settle();
    assert.equal(await harness("exists", ".run-compare"), false);
    assert.equal(await harness("exists", ".run-detail"), true, "Back from the comparison is the run");
    await pick(last);
    await win.webContents.executeJavaScript(
      `window.dispatchEvent(new MouseEvent("mouseup", { button: 3, bubbles: true, cancelable: true }))`,
      true
    );
    await settle();
    assert.equal(await harness("exists", ".run-detail"), true, "so is the mouse's back button");

    for (const width of [1000, 620]) {
      await open({ [JSON.stringify(last.activityId)]: lastDetail }, { width, height: 900 });
      await pick(last);
      await waitFor(() => harness("exists", ".compare-chart"), "the comparison draws");
      assert.equal(await harness("overflowX", ".running-view"), 0, `the comparison scrolls sideways in a ${width}px column`);
    }

    // The page's buttons are icons that open out into their names. One that has
    // opened stays so along the row, or the next would slide from under the pointer.
    await open({ [JSON.stringify(last.activityId)]: lastDetail });
    await waitFor(() => harness("exists", ".run-detail .activity-compare"), "the run's buttons");
    const widths = () =>
      win.webContents.executeJavaScript(
        `[...document.querySelectorAll(".run-detail-header-bar > button")].map((button) => Math.round(button.getBoundingClientRect().width))`,
        true
      );
    const move = async (type, selector) => {
      await win.webContents.executeJavaScript(
        `document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { bubbles: true, relatedTarget: document.body }))`,
        true
      );
      await new Promise((resolve) => setTimeout(resolve, 260));
    };
    const shut = await widths();
    assert.deepEqual(shut, [32, 32, 32, 32], "round, all four");
    await move("pointerover", ".activity-ask-coach");
    let wide = await widths();
    assert.ok(wide[1] > 80 && wide[2] === 32, `only the pointed one opens (${wide})`);
    await move("pointerover", ".activity-compare");
    wide = await widths();
    assert.ok(wide[1] > 80 && wide[2] > 60, `and stays open beside the next (${wide})`);
    await move("pointerout", ".run-detail-header-bar");
    assert.deepEqual(await widths(), shut, "until the pointer leaves the row");
    // The picker covers the row, and no leave is told of: reaching it shuts the button.
    await move("pointerover", ".activity-compare");
    await harness("click", ".activity-compare");
    await settle();
    await move("pointerover", ".compare-picker");
    assert.deepEqual(await widths(), shut, "a dialog over the row leaves no button open");
    await harness("keyDown", ".compare-search input", "Escape");
    await settle();
    assert.equal(await harness("text", ".activity-compare"), "Compare", "a shut button still has its name");

    // Nothing to compare with, nothing offered.
    await harness("mount", "RunningView", {
      activities: [target],
      activitiesStatus: "ready",
      openRequest: { view: "running", activityId: target.activityId },
      detail: own,
      detailRequest: { activityId: target.activityId, status: "ready" }
    });
    await waitFor(() => harness("exists", ".run-detail .activity-share"), "the only run opens");
    assert.equal(await harness("exists", ".activity-compare"), false, "one run has nothing to be compared with");
  }

  console.log("running renderer tests passed");
}

main().then(
  () => app.exit(0),
  (error) => {
    console.error(error);
    app.exit(1);
  }
);
