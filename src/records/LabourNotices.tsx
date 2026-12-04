import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { STAGE_NUMERALS, type LabourState } from "./labours";
import { formatDayShort } from "./milestones";
import { LabourEmblem, LaurelWreath } from "./recordsIcons";
import { t } from "../i18n/core";
import { labourMyth, labourName, labourStage } from "./labourWords";
import "./recordsNotices.css";

/**
 * A labour complete, celebrated as the Labours screen opens on it. A dialog
 * with a close (X), so Escape closes it too.
 */
export function LabourCelebration({
  labour,
  completed,
  onClose
}: {
  labour: LabourState;
  /** Its place in the order the twelve were completed, from 1. */
  completed: number;
  onClose: () => void;
}) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primaryRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const { definition } = labour;
  return (
    <div className="labour-celebration-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="labour-celebration"
        role="dialog"
        aria-modal="true"
        aria-labelledby="labour-celebration-title"
        aria-describedby="labour-celebration-myth"
      >
        <button type="button" className="labour-celebration-close" aria-label={t("common.close")} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
        <div className="labour-celebration-art" aria-hidden="true">
          <LaurelWreath size={168} />
        </div>
        <p className="labour-celebration-eyebrow">
          {t("records.celebration.eyebrow", { n: completed })}
        </p>
        <div className="labour-celebration-labour">
          <LabourEmblem id={definition.id} reached={3} size="hero" />
          <div>
            <h2 id="labour-celebration-title">{labourName(definition.id)}</h2>
            <p id="labour-celebration-myth" className="labour-celebration-myth">
              {labourMyth(definition.id)}
            </p>
          </div>
        </div>
        <ol className="labour-celebration-stages">
          {labour.stages.map((stage) => (
            <li key={stage.stage}>
              <span className="labour-celebration-pip">{STAGE_NUMERALS[stage.stage]}</span>
              <span>{labourStage(definition.id, stage.stage)}</span>
              <span className="labour-celebration-date">
                {stage.reached ? formatDayShort(stage.reached.day) : ""}
              </span>
            </li>
          ))}
        </ol>
        <div className="labour-celebration-actions">
          <button ref={primaryRef} type="button" className="primary-button" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
