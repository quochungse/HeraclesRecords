import type { CSSProperties } from "react";
import { Activity, Bike, Dumbbell, Moon, Mountain, Waves, type LucideIcon } from "lucide-react";
import { resolveSportName } from "../../training/sportTypes";
import { sportColorCategory, type SportColorCategory } from "../../training/sportColors";
import { formatSleepDurationMinutes } from "../../training/formatters";
import { RunnerIcon } from "../../running/runnerIcon";
import { ClimbIcon } from "../../climbing/climbIcon";
import { t } from "../../i18n/core";
import { clockOf, type LanePiece, type LaneSession } from "../stressHeartModel";

/**
 * What a day's plot stands on, shared by Stress level's readings and Heart
 * rate's curve: the sleep and sessions shaded behind the plot, the day's line
 * between the plot and the clock — asleep, in a session (outranks sleep),
 * read, or dotted where nothing was read — with a badge on each sleep and
 * session, and the clock under that. Both plots are drawn by hand on the same
 * frame, so a session sits in the same place on both screens.
 */

export const LANE_LEFT = 32;
export const LANE_RIGHT = 10;
export const PLOT_TOP = 10;
export const PLOT_BOTTOM = 158;
/** The day's line runs between the plot and the clock. */
export const LINE_Y = 180;
export const BADGE_R = 9;
export const CLOCK_Y = LINE_Y + BADGE_R + 20;
export const LANE_HEIGHT = CLOCK_Y + 6;
export const DAY_MINUTES = 24 * 60;

const SPORT_GLYPHS: Record<SportColorCategory, LucideIcon> = {
  run: RunnerIcon,
  bike: Bike,
  hiking: Mountain,
  swim: Waves,
  climb: ClimbIcon,
  strength: Dumbbell,
  other: Activity
};

type LineState = "sleep" | "session" | "measured" | "unmeasured";

interface LineRun {
  state: LineState;
  from: number;
  to: number;
  sport?: SportColorCategory;
}

/**
 * What each step of the day was, as one line, up to `untilMinute`: a session
 * outranks sleep, and both outrank a reading.
 */
function dayLine(
  measuredAt: (minute: number) => boolean,
  sleep: LanePiece[],
  sessions: LaneSession[],
  untilMinute: number,
  stepMinutes: number
): LineRun[] {
  const runs: LineRun[] = [];
  for (let from = 0; from < untilMinute; from += stepMinutes) {
    const minute = from + stepMinutes / 2;
    const session = sessions.find((item) => minute >= item.from && minute < item.to);
    const state: LineState = session
      ? "session"
      : sleep.some((piece) => minute >= piece.from && minute < piece.to)
        ? "sleep"
        : measuredAt(from)
          ? "measured"
          : "unmeasured";
    const sport = session ? sportColorCategory(session.activity.sportType) : undefined;
    const last = runs[runs.length - 1];
    if (last && last.state === state && last.sport === sport) {
      last.to = from + stepMinutes;
    } else {
      runs.push({ state, sport, from, to: from + stepMinutes });
    }
  }
  return runs;
}

interface LaneFrame {
  x: (minute: number) => number;
  sleep: LanePiece[];
  sessions: LaneSession[];
}

/** The sleep and sessions, shaded behind the plot down to the line. */
export function laneShades({ x, sleep, sessions }: LaneFrame) {
  const shade = (from: number, to: number) => ({
    x: x(from),
    y: PLOT_TOP,
    width: Math.max(1, x(to) - x(from)),
    height: LINE_Y + BADGE_R + 3 - PLOT_TOP,
    rx: 6
  });
  return (
    <>
      {sleep.map((piece) => (
        <rect key={`shade-${piece.kind}-${piece.from}`} className="stress-timeline-sleep-shade" {...shade(piece.from, piece.to)} />
      ))}
      {sessions.map((session) => (
        <rect
          key={`shade-${session.activity.activityId}`}
          className="stress-timeline-session-shade"
          style={{ "--stress-session-color": `var(--sport-${sportColorCategory(session.activity.sportType)})` } as CSSProperties}
          {...shade(session.from, session.to)}
        />
      ))}
    </>
  );
}

interface LaneMarks extends LaneFrame {
  measuredAt: (minute: number) => boolean;
  untilMinute: number;
  stepMinutes: number;
}

/** The day's line, a badge on each sleep and session, and the clock under them. */
export function laneMarks({ x, sleep, sessions, measuredAt, untilMinute, stepMinutes }: LaneMarks) {
  const line = dayLine(measuredAt, sleep, sessions, Math.max(0, untilMinute), stepMinutes);
  return (
    <>
      {line.map((run) => (
        <line
          key={`${run.state}-${run.from}`}
          className={`stress-timeline-line is-${run.state}`}
          style={run.sport ? ({ "--stress-session-color": `var(--sport-${run.sport})` } as CSSProperties) : undefined}
          x1={x(run.from) + (run.state === "unmeasured" ? 3 : 1.5)}
          x2={Math.max(x(run.from) + 1.5, x(run.to) - 1.5)}
          y1={LINE_Y}
          y2={LINE_Y}
        />
      ))}

      {sleep
        .filter((piece) => x(piece.to) - x(piece.from) >= BADGE_R * 2)
        .map((piece) => {
          const cx = (x(piece.from) + x(piece.to)) / 2;
          return (
            <g key={`badge-${piece.kind}-${piece.from}`} className="stress-timeline-badge is-sleep">
              <circle cx={cx} cy={LINE_Y} r={BADGE_R} />
              <Moon x={cx - 5.5} y={LINE_Y - 5.5} size={11} strokeWidth={2.4} aria-hidden="true" />
            </g>
          );
        })}
      {sessions.map((session) => {
        const sport = sportColorCategory(session.activity.sportType);
        const Glyph = SPORT_GLYPHS[sport];
        const cx = (x(session.from) + x(session.to)) / 2;
        return (
          <g
            key={`badge-${session.activity.activityId}`}
            className="stress-timeline-badge is-session"
            style={{ "--stress-session-color": `var(--sport-${sport})` } as CSSProperties}
          >
            <circle cx={cx} cy={LINE_Y} r={BADGE_R} />
            <Glyph x={cx - 5.5} y={LINE_Y - 5.5} size={11} strokeWidth={2.4} aria-hidden="true" />
          </g>
        );
      })}

      {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hour) => (
        <text
          key={hour}
          className="stress-timeline-tick"
          x={x(hour * 60)}
          y={CLOCK_Y}
          textAnchor={hour === 0 ? "start" : hour === 24 ? "end" : "middle"}
        >
          {`${String(hour).padStart(2, "0")}:00`}
        </text>
      ))}
    </>
  );
}

/**
 * What the line says under the pointer — the session or the sleep there — or
 * nothing. Its caller calls `useI18n()`, which redraws it on a switch.
 */
export function describeLane(minute: number, sleep: LanePiece[], sessions: LaneSession[]): string | null {
  const session = sessions.find((item) => minute >= item.from && minute < item.to);
  if (session) {
    const activity = session.activity;
    const parts = [
      `${clockOf(Math.round(session.from))}–${clockOf(Math.round(session.to))}`,
      activity.duration ? formatSleepDurationMinutes(activity.duration / 60) : undefined,
      activity.avgHr ? t("stress.tip.avgHr", { bpm: Math.round(activity.avgHr) }) : undefined
    ].filter(Boolean);
    return `${activity.name?.trim() || resolveSportName(activity) || ""} · ${parts.join(" · ")}`;
  }
  const piece = sleep.find((item) => minute >= item.from && minute < item.to);
  if (piece) {
    return t(piece.kind === "nap" ? "stress.tip.nap" : "stress.tip.asleep", { start: piece.start, end: piece.end });
  }
  return null;
}
