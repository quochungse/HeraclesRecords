import { useMemo, type ReactNode } from "react";
import { ArrowLeft, CloudOff, RefreshCw } from "lucide-react";
import { MentorIcon } from "../chat/mentorIcon";
import type {
  CoachOpenRequest,
  CorosProfileZoneFamily,
  TrainingHubActivity,
  TrainingHubActivityDetail
} from "../../electron/types";
import { t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { zoneName } from "../i18n/zoneNames";
import { comparisonCoachRequest } from "../training/askCoachAbout";
import { SessionActions } from "../training/components/SessionActions";
import { TrainingBenefitChips, trainingBenefitName } from "../training/components/TrainingBenefitChip";
import { zoneColor, zoneLabel } from "../training/components/routeColoring";
import { formatDurationSeconds } from "../training/formatters";
import { detailTrainingBenefit, trainingBenefit, type TrainingBenefitReading } from "../training/trainingBenefit";
import type { ComparedDetail } from "../training/useComparedDetail";
import { useUnitSystem } from "../units/UnitSystemProvider";
import { formatTemperatureValue } from "../units/units";
import { CompareChart } from "./CompareChart";
import { CompareButton, type CompareChoices } from "./ComparePicker";
import { CompareFacts } from "./CompareFacts";
import { CompareVerdict } from "./CompareVerdict";
import { RepPairs, RunKey } from "./RepPairs";
import {
  compareFacts,
  compareZones,
  pairReps,
  runDayLabels,
  runReps,
  temperaturesApart,
  type ZoneComparison
} from "./runCompareModel";
import { RUN_SURFACE_LABELS, classifyRunSurface } from "./runSurface";
import { RunDetailSkeleton } from "./RunningSkeleton";
import { useBackGesture } from "./sportPage";
import "./runCompare.css";

interface RunCompareViewProps {
  /** The run whose page Compare was pressed on. */
  activity: TrainingHubActivity;
  detail: TrainingHubActivityDetail;
  /** The run set beside it, whose detail is read for this page alone. */
  other: TrainingHubActivity;
  compared: ComparedDetail;
  choices: CompareChoices;
  zoneFamily?: CorosProfileZoneFamily;
  onBack: () => void;
  onAskCoach?: (request: CoachOpenRequest) => void;
}

/**
 * Two runs on one page, the one that was open and one chosen to set beside it.
 * A colour is a run's and never a verdict: differences are in plain ink, and
 * which way a bar leans or an area is filled says which run did better. Back
 * returns to the run.
 */
export function RunCompareView({
  activity,
  detail,
  other,
  compared,
  choices,
  zoneFamily,
  onBack,
  onAskCoach
}: RunCompareViewProps) {
  useI18n();
  const { unitSystem, temperatureUnit } = useUnitSystem();
  const units = { unitSystem, temperatureUnit };
  const { benefitFamily, summaryOf } = choices;
  useBackGesture(onBack);

  const reading = detailTrainingBenefit(detail, activity.sportType, benefitFamily);
  const otherReading = compared.detail
    ? detailTrainingBenefit(compared.detail, other.sportType, benefitFamily)
    : trainingBenefit(other.sportType, summaryOf(other.activityId)?.intensity, benefitFamily);
  const days = runDayLabels(activity, other, new Date());
  const trail = [activity, other].some((run) => classifyRunSurface(run.sportType) === "trail");

  const against = compared.detail;
  const reps = useMemo(() => {
    if (!against) return null;
    const a = trail ? [] : runReps(detail, activity.sportType);
    const b = trail ? [] : runReps(against, other.sportType);
    return { a, b, comparison: pairReps(a, b) };
  }, [activity.sportType, against, detail, other.sportType, trail]);
  const zones = useMemo(
    () => (against ? compareZones(detail, against, zoneFamily) : null),
    [against, detail, zoneFamily]
  );
  const facts = against
    ? compareFacts({ activity, detail }, { activity: other, detail: against }, units)
    : [];

  return (
    <section className="running-view run-compare">
      <header className="run-detail-header">
        <SessionActions className="run-detail-header-bar">
          <button type="button" className="run-detail-back" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{t("compare.back")}</span>
          </button>
          {onAskCoach ? (
            <button
              type="button"
              className="ghost-button activity-ask-coach"
              onClick={() =>
                onAskCoach(
                  comparisonCoachRequest(
                    { ...activity, sportName: activity.sportName ?? t("run.run") },
                    { ...other, sportName: other.sportName ?? t("run.run") },
                    unitSystem
                  )
                )
              }
            >
              <MentorIcon size={15} aria-hidden="true" />
              <span>{t("compare.askMentor")}</span>
            </button>
          ) : null}
        </SessionActions>
        <div className="run-detail-title">
          <h1>{t("compare.title")}</h1>
        </div>
      </header>

      <div className="compare-runs">
        <ComparedRunCard
          run="a"
          eyebrow={t("compare.thisRun")}
          activity={activity}
          day={days.a}
          reading={reading}
          weather={detail.weather}
        />
        <ComparedRunCard
          run="b"
          eyebrow={t("compare.otherRun")}
          activity={other}
          day={days.b}
          reading={otherReading}
          weather={against?.weather}
        >
          <CompareButton run={activity} detail={detail} reading={reading} choices={choices} exclude={other.activityId} change />
        </ComparedRunCard>
      </div>

      {compared.status === "pending" ? <RunDetailSkeleton label={t("compare.loading")} /> : null}

      {compared.status === "failed" ? (
        <section className="panel running-empty running-state-panel">
          <CloudOff size={22} aria-hidden="true" />
          <div>
            <h3>{t("compare.failed")}</h3>
            <p>{t("compare.failedBody")}</p>
          </div>
          <button type="button" className="primary-button" onClick={compared.retry}>
            <RefreshCw size={14} aria-hidden="true" />
            {t("common.tryAgain")}
          </button>
        </section>
      ) : null}

      {against && reps ? (
        <>
          <CompareVerdict
            comparison={reps.comparison}
            facts={facts}
            kinds={
              reading && otherReading && reading.primary !== otherReading.primary
                ? { a: trainingBenefitName(reading.primary), b: trainingBenefitName(otherReading.primary) }
                : undefined
            }
            trail={trail}
            days={days}
            temperatures={temperaturesApart(detail, against)}
            units={units}
          />
          <CompareFacts facts={facts} days={days} />
          <RepPairs comparison={reps.comparison} a={reps.a} b={reps.b} days={days} units={units} />

          <CompareChart
            // Another run opens on its own channel and alignment.
            key={other.activityId}
            a={detail}
            b={against}
            comparison={reps.comparison}
            days={days}
            trail={trail}
          />

          {zones ? <ComparedZones zones={zones} days={days} /> : null}
        </>
      ) : null}
    </section>
  );
}

function ComparedRunCard({
  run,
  eyebrow,
  activity,
  day,
  reading,
  weather,
  children
}: {
  run: "a" | "b";
  eyebrow: string;
  activity: TrainingHubActivity;
  day: string;
  reading: TrainingBenefitReading | undefined;
  weather: TrainingHubActivityDetail["weather"];
  children?: ReactNode;
}) {
  const { temperatureUnit } = useUnitSystem();
  const surface = classifyRunSurface(activity.sportType);
  return (
    <article className={`panel compare-run is-${run}`}>
      <header>
        <p className="running-eyebrow">
          <i className={`compare-swatch is-${run}`} aria-hidden="true" />
          {eyebrow}
        </p>
        {children}
      </header>
      <h2>{activity.name?.trim() || (surface ? t(`run.detail.untitled.${surface}` as const) : t("run.run"))}</h2>
      <p className="compare-run-when">
        {[
          surface ? RUN_SURFACE_LABELS[surface] : undefined,
          day,
          weather?.temperatureC !== undefined ? formatTemperatureValue(weather.temperatureC, temperatureUnit) : undefined,
          weather?.humidityPct !== undefined
            ? `${t("run.detail.humidity")} ${Math.round(weather.humidityPct)}%`
            : undefined
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {reading ? (
        <div className="run-detail-benefit">
          <TrainingBenefitChips reading={reading} />
        </div>
      ) : null}
    </article>
  );
}

/** Each run's time in the heart-rate zones as one bar, whole however long the run was, then the times. */
function ComparedZones({ zones, days }: { zones: ZoneComparison; days: { a: string; b: string } }) {
  return (
    <section className="panel run-detail-panel compare-zone-panel">
      <p className="running-eyebrow">{t("activity.zones.timeIn")}</p>
      <div className="compare-zone-bars" aria-hidden="true">
        {(["a", "b"] as const).map((run) => (
          <div key={run}>
            <RunKey run={run} day={days[run]} />
            <span className="compare-zone-bar">
              {zones.rows.map((row, at) =>
                (zones[run][at] ?? 0) > 0 ? (
                  <i key={row.position} style={{ flexGrow: zones[run][at], background: zoneColor(row.position) }} />
                ) : null
              )}
            </span>
          </div>
        ))}
      </div>
      <ul className="compare-zones">
        {zones.rows.map((row, at) => zones.a[at] || zones.b[at] ? (
          <li key={row.position}>
            <span className="compare-zone-name">
              <i aria-hidden="true" style={{ background: zoneColor(row.position) }} />
              {row.label ? zoneName(row.label) : zoneLabel(row.position)}
            </span>
            {(["a", "b"] as const).map((run) => (
              <span className="compare-zone-time" key={run}>
                <i className={`compare-swatch is-${run}`} aria-hidden="true" />
                <span className="sr-only">{days[run]}</span>
                <strong>{formatDurationSeconds(zones[run][at] ?? 0)}</strong>
              </span>
            ))}
          </li>
        ) : null)}
      </ul>
      {zones.recounted ? <p className="compare-note">{t("compare.zones.recounted")}</p> : null}
    </section>
  );
}
