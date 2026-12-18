import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { SleepNightSeries, SleepNightStages } from "../../../electron/types";
import { formatSleepDurationMinutes } from "../../training/formatters";
import { t } from "../../i18n/core";
import { useI18n } from "../../i18n/useI18n";
import type { SleepStageSlice } from "../sleepStages";
import type { NightHeartPoint } from "../useSleepNightHeart";
import { SleepHypnogram, stageName, stageTone } from "./SleepHypnogram";
import { SleepNightCurve } from "./SleepNightCurve";
import { HEART_TOLERANCE_MS, nearestSample, nightAtX, nightClock, nightWindowOf } from "./nightFrame";

interface SleepNightTimelineProps {
  happenDay: string;
  series: SleepNightSeries | null;
  seriesLoading: boolean;
  stages: SleepNightStages | null | undefined;
  stagesLoading: boolean;
  /** The heart rate a minute across the days the night touches. */
  heart: readonly NightHeartPoint[] | null;
  heartLoading: boolean;
  /** The night's own window, from its record: the frame when nothing else has answered. */
  bounds?: { startLocal: number; endLocal: number };
  /** The night's stage totals, COROS's own, beside the lanes. */
  breakdown: SleepStageSlice[];
}

interface Cursor {
  at: number;
  /** The pointer, from the frame's top left: where the readout stands. */
  x: number;
  y: number;
  /** The chart under the pointer, whose figures the readout states. */
  over: "stages" | "curve";
}

/** How far the readout keeps from the pointer, and from the frame's right edge. */
const READOUT_GAP = 14;
const READOUT_ROOM = 230;

/**
 * The night's two charts, apart but on one clock: the stages over the heart
 * rate and HRV, on one frame and one window (`nightWindowOf`), so an hour
 * stands at the same x on both and the curve's clock is the night's. A pointer
 * over either draws its moment as a line through both, to read one against the
 * other, and a readout of the chart it is over only — the stage it was in, or
 * the nearest heart rate and HRV.
 */
export function SleepNightTimeline({
  happenDay,
  series,
  seriesLoading,
  stages,
  stagesLoading,
  heart,
  heartLoading,
  bounds,
  breakdown
}: SleepNightTimelineProps) {
  useI18n();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [cursor, setCursor] = useState<Cursor | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // Only this night's: a series or stages still on screen from the night before
  // must not lend their window.
  const ownSeries = !seriesLoading && series?.happenDay === happenDay ? series : null;
  const ownStages = stages?.happenDay === happenDay ? stages : null;
  // Kept across a moving pointer: two days of heart rate a minute are filtered once, not per move.
  const boundsStart = bounds?.startLocal;
  const boundsEnd = bounds?.endLocal;
  const window = useMemo(
    () =>
      nightWindowOf(
        ownSeries,
        ownStages,
        boundsStart !== undefined && boundsEnd !== undefined ? { startLocal: boundsStart, endLocal: boundsEnd } : undefined
      ),
    [ownSeries, ownStages, boundsStart, boundsEnd]
  );
  const heartInWindow = useMemo(
    () =>
      !heartLoading && heart && window
        ? heart.filter((point) => point.localAt >= window.start && point.localAt <= window.end)
        : [],
    [heartLoading, heart, window]
  );
  const hrvDrawn = !!ownSeries && ownSeries.hrv.length > 0;
  const curveDrawn = hrvDrawn || heartInWindow.length > 0;
  // As the curve decides it: waiting on its samples, or on the heart rate with no HRV to draw.
  const curveWaiting = seriesLoading || (heartLoading && !hrvDrawn);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const chart = (event.target as Element | null)?.closest?.(".sleep-hypnogram, .sleep-curve");
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const at = chart && window ? nightAtX(x, window, box.width) : null;
    setCursor(
      at === null || !chart
        ? null
        : { at, x, y, over: chart.classList.contains("sleep-hypnogram") ? "stages" : "curve" }
    );
  }

  return (
    <div
      className="sleep-night-timeline"
      ref={frameRef}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setCursor(null)}
    >
      <SleepHypnogram
        stages={ownStages}
        loading={stagesLoading}
        window={window}
        cursorAt={cursor?.at ?? null}
        pointed={cursor?.over === "stages"}
        showClock={!curveDrawn && !curveWaiting}
        breakdown={breakdown}
      />
      <SleepNightCurve
        series={series}
        loading={seriesLoading}
        heart={heart}
        heartLoading={heartLoading}
        window={window}
        cursorAt={cursor?.at ?? null}
      />
      {cursor ? (
        <NightReadout
          cursor={cursor}
          width={width}
          series={ownSeries}
          heart={heartInWindow}
          stages={ownStages}
          hrvColor="var(--sleep-hrv)"
          hrColor="var(--heart-rate)"
        />
      ) : null}
    </div>
  );
}

interface ReadoutRow {
  key: string;
  label: string;
  color: string;
  value: string;
  note?: string;
}

function NightReadout({
  cursor,
  width,
  series,
  heart,
  stages,
  hrvColor,
  hrColor
}: {
  cursor: Cursor;
  width: number;
  series: SleepNightSeries | null;
  heart: readonly NightHeartPoint[];
  stages: SleepNightStages | null;
  hrvColor: string;
  hrColor: string;
}) {
  const rows: ReadoutRow[] = [];
  if (cursor.over === "stages") {
    const main = stages?.periods.find((period) => period.kind === "main");
    const stretch = main?.intervals.find((item) => cursor.at >= item.startLocal && cursor.at < item.endLocal);
    if (stretch) {
      rows.push({
        key: "stage",
        label: stageName(stretch.stage),
        color: `var(--sleep-${stageTone(stretch.stage)})`,
        value: formatSleepDurationMinutes((stretch.endLocal - stretch.startLocal) / 60_000),
        note: `${nightClock(stretch.startLocal)}–${nightClock(stretch.endLocal)}`
      });
    }
  } else {
    if (heart.length > 0) {
      // A minute's reading stands at the minute's middle: off by more than half
      // a minute, it is another minute's, and says which.
      const beat = nearestSample(heart, cursor.at, HEART_TOLERANCE_MS);
      rows.push({
        key: "hr",
        label: t("sleep.curve.hr"),
        color: hrColor,
        value: beat ? t("sleep.curve.bpmValue", { bpm: beat.point.bpm }) : t("sleep.curve.noSample"),
        note:
          beat && beat.offsetMs > 30_000 ? t("sleep.curve.at", { time: nightClock(beat.point.minuteAt) }) : undefined
      });
    }
    if (series && series.hrv.length > 0) {
      const hrv = nearestSample(series.hrv, cursor.at);
      rows.push({
        key: "hrv",
        label: t("sleep.curve.hrv"),
        color: hrvColor,
        value: hrv ? t("sleep.curve.msValue", { ms: Math.round(hrv.point.value) }) : t("sleep.curve.noSample"),
        note: hrv && hrv.offsetMs >= 60_000 ? t("sleep.curve.at", { time: hrv.point.clock }) : undefined
      });
    }
  }
  if (rows.length === 0) return null;

  const flip = cursor.x > width - READOUT_ROOM;
  return (
    <div
      className="sleep-night-readout"
      style={{
        left: flip ? undefined : cursor.x + READOUT_GAP,
        right: flip ? width - cursor.x + READOUT_GAP : undefined,
        top: Math.max(0, cursor.y - 24)
      }}
      aria-hidden="true"
    >
      <div className="training-chart-tooltip">
        <span
          className="training-chart-tooltip-accent"
          style={{
            background:
              cursor.over === "stages" ? rows[0]!.color : `linear-gradient(90deg, ${hrColor}, ${hrvColor})`
          }}
        />
        <p className="training-chart-tooltip-label">{nightClock(cursor.at)}</p>
        <ul className="training-chart-tooltip-rows">
          {rows.map((row) => (
            <li key={row.key} className="training-chart-tooltip-row">
              <span className="training-chart-tooltip-key">
                <i style={{ background: row.color }} />
                {row.label}
                {row.note ? <em className="sleep-curve-tooltip-taken">{row.note}</em> : null}
              </span>
              <strong>{row.value}</strong>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
