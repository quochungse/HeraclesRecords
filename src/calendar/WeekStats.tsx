import { CalendarDays, Circle, CircleCheck, CircleDot, CircleMinus, X, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { StrengthLoadSource, UnitSystem } from "../../electron/types";
import { formatDistanceMeters, formatDurationSpan } from "../training/formatters";
import { loadPairTitle, plannedLoad } from "../training/loadFigures";
import { useLoadSource } from "../training/loadSource";
import { SPORT_COLOR_LABELS } from "../training/sportColors";
import { scheduledWorkoutSport } from "../training/workoutSport";
import type { CalendarWeek, WeeklyStats } from "./calendarTypes";
import { plannedAmounts } from "./DayCell";
import { weekDetail, type WeekDetail, type WeekPlanItem, type WeekPlanStatus, type WeekSession } from "./weekDetail";
import { useUnitSystem } from "../units/UnitSystemProvider";
import { elevationUnit, formatDistanceValue, metersToElevation } from "../units/units";
import { formatCount, formatDecimal, getIntlLocale, t, weekdayNames } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { markFigure } from "../../electron/workoutFigures";
import { dateFromKey } from "./dateUtils";

/**
 * The bar's full width: past the biggest week on screen — done and still
 * planned together — or its highest target, whichever is more.
 */
export function weekLoadScale(weeks: WeeklyStats[]): number {
  const most = Math.max(
    200,
    ...weeks.map((stats) => Math.max(stats.actualLoad + stats.remainingLoad, stats.recommendedLoadMax ?? 0))
  );
  return most * 1.15;
}

/**
 * Where the week's load sits against the recommended band, said in words on
 * hover. Load and band are in one load: COROS's, or both on Heracles Training
 * Load, the band then COROS's arithmetic on it (`weekRangeInLoadSource`).
 */
function loadBandTitle(source: StrengthLoadSource, actual: number, min?: number, max?: number): string | undefined {
  if (min === undefined || max === undefined || actual === 0) {
    return undefined;
  }
  const band = { min: formatCount(min), max: formatCount(max) };
  const heracles = source === "heracles";
  if (actual > max) return t(heracles ? "calendar.week.bandHeracles.above" : "calendar.week.band.above", band);
  if (actual < min) return t(heracles ? "calendar.week.bandHeracles.below" : "calendar.week.band.below", band);
  return t(heracles ? "calendar.week.bandHeracles.inside" : "calendar.week.band.inside", band);
}

function share(value: number, scale: number): string {
  return `${((Math.max(0, Math.min(value, scale)) / scale) * 100).toFixed(1)}%`;
}

function percent(fraction: number): string {
  return new Intl.NumberFormat(getIntlLocale(), { style: "percent", maximumFractionDigits: 0 }).format(fraction);
}

/** A change since last week, signed: "+3", "−2"; nothing for no change. */
function signed(value: number | undefined): string | undefined {
  if (value === undefined || value === 0) return undefined;
  return new Intl.NumberFormat(getIntlLocale(), { signDisplay: "exceptZero", maximumFractionDigits: 0 }).format(value);
}

/** The week against last week: an arrow and how much, neutral — more is not better. */
function Trend({ change }: { change: number | undefined }) {
  if (change === undefined) return null;
  const flat = Math.abs(change) < 0.005;
  const arrow = flat ? "→" : change > 0 ? "↑" : "↓";
  return (
    <span className="calendar-weekstats-trend">
      <span aria-hidden="true">{arrow}</span> {percent(Math.abs(change))}
    </span>
  );
}

const PLAN_MARK: Record<WeekPlanStatus, LucideIcon> = {
  done: CircleCheck,
  missed: CircleMinus,
  today: CircleDot,
  upcoming: Circle
};

function planFigure(item: WeekPlanItem, unitSystem: UnitSystem, source: StrengthLoadSource): string {
  const { pair, status } = item;
  if (status === "missed") return t("calendar.status.missed");
  if (pair.activity) {
    return pair.completionPct !== undefined
      ? percent(pair.completionPct / 100)
      : formatDurationSpan(pair.activity.duration);
  }
  // The same figures as the session's card on the calendar.
  const amounts = plannedAmounts(pair, unitSystem, scheduledWorkoutSport(pair.scheduled.sportType) === "swim");
  if (amounts.length) return amounts.join(" · ");
  const load = plannedLoad(pair.scheduled, source);
  return load !== undefined ? t("units.trainingLoadShort", { value: Math.round(load) }) : t("calendar.status.planned");
}

function sessionName(session: WeekSession): string {
  return session.activity.name ?? session.activity.sportName ?? t("activity.untitled");
}

/**
 * Which parts a week has something for: how it spread (by day, by sport) and
 * what it was meant to be or what stood out (the plan, the highlights). The
 * dialog is two columns wide only when it has both.
 */
interface WeekParts {
  byDay: boolean;
  spread: boolean;
  intent: boolean;
}

function weekParts(week: CalendarWeek, detail: WeekDetail): WeekParts {
  const byDay = detail.days.some((day) => day.doneLoad + day.plannedLoad > 0);
  const highlights =
    detail.longest !== undefined || detail.heaviest !== undefined || week.stats.elevationGain > 0 || detail.calories > 0;
  return {
    byDay,
    spread: byDay || detail.sports.length > 0,
    intent: detail.plan.length > 0 || highlights
  };
}

interface Figure {
  key: string;
  label: string;
  value: string;
  title?: string;
  change?: number;
  note?: string;
}

/**
 * A week opened up: three figures against last week, the load against its
 * target, then how it spread over the days and the sports, the plan session by
 * session, the sessions that stood out, and where fitness and recovery ended
 * it. Each part is drawn only when the week has something for it, so a week of
 * plan alone reads as a plan, and one done without a plan as what was done.
 */
function WeekStats({
  week,
  detail,
  parts,
  loadScale
}: {
  week: CalendarWeek;
  detail: WeekDetail;
  parts: WeekParts;
  loadScale: number;
}) {
  const { unitSystem } = useUnitSystem();
  const { source } = useLoadSource();
  const { stats } = week;
  /* A week not begun reads as what it will be; one under way, even with
     nothing done yet, as what it is so far. */
  const upcoming = !week.days.some((day) => day.isPast || day.isToday);
  const min = stats.recommendedLoadMin;
  const max = stats.recommendedLoadMax;
  const hasTarget = min !== undefined && max !== undefined;
  const change = detail.change;
  const weekdays = weekdayNames("narrow");
  const weekdaysShort = weekdayNames("short");

  /* With strength read in Heracles Training Load the figure and the band are
     both that load; the hover names COROS's figure, which the COROS app shows. */
  const loadTitle = [
    upcoming
      ? loadPairTitle(source, stats.remainingLoad, stats.remainingCorosLoad)
      : loadPairTitle(source, stats.actualLoad, stats.actualCorosLoad),
    upcoming ? undefined : loadBandTitle(source, stats.actualLoad, min, max)
  ]
    .filter(Boolean)
    .join("\n");

  const plannedNote = t("calendar.week.plannedNote");
  const figures: Figure[] = upcoming
    ? [
        // A plan of sessions COROS gave no load says nothing by "0 TL".
        ...(stats.remainingLoad > 0
          ? [
              {
                key: "load",
                label: t("calendar.week.figureLoad"),
                value: t("units.trainingLoadShort", { value: formatCount(stats.remainingLoad) }),
                title: loadTitle || undefined,
                note: plannedNote
              }
            ]
          : []),
        ...(stats.plannedSeconds !== undefined
          ? [
              {
                key: "time",
                label: t("calendar.week.figureTime"),
                value: markFigure(formatDurationSpan(stats.plannedSeconds), stats.plannedSecondsMark, "end"),
                note: plannedNote
              }
            ]
          : []),
        ...(stats.plannedDistanceKm > 0
          ? [
              {
                key: "distance",
                label: t("calendar.week.figureDistance"),
                value: markFigure(
                  formatDistanceValue(stats.plannedDistanceKm * 1000, unitSystem, { digits: 1 }),
                  stats.plannedDistanceMark
                ),
                note: plannedNote
              }
            ]
          : [])
      ]
    : [
        {
          key: "load",
          label: t("calendar.week.figureLoad"),
          value: t("units.trainingLoadShort", { value: formatCount(stats.actualLoad) }),
          title: loadTitle || undefined,
          change: change?.load,
          note:
            change?.load === undefined && stats.remainingLoad > 0
              ? t("calendar.week.plusPlanned", { value: formatCount(stats.remainingLoad) })
              : undefined
        },
        {
          key: "time",
          label: t("calendar.week.figureTime"),
          value: formatDurationSpan(stats.activityTimeSeconds),
          change: change?.seconds
        },
        ...(stats.distanceMeters > 0
          ? [
              {
                key: "distance",
                label: t("calendar.week.figureDistance"),
                value: formatDistanceValue(stats.distanceMeters, unitSystem, { digits: 1 }),
                change: change?.meters
              }
            ]
          : [])
      ];

  const dayScale = Math.max(1, ...detail.days.map((day) => day.doneLoad + day.plannedLoad));
  const planDone = detail.plan.filter((item) => item.status === "done").length;

  const sameSession =
    detail.longest && detail.heaviest && detail.longest.activity === detail.heaviest.activity ? detail.longest : undefined;
  const highlights: Array<{ key: string; label: string; name?: string; value: string }> = [];
  if (sameSession) {
    highlights.push({
      key: "key",
      label: t("calendar.week.keySession"),
      name: sessionName(sameSession),
      value: [formatDurationSpan(sameSession.seconds), t("units.trainingLoadShort", { value: Math.round(sameSession.load) })].join(" · ")
    });
  } else {
    if (detail.longest) {
      highlights.push({
        key: "longest",
        label: t("calendar.week.longest"),
        name: sessionName(detail.longest),
        value: formatDurationSpan(detail.longest.seconds)
      });
    }
    if (detail.heaviest) {
      highlights.push({
        key: "heaviest",
        label: t("calendar.week.heaviest"),
        name: sessionName(detail.heaviest),
        value: t("units.trainingLoadShort", { value: Math.round(detail.heaviest.load) })
      });
    }
  }
  if (stats.elevationGain > 0) {
    highlights.push({
      key: "climb",
      label: t("calendar.week.elevGain"),
      value: `${formatCount(Math.round(metersToElevation(stats.elevationGain, unitSystem)))} ${elevationUnit(unitSystem)}`
    });
  }
  if (detail.calories > 0) {
    highlights.push({
      key: "energy",
      label: t("calendar.log.calories"),
      value: t("calendar.week.kcal", { value: formatCount(detail.calories) })
    });
  }

  const { fitness, recovery } = detail;
  const health: Array<{ key: string; label: string; value: string; note?: string }> = [];
  if (fitness.loadImpact !== undefined) {
    health.push({
      key: "loadImpact",
      label: t("calendar.week.loadImpact"),
      value: formatCount(Math.round(fitness.loadImpact)),
      note: signed(fitness.loadImpactChange)
    });
  }
  if (fitness.baseFitness !== undefined) {
    health.push({
      key: "baseFitness",
      label: t("calendar.week.baseFitness"),
      value: formatCount(Math.round(fitness.baseFitness)),
      note: signed(fitness.baseFitnessChange)
    });
  }
  if (fitness.loadRatio !== undefined) {
    health.push({ key: "loadRatio", label: t("calendar.week.loadRatio"), value: formatDecimal(fitness.loadRatio, 2) });
  }
  if (recovery.restingHr !== undefined) {
    health.push({
      key: "restingHr",
      label: t("heart.figure.restingHr"),
      value: t("calendar.week.bpm", { value: formatCount(recovery.restingHr) }),
      note: signed(recovery.restingHrChange)
    });
  }
  if (recovery.hrv !== undefined) {
    health.push({
      key: "hrv",
      label: t("calendar.week.sleepHrv"),
      value: t("calendar.week.ms", { value: formatCount(recovery.hrv) }),
      note: recovery.hrvBase !== undefined ? t("calendar.week.hrvBase", { value: formatCount(recovery.hrvBase) }) : undefined
    });
  }

  const { byDay: hasDays, spread: left, intent: right } = parts;

  return (
    <div className="calendar-weekstats">
      <dl className="calendar-weekstats-figures">
        {figures.map((figure) => (
          <div key={figure.key} className="calendar-weekstats-figure">
            <dt>{figure.label}</dt>
            <dd className="calendar-weekstats-figure-value" title={figure.title}>
              {figure.value}
            </dd>
            {figure.change !== undefined || figure.note ? (
              <dd className="calendar-weekstats-figure-note">
                {figure.change !== undefined ? <Trend change={figure.change} /> : figure.note}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      {change ? (
        <p className="calendar-weekstats-compare">
          {change.sameDaysOnly ? t("calendar.week.vsSameDays") : t("calendar.week.vsLastWeek")}
        </p>
      ) : null}

      <div className="calendar-weekstats-load">
        <div
          className="calendar-weekstats-bar"
          title={
            stats.remainingLoad > 0
              ? t("calendar.week.barTitle", { done: formatCount(stats.actualLoad), remaining: formatCount(stats.remainingLoad) })
              : undefined
          }
          style={
            {
              "--week-done": share(stats.actualLoad, loadScale),
              "--week-remaining": share(stats.remainingLoad, loadScale)
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <span className="calendar-weekstats-bar-done" />
          <span className="calendar-weekstats-bar-remaining" />
        </div>
        <p
          className="calendar-weekstats-target"
          title={
            !hasTarget
              ? undefined
              : source === "heracles" &&
                  stats.recommendedCorosLoadMin !== undefined &&
                  stats.recommendedCorosLoadMax !== undefined &&
                  (stats.recommendedCorosLoadMin !== min || stats.recommendedCorosLoadMax !== max)
                ? t("calendar.week.targetRangeTitleHeracles", {
                    min: formatCount(stats.recommendedCorosLoadMin),
                    max: formatCount(stats.recommendedCorosLoadMax)
                  })
                : t("calendar.week.targetRangeTitle")
          }
        >
          {min !== undefined && max !== undefined
            ? t("calendar.week.target", { min: formatCount(min), max: formatCount(max) })
            : t("calendar.week.noTarget")}
        </p>
      </div>

      {left || right ? (
        <div className={left && right ? "calendar-weekstats-columns" : "calendar-weekstats-columns is-single"}>
          {left ? (
            <div className="calendar-weekstats-column">
              {hasDays ? (
                <section className="calendar-weekstats-section">
                  <h3>{t("calendar.week.byDay")}</h3>
                  <div className="calendar-weekstats-days">
                    {detail.days.map((day, index) => {
                      const shown = day.doneLoad > 0 ? day.doneLoad : day.plannedLoad;
                      return (
                        <div
                          key={day.dateKey}
                          className={day.isToday ? "calendar-weekstats-day is-today" : "calendar-weekstats-day"}
                          role="img"
                          aria-label={`${weekdaysShort[index]}: ${t("units.trainingLoadShort", { value: Math.round(day.doneLoad) })}${
                            day.plannedLoad > 0
                              ? ` · ${t("calendar.week.plusPlanned", { value: formatCount(Math.round(day.plannedLoad)) })}`
                              : ""
                          }`}
                        >
                          <span className={day.doneLoad > 0 ? "calendar-weekstats-day-value" : "calendar-weekstats-day-value is-planned"}>
                            {shown > 0 ? formatCount(Math.round(shown)) : ""}
                          </span>
                          <span className="calendar-weekstats-day-bar">
                            {day.done.map((segment) => (
                              <span
                                key={segment.category}
                                className="calendar-weekstats-day-segment"
                                style={
                                  {
                                    height: share(segment.load, dayScale),
                                    "--week-sport": `var(--sport-${segment.category})`
                                  } as CSSProperties
                                }
                              />
                            ))}
                            {day.plannedLoad > 0 ? (
                              <span
                                className="calendar-weekstats-day-segment is-planned"
                                style={{ height: share(day.plannedLoad, dayScale) }}
                              />
                            ) : null}
                          </span>
                          <span className="calendar-weekstats-day-label" aria-hidden="true">
                            {weekdays[index]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}
              {detail.sports.length ? (
                <section className="calendar-weekstats-section">
                  <h3>{detail.sportsPlanned ? t("calendar.week.bySportPlanned") : t("calendar.week.bySport")}</h3>
                  <ul className="calendar-weekstats-sports">
                    {detail.sports.map((sport) => (
                      <li
                        key={sport.category}
                        className="calendar-weekstats-sport"
                        style={
                          {
                            "--week-sport": `var(--sport-${sport.category})`,
                            "--week-share": share(sport.share, 1)
                          } as CSSProperties
                        }
                      >
                        <span className="calendar-weekstats-sport-name">
                          {SPORT_COLOR_LABELS[sport.category]}
                          <small>×{formatCount(sport.sessions)}</small>
                        </span>
                        <span className="calendar-weekstats-sport-figures">
                          {[
                            sport.seconds > 0 ? markFigure(formatDurationSpan(sport.seconds), sport.secondsMark, "end") : undefined,
                            sport.meters > 0
                              ? markFigure(formatDistanceMeters(sport.meters, unitSystem, sport.category === "swim"), sport.metersMark)
                              : undefined
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <span className="calendar-weekstats-sport-share">{percent(sport.share)}</span>
                        <span className="calendar-weekstats-sport-bar" aria-hidden="true" />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          ) : null}
          {right ? (
            <div className="calendar-weekstats-column">
              {detail.plan.length ? (
                <section className="calendar-weekstats-section">
                  <h3>
                    {t("calendar.week.plan")}
                    <span>{t("calendar.week.planDone", { done: formatCount(planDone), total: formatCount(detail.plan.length) })}</span>
                  </h3>
                  <ul className="calendar-weekstats-plan">
                    {detail.plan.map((item) => {
                      const Mark = PLAN_MARK[item.status];
                      const weekday = (dateFromKey(item.dateKey).getDay() + 6) % 7;
                      return (
                        <li
                          key={`${item.pair.scheduled.planId}:${item.pair.scheduled.idInPlan}:${item.dateKey}`}
                          data-status={item.status}
                        >
                          <span className="calendar-weekstats-plan-mark" aria-hidden="true">
                            <Mark size={14} />
                          </span>
                          <span className="calendar-weekstats-plan-day">{weekdaysShort[weekday]}</span>
                          <span className="calendar-weekstats-plan-name">{item.pair.scheduled.name}</span>
                          <span className="calendar-weekstats-plan-figure">{planFigure(item, unitSystem, source)}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              {highlights.length ? (
                <section className="calendar-weekstats-section">
                  <h3>{t("calendar.week.highlights")}</h3>
                  <dl className="calendar-weekstats-highlights">
                    {highlights.map((row) => (
                      <div key={row.key}>
                        <dt>{row.label}</dt>
                        <dd>
                          {row.name ? <span className="calendar-weekstats-highlight-name">{row.name}</span> : null}
                          <span className="calendar-weekstats-highlight-value">{row.value}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {health.length ? (
        <dl className="calendar-weekstats-health" aria-label={t("calendar.week.fitness")}>
          {health.map((item) => (
            <div key={item.key}>
              <dt>{item.label}</dt>
              <dd className="calendar-weekstats-health-value">{item.value}</dd>
              {item.note ? <dd className="calendar-weekstats-health-note">{item.note}</dd> : null}
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

interface WeekStatsDialogProps {
  id: string;
  /** The Statistics button beside the week: focus goes back to it on close. */
  anchor: HTMLElement;
  week: CalendarWeek;
  /**
   * The load the bar's full width stands for, shared by every week on screen
   * so two bars can be compared — see `weekLoadScale`.
   */
  loadScale: number;
  /** The week's dates, over its title. */
  rangeLabel: string;
  onClose: () => void;
}

/**
 * The week's statistics, opened from the Statistics button beside its row: a
 * dialog in the middle of the window over a dimmed screen, wide enough for two
 * columns. It only reads, so a press on the dimmed screen closes it as its (x)
 * and Escape do. Escape closes it alone: it listens on the window in the
 * capture phase, ahead of the day panel's listener on the document.
 */
export function WeekStatsDialog({ id, anchor, week, loadScale, rangeLabel, onClose }: WeekStatsDialogProps) {
  // Subscribes to the language, so an open dialog redraws on a switch.
  useI18n();
  const { source } = useLoadSource();
  const reducedMotion = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const detail = useMemo(() => weekDetail(week.days, week.previousDays, source), [week, source]);
  const parts = useMemo(() => weekParts(week, detail), [week, detail]);
  const wide = parts.spread && parts.intent;

  useEffect(() => {
    closeRef.current?.focus();
    return () => {
      if (anchor.isConnected) anchor.focus();
    };
  }, [anchor]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  return createPortal(
    <motion.div
      className="calendar-modal-backdrop"
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        id={id}
        className={wide ? "calendar-modal calendar-weekstats-modal panel" : "calendar-modal calendar-weekstats-modal is-narrow panel"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 30 }}
      >
        <header className="calendar-modal-header">
          <div>
            <p className="calendar-modal-date">
              <CalendarDays size={13} aria-hidden="true" />
              {rangeLabel}
            </p>
            <h3 id={`${id}-title`}>{t("calendar.weeklyStats")}</h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="ghost-button calendar-modal-close"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="calendar-weekstats-modal-body">
          <WeekStats week={week} detail={detail} parts={parts} loadScale={loadScale} />
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}
