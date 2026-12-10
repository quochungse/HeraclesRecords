// The macOS widget probe's app side (electron/macWidget.ts), on a fake app
// bundle and home in a temporary folder. Run: npm run test:mac-widget
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const moduleUrl =
  pathToFileURL(path.resolve("dist-electron/macWidget.js")).href + "?cacheBust=" + Date.now();
const { createMacWidgetProbe, MAC_WIDGET_BUNDLE_ID } = await import(moduleUrl);

const ON_DESKTOP = { ok: true, text: "widgets=1 [HeraclesProbe:systemSmall]" };

// A fake heracles-widget.node: `answer` is what currentConfigurations resolves
// to (a promise that never settles when it is "never"), `loadError` what dlopen
// throws.
function fixture({ withWidget = true, withContainer = true, answer = ON_DESKTOP, loadError } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mac-widget-"));
  const contents = path.join(root, "Heracles Records.app", "Contents");
  fs.mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  if (withWidget) {
    fs.mkdirSync(path.join(contents, "PlugIns", "HeraclesWidget.appex"), { recursive: true });
  }
  const home = path.join(root, "home");
  const data = path.join(home, "Library", "Containers", MAC_WIDGET_BUNDLE_ID, "Data");
  if (withContainer) fs.mkdirSync(data, { recursive: true });
  const logPath = path.join(root, "widget-probe.log");
  const loads = [];
  const calls = { reloads: 0, configurations: 0 };
  let clock = 1_000_000;
  const probe = createMacWidgetProbe({
    platform: "darwin",
    exePath: path.join(contents, "MacOS", "Heracles Records"),
    homeDir: home,
    logPath,
    version: "9.9.9",
    now: () => clock,
    widgetKitTimeoutMs: 20,
    loadWidgetCenter: (file) => {
      loads.push(file);
      if (loadError) throw loadError;
      return {
        reloadAllTimelines: () => {
          calls.reloads += 1;
        },
        currentConfigurations: () => {
          calls.configurations += 1;
          return answer === "never" ? new Promise(() => {}) : Promise.resolve(answer);
        }
      };
    }
  });
  return {
    probe,
    contents,
    data,
    loads,
    calls,
    advance: (ms) => (clock += ms),
    log: () => (fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : ""),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true })
  };
}

// Off macOS nothing happens at all.
{
  const f = fixture();
  const probe = createMacWidgetProbe({
    platform: "linux",
    exePath: path.join(f.contents, "MacOS", "Heracles Records"),
    homeDir: path.dirname(f.data),
    logPath: path.join(f.contents, "log"),
    version: "9.9.9"
  });
  assert.equal(await probe.publish("launch"), "not-mac");
  f.cleanup();
}

// An app without the widget — every ordinary build — writes and logs nothing.
{
  const f = fixture({ withWidget: false });
  assert.equal(await f.probe.publish("launch"), "no-widget");
  assert.equal(f.log(), "");
  assert.deepEqual(f.loads, []);
  f.cleanup();
}

// Before the widget has ever run there is no container, and the probe does not
// make one: it says so in the log and stops.
{
  const f = fixture({ withContainer: false });
  assert.equal(await f.probe.publish("launch"), "no-container");
  assert.match(f.log(), /launch: no container at .*app\.heraclesrecords\.widget/);
  assert.equal(fs.existsSync(path.dirname(f.data)), false);
  assert.deepEqual(f.loads, []);
  f.cleanup();
}

// With a container: the snapshot lands where the sandboxed widget reads it, the
// heartbeat and WidgetKit's answer are logged, and the addon is the one in
// Contents/Resources, loaded once into this process.
{
  const f = fixture();
  fs.writeFileSync(path.join(f.data, "widget-heartbeat.json"), '{"ranAt":1}');
  assert.equal(await f.probe.publish("launch"), "published");
  const snapshot = JSON.parse(fs.readFileSync(path.join(f.data, "heracles-widget.json"), "utf8"));
  assert.deepEqual(snapshot, {
    updatedAt: 1_000_000,
    headline: "Write #1",
    detail: "v9.9.9 · launch"
  });
  assert.equal(fs.existsSync(path.join(f.data, "heracles-widget.json.tmp")), false);
  assert.deepEqual(f.loads, [path.join(f.contents, "Resources", "heracles-widget.node")]);
  assert.deepEqual(f.calls, { reloads: 1, configurations: 1 });
  const log = f.log();
  assert.match(log, /launch: wrote Write #1/);
  assert.match(log, /launch: widget heartbeat \{"ranAt":1\}/);
  assert.match(log, /launch: reload ok: widgets=1 \[HeraclesProbe:systemSmall\]/);

  // Focus right after is skipped; focus later writes the next snapshot.
  f.advance(2_000);
  assert.equal(await f.probe.publish("focus"), "throttled");
  f.advance(10_000);
  assert.equal(await f.probe.publish("focus"), "published");
  const next = JSON.parse(fs.readFileSync(path.join(f.data, "heracles-widget.json"), "utf8"));
  assert.equal(next.headline, "Write #2");
  assert.equal(next.detail, "v9.9.9 · focus");
  assert.deepEqual(f.calls, { reloads: 2, configurations: 2 });
  assert.equal(f.loads.length, 1);
  f.cleanup();
}

// WidgetKit refusing the request (the answer a helper process got), never
// answering, or the addon not loading: each is logged, and the snapshot still
// counts as published.
{
  const f = fixture({ answer: { ok: false, text: 'error=Error Domain=ChronoCoreErrorDomain Code=27 "(null)"' } });
  assert.equal(await f.probe.publish("launch"), "published");
  assert.match(f.log(), /launch: reload refused: error=.*ChronoCoreErrorDomain Code=27/);
  f.cleanup();
}
{
  const f = fixture({ answer: "never" });
  assert.equal(await f.probe.publish("launch"), "published");
  assert.match(f.log(), /launch: reload refused: no answer from WidgetKit/);
  f.cleanup();
}
{
  const f = fixture({ loadError: Object.assign(new Error("dlopen failed"), { code: "ERR_DLOPEN_FAILED" }) });
  assert.equal(await f.probe.publish("launch"), "published");
  assert.match(f.log(), /launch: reload failed: ERR_DLOPEN_FAILED dlopen failed/);
  assert.equal(f.calls.reloads, 0);
  f.cleanup();
}

// A refused write (macOS denying access to another app's data) is logged with
// its code, and WidgetKit is still asked what it says.
if (process.getuid?.() !== 0) {
  const f = fixture();
  fs.chmodSync(f.data, 0o500);
  assert.equal(await f.probe.publish("launch"), "write-failed");
  assert.match(f.log(), /launch: write failed: EACCES/);
  assert.match(f.log(), /launch: no widget heartbeat: ENOENT/);
  assert.deepEqual(f.calls, { reloads: 1, configurations: 1 });
  fs.chmodSync(f.data, 0o700);
  f.cleanup();
}

console.log("mac widget probe tests passed");
