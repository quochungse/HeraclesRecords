import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Search, X } from "lucide-react";
import type { ActivityDetailSummary, TrainingHubActivity, TrainingHubActivityDetail } from "../../electron/types";
import { t, type MessageKey } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import {
  formatDistanceMeters,
  formatDurationSeconds,
  formatPaceSecondsPerKm,
  formatTrainingTableWhen
} from "../training/formatters";
import { ActivityBenefitChips } from "../training/components/TrainingBenefitChip";
import type { BenefitZoneFamily, TrainingBenefitReading } from "../training/trainingBenefit";
import { useUnitSystem } from "../units/UnitSystemProvider";
import { compareSuggestions, runReps, type SuggestionReason } from "./runCompareModel";
import { paceSecondsPerKm, runSeconds } from "./runMetrics";
import "./runCompare.css";

/** What the picker offers from: every run, and what is known of each without asking COROS. */
export interface CompareChoices {
  runs: readonly TrainingHubActivity[];
  summaryOf: (activityId: string) => ActivityDetailSummary | undefined;
  benefitFamily?: BenefitZoneFamily;
  onCompare: (activity: TrainingHubActivity) => void;
}

/** Rows listed at first, and added by each "Show more": a long history is thousands of runs. */
const PAGE = 40;

const REASON_KEYS: Readonly<Record<SuggestionReason, MessageKey>> = {
  sameFormat: "compare.picker.sameFormat",
  sameSize: "compare.picker.sameSize",
  sameLabel: "compare.picker.sameLabel"
};

function nameOf(activity: TrainingHubActivity): string {
  return activity.name?.trim() || activity.sportName || t("run.run");
}

function ComparePicker({
  run,
  detail,
  reading,
  choices,
  exclude,
  onClose
}: {
  run: TrainingHubActivity;
  detail: TrainingHubActivityDetail;
  reading: TrainingBenefitReading | undefined;
  choices: CompareChoices;
  /** The run already set beside this one, which there is no point offering again. */
  exclude?: string;
  onClose: () => void;
}) {
  useI18n();
  const { unitSystem } = useUnitSystem();
  const { runs, summaryOf, benefitFamily, onCompare } = choices;
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  const others = useMemo(
    () =>
      runs
        .filter((other) => other.activityId !== run.activityId && other.activityId !== exclude)
        .sort((left, right) => (right.startTime ?? 0) - (left.startTime ?? 0)),
    [exclude, run, runs]
  );
  const suggested = useMemo(
    () => compareSuggestions(run, reading, runReps(detail, run.sportType), others, summaryOf, benefitFamily),
    [benefitFamily, detail, others, reading, run, summaryOf]
  );
  const wanted = query.trim().toLocaleLowerCase();
  const found = useMemo(
    () =>
      wanted
        ? others.filter((other) =>
            // The date as its row writes it: many runs go by one name.
            `${nameOf(other)} ${formatTrainingTableWhen(other.startTime)}`.toLocaleLowerCase().includes(wanted)
          )
        : others,
    [others, wanted]
  );

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", close, true);
    return () => document.removeEventListener("keydown", close, true);
  }, [onClose]);

  const row = (activity: TrainingHubActivity, reason?: SuggestionReason) => (
    <li key={activity.activityId}>
      <button
        type="button"
        className="compare-choice"
        onClick={() => {
          onCompare(activity);
          onClose();
        }}
      >
        <span className="compare-choice-what">
          <strong>{nameOf(activity)}</strong>
          <span className="compare-choice-when">
            {formatTrainingTableWhen(activity.startTime)}
            {reason ? <em>{t(REASON_KEYS[reason])}</em> : null}
          </span>
        </span>
        <span className="compare-choice-label">
          <ActivityBenefitChips
            sportType={activity.sportType}
            intensity={summaryOf(activity.activityId)?.intensity}
            family={benefitFamily}
          />
        </span>
        <span className="compare-choice-figures">
          <span>{formatDistanceMeters(activity.distance, unitSystem)}</span>
          <span>{formatDurationSeconds(runSeconds(activity))}</span>
          <span>{formatPaceSecondsPerKm(paceSecondsPerKm(activity), unitSystem)}</span>
        </span>
      </button>
    </li>
  );

  return createPortal(
    <div
      className="app-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="panel app-modal compare-picker" role="dialog" aria-modal="true" aria-labelledby="compare-picker-title">
        <header className="app-modal-header">
          <div className="app-modal-title">
            <h2 id="compare-picker-title">{t("compare.picker.title")}</h2>
          </div>
          <button type="button" className="icon-button" aria-label={t("common.close")} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="compare-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            autoFocus
            value={query}
            placeholder={t("compare.picker.search")}
            aria-label={t("compare.picker.search")}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown(PAGE);
            }}
          />
        </div>
        <div className="app-modal-body compare-picker-body">
          {suggested.length > 0 && !wanted ? (
            <>
              <h3>{t("compare.picker.suggested")}</h3>
              <ul className="compare-choices is-suggested">
                {suggested.map(({ activity, reason }) => row(activity, reason))}
              </ul>
              <h3>{t("compare.picker.all")}</h3>
            </>
          ) : null}
          {found.length > 0 ? (
            <ul className="compare-choices">{found.slice(0, shown).map((activity) => row(activity))}</ul>
          ) : (
            <p className="compare-picker-none">{t("compare.picker.noMatch")}</p>
          )}
          {found.length > shown ? (
            <button type="button" className="secondary-button" onClick={() => setShown((count) => count + PAGE)}>
              {t("common.showMore")}
            </button>
          ) : null}
        </div>
      </section>
    </div>,
    document.body
  );
}

/** Compare on a run's page, Change run on the comparison: a button and the picker it opens. */
export function CompareButton({
  run,
  detail,
  reading,
  choices,
  exclude,
  change = false
}: {
  run: TrainingHubActivity;
  detail: TrainingHubActivityDetail;
  reading: TrainingBenefitReading | undefined;
  choices: CompareChoices;
  exclude?: string;
  change?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ghost-button activity-compare" onClick={() => setOpen(true)}>
        <ArrowLeftRight size={15} aria-hidden="true" />
        <span>{t(change ? "compare.change" : "compare.button")}</span>
      </button>
      {open ? (
        <ComparePicker run={run} detail={detail} reading={reading} choices={choices} exclude={exclude} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
