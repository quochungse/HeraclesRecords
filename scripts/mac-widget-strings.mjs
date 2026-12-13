// Writes the widget extension's Localizable.strings, one .lproj per language the app speaks:
// the words of the widgets' "Edit Widget" settings (native/macos-widget/Widget/WidgetSettings.swift).
// The system reads them in its own language, never the app's, so each language the app ships
// is offered. The Swift literals are the English messages, and they are the keys here; a word a
// screen already says (a sport's name, a figure's) is that screen's message, translated once.
//
//   node --experimental-strip-types scripts/mac-widget-strings.mjs <Resources folder>

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");

/** The settings' words, by message key. */
export const INTENT_MESSAGES = [
  "widget.training.title",
  "widget.training.description",
  "widget.lastSession.title",
  "widget.lastSession.description",
  "widget.setting.sport",
  "widget.setting.allSports",
  "sport.run",
  "sport.strength",
  "sport.bike",
  "sport.swim",
  "widget.training.period",
  "widget.training.d7",
  "widget.training.d30",
  "widget.training.d365",
  "widget.setting.focus",
  "widget.setting.automatic",
  "calendar.week.figureTime",
  "calendar.week.figureDistance",
  "activity.summary.sessions",
  "calendar.week.figureLoad",
  "overview.sport.ascent"
];

/** A language as macOS names its folder: Chinese is Simplified. */
const LPROJ = { zh: "zh-Hans" };

const messagesDir = path.join(repoRoot, "src", "i18n", "messages");
const read = async (locale) =>
  (await import(pathToFileURL(path.join(messagesDir, locale, "index.ts")).href)).default;
const quote = (text) => `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;

export async function writeWidgetStrings(out) {
  const english = await read("en");
  for (const locale of fs.readdirSync(messagesDir).sort()) {
    const words = await read(locale);
    const lines = INTENT_MESSAGES.map((key) => `${quote(english[key])} = ${quote(words[key] ?? english[key])};`);
    const folder = path.join(out, `${LPROJ[locale] ?? locale}.lproj`);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "Localizable.strings"), `${lines.join("\n")}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error("usage: mac-widget-strings.mjs <Resources folder>");
    process.exit(2);
  }
  await writeWidgetStrings(out);
}
