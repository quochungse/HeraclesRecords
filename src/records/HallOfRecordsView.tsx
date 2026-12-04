import { useEffect, useMemo, useState } from "react";
import { ChevronDown, CloudOff, LockKeyhole, RefreshCw } from "lucide-react";
import type { TrainingHubActivity } from "../../electron/types";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import { OptionGroup } from "../components/OptionGroup";
import {
  STAGE_NUMERALS,
  labourStageKey,
  type LabourState,
  type LabourStageState
} from "./labours";
import {
  dateOfDay,
  formatDayShort,
  type Milestone,
  type WithinReach
} from "./milestones";
import { ApotheosisMedal, LabourEmblem } from "./recordsIcons";
import { PersonalRecordsBoard } from "./PersonalRecordsBoard";
import { useTodayKey } from "../training/useTodayKey";
import {
  FILTER_LABELS,
  filtersInUse,
  foldTimeline,
  groupTimeline,
  matchesFilter,
  visibleInMonth,
  type TimelineFilter,
  type TimelineMonth
} from "./timelineModel";
import {
  usePlaceNames,
  useRecordsBackfill,
  type HallOfRecordsState
} from "./useHallOfRecords";
import { plural, t, weekdayNames } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { labourCategory, labourMyth, labourName, labourShort, labourStage } from "./labourWords";
import type { LabourId } from "./labours";
import "./records.css";

/** The hall's three screens, each its own destination on the rail. */
export type HallSection = "timeline" | "records" | "labours";

export type MilestoneActivity = NonNullable<Milestone["activity"]>;

interface HallOfRecordsViewProps {
  api: HeraclesRecordsApi;
  records: HallOfRecordsState;
  activities: readonly TrainingHubActivity[];
  connected: boolean;
  /** Milestones the athlete has not seen yet, marked "New". */
  newIds: ReadonlySet<string>;
  /** Labour stages the athlete has not seen yet, as `labourStageKey`, marked "New". */
  newStages: ReadonlySet<string>;
  onOpenActivity: (activity: MilestoneActivity) => void;
  onOpenOverview: () => void;
  /** The activity list is being asked for again. */
  retrying?: boolean;
  onRetryActivities?: () => void;
  section: HallSection;
  /**
   * The Labours screen's stage dates open the milestone that reached it on
   * the Timeline; App takes the athlete there.
   */
  onShowMilestone?: (id: string) => void;
  /** A labour complete, its emblem or name clicked: its celebration again. */
  onCelebrate?: (labourId: LabourId) => void;
  /** A milestone something sent the athlete to, on the Timeline. Taken once. */
  focusRequest?: string | null;
  onFocusHandled?: () => void;
}

const SECTION_TITLE: Readonly<Record<HallSection, () => string>> = {
  timeline: () => t("nav.timeline"),
  records: () => t("nav.personalRecords"),
  labours: () => t("nav.labours")
};

/** Short weekday names Sunday first, as `Date.getDay` counts. */
function weekdayOf(date: Date): string {
  const monday = weekdayNames("short");
  return monday[(date.getDay() + 6) % 7] ?? "";
}
const TOTAL_STAGES = 36;

/**
 * The Hall of Records' three screens — the Timeline of every milestone, newest
 * first; Personal Records; and the Twelve Labours read off the milestones —
 * each a destination on the rail, drawn by this one module (`section`).
 *
 * Everything on them is worked out in App (`useHallOfRecords`) so the rail and
 * the notifications know it on any screen; what costs a request — reading the
 * older activities for their best efforts and start, and naming the places —
 * happens only while one of them is open.
 */
export function HallOfRecordsView({
  api,
  records,
  activities,
  connected,
  newIds,
  newStages,
  onOpenActivity,
  onOpenOverview,
  retrying = false,
  onRetryActivities,
  section,
  onShowMilestone,
  onCelebrate,
  focusRequest,
  onFocusHandled
}: HallOfRecordsViewProps) {
  const { locale } = useI18n();
  // How long a record has stood turns over at midnight with the screen open.
  const today = useTodayKey();
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const [openGaps, setOpenGaps] = useState<Set<string>>(() => new Set());
  const [openMonths, setOpenMonths] = useState<Set<string>>(() => new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const { result, labours, ready } = records;

  // A sample's activities are nobody's: nothing about them is asked of COROS
  // or of a geocoder.
  const live = connected && !records.sample;
  const backfill = useRecordsBackfill({
    api,
    activities,
    summaries: records.summaries,
    enabled: live,
    onSummaries: records.mergeSummaries
  });
  usePlaceNames({
    places: result.places,
    enabled: live,
    onNamed: records.refreshPlaceLabels
  });

  const filters = useMemo(() => filtersInUse(result.milestones), [result.milestones]);
  const shown = useMemo(
    () => result.milestones.filter((milestone) => matchesFilter(milestone, filter)),
    [result.milestones, filter]
  );
  const timeline = useMemo(
    () => foldTimeline(groupTimeline(shown), openGaps, openMonths),
    // The month names are words: a language switch draws them again.
    [shown, openGaps, openMonths, locale]
  );

  // A stage's date on the Labours screen opens the milestone that reached it.
  useEffect(() => {
    if (!focus || section !== "timeline") return;
    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(`milestone-${focus}`);
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
      element?.querySelector<HTMLElement>("button, [tabindex]")?.focus({ preventScroll: true });
      setFocus(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focus, section, timeline]);

  const labourOf = useMemo(
    () => new Map(labours.map((labour) => [labour.definition.id, labour])),
    [labours]
  );

  const reachedStages = labours.reduce((total, labour) => total + labour.reached, 0);
  const completeLabours = labours.filter((labour) => labour.complete).length;
  const first = result.milestones.find((milestone) => milestone.id === "start");

  // The month is opened for good, not for the jump: held open only while
  // `focus` was set, it folded back into its gap a frame after the scroll began.
  useEffect(() => {
    if (!focusRequest || section !== "timeline") return;
    const month = result.milestones.find((milestone) => milestone.id === focusRequest)?.day.slice(0, 6);
    if (month) setOpenMonths((current) => new Set(current).add(month));
    setFilter("all");
    setFocus(focusRequest);
    onFocusHandled?.();
  }, [focusRequest, section, result.milestones, onFocusHandled]);

  if (!connected && !records.sample) {
    return (
      <section className="records-view">
        <header className="records-page-header">
          <div>
            <h1>{SECTION_TITLE[section]()}</h1>
            <p>{t(`records.sub.${section}`)}</p>
          </div>
        </header>
        <section className="panel data-connect-panel">
          <LockKeyhole size={24} aria-hidden="true" />
          <div>
            <h3>{t("common.connectFirst.title")}</h3>
            <p>{t("records.connectBody")}</p>
          </div>
          <button type="button" className="primary-button" onClick={onOpenOverview}>
            {t("common.openOverview")}
          </button>
        </section>
      </section>
    );
  }

  return (
    <section className="records-view">
      <header className="records-page-header">
        <div>
          <h1>{SECTION_TITLE[section]()}</h1>
          <p>
            {!ready && !records.failed
              ? t("records.reading")
              : section === "timeline" && ready && first
                ? plural("records.since", result.milestones.length, { day: formatDayShort(first.day) })
                : section === "labours" && ready
                  ? t("records.stagesOf", { n: reachedStages, total: TOTAL_STAGES })
                  : t(`records.sub.${section}`)}
          </p>
        </div>
      </header>

      {/* A sample says so on the toolbar's trigger ("Sample · 1"), as the
          Strength screen's does, and not here: the realistic preset is for
          screenshots of the hall as an athlete sees it. */}
      {backfill.remaining !== undefined && backfill.remaining > 0 ? (
        <p className="records-backfill" role="status">
          {backfill.paused
            ? plural("records.backfill.paused", backfill.remaining)
            : plural("records.backfill.reading", backfill.remaining)}
        </p>
      ) : null}

      {records.failed ? (
        <section className="panel data-connect-panel">
          <CloudOff size={24} aria-hidden="true" />
          <div>
            <h3>{t("records.failed.title")}</h3>
            <p>{t("records.failed.body")}</p>
          </div>
          {onRetryActivities ? (
            <button
              type="button"
              className="primary-button"
              disabled={retrying}
              onClick={onRetryActivities}
            >
              <RefreshCw size={14} aria-hidden="true" className={retrying ? "spin" : undefined} />
              {retrying ? t("records.loading") : t("common.tryAgain")}
            </button>
          ) : null}
        </section>
      ) : !ready || (section === "records" && !records.recordsRead) ? (
        <RecordsSkeleton />
      ) : result.milestones.length === 0 ? (
        <section className="panel records-empty">
          <h2>{t("records.empty.title")}</h2>
          <p>{t("records.empty.body")}</p>
        </section>
      ) : section === "timeline" ? (
        <>
          {result.withinReach.length > 0 ? (
            <WithinReachRow items={result.withinReach} labourOf={labourOf} />
          ) : null}

          {filters.length > 2 ? (
            <OptionGroup<TimelineFilter>
              className="records-filters"
              label={t("records.show")}
              value={filter}
              onChange={setFilter}
              options={filters.map((value) => ({ value, label: FILTER_LABELS[value] }))}
            />
          ) : null}

          {timeline.map(({ year, blocks }) => (
            <section key={year.year} className="records-year" aria-labelledby={`records-year-${year.year}`}>
              <div className="records-year-head">
                <h2 id={`records-year-${year.year}`}>{year.year}</h2>
                <span>{plural("records.milestones", year.count)}</span>
              </div>
              <div className="records-line">
                {blocks.map((block) =>
                  block.kind === "gap" ? (
                    <div key={block.id} className="records-slot records-gap-slot">
                      <span aria-hidden="true" />
                      <span className="records-node is-gap" aria-hidden="true" />
                      <button
                        type="button"
                        className="records-gap"
                        onClick={() => setOpenGaps((current) => new Set(current).add(block.id))}
                      >
                        <strong>{block.label}</strong>
                        <span>{plural("records.milestones", block.count)}</span>
                        {block.note ? <em>{block.note}</em> : null}
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <MonthBlock
                      key={block.month.key}
                      month={block.month}
                      expanded={openMonths.has(block.month.key)}
                      onExpand={() =>
                        setOpenMonths((current) => new Set(current).add(block.month.key))
                      }
                      newIds={newIds}
                      labourOf={labourOf}
                      onOpenActivity={onOpenActivity}
                    />
                  )
                )}
              </div>
            </section>
          ))}
        </>
      ) : section === "records" ? (
        <PersonalRecordsBoard
          board={result.board}
          today={today}
          reading={backfill.remaining === undefined ? live : backfill.remaining > 0}
          onOpenActivity={onOpenActivity}
        />
      ) : (
        <LaboursBoard
          labours={labours}
          reachedStages={reachedStages}
          completeLabours={completeLabours}
          newStages={newStages}
          onShowMilestone={(id) => onShowMilestone?.(id)}
          onCelebrate={onCelebrate}
        />
      )}
    </section>
  );
}

function RecordsSkeleton() {
  return (
    <div className="records-skeleton" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

// --- Within reach ----------------------------------------------------------------

function WithinReachRow({
  items,
  labourOf
}: {
  items: readonly WithinReach[];
  labourOf: ReadonlyMap<string, LabourState>;
}) {
  return (
    <section className="records-reach" aria-labelledby="records-reach-title">
      <h2 id="records-reach-title" className="records-section-label">
        {t("records.withinReach")}
      </h2>
      <div className="records-reach-grid">
        {items.map((item) => (
          <article key={item.id} className="panel records-reach-card">
            <div className="records-reach-head">
              {item.labour ? (
                <LabourEmblem
                  id={item.labour.id}
                  reached={labourOf.get(item.labour.id)?.reached ?? 0}
                  size="chip"
                />
              ) : (
                <span className={`records-dot is-${item.sport ?? "other"}`} aria-hidden="true" />
              )}
              <div>
                <p className="records-eyebrow">{item.label}</p>
                <h3>{item.title}</h3>
              </div>
            </div>
            <div
              className="records-progress"
              role="progressbar"
              aria-label={item.title}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(item.ratio * 100)}
            >
              <span style={{ width: `${Math.round(item.ratio * 100)}%` }} />
            </div>
            <div className="records-reach-foot">
              <span className="figure">{item.value}</span>
              <span>{item.hint}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

// --- The timeline -------------------------------------------------------------------

function MonthBlock({
  month,
  expanded,
  onExpand,
  newIds,
  labourOf,
  onOpenActivity
}: {
  month: TimelineMonth;
  expanded: boolean;
  onExpand: () => void;
  newIds: ReadonlySet<string>;
  labourOf: ReadonlyMap<string, LabourState>;
  onOpenActivity: (activity: MilestoneActivity) => void;
}) {
  const entries = visibleInMonth(month, expanded);
  return (
    <>
      <div className="records-slot records-month-slot">
        <span aria-hidden="true" />
        <span className="records-node is-month" aria-hidden="true" />
        <div className="records-month-head">
          <h3 className="records-month">{month.label}</h3>
          <span>
            {plural("records.monthCount", month.milestones.length)}
          </span>
        </div>
      </div>
      {entries.map((entry) =>
        entry.kind === "milestone" ? (
          <MilestoneSlot
            key={entry.milestone.id}
            milestone={entry.milestone}
            isNew={newIds.has(entry.milestone.id)}
            labourOf={labourOf}
            onOpenActivity={onOpenActivity}
          />
        ) : (
          <div key="more" className="records-slot records-more-slot">
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <button type="button" className="records-more" onClick={onExpand}>
              <strong>{t("records.more", { n: entry.hidden.length })}</strong>
              <span>
                {entry.hidden
                  .slice(0, 2)
                  .map((milestone) => milestone.title.replace(/ — .*$/, ""))
                  .join(" · ")}
              </span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        )
      )}
    </>
  );
}

function MilestoneTitle({
  milestone,
  onOpenActivity,
  className
}: {
  milestone: Milestone;
  onOpenActivity: (activity: MilestoneActivity) => void;
  className: string;
}) {
  const activity = milestone.activity;
  if (!activity) {
    return <span className={className}>{milestone.title}</span>;
  }
  return (
    <button
      type="button"
      className={`${className} records-title-link`}
      onClick={() => onOpenActivity(activity)}
      title={t("records.openSession")}
    >
      {milestone.title}
    </button>
  );
}

function LabourBadge({
  milestone,
  labourOf,
  large
}: {
  milestone: Milestone;
  labourOf: ReadonlyMap<string, LabourState>;
  large: boolean;
}) {
  const tag = milestone.labour;
  if (!tag) return null;
  const labour = labourOf.get(tag.id);
  if (!labour) return null;
  // The badge is full gold on the milestone that completed the labour.
  const completing =
    labour.complete &&
    labour.stages.every((stage) => stage.reached && stage.reached.day <= milestone.day);
  const stageText = completing
    ? t("records.labourComplete")
    : t("records.labourStage", { stage: STAGE_NUMERALS[tag.stage] });
  return (
    <span
      className={`records-badge ${large ? "is-large" : ""} ${completing ? "is-complete" : ""}`}
      title={`${labourName(tag.id)} — ${stageText}`}
    >
      <LabourEmblem id={tag.id} reached={completing ? 3 : Math.min(tag.stage, 2)} size={large ? "tag" : "badge"} />
      {large ? (
        <span className="records-badge-text">
          <strong>{labourName(tag.id)}</strong>
          <span>{stageText}</span>
        </span>
      ) : (
        <span className="records-badge-text">
          {labourShort(tag.id)} <strong>{STAGE_NUMERALS[tag.stage]}</strong>
        </span>
      )}
    </span>
  );
}

function MilestoneSlot({
  milestone,
  isNew,
  labourOf,
  onOpenActivity
}: {
  milestone: Milestone;
  isNew: boolean;
  labourOf: ReadonlyMap<string, LabourState>;
  onOpenActivity: (activity: MilestoneActivity) => void;
}) {
  const date = dateOfDay(milestone.day);
  const isStart = milestone.id === "start";
  const kind = isStart ? "start" : milestone.major ? "card" : "row";
  const sport = milestone.sport ?? (milestone.category === "plan" || milestone.labour?.stage === 3 ? "accent" : "none");
  return (
    <div
      id={`milestone-${milestone.id}`}
      className={`records-slot records-milestone is-${kind}`}
    >
      <div className="records-date">
        <span className="figure">{date.getDate()}</span>
        <span>{weekdayOf(date)}</span>
      </div>
      <span className={`records-node is-${kind} is-${sport}`} aria-hidden="true" />
      {kind === "card" ? (
        <article className={`panel records-card ${milestone.labour?.stage === 3 && labourOf.get(milestone.labour.id)?.complete ? "is-gilded" : ""}`}>
          <div className="records-card-head">
            <div>
              <p className="records-eyebrow">
                {milestone.kind}
                {isNew ? <span className="records-new">{t("records.new")}</span> : null}
              </p>
              <MilestoneTitle
                milestone={milestone}
                onOpenActivity={onOpenActivity}
                className="records-card-title"
              />
            </div>
            <LabourBadge milestone={milestone} labourOf={labourOf} large />
          </div>
          {milestone.figures && milestone.figures.length > 0 ? (
            <dl className="records-figures">
              {milestone.figures.map((figure) => (
                <div key={figure.label}>
                  <dt>{figure.label}</dt>
                  <dd>
                    <span className="figure">{figure.value}</span>
                    {figure.unit ? <span className="records-figure-unit">{figure.unit}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : milestone.detail ? (
            <p className="records-detail">{milestone.detail}</p>
          ) : null}
          {milestone.context ? <p className="records-context">{milestone.context}</p> : null}
        </article>
      ) : (
        <div className="records-row">
          <div>
            <p className={`records-eyebrow ${isStart ? "is-start" : ""}`}>
              {milestone.kind}
              {isNew ? <span className="records-new">{t("records.new")}</span> : null}
            </p>
            <MilestoneTitle
              milestone={milestone}
              onOpenActivity={onOpenActivity}
              className="records-row-title"
            />
            {milestone.detail ? <p className="records-detail">{milestone.detail}</p> : null}
          </div>
          <LabourBadge milestone={milestone} labourOf={labourOf} large={false} />
        </div>
      )}
    </div>
  );
}

// --- The Twelve Labours ----------------------------------------------------------------

function LaboursBoard({
  labours,
  reachedStages,
  completeLabours,
  newStages,
  onShowMilestone,
  onCelebrate
}: {
  labours: readonly LabourState[];
  reachedStages: number;
  completeLabours: number;
  newStages: ReadonlySet<string>;
  onShowMilestone: (id: string) => void;
  onCelebrate?: (labourId: LabourId) => void;
}) {
  return (
    <>
      <section className="panel records-apotheosis" aria-labelledby="records-apotheosis-title">
        <ApotheosisMedal reached={reachedStages} total={TOTAL_STAGES} />
        <div className="records-apotheosis-copy">
          <h2 id="records-apotheosis-title" className="records-section-label is-accent">
            {t("records.apotheosis")}
          </h2>
          <p className="records-apotheosis-count">
            <span className="figure">{reachedStages}</span>
            <span>{t("records.apotheosisCount", { total: TOTAL_STAGES, complete: completeLabours })}</span>
          </p>
          <p className="records-apotheosis-note">
            {t("records.apotheosisNote")}
          </p>
        </div>
        <div className="records-pips" aria-label={t("records.pipsAria")}>
          {labours.map((labour) => (
            <span
              key={labour.definition.id}
              className="records-pip-column"
              title={`${labourName(labour.definition.id)} — ${t("records.reachedOf", { n: labour.reached })}`}
            >
              {[1, 2, 3].map((index) => (
                <span key={index} className={index <= labour.reached ? "is-reached" : ""} />
              ))}
            </span>
          ))}
        </div>
      </section>

      <div className="records-labours">
        {labours.map((labour) => (
          <LabourCard
            key={labour.definition.id}
            labour={labour}
            newStages={newStages}
            onShowMilestone={onShowMilestone}
            onCelebrate={onCelebrate}
          />
        ))}
      </div>
    </>
  );
}

function LabourCard({
  labour,
  newStages,
  onShowMilestone,
  onCelebrate
}: {
  labour: LabourState;
  newStages: ReadonlySet<string>;
  onShowMilestone: (id: string) => void;
  onCelebrate?: (labourId: LabourId) => void;
}) {
  const { definition } = labour;
  const emblem = <LabourEmblem id={definition.id} reached={labour.reached} size="card" />;
  // A labour complete: its emblem and its name show its celebration again.
  // The name is the one in the tab order; the emblem is the bigger target.
  const celebrate = labour.complete && onCelebrate ? () => onCelebrate(definition.id) : undefined;
  return (
    <article
      className={`panel records-labour ${labour.complete ? "is-complete" : ""}`}
      aria-labelledby={`labour-${definition.id}`}
    >
      <div className="records-labour-head">
        {celebrate ? (
          <button
            type="button"
            className="records-labour-celebrate"
            tabIndex={-1}
            aria-hidden="true"
            title={t("records.celebration.again")}
            onClick={celebrate}
          >
            {emblem}
          </button>
        ) : (
          emblem
        )}
        <div>
          <p className="records-eyebrow">{labourCategory(definition.id)}</p>
          <h3 id={`labour-${definition.id}`}>
            {celebrate ? (
              <button
                type="button"
                className="records-labour-celebrate is-name"
                title={t("records.celebration.again")}
                onClick={celebrate}
              >
                {labourName(definition.id)}
              </button>
            ) : (
              labourName(definition.id)
            )}
          </h3>
          <div className="records-labour-status">
            {labour.complete ? (
              <span className="records-complete">{t("records.complete")}</span>
            ) : (
              <>
                <span className="records-stage-count figure">
                  {labour.reached > 0 ? STAGE_NUMERALS[labour.reached as 1 | 2] : "0"} / III{/* i18n-ignore: numerals */}
                </span>
                <span className="records-labour-pips" aria-hidden="true">
                  {[1, 2, 3].map((index) => (
                    <span key={index} className={index <= labour.reached ? "is-reached" : ""} />
                  ))}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      <p className="records-myth">{labourMyth(definition.id)}</p>
      <ol className="records-stages">
        {labour.stages.map((stage) => (
          <StageRow
            key={stage.stage}
            labourId={definition.id}
            stage={stage}
            current={!stage.reached && labour.stages.find((candidate) => !candidate.reached) === stage}
            isNew={newStages.has(labourStageKey(definition.id, stage.stage))}
            onShowMilestone={onShowMilestone}
          />
        ))}
      </ol>
    </article>
  );
}

function StageRow({
  labourId,
  stage,
  current,
  isNew,
  onShowMilestone
}: {
  labourId: LabourId;
  stage: LabourStageState;
  current: boolean;
  isNew: boolean;
  onShowMilestone: (id: string) => void;
}) {
  const state = stage.reached ? "reached" : current ? "current" : "open";
  const reached = stage.reached;
  return (
    <li className={`records-stage is-${state}`}>
      <span className="records-stage-pip">{STAGE_NUMERALS[stage.stage]}</span>
      <div>
        <div className="records-stage-line">
          <span className="records-stage-title">{labourStage(labourId, stage.stage)}</span>
          {isNew ? <span className="records-new">{t("records.new")}</span> : null}
          {reached ? (
            <button
              type="button"
              className="records-stage-date"
              onClick={() => onShowMilestone(reached.milestoneId)}
              title={t("records.showOnTimeline")}
            >
              {formatDayShort(reached.day)}
            </button>
          ) : null}
        </div>
        {/* Only the stage being worked on says how far along it is: the same
            count under every open stage ("73 / 250 h", "73 / 500 h") reads as
            noise, and the next one is there to be read once this one is done. */}
        {current && stage.progress ? (
          <div className="records-stage-progress">
            {stage.progress.ratio !== undefined ? (
              <span className="records-progress is-thin" aria-hidden="true">
                <span style={{ width: `${Math.round(stage.progress.ratio * 100)}%` }} />
              </span>
            ) : null}
            <span>{stage.progress.text}</span>
          </div>
        ) : null}
      </div>
    </li>
  );
}
