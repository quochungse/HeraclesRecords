// The macOS widget probe's app side: hands the widget a snapshot and asks
// WidgetKit to redraw it, logging every step to <userData>/widget-probe.log so
// a run on someone else's Mac can be read afterwards. Does nothing unless the
// app carries the widget (scripts/build-mac-widget.sh). Notes in
// native/macos-widget/CLAUDE.md.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const MAC_WIDGET_BUNDLE_ID = "app.heraclesrecords.widget";
const SNAPSHOT_FILE = "heracles-widget.json";
const HEARTBEAT_FILE = "widget-heartbeat.json";
const RELOAD_HELPER = "heracles-widget-reload";
/** Window focus fires in bursts; one write per this long is plenty for a probe. */
const FOCUS_INTERVAL_MS = 10_000;

export type MacWidgetPublishReason = "launch" | "focus";

export type MacWidgetPublishResult =
  | "not-mac"
  | "no-widget"
  | "throttled"
  | "no-container"
  | "write-failed"
  | "published";

export interface MacWidgetHelperResult {
  code: number | null;
  output: string;
}

export interface MacWidgetProbeDeps {
  platform: NodeJS.Platform;
  /** `app.getPath("exe")`: …/Heracles Records.app/Contents/MacOS/Heracles Records */
  exePath: string;
  homeDir: string;
  logPath: string;
  version: string;
  now(): number;
  runHelper(file: string): Promise<MacWidgetHelperResult>;
}

export interface MacWidgetProbe {
  publish(reason: MacWidgetPublishReason): Promise<MacWidgetPublishResult>;
}

function runHelperFile(file: string): Promise<MacWidgetHelperResult> {
  return new Promise((resolve) => {
    execFile(file, { timeout: 10_000 }, (error, stdout, stderr) => {
      const output = `${stdout}${stderr}`.trim();
      if (error) {
        const code = typeof error.code === "number" ? error.code : null;
        resolve({ code, output: output || error.message });
        return;
      }
      resolve({ code: 0, output });
    });
  });
}

export function createMacWidgetProbe(
  options: Pick<MacWidgetProbeDeps, "exePath" | "homeDir" | "logPath" | "version"> &
    Partial<MacWidgetProbeDeps>
): MacWidgetProbe {
  const deps: MacWidgetProbeDeps = {
    platform: process.platform,
    now: Date.now,
    runHelper: runHelperFile,
    ...options
  };
  const contents = path.resolve(deps.exePath, "..", "..");
  const appex = path.join(contents, "PlugIns", "HeraclesWidget.appex");
  const helper = path.join(contents, "MacOS", RELOAD_HELPER);
  const container = path.join(deps.homeDir, "Library", "Containers", MAC_WIDGET_BUNDLE_ID);
  const containerData = path.join(container, "Data");
  let writes = 0;
  let lastWriteAt = Number.NEGATIVE_INFINITY;

  function log(line: string): void {
    try {
      fs.appendFileSync(deps.logPath, `${new Date(deps.now()).toISOString()} ${line}\n`);
    } catch (error) {
      console.warn("[macWidget] could not write the probe log", error);
    }
  }

  function describeError(error: unknown): string {
    const code = (error as NodeJS.ErrnoException)?.code;
    const message = error instanceof Error ? error.message : String(error);
    return code ? `${code} ${message}` : message;
  }

  return {
    async publish(reason) {
      if (deps.platform !== "darwin") return "not-mac";
      if (!fs.existsSync(appex)) return "no-widget";

      const now = deps.now();
      if (reason === "focus" && now - lastWriteAt < FOCUS_INTERVAL_MS) return "throttled";
      lastWriteAt = now;

      // The system makes the container the first time the widget runs (added
      // to the desktop, or drawn in the gallery). Making it here instead would
      // leave containermanagerd a folder it did not create.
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

      // Run even after a failed write: what WidgetKit says about the app's
      // widgets is worth having either way.
      const reload = await deps.runHelper(helper);
      log(`${reason}: reload helper exit ${reload.code}: ${reload.output}`);
      return result;
    }
  };
}
