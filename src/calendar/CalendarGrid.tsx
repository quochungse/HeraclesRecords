import type {
  TrainingHubActivity,
  TrainingHubScheduledWorkoutEntry
} from "../../electron/types";
import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MentorIcon } from "../chat/mentorIcon";
import {
  scheduledWorkoutKey,
  type CalendarDay,
  type CalendarWeek
} from "./calendarTypes";
import type { CalendarDragPayload } from "./calendarDrag";
import { skeletonDelay } from "./CalendarSkeleton";
import { DayCell } from "./DayCell";
import { weekdayLabels, weekRangeLabel } from "./dateUtils";
import { WeekStatsDialog, weekLoadScale } from "./WeekStats";
import { t } from "../i18n/core";

interface CalendarGridProps {
  weeks: CalendarWeek[];
  loading: boolean;
  /**
   * Draw shimmering stand-ins where the range's sessions will go. Only while
   * the range has never been read and nothing has failed: a failed read keeps
   * an empty grid under its error, not a wave that promises an answer.
   */
  placeholder: boolean;
  busy: boolean;
  selectionMode: boolean;
  selectedWorkoutKeys: ReadonlySet<string>;
  onSelectScheduled: (day: CalendarDay, entry: TrainingHubScheduledWorkoutEntry) => void;
  onSelectActivity: (day: CalendarDay, activity: TrainingHubActivity) => void;
  onToggleScheduled: (entry: TrainingHubScheduledWorkoutEntry) => void;
  onAdd: (dateKey: string) => void;
  /** A press on a day's cell outside its cards. */
  onSelectDay: (day: CalendarDay) => void;
  onDropEntry: (payload: CalendarDragPayload, targetDay: string) => void;
  onAskCoachWeek: (week: CalendarWeek) => void;
}

function weekHasSessions(week: CalendarWeek): boolean {
  return week.days.some((day) => day.scheduled.length > 0 || day.activities.length > 0);
}

export function CalendarGrid({
  weeks,
  loading,
  placeholder,
  busy,
  selectionMode,
  selectedWorkoutKeys,
  onSelectScheduled,
  onSelectActivity,
  onToggleScheduled,
  onAdd,
  onSelectDay,
  onDropEntry,
  onAskCoachWeek
}: CalendarGridProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const todayRowRef = useRef<HTMLDivElement>(null);
  const todayWeekKey = weeks.find((week) =>
    week.days.some((day) => day.isToday)
  )?.key;

  /* The visible range, so paging to a month that does not contain today still
     re-runs this. It used to depend on `todayWeekKey` alone, which is undefined
     for every other month — so the effect returned early and October opened at
     whatever offset September's today-row had scrolled to, with its first week
     above the fold. */
  const rangeKey = weeks.length > 0 ? `${weeks[0]?.key}-${weeks[weeks.length - 1]?.key}` : "";
  const loadScale = weekLoadScale(weeks.map((week) => week.stats));

  /* The week whose statistics are open, and the button they hang from. A
     month paged away takes its rows with it, and a week whose last session
     is removed its buttons, so the dialog goes too. */
  const [statsFor, setStatsFor] = useState<{ weekKey: string; anchor: HTMLElement } | null>(null);
  const statsWeek = statsFor
    ? weeks.find((week) => week.key === statsFor.weekKey && weekHasSessions(week))
    : undefined;
  const statsDialogId = useId();
  const closeStats = useCallback(() => setStatsFor(null), []);
  useEffect(() => setStatsFor(null), [rangeKey]);
  useEffect(() => {
    if (statsFor && !statsWeek) setStatsFor(null);
  }, [statsFor, statsWeek]);

  useLayoutEffect(() => {
    if (loading) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const body = bodyRef.current;
      if (!body) {
        return;
      }

      const todayRow = todayRowRef.current;
      if (!todayWeekKey || !todayRow) {
        // No today to centre on: start the range at its first week.
        body.scrollTo({ top: 0, behavior: "auto" });
        return;
      }

      const bodyRect = body.getBoundingClientRect();
      const rowRect = todayRow.getBoundingClientRect();
      const rowTop = body.scrollTop + rowRect.top - bodyRect.top;
      const centeredTop = rowTop - (body.clientHeight - rowRect.height) / 2;
      const maxScrollTop = Math.max(0, body.scrollHeight - body.clientHeight);

      body.scrollTo({
        top: Math.min(maxScrollTop, Math.max(0, centeredTop)),
        behavior: "auto"
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [loading, rangeKey, todayWeekKey]);

  return (
    <div className="calendar-grid" aria-busy={busy || placeholder}>
      <div className="calendar-grid-header">
        {weekdayLabels().map((label) => (
          <div key={label} className="calendar-grid-header-cell">
            {label}
          </div>
        ))}
      </div>

      <div ref={bodyRef} className="calendar-grid-body">
        {weeks.map((week, weekIndex) => {
          const containsToday = week.key === todayWeekKey;
          const statsOpen = statsWeek?.key === week.key;
          return (
            <div
              key={week.key}
              ref={containsToday ? todayRowRef : undefined}
              className="calendar-grid-row"
            >
              {week.days.map((day, dayIndex) => (
                <DayCell
                  key={day.dateKey}
                  day={day}
                  placeholderDelayMs={
                    placeholder ? skeletonDelay(weekIndex, dayIndex) : undefined
                  }
                  busy={busy}
                  selectionMode={selectionMode}
                  isScheduledSelected={(entry) =>
                    selectedWorkoutKeys.has(scheduledWorkoutKey(entry))
                  }
                  onSelectScheduled={(entry) => onSelectScheduled(day, entry)}
                  onSelectActivity={(activity) => onSelectActivity(day, activity)}
                  onSelectDay={() => onSelectDay(day)}
                  onToggleScheduled={onToggleScheduled}
                  onAdd={onAdd}
                  onDropEntry={onDropEntry}
                />
              ))}
              {/* Outside the card, shown while the pointer is on the week —
                  and only on a week with a session, past or ahead: an empty
                  one, or one not read yet, has nothing to ask about or count. */}
              <div className={statsOpen ? "calendar-week-actions is-open" : "calendar-week-actions"}>
                {weekHasSessions(week) ? (
                  <>
                    <span className="calendar-week-slot">
                      <button
                        type="button"
                        className="calendar-week-action"
                        onClick={() => onAskCoachWeek(week)}
                        aria-label={t("calendar.week.askTitle")}
                      >
                        <span className="calendar-week-action-label">{t("calendar.week.askLabel")}</span>
                        <MentorIcon size={15} aria-hidden="true" />
                      </button>
                    </span>
                    <span className="calendar-week-slot">
                      <button
                        type="button"
                        className="calendar-week-action"
                        onClick={(event) => {
                          const anchor = event.currentTarget;
                          setStatsFor(statsOpen ? null : { weekKey: week.key, anchor });
                        }}
                        aria-label={t("calendar.weeklyStats")}
                        aria-haspopup="dialog"
                        aria-expanded={statsOpen}
                        aria-controls={statsOpen ? statsDialogId : undefined}
                      >
                        <span className="calendar-week-action-label">{t("calendar.week.statsLabel")}</span>
                        <ChartNoAxesColumnIncreasing size={15} aria-hidden="true" />
                      </button>
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {statsFor && statsWeek ? (
        <WeekStatsDialog
          id={statsDialogId}
          anchor={statsFor.anchor}
          rangeLabel={weekRangeLabel(statsWeek.days.map((day) => day.dateKey))}
          week={statsWeek}
          loadScale={loadScale}
          onClose={closeStats}
        />
      ) : null}
    </div>
  );
}
