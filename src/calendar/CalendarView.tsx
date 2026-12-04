import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  RefreshCw,
  Trash2,
  X
} from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ChatSessionSummary,
  CoachOpenRequest,
  TrainingHubActivity,
  TrainingHubScheduledWorkoutEntry,
  TrainingHubSportType,
  TrainingHubStatus,
  WorkoutEditRef
} from "../../electron/types";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import { formatHappenDayLabel } from "../training/formatters";
import { scheduledWorkoutSport } from "../training/workoutSport";
import { activityWorkoutSport } from "../training/askCoachAbout";
import { ConfirmDialog } from "../training-library/ConfirmDialog";
import { CoachAskPicker, askPickerSubject } from "../chat/CoachAskPicker";
/* For ConfirmDialog, which is drawn in the library's `tl-dialog` chrome. The
   Coach's plan editor pulls the stylesheet in the same way; this screen is
   lazy-loaded, so it costs the main bundle nothing. */
import "../training-library/trainingLibrary.css";
import { AddWorkoutModal } from "./AddWorkoutModal";
import { CalendarGrid } from "./CalendarGrid";
import {
  dayItems,
  daySelection,
  scheduledWorkoutKey,
  type CalendarDay,
  type CalendarSelection,
  type CalendarWeek
} from "./calendarTypes";
import type { CalendarDragPayload } from "./calendarDrag";
import { DayDetailPanel } from "./DayDetailPanel";
import { refreshWorkoutExerciseCatalogs } from "./useWorkoutExerciseCatalog";
import {
  isKeyInMonth,
  monthGridWeeks,
  monthLabel,
  weekRangeLabel
} from "./dateUtils";
import { useCalendarData } from "./useCalendarData";
import { WorkoutViewModal } from "./WorkoutViewModal";
import { WorkoutBuilderModal } from "./WorkoutBuilderModal";
import { WorkoutLibraryModal } from "./WorkoutLibraryModal";
import { formatCount, plural, t } from "../i18n/core";

interface CalendarViewProps {
  api: HeraclesRecordsApi;
  status: TrainingHubStatus | null;
  sportTypes: TrainingHubSportType[];
  refreshToken: number;
  onMessage: (message: string | null) => void;
  onError: (message: string | null) => void;
  onOpenTraining: () => void;
  /** Coach, with what was pointed at as chips beside the composer (P3.5). */
  onOpenCoach: (request: CoachOpenRequest) => void;
  /** Raised after every write to the COROS calendar, so surfaces outside this
      view that read the same schedule can re-read it. */
  onScheduleChanged: () => void;
}

function scheduledWorkoutRemovalRef(entry: TrainingHubScheduledWorkoutEntry) {
  return {
    planId: entry.planId,
    idInPlan: entry.idInPlan,
    planProgramId: entry.planProgramId,
    pbVersion:
      typeof entry.rawProgram?.pbVersion === "number"
        ? entry.rawProgram.pbVersion
        : undefined
  };
}

async function removeScheduledWorkoutEntries(
  api: HeraclesRecordsApi,
  entries: TrainingHubScheduledWorkoutEntry[],
  onProgress: (done: number) => void
): Promise<
  Array<{ entry: TrainingHubScheduledWorkoutEntry; cause: unknown }>
> {
  const failures: Array<{
    entry: TrainingHubScheduledWorkoutEntry;
    cause: unknown;
  }> = [];

  // Schedule mutations share server-side plan state, so apply them in order
  // instead of racing several updates against the same COROS calendar.
  let done = 0;
  for (const entry of entries) {
    try {
      await api.removeScheduledWorkout(scheduledWorkoutRemovalRef(entry));
    } catch (cause: unknown) {
      failures.push({ entry, cause });
    }
    done += 1;
    onProgress(done);
  }

  return failures;
}

export function CalendarView({
  api,
  status,
  sportTypes,
  refreshToken,
  onMessage,
  onError,
  onOpenTraining,
  onOpenCoach,
  onScheduleChanged
}: CalendarViewProps) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  /* The day a thing was opened from, so its panel can step back to it. */
  const [dayReturn, setDayReturn] = useState<CalendarDay | null>(null);
  const [addTarget, setAddTarget] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  /*
   * A library workout opened from this screen, to be read. Only a scheduled
   * occurrence is editable here: a library workout is a template every future
   * use of it shares, so changing one from a day cell would rewrite sessions
   * the athlete is not looking at. Training Library owns that decision.
   */
  const [viewedProgramId, setViewedProgramId] = useState<string | null>(null);
  /*
   * A scheduled occurrence being edited, in Create workout's builder — the
   * form every other workout is written in — rather than an editor of its own.
   */
  const [editedOccurrence, setEditedOccurrence] = useState<
    Extract<WorkoutEditRef, { kind: "scheduled" }> | null
  >(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedWorkoutKeys, setSelectedWorkoutKeys] = useState<Set<string>>(
    () => new Set()
  );
  /* Whether the bulk removal question is open. */
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const bulkRemoveButtonRef = useRef<HTMLButtonElement>(null);
  /* Removals go to COROS one at a time, because they share server-side plan
     state. Twenty of them is twenty round trips behind a single "Removing…",
     so the button counts them off instead. */
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const anchorYear = anchor.getFullYear();
  const anchorMonth = anchor.getMonth();

  const weekKeys = useMemo(
    () => monthGridWeeks(anchorYear, anchorMonth),
    [anchorYear, anchorMonth]
  );

  const isInMonth = useCallback(
    (dateKey: string) => isKeyInMonth(dateKey, anchorYear, anchorMonth),
    [anchorYear, anchorMonth]
  );

  const authenticated = Boolean(status?.authenticated);
  const {
    weeks,
    loading,
    rangeLoaded,
    error,
    reload: reloadCalendarRange,
    applyOptimisticMove,
    todayKey
  } = useCalendarData({
    api,
    authenticated,
    weekKeys,
    refreshToken,
    isInMonth
  });

  // Every write here funnels through reload(), so this is the one place that
  // knows the COROS calendar just changed. Overview's "Training Calendar" card
  // reads the same schedule from App state, which is loaded once per launch --
  // without this hand-off a workout added here only showed up over there after
  // its Refresh button. It rides on the range reload rather than each call site
  // so a new mutation cannot forget it.
  const reload = useCallback(() => {
    reloadCalendarRange();
    onScheduleChanged();
  }, [onScheduleChanged, reloadCalendarRange]);

  /**
   * The header's Refresh: everything this screen can reach, not just the range.
   *
   * `reload` refetches the schedule, which nothing caches. The workout library
   * and the movement catalog are held for an hour on both sides of the bridge,
   * and a button labelled Refresh that left them alone would be telling the
   * athlete something untrue — the workout they just built on their phone
   * still would not be in the library panel.
   */
  const refreshAll = useCallback(() => {
    refreshWorkoutExerciseCatalogs();
    void api?.refreshWorkoutCaches().catch(() => undefined);
    reload();
  }, [api, reload]);

  const selectableWorkouts = useMemo(() => {
    const entries = new Map<string, TrainingHubScheduledWorkoutEntry>();
    for (const week of weeks) {
      for (const day of week.days) {
        if (day.isPast) {
          continue;
        }
        for (const entry of day.scheduled) {
          entries.set(scheduledWorkoutKey(entry), entry);
        }
      }
    }
    return [...entries.values()];
  }, [weeks]);

  const allSelectableSelected =
    selectableWorkouts.length > 0 &&
    selectableWorkouts.every((entry) =>
      selectedWorkoutKeys.has(scheduledWorkoutKey(entry))
    );

  const headline = monthLabel(anchorYear, anchorMonth);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedWorkoutKeys(new Set());
    setConfirmBulkDelete(false);
    setBulkProgress(null);
  }, []);

  const toggleSelectionMode = () => {
    if (selectionMode) {
      exitSelectionMode();
      return;
    }
    setSelection(null);
    setSelectionMode(true);
    setSelectedWorkoutKeys(new Set());
  };

  const toggleScheduledSelection = useCallback(
    (entry: TrainingHubScheduledWorkoutEntry) => {
      const key = scheduledWorkoutKey(entry);
      setSelectedWorkoutKeys((current) => {
        const next = new Set(current);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        return next;
      });
    },
    []
  );

  const toggleSelectAll = () => {
    setSelectedWorkoutKeys(
      allSelectableSelected
        ? new Set()
        : new Set(selectableWorkouts.map(scheduledWorkoutKey))
    );
  };

  const navigate = (direction: -1 | 1) => {
    exitSelectionMode();
    setAnchor((current) => {
      const next = new Date(current);
      next.setDate(1);
      next.setMonth(next.getMonth() + direction);
      return next;
    });
  };

  const handleDropEntry = useCallback(
    (payload: CalendarDragPayload, targetDay: string) => {
      if (mutating || payload.happenDay === targetDay) {
        return;
      }
      if (targetDay < todayKey) {
        onError(t("workout.libraryModal.past"));
        return;
      }
      setMutating(true);
      const rollback = applyOptimisticMove(payload, targetDay);
      void api
        .rescheduleWorkout(payload, targetDay)
        .then(() => {
          onMessage(
            t("calendar.moved", { name: payload.name, day: formatHappenDayLabel(targetDay) })
          );
        })
        .catch((cause: unknown) => {
          rollback();
          onError(cause instanceof Error ? cause.message : String(cause));
        })
        .finally(() => {
          setMutating(false);
          reload();
        });
    },
    [api, applyOptimisticMove, mutating, onError, onMessage, reload, todayKey]
  );

  const handleDelete = useCallback(
    (target: Extract<CalendarSelection, { kind: "scheduled" }>) => {
      setMutating(true);
      return api
        .removeScheduledWorkout(scheduledWorkoutRemovalRef(target.entry))
        .then(() => {
          onMessage(t("calendar.removed", { name: target.entry.name }));
          setSelection(null);
        })
        .catch((cause: unknown) => {
          onError(cause instanceof Error ? cause.message : String(cause));
        })
        .finally(() => {
          setMutating(false);
          reload();
        });
    },
    [api, onError, onMessage, reload]
  );

  const handleDeleteSelected = useCallback(() => {
    if (mutating || selectedWorkoutKeys.size === 0) {
      return;
    }

    const targets = selectableWorkouts.filter((entry) =>
      selectedWorkoutKeys.has(scheduledWorkoutKey(entry))
    );
    if (targets.length === 0) {
      exitSelectionMode();
      return;
    }

    setMutating(true);
    setBulkProgress({ done: 0, total: targets.length });
    void removeScheduledWorkoutEntries(api, targets, (done) =>
      setBulkProgress({ done, total: targets.length })
    )
      .then((failures) => {
        const removedCount = targets.length - failures.length;

        if (removedCount > 0) {
          onMessage(
            plural("calendar.removedMany", removedCount)
          );
        }

        if (failures.length === 0) {
          exitSelectionMode();
          return;
        }

        setSelectedWorkoutKeys(
          new Set(failures.map(({ entry }) => scheduledWorkoutKey(entry)))
        );
        setConfirmBulkDelete(false);
        const firstCause = failures[0]?.cause;
        const detail =
          firstCause instanceof Error
            ? firstCause.message
            : firstCause
              ? String(firstCause)
              : t("units.unknown");
        onError(
          plural("calendar.removeFailed", failures.length, { detail })
        );
      })
      .finally(() => {
        setMutating(false);
        setBulkProgress(null);
        reload();
      });
  }, [
    api,
    exitSelectionMode,
    mutating,
    onError,
    onMessage,
    reload,
    selectableWorkouts,
    selectedWorkoutKeys
  ]);

  /*
   * Which conversation a question goes in is asked here, over the Calendar,
   * and Mentor opens only once it is answered: opening Mentor first left the
   * athlete on another screen to make a choice about this one, and Cancel
   * stranded them there. Read failing, Mentor asks once it opens instead.
   */
  const [asking, setAsking] = useState<{ request: CoachOpenRequest; sessions: ChatSessionSummary[] } | null>(null);
  const askMentor = useCallback(
    (request: CoachOpenRequest) => {
      if (!api) {
        onOpenCoach(request);
        return;
      }
      void api
        .listChatSessions()
        .then((sessions) => setAsking({ request, sessions }))
        .catch(() => onOpenCoach(request));
    },
    [api, onOpenCoach]
  );

  /*
   * Ask Coach points at what it is about rather than pasting it (P3.5): a chip
   * beside the composer carries the week or the session, with the ids Coach's
   * read tools take, and the question is the athlete's to finish.
   */
  const handleAskCoachWeek = useCallback(
    (week: CalendarWeek) => {
      const keys = week.days.map((day) => day.dateKey);
      askMentor({
        prompt: t("calendar.ask.week"),
        scheduleRefs: [{ scope: "week", day: keys[0], label: t("calendar.ask.weekOf", { range: weekRangeLabel(keys) }) }]
      });
    },
    [askMentor]
  );

  const handleAskCoachSelection = useCallback(
    (target: CalendarSelection) => {
      if (target.kind === "day") {
        // The day as a whole (UAT): what was planned and done on it, for the
        // composer's header; Coach reads the day with its own tools.
        const items = dayItems(target.day);
        const names = items
          .map((item) => (item.kind === "scheduled" ? item.entry.name : item.activity.name ?? item.activity.sportName))
          .filter(Boolean);
        askMentor({
          prompt: target.day.isPast ? t("calendar.ask.dayPast") : t("calendar.ask.dayAhead"),
          scheduleRefs: [
            {
              scope: "day",
              day: target.day.dateKey,
              label: formatHappenDayLabel(target.day.dateKey),
              ...(names.length ? { detail: names.join(", ") } : {})
            }
          ]
        });
        return;
      }
      if (target.kind === "scheduled") {
        // The sport is for the composer's icon only; it is not stored.
        const scheduledSport = scheduledWorkoutSport(target.entry.sportType);
        askMentor({
          prompt: t("calendar.ask.session"),
          scheduleRefs: [
            {
              scope: "session",
              day: target.entry.happenDay,
              planId: target.entry.planId,
              idInPlan: target.entry.idInPlan,
              label: `${formatHappenDayLabel(target.entry.happenDay)} · ${target.entry.name}`,
              ...(scheduledSport ? { sport: scheduledSport } : {})
            }
          ]
        });
      } else {
        const activity = target.activity;
        const activitySport = activityWorkoutSport(activity.sportType);
        askMentor({
          prompt: t("calendar.ask.activity"),
          scheduleRefs: [
            {
              scope: "session",
              day: target.day.dateKey,
              ...(activity.activityId ? { activityId: activity.activityId } : {}),
              label: `${formatHappenDayLabel(target.day.dateKey)} · ${activity.name ?? activity.sportName ?? t("activity.untitled")}`,
              ...(activitySport ? { sport: activitySport } : {})
            }
          ]
        });
      }
    },
    [askMentor]
  );

  /* `done` counts what has finished, so the one in flight is the next — except
     after the last, where there is no next and the count would read "21 of 20"
     for the frame before the state clears. */
  const bulkProgressLabel = bulkProgress
    ? t("calendar.bulk.progress", { n: Math.min(bulkProgress.done + 1, bulkProgress.total), total: bulkProgress.total })
    : null;
  const bulkCount = selectedWorkoutKeys.size;

  if (!authenticated) {
    return (
      <section className="calendar-view">
        <div className="panel calendar-connect">
          <CalendarDays size={28} aria-hidden="true" />
          <h2>{t("calendar.connect.title")}</h2>
          <p>{t("calendar.connect.body")}</p>
          <button type="button" className="primary-button" onClick={onOpenTraining}>
            {t("calendar.connect.button")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="calendar-view">
      <header className="calendar-header">
        <div className="calendar-header-nav">
          <button
            type="button"
            className="calendar-nav-button"
            onClick={() => {
              exitSelectionMode();
              setAnchor(new Date());
            }}
          >
            {t("calendar.detail.today")}
          </button>
          <div className="calendar-nav-arrows">
            <button
              type="button"
              className="calendar-nav-button calendar-nav-arrow"
              onClick={() => navigate(-1)}
              aria-label={t("calendar.prevMonth")}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="calendar-nav-button calendar-nav-arrow"
              onClick={() => navigate(1)}
              aria-label={t("calendar.nextMonth")}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <h2 className="calendar-headline">{headline}</h2>
          {loading ? <span className="calendar-loading">{t("calendar.loadingShort")}</span> : null}
        </div>
        <div className="calendar-header-actions">
          <button
            type="button"
            className={`calendar-nav-button calendar-select-button ${selectionMode ? "is-active" : ""}`}
            onClick={toggleSelectionMode}
            disabled={
              mutating || (!selectionMode && selectableWorkouts.length === 0)
            }
            aria-pressed={selectionMode}
            title={
              selectionMode
                ? t("calendar.select.cancelTitle")
                : selectableWorkouts.length === 0
                  ? t("calendar.select.none")
                  : t("calendar.select.many")
            }
          >
            {selectionMode ? (
              <X size={14} aria-hidden="true" />
            ) : (
              <ListChecks size={14} aria-hidden="true" />
            )}
            {selectionMode ? t("calendar.select.cancel") : t("calendar.select.button")}
          </button>
          <button
            type="button"
            className="calendar-nav-button calendar-library-button"
            onClick={() => setLibraryOpen(true)}
            disabled={selectionMode}
          >
            <BookOpen size={14} aria-hidden="true" />
            {t("calendar.library")}
          </button>
          <button
            type="button"
            className="calendar-nav-button calendar-nav-arrow"
            onClick={refreshAll}
            title={t("calendar.refresh")}
            aria-label={t("calendar.refreshLabel")}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error ? <p className="calendar-error">{error}</p> : null}

      {selectionMode ? (
        <div
          className="calendar-selection-bar"
          role="toolbar"
          aria-label={t("calendar.select.toolbar")}
        >
          <div className="calendar-selection-summary" aria-live="polite">
            <span className="calendar-selection-icon" aria-hidden="true">
              <ListChecks size={15} />
            </span>
            <strong>{plural("calendar.select.count", selectedWorkoutKeys.size)}</strong>
            <span>{t("calendar.select.hint")}</span>
          </div>
          <div className="calendar-selection-actions">
            <button
              type="button"
              className="ghost-button"
              onClick={toggleSelectAll}
              disabled={mutating || selectableWorkouts.length === 0}
            >
              {allSelectableSelected ? t("calendar.select.deselectAll") : t("calendar.select.all")}
            </button>
            {selectedWorkoutKeys.size > 0 ? (
              <button
                type="button"
                className="ghost-button"
                onClick={() => setSelectedWorkoutKeys(new Set())}
                disabled={mutating}
              >
                {t("calendar.select.clear")}
              </button>
            ) : null}
            <button
              ref={bulkRemoveButtonRef}
              type="button"
              className="ghost-button calendar-selection-delete"
              onClick={() => setConfirmBulkDelete(true)}
              disabled={mutating || selectedWorkoutKeys.size === 0}
            >
              <Trash2 size={14} aria-hidden="true" />
              {bulkProgressLabel ??
                (mutating
                  ? t("calendar.removing")
                  : selectedWorkoutKeys.size
                    ? t("calendar.select.removeCount", { count: formatCount(selectedWorkoutKeys.size) })
                    : t("calendar.select.remove"))}
            </button>
          </div>
        </div>
      ) : null}

      <CalendarGrid
        weeks={weeks}
        loading={loading}
        placeholder={!rangeLoaded && !error}
        busy={mutating}
        selectionMode={selectionMode}
        selectedWorkoutKeys={selectedWorkoutKeys}
        onSelectScheduled={(day, entry) => {
          setDayReturn(null);
          setSelection({ kind: "scheduled", day, entry });
        }}
        onSelectActivity={(day, activity: TrainingHubActivity) => {
          setDayReturn(null);
          setSelection({ kind: "activity", day, activity });
        }}
        onSelectDay={(day) => {
          setDayReturn(null);
          setSelection(daySelection(day));
        }}
        onToggleScheduled={toggleScheduledSelection}
        onAdd={setAddTarget}
        onDropEntry={handleDropEntry}
        onAskCoachWeek={handleAskCoachWeek}
      />

      {/* Portalled to <body> to clear the shell's stacking context, as the plan
          editor is. It stays up while the removals run, counting them off,
          and the removal closes it whichever way it ends. */}
      {confirmBulkDelete
        ? createPortal(
            <ConfirmDialog
              title={plural("calendar.bulk.title", bulkCount)}
              description={plural("calendar.bulk.body", bulkCount)}
              confirmLabel={plural("calendar.bulk.confirm", bulkCount)}
              danger
              busy={
                mutating
                  ? { target: "confirm", label: bulkProgressLabel ?? t("calendar.removing") }
                  : undefined
              }
              onConfirm={handleDeleteSelected}
              onCancel={() => {
                setConfirmBulkDelete(false);
                bulkRemoveButtonRef.current?.focus();
              }}
            />,
            document.body
          )
        : null}

      {asking ? (
        <CoachAskPicker
          subject={askPickerSubject(asking.request)}
          sessions={asking.sessions}
          onPick={(sessionId) => {
            const { request } = asking;
            setAsking(null);
            onOpenCoach({ ...request, picked: { sessionId } });
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}

      <DayDetailPanel
        api={api}
        selection={selection}
        sportTypes={sportTypes}
        deleting={mutating}
        onClose={() => {
          setDayReturn(null);
          setSelection(null);
        }}
        onDelete={handleDelete}
        onAskCoach={handleAskCoachSelection}
        onOpenItem={(item) => {
          setDayReturn(item.day);
          setSelection(item);
        }}
        onBackToDay={
          dayReturn
            ? () => {
                setSelection({ kind: "day", day: dayReturn });
                setDayReturn(null);
              }
            : undefined
        }
        onAdd={(dateKey) => {
          setDayReturn(null);
          setSelection(null);
          setAddTarget(dateKey);
        }}
        onEdit={(target) => {
          setSelection(null);
          setEditedOccurrence({
            kind: "scheduled",
            happenDay: target.entry.happenDay,
            planId: target.entry.planId,
            idInPlan: target.entry.idInPlan,
            planProgramId: target.entry.planProgramId
          });
        }}
        onError={onError}
      />

      {addTarget ? (
        <AddWorkoutModal
          api={api}
          dateKey={addTarget}
          sportTypes={sportTypes}
          onClose={() => setAddTarget(null)}
          onScheduled={(message) => {
            onMessage(message);
            setAddTarget(null);
            reload();
          }}
          onError={onError}
          covered={viewedProgramId !== null}
          onViewLibrary={setViewedProgramId}
        />
      ) : null}

      {libraryOpen ? (
        <WorkoutLibraryModal
          api={api}
          onClose={() => setLibraryOpen(false)}
          covered={viewedProgramId !== null}
          onView={setViewedProgramId}
          onScheduled={(message) => {
            onMessage(message);
            setLibraryOpen(false);
            reload();
          }}
          onError={onError}
        />
      ) : null}

      {viewedProgramId ? (
        <WorkoutViewModal
          api={api}
          views={[{ id: "library", label: "", source: { kind: "library", programId: viewedProgramId } }]}
          onClose={() => setViewedProgramId(null)}
        />
      ) : null}

      {editedOccurrence ? (
        <WorkoutBuilderModal
          api={api}
          source={{ kind: "scheduled", editRef: editedOccurrence }}
          heading={{
            eyebrow: formatHappenDayLabel(editedOccurrence.happenDay),
            title: t("workout.e.editWorkout")
          }}
          confirmDiscard={({ keep, discard }) => (
            <ConfirmDialog
              title={t("workout.e.discardTitle")}
              description={t("workout.e.discardBody")}
              confirmLabel={t("workout.e.discard")}
              cancelLabel={t("workout.e.keepEditing")}
              danger
              onConfirm={discard}
              onCancel={keep}
            />
          )}
          onClose={() => setEditedOccurrence(null)}
          onSaved={(result) => {
            onMessage(
              result.verified
                ? t("calendar.updated")
                : (result.warning ?? t("calendar.updatedPending"))
            );
            setEditedOccurrence(null);
            reload();
          }}
          onError={onError}
        />
      ) : null}
    </section>
  );
}
