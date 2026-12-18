import { useLayoutEffect, useRef, useState } from "react";
import type { SleepNightStages, SleepStageInterval, SleepStageName } from "../../../electron/types";
import { mcpShortTextOr } from "../../mcp/mcpNotice";
import { formatSleepDurationMinutes, formatSleepPercent } from "../../training/formatters";
import { t } from "../../i18n/core";
import type { SleepStageSlice } from "../sleepStages";
import {
  NIGHT_AXIS_GAP as GUTTER_GAP,
  NIGHT_FRAME_LEFT as LEFT,
  NIGHT_FRAME_RIGHT as RIGHT,
  nightClock as clock,
  nightHourTicks,
  nightX,
  type NightWindow
} from "./nightFrame";
import { useI18n } from "../../i18n/useI18n";

interface SleepHypnogramProps {
  stages: SleepNightStages | null;
  loading: boolean;
  /** The span both of the night's charts are drawn over (`nightWindowOf`). */
  window?: NightWindow;
  /** The moment under the pointer, on either chart: a line through the lanes. */
  cursorAt?: number | null;
  /** The pointer is over the lanes themselves: the stretch it is in stands out. */
  pointed?: boolean;
  /**
   * Whether the stages say their own hours. The curve below carries the
   * night's one clock when it is drawn, or while it is on its way (it holds
   * its height meanwhile); only once it is known to have nothing to draw do the
   * stages need their own, under a curve that has shrunk to a line of text.
   */
  showClock: boolean;
  /**
   * The night's time in each stage, COROS's own figures: each beside its lane,
   * so the lanes are their own legend. Shown while the stages are on their way
   * and for a night COROS has no stages for, whose totals it still gave.
   */
  breakdown?: SleepStageSlice[];
}

/**
 * The night as COROS staged it (`querySleepStages`): a lane a stage, awake on
 * top and deep at the bottom as COROS's own card draws it, each stretch in its
 * stage's colour with a thin rule where the night stepped from one to the
 * next. Drawn on the night's frame (`nightFrame.ts`) — the curve's insets and
 * window — so an hour on one is the same hour on the other, with faint hour
 * rules through both. Each lane is named in the frame's left gutter and its
 * total stands in the right one; what a moment held is the night's readout
 * (`SleepNightTimeline`). Waiting, or with no stages, it keeps its height and
 * its gutters, so picking a night moves nothing under it.
 */

const LANES: SleepStageName[] = ["awake", "rem", "light", "deep"];
const LANE_HEIGHT = 24;
const LANE_GAP = 8;
const TOP = 4;
const LANES_BOTTOM = TOP + LANES.length * (LANE_HEIGHT + LANE_GAP) - LANE_GAP;
const CLOCK_Y = LANES_BOTTOM + 18;
/** The box with its own clock under the lanes, and without (the curve's below is the night's). */
const HEIGHT_WITH_CLOCK = CLOCK_Y + 6;
const HEIGHT = LANES_BOTTOM + 4;

function laneOf(stage: SleepStageName): number {
  const lane = LANES.indexOf(stage);
  // "off", "active" and "unclear" sit with awake: the watch did not call them sleep.
  return lane < 0 ? 0 : lane;
}

export function stageName(stage: SleepStageName): string {
  switch (stage) {
    case "rem":
      return t("sleep.stage.rem");
    case "light":
      return t("sleep.stage.light");
    case "deep":
      return t("sleep.stage.deep");
    case "awake":
      return t("sleep.stage.awake");
    default:
      return t("sleep.stages.unscored");
  }
}

/** The colour token a stage is drawn in; the unscored kinds take awake's. */
export function stageTone(stage: SleepStageName): string {
  return LANES[laneOf(stage)]!;
}

export function SleepHypnogram(props: SleepHypnogramProps) {
  useI18n();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const period = props.stages?.periods.find((item) => item.kind === "main");
  // "COROS has none" only when COROS answered so; not asked, not answered or
  // failed is said without blaming COROS (and without main's English error).
  const message = period
    ? undefined
    : props.loading
      ? t("sleep.stages.loading")
      : mcpShortTextOr(
          props.stages?.mcpState,
          t("sleep.stages.noneShort"),
          props.stages && !props.stages.error ? t("sleep.stages.none") : t("sleep.stages.noneShort")
        );

  return (
    <div
      className={`sleep-hypnogram${period ? "" : " is-empty"}`}
      ref={frameRef}
      style={{ height: props.showClock ? HEIGHT_WITH_CLOCK : HEIGHT }}
      aria-busy={!period && props.loading ? true : undefined}
    >
      <ul className="sleep-hypnogram-legend">
        {LANES.map((stage, lane) => {
          const slice = props.breakdown?.find((item) => item.key === stage);
          const name = stageName(stage);
          return (
            <li key={stage} style={{ top: TOP + lane * (LANE_HEIGHT + LANE_GAP), height: LANE_HEIGHT }}>
              <span className="sleep-hypnogram-name" style={{ width: LEFT - GUTTER_GAP }} title={name}>
                {name}
              </span>
              <span className="sleep-hypnogram-total" style={{ width: RIGHT - GUTTER_GAP }}>
                {slice?.minutes !== undefined ? (
                  <>
                    {formatSleepDurationMinutes(slice.minutes)}
                    {slice.percent !== undefined ? <> <em>{formatSleepPercent(slice.percent)}</em></> : null}
                  </>
                ) : (
                  "–"
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {period ? (
        <StagedNight
          width={width}
          intervals={period.intervals}
          periodStart={period.startLocal}
          periodEnd={period.endLocal}
          window={props.window ?? { start: period.startLocal, end: period.endLocal }}
          cursorAt={props.cursorAt ?? null}
          pointed={!!props.pointed}
          showClock={props.showClock}
        />
      ) : (
        <div
          className="sleep-hypnogram-empty"
          style={{ left: LEFT, right: RIGHT, top: TOP, height: LANES_BOTTOM - TOP }}
        >
          <p>{message}</p>
        </div>
      )}
    </div>
  );
}

function StagedNight({
  width,
  intervals: all,
  periodStart,
  periodEnd,
  window,
  cursorAt,
  pointed,
  showClock
}: {
  width: number;
  intervals: SleepStageInterval[];
  periodStart: number;
  periodEnd: number;
  window: NightWindow;
  cursorAt: number | null;
  pointed: boolean;
  showClock: boolean;
}) {
  const { start, end } = window;
  const x = (at: number) => nightX(at, window, width);
  const laneY = (lane: number) => TOP + lane * (LANE_HEIGHT + LANE_GAP);
  const intervals = all.filter((interval) => interval.endLocal > start && interval.startLocal < end);
  const ticks = nightHourTicks(window);
  const current =
    cursorAt === null ? undefined : intervals.find((item) => cursorAt >= item.startLocal && cursorAt < item.endLocal);

  return (
    <svg
      className={`sleep-hypnogram-svg${current && pointed ? " has-current" : ""}`}
      width={width}
      height={showClock ? HEIGHT_WITH_CLOCK : HEIGHT}
      role="img"
      aria-label={t("sleep.stages.aria", { start: clock(periodStart), end: clock(periodEnd) })}
    >
        {width > 0 ? (
          <>
            {/* Each lane a faint track under its blocks, so the four read as
                rows without a rule drawn through them. */}
            {LANES.map((stage, lane) => (
              <rect
                key={stage}
                className="sleep-hypnogram-lane"
                x={LEFT}
                y={laneY(lane)}
                width={Math.max(0, width - LEFT - RIGHT)}
                height={LANE_HEIGHT}
                rx={3}
              />
            ))}
            {ticks.map((tick) => (
              <line
                key={`hour-${tick}`}
                className="sleep-hypnogram-hour"
                x1={x(tick)}
                x2={x(tick)}
                y1={TOP}
                y2={LANES_BOTTOM}
              />
            ))}
            {intervals.slice(1).map((interval, index) => {
              const before = intervals[index]!;
              const from = laneOf(before.stage);
              const to = laneOf(interval.stage);
              if (from === to) return null;
              const at = x(interval.startLocal);
              return (
                <line
                  key={`step-${interval.startLocal}`}
                  className="sleep-hypnogram-step"
                  x1={at}
                  x2={at}
                  y1={laneY(Math.min(from, to)) + LANE_HEIGHT / 2}
                  y2={laneY(Math.max(from, to)) + LANE_HEIGHT / 2}
                />
              );
            })}
            {intervals.map((interval) => {
              const left = x(interval.startLocal);
              return (
                <rect
                  key={interval.startLocal}
                  className={`sleep-hypnogram-stage is-${stageTone(interval.stage)}${
                    interval === current ? " is-current" : ""
                  }`}
                  x={left}
                  y={laneY(laneOf(interval.stage))}
                  width={Math.max(1, x(interval.endLocal) - left)}
                  height={LANE_HEIGHT}
                  rx={3}
                />
              );
            })}
            {showClock
              ? ticks.map((tick) => {
                  // Centred on its hour, as the curve's are: the gutters take half a label.
                  return (
                    <text key={tick} className="sleep-hypnogram-tick" x={x(tick)} y={CLOCK_Y} textAnchor="middle">
                      {clock(tick)}
                    </text>
                  );
                })
              : null}
            {cursorAt !== null ? (
              <line
                className="sleep-night-cursor-line"
                x1={x(cursorAt)}
                x2={x(cursorAt)}
                y1={0}
                y2={LANES_BOTTOM + 4}
              />
            ) : null}
          </>
        ) : null}
    </svg>
  );
}
