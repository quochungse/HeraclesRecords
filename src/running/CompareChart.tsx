import { useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps
} from "recharts";
import { envelopeActivitySeries, smoothActivitySeries } from "../../electron/activitySeries";
import { withPausesRemoved } from "../../electron/activityMetrics";
import type { TrainingHubActivityDetail } from "../../electron/types";
import { OptionChips, OptionGroup } from "../components/OptionGroup";
import { t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import {
  availableActivityChannels,
  defaultSelectedChannels,
  withVerticalSpeed,
  type ActivityChannelKey,
  type ActivityChannelPoint
} from "../training/activityChannels";
import { activityAxisTicks, formatXLabel, formatXTick } from "../training/activityAxis";
import { axisUnit, formatAxisTick, formatChannelValue } from "../training/components/ActivitySeriesChart";
import { useChartColors } from "../training/useChartColors";
import { useUnitSystem } from "../units/UnitSystemProvider";
import { RunKey } from "./RepPairs";
import { alignByReps, paceAxis, type RepComparison } from "./runCompareModel";

type Alignment = "reps" | "elapsed" | "distance";

interface Reading {
  x: number;
  value: number;
}

/** Points drawn for each run. */
const MAX_POINTS = 700;
/** A reading this far from the pointer, as a share of the axis, is not under it. */
const REACH = 1 / 80;

const LINES = [
  { run: "b", stroke: "var(--compare-b)" },
  { run: "a", stroke: "var(--compare-a)" }
] as const;

/** Both runs' samples as the chart draws one run's: pauses out, smoothed. */
function useRunSeries(detail: TrainingHubActivityDetail): ActivityChannelPoint[] {
  return useMemo(
    () =>
      withVerticalSpeed(
        envelopeActivitySeries(
          smoothActivitySeries(withPausesRemoved(detail.series ?? [], detail.pauses)),
          MAX_POINTS
        )
      ),
    [detail]
  );
}

function nearest(readings: readonly Reading[], x: number, reach: number): number | undefined {
  let best: Reading | undefined;
  for (const reading of readings) {
    if (!best || Math.abs(reading.x - x) < Math.abs(best.x - x)) best = reading;
  }
  return best && Math.abs(best.x - x) <= reach ? best.value : undefined;
}

/**
 * One reading of both runs through the run, on one axis. Lined up rep by rep
 * where both have the same set, or by the clock, or by the distance.
 */
export function CompareChart({
  a,
  b,
  comparison,
  days,
  trail
}: {
  a: TrainingHubActivityDetail;
  b: TrainingHubActivityDetail;
  comparison: RepComparison;
  days: { a: string; b: string };
  trail: boolean;
}) {
  useI18n();
  const { colors } = useChartColors();
  const { unitSystem } = useUnitSystem();
  const motion = trail ? "trail" : "pace";
  const seriesA = useRunSeries(a);
  const seriesB = useRunSeries(b);
  const toOwnClock = useMemo(() => alignByReps(comparison), [comparison]);

  const channels = useMemo(() => {
    const other = new Set(availableActivityChannels(seriesB, motion).map((channel) => channel.key));
    return availableActivityChannels(seriesA, motion).filter((channel) => other.has(channel.key));
  }, [motion, seriesA, seriesB]);
  const [picked, setPicked] = useState<ActivityChannelKey | null>(null);
  const channel =
    channels.find((entry) => entry.key === picked) ??
    channels.find((entry) => entry.key === defaultSelectedChannels(channels, motion)[0]) ??
    channels[0];

  const alignments = useMemo(() => {
    const has = (key: "elapsed" | "distance") =>
      [seriesA, seriesB].every((series) => series.filter((point) => typeof point[key] === "number").length > 1);
    return [
      ...(toOwnClock && has("elapsed") ? (["reps"] as const) : []),
      ...(has("elapsed") ? (["elapsed"] as const) : []),
      ...(has("distance") ? (["distance"] as const) : [])
    ];
  }, [seriesA, seriesB, toOwnClock]);
  const [chosen, setChosen] = useState<Alignment | null>(null);
  const alignment = chosen && (alignments as readonly Alignment[]).includes(chosen) ? chosen : alignments[0];
  const axis = alignment === "distance" ? "distance" : "elapsed";

  const readings = useMemo(() => {
    const read = (series: readonly ActivityChannelPoint[], place: (x: number) => number): Reading[] =>
      channel
        ? series.flatMap((point) => {
            const x = point[axis];
            const value = point[channel.key];
            return typeof x === "number" && typeof value === "number" && Number.isFinite(value)
              ? [{ x: place(x), value }]
              : [];
          })
        : [];
    const own = (x: number) => x;
    return { a: read(seriesA, own), b: read(seriesB, alignment === "reps" && toOwnClock ? toOwnClock : own) };
  }, [alignment, axis, channel, seriesA, seriesB, toOwnClock]);

  // One row a reading, holding its own run's value alone: the two runs' samples
  // never fall on the same places, and each line bridges the other's rows.
  const rows = useMemo(
    () =>
      [
        ...readings.a.map(({ x, value }) => ({ x, a: value })),
        ...readings.b.map(({ x, value }) => ({ x, b: value }))
      ].sort((left, right) => left.x - right.x),
    [readings]
  );

  if (!channel || !alignment || readings.a.length < 2 || readings.b.length < 2) return null;

  const from = rows[0]!.x;
  const to = rows[rows.length - 1]!.x;
  const reach = (to - from) * REACH;
  const paces =
    channel.key === "pace" || channel.key === "adjustedPace"
      ? paceAxis([...readings.a, ...readings.b].map(({ value }) => value), unitSystem)
      : undefined;

  return (
    <section className="panel run-detail-panel compare-chart">
      <div className="compare-chart-head">
        <p className="running-eyebrow">{t("compare.chart.title")}</p>
        {alignments.length > 1 ? (
          <OptionGroup
            label={t("compare.chart.alignBy")}
            value={alignment}
            options={alignments.map((value) => ({
              value: value as Alignment,
              label:
                value === "reps"
                  ? t("compare.chart.byRep")
                  : value === "elapsed"
                    ? t("activity.m.time")
                    : t("activity.m.distance")
            }))}
            onChange={setChosen}
          />
        ) : null}
      </div>
      {/* Every channel in reach, one at a time: two lines of one are the comparison. */}
      <OptionChips
        label={t("compare.chart.channel")}
        values={[channel.key]}
        options={channels.map((entry) => ({ value: entry.key, label: entry.label }))}
        onToggle={setPicked}
      />
      <div className="compare-chart-keys">
        <RunKey run="a" day={days.a} />
        <RunKey run="b" day={days.b} />
        <span className="compare-chart-unit">
          {axisUnit(channel.key, unitSystem, motion)}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            domain={[from, to]}
            ticks={activityAxisTicks(from, to, axis, unitSystem)}
            tick={{ fill: colors.text, fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: colors.grid }}
            tickMargin={6}
            tickFormatter={(value: number) => formatXTick(axis, value, unitSystem)}
            minTickGap={24}
          />
          <YAxis
            domain={paces?.domain ?? ["auto", "auto"]}
            allowDataOverflow={paces !== undefined}
            ticks={paces?.ticks}
            reversed={channel.reversed ?? false}
            tick={{ fill: colors.text, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickCount={5}
            tickFormatter={(value: number) => formatAxisTick(channel.key, value, unitSystem, motion)}
          />
          {alignment === "reps" && comparison.kind === "paired"
            ? comparison.pairs.map(({ number, a: own, b: other }) =>
                own?.span && other ? (
                  <ReferenceArea
                    key={number}
                    x1={own.span.from}
                    x2={own.span.to}
                    fill={colors.text}
                    fillOpacity={0.07}
                    stroke="none"
                    label={{ value: number, position: "insideTop", fill: colors.text, fontSize: 11 }}
                  />
                ) : null
              )
            : null}
          {LINES.map(({ run, stroke }) => (
            <Line
              key={run}
              dataKey={run}
              type="linear"
              stroke={stroke}
              strokeWidth={1.6}
              strokeLinejoin="round"
              strokeLinecap="round"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
              connectNulls
            />
          ))}
          <Tooltip
            cursor={{ stroke: colors.text, strokeOpacity: 0.35, strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, label }: TooltipContentProps) => {
              if (!active || label === undefined) return null;
              const x = Number(label);
              return (
                <div className="training-chart-tooltip">
                  <span className="training-chart-tooltip-label">{formatXLabel(axis, x, unitSystem)}</span>
                  <ul className="training-chart-tooltip-rows">
                    {(["a", "b"] as const).map((run) => {
                      const value = nearest(readings[run], x, reach);
                      return (
                        <li key={run} className="training-chart-tooltip-row">
                          <RunKey run={run} day={days[run]} />
                          <strong>
                            {value === undefined ? "—" : formatChannelValue(channel.key, value, unitSystem, motion)}
                          </strong>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
      {alignment === "reps" ? <p className="compare-note">{t("compare.chart.repNote")}</p> : null}
    </section>
  );
}
