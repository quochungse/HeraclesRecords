/**
 * Where the day curve's "resting N" label stands: beside the dashed resting
 * line, where no reading crosses it. The evening and the night sit a few beats
 * over the resting rate, so a label pinned above the line's right end was drawn
 * under the curve. Under the line first (a reading below the day's resting rate
 * is rare), then over it, from the right end leftwards; where every place is
 * crossed, the one crossed least, the right end first, drawn with a halo.
 *
 * Node-free and import-free: `npm run test:stress-heart` holds it.
 */

export interface RestingLabelFrame {
  /** The plot's edges, px. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The minutes the plot spans, left to right. */
  dayMinutes: number;
  /** A heart rate's height, px. */
  y: (bpm: number) => number;
}

export interface RestingLabelPlace {
  /** The label's right end, px (it is anchored at its end). */
  x: number;
  /** Its baseline, px. */
  baseline: number;
  side: "below" | "above";
  /** No reading crosses it. */
  clear: boolean;
}

/** An 11 px label's box about its baseline: capitals and figures over it, a descender under it. */
const ASCENT = 9;
const DESCENT = 3;
/** Between the dashed line and the label's box. */
const GAP = 3;
/** Between the plot's edge and the label. */
const INSET = 4;
/** The curve's stroke, and a little air, kept clear of the box. */
const MARGIN = 2;
/** How far apart, px, the places tried along the line are. */
const STEP = 8;

export function placeRestingLabel(
  minutes: ReadonlyArray<number | null>,
  resting: number,
  labelWidth: number,
  frame: RestingLabelFrame,
  /** A gap between readings longer than this breaks the curve (`BRIDGED_HEART_MINUTES`). */
  bridged: number
): RestingLabelPlace {
  const span = Math.max(1, frame.right - frame.left);
  const xOf = (minute: number) => frame.left + (minute / frame.dayMinutes) * span;
  const minuteOf = (px: number) => ((px - frame.left) / span) * frame.dayMinutes;
  const lineY = frame.y(resting);

  const below = { side: "below" as const, top: lineY + GAP, bottom: lineY + GAP + ASCENT + DESCENT };
  const above = { side: "above" as const, top: lineY - GAP - ASCENT - DESCENT, bottom: lineY - GAP };
  // Under the line only while the label stays off the plot's floor.
  const sides = [below, above].filter((box) => box.top >= frame.top && box.bottom <= frame.bottom - 1);
  if (sides.length === 0) sides.push(above);

  /** How many pieces of the curve cross a box: a reading, or the line to the next one it is drawn to. */
  const crossings = (x0: number, x1: number, top: number, bottom: number) => {
    const from = Math.max(0, Math.floor(minuteOf(x0 - MARGIN)) - bridged - 1);
    const to = Math.min(minutes.length - 1, Math.ceil(minuteOf(x1 + MARGIN)));
    let count = 0;
    for (let minute = from; minute <= to; minute += 1) {
      const value = minutes[minute];
      if (value === null || value === undefined) continue;
      let next = minute + 1;
      while (next <= minute + bridged && next < minutes.length && (minutes[next] === null || minutes[next] === undefined)) next += 1;
      const joined = next <= minute + bridged && next < minutes.length;
      const xa = xOf(minute + 0.5);
      const xb = joined ? xOf(next + 0.5) : xa;
      const ya = frame.y(value);
      const yb = joined ? frame.y(minutes[next]!) : ya;
      if (
        Math.max(xa, xb) >= x0 - MARGIN &&
        Math.min(xa, xb) <= x1 + MARGIN &&
        Math.max(ya, yb) >= top - MARGIN &&
        Math.min(ya, yb) <= bottom + MARGIN
      ) {
        count += 1;
      }
    }
    return count;
  };

  const rightmost = frame.right - INSET;
  const leftmost = frame.left + INSET + labelWidth;
  let best: RestingLabelPlace | null = null;
  let bestCrossed = Infinity;
  // The right end is always tried, even for a label wider than the plot.
  for (let end = rightmost; best === null || end >= leftmost; end -= STEP) {
    for (const box of sides) {
      const crossed = crossings(end - labelWidth, end, box.top, box.bottom);
      const baseline = box.side === "below" ? box.top + ASCENT : box.bottom - DESCENT;
      if (crossed === 0) return { x: end, baseline, side: box.side, clear: true };
      if (crossed < bestCrossed) {
        best = { x: end, baseline, side: box.side, clear: false };
        bestCrossed = crossed;
      }
    }
  }
  return best!;
}
