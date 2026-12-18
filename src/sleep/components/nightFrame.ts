import type { SleepNightSeries, SleepNightStages } from "../../../electron/types";
import { formatClockOfDay } from "../../training/formatters";

/**
 * The night's horizontal frame, shared by the stages above and the HRV and
 * heart-rate curve below, so an hour stands at the same x on both and one
 * cursor crosses both at the same moment: the plot runs from `NIGHT_FRAME_LEFT`
 * to the width less `NIGHT_FRAME_RIGHT`. The gutters hold the stages' names
 * (left) and their totals (right) beside the lanes, and the curve's axes below
 * them; the curve sizes its axis columns from these.
 */
export const NIGHT_FRAME_LEFT = 64;
export const NIGHT_FRAME_RIGHT = 88;
/**
 * How far an axis's numbers stand from the plot: recharts' tick line (6) and
 * its margin (2), counted whether the line is drawn or not. Everything in a
 * gutter — the stages' names and totals, the curve's units — stands on the
 * same line, so each gutter reads as one column down both charts.
 */
export const NIGHT_AXIS_GAP = 8;

export interface NightWindow {
  start: number;
  end: number;
}

/**
 * Points are in the athlete's own frame, so the clock is read off them as UTC.
 * A chart's readout (a cursor, a lane's stretch, the Overview face's hand) is
 * the 24-hour clock its axis counts in; words beside the record's own window
 * (the night's facts) take the app's clock (`nightTimeOfDay`).
 */
export function nightClock(localAt: number): string {
  const date = new Date(localAt);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

/** A moment of the night as the app writes a time of day, as the record's window is written. */
export function nightTimeOfDay(localAt: number): string {
  const date = new Date(localAt);
  return formatClockOfDay(date.getUTCHours(), date.getUTCMinutes());
}

/** Every whole hour inside the window: the night's clock, not the chart library's picks. */
export function nightHourTicks(window: NightWindow): number[] {
  const ticks: number[] = [];
  for (let tick = Math.ceil(window.start / 3_600_000) * 3_600_000; tick <= window.end; tick += 3_600_000) {
    ticks.push(tick);
  }
  return ticks;
}

export function nightX(at: number, window: NightWindow, width: number): number {
  const plot = Math.max(0, width - NIGHT_FRAME_LEFT - NIGHT_FRAME_RIGHT);
  const span = Math.max(1, window.end - window.start);
  const clamped = Math.min(window.end, Math.max(window.start, at));
  return NIGHT_FRAME_LEFT + ((clamped - window.start) / span) * plot;
}

/** The moment under a pointer `px` from the frame's left, or null off the plot. */
export function nightAtX(px: number, window: NightWindow, width: number): number | null {
  const plot = width - NIGHT_FRAME_LEFT - NIGHT_FRAME_RIGHT;
  if (plot <= 0 || px < NIGHT_FRAME_LEFT || px > width - NIGHT_FRAME_RIGHT) return null;
  return window.start + ((px - NIGHT_FRAME_LEFT) / plot) * (window.end - window.start);
}

/**
 * The span both charts are drawn over: the samples' window and the staged
 * night together, so neither is cut where the other runs longer; the night's
 * own window (`bounds`, from its record) when neither has answered — the
 * samples' window is that same window, worked out in main. Undefined when none
 * of them is known.
 */
export function nightWindowOf(
  series: SleepNightSeries | null | undefined,
  stages: SleepNightStages | null | undefined,
  bounds?: { startLocal: number; endLocal: number }
): NightWindow | undefined {
  const starts: number[] = [];
  const ends: number[] = [];
  if (series && (series.hrv.length > 0 || series.stress.length > 0)) {
    const times = [...series.hrv, ...series.stress].map((point) => point.localAt);
    starts.push(series.windowStart ?? Math.min(...times));
    ends.push(series.windowEnd ?? Math.max(...times));
  }
  const main = stages?.periods.find((period) => period.kind === "main");
  if (main) {
    starts.push(main.startLocal);
    ends.push(main.endLocal);
  }
  if (starts.length === 0 && bounds) {
    starts.push(bounds.startLocal);
    ends.push(bounds.endLocal);
  }
  if (starts.length === 0) return undefined;
  const start = Math.min(...starts);
  const end = Math.max(...ends);
  return end > start ? { start, end } : undefined;
}

/** Wide enough to reach the next HRV sample, narrow enough not to span a gap. */
export const NEAREST_TOLERANCE_MS = 8 * 60 * 1000;

/**
 * How far from a reading the readout still names it: a minute past the gap
 * the curve bridges (`BRIDGED_HEART_MINUTES`).
 */
export const HEART_TOLERANCE_MS = 2 * 60 * 1000;

/**
 * The sample nearest an instant, and how far off it was.
 *
 * The series are not sampled together: heart rate lands a minute apart, HRV
 * every ten to fifteen minutes and irregularly, so what sits exactly under the
 * cursor is usually one of them and not the other. The readout quotes the
 * nearest real reading and says when it was taken. Nothing is interpolated; a
 * gap wider than the tolerance is reported as a gap.
 */
export function nearestSample<Point extends { localAt: number }>(
  points: readonly Point[],
  at: number,
  toleranceMs = NEAREST_TOLERANCE_MS
): { point: Point; offsetMs: number } | undefined {
  let best: Point | undefined;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const gap = Math.abs(point.localAt - at);
    if (gap < bestGap) {
      bestGap = gap;
      best = point;
    }
  }
  return best && bestGap <= toleranceMs ? { point: best, offsetMs: bestGap } : undefined;
}
