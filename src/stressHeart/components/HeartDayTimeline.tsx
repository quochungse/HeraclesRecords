import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { HEART_MINUTES_PER_DAY } from "../../../electron/stressHeartParser";
import type { HeartDaySeries } from "../../../electron/types";
import { useI18n } from "../../i18n/useI18n";
import { HEART_DAY_SCALE, clockOf, lastHeartMinute, type LanePiece, type LaneSession } from "../stressHeartModel";
import { placeRestingLabel } from "../restingLabel";
import {
  BADGE_R,
  DAY_MINUTES,
  LANE_HEIGHT,
  LANE_LEFT as LEFT,
  LANE_RIGHT as RIGHT,
  LINE_Y,
  PLOT_BOTTOM,
  PLOT_TOP,
  describeLane,
  laneMarks,
  laneShades
} from "./dayLane";

interface HeartDayTimelineProps {
  series: HeartDaySeries | undefined;
  /** The day's resting heart rate, drawn through the curve. */
  resting?: number;
  sleep: LanePiece[];
  sessions: LaneSession[];
  /** A day still being lived: the curve stops at the last reading, not at midnight. */
  live: boolean;
}

/** A gap longer than this between readings breaks the curve rather than bridging it. */
const BRIDGED_MINUTES = 3;

interface Hover {
  x: number;
  y: number;
  text: string;
  /** The reading under the pointer, marked on the curve. */
  dot?: { x: number; y: number };
  /** Where the cursor's line stands: the reading's minute, else the pointer. */
  line: number;
}

/**
 * A day of heart rate, a reading a minute (COROS MCP's
 * `queryHeartRateTimeSeries`), on the ladder's scale (`HEART_DAY_SCALE`) so
 * a range reads the same in both, with the resting rate drawn through it. It
 * stands on the same line as Stress level's readings — the sleep and the
 * sessions shaded, each with its mark — and the curve breaks where the watch
 * read nothing. A session's minutes are COROS's average workout heart rate for
 * the minute.
 */
export function HeartDayTimeline({ series, resting, sleep, sessions, live }: HeartDayTimelineProps) {
  const { t, locale } = useI18n();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Hover | null>(null);
  const restingLabelRef = useRef<SVGTextElement | null>(null);
  const restingText = resting !== undefined ? t("heart.timeline.resting", { bpm: Math.round(resting) }) : "";
  // The label's own width, measured once drawn; a guess until then.
  const [restingLabelWidth, setRestingLabelWidth] = useState(0);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const label = restingLabelRef.current;
    if (label) setRestingLabelWidth(label.getComputedTextLength());
  }, [restingText, width]);

  const plotWidth = Math.max(0, width - LEFT - RIGHT);
  const x = (minute: number) => LEFT + (minute / DAY_MINUTES) * plotWidth;
  const y = (bpm: number) => {
    const share = (bpm - HEART_DAY_SCALE.low) / (HEART_DAY_SCALE.high - HEART_DAY_SCALE.low);
    return PLOT_BOTTOM - Math.min(1, Math.max(0, share)) * (PLOT_BOTTOM - PLOT_TOP);
  };
  const lastMinute = lastHeartMinute(series);
  const until = live ? lastMinute + 1 : HEART_MINUTES_PER_DAY;

  const drawing = useMemo(() => {
    if (width === 0) return null;
    const minutes = series?.minutes ?? [];
    // The curve as runs of readings no further apart than `BRIDGED_MINUTES`.
    const paths: string[] = [];
    let path = "";
    let previous = -Infinity;
    minutes.forEach((value, minute) => {
      if (value === null) return;
      const point = `${x(minute + 0.5).toFixed(1)},${y(value).toFixed(1)}`; // i18n-ignore: SVG path coordinates
      if (minute - previous > BRIDGED_MINUTES) {
        if (path) paths.push(path);
        path = `M${point}`;
      } else {
        path += `L${point}`;
      }
      previous = minute;
    });
    if (path) paths.push(path);

    return (
      <>
        {laneShades({ x, sleep, sessions })}

        {HEART_DAY_SCALE.ticks.map((tick) => (
          <g key={tick}>
            <line
              className={tick === HEART_DAY_SCALE.low ? "stress-timeline-axis" : "stress-timeline-grid"}
              x1={LEFT}
              x2={width - RIGHT}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="stress-timeline-tick" x={LEFT - 8} y={y(tick) + 4} textAnchor="end">
              {tick}
            </text>
          </g>
        ))}

        {resting !== undefined ? (
          <line className="heart-timeline-resting" x1={LEFT} x2={width - RIGHT} y1={y(resting)} y2={y(resting)} />
        ) : null}

        {paths.map((d, index) => (
          <path key={index} className="heart-timeline-curve" d={d} />
        ))}

        {resting !== undefined
          ? (() => {
              // Beside the line where no reading crosses it, over the curve
              // (with a halo) only where every place is crossed.
              const place = placeRestingLabel(
                minutes,
                resting,
                restingLabelWidth || restingText.length * 6,
                { left: LEFT, right: width - RIGHT, top: PLOT_TOP, bottom: PLOT_BOTTOM, dayMinutes: DAY_MINUTES, y },
                BRIDGED_MINUTES
              );
              return (
                <text
                  ref={restingLabelRef}
                  className={`heart-timeline-resting-label${place.clear ? "" : " is-crossed"}`}
                  x={place.x}
                  y={place.baseline}
                  textAnchor="end"
                >
                  {restingText}
                </text>
              );
            })()
          : null}

        {laneMarks({
          x,
          sleep,
          sessions,
          measuredAt: (minute) => minutes[minute] !== null && minutes[minute] !== undefined,
          untilMinute: Math.max(0, until),
          stepMinutes: 1
        })}

        {live && lastMinute >= 0 ? (
          <g>
            <line className="stress-timeline-now" x1={x(until)} x2={x(until)} y1={PLOT_TOP - 4} y2={PLOT_BOTTOM} />
            <text
              className="stress-timeline-tick"
              x={x(until) + (until > HEART_MINUTES_PER_DAY * 0.8 ? -6 : 6)}
              y={PLOT_TOP + 8}
              textAnchor={until > HEART_MINUTES_PER_DAY * 0.8 ? "end" : "start"}
            >
              {t("stress.timeline.lastReading", { time: clockOf(lastMinute) })}
            </text>
          </g>
        ) : null}
      </>
    );
    // x and y read nothing but the width-derived numbers named here.
  }, [width, plotWidth, series, resting, restingText, restingLabelWidth, sleep, sessions, live, until, lastMinute, t, locale]);

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const py = event.clientY - box.top;
    const onLine = Math.abs(py - LINE_Y) <= BADGE_R + 4;
    if (px < LEFT || px > width - RIGHT || (py > PLOT_BOTTOM && !onLine)) {
      setHover(null);
      return;
    }
    const minute = Math.min(HEART_MINUTES_PER_DAY - 1, Math.floor(((px - LEFT) / plotWidth) * DAY_MINUTES));
    const lane = onLine ? describeLane(minute, sleep, sessions) : null;
    if (lane) {
      setHover({ x: px, y: py, text: lane, line: px });
      return;
    }
    if (live && minute >= until) {
      setHover(null);
      return;
    }
    // The reading nearest the pointer within two minutes, so a thin curve is easy to catch.
    const minutes = series?.minutes ?? [];
    const near = [0, -1, 1, -2, 2].map((step) => minute + step).find((at) => minutes[at] !== null && minutes[at] !== undefined);
    if (near === undefined) {
      setHover({ x: px, y: py, text: t("stress.tip.notMeasured", { time: clockOf(minute) }), line: px });
      return;
    }
    const value = minutes[near]!;
    setHover({
      x: px,
      y: py,
      text: t("heart.tip.reading", { time: clockOf(near), bpm: value }),
      dot: { x: x(near + 0.5), y: y(value) },
      line: x(near + 0.5)
    });
  }

  return (
    <div className="stress-timeline heart-timeline" ref={frameRef}>
      <svg
        className="stress-timeline-svg"
        width={width}
        height={LANE_HEIGHT}
        role="img"
        aria-label={t("heart.timeline.aria")}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHover(null)}
      >
        {drawing}
        {hover ? (
          <line className="stress-timeline-cursor" x1={hover.line} x2={hover.line} y1={PLOT_TOP - 4} y2={PLOT_BOTTOM} />
        ) : null}
        {hover?.dot ? <circle className="heart-timeline-dot" cx={hover.dot.x} cy={hover.dot.y} r={3.5} /> : null}
      </svg>
      {hover ? (
        <div
          className="stress-tip"
          style={{
            left: hover.x > width - 220 ? undefined : hover.x + 14,
            right: hover.x > width - 220 ? width - hover.x + 14 : undefined,
            top: Math.max(0, hover.y - 36)
          }}
          aria-hidden="true"
        >
          {hover.text}
        </div>
      ) : null}
    </div>
  );
}
