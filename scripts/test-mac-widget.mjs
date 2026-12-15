// The macOS widget's app side (electron/macWidget.ts), on a fake app bundle and
// home in a temporary folder. Run: npm run test:mac-widget
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const moduleUrl =
  pathToFileURL(path.resolve("dist-electron/macWidget.js")).href + "?cacheBust=" + Date.now();
const { createMacWidget, MAC_WIDGET_BUNDLE_ID, MAC_WIDGET_SNAPSHOT_DIR, MAC_WIDGET_SNAPSHOT_FILE } = await import(moduleUrl);

const ON_DESKTOP = { ok: true, text: "widgets=1 [HeraclesComingUp:systemSmall]" };

function snapshot(overrides = {}) {
  return {
    version: 1,
    locale: "en-US",
    labels: { comingUp: "Coming up" },
    signedIn: true,
    sportColors: { run: "#2fbe91" },
    comingUp: [],
    ...overrides
  };
}

// A fake heracles-widget.node: `answer` is what currentConfigurations resolves
// to (a promise that never settles when it is "never"), `loadError` what dlopen
// throws.
function fixture({
  withWidget = true,
  withContainer = true,
  answer = ON_DESKTOP,
  loadError,
  platform = "darwin",
  preview = false
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mac-widget-"));
  const contents = path.join(root, "Heracles Records.app", "Contents");
  fs.mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  if (withWidget) {
    fs.mkdirSync(path.join(contents, "PlugIns", "HeraclesWidget.appex"), { recursive: true });
  }
  const home = path.join(root, "home");
  const container = path.join(home, "Library", "Containers", MAC_WIDGET_BUNDLE_ID);
  const addWidget = () => fs.mkdirSync(path.join(container, "Data"), { recursive: true });
  if (withContainer) addWidget();
  const data = path.join(home, "Library", "Application Support", "heracles-records", MAC_WIDGET_SNAPSHOT_DIR);
  const logPath = path.join(root, "widget.log");
  const previewPath = preview ? path.join(root, "widget-preview.json") : undefined;
  const loads = [];
  const calls = { reloads: 0, configurations: 0 };
  let clock = 1_000_000;
  const widget = createMacWidget({
    platform,
    exePath: path.join(contents, "MacOS", "Heracles Records"),
    homeDir: home,
    snapshotDir: data,
    logPath,
    previewPath,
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
  const file = path.join(data, MAC_WIDGET_SNAPSHOT_FILE);
  return {
    widget,
    contents,
    container,
    addWidget,
    data,
    loads,
    calls,
    read: () => JSON.parse(fs.readFileSync(file, "utf8")),
    readPreview: () => (previewPath && fs.existsSync(previewPath) ? JSON.parse(fs.readFileSync(previewPath, "utf8")) : undefined),
    exists: () => fs.existsSync(file),
    advance: (ms) => (clock += ms),
    log: () => (fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : ""),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true })
  };
}

// Off macOS nothing happens at all.
{
  const f = fixture({ platform: "linux" });
  assert.equal(await f.widget.publish(snapshot()), "not-mac");
  assert.equal(f.exists(), false);
  f.cleanup();
}

// An app without the widget — every ordinary build — writes and logs nothing.
{
  const f = fixture({ withWidget: false });
  assert.equal(await f.widget.publish(snapshot()), "no-widget");
  assert.equal(f.log(), "");
  assert.deepEqual(f.loads, []);
  f.cleanup();
}

// A development build without the widget still writes each snapshot for the preview,
// stamped, and nothing that is not one.
{
  const f = fixture({ withWidget: false, preview: true });
  assert.equal(await f.widget.publish(null), "no-widget");
  assert.equal(f.readPreview(), undefined);
  assert.equal(await f.widget.publish(snapshot()), "no-widget");
  assert.deepEqual(f.readPreview(), { ...snapshot(), updatedAt: 1_000_000 });
  assert.equal(f.exists(), false);
  assert.deepEqual(f.loads, []);
  f.cleanup();
}

// Anything that is not a snapshot of this version is refused, unwritten.
{
  const f = fixture();
  for (const value of [null, [], "text", snapshot({ version: 2 }), snapshot({ labels: undefined }), snapshot({ comingUp: {} })]) {
    assert.equal(await f.widget.publish(value), "invalid");
  }
  assert.equal(await f.widget.publish(snapshot({ labels: { big: "x".repeat(400_000) } })), "invalid");
  assert.equal(f.exists(), false);
  assert.match(f.log(), /publish: not a widget snapshot/);
  f.cleanup();
}

// Before the widget was ever added there is no container, and the app does not
// make one: it says so in the log and stops. Once it exists, the same snapshot
// is written — it was never written before.
{
  const f = fixture({ withContainer: false });
  assert.equal(await f.widget.publish(snapshot()), "no-container");
  assert.match(f.log(), /no container at .*app\.heraclesrecords\.widget/);
  assert.equal(fs.existsSync(f.container), false);
  assert.equal(f.exists(), false);
  assert.deepEqual(f.loads, []);
  f.addWidget();
  assert.equal(await f.widget.publish(snapshot()), "published");
  f.cleanup();
}

// With a container: the snapshot lands in the app's own folder, stamped, and
// nothing in the container, which macOS closes to the app; WidgetKit is asked to redraw through the addon in
// Contents/Resources, loaded once into this process.
{
  const f = fixture();
  assert.equal(await f.widget.publish(snapshot()), "published");
  assert.deepEqual(f.read(), { ...snapshot(), updatedAt: 1_000_000 });
  assert.deepEqual(fs.readdirSync(f.data), [MAC_WIDGET_SNAPSHOT_FILE]);
  assert.deepEqual(fs.readdirSync(path.join(f.container, "Data")), []);
  assert.deepEqual(f.loads, [path.join(f.contents, "Resources", "heracles-widget.node")]);
  assert.deepEqual(f.calls, { reloads: 1, configurations: 1 });
  assert.match(f.log(), /publish: wrote \d+ bytes; reload ok: widgets=1 \[HeraclesComingUp:systemSmall\]/);

  // The same snapshot again is neither written nor redrawn; a changed one is.
  f.advance(5_000);
  assert.equal(await f.widget.publish(snapshot()), "unchanged");
  assert.equal(f.read().updatedAt, 1_000_000);
  assert.deepEqual(f.calls, { reloads: 1, configurations: 1 });
  assert.equal(await f.widget.publish(snapshot({ signedIn: false })), "published");
  assert.equal(f.read().updatedAt, 1_005_000);
  assert.equal(f.read().signedIn, false);
  assert.deepEqual(f.calls, { reloads: 2, configurations: 2 });
  assert.equal(f.loads.length, 1);
  f.cleanup();
}

// A container macOS has closed to the app (its owner recorded as the widget alone), with
// the snapshot 1.6.4 left inside: publishing goes on, and leaves it to the widget.
if (process.getuid?.() !== 0) {
  const f = fixture();
  const inside = path.join(f.container, "Data");
  fs.writeFileSync(path.join(inside, MAC_WIDGET_SNAPSHOT_FILE), "{}");
  fs.chmodSync(inside, 0o000);
  assert.equal(await f.widget.publish(snapshot()), "published");
  assert.deepEqual(f.read(), { ...snapshot(), updatedAt: 1_000_000 });
  fs.chmodSync(inside, 0o700);
  assert.deepEqual(fs.readdirSync(inside), [MAC_WIDGET_SNAPSHOT_FILE]);
  f.cleanup();
}

// WidgetKit refusing the request (the answer a helper process got), never
// answering, or the addon not loading: each is logged, and the snapshot still
// counts as published.
{
  const f = fixture({ answer: { ok: false, text: 'error=Error Domain=ChronoCoreErrorDomain Code=27 "(null)"' } });
  assert.equal(await f.widget.publish(snapshot()), "published");
  assert.match(f.log(), /reload refused: error=.*ChronoCoreErrorDomain Code=27/);
  f.cleanup();
}
{
  const f = fixture({ answer: "never" });
  assert.equal(await f.widget.publish(snapshot()), "published");
  assert.match(f.log(), /reload refused: no answer from WidgetKit/);
  f.cleanup();
}
{
  const f = fixture({ loadError: Object.assign(new Error("dlopen failed"), { code: "ERR_DLOPEN_FAILED" }) });
  assert.equal(await f.widget.publish(snapshot()), "published");
  assert.match(f.log(), /reload failed: ERR_DLOPEN_FAILED dlopen failed/);
  assert.equal(f.calls.reloads, 0);
  f.cleanup();
}

// A refused write is logged with its code; the next publish of the same snapshot
// tries again.
if (process.getuid?.() !== 0) {
  const f = fixture();
  fs.mkdirSync(f.data, { recursive: true });
  fs.chmodSync(f.data, 0o500);
  assert.equal(await f.widget.publish(snapshot()), "write-failed");
  assert.match(f.log(), /publish: write failed: EACCES/);
  assert.deepEqual(f.calls, { reloads: 0, configurations: 0 });
  fs.chmodSync(f.data, 0o700);
  assert.equal(await f.widget.publish(snapshot()), "published");
  f.cleanup();
}

// The folder is spelled three times, and a widget that may not read it shows no
// data and says nothing: where main writes, what the extension is let read, and
// where it looks.
{
  const { name } = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const folder = `Library/Application Support/${name}/${MAC_WIDGET_SNAPSHOT_DIR}/`;
  const entitlements = fs.readFileSync("native/macos-widget/widget.entitlements", "utf8");
  assert.match(entitlements, /temporary-exception\.files\.home-relative-path\.read-only/);
  assert.ok(entitlements.includes(`<string>/${folder}</string>`));
  const swift = fs.readFileSync("native/macos-widget/Widget/Snapshot.swift", "utf8");
  assert.ok(swift.includes(`static let path = "${folder}${MAC_WIDGET_SNAPSHOT_FILE}"`));
}

console.log("mac widget tests passed");
