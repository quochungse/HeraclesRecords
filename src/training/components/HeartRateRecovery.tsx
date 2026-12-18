import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { recoveryFigures } from "../../../electron/heartRateRecovery";
import type { TrainingHubActivityRecoveryHr } from "../../../electron/types";
import { useI18n } from "../../i18n/useI18n";
import "./heartRateRecovery.css";

interface HeartRateRecoveryProps {
  recovery: TrainingHubActivityRecoveryHr | undefined;
  /** A sport's page (a panel of its own) or the Activities pane (a block). */
  variant: "page" | "pane";
}

const HEIGHT = 96;
const LEFT = 30;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 72;
const CLOCK_Y = 90;

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "−18", "+3", "±0": how far the heart fell, signed as the eye reads it. */
function signedDrop(drop: number): string {
  return drop > 0 ? `−${drop}` : drop < 0 ? `+${Math.abs(drop)}` : "±0";
}

/**
 * The heart rate the watch kept reading for two minutes after the session was
 * stopped (the detail's `recoveryHr`): where it stood at the stop, at one
 * minute and at two, how far it fell, and the curve a second at a time. COROS's
 * app shows the same; the activity list carries none of it, so a session shows
 * it once its detail is read. Nothing is drawn for a session without it.
 */
export function HeartRateRecovery({ recovery, variant }: HeartRateRecoveryProps) {
  const { t } = useI18n();
  const figures = recoveryFigures(recovery);
  if (!recovery || !figures) return null;

  const title = t("activity.recovery.title");
  const cells = [
    { key: "stop", label: t("activity.recovery.atStop"), bpm: figures.atStop, drop: undefined },
    figures.oneMinute !== undefined
      ? { key: "one", label: t("activity.recovery.oneMinute"), bpm: figures.oneMinute, drop: figures.dropOneMinute }
      : undefined,
    figures.twoMinutes !== undefined
      ? { key: "two", label: t("activity.recovery.twoMinutes"), bpm: figures.twoMinutes, drop: figures.dropTwoMinutes }
      : undefined
  ].filter((cell): cell is NonNullable<typeof cell> => cell !== undefined);

  const body = (
    <>
      <dl className="hr-recovery-figures">
        {cells.map((cell) => (
          <div key={cell.key}>
            <dt>{cell.label}</dt>
            <dd>
              <strong>{cell.bpm}</strong> {t("activity.recovery.bpm")}
              {cell.drop !== undefined ? (
                <span className="hr-recovery-drop" title={t("activity.recovery.dropTitle")}>
                  {signedDrop(cell.drop)}
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      <RecoveryCurve bpm={recovery.bpm} />
    </>
  );

  return variant === "page" ? (
    <section className="panel run-detail-panel hr-recovery">
      <p className="running-eyebrow">{title}</p>
      {body}
    </section>
  ) : (
    <section className="activity-detail-block hr-recovery">
      <h3>{title}</h3>
      {body}
    </section>
  );
}

function RecoveryCurve({ bpm }: { bpm: Array<number | null> }) {
  const { t } = useI18n();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<{ x: number; second: number; value: number } | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const read = bpm.filter((value): value is number => value !== null);
  const low = Math.floor((Math.min(...read) - 2) / 10) * 10;
  const high = Math.ceil((Math.max(...read) + 2) / 10) * 10;
  const seconds = Math.max(120, bpm.length);
  const plotWidth = Math.max(0, width - LEFT - RIGHT);
  const x = (second: number) => LEFT + (second / seconds) * plotWidth;
  const y = (value: number) => BOTTOM - ((value - low) / Math.max(1, high - low)) * (BOTTOM - TOP);

  // Second n is slot n − 1; a gap breaks the line.
  const paths: string[] = [];
  let path = "";
  bpm.forEach((value, index) => {
    if (value === null) {
      if (path) paths.push(path);
      path = "";
      return;
    }
    const point = `${x(index + 1).toFixed(1)},${y(value).toFixed(1)}`; // i18n-ignore: SVG path coordinates
    path += path ? `L${point}` : `M${point}`;
  });
  if (path) paths.push(path);

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    if (px < LEFT || px > width - RIGHT || plotWidth === 0) {
      setHover(null);
      return;
    }
    const second = Math.min(bpm.length, Math.max(1, Math.round(((px - LEFT) / plotWidth) * seconds)));
    const value = bpm[second - 1];
    setHover(value === null || value === undefined ? null : { x: x(second), second, value });
  }

  return (
    <div className="hr-recovery-curve" ref={frameRef}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={t("activity.recovery.aria")}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 ? (
          <>
            {[low, high].map((tick) => (
              <g key={tick}>
                <line className="hr-recovery-grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
                <text className="hr-recovery-tick" x={LEFT - 6} y={y(tick) + 4} textAnchor="end">
                  {tick}
                </text>
              </g>
            ))}
            {[60, 120].map((second) => (
              <line key={second} className="hr-recovery-mark" x1={x(second)} x2={x(second)} y1={TOP} y2={BOTTOM} />
            ))}
            {paths.map((d, index) => (
              <path key={index} className="hr-recovery-line" d={d} />
            ))}
            {[0, 60, 120].map((second) => (
              <text
                key={second}
                className="hr-recovery-tick"
                x={x(second)}
                y={CLOCK_Y}
                textAnchor={second === 0 ? "start" : second === 120 ? "end" : "middle"}
              >
                {clock(second)}
              </text>
            ))}
            {hover ? <circle className="hr-recovery-dot" cx={hover.x} cy={y(hover.value)} r={3.5} /> : null}
          </>
        ) : null}
      </svg>
      {hover ? (
        <div
          className="hr-recovery-tip"
          style={{ left: Math.min(Math.max(0, width - 140), hover.x + 10), top: Math.max(0, y(hover.value) - 34) }}
          aria-hidden="true"
        >
          {t("activity.recovery.tip", { time: clock(hover.second), bpm: hover.value })}
        </div>
      ) : null}
    </div>
  );
}
