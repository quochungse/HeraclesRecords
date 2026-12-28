import type { UnitSystem } from "../../electron/types";
import { paceAxis } from "./runCompareModel";

/*
 * The shapes the rep chart draws: two runs' values rep by rep as smooth lines,
 * and the area between them cut where the lines cross. Node-free. A rep's place
 * across is its index plus a half, a value's place down is 0 (top) to 100.
 */

export type RepMeasure = "pace" | "hr";

/**
 * The least the axis covers, in s/km and in bpm: reps a second apart are not
 * drawn as far apart as reps that fell away.
 */
const LEAST_SPAN: Readonly<Record<RepMeasure, number>> = { pace: 12, hr: 10 };
const BEAT_STEPS = [2, 5, 10, 20, 50];
const BEAT_TICKS = 6;

export interface RepAxis {
  ticks: number[];
  /** Down the chart, 0 to 100: a faster pace and a higher heart rate are both up. */
  place: (value: number) => number;
}

/** An axis holding every rep, both ends on a round mark. */
export function repAxis(
  measure: RepMeasure,
  values: readonly number[],
  unitSystem: UnitSystem
): RepAxis | undefined {
  if (values.length === 0) return undefined;
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  const held = [...values, middle - LEAST_SPAN[measure] / 2, middle + LEAST_SPAN[measure] / 2];
  const ticks = measure === "pace" ? paceAxis(held, unitSystem, 0)!.ticks : beatTicks(held);
  const [from, to] = [ticks[0]!, ticks[ticks.length - 1]!];
  return {
    ticks,
    place: (value) => {
      const share = ((value - from) / (to - from)) * 100;
      return measure === "pace" ? share : 100 - share;
    }
  };
}

function beatTicks(values: readonly number[]): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const step = BEAT_STEPS.find((candidate) => (high - low) / candidate <= BEAT_TICKS - 1) ?? BEAT_STEPS.at(-1)!;
  const from = Math.floor(low / step);
  const to = Math.ceil(high / step);
  return Array.from({ length: to - from + 1 }, (_, index) => (from + index) * step);
}

type Point = readonly [x: number, y: number];
type Places = readonly (number | undefined)[];

/** Samples a rep-to-rep stretch is drawn with. */
const SAMPLES = 16;

export interface RepLines {
  a: string;
  b: string;
  /** What lies between the two, cut where they cross, and which run is on top there. */
  areas: { upper: "a" | "b"; path: string }[];
}

/**
 * Both runs' lines and the area between. A line passes through every rep and
 * never past the higher or lower of two neighbours, so a curve states no pace
 * nobody ran; a rep without a value breaks it.
 */
export function repLines(a: Places, b: Places): RepLines {
  const curveA = sampled(a);
  const curveB = sampled(b);
  const areas: RepLines["areas"] = [];
  let run: "a" | "b" | undefined;
  let top: Point[] = [];
  let bottom: Point[] = [];
  const close = () => {
    if (run && top.length > 1) areas.push({ upper: run, path: `${pathOf([...top, ...bottom.reverse()])}Z` });
    run = undefined;
    top = [];
    bottom = [];
  };
  for (let at = 0; at < Math.min(a.length, b.length) - 1; at += 1) {
    const [pieceA, pieceB] = [curveA[at], curveB[at]];
    if (!pieceA || !pieceB) {
      close();
      continue;
    }
    pieceA.forEach((pointA, index) => {
      const pointB = pieceB[index]!;
      const gap = pointB[1] - pointA[1];
      const leads = gap > 0 ? "a" : gap < 0 ? "b" : run;
      if (run && leads !== run) {
        const [beforeA, beforeB] = [pieceA[index - 1] ?? pointA, pieceB[index - 1] ?? pointB];
        const before = beforeB[1] - beforeA[1];
        const share = before === gap ? 0 : before / (before - gap);
        const crossing: Point = [
          beforeA[0] + (pointA[0] - beforeA[0]) * share,
          beforeA[1] + (pointA[1] - beforeA[1]) * share
        ];
        top.push(crossing);
        bottom.push(crossing);
        close();
        top.push(crossing);
        bottom.push(crossing);
      }
      run = leads;
      top.push(pointA);
      bottom.push(pointB);
    });
  }
  close();
  return { a: lineOf(curveA), b: lineOf(curveB), areas };
}

/** The curve from each rep to the next, absent where either has no value. */
function sampled(places: Places): (Point[] | undefined)[] {
  const rise = (at: number) => {
    const [from, to] = [places[at], places[at + 1]];
    return from === undefined || to === undefined ? undefined : to - from;
  };
  // Flat at a peak or a dip, the harmonic mean elsewhere: what keeps it from overshooting.
  const slope = (at: number) => {
    const [before, after] = [rise(at - 1), rise(at)];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return places.slice(0, -1).map((from, at) => {
    const to = places[at + 1];
    if (from === undefined || to === undefined) return undefined;
    const [leaving, arriving] = [slope(at), slope(at + 1)];
    return Array.from({ length: SAMPLES + 1 }, (_, index): Point => {
      const t = index / SAMPLES;
      const [t2, t3] = [t * t, t * t * t];
      return [
        at + 0.5 + t,
        (2 * t3 - 3 * t2 + 1) * from + (t3 - 2 * t2 + t) * leaving + (3 * t2 - 2 * t3) * to + (t3 - t2) * arriving
      ];
    });
  });
}

function lineOf(curve: readonly (Point[] | undefined)[]): string {
  return curve
    .map((piece, at) => (piece ? pathOf(curve[at - 1] ? piece.slice(1) : piece, curve[at - 1] ? "L" : "M") : ""))
    .join("");
}

function pathOf(points: readonly Point[], first: "M" | "L" = "M"): string {
  return first + points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L");
}

const round = (value: number) => Math.round(value * 1000) / 1000;
