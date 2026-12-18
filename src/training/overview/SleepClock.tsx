import { memo, useMemo, useState, type PointerEvent } from "react";
import type { SleepStageName, SleepStagePeriod, TrainingHubSleepRecord } from "../../../electron/types";
import { stageName, stageTone } from "../../sleep/components/SleepHypnogram";
import { nightClock } from "../../sleep/components/nightFrame";
import { sleepScoreLabel, sleepScoreTone } from "../../sleep/sleepScore";
import { formatSleepClockRange, formatSleepDurationMinutes } from "../formatters";
import { getIntlLocale, t } from "../../i18n/core";

/**
 * Last night on a twelve-hour watch face: the night is the stretch of the dial
 * from falling asleep to waking, a tick every two minutes, longer the deeper
 * the sleep (awake at the rim, deep reaching in), in its stage's colour. A
 * brief wake keeps its tick: of a tick's two minutes the shallower is drawn
 * (`stretchOfTick`), and the pointer reads the same stretch.
 *
 * The middle holds the score and its band in a small line, the time asleep,
 * and the night's clock. A pointer on the face reads the moment its angle
 * names, as a hand would: the middle gives way to that moment's stage and
 * stretch, and the other stretches step back.
 *
 * Without stages (none yet, or none from COROS) the night's window from the
 * sleep record stands as plain ticks at the rim. A night past twelve hours
 * would lap the face; its stages past the twelfth hour are left off.
 */

/** The face is drawn on 220 units; the box sets its size. */
const SIZE = 220;
const C = SIZE / 2;
const RIM = 95;
const FACE_MINUTES = 720;
const TICK_MINUTES = 2;
const QUARTERS = [12, 3, 6, 9];
/** How far a stage's tick reaches in from the rim. */
const REACH: Record<"awake" | "rem" | "light" | "deep", number> = { awake: 6, rem: 14, light: 22, deep: 31 };
/** Shallowest first, for picking a tick's stage. */
const DEPTH: Record<string, number> = { awake: 0, rem: 1, light: 2, deep: 3 };
/** A pointer nearer the middle than this reads nothing: that is where the words are. */
const READ_FROM = 28;

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;

function point(radius: number, angle: number): [number, number] {
  return [C + radius * Math.sin(angle), C - radius * Math.cos(angle)];
}

function angleOfMinute(minuteOfDay: number): number {
  return ((((minuteOfDay % FACE_MINUTES) + FACE_MINUTES) % FACE_MINUTES) / FACE_MINUTES) * 2 * Math.PI;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function Radial({ from, to, angle, className }: { from: number; to: number; angle: number; className?: string }) {
  const [x1, y1] = point(from, angle);
  const [x2, y2] = point(to, angle);
  return <line className={className} x1={round(x1)} y1={round(y1)} x2={round(x2)} y2={round(y2)} />;
}

interface Stretch {
  stage: SleepStageName;
  /** Minutes from the night's start. */
  from: number;
  to: number;
  startLocal: number;
  endLocal: number;
}

interface Night {
  /** The night's start as a minute of its day. */
  startMinute: number;
  minutes: number;
  stretches: Stretch[];
}

function nightOfPeriod(period: SleepStagePeriod): Night {
  const startMinute = Math.floor(period.startLocal / MINUTE_MS) % DAY_MINUTES;
  const minutes = Math.min(FACE_MINUTES, Math.round((period.endLocal - period.startLocal) / MINUTE_MS));
  const stretches = period.intervals
    .map((interval) => ({
      stage: interval.stage,
      from: (interval.startLocal - period.startLocal) / MINUTE_MS,
      to: (interval.endLocal - period.startLocal) / MINUTE_MS,
      startLocal: interval.startLocal,
      endLocal: interval.endLocal
    }))
    .filter((stretch) => stretch.to > stretch.from && stretch.from < minutes);
  return { startMinute, minutes, stretches };
}

function minuteOfClock(clock: string | undefined): number | undefined {
  const match = clock ? /^(\d{1,2}):(\d{2})/.exec(clock) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

/** The record's own window, for a night drawn without its stages. */
function nightOfRecord(record: TrainingHubSleepRecord): Night | undefined {
  const startMinute = minuteOfClock(record.sleepStart);
  const minutes = record.windowMinutes;
  if (startMinute === undefined || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) {
    return undefined;
  }
  return { startMinute, minutes: Math.min(FACE_MINUTES, Math.round(minutes)), stretches: [] };
}

function stretchAt(stretches: readonly Stretch[], minute: number): number {
  return stretches.findIndex((stretch) => minute >= stretch.from && minute < stretch.to);
}

/**
 * The stretch a tick stands for: of its two minutes the shallower stage, so a
 * brief wake keeps its tick. The pointer reads through this too, so what it
 * names is what is drawn under it. -1 for a tick with no stage.
 */
function stretchOfTick(stretches: readonly Stretch[], minute: number): number {
  const first = Math.floor(minute / TICK_MINUTES) * TICK_MINUTES;
  const candidates = [stretchAt(stretches, first), stretchAt(stretches, first + 1)].filter((index) => index >= 0);
  if (candidates.length === 0) return -1;
  return candidates.reduce((best, next) =>
    DEPTH[stageTone(stretches[next]!.stage)]! < DEPTH[stageTone(stretches[best]!.stage)]! ? next : best
  );
}

function reachOf(stage: SleepStageName): number {
  return REACH[stageTone(stage) as keyof typeof REACH];
}

/**
 * The ticks of a night, grouped by the stretch each was drawn for; with a
 * stretch read, that one stays lit. Memoised: a moving pointer changes the
 * hand and the words, not these.
 */
const NightTicks = memo(function NightTicks({ night, current }: { night: Night; current: number | null }) {
  const groups = new Map<number, Array<{ angle: number; stage: SleepStageName }>>();
  for (let minute = 0; minute < night.minutes; minute += TICK_MINUTES) {
    const index = stretchOfTick(night.stretches, minute);
    if (index < 0) continue;
    const ticks = groups.get(index) ?? [];
    ticks.push({ angle: angleOfMinute(night.startMinute + minute + 1), stage: night.stretches[index]!.stage });
    groups.set(index, ticks);
  }
  return (
    <>
      {[...groups].map(([index, ticks]) => (
        <g key={index} className={index === current ? "overview-clock-stretch is-current" : "overview-clock-stretch"}>
          {ticks.map(({ angle, stage }) => (
            <Radial
              key={angle}
              className={`overview-clock-tick is-${stageTone(stage)}`}
              from={RIM - reachOf(stage)}
              to={RIM}
              angle={angle}
            />
          ))}
        </g>
      ))}
    </>
  );
});

/** The window alone, as the rim's ticks drawn plain. */
function WindowTicks({ night }: { night: Night }) {
  const ticks: number[] = [];
  for (let minute = 0; minute < night.minutes; minute += TICK_MINUTES) {
    ticks.push(angleOfMinute(night.startMinute + minute + 1));
  }
  return (
    <g className="overview-clock-window">
      {ticks.map((angle) => (
        <Radial key={angle} from={RIM - REACH.awake} to={RIM} angle={angle} />
      ))}
    </g>
  );
}

/** The face: a fine track at the rim, then a tick every twelve minutes and the quarters' numerals. */
const Face = memo(function Face({ locale }: { locale: string }) {
  const numeral = new Intl.NumberFormat(locale);
  const track: number[] = [];
  for (let step = 0; step < FACE_MINUTES / TICK_MINUTES; step += 1) {
    track.push((step / (FACE_MINUTES / TICK_MINUTES)) * 2 * Math.PI);
  }
  const marks: Array<{ angle: number; hour: boolean }> = [];
  for (let step = 0; step < 60; step += 1) {
    if (step % 15 === 0) continue;
    marks.push({ angle: (step / 60) * 2 * Math.PI, hour: step % 5 === 0 });
  }
  return (
    <g aria-hidden="true">
      <g className="overview-clock-track">
        {track.map((angle) => (
          <Radial key={angle} from={RIM - 3} to={RIM} angle={angle} />
        ))}
      </g>
      {marks.map(({ angle, hour }) => (
        <Radial
          key={angle}
          className={hour ? "overview-clock-mark is-hour" : "overview-clock-mark"}
          from={hour ? 100 : 102.5}
          to={107}
          angle={angle}
        />
      ))}
      {QUARTERS.map((hour, quarter) => {
        const [x, y] = point(103.5, (quarter / 4) * 2 * Math.PI);
        return (
          <text key={hour} className="overview-clock-numeral" x={round(x)} y={round(y)}>
            {numeral.format(hour)}
          </text>
        );
      })}
    </g>
  );
});

interface Reading {
  angle: number;
  stretch: number;
  atLocal: number;
}

export function SleepClock({
  record,
  period
}: {
  record: TrainingHubSleepRecord;
  /** The night's main sleep, stage by stage; absent while on its way or when COROS has none. */
  period?: SleepStagePeriod;
}) {
  const staged = useMemo(() => (period && period.intervals.length > 0 ? nightOfPeriod(period) : undefined), [period]);
  const plain = useMemo(() => (staged ? undefined : nightOfRecord(record)), [staged, record]);
  const [reading, setReading] = useState<Reading | null>(null);

  const score = record.score !== undefined && Number.isFinite(record.score) ? Math.round(record.score) : undefined;
  const asleep = formatSleepDurationMinutes(record.totalMinutes);
  const clock = formatSleepClockRange(record.sleepStart, record.sleepEnd);
  const label = [
    score !== undefined ? `${t("overview.today.sleepScore")} ${score} ${sleepScoreLabel(score)}` : undefined,
    `${asleep} ${t("overview.today.asleep")}`,
    clock
  ]
    .filter(Boolean)
    .join(", ");

  const read = (event: PointerEvent<SVGSVGElement>) => {
    if (!staged) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * SIZE - C;
    const y = ((event.clientY - box.top) / box.height) * SIZE - C;
    const radius = Math.hypot(x, y);
    let angle = Math.atan2(x, -y);
    if (angle < 0) angle += 2 * Math.PI;
    const minute =
      ((((angle / (2 * Math.PI)) * FACE_MINUTES - staged.startMinute) % FACE_MINUTES) + FACE_MINUTES) % FACE_MINUTES;
    const stretch =
      radius >= READ_FROM && radius <= C && minute < staged.minutes ? stretchOfTick(staged.stretches, minute) : -1;
    if (stretch < 0) {
      setReading(null);
      return;
    }
    // The moment the angle names, held inside the stretch read (a tick's
    // shallower stage may start or end within its two minutes).
    const { from, to, startLocal } = staged.stretches[stretch]!;
    const at = Math.min(Math.max(minute, from), to - 1 / 60);
    setReading({ angle, stretch, atLocal: startLocal + (at - from) * MINUTE_MS });
  };

  const current = reading ? staged?.stretches[reading.stretch] : undefined;
  const [handFrom, handTo] = reading ? [point(54, reading.angle), point(99, reading.angle)] : [];

  return (
    <svg
      className={`overview-sleep-clock${current ? " is-reading" : ""}`}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={label}
      onPointerMove={read}
      onPointerLeave={() => setReading(null)}
    >
      <Face locale={getIntlLocale()} />
      {staged ? (
        <NightTicks night={staged} current={current ? reading!.stretch : null} />
      ) : plain ? (
        <WindowTicks night={plain} />
      ) : null}
      {current && reading ? (
        <>
          <line
            className="overview-clock-hand"
            x1={round(handFrom![0])}
            y1={round(handFrom![1])}
            x2={round(handTo![0])}
            y2={round(handTo![1])}
          />
          <text className="overview-clock-time" x={C} y={C - 14}>
            {nightClock(reading.atLocal)}
          </text>
          <text className={`overview-clock-stage is-${stageTone(current.stage)}`} x={C} y={C + 4}>
            {stageName(current.stage)}
          </text>
          <text className="overview-clock-clock" x={C} y={C + 21}>
            {`${nightClock(current.startLocal)}–${nightClock(current.endLocal)} · ${formatSleepDurationMinutes(
              (current.endLocal - current.startLocal) / MINUTE_MS
            )}`}
          </text>
        </>
      ) : (
        <g aria-hidden="true">
          {score !== undefined ? (
            <text className={`overview-clock-score tone-${sleepScoreTone(score)}`} x={C} y={C - 21}>
              <tspan className="overview-clock-score-figure">{score}</tspan>
              <tspan className="overview-clock-band" dx={4}>
                {sleepScoreLabel(score)}
              </tspan>
            </text>
          ) : null}
          <text className="overview-clock-asleep" x={C} y={C + (score !== undefined ? 10 : 4)}>
            {asleep}
          </text>
          {clock ? (
            <text className="overview-clock-clock" x={C} y={C + (score !== undefined ? 27 : 21)}>
              {clock}
            </text>
          ) : null}
        </g>
      )}
    </svg>
  );
}
