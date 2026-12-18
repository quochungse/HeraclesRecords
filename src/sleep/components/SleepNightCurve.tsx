import { memo, useLayoutEffect, useMemo, useRef } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  XAxis,
  YAxis
} from "recharts";
import { Loader2 } from "lucide-react";
import { trainingChartMargin } from "../../training/chartConfig";
import { useChartColors } from "../../training/useChartColors";
import { mcpShortTextOr } from "../../mcp/mcpNotice";
import type { XAxisTickContentProps } from "recharts";
import type { SleepNightSeries } from "../../../electron/types";
import { t } from "../../i18n/core";
import type { NightHeartPoint } from "../useSleepNightHeart";
import { BRIDGED_HEART_MINUTES } from "../../../electron/stressHeartParser";
import {
  NIGHT_AXIS_GAP,
  NIGHT_FRAME_LEFT,
  NIGHT_FRAME_RIGHT,
  nightClock as formatClock,
  nightHourTicks,
  nightWindowOf,
  type NightWindow
} from "./nightFrame";

interface SleepNightCurveProps {
  series: SleepNightSeries | null;
  loading: boolean;
  /**
   * The heart rate a minute over the days the night touches
   * (`useSleepNightHeart`); the curve draws what falls in its window.
   */
  heart?: readonly NightHeartPoint[] | null;
  heartLoading?: boolean;
  /** The span both of the night's charts are drawn over (`nightWindowOf`). */
  window?: NightWindow;
  /** The moment under the pointer, on either chart: a line through the plot. */
  cursorAt?: number | null;
}

interface HrvRow {
  at: number;
  hrv: number;
}

interface HeartRow {
  at: number;
  /** Null where the readings stop for longer than `BRIDGED_HEART_MINUTES`: the line breaks there. */
  hr: number | null;
}

/**
 * An hour label, centred on its hour: on the hour rule the stages above draw,
 * at either end of the night as in its middle. The frame's gutters are wide
 * enough to take half a label at the plot's edge, so none is pinned inward —
 * a pinned "23:00" stood beside its hour, not on it, and read as the two
 * charts' clocks disagreeing.
 */
function HourTick({
  x,
  y,
  payload,
  fill
}: Pick<XAxisTickContentProps, "x" | "y" | "payload"> & {
  fill: string;
}) {
  return (
    <text x={x} y={y} dy="0.71em" textAnchor="middle" fill={fill} fontSize={11}>
      {formatClock(Number(payload?.value))}
    </text>
  );
}

/** The chart's height, and the clock under the plot: together they place the cursor's line. */
const CHART_HEIGHT = 164;
/** The clock, and under it a row for each axis's unit. */
const X_AXIS_HEIGHT = 34;
const PLOT_HEIGHT = CHART_HEIGHT - trainingChartMargin.top - trainingChartMargin.bottom - X_AXIS_HEIGHT;
/**
 * Each axis's unit at the foot of its column, on the row under the clock: on
 * the clock's own line it met half an hour label wherever an hour fell near
 * the plot's edge, which the gutter it shares has to take.
 */
const UNIT_TOP = trainingChartMargin.top + PLOT_HEIGHT + 22;

/** The heart rate a minute inside the window, broken wherever the readings stop for longer than a bridge. */
export function heartRows(points: readonly NightHeartPoint[], window: NightWindow): HeartRow[] {
  const rows: HeartRow[] = [];
  let previous: number | undefined;
  const bridge = BRIDGED_HEART_MINUTES * 60_000;
  for (const point of points) {
    if (point.localAt < window.start || point.localAt > window.end) continue;
    if (previous !== undefined && bridge < point.localAt - previous) {
      rows.push({ at: (previous + point.localAt) / 2, hr: null });
    }
    rows.push({ at: point.localAt, hr: point.bpm });
    previous = point.localAt;
  }
  return rows;
}

/**
 * The night, sample by sample.
 *
 * HRV, which climbs as the body settles, and the heart rate a minute
 * (`queryHeartRateTimeSeries`), which falls with it and jumps at every stir —
 * the two the stages above are read against. Heart rate is drawn as read, never
 * smoothed, and breaks where the readings stop. The stages are drawn above it
 * (`SleepHypnogram`) on the same frame, and this curve's clock is the night's
 * one: what a moment held is the night's readout (`SleepNightTimeline`), so the
 * chart has no tooltip of its own, only the cursor's line drawn over it.
 *
 * Stress stays in the night's series for Coach; the curve draws the heart rate
 * in its place.
 */
export function SleepNightCurve({
  series,
  loading,
  heart = null,
  heartLoading = false,
  window,
  cursorAt = null
}: SleepNightCurveProps) {
  const { colors, metrics } = useChartColors();
  const box = useRef<HTMLDivElement | null>(null);
  // The height this box settled at last, so the wait for a night's samples
  // holds the space rather than dropping it.
  //
  // The three states are three sizes — a chart is 210px of plot plus its
  // heading, an answered "no samples" is a short dashed strip — and swapping
  // through the short one on the way between two charts bounced the page under
  // it by 156px. Holding the last settled height means a selection moves the
  // layout once, when the new night turns out to be a different size, and never
  // on the way there. It cannot be a constant: which size to hold depends on
  // what was on screen, and a fixed one would invent the bounce in the other
  // direction, between two nights that both have no samples.
  const settledHeight = useRef<number | undefined>(undefined);
  const frame = window ?? (series ? nightWindowOf(series, null) : undefined);
  const frameStart = frame?.start;
  const frameEnd = frame?.end;
  const hrvRows = useMemo<HrvRow[]>(
    () => (series ? series.hrv.map((point) => ({ at: point.localAt, hrv: point.value })) : []),
    [series]
  );
  const hrRows = useMemo(
    () =>
      heart && frameStart !== undefined && frameEnd !== undefined
        ? heartRows(heart, { start: frameStart, end: frameEnd })
        : [],
    [heart, frameStart, frameEnd]
  );
  const hasHrv = hrvRows.length > 0;
  const hasHr = hrRows.some((row) => row.hr !== null);
  // Waiting on the heart rate holds the box only while there is nothing else to draw.
  const waiting = loading || (heartLoading && !hasHrv);

  // Keyed to the two things that change the box's size. Left with no
  // dependency list it forced a layout on every render of the detail pane,
  // which is every hover and every selection, to re-read a number that had not
  // moved.
  useLayoutEffect(() => {
    if (!waiting && box.current) {
      settledHeight.current = box.current.getBoundingClientRect().height;
    }
  }, [waiting, series, hasHr]);

  if (waiting) {
    return (
      <div
        ref={box}
        className="sleep-curve is-empty"
        style={{ minHeight: settledHeight.current }}
        aria-busy="true"
      >
        <Loader2 className="spin" size={16} aria-hidden="true" />
        <p>{t("sleep.curve.loading")}</p>
      </div>
    );
  }

  if (!frame || (!hasHrv && !hasHr)) {
    return (
      <div ref={box} className="sleep-curve is-empty">
        <p>
          {/* This night's own error first, then the server, then the
              seven-day limit COROS keeps these under. */}
          {series?.error ??
            mcpShortTextOr(
              series?.mcpState,
              t("sleep.curve.noSamplesShort"),
              t("sleep.curve.noSamples")
            )}
        </p>
      </div>
    );
  }

  const span = Math.max(1, frame.end - frame.start);
  const inside = cursorAt !== null && cursorAt >= frame.start && cursorAt <= frame.end;

  // No heading line: the window and the night's HRV are in the header above,
  // and saying them twice is what this line used to do. The figure keeps the
  // window as its name.
  return (
    <div
      ref={box}
      className="sleep-curve"
      role="figure"
      aria-label={`${t("sleep.curve.across")} ${formatClock(frame.start)} – ${formatClock(frame.end)}`}
    >
      {/* Each axis's unit at the foot of its column, on the axis's line: what
          the numbers count; the readout names the lines. */}
      <div className="sleep-curve-plot">
        <div className="sleep-curve-stage">
          <CurveChart
            hrvRows={hrvRows}
            hrRows={hasHr ? hrRows : EMPTY_HEART}
            start={frame.start}
            end={frame.end}
            normalLow={series?.assessment?.normalLow}
            normalHigh={series?.assessment?.normalHigh}
            colors={colors}
            hrvBand={metrics.hrv.soft}
          />
          {inside ? (
            // A line of its own over the chart, so a moving cursor redraws a
            // line and not the chart. The plot runs between the frame's insets.
            <span
              className="sleep-night-cursor-rule"
              aria-hidden="true"
              style={{
                left: `calc(${NIGHT_FRAME_LEFT}px + (100% - ${NIGHT_FRAME_LEFT + NIGHT_FRAME_RIGHT}px) * ${
                  (cursorAt - frame.start) / span
                })`,
                top: trainingChartMargin.top,
                height: PLOT_HEIGHT
              }}
            />
          ) : null}
        </div>
        {hasHr ? (
          <span className="sleep-curve-unit is-hr" style={{ top: UNIT_TOP, width: NIGHT_FRAME_LEFT - NIGHT_AXIS_GAP }}>
            {t("sleep.curve.hrAxis")}
          </span>
        ) : null}
        {hasHrv ? (
          <span className="sleep-curve-unit is-hrv" style={{ top: UNIT_TOP, width: NIGHT_FRAME_RIGHT - NIGHT_AXIS_GAP }}>
            {t("sleep.curve.hrvAxis")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const EMPTY_HEART: HeartRow[] = [];

/**
 * The heart rate's axis on round beats: the night's readings with room either
 * side, out to the tens, marked every ten or twenty so it holds four marks or so.
 */
export interface AxisScale {
  low: number;
  high: number;
  ticks: number[];
}

export function heartScale(rows: readonly HeartRow[]): AxisScale | undefined {
  const read = rows.flatMap((row) => (row.hr === null ? [] : [row.hr]));
  if (read.length === 0) return undefined;
  const low = Math.max(0, Math.floor((Math.min(...read) - 2) / 10) * 10);
  const top = Math.ceil((Math.max(...read) + 2) / 10) * 10;
  const step = top - low > 40 ? 20 : 10;
  const high = low + Math.ceil((top - low) / step) * step;
  const ticks: number[] = [];
  for (let tick = low; tick <= high; tick += step) ticks.push(tick);
  return { low, high, ticks };
}

/** Round steps for the HRV axis, smallest first. */
const HRV_STEPS = [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100];

/**
 * The HRV axis in as many steps as the heart rate's, so both axes' numbers
 * stand on the same grid lines: the smallest round step whose span from a
 * round floor holds the night's readings and COROS's normal band.
 */
export function hrvScale(values: readonly number[], intervals: number): AxisScale | undefined {
  if (values.length === 0 || intervals < 1) return undefined;
  const min = Math.min(...values) - 2;
  const max = Math.max(...values) + 2;
  const step =
    HRV_STEPS.find((candidate) => Math.max(0, Math.floor(min / candidate) * candidate) + intervals * candidate >= max) ??
    Math.ceil(max / intervals / 100) * 100;
  const low = Math.max(0, Math.floor(min / step) * step);
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => low + index * step);
  return { low, high: ticks[ticks.length - 1]!, ticks };
}

/**
 * The chart itself, drawn again only when the night or its colours change —
 * never for the cursor. Its axis columns are sized so the plot stands on the
 * night's frame (`NIGHT_FRAME_LEFT`, `NIGHT_FRAME_RIGHT`). Each line brings its
 * own rows: HRV every ten minutes or so, the heart rate every minute.
 */
const CurveChart = memo(function CurveChart({
  hrvRows,
  hrRows,
  start,
  end,
  normalLow,
  normalHigh,
  colors,
  hrvBand
}: {
  hrvRows: HrvRow[];
  hrRows: HeartRow[];
  start: number;
  end: number;
  normalLow?: number;
  normalHigh?: number;
  colors: ReturnType<typeof useChartColors>["colors"];
  hrvBand: string;
}) {
  const ticks = nightHourTicks({ start, end });
  const hasHrv = hrvRows.length > 0;
  const hasHr = hrRows.length > 0;
  const beats = heartScale(hrRows);
  const hrvValues = hrvRows.map((row) => row.hrv);
  if (normalLow !== undefined && normalHigh !== undefined) hrvValues.push(normalLow, normalHigh);
  const hrvAxis = hasHrv ? hrvScale(hrvValues, beats ? beats.ticks.length - 1 : 4) : undefined;
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <ComposedChart margin={trainingChartMargin}>
        {/* An hour rule down the plot as through the stages above, so the
            two read as one night. */}
        <CartesianGrid yAxisId={hasHr ? "hr" : "hrv"} stroke={colors.grid} strokeDasharray="3 6" />

        {/* COROS's own normal band, so a reading is judged against its
            baseline rather than against the shape of one night. */}
        {hasHrv && normalLow !== undefined && normalHigh !== undefined ? (
          <ReferenceArea
            yAxisId="hrv"
            y1={normalLow}
            y2={normalHigh}
            fill={hrvBand}
            fillOpacity={0.6}
            stroke="none"
          />
        ) : null}

        <XAxis
          dataKey="at"
          type="number"
          scale="time"
          domain={[start, end]}
          allowDataOverflow
          ticks={ticks}
          height={X_AXIS_HEIGHT}
          // Every hour, the edge ones too, which recharts would otherwise drop
          // as overflowing: the gutters have room for them.
          interval={0}
          tick={({ x, y, payload }) => (
            <HourTick x={x} y={y} payload={payload} fill={colors.text} />
          )}
          stroke={colors.text}
          tickLine={false}
          axisLine={false}
          fontSize={11}
        />
        {/* The heart rate on the left, HRV on the right, each axis's unit
            under its column beside the clock. */}
        <YAxis
          yAxisId="hr"
          stroke={colors.text}
          tickLine={false}
          axisLine={false}
          width={NIGHT_FRAME_LEFT - trainingChartMargin.left}
          domain={beats ? [beats.low, beats.high] : undefined}
          ticks={beats?.ticks}
          allowDecimals={false}
          tick={hasHr}
          fontSize={11}
        />
        <YAxis
          yAxisId="hrv"
          orientation="right"
          stroke={colors.text}
          tickLine={false}
          axisLine={false}
          width={NIGHT_FRAME_RIGHT - trainingChartMargin.right}
          fontSize={11}
          tick={hasHrv}
          domain={hrvAxis ? [hrvAxis.low, hrvAxis.high] : undefined}
          ticks={hrvAxis?.ticks}
          allowDecimals={false}
        />

        {hasHr ? (
          <Line
            yAxisId="hr"
            className="sleep-curve-hr"
            data={hrRows}
            type="linear"
            dataKey="hr"
            name={t("sleep.curve.hr")}
            // The heart rate's own red (`--heart-rate`, as on the Heart rate
            // screen), which follows the theme: the layer's `color`, set in
            // sleep.css, is what `currentColor` reads.
            stroke="currentColor"
            strokeWidth={1}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        ) : null}
        {hasHrv ? (
          <Line
            yAxisId="hrv"
            className="sleep-curve-hrv"
            data={hrvRows}
            type="monotone"
            dataKey="hrv"
            name="HRV"
            // `--sleep-hrv`, the header's HRV figure's colour in both themes.
            stroke="currentColor"
            strokeWidth={1.75}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        ) : null}
      </ComposedChart>
    </ResponsiveContainer>
  );
});
