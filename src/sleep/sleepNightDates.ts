import type { TrainingHubSleepRecord } from "../../electron/types";
import { formatSleepNightLabel } from "../training/formatters";
import { happenDayToDate } from "../training/parsers";
import { getIntlLocale } from "../i18n/core";

function previousDay(day: Date): Date {
  const before = new Date(day);
  before.setDate(day.getDate() - 1);
  return before;
}

/**
 * The night as the two days it spans — "Oct 23 → 24" — in the app's language.
 * `formatRange` folds the shared month into one, and its dash between the two
 * days becomes the arrow a night is read with.
 */
export function formatSleepNightDates(record: TrainingHubSleepRecord): string {
  const end = happenDayToDate(record.happenDay);
  if (!end) {
    return formatSleepNightLabel(record);
  }
  const start = (record.sleepStartDay && happenDayToDate(record.sleepStartDay)) || previousDay(end);
  const format = new Intl.DateTimeFormat(getIntlLocale(), { month: "short", day: "numeric" });
  if (start.getTime() >= end.getTime()) {
    return format.format(end);
  }
  return format
    .formatRangeToParts(start, end)
    .map((part) =>
      part.source === "shared" && part.type === "literal" && /[–—~～-]/.test(part.value)
        ? " → "
        : part.value
    )
    .join("");
}
