// The macOS widget's app side: writes the snapshot the renderer built
// (macWidgetSnapshot.ts) into a folder of the app's own that the widget may read,
// and asks WidgetKit to redraw it. Does nothing unless the app carries the widget
// (scripts/build-mac-widget.sh). Notes in native/macos-widget/CLAUDE.md.
import fs from "node:fs";
import path from "node:path";
import {
  MAC_WIDGET_MAX_BYTES,
  MAC_WIDGET_SNAPSHOT_VERSION,
  type MacWidgetPublishResult,
  type MacWidgetSnapshot,
  type MacWidgetSnapshotFile
} from "./macWidgetSnapshot";

export const MAC_WIDGET_BUNDLE_ID = "app.heraclesrecords.widget";
export const MAC_WIDGET_SNAPSHOT_FILE = "heracles-widget.json";
/**
 * The folder of userData the snapshot is in: the one folder outside its sandbox the widget may
 * read (widget.entitlements, Snapshot.swift), so it keeps this name in all three.
 */
export const MAC_WIDGET_SNAPSHOT_DIR = "widget";
/** Contents/Resources/heracles-widget.node: WidgetCenter, which is Swift-only. */
const WIDGET_CENTER_ADDON = "heracles-widget.node";
const WIDGETKIT_TIMEOUT_MS = 5_000;
/** The log is kept to about this, the older half moved aside. */
const MAX_LOG_BYTES = 128 * 1024;

/** What WidgetKit says about the app's widgets: on the desktop, or why not. */
export interface WidgetCenterAnswer {
  ok: boolean;
  text: string;
}

/**
 * heracles-widget.node. It must run in this process: chronod takes a reload
 * only from the process whose executable is the bundle's own.
 */
export interface WidgetCenterAddon {
  reloadAllTimelines(): void;
  currentConfigurations(): Promise<WidgetCenterAnswer>;
}

export interface MacWidgetDeps {
  platform: NodeJS.Platform;
  /** `app.getPath("exe")`: …/Heracles Records.app/Contents/MacOS/Heracles Records */
  exePath: string;
  homeDir: string;
  /** `<userData>/widget` (MAC_WIDGET_SNAPSHOT_DIR). */
  snapshotDir: string;
  /** `<userData>/widget.log`. */
  logPath: string;
  /**
   * Development only: every snapshot is also written here, whether or not this Electron
   * carries the widget, for `npm run mac-widget:preview` to draw from real data.
   */
  previewPath?: string;
  now(): number;
  loadWidgetCenter(file: string): WidgetCenterAddon;
  widgetKitTimeoutMs: number;
}

export interface MacWidget {
  publish(snapshot: unknown): Promise<MacWidgetPublishResult>;
}

function loadWidgetCenterAddon(file: string): WidgetCenterAddon {
  const addon = { exports: {} as WidgetCenterAddon };
  process.dlopen(addon, file);
  return addon.exports;
}

function describeError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return code ? `${code} ${message}` : message;
}

/** The renderer's snapshot, or undefined for anything that is not one. */
export function readMacWidgetSnapshot(value: unknown): MacWidgetSnapshot | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const snapshot = value as Partial<MacWidgetSnapshot>;
  if (snapshot.version !== MAC_WIDGET_SNAPSHOT_VERSION) return undefined;
  if (typeof snapshot.locale !== "string" || typeof snapshot.signedIn !== "boolean") return undefined;
  if (!snapshot.labels || typeof snapshot.labels !== "object") return undefined;
  if (!snapshot.sportColors || typeof snapshot.sportColors !== "object") return undefined;
  if (snapshot.comingUp !== undefined && !Array.isArray(snapshot.comingUp)) return undefined;
  return snapshot as MacWidgetSnapshot;
}

export function createMacWidget(
  options: Pick<MacWidgetDeps, "exePath" | "homeDir" | "snapshotDir" | "logPath"> & Partial<MacWidgetDeps>
): MacWidget {
  const deps: MacWidgetDeps = {
    platform: process.platform,
    now: Date.now,
    loadWidgetCenter: loadWidgetCenterAddon,
    widgetKitTimeoutMs: WIDGETKIT_TIMEOUT_MS,
    ...options
  };
  const contents = path.resolve(deps.exePath, "..", "..");
  const appex = path.join(contents, "PlugIns", "HeraclesWidget.appex");
  const addonFile = path.join(contents, "Resources", WIDGET_CENTER_ADDON);
  const container = path.join(deps.homeDir, "Library", "Containers", MAC_WIDGET_BUNDLE_ID);
  const target = path.join(deps.snapshotDir, MAC_WIDGET_SNAPSHOT_FILE);
  /** What was last written, without its stamp: the same again is not written. */
  let lastWritten: string | undefined;
  let widgetCenter: WidgetCenterAddon | undefined;

  function log(line: string): void {
    try {
      if (fs.existsSync(deps.logPath) && fs.statSync(deps.logPath).size > MAX_LOG_BYTES) {
        fs.renameSync(deps.logPath, `${deps.logPath}.old`);
      }
      fs.appendFileSync(deps.logPath, `${new Date(deps.now()).toISOString()} ${line}\n`);
    } catch (error) {
      console.warn("[macWidget] could not write the widget log", error);
    }
  }

  /** Asks for a redraw, then what WidgetKit says, for the log. Never throws. */
  async function reloadWidgets(): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    try {
      widgetCenter ??= deps.loadWidgetCenter(addonFile);
      widgetCenter.reloadAllTimelines();
      const timeout = new Promise<WidgetCenterAnswer>((resolve) => {
        timer = setTimeout(
          () => resolve({ ok: false, text: "no answer from WidgetKit" }),
          deps.widgetKitTimeoutMs
        );
      });
      const answer = await Promise.race([widgetCenter.currentConfigurations(), timeout]);
      return `${answer.ok ? "ok" : "refused"}: ${answer.text}`;
    } catch (error) {
      return `failed: ${describeError(error)}`;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function writePreview(value: unknown): void {
    const snapshot = deps.previewPath ? readMacWidgetSnapshot(value) : undefined;
    if (!deps.previewPath || !snapshot) return;
    try {
      const file: MacWidgetSnapshotFile = { ...snapshot, updatedAt: deps.now() };
      fs.writeFileSync(deps.previewPath, JSON.stringify(file, null, 2));
    } catch (error) {
      console.warn("[macWidget] could not write the preview snapshot", error);
    }
  }

  return {
    async publish(value) {
      if (deps.platform !== "darwin") return "not-mac";
      writePreview(value);
      if (!fs.existsSync(appex)) return "no-widget";

      const snapshot = readMacWidgetSnapshot(value);
      const text = snapshot ? JSON.stringify(snapshot) : undefined;
      if (!snapshot || !text || Buffer.byteLength(text) > MAC_WIDGET_MAX_BYTES) {
        log("publish: not a widget snapshot");
        return "invalid";
      }
      if (text === lastWritten) return "unchanged";

      // The system makes the container when the widget is first added, so it says
      // whether one ever was. Nothing is written into it: macOS refuses that.
      if (!fs.existsSync(container)) {
        log(`publish: no container at ${container} yet — the widget was never added`);
        return "no-container";
      }

      const file: MacWidgetSnapshotFile = { ...snapshot, updatedAt: deps.now() };
      try {
        fs.mkdirSync(deps.snapshotDir, { recursive: true });
        const temporary = `${target}.tmp`;
        fs.writeFileSync(temporary, JSON.stringify(file));
        fs.renameSync(temporary, target);
      } catch (error) {
        log(`publish: write failed: ${describeError(error)}`);
        return "write-failed";
      }
      lastWritten = text;
      log(`publish: wrote ${Buffer.byteLength(text)} bytes; reload ${await reloadWidgets()}`);
      return "published";
    }
  };
}
