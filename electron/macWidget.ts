// The macOS widget probe's app side: hands the widget a snapshot and asks
// WidgetKit to redraw it, logging every step to <userData>/widget-probe.log so
// a run on someone else's Mac can be read afterwards. Does nothing unless the
// app carries the widget (scripts/build-mac-widget.sh). Notes in
// native/macos-widget/CLAUDE.md.
import fs from "node:fs";
import path from "node:path";

export const MAC_WIDGET_BUNDLE_ID = "app.heraclesrecords.widget";
const SNAPSHOT_FILE = "heracles-widget.json";
const HEARTBEAT_FILE = "widget-heartbeat.json";
/** Contents/Resources/heracles-widget.node: WidgetCenter, which is Swift-only. */
const WIDGET_CENTER_ADDON = "heracles-widget.node";
/** Window focus fires in bursts; one write per this long is plenty for a probe. */
const FOCUS_INTERVAL_MS = 10_000;
const WIDGETKIT_TIMEOUT_MS = 5_000;

export type MacWidgetPublishReason = "launch" | "focus";

export type MacWidgetPublishResult =
  | "not-mac"
  | "no-widget"
  | "throttled"
  | "no-container"
  | "write-failed"
  | "published";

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

export interface MacWidgetProbeDeps {
  platform: NodeJS.Platform;
  /** `app.getPath("exe")`: …/Heracles Records.app/Contents/MacOS/Heracles Records */
  exePath: string;
  homeDir: string;
  logPath: string;
  version: string;
  now(): number;
  loadWidgetCenter(file: string): WidgetCenterAddon;
  widgetKitTimeoutMs: number;
}

export interface MacWidgetProbe {
  publish(reason: MacWidgetPublishReason): Promise<MacWidgetPublishResult>;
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

export function createMacWidgetProbe(
  options: Pick<MacWidgetProbeDeps, "exePath" | "homeDir" | "logPath" | "version"> &
    Partial<MacWidgetProbeDeps>
): MacWidgetProbe {
  const deps: MacWidgetProbeDeps = {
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
  const containerData = path.join(container, "Data");
  let writes = 0;
  let lastWriteAt = Number.NEGATIVE_INFINITY;
  let widgetCenter: WidgetCenterAddon | undefined;

  function log(line: string): void {
    try {
      fs.appendFileSync(deps.logPath, `${new Date(deps.now()).toISOString()} ${line}\n`);
    } catch (error) {
      console.warn("[macWidget] could not write the probe log", error);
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

  return {
    async publish(reason) {
      if (deps.platform !== "darwin") return "not-mac";
      if (!fs.existsSync(appex)) return "no-widget";

      const now = deps.now();
      if (reason === "focus" && now - lastWriteAt < FOCUS_INTERVAL_MS) return "throttled";
      lastWriteAt = now;

      // The system makes the container when the widget is registered or first
      // runs. Making it here instead would leave containermanagerd a folder it
      // did not create.
      if (!fs.existsSync(container)) {
        log(`${reason}: no container at ${container} yet — add the widget once`);
        return "no-container";
      }

      writes += 1;
      const snapshot = {
        updatedAt: now,
        headline: `Write #${writes}`,
        detail: `v${deps.version} · ${reason}`
      };
      let result: MacWidgetPublishResult = "published";
      try {
        const target = path.join(containerData, SNAPSHOT_FILE);
        const temporary = `${target}.tmp`;
        fs.writeFileSync(temporary, JSON.stringify(snapshot));
        fs.renameSync(temporary, target);
        log(`${reason}: wrote ${snapshot.headline} to ${target}`);
      } catch (error) {
        // EPERM here is macOS refusing access to another app's data.
        log(`${reason}: write failed: ${describeError(error)}`);
        result = "write-failed";
      }

      try {
        const heartbeat = fs.readFileSync(path.join(containerData, HEARTBEAT_FILE), "utf8");
        log(`${reason}: widget heartbeat ${heartbeat.trim()}`);
      } catch (error) {
        log(`${reason}: no widget heartbeat: ${describeError(error)}`);
      }

      // Asked even after a failed write: what WidgetKit says about the app's
      // widgets is worth having either way.
      log(`${reason}: reload ${await reloadWidgets()}`);
      return result;
    }
  };
}
