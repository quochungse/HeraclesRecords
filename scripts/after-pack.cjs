const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { listPackage } = require("@electron/asar");

const WIDGET_BUILD_DIR = path.join(__dirname, "..", "dist-widget");
const WIDGET_ENTITLEMENTS = path.join(
  __dirname,
  "..",
  "native",
  "macos-widget",
  "widget.entitlements"
);

/**
 * Puts the widget in the app when scripts/build-mac-widget.sh built one
 * (dist-widget/ exists): every Mac build in CI and every release runs it first
 * (scripts/check-mac-widget.sh fails one that carries none); a local build
 * without it carries no widget.
 *
 * electron-builder never signs anything under Contents/PlugIns (MacTargetHelper's
 * `ignore`), and @electron/osx-sign would not sign an .appex bundle anyway, so
 * the extension is signed here, sandboxed, before the app's own signature seals
 * it. heracles-widget.node (WidgetCenter for the main process, loaded by
 * electron/macWidget.ts) goes in Contents/Resources and is signed here too, so
 * the bundle holds no unsigned code (`lipo` leaves the x86_64 slice unsigned)
 * when osx-sign signs the app's main executable, which it may reach first: an
 * unsigned helper in Contents/MacOS once made codesign refuse it. osx-sign signs
 * the addon again later, with the app.
 */
function embedMacWidget(appPath) {
  const builtAppex = path.join(WIDGET_BUILD_DIR, "HeraclesWidget.appex");
  if (!fs.existsSync(builtAppex)) {
    return;
  }

  const plugIns = path.join(appPath, "Contents", "PlugIns");
  const appex = path.join(plugIns, "HeraclesWidget.appex");
  fs.mkdirSync(plugIns, { recursive: true });
  fs.rmSync(appex, { recursive: true, force: true });
  fs.cpSync(builtAppex, appex, { recursive: true, verbatimSymlinks: true });

  const addon = path.join(appPath, "Contents", "Resources", "heracles-widget.node");
  fs.copyFileSync(path.join(WIDGET_BUILD_DIR, "heracles-widget.node"), addon);

  // The identity scripts/mac-sign.cjs signs the app with; ad-hoc otherwise.
  const identity = process.env.HERACLES_MAC_SIGN_IDENTITY?.trim() || "-";
  const sign = (target, extra = []) =>
    execFileSync(
      "codesign",
      [
        "--sign",
        identity,
        "--force",
        "--options",
        "runtime",
        identity === "-" ? "--timestamp=none" : "--timestamp",
        ...extra,
        target
      ],
      { stdio: "inherit" }
    );
  sign(addon);
  sign(appex, ["--entitlements", WIDGET_ENTITLEMENTS]);
}

const CLAUDE_WIN32_X64_BINARY =
  "/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe";

function assertClaudeAgentSdkBinaryExcluded(resourcesDir, platform) {
  if (platform !== "win32") {
    return;
  }

  const archivePath = path.join(resourcesDir, "app.asar");
  if (fs.existsSync(archivePath)) {
    const packagedBinary = listPackage(archivePath).find((entry) =>
      entry.replaceAll("\\", "/").endsWith(CLAUDE_WIN32_X64_BINARY)
    );
    if (packagedBinary) {
      throw new Error(
        `Redundant Claude Agent SDK binary was packaged in app.asar: ${packagedBinary}`
      );
    }
  }

  const unpackedBinary = path.join(
    `${archivePath}.unpacked`,
    "node_modules",
    "@anthropic-ai",
    "claude-agent-sdk-win32-x64",
    "claude.exe"
  );
  if (fs.existsSync(unpackedBinary)) {
    throw new Error(
      `Redundant Claude Agent SDK binary was packaged outside app.asar: ${unpackedBinary}`
    );
  }
}

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  const resourcesDir =
    platform === "darwin"
      ? path.join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          "Contents",
          "Resources"
        )
      : path.join(context.appOutDir, "resources");

  assertClaudeAgentSdkBinaryExcluded(resourcesDir, platform);

  if (platform === "darwin") {
    embedMacWidget(path.dirname(path.dirname(resourcesDir)));
  }
};

exports.assertClaudeAgentSdkBinaryExcluded =
  assertClaudeAgentSdkBinaryExcluded;
