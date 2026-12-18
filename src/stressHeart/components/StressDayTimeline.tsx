import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { STRESS_SLOTS_PER_DAY, stressLevelOf } from "../../../electron/stressHeartParser";
import type { StressDaySeries } from "../../../electron/types";
import { useI18n } from "../../i18n/useI18n";
import {
  MINUTES_PER_SLOT,
  clockOf,
  lastReadingSlot,
  type LanePiece,
  type LaneSession
} from "../stressHeartModel";
import { stressLevelName } from "../stressLevelNames";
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

interface StressDayTimelineProps {
  series: StressDaySeries | undefined;
  sleep: LanePiece[];
  sessions: LaneSession[];
  /** A day still being lived: the readings stop at the last one, not at midnight. */
  live: boolean;
}

interface Hover {
  x: number;
  y: number;
  text: string;
  /** Where the cursor's line stands: the reading's slot, else the pointer. */
  line: number;
}

/**
 * A day of stress readings, one bar every five minutes in its level's colour,
 * over a line of what the day held — the sleep around it and the sessions in
 * it, each with its mark — and the clock under that. The line is dotted where
 * nothing was read: COROS reads stress only while the wearer is still, so the
 * gaps are the sessions and the hours the watch was off.
 *
 * Drawn by hand rather than through the chart library: 288 bars a level each
 * over a line of states is not a chart Recharts has.
 */
export function StressDayTimeline({ series, sleep, sessions, live }: StressDayTimelineProps) {
  const { t, locale } = useI18n();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Hover | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const plotWidth = Math.max(0, width - LEFT - RIGHT);
  const x = (minute: number) => LEFT + (minute / DAY_MINUTES) * plotWidth;
  const y = (value: number) => PLOT_BOTTOM - (value / 100) * (PLOT_BOTTOM - PLOT_TOP);
  const lastSlot = lastReadingSlot(series);
  const until = live ? lastSlot + 1 : STRESS_SLOTS_PER_DAY;

  const drawing = useMemo(() => {
    if (width === 0) return null;
    const slotWidth = plotWidth / STRESS_SLOTS_PER_DAY;
    const measuredAt = (minute: number) => {
      const reading = series?.slots[Math.floor(minute / MINUTES_PER_SLOT)];
      return reading !== null && reading !== undefined;
    };
    return (
      <>
        {laneShades({ x, sleep, sessions })}

        {[0, 25, 50, 75, 100].map((value) => (
          <g key={value}>
            <line
              className={value === 0 ? "stress-timeline-axis" : "stress-timeline-grid"}
              x1={LEFT}
              x2={width - RIGHT}
              y1={y(value)}
              y2={y(value)}
            />
            <text className="stress-timeline-tick" x={LEFT - 8} y={y(value) + 4} textAnchor="end">
              {value}
            </text>
          </g>
        ))}

        {series
          ? series.slots.map((value, slot) =>
              value === null ? null : (
                <rect
                  key={slot}
                  className={`stress-timeline-bar is-${stressLevelOf(value)}`}
                  x={x(slot * MINUTES_PER_SLOT) + 0.3}
                  y={y(value)}
                  width={Math.max(0.8, slotWidth - 0.6)}
                  height={PLOT_BOTTOM - y(value)}
                />
              )
            )
          : null}

        {laneMarks({
          x,
          sleep,
          sessions,
          measuredAt,
          untilMinute: Math.max(0, until) * MINUTES_PER_SLOT,
          stepMinutes: MINUTES_PER_SLOT
        })}

        {live && lastSlot >= 0 ? (
          <g>
            <line
              className="stress-timeline-now"
              x1={x(until * MINUTES_PER_SLOT)}
              x2={x(until * MINUTES_PER_SLOT)}
              y1={PLOT_TOP - 4}
              y2={PLOT_BOTTOM}
            />
            <text
              className="stress-timeline-tick"
              x={x(until * MINUTES_PER_SLOT) + (until > STRESS_SLOTS_PER_DAY * 0.8 ? -6 : 6)}
              y={PLOT_TOP + 8}
              textAnchor={until > STRESS_SLOTS_PER_DAY * 0.8 ? "end" : "start"}
            >
              {t("stress.timeline.lastReading", { time: clockOf(lastSlot * MINUTES_PER_SLOT) })}
            </text>
          </g>
        ) : null}
      </>
    );
    // x and y read nothing but the width-derived numbers named here.
  }, [width, plotWidth, series, sleep, sessions, live, until, lastSlot, t, locale]);

  function describe(minute: number, onLine: boolean): string | null {
    const lane = onLine ? describeLane(minute, sleep, sessions) : null;
    if (lane) return lane;
    const slot = Math.min(STRESS_SLOTS_PER_DAY - 1, Math.floor(minute / MINUTES_PER_SLOT));
    if (live && slot >= until) return null;
    const value = series?.slots[slot] ?? null;
    if (value === null) return t("stress.tip.notMeasured", { time: clockOf(slot * MINUTES_PER_SLOT) });
    return t("stress.tip.reading", {
      time: clockOf(slot * MINUTES_PER_SLOT),
      value,
      level: stressLevelName(stressLevelOf(value))
    });
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const py = event.clientY - box.top;
    const onLine = Math.abs(py - LINE_Y) <= BADGE_R + 4;
    if (px < LEFT || px > width - RIGHT || (py > PLOT_BOTTOM && !onLine)) {
      setHover(null);
      return;
    }
    const minute = ((px - LEFT) / plotWidth) * DAY_MINUTES;
    const text = describe(minute, onLine);
    const slot = Math.min(STRESS_SLOTS_PER_DAY - 1, Math.floor(minute / MINUTES_PER_SLOT));
    const line = onLine ? px : x((slot + 0.5) * MINUTES_PER_SLOT);
    setHover(text ? { x: px, y: py, text, line } : null);
  }

  return (
    <div className="stress-timeline" ref={frameRef}>
      <svg
        className="stress-timeline-svg"
        width={width}
        height={LANE_HEIGHT}
        role="img"
        aria-label={t("stress.timeline.aria")}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHover(null)}
      >
        {drawing}
        {hover ? (
          <line className="stress-timeline-cursor" x1={hover.line} x2={hover.line} y1={PLOT_TOP - 4} y2={PLOT_BOTTOM} />
        ) : null}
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
