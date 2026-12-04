import {
  Fragment,
  Suspense,
  isValidElement,
  lazy,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarRange,
  Cloud,
  CornerDownRight,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  GitBranch,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Network,
  Plug,
  RefreshCw,
  Settings2,
  Sparkles,
  Terminal,
  Trash2,
  User,
  Zap
} from "lucide-react";
import { MentorIcon } from "./mentorIcon";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { HeraclesRecordsApi } from "../heraclesrecords-api";
import { showToast } from "../toast";
import { useUnitSystem } from "../units/UnitSystemProvider";
import type {
  ChatAuthStatus,
  ChatContextCompaction,
  ChatContextInspection,
  ChatProvider,
  ChatSessionSummary,
  ChatSettings,
  ChatTokenUsage,
  ChatEntryAnalysisMarker,
  ClaudeCodeStatus,
  CoachAnalysisRun,
  CoachAnalysisSessionAttention,
  CoachInputChoice,
  CoachInputPrompt,
  McpServerConfig,
  McpServerStatus,
  PersistedChatEntry,
  PlanArtifactVersion,
  PlanBrief,
  PlanBriefRequest,
  ChatPipelineStep,
  TrainingPlanOutline,
  CoachOpenRequest,
  ConversationSettings,
  PlanCalendarState,
  PlanDraftPreview,
  PlanRef,
  WorkoutSport,
  PlanCorosSync,
  PlanVersionWritten,
  PlanDraftPreviewEntry,
  TrainingPlanDestination,
  TrainingPlanDocument,
  DeleteTurnOptions,
  TurnChange,
  TurnDescription,
  TurnRef,
  TrainingHubExportResult,
  UploadPlanResult,
  WorkoutDeletePreview,
  ScheduleChangeSet,
  ScheduleRef,
  TrainingPlanDataSources
} from "../../electron/types";
import { NOTHING_TO_REPORT } from "../../electron/types";
import { planDiff } from "../../electron/planDiff";
import { entryDeviceFromMid } from "../../electron/chatEntryTime";
import {
  chartHandle,
  holdBackPartialPlaceholder,
  placeCharts,
  splitNextSteps,
  stripChartPlaceholders,
  type AnswerSegment
} from "../../electron/chartPlacement";
import { sportTheme } from "../training-library/sportTheme";
import { ActivityVisualCard } from "./ActivityVisualCard";
import { FitnessTrendCard } from "./FitnessTrendCard";
import { HrZoneCard } from "./HrZoneCard";
import { supportsReasoningEffort } from "../../electron/chatModels";
import { ChatSettingsModal } from "./ChatSettingsModal";
import { CoachModelsModal } from "../settings/CoachModelsModal";
import { McpSessionPrompt } from "./McpSessionPrompt";
import { ComposerRefs, SportRefIcon, type ComposerRef } from "./ComposerRefs";
import { clearComposerDraft, loadComposerDraft, saveComposerDraft } from "./composerDrafts";
import { planRefPreview, refPlaceholder, scheduleRefPreview } from "./refPreview";
import { useAthleteContextRead } from "../calendar/useAthleteContext";
import { ConversationAnalyses } from "./analyses/ConversationAnalyses";
import { AnalysesModal } from "./analyses/AnalysesModal";
import type { AnalysesModalTarget } from "./analyses/AnalysesModal";
import { CoachCreationCard } from "./CoachCreationCard";
import { CoachBriefCard } from "./CoachBriefCard";
import { CoachScheduleChangeCard } from "./CoachScheduleChangeCard";
import {
  changeDayLabel,
  isUntouched,
  lineViewEyebrow,
  lineViews,
  proposedLines,
  scheduleChangeIds,
  supersededChangeSets,
  changesSincePrevious,
  lineCompare
} from "./scheduleChangeModel";
import type { WorkoutView, WorkoutViewCompare } from "../calendar/WorkoutViewModal";
import { CoachOutlineCard } from "./CoachOutlineCard";
import { CoachStepTrail, stepRunEvent, type StepRun } from "./CoachStepTrail";
import { EMPTY_NOTES } from "../training-library/runTrail";
import { briefOpenProblems, briefTitle } from "./planBriefModel";
import { CoachAskPicker, askPickerSubject } from "./CoachAskPicker";
import { remoteErrorMessage } from "./remoteError";
import type { CreationSaveOptions } from "./creationChoices";
import {
  displayStepText,
  isPipelineStepText,
  latestOutlineAnchors,
  outlineStepText,
  WRITE_SESSIONS_TEXT
} from "./planOutlineModel";
import { ConfirmDialog } from "../training-library/ConfirmDialog";
import { createPortal } from "react-dom";
import { firstPlanMonday } from "../../electron/trainingPlanGeneration";
import { linkDestination } from "../../electron/externalLinks";
import { defaultPlanBriefRequest } from "../../electron/planBrief";
import { creationCalendar, localDayKey } from "./creationCalendar";
import {
  runtimeFromSettings,
  runtimeModelOptions,
  runtimeSummary,
  settingsWithRuntime,
  type GeneratorRuntime
} from "../training-library/planGeneratorRuntime";
import { COACH_PROVIDER_LABELS, coachProviderReadiness } from "./coachProviders";
import {
  creationVersions,
  isLatestVersion,
  isOnCoros,
  versionLine,
  withDocumentSources
} from "./creationVersions";
import {
  DEFAULT_COMPACT_CONTEXT,
  creationIndex,
  summaryContextMessage,
  toWireMessages
} from "../../electron/chatContextCompaction";
import { ClaudeCodeLoginCard } from "./ClaudeCodeLoginCard";
import {
  answerQuestions,
  changeableQuestionsAround,
  isPicked,
  isSkipped,
  lastWaitingQuestions,
  pickOf,
  questionsAt,
  waitingQuestionsAround,
  type QuestionPick
} from "./coachQuestions";
import { CoachQuestionCard, CoachQuestionsCard } from "./CoachQuestionCards";
import { ChatSidebar } from "./ChatSidebar";
import { ChatConversationHeader } from "./ChatConversationHeader";
import {
  ChatComposer,
  isLatestActivityFileRequest,
  type ChatComposerHandle
} from "./ChatComposer";
import { formatSessionRelativeTime } from "./chatSessionGroups";
import { detectAndAdoptLocalServer } from "./localModelDetection";
import { ContextHistoryDialog } from "./ContextHistoryDialog";
import { EffortSwitch } from "./EffortSwitch";
import { ModelSwitch } from "./ModelSwitch";
import { TranscriptEarlier } from "./TranscriptEarlier";
import { ModelOptionsContext } from "./modelOptionsContext";
import { ProviderSwitch } from "./ProviderSwitch";
import {
  fromPersistedEntries,
  readEntryIds,
  toPersistedEntries,
  upsertActivityVisualEntry,
  upsertCoachPromptEntry,
  upsertFitnessTrendEntry,
  upsertHrZoneEntry,
  upsertPlanDraftEntry,
  isChatVisualEntry,
  orderTurn,
  settleTurnEntries,
  type ChatActivityVisualEntry,
  type ChatEntry,
  type ChatFitnessTrendEntry,
  type ChatHrZoneEntry,
  type SourceInfo
} from "./chatTypes";
import { formatTurnCost, formatTurnCostDetail } from "./turnCost";
import {
  chatToolFailureNotice,
  groupChatToolsBySource,
  nextChatToolFailures,
  type ChatToolSource
} from "../../electron/chatToolSources";
import { getIntlLocale, plural, screenSentence, t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { displaySessionTitle, NEW_PLAN_TITLE } from "./sessionTitle";
import {
  displayStoredNotice,
  noWordsNotice,
  stoppedEarlyNotice,
  stoppedEarlyReason,
  stoppedReasonOnScreen
} from "./storedNotice";
import { DeleteTurnDialog, HideTurnDialog } from "./TurnDialogs";
import { TurnActions } from "./TurnActions";
import { TurnFailureRow } from "./TurnFailureRow";
import { classifyTurnFailure, unansweredKind, type TurnFailureRowKind } from "./turnFailure";
import { HIDDEN_TURN_PLACEHOLDER, maskHiddenTurns, turnRanges, type TurnRange } from "../../electron/chatTurns";
import { QuestionEditor } from "./QuestionEditor";
import { QuestionRail, questionAtScroll, type RailQuestion } from "./QuestionRail";

const NO_HIDDEN_TURNS: ReadonlySet<string> = new Set();

/* "Edit plan first": the plan editor and the library's stylesheet, loaded
   only when a coach plan is opened in it. */
const CoachPlanEditor = lazy(() => import("./CoachPlanEditor"));
/* "Edit" on a coach's one-off workout: the workout builder, loaded when used. */
const CoachWorkoutEditor = lazy(() => import("./CoachWorkoutEditor"));
const CoachCanvas = lazy(() => import("./CoachCanvas"));
const CorosConflictDialog = lazy(() => import("./CorosConflictDialog"));
const CoachCalendarDialog = lazy(() => import("./CoachCalendarDialog"));
/* A session or workout a card names, read: the Calendar's own workout view. */
const WorkoutViewModal = lazy(() =>
  import("../calendar/WorkoutViewModal").then((module) => ({ default: module.WorkoutViewModal }))
);
const ConversationAiSheet = lazy(() =>
  import("./CoachConversationSettings").then((module) => ({ default: module.ConversationAiSheet }))
);
const CoachBriefEditor = lazy(() => import("./CoachBriefEditor"));
const CoachOutlineEditor = lazy(() => import("./CoachOutlineEditor"));

/**
 * What an empty conversation offers (R3): three intents, each a few ways in.
 * A function, so the words are the language on screen; a prompt pressed is the
 * athlete's own question, in their language, like anything they type.
 */
function emptyIntents(): readonly {
  key: string;
  title: string;
  prompts: readonly { text: string; detail?: string; plan?: boolean }[];
}[] {
  return [
    {
      key: "review",
      title: t("chat.intent.review"),
      prompts: [
        { text: t("chat.intent.review.latest") },
        { text: t("chat.intent.review.week") },
        { text: t("chat.intent.review.recovered") }
      ]
    },
    {
      key: "plan",
      title: t("chat.intent.plan"),
      prompts: [
        { text: t("chat.intent.plan.start"), detail: t("chat.intent.plan.startDetail"), plan: true },
        { text: t("chat.intent.plan.today") },
        { text: t("chat.intent.plan.week") }
      ]
    },
    {
      key: "adjust",
      title: t("chat.intent.adjust"),
      prompts: [
        { text: t("chat.intent.adjust.rearrange") },
        { text: t("chat.intent.adjust.ill") },
        { text: t("chat.intent.adjust.strength") }
      ]
    }
  ];
}
/** Below this window width the conversation list folds while the Workbench is open. */
const WORKBENCH_FOLD_WIDTH = 1600;
/** Below this window width the Workbench is a sheet over the conversation. */
const WORKBENCH_SHEET_WIDTH = 1180;
/**
 * How many entries a conversation opens with, from its end; the rest come in
 * `TRANSCRIPT_STEP` at a time as the transcript is scrolled up to them.
 *
 * Every drawn row is laid out again on every width change, so a 110-entry
 * conversation cost a full layout of ~12.8k boxes per step of a window resize
 * (~100 ms) and its whole mount on every switch to it, for rows several
 * screens above anything on view. Forty entries is several screens of any
 * conversation, and every suite's transcript fits inside it.
 */
const TRANSCRIPT_TAIL = 40;
const TRANSCRIPT_STEP = 40;

const DEFAULT_CHAT_SETTINGS: ChatSettings = {
  provider: "chatgpt",
  chatgpt: {},
  anthropic: {
    model: "claude-opus-5",
    effort: "high",
    hasApiKey: false
  },
  claudeCode: {
    effort: "high"
  },
  openRouter: {
    model: "openrouter/auto",
    hasApiKey: false
  },
  local: {
    baseUrl: "http://localhost:11434/v1",
    model: "",
    hasApiKey: false,
    toolsEnabled: true
  },
  sidebarOpen: true,
  visualizationsEnabled: false,
  customInstructions: "",
  compactContext: DEFAULT_COMPACT_CONTEXT
};

const CHAT_MARKDOWN_REMARK_PLUGINS = [remarkGfm];

/** A rendered node's text, for comparing a link's words with its address. */
function plainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return "";
}

/** The destination beside a link, unless the link's own words already name it. */
function LinkDestination({ label, destination }: { label: ReactNode; destination: string }) {
  if (plainText(label).toLowerCase().includes(destination.toLowerCase())) return null;
  return <span className="chat-link-host"> ({destination})</span>;
}

/**
 * An answer's words are the model's, and so can be a third-party tool's: a link
 * can read "Open plan" over any address. So every link says where it goes — its
 * host beside it and the whole address in its tooltip — opens in the browser
 * on a click, and is not a link at all unless it is a web or mail address (a
 * relative one resolves to `file://` in a packaged build; `externalLinks.ts`).
 */
const CHAT_MARKDOWN_COMPONENTS: Components = {
  a: ({ children, href }) => {
    const destination = linkDestination(href);
    if (!href || !destination) {
      return (
        <span className="chat-link-refused" title={href ? t("chat.notWebLink", { href }) : undefined}>
          {children}
        </span>
      );
    }
    return (
      <>
        <a href={href} target="_blank" rel="noreferrer" title={href}>
          {children}
        </a>
        <LinkDestination label={children} destination={destination} />
      </>
    );
  },
  // An image is not fetched. Loading it would send a request to whatever host
  // the answer names, with no click, and its address can carry anything — so it
  // is drawn as a link to the picture instead.
  img: ({ src, alt }) => {
    const source = typeof src === "string" ? src : undefined;
    const destination = linkDestination(source);
    const label = alt?.trim() || t("chat.image");
    if (!source || !destination) {
      return <span className="chat-link-refused">{label}</span>;
    }
    return (
      <>
        <a href={source} target="_blank" rel="noreferrer" title={source}>
          {label}
        </a>
        <span className="chat-link-host"> ({destination})</span>
      </>
    );
  }
};

const AssistantMarkdown = memo(function AssistantMarkdown({
  content,
  streaming = false
}: {
  content: string;
  streaming?: boolean;
}) {
  useI18n();
  return (
    <div className={`chat-markdown${streaming ? " chat-markdown-streaming" : ""}`}>
      <ReactMarkdown
        remarkPlugins={CHAT_MARKDOWN_REMARK_PLUGINS}
        components={CHAT_MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

/**
 * The athlete's words, each line ended by a `<br>` rather than a bare newline
 * shown by `white-space: pre-wrap`. A copy carries HTML beside the text, and an
 * editor that pastes the HTML (a ProseMirror composer, Obsidian) reads a
 * newline inside a span as a space: the whole question landed on one line.
 */
function QuestionText({ text }: { text: string }) {
  return (
    <>
      {text.split(/\r?\n/).map((line, at) => (
        <Fragment key={at}>
          {at ? <br /> : null}
          {line}
        </Fragment>
      ))}
    </>
  );
}

/** Stays visible between output chunks, independently of the last Markdown block. */
function RespondingIndicator() {
  return (
    <div className="chat-responding" role="status">
      <span className="chat-responding-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>{t("chat.row.answering")}</span>
    </div>
  );
}

type ChatChartEntry = ChatActivityVisualEntry | ChatFitnessTrendEntry | ChatHrZoneEntry;

/** A chart card, drawn the same in a row of its own and inside an answer. */
function ChartCard({ entry }: { entry: ChatChartEntry }) {
  if (entry.kind === "activityVisual") return <ActivityVisualCard preview={entry.preview} />;
  if (entry.kind === "fitnessTrend") return <FitnessTrendCard preview={entry.preview} />;
  return <HrZoneCard preview={entry.preview} />;
}

/** An answer cut where it places charts, and the charts it places by handle. */
interface PlacedAnswer {
  segments: AnswerSegment[];
  charts: Map<string, ChatChartEntry>;
}

interface TurnChart {
  entry: ChatChartEntry;
  index: number;
}

/** The chart entries just above `index`, in order: the charts of the answer there. */
function chartsAbove(timeline: ChatEntry[], index: number): TurnChart[] {
  const charts: TurnChart[] = [];
  for (let at = index - 1; at >= 0; at -= 1) {
    const entry = timeline[at];
    if (!isChatVisualEntry(entry)) break;
    charts.unshift({ entry, index: at });
  }
  return charts;
}

/**
 * Where an answer places its turn's charts (`chartPlacement.ts`), or nothing
 * when it names none. A handle is a chart's place among `charts`; every chart
 * placed goes into `placed`, and its own row is then not drawn.
 */
function placeAnswerCharts(
  content: string,
  charts: readonly TurnChart[],
  placed: Set<number>
): PlacedAnswer | undefined {
  if (!content.includes("[[chart:")) return undefined;
  const byHandle = new Map(charts.map((chart, ordinal) => [chartHandle(ordinal), chart]));
  const segments = placeCharts(content, (handle) => byHandle.has(handle));
  const drawn = new Map<string, ChatChartEntry>();
  for (const segment of segments) {
    if (segment.kind !== "chart") continue;
    const chart = byHandle.get(segment.handle);
    if (!chart) continue;
    drawn.set(segment.handle, chart.entry);
    placed.add(chart.index);
  }
  return { segments, charts: drawn };
}

/** An answer's words, with the charts it placed among them. */
function AnswerBody({
  content,
  placement,
  streaming = false
}: {
  content: string;
  placement?: PlacedAnswer;
  streaming?: boolean;
}) {
  if (!placement) return <AssistantMarkdown content={content} streaming={streaming} />;
  const last = placement.segments.length - 1;
  return (
    <>
      {placement.segments.map((segment, at) => {
        if (segment.kind === "text") {
          return (
            <AssistantMarkdown
              key={`text-${at}`}
              content={segment.text}
              streaming={streaming && at === last}
            />
          );
        }
        const entry = placement.charts.get(segment.handle);
        return entry ? (
          <div key={`chart-${segment.handle}`} className="chat-inline-chart">
            <ChartCard entry={entry} />
          </div>
        ) : null;
      })}
    </>
  );
}

/**
 * What Coach offers to do next, under its last answer. A press sends the
 * chip's words as the athlete's question — about the answer just above it,
 * not about whatever the composer points at.
 */
function NextSteps({
  steps,
  disabled,
  onPick
}: {
  steps: readonly string[];
  disabled: boolean;
  onPick: (text: string) => void;
}) {
  if (!steps.length) return null;
  return (
    <div className="chat-next-steps" aria-label={t("chat.nextSteps")}>
      {steps.map((text) => (
        <button
          key={text}
          type="button"
          className="chat-next-step"
          disabled={disabled}
          onClick={() => onPick(text)}
        >
          <CornerDownRight size={13} aria-hidden="true" />
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}

const ThinkingDisclosure = memo(function ThinkingDisclosure({
  content,
  live = false
}: {
  content: string;
  live?: boolean;
}) {
  useI18n();
  return (
    <details className={`chat-thinking${live ? " chat-thinking-live" : ""}`}>
      <summary>
        <span>{t("chat.thinking")}</span>
        {live ? <small><i aria-hidden="true" />{t("chat.live")}</small> : null}
      </summary>
      <div className="chat-thinking-text">
        <AssistantMarkdown content={content} />
      </div>
    </details>
  );
});

/**
 * An analysis run streaming into the conversation that is open. Deliberately
 * separate from the athlete's own streaming state: theirs is persisted as their
 * turn when it ends, while a run's text is already being written to disk by the
 * main process, and merging the two would save it twice.
 */
interface LiveAnalysisRun {
  runId: string;
  name: string;
  text: string;
}

interface ChatViewProps {
  api: HeraclesRecordsApi | undefined;
  onError: (message: string | null) => void;
  /** An informational toast (UAT): a send refused while another conversation answers. */
  onMessage?: (message: string | null) => void;
  onPlanUploaded?: () => void;
  /** Fires when a coach request is in progress (streaming or exporting). */
  onActivityChange?: (active: boolean) => void;
  /**
   * Text preloaded into the composer (e.g. "Ask Coach" from the calendar), or
   * a Coach plan to ask about in the conversation it came from (P1.7).
   */
  pendingPrompt?: string | CoachOpenRequest | null;
  onPendingPromptConsumed?: () => void;
  /** Opens a finished activity on its own screen, from a chip a question points with. */
  onOpenActivity?: (activityId: string) => void;
  /**
   * True while the Coach view is the visible one. The panel stays mounted when
   * the athlete navigates away, so anything that should happen "on opening
   * Coach" keys on this rather than on mount.
   */
  active?: boolean;
}

/** Inline style hook that tints a row/chip with the sport's own colour. */
function planSportStyle(sport: PlanDraftPreviewEntry["sport"]): CSSProperties {
  return { "--chat-plan-sport": sportTheme(sport).color } as CSSProperties;
}

/** One chip per thing pointed at. */
function scheduleRefKey(ref: ScheduleRef): string {
  return `${ref.scope}|${ref.day ?? ""}|${ref.planId ?? ""}|${ref.idInPlan ?? ""}|${ref.activityId ?? ""}`;
}

/**
 * Whether a `planRefs`/`scheduleRefs` anchor leads into a question of the
 * athlete's, over any other anchors of its kind: then the question's bubble
 * draws it (R1), and the anchor draws nothing of its own.
 */
function refsJoinQuestion(timeline: readonly ChatEntry[], index: number): boolean {
  for (let next = index + 1; next < timeline.length; next += 1) {
    const entry = timeline[next];
    if (entry?.kind === "planRefs" || entry?.kind === "scheduleRefs") continue;
    return entry?.kind === "message" && entry.role === "user" && !entry.automation;
  }
  return false;
}

/**
 * What a question was asked about, as a header line on its bubble (UAT,
 * option A): the references, and a way back to the creation they name.
 */
function QuestionRefs({
  timeline,
  index,
  onOpen,
  openerOf,
  sportOf
}: {
  timeline: readonly ChatEntry[];
  index: number;
  onOpen?: (draftId: string) => void;
  /** What a chip opens — the session, the activity, the creation — or nothing it can. */
  openerOf?: (ref: PlanRef | ScheduleRef) => (() => void) | undefined;
  /** A Coach plan session's sport, read from the plan in hand, for the icon. */
  sportOf?: (ref: PlanRef) => WorkoutSport | undefined;
}) {
  const labels: { key: string; text: string; name?: string; open?: () => void }[] = [];
  let draftId: string | undefined;
  let sport: WorkoutSport | undefined;
  for (let previous = index - 1; previous >= 0; previous -= 1) {
    const entry = timeline[previous];
    if (entry?.kind === "planRefs") {
      draftId ??= entry.refs[0]?.draftId;
      sport ??= entry.refs.map((ref) => sportOf?.(ref)).find(Boolean);
      labels.unshift(
        ...entry.refs.map((ref, position) => ({
          key: `p${previous}:${position}`,
          text: ref.scope === "plan" ? ref.name : `${ref.name} · ${ref.label}`,
          name: ref.name,
          open: openerOf?.(ref)
        }))
      );
    } else if (entry?.kind === "scheduleRefs") {
      labels.unshift(
        ...entry.refs.map((ref, position) => ({ key: `s${previous}:${position}`, text: ref.label, open: openerOf?.(ref) }))
      );
    } else {
      break;
    }
  }
  if (!labels.length) return null;
  // A plan named once: "Base to 10k · Week 2, Week 2 · Sat · Long 80".
  const seen = new Set<string>();
  for (const label of labels) {
    const name = label.name;
    if (!name) continue;
    if (seen.has(name) && label.text.startsWith(`${name} · `)) label.text = label.text.slice(name.length + 3);
    seen.add(name);
  }
  return (
    <span className="chat-refs-row" aria-label={t("chat.askedAbout")}>
      {sport ? (
        <SportRefIcon sport={sport} />
      ) : (
        <CalendarRange size={12} aria-hidden="true" />
      )}
      {labels.map((label) => (
        <RefChip key={label.key} text={label.text} open={label.open} />
      ))}
      {draftId && onOpen ? (
        <button
          type="button"
          className="chat-refs-open"
          aria-label={t("chat.openWorkbench")}
          title={t("chat.openWorkbench")}
          onClick={() => onOpen(draftId)}
        >
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}

/** A chip naming what a question is about; the way into it when there is one. */
function RefChip({ text, open }: { text: string; open?: () => void }) {
  return open ? (
    <button type="button" className="chat-ref-chip is-open" title={t("chat.change.viewDetails")} onClick={open}>
      {text}
    </button>
  ) : (
    <span className="chat-ref-chip">{text}</span>
  );
}

function deleteTargetLabel(target: WorkoutDeletePreview["target"]): string {
  if (target === "scheduled") return t("chat.delete.calendar");
  if (target === "library") return t("chat.delete.library");
  return t("chat.delete.both");
}

/**
 * A delete card from before change sets (P3.2). Its request lived in the
 * memory of the process that staged it, so nothing can be applied from it
 * any more; it stays drawn because it is part of the conversation.
 */
function DeletePreviewCard({ preview }: { preview: WorkoutDeletePreview }) {
  return (
    <div className="chat-plan-card chat-delete-card">
      <div className="chat-plan-card-header">
        <h4>{t("chat.delete.title")}</h4>
        <span className="chat-plan-card-summary">{preview.summary}</span>
      </div>
      <dl className="chat-delete-details">
        <div>
          <dt>{t("chat.delete.target")}</dt>
          <dd>{deleteTargetLabel(preview.target)}</dd>
        </div>
        {preview.workoutName ? (
          <div>
            <dt>{t("chat.delete.workout")}</dt>
            <dd>{preview.workoutName}</dd>
          </div>
        ) : null}
        {preview.scheduleDate ? (
          <div>
            <dt>{t("chat.delete.date")}</dt>
            <dd>{preview.scheduleDate}</dd>
          </div>
        ) : null}
      </dl>
      <p className="chat-delete-expired">{t("chat.delete.expired")}</p>
    </div>
  );
}

const SOURCE_ICONS: Record<ChatToolSource, typeof Database> = {
  db: Database,
  coros: Cloud,
  mcp: Plug,
  web: Globe
};

/**
 * Where the answer's data came from: one pill per source — DB for this
 * machine's own store, Coros for the Training Hub API, MCP for a connected MCP
 * server, Web for the provider's own search — each naming the tools that read
 * from it. `mcpUsed`/`mcpTools` are
 * the stored names from when every tool was labelled MCP; the grouping is done
 * here, by name, so old transcripts read correctly too.
 */
function SourceBadge({ source }: { source: SourceInfo }) {
  const groups = source.mcpUsed ? groupChatToolsBySource(source.mcpTools) : [];
  const failure = source.mcpUsed ? source.mcpError : undefined;
  if (groups.length > 0 || failure) {
    return (
      <div className="chat-sources">
        {groups.map((group) => {
          const Icon = SOURCE_ICONS[group.source];
          return (
            <div
              key={group.source}
              className={`chat-source chat-source-tool chat-source-${group.source}`}
              title={group.tools.join(", ")}
            >
              <Icon size={12} aria-hidden="true" />
              {`${group.label} · ${plural("chat.source.reads", group.tools.length)}`}
            </div>
          );
        })}
        {failure ? (
          <div className="chat-source chat-source-error" title={failure}>
            {t("chat.source.toolFailed")}
          </div>
        ) : null}
      </div>
    );
  }
  if (source.snapshotIncluded) {
    return (
      <div className="chat-source chat-source-snapshot">
        <FileText size={12} aria-hidden="true" />
        {t("chat.source.snapshot")}
        {source.mcpEnabled ? ` · ${t("chat.source.mcpNotCalled")}` : ""}
      </div>
    );
  }
  return (
    <div className="chat-source chat-source-none">
      <FileText size={12} aria-hidden="true" />
      {t("chat.source.none")}
    </div>
  );
}

/**
 * A transcript row that decides once, when it mounts, whether to play the
 * entrance animation.
 *
 * `chat-row-enter` starts from `opacity: 0` and fills backwards, so a row is
 * invisible until the animation runs — and it only runs while the window is
 * producing frames. When a turn settles, the streaming bubble is swapped for
 * rows built from the transcript, so an answer the athlete had just watched
 * arrive in full was re-mounted and faded in again from nothing: a blink on
 * every turn (measured over CDP at `opacity: 0` 100 ms after the end) and, on
 * a GNOME Wayland window that had stopped getting frames, the whole new turn
 * left invisible until a scroll or a click produced one. Rows the settle mounts
 * are therefore drawn as they are.
 *
 * Held in state rather than computed per render: changing an element's
 * `animation` restarts it, so a row that lost its marker on the next reload
 * would blink after all.
 */
function ChatRow({
  settled,
  className,
  children,
  ...rest
}: {
  settled: boolean;
  className: string;
  children: ReactNode;
  "data-chat-entry-index"?: number;
}) {
  const [inPlace] = useState(settled);
  return (
    <div className={inPlace ? `${className} is-settled` : className} {...rest}>
      {children}
    </div>
  );
}

/**
 * What the answer above cost, bottom-right under the bubble.
 *
 * Drawn only when a provider actually reported: an absent count means nobody
 * said, and a footer reading "0 Tokens" there would be a claim the app cannot
 * make. Every answer written before this shipped has no count either, so old
 * conversations stay as they were rather than growing a row of zeroes.
 */
function TurnCostFooter({
  usage,
  model
}: {
  usage?: ChatTokenUsage;
  model?: string;
}) {
  if (!usage) return null;
  return (
    <div className="chat-turn-cost" title={formatTurnCostDetail(usage)}>
      {formatTurnCost(usage, model)}
    </div>
  );
}

function formatLatestActivityExportMessage(
  result: TrainingHubExportResult
): string {
  const formatLabel = result.formatLabel ?? "FIT";
  const activityName = result.activityName ? ` "${result.activityName}"` : "";
  if (!result.saved || !result.filePath) {
    return t("chat.export.cancelled", { format: formatLabel });
  }
  return `${t("chat.export.saved", { format: formatLabel, name: activityName })}\n\n\`${result.filePath}\``;
}

/** A question as a failure row is tied to it: its place and its words. */
type TurnQuestion = { index: number; content: string };

/** The last turn's question in `entries`. */
function lastTurnQuestion(entries: readonly ChatEntry[]): TurnQuestion | null {
  const index = turnRanges(entries).at(-1)?.question;
  const entry = index === undefined ? undefined : entries[index];
  return index !== undefined && entry?.kind === "message" ? { index, content: entry.content } : null;
}

/**
 * The "Draw the outline" AI Plan sends on its own as a conversation opens on
 * its brief (UAT): the athlete pressed nothing, so it is not drawn as their
 * message. It stays in the transcript — the outline's answer needs a turn of
 * the athlete's in front of it on the wire — and is recognised by where it
 * is: the first entry after the brief that begins the conversation.
 */
function isAutomaticOutlineStep(timeline: readonly ChatEntry[], index: number): boolean {
  const entry = timeline[index];
  return (
    index === 1 &&
    timeline[0]?.kind === "planBrief" &&
    entry?.kind === "message" &&
    entry.role === "user" &&
    entry.content === outlineStepText()
  );
}

/**
 * `\u26a1 <name> \u00b7 <triggerLabel>` — a conversation can host up to five
 * analyses, so every entry a run produced says which coach spoke.
 */
function AnalysisAttribution({
  marker
}: {
  marker: ChatEntryAnalysisMarker;
}) {
  return (
    <span className="chat-analysis-attribution">
      <Zap size={12} aria-hidden="true" />
      {marker.name}
      <span className="chat-analysis-attribution-trigger">
        · {marker.triggerLabel}
      </span>
    </span>
  );
}

/**
 * The playbook turn a run sent on the athlete's behalf. Collapsed to a chip by
 * default — it is machinery, not conversation — but openable, because an
 * athlete judging an analysis's answer needs to see what it was asked.
 */
function AnalysisPromptChip({
  marker,
  prompt,
  index,
  highlighted,
  settled
}: {
  marker: ChatEntryAnalysisMarker;
  prompt: string;
  index: number;
  highlighted: boolean;
  /** See `ChatRow`: a row a reload mounts is drawn as it is. */
  settled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <ChatRow
      settled={settled}
      className={`chat-row chat-row-analysis${
        highlighted ? " is-chat-jump-target" : ""
      }`}
      data-chat-entry-index={index}
    >
      <button
        type="button"
        className="chat-analysis-chip"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <Zap size={12} aria-hidden="true" />
        {marker.name}
        <span className="chat-analysis-chip-trigger">· {marker.triggerLabel}</span>
      </button>
      {expanded ? <pre className="chat-analysis-prompt">{prompt}</pre> : null}
    </ChatRow>
  );
}

/**
 * When an entry was written: a message, or when the coach looked. Absolute,
 * not relative: a transcript entry is read long after it was written, and
 * "2h ago" becomes a lie the moment the conversation is reopened.
 *
 * The formatters are built once — every message row asks on every render,
 * a token of a streaming answer included (see `chatSessionGroups.ts`).
 */
let entryFormatsFor = "";
let entryFormats: Record<"time" | "day" | "dayYear" | "full", Intl.DateTimeFormat> | null = null;
/** Built once per language, not per render. */
function entryFormat(kind: "time" | "day" | "dayYear" | "full"): Intl.DateTimeFormat {
  const locale = getIntlLocale();
  if (!entryFormats || entryFormatsFor !== locale) {
    entryFormatsFor = locale;
    entryFormats = {
      time: new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }),
      day: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }),
      dayYear: new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" }),
      full: new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short" })
    };
  }
  return entryFormats[kind];
}

function formatEntryTime(at: number): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) {
    return "";
  }
  const time = entryFormat("time").format(when);
  const now = new Date();
  if (when.toDateString() === now.toDateString()) {
    return time;
  }
  const day = entryFormat(when.getFullYear() === now.getFullYear() ? "day" : "dayYear").format(when);
  return `${day}, ${time}`;
}

/** A message's time, quiet, with the full date on hover. */
function MessageTime({ at }: { at?: number }) {
  if (at === undefined) return null;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  return (
    <time className="chat-message-time" dateTime={when.toISOString()} title={entryFormat("full").format(when)}>
      {formatEntryTime(at)}
    </time>
  );
}

/**
 * An analysis that left a line and no answer — the same pill as the playbook
 * chip, but nothing to open. It looked and had nothing to say (5.5), or it
 * stopped because sync brought changes to this conversation from another
 * device while it ran; that one sits where the answer would have, at the end
 * of the conversation as sync left it, so the athlete reads both what arrived
 * and why no answer followed.
 */
function AnalysisNoticeChip({
  marker,
  at,
  index,
  highlighted,
  settled,
  stopped = false
}: {
  marker: ChatEntryAnalysisMarker;
  at: number;
  index: number;
  highlighted: boolean;
  /** See `ChatRow`: a row a reload mounts is drawn as it is. */
  settled: boolean;
  stopped?: boolean;
}) {
  return (
    <ChatRow
      settled={settled}
      className={`chat-row chat-row-analysis${
        highlighted ? " is-chat-jump-target" : ""
      }`}
      data-chat-entry-index={index}
    >
      <span className={`chat-analysis-chip chat-analysis-chip-static${stopped ? " chat-analysis-chip-stopped" : ""}`}>
        {stopped ? <RefreshCw size={12} aria-hidden="true" /> : <Zap size={12} aria-hidden="true" />}
        {marker.name}{" "}
        {stopped ? "stopped: this conversation changed on another device while it ran" : "looked, nothing new"}
        <span className="chat-analysis-chip-trigger">
          · {formatEntryTime(at)}
        </span>
      </span>
    </ChatRow>
  );
}

export function ChatView({
  api,
  onError,
  onMessage,
  onPlanUploaded,
  onActivityChange,
  pendingPrompt,
  onPendingPromptConsumed,
  onOpenActivity,
  active = true
}: ChatViewProps) {
  useI18n();
  const { unitSystem } = useUnitSystem();
  const { context: athlete, pending: athletePending } = useAthleteContextRead(api);
  const [authStatus, setAuthStatus] = useState<ChatAuthStatus | null>(null);
  const [chatSettings, setChatSettings] =
    useState<ChatSettings>(DEFAULT_CHAT_SETTINGS);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [claudeStatus, setClaudeStatus] = useState<ClaudeCodeStatus | null>(null);
  const [checkingClaude, setCheckingClaude] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  /** Read by the stream's handlers, which keep the render they subscribed in. */
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  /** Which analysis screen the modal is showing, if any. */
  const [analysisTarget, setAnalysisTarget] =
    useState<AnalysesModalTarget | null>(null);
  const [analysesVersion, setAnalysesVersion] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [timeline, setTimeline] = useState<ChatEntry[]>([]);
  // The timeline as last drawn, for parking a turn when its conversation is left.
  const timelineRef = useRef<ChatEntry[]>([]);
  timelineRef.current = timeline;
  /**
   * How many stored entries this window's timeline accounts for (5.6b). A run
   * writing from the main process appends past that point, and the store keeps
   * whatever lies beyond it rather than letting this window's copy — taken
   * before the run — delete the coach's answer.
   *
   * Zero means "nothing is known about the row", which keeps everything.
   */
  const persistedBaseRef = useRef(0);
  /**
   * 9.3: which conversations a coach speaks into, and which of them have said
   * something the athlete has not read. Keyed by session id.
   */
  const [sessionAttention, setSessionAttention] = useState<
    Map<string, CoachAnalysisSessionAttention>
  >(new Map());
  const [streaming, setStreaming] = useState(false);
  /*
   * The conversation a running turn belongs to (UAT): the athlete may open
   * another while Coach answers. The turn keeps writing to its own
   * conversation — parked in `parkedTurnRef` while another is on screen —
   * and only its conversation draws it.
   */
  const [turnSessionId, setTurnSessionId] = useState<string | null>(null);
  const turnSessionIdRef = useRef<string | null>(null);
  const parkedTurnRef = useRef<{ sessionId: string; timeline: ChatEntry[]; base: number } | null>(null);
  /** A pipeline step's turn while it runs, and its trail (P2.3). */
  const [stepRun, setStepRun] = useState<StepRun | null>(null);
  const advanceStep = (requestId: string, event: Parameters<typeof stepRunEvent>[1]) =>
    setStepRun((current) => (current?.requestId === requestId ? stepRunEvent(current, event) : current));
  useEffect(() => {
    if (streaming) return;
    setStepRun(null);
    // The turn has ended, parked or not: its conversation holds it now.
    turnSessionIdRef.current = null;
    parkedTurnRef.current = null;
    setTurnSessionId(null);
  }, [streaming]);
  /** A summariser turn is running ahead of the athlete's own. */
  const [compacting, setCompacting] = useState(false);
  /** Read by Stop, which fires from a handler the state has not reached. */
  const compactingRef = useRef(false);
  /** The conversation the menu's "Compact context" is working on, if any. */
  const [compactingSessionId, setCompactingSessionId] = useState<string | null>(
    null
  );
  /**
   * Dev builds only: the conversation whose context is being inspected. Held as
   * the whole request rather than a boolean so a second open of a different row
   * cannot render the first one's answer under the second one's title.
   */
  const [contextInspection, setContextInspection] = useState<{
    sessionId: string;
    title: string;
    result: ChatContextInspection | null;
    error: string | null;
  } | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [thinkingText, setThinkingText] = useState("");
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [exportingLatestActivity, setExportingLatestActivity] = useState(false);
  const [currentSource, setCurrentSource] = useState<SourceInfo | null>(null);
  const [mcpPrompt, setMcpPrompt] = useState<McpServerStatus[]>([]);
  const [mcpPromptBusy, setMcpPromptBusy] = useState(false);
  /**
   * The Creations panel starts closed and opens itself when the coach makes
   * something new — the one moment there is news in it. Every other time it is
   * a column of titles taken out of the conversation's width, so the athlete
   * opens it when they want it.
   */
  const [planPanelOpen, setPlanPanelOpen] = useState(false);
  /** The creation the popup is showing. null is closed. */
  const [openCreationId, setOpenCreationId] = useState<string | null>(null);
  /** A session of the open creation, picked on its card's week strip. */
  const [openCreationSession, setOpenCreationSession] = useState<{ entryId: string } | null>(null);
  const [highlightedChatEntryIndex, setHighlightedChatEntryIndex] = useState<
    number | null
  >(null);
  const [uploadingDraftId, setUploadingDraftId] = useState<string | null>(null);
  /** An update COROS refused because the plan changed there meanwhile. */
  const [corosConflict, setCorosConflict] = useState<
    { draftId: string; name: string; updateCalendar: boolean } | null
  >(null);
  /**
   * Each plan card's document, by draft and edit: the weeks and days the card
   * draws come from what the draft becomes, not from its dates. `null` is a
   * read that failed, kept so it is not retried on every render.
   */
  const [planDocuments, setPlanDocuments] = useState<
    Record<string, TrainingPlanDocument | null>
  >({});
  const planDocumentKeys = timeline.flatMap((entry) =>
    entry.kind === "planDraft" && !entry.draft.removedAt
      ? [`${entry.draft.draftId}:${entry.draft.editedAt ?? 0}`]
      : []
  );
  const missingPlanDocuments = planDocumentKeys
    .filter((key) => !(key in planDocuments))
    .join(",");
  useEffect(() => {
    if (!api || !missingPlanDocuments) return;
    // Marked before the read lands, so the next render does not ask again; the
    // answer replaces the mark whenever it arrives.
    for (const key of missingPlanDocuments.split(",")) {
      const draftId = key.slice(0, key.lastIndexOf(":"));
      setPlanDocuments((current) => (key in current ? current : { ...current, [key]: null }));
      void api
        .getPlanDraftDocument(draftId)
        .then((document) => {
          setPlanDocuments((current) => ({ ...current, [key]: document ?? null }));
        })
        .catch(() => undefined);
    }
  }, [api, missingPlanDocuments]);
  /**
   * Every version of the creations in this conversation. Re-read whenever a
   * card is added, edited or saved, which is when a version can appear.
   */
  const [artifactVersions, setArtifactVersions] = useState<PlanArtifactVersion[]>([]);
  const artifactKey = timeline
    .flatMap((entry) =>
      entry.kind === "planDraft"
        ? [`${entry.draft.draftId}:${entry.draft.editedAt ?? 0}:${entry.draft.uploadedAt ?? 0}`]
        : []
    )
    .join(",");
  useEffect(() => {
    if (!api || !artifactKey) {
      setArtifactVersions([]);
      return;
    }
    let live = true;
    void api
      .getPlanArtifacts(artifactKey.split(",").map((key) => key.split(":")[0]))
      .then((versions) => {
        if (live) setArtifactVersions(Array.isArray(versions) ? versions : []);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, artifactKey]);
  const versionIndex = creationVersions(artifactVersions);
  /**
   * Where each creation on COROS stands on the calendar, from this machine's
   * plan cache (P1.6). Read again when a card changes or a plan is added.
   */
  const [calendarStates, setCalendarStates] = useState<PlanCalendarState[]>([]);
  const [calendarRead, setCalendarRead] = useState(0);
  useEffect(() => {
    if (!api || !artifactKey) {
      setCalendarStates([]);
      return;
    }
    let live = true;
    void api
      .getPlanCalendarState(artifactKey.split(",").map((key) => key.split(":")[0]))
      .then((states) => {
        if (live) setCalendarStates(Array.isArray(states) ? states : []);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, artifactKey, calendarRead]);
  const calendarOf = (draftId: string) => {
    const artifactId = versionIndex.get(draftId)?.artifactId ?? draftId;
    return creationCalendar(
      calendarStates.find((state) => state.artifactId === artifactId),
      localDayKey()
    );
  };
  /** The version the calendar dialog is open for. */
  const [calendarFor, setCalendarFor] = useState<string | null>(null);
  /**
   * The briefs behind the conversation's brief cards (P2.1), by artifact.
   * `null` is a read that found nothing, kept so it is not asked again.
   */
  const [planBriefs, setPlanBriefs] = useState<Record<string, PlanBrief | null>>({});
  const missingBriefs = [
    ...new Set(timeline.flatMap((entry) => (entry.kind === "planBrief" ? [entry.artifactId] : [])))
  ]
    .filter((artifactId) => !(artifactId in planBriefs))
    .join(",");
  useEffect(() => {
    if (!api || !missingBriefs) return;
    const ids = missingBriefs.split(",");
    setPlanBriefs((current) => ({ ...Object.fromEntries(ids.map((id) => [id, null])), ...current }));
    void api
      .getPlanBriefs(ids)
      .then((briefs) =>
        setPlanBriefs((current) => ({ ...current, ...Object.fromEntries(briefs.map((brief) => [brief.artifactId, brief])) }))
      )
      .catch(() => undefined);
  }, [api, missingBriefs]);
  /**
   * The change sets behind the conversation's proposal cards (P3.2), by id.
   * `null` is a read that found nothing, kept so it is not asked again.
   */
  const [scheduleChanges, setScheduleChanges] = useState<Record<string, ScheduleChangeSet | null>>({});
  /** The line being applied (`"*"` for a whole set), by set. */
  const [applyingChange, setApplyingChange] = useState<{ changeSetId: string; lineId: string } | null>(null);
  /** A workout opened from a card — a change line's session, what it would write, a calendar ref. */
  const [viewedWorkout, setViewedWorkout] = useState<{
    views: WorkoutView[];
    eyebrow?: string;
    initialView?: string;
    compare?: WorkoutViewCompare;
  } | null>(null);
  const sincePrevious = useMemo(
    () => Object.fromEntries(scheduleChangeIds(timeline).map((id) => [id, changesSincePrevious(timeline, id, scheduleChanges)])),
    [timeline, scheduleChanges]
  );
  const missingChangeSets = scheduleChangeIds(timeline)
    .filter((changeSetId) => !(changeSetId in scheduleChanges))
    .join(",");
  useEffect(() => {
    if (!api || !missingChangeSets) return;
    const ids = missingChangeSets.split(",");
    setScheduleChanges((current) => ({ ...Object.fromEntries(ids.map((id) => [id, null])), ...current }));
    void api
      .getScheduleChanges(ids)
      .then((sets) =>
        setScheduleChanges((current) => ({ ...current, ...Object.fromEntries(sets.map((set) => [set.changeSetId, set])) }))
      )
      .catch(() => undefined);
  }, [api, missingChangeSets]);
  /** The anchor each outline's card is drawn at: its latest (P2.2). */
  const outlineAnchors = latestOutlineAnchors(timeline);
  /** The brief whose screen is open, and how its save is going. */
  const [editingBriefId, setEditingBriefId] = useState<string | null>(null);
  const [briefSave, setBriefSave] = useState<{ saving: boolean; error?: string }>({ saving: false });
  /** The earliest Monday a plan may start on, for reading a brief's dates. */
  const briefMonday = firstPlanMonday();
  const saveBrief = async (artifactId: string, request: PlanBriefRequest) => {
    if (!api) return;
    setBriefSave({ saving: true });
    try {
      const before = planBriefs[artifactId];
      const saved = await api.updatePlanBrief(artifactId, request);
      setPlanBriefs((current) => ({ ...current, [artifactId]: saved }));
      // A conversation AI Plan opened is named after the goal once it has one (P2.5).
      const sessionId = activeSessionIdRef.current;
      const title = sessions.find((session) => session.id === sessionId)?.title;
      if (sessionId && title === NEW_PLAN_TITLE && saved.request.goal.trim()) {
        void api
          .renameChatSession(sessionId, briefTitle(saved.request))
          .then((summary) => {
            if (summary) setSessions((current) => current.map((session) => (session.id === summary.id ? summary : session)));
          })
          .catch(() => undefined);
      }
      setBriefSave({ saving: false });
      setEditingBriefId(null);
      // The outline was drawn from the brief as it was (P2.2): ask, as the
      // generator asks when a source is switched under a drawn outline.
      if (saved.outline && JSON.stringify(before?.request) !== JSON.stringify(saved.request)) {
        setRedrawAsk(artifactId);
      }
    } catch (caught) {
      setBriefSave({ saving: false, error: remoteErrorMessage(caught, t("chat.err.briefNotSaved")) });
    }
  };
  /** A brief changed under its outline: whether to have it redrawn (P2.2). */
  const [redrawAsk, setRedrawAsk] = useState<string | null>(null);
  /** A brief the athlete asked to discard, waiting on their yes. */
  const [discardAsk, setDiscardAsk] = useState<string | null>(null);
  const discardBrief = async (artifactId: string) => {
    // A turn running here may be writing this brief's outline: it would end on
    // a brief that is gone. The confirm can outlive the moment it was opened in.
    if (!api || (activeSessionId && turnsBusyIn(activeSessionId))) return;
    onError(null);
    try {
      await api.discardPlanBrief(artifactId);
      // Read as gone, as a brief deleted on another machine is: its cards draw nothing.
      setPlanBriefs((current) => ({ ...current, [artifactId]: null }));
      setEditingBriefId((current) => (current === artifactId ? null : current));
      setEditingOutlineId((current) => (current === artifactId ? null : current));
      setRedrawAsk((current) => (current === artifactId ? null : current));
      // Its anchor stays in the transcript, which is all the automatic outline looks for.
      setAutoOutline((current) => (current?.artifactId === artifactId ? null : current));
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.briefNotDiscarded")));
    } finally {
      // The row's "1 brief" counts the briefs from the table.
      void refreshSessions().catch(() => undefined);
    }
  };
  /** The outline whose Adjust screen is open, and how its save is going (P2.2). */
  const [editingOutlineId, setEditingOutlineId] = useState<string | null>(null);
  const [outlineSave, setOutlineSave] = useState<{ saving: boolean; error?: string }>({ saving: false });
  const saveOutline = async (artifactId: string, outline: TrainingPlanOutline) => {
    if (!api) return;
    setOutlineSave({ saving: true });
    try {
      const saved = await api.updatePlanOutline(artifactId, outline);
      setPlanBriefs((current) => ({ ...current, [artifactId]: saved }));
      setOutlineSave({ saving: false });
      setEditingOutlineId(null);
    } catch (caught) {
      setOutlineSave({ saving: false, error: remoteErrorMessage(caught, t("chat.err.outlineNotSaved")) });
    }
  };
  /**
   * What this conversation reads and which AI answers it (P2.0), read when
   * the conversation opens; a turn reads it again in the main process.
   */
  const [conversationSettings, setConversationSettingsState] = useState<ConversationSettings | null>(null);
  /** Raised when a pull merged another machine's settings for a conversation, to read them again. */
  const [conversationSettingsVersion, setConversationSettingsVersion] = useState(0);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  /** AI Model Providers, opened from the AI sheet, which it returns to on close. */
  const [providersOpen, setProvidersOpen] = useState(false);
  useEffect(() => {
    setConversationSettingsState(null);
    if (!api || !activeSessionId) return;
    let live = true;
    void api
      .getConversationSettings(activeSessionId)
      .then((settings) => {
        if (live) setConversationSettingsState(settings);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, activeSessionId, conversationSettingsVersion]);
  const conversationSettingsWriteRef = useRef(0);
  const updateConversationSettings = (next: ConversationSettings) => {
    setConversationSettingsState(next);
    // Only the last write's answer, and only for the conversation still open:
    // two quick switches would otherwise settle on the first one's reply.
    const write = ++conversationSettingsWriteRef.current;
    void api
      ?.setConversationSettings(next)
      .then((saved) => {
        if (write === conversationSettingsWriteRef.current && saved.sessionId === activeSessionIdRef.current) {
          setConversationSettingsState(saved);
        }
      })
      .catch(() => undefined);
  };
  /* The coach's plan open in the editor, by draft id — "Edit plan first". */
  const [editingPlanDraftId, setEditingPlanDraftId] = useState<string | null>(null);
  const [editingWorkoutDraftId, setEditingWorkoutDraftId] = useState<string | null>(null);
  const [uploadedPlans, setUploadedPlans] = useState<
    Record<string, UploadPlanResult>
  >({});
  /**
   * The last failure a turn in this window ended in, for the row drawn where
   * its answer would be. Kept per conversation and never stored: reopened, a
   * question with no answer under it is enough to offer it again.
   */
  const [turnFailure, setTurnFailure] = useState<{
    sessionId: string;
    /** The question it failed under, so it is not read as another's later. */
    question: TurnQuestion | null;
    kind: TurnFailureRowKind;
    detail?: string;
  } | null>(null);
  /** The question the running turn asks, for the failure it may end in. */
  const turnQuestionRef = useRef<TurnQuestion | null>(null);
  /** This machine as a `mid` names it: a question it asked is answered here or nowhere (`unansweredKind`). */
  const [thisDevice, setThisDevice] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!api) return;
    let current = true;
    void Promise.resolve()
      .then(() => api.getChatDeviceId())
      .then((id) => {
        if (current && typeof id === "string") setThisDevice(id);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api]);
  /** The turn the athlete asked to delete, while the question is up. */
  const [turnDeletion, setTurnDeletion] = useState<{
    sessionId: string;
    ref: TurnRef;
    description: TurnDescription | null;
    busy: boolean;
  } | null>(null);
  /** A turn the summary covers, while the athlete is asked about hiding or showing it. */
  const [turnHiding, setTurnHiding] = useState<{
    sessionId: string;
    ref: TurnRef;
    hidden: boolean;
    summaryModel?: string;
    busy: boolean;
  } | null>(null);
  /** A retry on its way: the failure row's buttons wait. */
  const [retrying, setRetrying] = useState(false);
  /** The open conversation's turns hidden from Coach, by their question's mid. */
  const [hiddenTurns, setHiddenTurns] = useState<ReadonlySet<string>>(NO_HIDDEN_TURNS);
  /** Bumped when another machine hid or showed a turn, so the set is read again. */
  const [hiddenTurnsVersion, setHiddenTurnsVersion] = useState(0);
  /**
   * The question being written again — only ever the last one — and the turn
   * as it was named when the editor opened: a save goes out on that name, so
   * one that is no longer the last turn is refused rather than taking the
   * place of whatever is last by then.
   */
  const [editingQuestion, setEditingQuestion] = useState<{ index: number; ref: TurnRef } | null>(null);
  /** A branch on its way: a second press would make a second one. */
  const [branching, setBranching] = useState(false);
  /** The question whose turn is being read, for the rail's mark. */
  const [railActive, setRailActive] = useState<number | null>(null);
  /**
   * The next timeline change keeps the reader where they are: a turn deleted
   * or hidden further up is not a new entry to be read from the end.
   */
  const keepScrollRef = useRef(false);
  /** The rail's questions and the latest way to jump to one, for the keyboard's listener. */
  const railQuestionsRef = useRef<RailQuestion[]>([]);
  const railStepRef = useRef<(direction: -1 | 1) => void>(() => undefined);
  /**
   * The question a jump is going to, while the transcript scrolls there: it
   * holds the mark, which read from the scroll would pass back through the
   * questions in between and land a step short at the end.
   */
  const railJumpRef = useRef<number | null>(null);
  // An analysis run writing into the conversation that is open right now.
  const [liveAnalysis, setLiveAnalysis] = useState<LiveAnalysisRun | null>(
    null
  );
  // House rule 1 asks a run with nothing to say to answer with the marker and
  // nothing else, so a run heading for silence has no other text in flight.
  // What has arrived is held back while it could still be that marker: it is a
  // control token, and the athlete watching the bubble must never read it.
  // Its charts are drawn when the run's answer is read back, so a placeholder
  // is only taken out here.
  const liveAnalysisText =
    liveAnalysis && !NOTHING_TO_REPORT.startsWith(liveAnalysis.text.trim())
      ? stripChartPlaceholders(holdBackPartialPlaceholder(liveAnalysis.text))
      : "";

  // Ref so the push-event handlers filter on the current request without
  // being recreated (and re-subscribed) on every keystroke.
  const activeRequestIdRef = useRef<string | null>(null);
  /** The timeline's length when the running turn was sent: what comes after is the turn's. */
  const turnStartRef = useRef(0);
  /** The running turn is a step of the plan pipeline, whose failure the step's own card answers. */
  const turnPipelineRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  /**
   * A turn of the athlete's own is in the air, so the timeline on screen is
   * ahead of the row: their message and the tokens streaming under it are not
   * saved yet. Read from an IPC handler, hence a ref.
   */
  const chatBusyRef = useRef(false);
  /** A conversation a sync pull rewrote while `chatBusyRef` was up, waiting for
   *  the turn to end before it is re-read. */
  const syncReloadPendingRef = useRef<string | null>(null);
  /**
   * Saves this window has started and not yet heard back about, and the one
   * still sitting on the debounce.
   *
   * Both exist so a re-read can wait for them. A reload reads the row and puts
   * what it finds on screen, so reading it before this window's own writes have
   * landed shows a transcript that is missing them — see `flushPendingSave`.
   */
  const inFlightSavesRef = useRef(new Set<Promise<unknown>>());
  const pendingSaveRef = useRef<(() => void) | null>(null);
  // Accumulates source info across the current stream's info events.
  const sourceRef = useRef<SourceInfo | null>(null);
  /** The running turn's tool failures no later call of the same tool made up for. */
  const toolFailuresRef = useRef<ReadonlyMap<string, string>>(new Map());
  const thinkingRef = useRef("");
  /**
   * The answer text streamed so far this turn, readable from an IPC handler.
   * `streamingText` is state, so the error handler would see whatever it held
   * when the subscription was made — and the error handler is the one place
   * that needs it: a turn that fails after writing its answer must keep it.
   */
  const streamedTextRef = useRef("");
  /**
   * The entries a turn's settle put on screen, by identity — see `ChatRow`.
   * Identity rather than a flag raised around the commit: React flushes the
   * last token render's pending effects before rendering the settle, so a flag
   * lowered by an effect can be down again before the rows it was for mount.
   * A WeakSet because every reload replaces the entry objects, and a row only
   * asks once, when it mounts.
   */
  const settledEntriesRef = useRef(new WeakSet<ChatEntry>());
  const markSettled = (prev: ChatEntry[], next: ChatEntry[]) => {
    const before = new Set(prev);
    for (const entry of next) {
      if (!before.has(entry)) settledEntriesRef.current.add(entry);
    }
  };
  /**
   * The first entry drawn, per conversation (`TRANSCRIPT_TAIL`). Fixed when a
   * conversation is first drawn and only ever lowered after that: a window
   * that followed the tail would take rows away from above a reader while a
   * turn appends below. Never above the tail's own start, so a window taken
   * against another conversation's length cannot leave this one blank.
   */
  const [transcriptWindow, setTranscriptWindow] = useState<{
    sessionId: string | null;
    from: number;
  }>({ sessionId: null, from: 0 });
  const tailFrom = Math.max(0, timeline.length - TRANSCRIPT_TAIL);
  if (transcriptWindow.sessionId !== activeSessionId) {
    setTranscriptWindow({ sessionId: activeSessionId, from: tailFrom });
  }
  const renderFrom =
    transcriptWindow.sessionId === activeSessionId
      ? Math.min(transcriptWindow.from, tailFrom)
      : tailFrom;
  const revealTranscriptFrom = (index: number) => {
    const from = Math.max(0, index);
    if (from >= renderFrom) return;
    // Drawn as they are, like a reload's rows (see `ChatRow`): they were
    // always there, and a fade from nothing never finishes on a window that
    // gets no frames.
    for (const entry of timeline.slice(from, renderFrom)) settledEntriesRef.current.add(entry);
    setTranscriptWindow({ sessionId: activeSessionId, from });
  };
  const pendingEntryScrollRef = useRef<(() => void) | null>(null);
  /**
   * A jump to an entry on its way, until it lands: the transcript's end does
   * not take the view back, and the earlier entries wait (`revealEarlier`).
   */
  const entryJumpRef = useRef<{ moved: boolean } | null>(null);
  /** Earlier entries asked for while a jump was on its way, drawn once it lands. */
  const earlierAfterJumpRef = useRef<(() => void) | null>(null);
  /**
   * Hands an entry's row to `scroll`, drawing the entries down to it first when it is above the window.
   * A jump leaves the end: held there, the thread growing by the rows drawn
   * above pulled the view straight back down, short of the entry.
   */
  const withEntryRow = (index: number, scroll: (row: HTMLElement) => void) => {
    stickToEndRef.current = false;
    const jump = { moved: false };
    entryJumpRef.current = jump;
    // A newer jump owns the flag: an earlier one landing does not let it go.
    const land = () => {
      if (entryJumpRef.current !== jump) return;
      entryJumpRef.current = null;
      // A jump that ended at the end holds it again, as a scroll there does.
      const transcript = scrollRef.current;
      if (transcript && transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 40) {
        stickToEndRef.current = true;
      }
      const earlier = earlierAfterJumpRef.current;
      earlierAfterJumpRef.current = null;
      earlier?.();
    };
    // However it ends: a scroll the athlete took over, or a row that never came.
    setTimeout(land, 3000);
    const run = () => {
      const transcript = scrollRef.current;
      const row = transcript?.querySelector<HTMLElement>(`[data-chat-entry-index="${index}"]`);
      if (!transcript || !row) {
        land();
        return;
      }
      transcript.addEventListener("scrollend", land, { once: true });
      scroll(row);
      // A row already in place scrolls not at all, so no scrollend comes.
      setTimeout(() => {
        if (!jump.moved) land();
      }, 150);
    };
    if (index >= renderFrom) {
      run();
      return;
    }
    pendingEntryScrollRef.current = run;
    revealTranscriptFrom(index);
  };
  /*
   * The earlier entries `TranscriptEarlier` draws as it comes near, held while
   * a jump is on its way: it sits right above an entry a jump drew, and rows
   * landing above mid-scroll left the jump short of its entry by their height.
   * Drawn once it lands, scroll anchoring keeps the entry where it is.
   */
  const revealEarlier = () => {
    const reveal = () => revealTranscriptFrom(renderFrom - TRANSCRIPT_STEP);
    if (entryJumpRef.current) earlierAfterJumpRef.current = reveal;
    else reveal();
  };
  useLayoutEffect(() => {
    const run = pendingEntryScrollRef.current;
    pendingEntryScrollRef.current = null;
    run?.();
  }, [renderFrom]);
  // Interaction cards are appended after the assistant's final text so the
  // question and its choices stay in a natural reading order.
  const pendingCoachPromptsRef = useRef<CoachInputPrompt[]>([]);
  /** What is picked on a card of several questions, by question, until it is sent (`CoachQuestionsCard`). */
  const [questionPicks, setQuestionPicks] = useState<Record<string, QuestionPick>>({});
  /** Questions already answered, drawn as their card again to be answered differently, until sent or cancelled. */
  const [changingAnswer, setChangingAnswer] = useState<{ sessionId: string; promptIds: string[] } | null>(null);
  // Kept only while a paused Coach turn is resuming, so a failed/cancelled
  // request can restore the questions it answered instead of silently losing
  // them — every question of a card answered together.
  const resumedCoachPromptRef = useRef<CoachInputPrompt[]>([]);
  // Same reason as activeRequestIdRef: the push handlers have to recognise the
  // analysis's stream without re-subscribing.
  const liveAnalysisRef = useRef<LiveAnalysisRun | null>(null);
  // Whether the Coach panel is the view on screen. The panel stays mounted once
  // it has been opened, so "the conversation is open" is not the same question
  // as "the athlete can see it" -- and only the second one means read.
  const viewActiveRef = useRef(active);
  const autoDetectLocalRef = useRef(false);
  const claudePollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatHighlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const composerDraftRef = useRef("");
  const composerRef = useRef<ChatComposerHandle>(null);
  /*
   * The conversation the composer's draft belongs to, and a debounced save of
   * it (UAT): the words and the references waiting beside them are kept per
   * conversation, so leaving one and coming back — or restarting — finds the
   * question as it was left. Set only when a conversation's draft is restored,
   * so a save can never file one conversation's words under another.
   */
  const draftSessionRef = useRef<string | null>(null);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRefsRef = useRef<PlanRef[]>([]);
  const pendingScheduleRefsRef = useRef<ScheduleRef[]>([]);
  const saveDraftNow = useCallback(() => {
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = null;
    const sessionId = draftSessionRef.current;
    if (!sessionId) return;
    saveComposerDraft(sessionId, {
      text: composerDraftRef.current,
      refs: pendingRefsRef.current,
      scheduleRefs: pendingScheduleRefsRef.current
    });
  }, []);
  const scheduleDraftSave = useCallback(() => {
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = setTimeout(saveDraftNow, 300);
  }, [saveDraftNow]);
  const handleComposerDraftChange = useCallback((value: string) => {
    composerDraftRef.current = value;
    scheduleDraftSave();
  }, [scheduleDraftSave]);

  useEffect(() => {
    if (!pendingPrompt || !composerRef.current) {
      return;
    }
    onPendingPromptConsumed?.();
    if (typeof pendingPrompt === "string") {
      composerRef.current?.setDraft(pendingPrompt);
      // Focus after the coach panel becomes visible.
      requestAnimationFrame(() => composerRef.current?.focus());
      return;
    }
    void openAsked(pendingPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pendingPrompt,
    checkingAuth,
    authStatus?.signedIn,
    claudeStatus?.state,
    chatSettings.provider
  ]);

  /**
   * What the athlete pointed at, waiting beside the composer until the next
   * question goes (P1.7). Sent as a `planRefs` entry just before it.
   */
  const [pendingRefs, setPendingRefs] = useState<PlanRef[]>([]);
  const refKey = (ref: PlanRef) =>
    `${ref.draftId}|${ref.scope}|${ref.weekIndex ?? ""}|${ref.sessionKey ?? ""}`;
  const addRef = (ref: PlanRef) => {
    setPendingRefs((current) =>
      current.some((item) => refKey(item) === refKey(ref)) ? current : [...current, ref].slice(-3)
    );
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  /**
   * The calendar or a COROS plan, pointed at from its screen and waiting
   * beside the composer until the next question goes (P3.5). Sent as a
   * `scheduleRefs` entry just before it.
   */
  const [pendingScheduleRefs, setPendingScheduleRefs] = useState<ScheduleRef[]>([]);
  useEffect(() => {
    pendingRefsRef.current = pendingRefs;
    pendingScheduleRefsRef.current = pendingScheduleRefs;
    scheduleDraftSave();
  }, [pendingRefs, pendingScheduleRefs, scheduleDraftSave]);
  // A draft still waiting on its debounce is written when the view goes.
  useEffect(() => () => saveDraftNow(), [saveDraftNow]);

  /**
   * A question asked from outside Coach — the Calendar, the Library — waiting
   * on the athlete to say which conversation it goes in. `suggestedId` is the
   * conversation a Coach plan was made in, found before the picker opens.
   * `picked` is the answer already given on the screen it came from (the
   * Calendar asks before it leaves), applied once a conversation is open.
   */
  const [askPending, setAskPending] = useState<{
    request: CoachOpenRequest;
    suggestedId: string | null;
    picked?: string | null;
  } | null>(null);
  /** A plan AI Plan just started, whose outline is drawn as soon as its conversation is open. */
  const [autoOutline, setAutoOutline] = useState<{ sessionId: string; artifactId: string } | null>(null);

  const openAsked = async (request: CoachOpenRequest) => {
    if (!api) return;
    if (request.newPlan) {
      await startPlanConversation(request.newPlan);
      return;
    }
    const suggestedId = request.draftId
      ? await api.findChatSessionForDraft(request.draftId).catch(() => null)
      : null;
    setAskPending({ request, suggestedId, ...(request.picked ? { picked: request.picked.sessionId } : {}) });
  };

  /**
   * The question goes where the athlete picked: a conversation, or a new one.
   * What it is about waits beside the composer — the calendar's chips, or a
   * Coach plan's, which only mean something in the conversation holding its
   * drafts; anywhere else the plan is named in the question instead.
   */
  const askIn = async (sessionId: string | null) => {
    const pending = askPending;
    setAskPending(null);
    if (!pending || !api) return;
    const { request, suggestedId } = pending;
    // Pointing at something waits by the composer and sends nothing, so it
    // may land while Coach answers elsewhere; the send is what waits.
    if (exportingLatestActivity) {
      onError(t("chat.err.busyAsk"));
      return;
    }
    if (sessionId === null) await handleNewChat();
    else if (sessionId !== activeSessionIdRef.current) await loadSession(sessionId);
    // Picking the conversation already open keeps what was waiting there;
    // anything else was cleared by the switch.
    if (request.scheduleRefs?.length) setPendingScheduleRefs(request.scheduleRefs.slice(0, 3));
    const planHere = Boolean(request.draftId) && sessionId !== null && sessionId === suggestedId;
    if (planHere && request.refs?.length) setPendingRefs(request.refs);
    const name = request.refs?.[0]?.name;
    const prompt = request.prompt ?? (request.draftId && !planHere && name ? t("chat.aboutPlan", { name }) : "");
    if (prompt) composerRef.current?.setDraft(prompt);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  /* A pick made on the screen the question came from goes in as the
     picker's would — held, as the picker is, until a conversation is open. */
  useEffect(() => {
    if (askPending && askPending.picked !== undefined && activeSessionId) void askIn(askPending.picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askPending, activeSessionId]);

  /**
   * AI Plan (P2.5): the athlete filled in the brief on its own screen first,
   * and only now is a conversation made — opening on that brief, with what
   * Coach may read as they left it — and the outline is drawn straight away
   * (`autoOutline`): Start plan is the athlete asking for it. It is named
   * after the goal, or "New plan" until the brief has one.
   */
  const startPlanConversation = async ({ request, sources }: NonNullable<CoachOpenRequest["newPlan"]>) => {
    if (!api) return;
    if (streaming || exportingLatestActivity) {
      // The request is already consumed, so dropping it would lose the click.
      onError(t("chat.err.busyPlan"));
      return;
    }
    onError(null);
    try {
      await flushPendingSave();
      const created = await api.createChatSession(chatSettings.provider);
      const brief = await api.createPlanBrief(created.id, request);
      if (!(sources.activities && sources.sleep && sources.zones)) {
        await api.getConversationSettings(created.id)
          .then((conversation) => api.setConversationSettings({ ...conversation, sources }))
          .catch(() => undefined);
      }
      const title = brief.request.goal.trim() ? briefTitle(brief.request) : NEW_PLAN_TITLE;
      const titled = (await api.renameChatSession(created.id, title).catch(() => null)) ?? created;
      setSessions((current) => [titled, ...current]);
      setActiveSessionId(created.id);
      persistedBaseRef.current = 0;
      resetEphemeralChatState(created.id);
      setPlanBriefs((current) => ({ ...current, [brief.artifactId]: brief }));
      const entries: ChatEntry[] = [{ kind: "planBrief", artifactId: brief.artifactId }];
      setTimeline(entries);
      persistHistory(created.id, entries, true);
      setAutoOutline({ sessionId: created.id, artifactId: brief.artifactId });
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.startPlan")));
    }
  };

  /**
   * Leaving a conversation: the one being left keeps its draft, and the one
   * opened gets its own back (UAT) — its words and what they point at. A
   * reference belongs to the conversation it was picked in.
   */
  const resetEphemeralChatState = (sessionId?: string) => {
    saveDraftNow();
    draftSessionRef.current = sessionId ?? null;
    const draft = sessionId ? loadComposerDraft(sessionId) : undefined;
    setPendingRefs(draft?.refs ?? []);
    setPendingScheduleRefs(draft?.scheduleRefs ?? []);
    composerDraftRef.current = draft?.text ?? "";
    composerRef.current?.setDraft(draft?.text ?? "");
    setUploadedPlans({});
    // A turn still running keeps its own state: it may have been left for
    // another conversation, and its question cards and the card it resumed
    // belong to it, not to whatever is on screen (UAT).
    if (!activeRequestIdRef.current) {
      pendingCoachPromptsRef.current = [];
      resumedCoachPromptRef.current = [];
    }
  };

  const persistHistory = (
    sessionId: string | null,
    entries: ChatEntry[],
    immediate = false
  ) => {
    if (!api || !sessionId) return;
    const run = () => {
      pendingSaveRef.current = null;
      const persisted = toPersistedEntries(entries);
      const knownEntryCount = persistedBaseRef.current;
      // Advanced at send time, not on the reply. Handlers run in send order, so
      // the row ends up holding this array; waiting for the reply would let an
      // earlier save's answer roll the base backwards.
      persistedBaseRef.current = persisted.length;
      const saved: Promise<void> = api
        .saveChatSession(sessionId, persisted, { knownEntryCount, knownIds: readEntryIds(entries) })
        .then((summary) => {
          if (!summary) return;
          setSessions((current) => {
            const index = current.findIndex((session) => session.id === summary.id);
            if (index < 0) {
              return [summary, ...current];
            }
            const next = [...current];
            next[index] = summary;
            next.sort(
              (left, right) =>
                new Date(right.updatedAt).getTime() -
                new Date(left.updatedAt).getTime()
            );
            return next;
          });
        })
        .catch(() => undefined)
        .finally(() => {
          inFlightSavesRef.current.delete(saved);
        });
      inFlightSavesRef.current.add(saved);
    };
    if (persistTimeoutRef.current) {
      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
    }
    pendingSaveRef.current = run;
    if (immediate) {
      run();
      return;
    }
    persistTimeoutRef.current = setTimeout(run, 300);
  };

  /**
   * Where a running turn writes (UAT): the timeline on screen while its
   * conversation is, and its parked copy while the athlete reads another.
   * A parked turn is saved against its own conversation with its own base,
   * never through `persistHistory`, whose base describes the one on screen.
   */
  const turnTimeline = (update: (prev: ChatEntry[]) => ChatEntry[]) => {
    const parked = parkedTurnRef.current;
    if (parked) {
      parked.timeline = update(parked.timeline);
      return;
    }
    setTimeline(update);
  };
  const persistTurn = (entries: ChatEntry[]) => {
    const parked = parkedTurnRef.current;
    if (!parked) {
      persistHistory(activeSessionIdRef.current, entries, true);
      return;
    }
    if (!api) return;
    const persisted = toPersistedEntries(entries);
    const knownEntryCount = parked.base;
    parked.base = persisted.length;
    const saved: Promise<void> = api
      .saveChatSession(parked.sessionId, persisted, { knownEntryCount, knownIds: readEntryIds(entries) })
      .then((summary) => {
        if (!summary) return;
        setSessions((current) =>
          [summary, ...current.filter((session) => session.id !== summary.id)].sort(
            (left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
          )
        );
      })
      .catch(() => undefined)
      .finally(() => {
        inFlightSavesRef.current.delete(saved);
      });
    inFlightSavesRef.current.add(saved);
  };
  /**
   * The running turn ended without its answer: said under its own question,
   * and in a toast while the athlete reads another conversation, which is the
   * only way they would hear of it there. `null` only tells.
   */
  const failTurn = (kind: TurnFailureRowKind | null, detail?: string) => {
    const sessionId = turnSessionIdRef.current;
    if (!sessionId) return;
    if (kind) {
      setTurnFailure({ sessionId, question: turnQuestionRef.current, kind, ...(detail ? { detail } : {}) });
    }
    if (sessionId !== activeSessionIdRef.current) {
      const title =
        sessionsRef.current.find((session) => session.id === sessionId)?.title ?? t("chat.thisConversation");
      showToast(t("chat.fail.inOther", { title }), "error");
    }
  };
  /**
   * Leaving the conversation a turn is running in parks the turn: its
   * timeline goes with it, and what the stream says from here lands there.
   */
  const parkTurnIfLeaving = () => {
    const turnSession = turnSessionIdRef.current;
    if (!activeRequestIdRef.current || !turnSession || parkedTurnRef.current) return;
    if (turnSession !== activeSessionIdRef.current) return;
    parkedTurnRef.current = { sessionId: turnSession, timeline: timelineRef.current, base: persistedBaseRef.current };
  };

  /**
   * Everything this window has to say about the open conversation, on disk.
   *
   * Anything that re-reads the row has to go through here first. Between the
   * end of a turn and the save landing there is a window — a debounce plus an
   * IPC round trip — in which the row still holds the transcript as it was
   * *before* the turn: the athlete's question is saved at send time, the answer
   * and the charts only at the end. A read taken inside that window comes back
   * without the turn, and `reloadTranscript` then puts that on screen.
   *
   * That is the bug this exists for, and it was reached by a sync pull rather
   * than by anything the athlete did: the pull defers its re-read to the end of
   * the turn (`syncReloadPendingRef`), which lands it precisely inside the
   * window. The answer and its charts came off the screen a moment after
   * arriving, and reopening the app did not bring them back — the reload also
   * cancelled the pending save that held them, so the only copy was dropped.
   */
  const flushPendingSave = async (): Promise<void> => {
    if (persistTimeoutRef.current) {
      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
      pendingSaveRef.current?.();
    }
    if (inFlightSavesRef.current.size > 0) {
      await Promise.allSettled([...inFlightSavesRef.current]);
    }
  };

  const refreshSessionAttention = useCallback(async () => {
    if (!api) return;
    try {
      const rows = await api.listCoachAnalysisSessionAttention();
      setSessionAttention(new Map(rows.map((row) => [row.sessionId, row])));
    } catch {
      // A conversation list without its marks is still a conversation list.
    }
  }, [api]);

  /**
   * Opening a conversation is what reading it means (9.3). Only re-reads the
   * marks when something actually cleared, so switching between conversations
   * with nothing unread costs one call rather than two.
   */
  const markSessionRead = useCallback(
    async (sessionId: string) => {
      if (!api) return;
      try {
        if ((await api.markCoachAnalysisSessionSeen(sessionId)) > 0) {
          await refreshSessionAttention();
        }
      } catch {
        // The dot is a hint, not state the athlete can lose work over.
      }
    },
    [api, refreshSessionAttention]
  );

  const loadSession = async (sessionId: string) => {
    if (!api) return;
    parkTurnIfLeaving();
    // Coming back to the conversation a turn is running in: its own timeline,
    // as the stream has kept it, rather than the row — which holds only the
    // question until the turn ends.
    const parked = parkedTurnRef.current;
    if (parked && parked.sessionId === sessionId) {
      parkedTurnRef.current = null;
      await flushPendingSave();
      persistedBaseRef.current = parked.base;
      setTimeline(parked.timeline);
      resetEphemeralChatState(sessionId);
      setActiveSessionId(sessionId);
      void markSessionRead(sessionId);
      return;
    }
    try {
      // The conversation being left may still owe the row a save, and that
      // save carries `persistedBaseRef` — which is about to start describing a
      // different conversation. Letting it land afterwards would file one
      // transcript's length against another's row.
      await flushPendingSave();
      const entries = await api.getChatSession(sessionId);
      persistedBaseRef.current = entries.length;
      setTimeline(fromPersistedEntries(entries));
      resetEphemeralChatState(sessionId);
      setActiveSessionId(sessionId);
      void markSessionRead(sessionId);
    } catch {
      // Nothing was read, so nothing is known about the row: a save from here
      // must not be taken as authority to shorten it.
      persistedBaseRef.current = 0;
      setTimeline([]);
      resetEphemeralChatState();
    }
  };

  /**
   * Re-reads the open conversation from disk. An analysis run persists in the
   * main process, behind this window's back, so the transcript on screen is the
   * only copy that does not know about it — and the next thing the athlete
   * types would save that stale copy straight over the coach's answer.
   */
  const reloadTranscript = async (sessionId: string) => {
    if (!api) return;
    try {
      // Before the read, never after: the row is about to become what is on
      // screen, so anything this window has not written yet would be read as
      // never having existed. Flushing rather than cancelling is what keeps
      // both copies — the save carries the base it was built with, so 5.6b's
      // merge still holds back the tail an analysis run appended, which is
      // what the cancel here used to be protecting.
      await flushPendingSave();
      const entries = await api.getChatSession(sessionId);
      // The athlete may have switched conversations while this was in flight.
      if (activeSessionIdRef.current !== sessionId) return;
      persistedBaseRef.current = entries.length;
      const next = fromPersistedEntries(entries);
      // Drawn as they are, never faded in (see `ChatRow`). What a reload adds
      // is an analysis's answer in place of its live bubble, or turns sync
      // brought — and a fade that starts from nothing never finishes on a
      // window that has stopped getting frames, which is exactly the window a
      // run finishes behind: the athlete was in the browser a moment ago
      // signing in to Google. The bubble went, the answer stayed invisible,
      // and it only appeared once the conversation was opened again.
      for (const entry of next) settledEntriesRef.current.add(entry);
      setTimeline(next);
    } catch {
      // Keep what is on screen rather than blanking a readable transcript.
    }
  };

  /**
   * A run log row names the conversation the coach wrote into, and reading what
   * it said is the obvious next thing to do — so the row opens it, from behind
   * the modal that is covering it.
   *
   * The list is re-read first rather than searched as it stands: a `per-run`
   * conversation may be newer than anything this window has heard of, and one
   * from an old run may have been deleted since. Loading a session id no row
   * exists for would leave the sidebar with nothing selected and the composer
   * writing into a conversation that is not there.
   */
  const openRunConversation = async (sessionId: string) => {
    if (!api) return;
    const listed = await refreshSessions();
    if (!listed.some((session) => session.id === sessionId)) {
      onError(t("chat.err.conversationGone"));
      return;
    }
    onError(null);
    setAnalysisTarget(null);
    setAnalysesVersion((value) => value + 1);
    await loadSession(sessionId);
  };

  /* Every conversation, whichever AI answers it (Q1): the list used to be the
     current provider's, so switching AI swapped it for another list. */
  const refreshSessions = useCallback(
    async () => {
      if (!api) return [];
      const listed = await api.listChatSessions();
      setSessions(listed);
      return listed;
    },
    [api]
  );

  const ensureActiveSession = async (provider: ChatProvider) => {
    if (!api) return null;
    const listed = await refreshSessions();
    if (listed.length > 0) {
      await loadSession(listed[0].id);
      return listed[0].id;
    }
    const created = await api.createChatSession(provider);
    setSessions([created]);
    setActiveSessionId(created.id);
    persistedBaseRef.current = 0;
    setTimeline([]);
    resetEphemeralChatState(created.id);
    return created.id;
  };

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  // Attaching or detaching a coach changes which conversations carry the mark,
  // so the list re-reads on the same version counter the header chips use.
  useEffect(() => {
    void refreshSessionAttention();
  }, [refreshSessionAttention, analysesVersion]);

  /**
   * The ⚡ mark is "an analysis speaks here", and its switch is what makes it
   * live — `listCoachAnalysisSessionAttention` skips a disabled one. Switching
   * one off therefore moves the mark on a conversation this window may not
   * even have open, with no run to say so.
   */
  useEffect(() => {
    if (!api?.onCoachAnalysisUpdate) return;
    return api.onCoachAnalysisUpdate(() => {
      void refreshSessionAttention();
    });
  }, [api, refreshSessionAttention]);

  /**
   * A run reaches into the conversation list from outside this window: every
   * run bumps whatever it wrote into to the top (9.3), and the conversation it
   * wrote into may be one this window has never opened.
   *
   * The sidebar renders from a list this window read once, on mount and on a
   * provider change, so none of that was visible until the app was restarted:
   * a conversation the window had never heard of was simply not in the array,
   * and the reorder had nothing to reorder. The `running` update carries the
   * session id too — the conversation exists before the model is asked
   * anything — so a new one appears while the run is still going, which is the
   * only way the athlete can open it and watch the answer arrive.
   */
  useEffect(() => {
    if (!api?.onCoachAnalysisRunUpdate) return;
    return api.onCoachAnalysisRunUpdate((run) => {
      if (!run.sessionId) return;
      void refreshSessions().catch(() => undefined);
    });
  }, [api, refreshSessions]);

  /**
   * 9.3: a run into a conversation the athlete is *not* looking at is exactly
   * what the unread dot is for. The live-view subscription below ignores those,
   * so this one watches every run.
   */
  useEffect(() => {
    if (!api?.onCoachAnalysisRunUpdate) return;
    return api.onCoachAnalysisRunUpdate((run) => {
      // Still working: nothing has landed in any conversation yet.
      if (run.status === "running") return;
      if (
        run.sessionId &&
        run.sessionId === activeSessionIdRef.current &&
        viewActiveRef.current
      ) {
        // The conversation is open *and* on screen, and the reload has already
        // put the answer in it, so it is read the moment it arrives. With the
        // Coach panel behind another view this branch would mark a run read
        // that the athlete never saw, and the dot the run exists to raise would
        // be cleared before it was ever drawn.
        void markSessionRead(run.sessionId);
        return;
      }
      void refreshSessionAttention();
    });
  }, [api, markSessionRead, refreshSessionAttention]);

  /**
   * An analysis answering in a conversation says so on its row, as a turn of
   * the athlete's does: the run is in the main process, so this window learns
   * of it from the run updates, and from the list for one already running
   * when Coach mounted. Keyed by run, since one conversation can hold two.
   * A run has no row for its first seconds (the lease, COROS, a summary
   * roll), so the step's own preparing push, keyed by analysis, covers those.
   */
  const [analysisRuns, setAnalysisRuns] = useState<ReadonlyMap<string, string>>(
    () => new Map()
  );
  const [preparingAnalyses, setPreparingAnalyses] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  useEffect(
    () =>
      api?.onCoachAnalysisRunPreparing?.(({ analysisId, sessionId, preparing }) => {
        setPreparingAnalyses((current) => {
          if (preparing === current.has(analysisId)) return current;
          const next = new Map(current);
          if (preparing) next.set(analysisId, sessionId);
          else next.delete(analysisId);
          return next;
        });
      }),
    [api]
  );
  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    void api
      .listCoachAnalysisRuns({ statuses: ["running"] })
      .then((runs) => {
        const running = (runs ?? []).filter((run) => run.sessionId);
        if (cancelled || !running.length) return;
        setAnalysisRuns((current) => {
          const next = new Map(current);
          for (const run of running) next.set(run.id, run.sessionId!);
          return next;
        });
      })
      .catch(() => undefined);
    const unsubscribe = api.onCoachAnalysisRunUpdate?.((run) => {
      setAnalysisRuns((current) => {
        const running = run.status === "running" && Boolean(run.sessionId);
        if (running === current.has(run.id)) return current;
        const next = new Map(current);
        if (running && run.sessionId) next.set(run.id, run.sessionId);
        else next.delete(run.id);
        return next;
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [api]);
  const analysingSessionIds = useMemo(
    () => new Set([...analysisRuns.values(), ...preparingAnalyses.values()]),
    [analysisRuns, preparingAnalyses]
  );

  useEffect(() => {
    liveAnalysisRef.current = liveAnalysis;
  }, [liveAnalysis]);

  /**
   * Coming back to the Coach view is reading whatever landed while it was
   * hidden -- the transcript is already on screen with the answer in it, so a
   * dot on the row the athlete is looking at would never clear.
   */
  useEffect(() => {
    viewActiveRef.current = active;
    if (active && activeSessionId) {
      void markSessionRead(activeSessionId);
    }
  }, [active, activeSessionId, markSessionRead]);

  /**
   * The run record carries ids, not the coach's name, so the chip is worth one
   * lookup: an athlete watching a bubble needs to know which of their coaches
   * is speaking.
   */
  const showLiveAnalysis = useCallback(
    (run: CoachAnalysisRun) => {
      setLiveAnalysis({ runId: run.id, name: t("chat.analysisCoach"), text: "" });
      void api
        ?.getCoachAnalysis(run.analysisId)
        .then((analysis) => {
          if (!analysis) return;
          setLiveAnalysis((current) =>
            current?.runId === run.id
              ? { ...current, name: analysis.name }
              : current
          );
        })
        .catch(() => undefined);
    },
    [api]
  );

  /**
   * Switching conversations drops whatever was streaming into the old one; the
   * run keeps going in the main process and its output is on disk either way.
   *
   * And it picks up whatever is streaming into the new one. The subscription
   * below only ever hears about a run while its conversation is already open,
   * so opening one mid-run — a conversation jumping to the top of the sidebar
   * is exactly what invites the athlete to do that — showed an empty
   * transcript with nothing to say why. The text
   * already streamed is gone, but the bubble says who is working and the tokens
   * from here on land in it.
   */
  useEffect(() => {
    setLiveAnalysis(null);
    if (!api || !activeSessionId) return;
    let cancelled = false;
    void api
      .listCoachAnalysisRuns({
        sessionId: activeSessionId,
        statuses: ["running"],
        limit: 1
      })
      .then((runs) => {
        if (cancelled || !runs.length) return;
        showLiveAnalysis(runs[0]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, activeSessionId, showLiveAnalysis]);

  /**
   * A run that targets the conversation on screen has to show up in it as it
   * happens — an analysis the athlete triggered and then cannot see reads as
   * a button that did nothing.
   */
  useEffect(() => {
    if (!api?.onCoachAnalysisRunUpdate) return;
    return api.onCoachAnalysisRunUpdate((run) => {
      if (!run.sessionId || run.sessionId !== activeSessionIdRef.current) return;

      if (run.status === "running") {
        showLiveAnalysis(run);
        return;
      }

      const endLive = () =>
        setLiveAnalysis((current) => (current?.runId === run.id ? null : current));

      // A skip never reached the model and adds nothing. A silent run does add
      // something now — the one-line trace saying the coach looked (5.5) — so
      // it reloads on the same path as an answer, and the trace is what
      // explains the live bubble disappearing. So does a run sync stopped: it
      // leaves a line saying why, under the turns sync brought.
      if (
        run.status !== "success" &&
        run.status !== "silent" &&
        run.status !== "cancelled"
      ) {
        endLive();
        return;
      }
      // Reloaded straight away even mid-turn. Waiting for the athlete's turn to
      // end is worse than useless: their turn persists the whole timeline, so
      // the copy on screen — which predates the run — would be written over the
      // coach's answer before the deferred reload ever got to see it.
      //
      // The live bubble goes only once the answer is in the timeline: taken
      // down first, the conversation ended on the answer before this one for
      // as long as the read took.
      void reloadTranscript(run.sessionId).finally(endLive);
    });
  }, [api, showLiveAnalysis]);

  /**
   * A conversation written on another machine.
   *
   * Sync merges `chat_sessions` rows straight into SQLite, behind this window's
   * back — the same shape of change an analysis run makes, arriving from a
   * different direction. Nothing here noticed: the sidebar rendered the list it
   * read on mount and the transcript its copy from `loadSession`, so a
   * conversation held or extended on the other computer only appeared after a
   * restart, which is what the Sync panel's "Restart to see everything" was
   * apologising for.
   *
   * `tables`, not the count: a pull carrying nothing but preferences must not
   * cost the sidebar a query, and a pull carrying a coach's schedule must not
   * cost it a transcript re-read.
   */
  useEffect(() => {
    if (!api?.onSyncChanged) return;
    return api.onSyncChanged((change) => {
      if (change.tables.includes("coach_analyses")) {
        // Which conversations carry the ⚡ mark is a fact about the analyses,
        // so a merged one moves it on conversations this window never touched.
        // `coach_analyses` is the only table of the feature that travels: a
        // private trigger is `device` tier and a run is `derived`, so neither
        // arrives here. Same counter creating and deleting bumps.
        setAnalysesVersion((value) => value + 1);
      }

      // A brief or an outline written on another machine (P2.1–P2.2): the
      // cards read them through `planBriefs`, which is let go so they are
      // read again; a conversation's settings likewise (P2.0).
      if (change.tables.includes("chat_plan_artifacts")) setPlanBriefs({});
      // A proposal applied or dismissed on the other machine (P3.2).
      if (change.tables.includes("chat_schedule_changes")) setScheduleChanges({});
      if (change.tables.includes("chat_conversation_settings")) {
        setConversationSettingsVersion((value) => value + 1);
      }
      if (change.tables.includes("chat_hidden_turns")) setHiddenTurnsVersion((value) => value + 1);

      if (!change.tables.includes("chat_sessions")) return;
      void refreshSessions().catch(() => undefined);

      const sessionId = activeSessionIdRef.current;
      if (!sessionId) return;
      // Mid-turn the copy on screen is the newer one — the athlete's message
      // and the tokens under it are not in the row yet — so replacing it would
      // take their own words off the screen. The store keeps the merged
      // entries safe in the row meanwhile (`withEntriesKeptFromRow`, 5.6b), so
      // this only has to wait for the turn to end.
      if (chatBusyRef.current) {
        syncReloadPendingRef.current = sessionId;
        return;
      }
      void reloadTranscript(sessionId);
    });
  }, [api, refreshSessions]);

  // A question being written again, and a turn being deleted or hidden,
  // belong to the conversation they are in: left standing, the dialog's state
  // would hold every turn action back in the next one.
  useEffect(() => {
    setEditingQuestion(null);
    setTurnDeletion(null);
    setTurnHiding(null);
  }, [activeSessionId]);

  // The open conversation's hidden turns, read whenever it changes.
  useEffect(() => {
    if (!api || !activeSessionId) {
      setHiddenTurns(NO_HIDDEN_TURNS);
      return;
    }
    let current = true;
    void api
      .getHiddenChatTurns(activeSessionId)
      .then((mids) => {
        if (current) setHiddenTurns(new Set(mids));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, activeSessionId, hiddenTurnsVersion]);

  // Alt + ↑ / ↓ step through the athlete's questions, as the rail does.
  useEffect(() => {
    if (!active) return;
    const step = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      // Words being written keep the keys: Option + ↑ moves the caret on a Mac.
      // A dialog over the transcript keeps them too.
      const target = event.target;
      if (
        (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest('[role="dialog"], [role="alertdialog"]'))) ||
        ((target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) && target.value !== "")
      ) {
        return;
      }
      event.preventDefault();
      railStepRef.current(event.key === "ArrowUp" ? -1 : 1);
    };
    document.addEventListener("keydown", step);
    return () => document.removeEventListener("keydown", step);
  }, [active]);

  // Load sign-in/provider state on mount.
  useEffect(() => {
    let cancelled = false;
    if (!api) {
      setCheckingAuth(false);
      return;
    }
    void Promise.allSettled([
      api.getChatAuthStatus(),
      api.getChatSettings(),
      api.getClaudeCodeStatus()
    ])
      .then(async ([authResult, settingsResult, claudeResult]) => {
        if (cancelled) return;
        setAuthStatus(
          authResult.status === "fulfilled"
            ? authResult.value
            : { signedIn: false }
        );
        const settings =
          settingsResult.status === "fulfilled"
            ? settingsResult.value
            : DEFAULT_CHAT_SETTINGS;
        setChatSettings(settings);
        // Model lists a day old are read again in the background; only the
        // lists are taken from the answer, so nothing changed meanwhile is lost.
        // Started inside a promise so that no failure of it, synchronous or
        // not, can stop the rest of this start-up from running.
        void Promise.resolve()
          .then(() => api.refreshChatModels())
          .then((result) => {
            // Read here, never inside the updater: a throw there is a throw
            // in render, and it takes the whole screen with it.
            const modelCatalogs = result?.settings?.modelCatalogs;
            if (cancelled || !modelCatalogs) return;
            setChatSettings((current) => ({ ...current, modelCatalogs }));
          })
          .catch(() => undefined);
        if (claudeResult.status === "fulfilled") {
          setClaudeStatus(claudeResult.value);
        }
        await ensureActiveSession(settings.provider);
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false);
      });
    return () => {
      cancelled = true;
      if (persistTimeoutRef.current) {
        clearTimeout(persistTimeoutRef.current);
        persistTimeoutRef.current = null;
      }
      if (claudePollTimerRef.current) {
        clearTimeout(claudePollTimerRef.current);
        claudePollTimerRef.current = null;
      }
      if (chatHighlightTimeoutRef.current) {
        clearTimeout(chatHighlightTimeoutRef.current);
        chatHighlightTimeoutRef.current = null;
      }
    };
  }, [api]);

  useEffect(() => {
    // Held while the turn on screen runs; another conversation's turn does
    // not hold this one's saves.
    if (!api || checkingAuth || !activeSessionId) return;
    if (streaming && turnSessionId === activeSessionId) return;
    persistHistory(activeSessionId, timeline);
  }, [api, checkingAuth, streaming, turnSessionId, timeline, activeSessionId]);

  useEffect(() => {
    onActivityChange?.(streaming || exportingLatestActivity);
  }, [streaming, exportingLatestActivity, onActivityChange]);

  // The turn is over, so a reload a pull had to hold back can happen now.
  useEffect(() => {
    chatBusyRef.current = streaming || exportingLatestActivity;
    if (chatBusyRef.current) return;
    const sessionId = syncReloadPendingRef.current;
    syncReloadPendingRef.current = null;
    if (!sessionId || sessionId !== activeSessionIdRef.current) return;
    void reloadTranscript(sessionId);
    // `reloadTranscript` reads refs and setters only, so the closure this
    // captures is as good as a fresh one — the same reason the run-update
    // subscription above can hold on to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, exportingLatestActivity]);

  /**
   * Coach's settings and both accounts as the main process holds them.
   * `isCurrent` lets an effect drop an answer that lands after it was torn down.
   */
  const reloadCoachSettings = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!api) return;
      const [settings, claude, auth] = await Promise.allSettled([
        api.getChatSettings(),
        api.getClaudeCodeStatus(),
        api.getChatAuthStatus()
      ]);
      if (!isCurrent()) return;
      if (settings.status === "fulfilled") setChatSettings(settings.value);
      if (claude.status === "fulfilled") setClaudeStatus(claude.value);
      if (auth.status === "fulfilled") setAuthStatus(auth.value);
    },
    [api]
  );

  // Provider settings and accounts are edited in Settings now, under
  // Connections, so re-read them whenever Coach comes back to the front. This
  // panel stays mounted once opened; without this the provider picker would
  // still show whatever was configured the first time it was shown.
  useEffect(() => {
    if (!api || !active || checkingAuth) return;
    let cancelled = false;
    void reloadCoachSettings(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [active, api, checkingAuth, reloadCoachSettings]);

  // Ask about dead MCP sessions here rather than at launch: nothing opens an
  // OAuth window on the athlete's behalf any more, so this is the one place
  // the question gets asked, and only for the view whose tools need it.
  //
  // Keyed on `active`, not on mount: the Coach panel stays mounted once it has
  // been opened, so a mount effect would fire once per app run and "Later"
  // could never come back.
  useEffect(() => {
    if (!api || !active) return;
    let cancelled = false;

    void (async () => {
      // Let the silent reconnect settle before calling a session dead, so a
      // slow restore is not reported as a failure.
      const [statuses, servers] = await Promise.all([
        api.ensureMcpConnected().catch(() => null),
        api.listMcpServers().catch(() => [] as McpServerConfig[])
      ]);
      if (cancelled || !statuses) return;

      // authType "none" servers have nothing to authorize, so a failure there
      // is a network problem and "Authorize" would be a dead end.
      const authRequired = new Set(
        servers
          .filter((server) => server.authType !== "none")
          .map((server) => server.id)
      );
      // `authenticated` means credentials are on disk, so it is the record
      // that this server was connected at some point. Requiring it keeps the
      // prompt to sessions that broke, and stays silent about servers that
      // were registered but never connected — those are not a fault to report.
      const broken = statuses.filter(
        (status) =>
          status.enabled &&
          status.authenticated &&
          !status.connected &&
          authRequired.has(status.id)
      );

      if (broken.length > 0) {
        setMcpPrompt(broken);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [api, active]);

  // Skip: drop the stored session, and nothing else.
  //
  // That is enough to settle the question. The prompt only fires for servers
  // whose credentials are on disk, so clearing them takes this server out of
  // the set and it stops being asked about. The server stays enabled and
  // reconnectable from the MCP panel.
  const handleMcpPromptSkip = useCallback(async () => {
    if (!api || mcpPrompt.length === 0) return;
    setMcpPromptBusy(true);
    try {
      await Promise.all(
        mcpPrompt.map(async (server) => {
          try {
            await api.disconnectMcpServer(server.id);
          } catch (caught) {
            onError(
              caught instanceof Error
                ? caught.message
                : t("chat.err.mcpClear", { name: server.name })
            );
          }
        })
      );
    } finally {
      setMcpPrompt([]);
      setMcpPromptBusy(false);
    }
  }, [api, mcpPrompt, onError]);

  // Later: touch nothing. The effect above re-runs the next time Coach becomes
  // the active view, so the question comes back on its own.
  const handleMcpPromptLater = useCallback(() => {
    setMcpPrompt([]);
  }, []);

  const handleMcpPromptAuthorize = useCallback(async () => {
    if (!api || mcpPrompt.length === 0) return;
    const targets = mcpPrompt;
    setMcpPromptBusy(true);
    setMcpPrompt([]);
    try {
      for (const server of targets) {
        // Sequential on purpose: each authorization opens its own modal window
        // and they share one loopback callback port, so two at once collide.
        try {
          await api.connectMcpServer(server.id);
        } catch (caught) {
          onError(
            caught instanceof Error
              ? caught.message
              : t("chat.err.mcpConnect", { name: server.name })
          );
        }
      }
    } finally {
      setMcpPromptBusy(false);
    }
  }, [api, mcpPrompt, onError]);

  // Subscribe once to the streaming push channels.
  useEffect(() => {
    if (!api) return;
    const restoreResumedCoachPrompt = () => {
      const originals = new Map(resumedCoachPromptRef.current.map((prompt) => [prompt.promptId, prompt]));
      resumedCoachPromptRef.current = [];
      if (!originals.size) return;
      turnTimeline((prev) => {
        const next = prev.map((entry): ChatEntry =>
          entry.kind === "coachPrompt" && originals.has(entry.prompt.promptId)
            ? { ...entry, prompt: originals.get(entry.prompt.promptId)! }
            : entry
        );
        persistTurn(next);
        return next;
      });
    };
    /**
     * Whether the running turn has put a chart or a card in its timeline, read
     * off the copy last rendered (or the parked one): a card lands with its
     * tool's result, well before the turn can end. A plan event is not one —
     * the athlete's own edit lands there too — as the failure row counts it.
     * Not asked of a pipeline step, whose card is the whole of its answer and
     * whose failure its own card offers again.
     */
    const turnMadeEntries = () =>
      !turnPipelineRef.current &&
      (parkedTurnRef.current?.timeline ?? timelineRef.current)
        .slice(turnStartRef.current)
        .some((entry) => entry.kind !== "planEvent");

    const finishStreaming = (done: {
      fullText: string;
      finishReason?: string;
      usage?: ChatTokenUsage;
      model?: string;
    }) => {
      const { fullText: finalText, finishReason, usage, model } = done;
      activeRequestIdRef.current = null;
      streamedTextRef.current = "";
      setStreaming(false);
      setStreamingText("");
      setThinkingText("");
      setActiveTool(null);
      const source = sourceRef.current ?? undefined;
      const reasoningSummary = thinkingRef.current.trim() || undefined;
      thinkingRef.current = "";
      const coachPrompts = pendingCoachPromptsRef.current;
      pendingCoachPromptsRef.current = [];
      setCurrentSource(null);
      sourceRef.current = null;
      toolFailuresRef.current = new Map();
      // A turn that ends with nothing to show is told apart, from here, from
      // one still being answered on another device (`unansweredKind`).
      const endedEmpty = () => failTurn("noAnswer");
      if (finishReason === "cancelled") {
        endedEmpty();
        restoreResumedCoachPrompt();
        // A card the turn produced before Stop is on screen and has a draft
        // behind it; unsaved, it dropped out of the conversation on reload
        // while its draft stayed.
        turnTimeline((prev) => {
          if (prev.length > turnStartRef.current) { // i18n-ignore
            persistTurn(prev);
          }
          return prev;
        });
        return;
      }
      resumedCoachPromptRef.current = [];
      if (finalText || coachPrompts.length > 0) {
        turnTimeline((prev) => {
          const closing: ChatEntry[] = [];
          if (source?.mcpError) {
            closing.push({ kind: "toolNotice", message: source.mcpError });
          }
          if (finalText) {
            closing.push({
              kind: "message",
              role: "assistant",
              content: finalText,
              source,
              reasoningSummary,
              // Stored on the entry, not held in a ref beside the timeline: the
              // footer has to survive the reload that `persistHistory` below is
              // preparing for, and a cost the athlete can only see until they
              // switch conversations is not one they can act on.
              ...(usage ? { usage } : {}),
              ...(model ? { model } : {}),
              at: Date.now()
            });
          }
          let next = settleTurnEntries(prev, turnStartRef.current, closing);
          for (const prompt of coachPrompts) {
            next = upsertCoachPromptEntry(next, prompt);
          }
          markSettled(prev, next);
          persistTurn(next);
          return next;
        });
      } else if (turnMadeEntries()) {
        // A turn can end on its charts or cards without a word — Claude Code
        // has reported success with nothing written right after revising a
        // plan. Left as it was, the timeline's own save kept the cards with
        // nothing under them, and the failure row hid behind a card, so the
        // turn read as answered. It ends as a cut-off turn does.
        turnTimeline((prev) => {
          const next = settleTurnEntries(
            prev,
            turnStartRef.current,
            source?.mcpError ? [{ kind: "toolNotice", message: source.mcpError }] : []
          );
          next.push({ kind: "toolNotice", message: noWordsNotice() });
          markSettled(prev, next);
          persistTurn(next);
          return next;
        });
        failTurn(null);
      } else {
        endedEmpty();
      }
    };

    const unsubscribers = [
      api.onChatStreamStart((payload) => {
        if (payload.requestId === liveAnalysisRef.current?.runId) {
          setLiveAnalysis((current) =>
            current?.runId === payload.requestId ? { ...current, text: "" } : current
          );
          return;
        }
        if (payload.requestId !== activeRequestIdRef.current) return;
        streamedTextRef.current = "";
        setStreamingText("");
        setThinkingText("");
        thinkingRef.current = "";
        setActiveTool(null);
        pendingCoachPromptsRef.current = [];
      }),
      api.onChatStreamToken((payload) => {
        // A run's tokens must never touch the athlete's own streaming state:
        // that state gets persisted as their turn when the stream ends, and the
        // runner has already written the same text from the main process.
        if (payload.requestId === liveAnalysisRef.current?.runId) {
          setLiveAnalysis((current) =>
            current?.runId === payload.requestId
              ? { ...current, text: current.text + payload.delta }
              : current
          );
          return;
        }
        if (payload.requestId !== activeRequestIdRef.current) return;
        setActiveTool(null);
        advanceStep(payload.requestId, { kind: "text", delta: payload.delta });
        streamedTextRef.current += payload.delta;
        setStreamingText((prev) => prev + payload.delta);
      }),
      api.onChatStreamInfo((payload) => {
        // Cards (plan drafts, charts) belong to whoever asked for them; an
        // analysis's transcript is reloaded from disk when its run ends.
        if (payload.requestId === liveAnalysisRef.current?.runId) return;
        if (payload.requestId !== activeRequestIdRef.current) return;
        if (payload.kind === "context" && payload.snapshotIncluded) {
          advanceStep(payload.requestId, { kind: "snapshot" });
        } else if (payload.kind === "thinking") {
          advanceStep(payload.requestId, { kind: "thinking", delta: payload.delta });
        } else if (payload.kind === "mcp" && payload.status === "call") {
          advanceStep(payload.requestId, { kind: "call", tool: payload.tool });
        } else if (payload.kind === "planDraft" || payload.kind === "planOutline") {
          advanceStep(payload.requestId, { kind: "passed" });
        }
        if (payload.kind === "context") {
          toolFailuresRef.current = new Map();
          sourceRef.current = {
            snapshotIncluded: payload.snapshotIncluded,
            mcpEnabled: payload.mcpEnabled,
            mcpUsed: false,
            mcpTools: []
          };
          setCurrentSource(sourceRef.current);
        } else if (payload.kind === "planDraft") {
          turnTimeline((prev) => upsertPlanDraftEntry(prev, payload.draft));
        } else if (payload.kind === "planEvent") {
          turnTimeline((prev) => [...prev, { kind: "planEvent", event: payload.event }]);
        } else if (payload.kind === "planBrief") {
          const brief = payload.brief;
          setPlanBriefs((current) => ({ ...current, [brief.artifactId]: brief }));
          // Filling in a brief already on screen changes its card, not the timeline.
          turnTimeline((prev) =>
            prev.some((entry) => entry.kind === "planBrief" && entry.artifactId === brief.artifactId)
              ? prev
              : [...prev, { kind: "planBrief", artifactId: brief.artifactId }]
          );
        } else if (payload.kind === "planOutline") {
          const brief = payload.brief;
          const outlineVersion = brief.outline?.version;
          setPlanBriefs((current) => ({ ...current, [brief.artifactId]: brief }));
          if (outlineVersion !== undefined) {
            // A turn whose outline is accepted twice rewrites its version, not its anchor.
            turnTimeline((prev) =>
              prev.some(
                (entry) =>
                  entry.kind === "planOutline" &&
                  entry.artifactId === brief.artifactId &&
                  entry.outlineVersion === outlineVersion
              )
                ? prev
                : [...prev, { kind: "planOutline", artifactId: brief.artifactId, outlineVersion }]
            );
          }
        } else if (payload.kind === "scheduleChange") {
          const changeSet = payload.changeSet;
          setScheduleChanges((current) => ({ ...current, [changeSet.changeSetId]: changeSet }));
          turnTimeline((prev) =>
            prev.some((entry) => entry.kind === "scheduleChange" && entry.changeSetId === changeSet.changeSetId)
              ? prev
              : [...prev, { kind: "scheduleChange", changeSetId: changeSet.changeSetId }]
          );
        } else if (payload.kind === "activityVisual") {
          if (chatSettings.visualizationsEnabled) {
            turnTimeline((prev) => upsertActivityVisualEntry(prev, payload.preview));
          }
        } else if (payload.kind === "fitnessTrend") {
          if (chatSettings.visualizationsEnabled) {
            turnTimeline((prev) => upsertFitnessTrendEntry(prev, payload.preview));
          }
        } else if (payload.kind === "hrZoneSummary") {
          if (chatSettings.visualizationsEnabled) {
            turnTimeline((prev) => upsertHrZoneEntry(prev, payload.preview));
          }
        } else if (payload.kind === "coachPrompt") {
          pendingCoachPromptsRef.current = [
            ...pendingCoachPromptsRef.current.filter(
              (prompt) => prompt.promptId !== payload.prompt.promptId
            ),
            payload.prompt
          ];
        } else if (payload.kind === "thinking") {
          thinkingRef.current += payload.delta;
          setThinkingText(thinkingRef.current);
        } else if (payload.kind === "mcp") {
          setActiveTool(payload.status === "call" ? payload.tool ?? null : null);
          const base: SourceInfo = sourceRef.current ?? {
            snapshotIncluded: false,
            mcpEnabled: true,
            mcpUsed: false,
            mcpTools: []
          };
          toolFailuresRef.current = nextChatToolFailures(toolFailuresRef.current, payload);
          sourceRef.current = {
            ...base,
            mcpUsed: true,
            mcpTools: payload.tool
              ? [...base.mcpTools, payload.tool]
              : base.mcpTools,
            mcpError: chatToolFailureNotice(toolFailuresRef.current)
          };
          setCurrentSource(sourceRef.current);
        }
      }),
      api.onChatStreamDone((payload) => {
        if (payload.requestId !== activeRequestIdRef.current) return;
        finishStreaming(payload);
        // A turn is the only thing that reveals Claude Code's default model, and
        // the main process saves it behind this window's back.
        if (
          chatSettings.provider === "claude-code" &&
          !chatSettings.claudeCode.defaultModel
        ) {
          void api
            .getChatSettings()
            .then(setChatSettings)
            .catch(() => undefined);
        }
      }),
      api.onChatStreamError((payload) => {
        if (payload.requestId !== activeRequestIdRef.current) return;
        activeRequestIdRef.current = null;
        // What the turn already put in front of the athlete, taken before the
        // resets below clear it.
        const partialText = streamedTextRef.current.trim();
        streamedTextRef.current = "";
        const coachPrompts = pendingCoachPromptsRef.current;
        pendingCoachPromptsRef.current = [];
        const source = sourceRef.current ?? undefined;
        const reasoningSummary = thinkingRef.current.trim() || undefined;
        setStreaming(false);
        setStreamingText("");
        setThinkingText("");
        thinkingRef.current = "";
        setActiveTool(null);
        setCurrentSource(null);
        sourceRef.current = null;
        toolFailuresRef.current = new Map();
        // A chart or a card on screen is output too: without it here, a turn
        // that broke after its cards kept them with no word of the failure.
        if (partialText || coachPrompts.length > 0 || turnMadeEntries()) {
          // A failure that lands after the answer is not a failed answer. This
          // used to throw the whole turn away: the streamed text, the question
          // card the coach had just asked, and — through the restore below —
          // the athlete's choice on the previous card, which went back to
          // unanswered. It was persisted that way, so the answer the athlete
          // had watched arrive in full was gone for good, and the reset card
          // read as the coach asking its next question. Claude Code's turn
          // cap is reached exactly there, on the round after a question.
          //
          // So what was produced is kept, the card the athlete answered stays
          // answered because the coach acted on it, and a notice under the
          // answer says it was cut short — the banner alone is gone by the
          // next reload, and the athlete should not take a truncated answer
          // for a finished one.
          resumedCoachPromptRef.current = [];
          turnTimeline((prev) => {
            let next = settleTurnEntries(
              prev,
              turnStartRef.current,
              partialText
                ? [
                    {
                      kind: "message",
                      role: "assistant",
                      content: partialText,
                      source,
                      reasoningSummary,
                      ...(payload.usage ? { usage: payload.usage } : {}),
                      ...(payload.model ? { model: payload.model } : {}),
                      at: Date.now()
                    }
                  ]
                : []
            );
            for (const prompt of coachPrompts) {
              next = upsertCoachPromptEntry(next, prompt);
            }
            next.push({
              kind: "toolNotice",
              message: stoppedEarlyNotice(payload.message)
            });
            markSettled(prev, next);
            persistTurn(next);
            return next;
          });
          // The notice under the answer says it, but only to someone reading there.
          failTurn(null);
        } else if (resumedCoachPromptRef.current.length > 0 || turnPipelineRef.current) {
          // Nothing reached the athlete, so the turn is simply undone: the
          // card goes back to waiting for an answer they can give again, and
          // a pipeline step's own card offers it again.
          restoreResumedCoachPrompt();
          onError(screenSentence(payload.message));
        } else {
          // The question stays, and the row under it says what happened and
          // offers it again (`TurnFailureRow`); a banner went with the next
          // click and left the question with nothing under it.
          failTurn(classifyTurnFailure(payload.message, payload.authError === true), screenSentence(payload.message));
        }
        if (payload.authError) {
          setAuthStatus({ signedIn: false });
        }
        if (chatSettings.provider === "claude-code") {
          void api
            .getClaudeCodeStatus()
            .then(setClaudeStatus)
            .catch(() => undefined);
        }
      })
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [
    api,
    chatSettings.provider,
    chatSettings.claudeCode.defaultModel,
    chatSettings.visualizationsEnabled,
    onError
  ]);

  /*
   * Whether the transcript is read at its end, and so held there as it grows.
   * Cards grow after they mount — a plan's figures and weeks arrive with its
   * document, a brief with its row — so a conversation opened at its end used
   * to settle with the last card cut off under the composer. The thread's size
   * is watched instead of the state that grows it: streamed words, a live
   * analysis and a late document all move it the same way. Scrolling up to
   * read lets go, so a streaming answer no longer drags the athlete down.
   */
  const stickToEndRef = useRef(true);
  /* Only a move up from where the view was last put lets go. A scroll event
     can land after the thread has grown under it — a card's document arriving
     between the jump to the end and the event — and read as "not at the end"
     though nobody moved. */
  const lastScrollTopRef = useRef(0);
  const threadObserverRef = useRef<ResizeObserver | null>(null);
  const observeThread = useCallback((thread: HTMLDivElement | null) => {
    threadObserverRef.current?.disconnect();
    threadObserverRef.current = null;
    if (!thread || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const transcript = scrollRef.current;
      if (transcript && stickToEndRef.current) {
        transcript.scrollTo({ top: transcript.scrollHeight });
        lastScrollTopRef.current = transcript.scrollTop;
      }
    });
    observer.observe(thread);
    // The transcript itself, too: the composer growing or a panel opening
    // beside it changes how much of the thread shows without resizing it.
    if (thread.parentElement) observer.observe(thread.parentElement);
    threadObserverRef.current = observer;
  }, []);
  /** Which question's turn is at the top of the transcript, for the rail's mark. */
  const railFrameRef = useRef(0);
  const readRailPosition = (transcript: HTMLDivElement) => {
    cancelAnimationFrame(railFrameRef.current);
    railFrameRef.current = requestAnimationFrame(() => {
      if (railJumpRef.current !== null) return;
      const frame = transcript.getBoundingClientRect();
      const atEnd = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 4;
      setRailActive(
        questionAtScroll(
          railQuestionsRef.current,
          (index) =>
            transcript
              .querySelector<HTMLElement>(`[data-chat-entry-index="${index}"]`)
              ?.getBoundingClientRect().top,
          frame.top + 80,
          atEnd ? frame.bottom : undefined
        )
      );
    });
  };
  const handleTranscriptScroll = (event: { currentTarget: HTMLDivElement }) => {
    const transcript = event.currentTarget;
    readRailPosition(transcript);
    if (entryJumpRef.current) entryJumpRef.current.moved = true;
    if (transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 40) {
      // A jump's first steps up are still near the end; they are not a return to it.
      if (!entryJumpRef.current) stickToEndRef.current = true;
    } else if (transcript.scrollTop < lastScrollTopRef.current) {
      stickToEndRef.current = false;
    }
    lastScrollTopRef.current = transcript.scrollTop;
  };

  // The rail's mark follows whatever moved the transcript.
  useEffect(() => {
    if (scrollRef.current) readRailPosition(scrollRef.current);
  }, [timeline, renderFrom]);
  useEffect(() => () => cancelAnimationFrame(railFrameRef.current), []);

  // A new entry, or another conversation, is read from its end.
  useEffect(() => {
    if (keepScrollRef.current) {
      keepScrollRef.current = false;
      return;
    }
    const transcript = scrollRef.current;
    stickToEndRef.current = true;
    if (!transcript) return;
    transcript.scrollTo({ top: transcript.scrollHeight });
    lastScrollTopRef.current = transcript.scrollTop;
  }, [timeline]);

  const handleSignIn = async () => {
    if (!api) return;
    setSigningIn(true);
    onError(null);
    try {
      const status = await api.loginChat();
      setAuthStatus(status);
      if (chatSettings.provider === "chatgpt") {
        await ensureActiveSession("chatgpt");
      }
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.chatgptSignIn")));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (!api) return;
    if (activeRequestIdRef.current) {
      void api.cancelChat(activeRequestIdRef.current);
      activeRequestIdRef.current = null;
      setStreaming(false);
      setStreamingText("");
    }
    const status = await api.logoutChat();
    setAuthStatus(status);
  };

  const refreshClaudeCodeStatus = async () => {
    if (!api || checkingClaude) return null;
    setCheckingClaude(true);
    onError(null);
    try {
      const status = await api.getClaudeCodeStatus();
      setClaudeStatus(status);
      return status;
    } catch (caught) {
      onError(
        remoteErrorMessage(caught, t("chat.err.claudeDetect"))
      );
      return null;
    } finally {
      setCheckingClaude(false);
    }
  };

  const pollClaudeCodeStatus = (attempt = 0) => {
    if (!api || attempt >= 40) return;
    if (claudePollTimerRef.current) {
      clearTimeout(claudePollTimerRef.current);
    }
    claudePollTimerRef.current = setTimeout(() => {
      void api
        .getClaudeCodeStatus()
        .then((status) => {
          setClaudeStatus(status);
          if (status.state === "connecting" || status.state === "sign-in-required") {
            pollClaudeCodeStatus(attempt + 1);
          }
        })
        .catch(() => pollClaudeCodeStatus(attempt + 1));
    }, 1500);
  };

  const handleClaudeSignedIn = (status: ClaudeCodeStatus) => {
    setClaudeStatus(status);
    if (status.state === "connecting" || status.state === "sign-in-required") {
      pollClaudeCodeStatus();
    }
  };

  /**
   * Whether the open conversation holds nothing and nothing hangs off it: no
   * entry, and no analysis attached. Such a conversation is a blank page, not
   * a record — New chat reuses it, and leaving it lets it go, so the list
   * stops collecting rows called "New chat" with nothing in them.
   */
  const openConversationIsBlank = () =>
    Boolean(
      activeSessionId &&
        timeline.length === 0 &&
        !liveAnalysis &&
        !sessionAttention.get(activeSessionId)?.attached &&
        (sessions.find((session) => session.id === activeSessionId)?.messageCount ?? 0) === 0 &&
        // A question being written is not blank: it is kept as a draft (UAT).
        !composerDraftRef.current.trim() &&
        !pendingRefs.length &&
        !pendingScheduleRefs.length
    );
  const letGoOfBlankConversation = async () => {
    if (!api || !activeSessionId || !openConversationIsBlank()) return;
    const blankId = activeSessionId;
    try {
      await api.deleteChatSession(blankId);
      clearComposerDraft(blankId);
      setSessions((current) => current.filter((session) => session.id !== blankId));
    } catch {
      // Keeping an empty row is harmless; failing to leave it would not be.
    }
  };

  const handleNewChat = async () => {
    if (!api || exportingLatestActivity) return;
    onError(null);
    if (openConversationIsBlank()) {
      requestAnimationFrame(() => composerRef.current?.focus());
      return;
    }
    parkTurnIfLeaving();
    try {
      // The conversation being left may still owe its row a save; see loadSession.
      await flushPendingSave();
      const created = await api.createChatSession(chatSettings.provider);
      setSessions((current) => [created, ...current]);
      setActiveSessionId(created.id);
      persistedBaseRef.current = 0;
      setTimeline([]);
      resetEphemeralChatState(created.id);
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.newChat")));
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    // Open while Coach answers elsewhere (UAT): the turn carries on in its own
    // conversation. Only an activity export holds the list.
    if (!api || exportingLatestActivity || sessionId === activeSessionId) {
      return;
    }
    onError(null);
    await letGoOfBlankConversation();
    await loadSession(sessionId);
  };

  const handleTogglePinSession = async (sessionId: string, pinned: boolean) => {
    if (!api) return;
    onError(null);
    try {
      const summary = await api.setChatSessionPinned(sessionId, pinned);
      if (!summary) return;
      setSessions((current) =>
        current.map((session) =>
          session.id === summary.id ? summary : session
        )
      );
    } catch (caught) {
      onError(
        caught instanceof Error
          ? caught.message
          : pinned
            ? t("chat.err.pin")
            : t("chat.err.unpin")
      );
    }
  };

  const handleRenameSession = async (sessionId: string, title: string) => {
    if (!api) return;
    onError(null);
    try {
      const summary = await api.renameChatSession(sessionId, title);
      if (!summary) return;
      setSessions((current) =>
        current.map((session) =>
          session.id === summary.id ? summary : session
        )
      );
    } catch (caught) {
      onError(
        remoteErrorMessage(caught, t("chat.err.rename"))
      );
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!api || exportingLatestActivity) return;
    if (streaming && sessionId === turnSessionIdRef.current) {
      onMessage?.(t("chat.err.deleteBusy"));
      return;
    }
    onError(null);
    try {
      await api.deleteChatSession(sessionId);
      clearComposerDraft(sessionId);
      const listed = await refreshSessions();
      if (sessionId === activeSessionId) {
        if (listed.length > 0) {
          await loadSession(listed[0].id);
        } else {
          const created = await api.createChatSession(chatSettings.provider);
          setSessions([created]);
          setActiveSessionId(created.id);
          persistedBaseRef.current = 0;
          setTimeline([]);
          resetEphemeralChatState(created.id);
        }
      }
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.delete")));
    }
  };

  const handleProviderChange = async (provider: ChatProvider) => {
    if (!api || provider === chatSettings.provider) return;
    const nextSettings: ChatSettings = { ...chatSettings, provider };
    setChatSettings(nextSettings);
    onError(null);
    try {
      const saved = await api.saveChatSettings(nextSettings);
      setChatSettings(saved);
      // Coach's default AI changes which provider a new conversation starts
      // with; the one open keeps its own (Q1).
      if (!activeSessionIdRef.current) await ensureActiveSession(provider);
      if (provider === "claude-code") {
        const status = await api.getClaudeCodeStatus();
        setClaudeStatus(status);
      }
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.provider")));
    }
  };

  const handleEffortChange = async (effort: string) => {
    if (!api || !supportsReasoningEffort(chatSettings.provider)) return;
    const nextSettings = settingsWithRuntime(chatSettings, { ...runtimeFromSettings(chatSettings), effort });

    setChatSettings(nextSettings);
    setSavingSettings(true);
    onError(null);
    try {
      setChatSettings(await api.saveChatSettings(nextSettings));
    } catch (caught) {
      onError(
        remoteErrorMessage(caught, t("chat.err.effort"))
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModelChange = async (model: string) => {
    if (!api || chatSettings.provider === "local") return;
    const normalizedModel = model.trim() || undefined;
    const nextSettings: ChatSettings =
      chatSettings.provider === "claude-api"
        ? {
            ...chatSettings,
            anthropic: {
              ...chatSettings.anthropic,
              model: model.trim() || chatSettings.anthropic.model
            }
          }
        : chatSettings.provider === "claude-code"
          ? {
              ...chatSettings,
              claudeCode: {
                ...chatSettings.claudeCode,
                model: normalizedModel
              }
            }
          : chatSettings.provider === "openrouter"
            ? {
                ...chatSettings,
                openRouter: {
                  ...chatSettings.openRouter,
                  model: normalizedModel ?? "openrouter/auto"
                }
              }
            : {
                ...chatSettings,
                chatgpt: {
                  ...chatSettings.chatgpt,
                  model: normalizedModel
                }
              };

    setChatSettings(nextSettings);
    setSavingSettings(true);
    onError(null);
    try {
      const saved = await api.saveChatSettings(nextSettings);
      setChatSettings(saved);
    } catch (caught) {
      onError(
        remoteErrorMessage(caught, t("chat.err.model"))
      );
    } finally {
      setSavingSettings(false);
    }
  };

  /**
   * Coach settings' Save. Unlike the quick toggles elsewhere, it is written
   * before it is shown, and a failure goes back to the dialog to say so: the
   * athlete pressed Save and is owed an answer.
   */
  const saveChatSettingsPatch = async (patch: Partial<ChatSettings>) => {
    if (!api) throw new Error(t("chat.err.settings"));
    try {
      setChatSettings(await api.saveChatSettings({ ...chatSettings, ...patch }));
    } catch (caught) {
      throw new Error(remoteErrorMessage(caught, t("chat.err.settings")));
    }
  };

  const handleUpdateChatSettings = async (patch: Partial<ChatSettings>) => {
    const nextSettings = { ...chatSettings, ...patch };
    setChatSettings(nextSettings);
    if (!api) return;
    try {
      const saved = await api.saveChatSettings(nextSettings);
      setChatSettings(saved);
    } catch {
      // keep local state even if persistence fails
    }
  };

  // First run on the local provider with no model chosen: pick one silently so
  // Coach is usable without a trip to Settings. The AI Model Providers dialog runs the
  // same routine from its Detect button — a failure here stays quiet, because
  // nothing the athlete did caused it.
  useEffect(() => {
    if (
      !api ||
      checkingAuth ||
      chatSettings.provider !== "local" ||
      chatSettings.local.model.trim() ||
      autoDetectLocalRef.current
    ) {
      return;
    }
    autoDetectLocalRef.current = true;
    void detectAndAdoptLocalServer(api, chatSettings, "")
      .then((result) => {
        if (result.settings) setChatSettings(result.settings);
      })
      .catch(() => undefined);
  }, [api, checkingAuth, chatSettings, chatSettings.provider, chatSettings.local.model]);

  /**
   * Rolls the conversation's summary forward when the window says it is time,
   * ahead of the athlete's own turn.
   *
   * Best-effort in every direction. No session yet (the very first turn), no
   * bridge, or a summariser that declined all answer the same way: send the
   * conversation whole. The one thing this must never do is fail the turn the
   * athlete is waiting on — a trimmed context is an optimisation, and an
   * optimisation that eats messages is a bug with a good excuse.
   */
  const compactBeforeSend = async (
    sessionId: string | null,
    entries: PersistedChatEntry[]
  ): Promise<ChatContextCompaction | null> => {
    if (!api || !sessionId) return null;
    compactingRef.current = true;
    setCompacting(true);
    try {
      return await api.compactChatContext(sessionId, entries);
    } catch {
      return null;
    } finally {
      compactingRef.current = false;
      setCompacting(false);
    }
  };

  /**
   * "Compact context" from the conversation menu: roll now rather than waiting
   * for the window to fill. Runs on the athlete's request, so it works even
   * with the automatic pass switched off in settings.
   *
   * The transcript on screen and on disk is untouched either way — this only
   * ever changes what the next turn sends.
   */
  const handleCompactSession = async (sessionId: string) => {
    if (!api || compactingSessionId) return;
    setCompactingSessionId(sessionId);
    try {
      const result = await api.compactChatContext(
        sessionId,
        // The open conversation's live timeline may hold turns the debounced
        // save has not written yet; any other one is only on disk.
        sessionId === activeSessionIdRef.current
          ? coachEntries(timeline)
          : undefined,
        { force: true }
      );
      // All three outcomes go to the one toast stack, including the two that
      // are not failures. Compaction changes nothing on screen, so every
      // outcome is equally invisible and needs saying — and a second surface
      // just for the benign ones would leave an athlete watching two places
      // for one answer.
      if (result.failed) {
        showToast(
          result.failureReason
            ? t("chat.compact.failedReason", { reason: result.failureReason })
            : t("chat.compact.failed"),
          "error"
        );
      } else if (!result.rolled) {
        showToast(
          t("chat.compact.short"),
          "warning"
        );
      } else {
        showToast(
          plural("chat.compact.done", result.tailLength)
        );
      }
    } catch (caught) {
      showToast(
        remoteErrorMessage(caught, t("chat.compact.error")),
        "error"
      );
    } finally {
      setCompactingSessionId(null);
    }
  };

  /**
   * Dev builds only: "Show context history".
   *
   * Reads what the next turn in this conversation would send. The main process
   * plans without rolling, so opening this changes nothing and costs nothing —
   * which is the only way a debug view of the context can be trusted to be
   * showing the context it would have had anyway.
   */
  const handleShowSessionContext = async (sessionId: string) => {
    if (!api) return;
    const title =
      sessions.find((session) => session.id === sessionId)?.title ??
      t("chat.thisConversation");
    setContextInspection({ sessionId, title, result: null, error: null });
    try {
      const result = await api.inspectChatContext(
        sessionId,
        // Same reasoning as the compact action: the open conversation may hold
        // turns the debounced save has not written yet.
        sessionId === activeSessionIdRef.current
          ? coachEntries(timeline)
          : undefined
      );
      setContextInspection((current) =>
        current?.sessionId === sessionId ? { ...current, result } : current
      );
    } catch (caught) {
      const message =
        remoteErrorMessage(caught, t("chat.err.context"));
      setContextInspection((current) =>
        current?.sessionId === sessionId ? { ...current, error: message } : current
      );
    }
  };

  /**
   * The transcript as Coach may read it, in the form the main process counts:
   * every turn the athlete hid put out of sight, positions kept
   * (`maskHiddenTurns`). The turn being asked, named by `asking`, is never
   * hidden — a question is asked to be read. `hiddenSet` is the set read for
   * a send; anything else takes the one on screen.
   */
  const coachEntries = (
    entries: ChatEntry[],
    asking?: string,
    hiddenSet: ReadonlySet<string> = hiddenTurns
  ): PersistedChatEntry[] => {
    const hidden = asking && hiddenSet.has(asking) ? new Set([...hiddenSet].filter((mid) => mid !== asking)) : hiddenSet;
    return toPersistedEntries(
      maskHiddenTurns(entries, hidden, (): ChatEntry => ({ kind: "opaque", raw: { ...HIDDEN_TURN_PLACEHOLDER.raw } }))
    );
  };

  /**
   * Whether the AI this conversation answers with (P2.0) can be asked, which
   * may not be Coach's: a key missing for Coach's provider must not block a
   * conversation that uses another, and one missing for the conversation's
   * must. Says why when it cannot.
   */
  const providerReady = (): boolean => {
    const turnProvider = effectiveRuntime.provider;
    if (turnProvider === "openrouter" && !chatSettings.openRouter.hasApiKey) {
      onError(t("chat.err.openrouterKey"));
      return false;
    }
    if (turnProvider === "local" && !localModelConfigured) {
      onError(t("chat.err.localModel"));
      return false;
    }
    if (turnProvider === "claude-api" && !chatSettings.anthropic.hasApiKey) {
      onError(t("chat.err.anthropicKey"));
      return false;
    }
    return true;
  };

  /**
   * Whether a turn can start now. One turn at a time (UAT review): the view
   * holds one turn's state, so a second conversation cannot answer while
   * another does, and is told so.
   */
  const turnCanStart = (): boolean => {
    if (!api || exportingLatestActivity) return false;
    if (streaming) {
      if (turnSessionIdRef.current !== activeSessionIdRef.current) onMessage?.(answeringElsewhere);
      return false;
    }
    return true;
  };

  const sendMessage = async (
    trimmed: string,
    answeredPrompt?: { promptId: string; choiceId?: string },
    /** What the question is about, when a chip says so rather than the composer. */
    aboutRefs?: PlanRef[],
    /** A step of the plan pipeline (P2.2): the words shown, the step's turn sent. */
    pipeline?: ChatPipelineStep
  ): Promise<boolean> => {
    if (!trimmed || !turnCanStart()) return false;
    if (isLatestActivityFileRequest(trimmed)) {
      await handleLatestActivityFileRequest(trimmed);
      return true;
    }
    if (!providerReady()) return false;
    let answeredPromptIndex = pipeline
      ? -1
      : answeredPrompt
      ? timeline.findIndex(
          (entry) =>
            entry.kind === "coachPrompt" &&
            entry.prompt.promptId === answeredPrompt.promptId &&
            entry.prompt.answeredAt === undefined
        )
      : -1;
    // Words typed while a card of several questions waits answer none of them
    // in particular: they go as a message, and the card closes with what was
    // picked on it, the rest skipped.
    let closing = new Set<string>();
    if (answeredPromptIndex < 0 && !pipeline) {
      const waiting = lastWaitingQuestions(timeline);
      if (waiting.length > 1) closing = new Set(questionsAt(timeline, waiting).map((prompt) => prompt.promptId));
      else if (waiting.length === 1) answeredPromptIndex = waiting[0]!;
    }
    const promptEntry =
      answeredPromptIndex >= 0 ? timeline[answeredPromptIndex] : undefined;
    const originalPrompt =
      promptEntry?.kind === "coachPrompt" ? promptEntry.prompt : null;
    const answeredTimeline = closing.size
      ? answerQuestions(timeline, closing, questionPicks, Date.now())
      : timeline.map((entry, index): ChatEntry =>
          index === answeredPromptIndex && entry.kind === "coachPrompt"
            ? {
                ...entry,
                prompt: {
                  ...entry.prompt,
                  answer: trimmed,
                  answeredAt: Date.now(),
                  selectedChoiceId:
                    answeredPrompt?.promptId === entry.prompt.promptId
                      ? answeredPrompt.choiceId
                      : undefined
                }
              }
            : entry
        );
    const refs = originalPrompt ? [] : aboutRefs ?? pendingRefs;
    // A step and an answer to Coach's question are not about the calendar chips.
    const scheduleRefs = originalPrompt || aboutRefs || pipeline ? [] : pendingScheduleRefs;
    const nextEntries: ChatEntry[] = originalPrompt
      ? answeredTimeline
      : [
          ...answeredTimeline,
          ...(refs.length ? [{ kind: "planRefs" as const, refs }] : []),
          ...(scheduleRefs.length
            ? [{ kind: "scheduleRefs" as const, refs: scheduleRefs.map(({ detail: _detail, sport: _sport, ...ref }) => ref) }]
            : []),
          { kind: "message", role: "user", content: trimmed, at: Date.now() }
        ];
    if (refs.length && !aboutRefs) setPendingRefs([]);
    if (scheduleRefs.length) setPendingScheduleRefs([]);
    await startTurn(nextEntries, { previous: timeline, originalPrompts: originalPrompt ? [originalPrompt] : [], pipeline });
    return true;
  };

  /**
   * Sends a turn whose question is already in `nextEntries` — one just
   * written by `sendMessage`, or the last question asked again by a retry,
   * which is in the row already (`persist: false`).
   */
  const startTurn = async (
    nextEntries: ChatEntry[],
    {
      previous,
      originalPrompts = [],
      pipeline,
      persist = true
    }: {
      /** The timeline before this turn, put back when a step is refused. */
      previous: ChatEntry[];
      /** The questions this turn answers, as they were before: put back if it never answers. */
      originalPrompts?: CoachInputPrompt[];
      pipeline?: ChatPipelineStep;
      persist?: boolean;
    }
  ): Promise<void> => {
    if (!api) return;
    setTurnFailure(null);
    const requestId = crypto.randomUUID();
    // The turn's conversation, held from here: the athlete may open another
    // while it is prepared, and everything below belongs to this one.
    const sessionId = activeSessionIdRef.current;

    activeRequestIdRef.current = requestId;
    turnSessionIdRef.current = sessionId;
    setTurnSessionId(sessionId);
    setStepRun({ requestId, step: pipeline?.step ?? "turn", notes: EMPTY_NOTES, attempts: 0 });
    turnStartRef.current = nextEntries.length;
    turnQuestionRef.current = lastTurnQuestion(nextEntries);
    turnPipelineRef.current = Boolean(pipeline);
    resumedCoachPromptRef.current = originalPrompts;
    sourceRef.current = null;
    toolFailuresRef.current = new Map();
    setCurrentSource(null);
    setTimeline(nextEntries);
    // Keep the unanswered card durable until the resumed turn completes. If
    // the app closes mid-request, reloading the session can safely offer it
    // again instead of leaving an answered-but-incomplete invisible entry.
    if (!originalPrompts.length && persist) {
      persistHistory(sessionId, nextEntries, true);
    }
    setStreaming(true);
    setStreamingText("");
    onError(null);

    // The entries the main process counts are the persisted ones, so the wire
    // transcript is built from that array rather than from the timeline: a
    // `tailStart` measured in one and sliced from the other would cut the
    // conversation at a boundary that does not exist in it.
    const asked = turnRanges(nextEntries).at(-1);
    // The hidden turns read now, not from state: the set on screen is read
    // when a conversation opens and may not have landed, or may still be the
    // last conversation's. Answering a card in a hidden last turn asks that
    // turn, so it is read like any question asked.
    const hidden =
      sessionId === null
        ? hiddenTurns
        : await api
            .getHiddenChatTurns(sessionId)
            .then((mids): ReadonlySet<string> => new Set(mids))
            .catch(() => hiddenTurns);
    if (activeRequestIdRef.current !== requestId) return;
    const persisted = coachEntries(nextEntries, asked ? nextEntries[asked.question]?.mid : undefined, hidden);
    // A pipeline step carries only its recent messages (P2.4), so compacting
    // before it would pay a summariser call for a summary it never sends.
    const context = pipeline
      ? null
      : await compactBeforeSend(sessionId, persisted);
    // Stop landed while the summariser was running. Nothing has reached a
    // provider, and the athlete's turn is already in the transcript.
    if (activeRequestIdRef.current !== requestId) return;
    // Every version the conversation's cards belong to, read now rather than
    // from state: the list on screen may still be on its way, and the index is
    // what tells the coach which draft_id is the newest.
    const creationIds = persisted.flatMap((entry) =>
      entry.kind === "planDraft" && !entry.draft.removedAt ? [entry.draft.draftId] : []
    );
    const versions = creationIds.length
      ? await api.getPlanArtifacts(creationIds).catch(() => artifactVersions)
      : [];
    const briefIds = [
      ...new Set(persisted.flatMap((entry) => (entry.kind === "planBrief" ? [entry.artifactId] : [])))
    ];
    const briefs = briefIds.length ? await api.getPlanBriefs(briefIds).catch(() => []) : [];
    // Read now, not from state: a line applied on the other machine is what the coach should hear (P3.3).
    const changeSetIds = scheduleChangeIds(persisted);
    const changeSets = changeSetIds.length ? await api.getScheduleChanges(changeSetIds).catch(() => []) : [];
    if (activeRequestIdRef.current !== requestId) return;
    const wireMessages = [
      ...(context?.summary ? [summaryContextMessage(context.summary)] : []),
      // The condensed layer, as the main process built it: it holds the digests.
      ...(context?.middle ?? []),
      ...toWireMessages(persisted.slice(context?.tailStart ?? 0))
    ];
    // Sent beside the wire, not in it: in front of the latest question it
    // changed the question before it on every turn, and the whole conversation
    // went into the provider's cache again.
    const creations = creationIndex(
      persisted,
      Array.isArray(versions) ? versions : [],
      Array.isArray(briefs) ? briefs : [],
      Array.isArray(changeSets) ? changeSets : []
    );
    try {
      await api.sendChat(requestId, wireMessages, unitSystem, sessionId ?? undefined, pipeline, creations ?? undefined);
    } catch (caught) {
      activeRequestIdRef.current = null;
      setStreaming(false);
      // Written through the turn's own copy (`turnTimeline`), never the
      // screen's: the athlete may be reading another conversation by now.
      if (originalPrompts.length) {
        resumedCoachPromptRef.current = [];
        const originals = new Map(originalPrompts.map((prompt) => [prompt.promptId, prompt]));
        const restoredEntries = previous.map((entry): ChatEntry =>
          entry.kind === "coachPrompt" && originals.has(entry.prompt.promptId)
            ? { ...entry, prompt: originals.get(entry.prompt.promptId)! }
            : entry
        );
        turnTimeline(() => restoredEntries);
        persistTurn(restoredEntries);
      } else if (pipeline) {
        // A step the main process refused before anything streamed (P2.2):
        // its words would sit in the conversation unanswered, and go to the
        // model on every later turn, so the step is taken back.
        turnTimeline(() => previous);
        persistTurn(previous);
      } else {
        // The question stays, as after a stream error: the row under it says
        // why, where a question just asked with nothing under it would read
        // as one still being answered on another device.
        const message = remoteErrorMessage(caught, t("chat.err.request"));
        failTurn(classifyTurnFailure(message), message);
        return;
      }
      onError(remoteErrorMessage(caught, t("chat.err.request")));
    }
  };

  /**
   * The conversation as the main process left it after changing one of its
   * turns. Drawn in place, never faded in (see `ChatRow`), and counted as the
   * row's whole length so the next save is not read as missing a tail.
   */
  const applyTurnChange = (change: TurnChange, { keepScroll = true }: { keepScroll?: boolean } = {}): ChatEntry[] => {
    keepScrollRef.current = keepScroll;
    persistedBaseRef.current = change.entries.length;
    const next = fromPersistedEntries(change.entries);
    for (const entry of next) settledEntriesRef.current.add(entry);
    setTimeline(next);
    setHiddenTurns(new Set(change.hidden));
    void refreshSessions().catch(() => undefined);
    return next;
  };

  /** The turn at `question`, as the main process is told which one is meant. */
  const turnRefAt = (question: number): TurnRef | null => {
    const entry = timeline[question];
    return entry?.kind === "message" && entry.role === "user"
      ? { index: question, content: entry.content, ...(entry.mid ? { mid: entry.mid } : {}) }
      : null;
  };

  /**
   * Whether something is writing into this conversation — a turn or an
   * analysis — so its turns must not change under it: the change would put
   * the row, which holds only the running turn's question, on the screen
   * (`applyTurnChange`), and the turn's own save would then write back what
   * the change took out. Read from refs, for the toast's Show and Hide too,
   * which outlive the render they were made in. Says why when it is.
   */
  const turnsBusyIn = (sessionId: string): boolean => {
    const busy =
      (Boolean(activeRequestIdRef.current) && turnSessionIdRef.current === sessionId) ||
      (Boolean(liveAnalysisRef.current) && activeSessionIdRef.current === sessionId);
    if (busy) showToast(t("chat.turn.busy"), "warning");
    return busy;
  };

  /**
   * Asks before a turn is deleted. The window's own pending save goes first,
   * so the row the main process reads is the transcript on screen.
   */
  const askDeleteTurn = async (question: number) => {
    const sessionId = activeSessionIdRef.current;
    const ref = turnRefAt(question);
    if (!api || !sessionId || !ref || turnsBusyIn(sessionId)) return;
    setTurnDeletion({ sessionId, ref, description: null, busy: false });
    try {
      await flushPendingSave();
      const description = await api.describeChatTurn(sessionId, ref);
      setTurnDeletion((current) => (current?.ref === ref ? { ...current, description } : current));
    } catch (caught) {
      setTurnDeletion(null);
      showToast(remoteErrorMessage(caught, t("chat.turn.deleteFailed")), "error");
    }
  };

  const confirmDeleteTurn = async (options: DeleteTurnOptions) => {
    const pending = turnDeletion;
    if (!api || !pending || pending.busy || turnsBusyIn(pending.sessionId)) return;
    setTurnDeletion({ ...pending, busy: true });
    try {
      await flushPendingSave();
      const change = await api.deleteChatTurn(pending.sessionId, pending.ref, options);
      // The failure seen belonged to a turn that may be the one just deleted;
      // an unanswered question left last is read afresh.
      setTurnFailure((current) => (current?.sessionId === pending.sessionId ? null : current));
      if (activeSessionIdRef.current === pending.sessionId) applyTurnChange(change);
      if (change.summary === "failed") {
        showToast(t("chat.turn.deleted"), "warning", { detail: t("chat.turn.summaryNotRewritten") });
      } else {
        showToast(change.summary === "rewritten" ? t("chat.turn.deletedRewritten") : t("chat.turn.deleted"), "info", {
          icon: Trash2
        });
      }
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.turn.deleteFailed")), "error");
    } finally {
      setTurnDeletion(null);
    }
  };

  /**
   * The last question asked again — in its own words for a retry, in new ones
   * after an edit. The main process takes out whatever stands under it (a
   * part of an answer, a card, what an answer made) and puts it back in what
   * Coach reads if it was hidden; then it goes out as a new turn.
   */
  const askLastTurnAgain = async ({
    text,
    condense = false,
    ref: named
  }: {
    text?: string;
    condense?: boolean;
    /** The turn as the editor named it when it opened; a retry takes the last one now. */
    ref?: TurnRef;
  } = {}): Promise<boolean> => {
    const sessionId = activeSessionIdRef.current;
    const last = turnRanges(timeline).at(-1);
    const ref = named ?? (last ? turnRefAt(last.question) : null);
    if (!api || !sessionId || !ref || retrying) return false;
    if (streaming) {
      // One turn at a time, as for a send; an edit's words wait in its editor.
      if (turnSessionIdRef.current !== sessionId) onMessage?.(answeringElsewhere);
      return false;
    }
    if (!providerReady()) return false;
    setRetrying(true);
    try {
      await flushPendingSave();
      const change = await api.editChatTurn(sessionId, ref, text ?? ref.content);
      if (activeSessionIdRef.current !== sessionId) return true;
      const entries = applyTurnChange(change, { keepScroll: false });
      if (condense) {
        const asked = turnRanges(entries).at(-1);
        await api
          .compactChatContext(sessionId, coachEntries(entries, asked ? entries[asked.question]?.mid : undefined), {
            force: true
          })
          .catch(() => undefined);
        if (activeSessionIdRef.current !== sessionId) return true;
      }
      await startTurn(entries, { previous: entries, persist: false });
      return true;
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.fail.retryFailed")), "error");
      return false;
    } finally {
      setRetrying(false);
    }
  };

  /**
   * Hides a turn from Coach or shows it again. A turn the summary covers asks
   * first whether to write the summary again; any other changes at once.
   */
  const toggleTurnHidden = async (question: number, hidden: boolean) => {
    const sessionId = activeSessionIdRef.current;
    const ref = turnRefAt(question);
    if (!sessionId || !ref) return;
    await requestHidden(sessionId, ref, hidden);
  };

  const requestHidden = async (sessionId: string, ref: TurnRef, hidden: boolean) => {
    if (!api || turnsBusyIn(sessionId)) return;
    try {
      await flushPendingSave();
      const description = await api.describeChatTurn(sessionId, ref);
      if (description.summarised) {
        setTurnHiding({ sessionId, ref, hidden, summaryModel: description.summaryModel, busy: false });
        return;
      }
      await applyHidden(sessionId, ref, hidden, false);
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.turn.hideFailed")), "error");
    }
  };

  const applyHidden = async (sessionId: string, ref: TurnRef, hidden: boolean, rewriteSummary: boolean) => {
    if (!api) return;
    const change = await api.setChatTurnHidden(sessionId, ref, { hidden, rewriteSummary });
    // The row as main read it: a turn answered in this window has no `mid`
    // on screen until the conversation is read again.
    if (activeSessionIdRef.current === sessionId) applyTurnChange(change);
    const done = hidden ? t("chat.turn.hiddenDone") : t("chat.turn.shownDone");
    if (change.summary === "failed") {
      showToast(done, "warning", { detail: t("chat.turn.summaryNotRewritten") });
      return;
    }
    // The way back is on the toast, for as long as this conversation is the one open.
    showToast(done, "info", {
      icon: hidden ? EyeOff : Eye,
      detail: change.summary === "rewritten" ? t("chat.turn.summaryRewritten") : undefined,
      action: {
        label: hidden ? t("chat.turn.show") : t("chat.turn.hide"),
        run: () => {
          if (activeSessionIdRef.current === sessionId) void requestHidden(sessionId, ref, !hidden);
        }
      }
    });
  };

  const confirmTurnHiding = async (rewriteSummary: boolean) => {
    const pending = turnHiding;
    if (!pending || pending.busy || turnsBusyIn(pending.sessionId)) return;
    setTurnHiding({ ...pending, busy: true });
    try {
      await applyHidden(pending.sessionId, pending.ref, pending.hidden, rewriteSummary);
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.turn.hideFailed")), "error");
    } finally {
      setTurnHiding(null);
    }
  };

  /** A new conversation holding this one up to and including the turn at `question`, opened. */
  const branchFromTurn = async (question: number) => {
    const sessionId = activeSessionIdRef.current;
    const ref = turnRefAt(question);
    if (!api || !sessionId || !ref || branching || turnsBusyIn(sessionId)) return;
    setBranching(true);
    try {
      await flushPendingSave();
      const branch = await api.branchChatConversation(sessionId, ref);
      await refreshSessions();
      await loadSession(branch.id);
      showToast(t("chat.turn.branched"), "info", { icon: GitBranch });
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.turn.branchFailed")), "error");
    } finally {
      setBranching(false);
    }
  };

  /** The transcript taken to a question, which is marked for a moment. */
  const jumpToQuestion = (index: number) => {
    setRailActive(index);
    railJumpRef.current = index;
    withEntryRow(index, (row) => {
      const transcript = scrollRef.current;
      if (!transcript) return;
      const top = transcript.scrollTop + row.getBoundingClientRect().top - transcript.getBoundingClientRect().top - 16;
      // Let go once the scroll settles; a jump already in place scrolls not
      // at all, so a timer lets go of it too. A newer jump owns the mark.
      const release = () => {
        transcript.removeEventListener("scrollend", release);
        if (railJumpRef.current === index) railJumpRef.current = null;
      };
      transcript.addEventListener("scrollend", release, { once: true });
      setTimeout(release, 1000);
      transcript.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      setHighlightedChatEntryIndex(index);
      if (chatHighlightTimeoutRef.current) clearTimeout(chatHighlightTimeoutRef.current);
      chatHighlightTimeoutRef.current = setTimeout(() => {
        setHighlightedChatEntryIndex(null);
        chatHighlightTimeoutRef.current = null;
      }, 1800);
    });
  };

  /** "Draw the outline", or a redraw with the athlete's note, as a turn of the conversation (P2.2). */
  const drawOutline = (artifactId: string, note?: string) =>
    sendMessage(outlineStepText(note), undefined, [], {
      step: "outline",
      artifactId,
      ...(note?.trim() ? { note: note.trim() } : {})
    });

  /*
   * The outline AI Plan asked for, drawn once the new conversation is on
   * screen. Not from `startPlanConversation` itself: `sendMessage` reads the
   * timeline, the open conversation and its settings from the render it
   * belongs to, and there those are still the conversation being left.
   */
  useEffect(() => {
    if (!autoOutline) return;
    // Left before it was drawn: the card's own button is there when they return.
    if (activeSessionId !== autoOutline.sessionId) {
      setAutoOutline(null);
      return;
    }
    if (streaming || exportingLatestActivity || activeSessionIdRef.current !== autoOutline.sessionId) return;
    if (conversationSettings?.sessionId !== autoOutline.sessionId) return;
    if (!timeline.some((entry) => entry.kind === "planBrief" && entry.artifactId === autoOutline.artifactId)) return;
    setAutoOutline(null);
    void drawOutline(autoOutline.artifactId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOutline, activeSessionId, conversationSettings, timeline, streaming, exportingLatestActivity]);

  /** "Write the sessions" to the brief's outline, as a turn of the conversation (P2.3). */
  const writeSessions = (artifactId: string) =>
    sendMessage(WRITE_SESSIONS_TEXT, undefined, [], { step: "sessions", artifactId });
  /** Whether a brief's sessions are written: it has a version, and is a plan from then on. */
  const briefIsPlan = (artifactId: string) => artifactVersions.some((version) => version.artifactId === artifactId);

  /** Where in the transcript something waits on the athlete (R3), in order. */
  const waitingIndices = timeline.flatMap((entry, index) => {
    // A card of several questions is one place to go, drawn at its first.
    if (entry.kind === "coachPrompt") return waitingQuestionsAround(timeline, index)[0] === index ? [index] : [];
    if (entry.kind === "scheduleChange") {
      const set = scheduleChanges[entry.changeSetId];
      return set && proposedLines(set).length ? [index] : [];
    }
    if (entry.kind === "planBrief") {
      return planBriefs[entry.artifactId] && !briefIsPlan(entry.artifactId) ? [index] : [];
    }
    return [];
  });
  /* Counted as the conversation's row counts them — a proposal by its open
     lines — so the bar and the list's "2 to decide" do not disagree. */
  const waitingCount = waitingIndices.reduce((count, index) => {
    const entry = timeline[index];
    const set = entry?.kind === "scheduleChange" ? scheduleChanges[entry.changeSetId] : null;
    if (entry?.kind === "coachPrompt") return count + waitingQuestionsAround(timeline, index).length;
    return count + (set ? proposedLines(set).length : 1);
  }, 0);
  const [waitingCursor, setWaitingCursor] = useState(0);
  /** The sources of a plan being started from the empty conversation, while its brief is open (R3). */
  const [newPlanSources, setNewPlanSources] = useState<TrainingPlanDataSources | null>(null);

  const handleCoachPromptChoice = async (
    prompt: CoachInputPrompt,
    choice: CoachInputChoice
  ) => {
    await sendMessage(choice.response, {
      promptId: prompt.promptId,
      choiceId: choice.id
    });
  };

  /** Words typed on a single question's card answer it, as a choice would. */
  const handleCoachPromptWords = async (prompt: CoachInputPrompt, words: string) => {
    await sendMessage(words, { promptId: prompt.promptId });
  };

  const pickQuestion = (promptId: string, pick: QuestionPick | undefined) =>
    setQuestionPicks((current) => {
      const next = { ...current };
      if (pick?.choiceId || pick?.text) next[promptId] = pick;
      else delete next[promptId];
      return next;
    });

  /** A card of several questions, sent: every pick in one turn, the rest skipped. */
  const sendCoachAnswers = async (prompts: readonly CoachInputPrompt[]) => {
    if (!turnCanStart() || !providerReady()) return;
    if (!prompts.some((prompt) => isPicked(questionPicks[prompt.promptId]))) return;
    const ids = new Set(prompts.map((prompt) => prompt.promptId));
    await startTurn(answerQuestions(timeline, ids, questionPicks, Date.now()), {
      previous: timeline,
      originalPrompts: timeline.flatMap((entry) =>
        entry.kind === "coachPrompt" && ids.has(entry.prompt.promptId) && entry.prompt.answeredAt === undefined
          ? [entry.prompt]
          : []
      )
    });
  };

  /**
   * An answered question's card drawn again, what was picked marked on it
   * (and picked, on a card of several). Nothing changes until it is answered.
   */
  const startChangingAnswer = (indices: readonly number[]) => {
    const sessionId = activeSessionIdRef.current;
    const prompts = questionsAt(timeline, indices);
    if (!sessionId || !prompts.length) return;
    if (prompts.length > 1) {
      setQuestionPicks((current) => {
        const next = { ...current };
        for (const prompt of prompts) {
          const pick = pickOf(prompt);
          if (pick) next[prompt.promptId] = pick;
          else delete next[prompt.promptId];
        }
        return next;
      });
    }
    setChangingAnswer({ sessionId, promptIds: prompts.map((prompt) => prompt.promptId) });
  };

  /**
   * The questions answered again: the main process takes out everything after
   * their answer — Coach's reply, and what it made where that can go, as an
   * edit does — and puts them back to wait; then the new answers go out as a
   * turn, as from the card they were first answered on.
   */
  const changeAnswers = async (promptIds: readonly string[], picks: Readonly<Record<string, QuestionPick>>) => {
    const sessionId = activeSessionIdRef.current;
    const named = promptIds[0];
    if (!api || !sessionId || !named || retrying || streaming) return;
    if (!promptIds.some((id) => isPicked(picks[id])) || turnsBusyIn(sessionId) || !providerReady()) return;
    setRetrying(true);
    try {
      await flushPendingSave();
      const change = await api.reopenChatQuestions(sessionId, named);
      setChangingAnswer(null);
      if (activeSessionIdRef.current !== sessionId) return;
      const entries = applyTurnChange(change, { keepScroll: false });
      // The group as main reopened it, which is what goes out answered.
      const reopened = questionsAt(
        entries,
        waitingQuestionsAround(
          entries,
          entries.findIndex((entry) => entry.kind === "coachPrompt" && entry.prompt.promptId === named)
        )
      );
      if (!reopened.length) return;
      const ids = new Set(reopened.map((prompt) => prompt.promptId));
      await startTurn(answerQuestions(entries, ids, picks, Date.now()), {
        previous: entries,
        originalPrompts: reopened
      });
    } catch (caught) {
      showToast(remoteErrorMessage(caught, t("chat.prompt.changeFailed")), "error");
    } finally {
      setRetrying(false);
    }
  };

  /* Stop is asked of the main process and answered when the turn ends, which
     can be a moment; the button says it heard in the meantime. */
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    if (!streaming) setStopping(false);
  }, [streaming]);
  const handleStop = () => {
    if (!api || !activeRequestIdRef.current) return;
    setStopping(true);
    void api.cancelChat(activeRequestIdRef.current);
    // A turn still being compacted has not reached a provider, so there is no
    // stream for the cancel above to find and no `chat:streamError` coming to
    // clear the spinner. The summariser turn itself runs under its own request
    // id and its own idle bound, and finishes on its own.
    if (compactingRef.current) {
      compactingRef.current = false;
      activeRequestIdRef.current = null;
      setCompacting(false);
      setStreaming(false);
      // Stopped before it was sent: no answer, and none coming from anywhere.
      failTurn("noAnswer");
    }
  };

  const handleUploadPlanDraft = async (
    draftId: string,
    destination: TrainingPlanDestination,
    scheduleDate?: string,
    keepInLibrary?: boolean,
    options?: CreationSaveOptions
  ): Promise<UploadPlanResult | undefined> => {
    if (!api || uploadingDraftId) return undefined;
    const { updateCalendar = false, ...saveOptions } = options ?? {};
    setUploadingDraftId(draftId);
    setCorosConflict(null);
    onError(null);
    try {
      const result = await api.uploadTrainingPlanDraft(
        draftId,
        unitSystem,
        destination,
        scheduleDate,
        keepInLibrary,
        options ? saveOptions : undefined
      );
      // The plan changed on COROS since this version was made: nothing was
      // written, and the athlete says which one stands (P1.6).
      if (result.conflict) {
        setCorosConflict({ draftId, name: result.planName, updateCalendar });
        return result;
      }
      const scheduledDates = new Map(
        result.entries.flatMap((entry) => {
          if (!entry.date) return [];
          const normalized = entry.date.replace(/-/g, "");
          if (!/^\d{8}$/.test(normalized)) return [];
          return [[
            entry.key,
            `${normalized.slice(0, 4)}-${normalized.slice(4, 6)}-${normalized.slice(6, 8)}`
          ] as const];
        })
      );
      setUploadedPlans((prev) => ({ ...prev, [draftId]: result }));
      setTimeline((prev) => {
        const next = prev.map((entry) =>
          entry.kind === "planDraft" && entry.draft.draftId === draftId
            ? {
                ...entry,
                draft: {
                  ...entry.draft,
                  uploadedAt: Date.now(),
                  entries: entry.draft.entries.map((draftEntry) => {
                    const scheduledDate = scheduledDates.get(draftEntry.key);
                    const clearDate =
                      destination === "workoutLibrary" &&
                      entry.draft.artifactType === "workout";
                    return {
                      ...draftEntry,
                      scheduleDate: clearDate
                        ? undefined
                        : scheduledDate ?? draftEntry.scheduleDate,
                      source: draftEntry.source
                        ? {
                            ...draftEntry.source,
                            schedule_date: clearDate
                              ? undefined
                              : scheduledDate?.replace(/-/g, "") ??
                                draftEntry.source.schedule_date
                          }
                        : undefined
                    };
                  }),
                  uploadResult: {
                    workoutsScheduled: result.workoutsScheduled,
                    workoutsCreated: result.workoutsCreated,
                    destination: result.destination,
                    ...(result.planId ? { planId: result.planId } : {})
                  }
                }
              }
            : entry
        );
        persistHistory(activeSessionIdRef.current, next, true);
        return next;
      });
      // A plan on the calendar runs as COROS's own copy of it, which the
      // update did not touch. It follows only when asked, from today on,
      // as the Library's save does; the plan is saved either way.
      if (updateCalendar && result.planId) {
        try {
          await api.syncTrainingPlanToCalendar(result.planId);
        } catch (caught) {
          onError(
            t("chat.err.calendarNotUpdated", {
              name: result.planName,
              reason: remoteErrorMessage(caught, t("chat.err.upload"))
            })
          );
        }
      }
      onPlanUploaded?.();
    } catch (caught) {
      onError(
        remoteErrorMessage(caught, t("chat.err.upload"))
      );
    } finally {
      setUploadingDraftId(null);
    }
  };

  /**
   * Take a creation out of the conversation.
   *
   * A mark on the draft, not a splice: the entry keeps its place in the
   * transcript so the array the window saves is the same length the row holds
   * — a shorter one is what `withEntriesKeptFromRow` reads as a foreign append
   * and undoes.
   * Whatever was already uploaded to COROS or saved to the library is left
   * alone; this removes the card, not the workout.
   */
  const handleRemovePlanDraft = (draftId: string) => {
    setOpenCreationId((current) => (current === draftId ? null : current));
    // A creation is removed whole: every version's card, or the one before
    // the newest would unfold in its place.
    const versionIds = new Set([
      draftId,
      ...(versionIndex.get(draftId)?.siblings.map((version) => version.draftId) ?? [])
    ]);
    const removed = planDrafts.filter((draft) => versionIds.has(draft.draftId));
    const saved = removed.some(
      (draft) => draft.uploadedAt || draft.uploadResult || uploadedPlans[draft.draftId]
    ) || (versionIndex.get(draftId)?.siblings.some((version) => version.uploadedAt) ?? false);
    // Unsaved, the drafts go too; saved, they stay, because the plan on COROS
    // names one. The cards are marked either way.
    if (api && removed.length > 0 && !saved) {
      void api.removePlanDraft(draftId).catch(() => undefined);
    }
    setTimeline((prev) => {
      const next = prev.map((entry): ChatEntry =>
        entry.kind === "planDraft" && versionIds.has(entry.draft.draftId) && !entry.draft.removedAt
          ? { ...entry, draft: { ...entry.draft, removedAt: Date.now() } }
          : entry
      );
      persistHistory(activeSessionIdRef.current, next, true);
      return next;
    });
  };

  /*
   * The edit replaces the card in place: same draft id, same position in the
   * transcript, so the array the window saves is the length the row holds and
   * the card's identity for sync is kept (`...entry.draft` first). `editedAt`
   * is what shows the coach this version on the next turn.
   */
  /*
   * A version the athlete made — an edit saved from the editor, or an older
   * version restored — goes at the end of the conversation, where it was made:
   * a line saying what happened, which is also how the coach is told once
   * rather than handed the whole plan on every turn after (P1.3), and then
   * the new version's card, under which the one it replaced folds away.
   */
  const appendVersion = (
    written: PlanVersionWritten,
    action: "edited" | "restored" | "imported" | "removedOnCoros",
    /** The conversation the write was asked from; a card never lands in another. */
    sessionId: string | null = activeSessionIdRef.current
  ) => {
    // An answer that arrives after the athlete moved to another conversation
    // belongs to the one it was asked from, which is no longer on screen: the
    // version is in the store, and the canvas lists it there.
    if (!sessionId || activeSessionIdRef.current !== sessionId) return;
    const event: ChatEntry = {
      kind: "planEvent",
      event: {
        eventId: crypto.randomUUID(),
        artifactId: written.artifactId,
        draftId: written.preview.draftId,
        action,
        author: action === "imported" || action === "removedOnCoros" ? "coros" : "athlete",
        name: written.preview.name,
        artifactType: written.preview.artifactType === "workout" ? "workout" : "plan",
        fromVersion: written.fromVersion,
        toVersion: written.toVersion,
        ...(written.changes.length ? { changes: written.changes } : {}),
        at: Date.now()
      }
    };
    setTimeline((prev) => {
      // Two asks can share one read against COROS (the canvas opening while
      // an edit begins), and so one version: its card goes in once.
      if (prev.some((entry) => entry.kind === "planDraft" && entry.draft.draftId === written.preview.draftId)) {
        return prev;
      }
      const next: ChatEntry[] = [...prev, event, { kind: "planDraft", draft: written.preview }];
      persistHistory(sessionId, next, true);
      return next;
    });
  };

  const handlePlanDraftEdited = (written: PlanVersionWritten) => {
    setEditingPlanDraftId(null);
    setEditingWorkoutDraftId(null);
    appendVersion(written, "edited");
  };

  const handleScrollToPlanChat = (draftId: string) => {
    const planIndex = timeline.findIndex(
      (entry) => entry.kind === "planDraft" && entry.draft.draftId === draftId
    );
    if (planIndex < 0) return;

    // The card itself: it is drawn in the conversation, under its answer.
    const targetIndex = planIndex;

    withEntryRow(targetIndex, (target) => {
      const transcript = scrollRef.current;
      if (!transcript) return;

      const transcriptRect = transcript.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const targetTop =
        transcript.scrollTop +
        targetRect.top -
        transcriptRect.top -
        Math.max(24, (transcript.clientHeight - targetRect.height) / 2);

      transcript.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
      setHighlightedChatEntryIndex(targetIndex);
      if (chatHighlightTimeoutRef.current) {
        clearTimeout(chatHighlightTimeoutRef.current);
      }
      chatHighlightTimeoutRef.current = setTimeout(() => {
        setHighlightedChatEntryIndex(null);
        chatHighlightTimeoutRef.current = null;
      }, 1800);
    });
  };

  /**
   * Applying a later proposal dismisses the untouched ones of earlier answers
   * (`supersededChangeSets`), each read again first: a line applied on the
   * other machine meanwhile makes that card the athlete's to finish.
   */
  const dismissSuperseded = async (changeSetId: string) => {
    if (!api) return;
    const candidates = supersededChangeSets(timeline, changeSetId, scheduleChanges);
    if (!candidates.length) return;
    const fresh = await api.getScheduleChanges(candidates).catch(() => []);
    for (const earlier of fresh.filter(isUntouched)) {
      try {
        const dismissed = await api.dismissScheduleChange(earlier.changeSetId);
        setScheduleChanges((current) => ({ ...current, [earlier.changeSetId]: dismissed }));
      } catch {
        // Left as it was, still offering its lines.
      }
    }
  };

  const settleScheduleChange = async (changeSetId: string, lineId: string | undefined, apply: boolean) => {
    if (!api || applyingChange) return;
    setApplyingChange({ changeSetId, lineId: lineId ?? "*" });
    onError(null);
    const before = scheduleChanges[changeSetId];
    try {
      const set = apply
        ? await api.applyScheduleChange(changeSetId, lineId)
        : await api.dismissScheduleChange(changeSetId, lineId);
      setScheduleChanges((current) => ({ ...current, [changeSetId]: set }));
      if (apply) onPlanUploaded?.();
      // Only once something landed: an apply that went stale or failed leaves
      // the earlier proposal as the one still to hand.
      const landed = set.lines.some(
        (line) =>
          line.status === "applied" &&
          before?.lines.find((old) => old.lineId === line.lineId)?.status !== "applied"
      );
      if (apply && landed) await dismissSuperseded(changeSetId);
    } catch (caught) {
      onError(remoteErrorMessage(caught, apply ? t("chat.err.notApplied") : t("chat.err.notDismissed")));
      // What COROS did before the failure is in the row: read it again.
      void api
        .getScheduleChanges([changeSetId])
        .then(([set]) => {
          if (set) setScheduleChanges((current) => ({ ...current, [changeSetId]: set }));
        })
        .catch(() => undefined);
    } finally {
      setApplyingChange(null);
      // The row's "N to decide" counts the open lines from the table.
      void refreshSessions().catch(() => undefined);
    }
  };

  const handleLatestActivityFileRequest = async (trimmed: string) => {
    if (!api) return;

    const nextEntries: ChatEntry[] = [
      ...timeline,
      { kind: "message", role: "user", content: trimmed, at: Date.now() }
    ];
    setTimeline(nextEntries);
    persistHistory(activeSessionIdRef.current, nextEntries, true);
    setExportingLatestActivity(true);
    onError(null);

    try {
      const result = await api.exportLatestTrainingHubActivityFile(4);
      setTimeline((prev) => {
        const next: ChatEntry[] = [
          ...prev,
          {
            kind: "message",
            role: "assistant",
            content: formatLatestActivityExportMessage(result),
            at: Date.now()
          }
        ];
        persistHistory(activeSessionIdRef.current, next, true);
        return next;
      });
    } catch (caught) {
      const message =
        remoteErrorMessage(caught, t("chat.export.failed"));
      onError(message);
      setTimeline((prev) => {
        const next: ChatEntry[] = [
          ...prev,
          {
            kind: "message",
            role: "assistant",
            content: t("chat.export.failedAnswer", { message }),
            at: Date.now()
          }
        ];
        persistHistory(activeSessionIdRef.current, next, true);
        return next;
      });
    } finally {
      setExportingLatestActivity(false);
    }
  };

  /*
   * The AI that answers in this conversation, resolved the way `streamChat`
   * resolves it: the conversation's own choice where it made one, Coach's
   * settings for the rest. The composer's pickers show and change this — they
   * used to show Coach's settings, so a conversation with an AI of its own
   * answered with one model while the pill named another.
   */
  const conversationRuntime = conversationSettings?.runtime;
  /** The provider this conversation was started with, which it keeps (Q1). */
  const conversationProvider =
    sessions.find((session) => session.id === activeSessionId)?.provider ?? chatSettings.provider;
  const effectiveRuntime: GeneratorRuntime = {
    ...runtimeFromSettings(chatSettings, conversationRuntime?.provider ?? conversationProvider),
    ...(conversationRuntime?.model !== undefined ? { model: conversationRuntime.model } : {}),
    ...(conversationRuntime?.effort !== undefined ? { effort: conversationRuntime.effort } : {})
  };
  const effectiveProvider = effectiveRuntime.provider;
  // What the composer can send is the conversation's AI.
  const isLocalProvider = effectiveProvider === "local";
  // The sign-in gates stay on Coach's own provider: a gate replaces the whole
  // conversation, and one whose AI lacks a key is still worth reading — the
  // send checks that key and names it instead.
  const isClaudeProvider = chatSettings.provider === "claude-code";
  const isOpenRouterProvider = chatSettings.provider === "openrouter";
  const isClaudeApiProvider = chatSettings.provider === "claude-api";
  const isChatGptProvider = chatSettings.provider === "chatgpt";
  // The conversation's own local model counts, not only Coach's.
  const localModelConfigured = effectiveRuntime.model.trim().length > 0;
  const isBusy = streaming || exportingLatestActivity;
  /* A turn running in the conversation on screen, or in another one (UAT). */
  const turnHere = streaming && turnSessionId === activeSessionId;
  // A conversation whose every entry draws nothing — a brief that was discarded,
  // and the outline step sent for it unasked — is an empty page, not a blank one.
  const nothingDrawn = timeline.every(
    (entry, index) =>
      (entry.kind === "planBrief" && planBriefs[entry.artifactId] === null) ||
      isAutomaticOutlineStep(timeline, index)
  );
  const turnElsewhere = streaming && turnSessionId !== activeSessionId;
  /** Why a send waits while Coach answers in another conversation (UAT). */
  const answeringElsewhere = `Mentor is still answering in "${
    sessions.find((session) => session.id === turnSessionId)?.title ?? "another conversation"
  }". Send this when it has finished.`;
  // Words typed answer a single waiting question; next to a card of several
  // they are a message of their own, so the composer does not call them an answer.
  const waitingForCoachAnswer = lastWaitingQuestions(timeline).length === 1;
  const showLoginGate = isChatGptProvider && !authStatus?.signedIn;
  const showClaudeGate =
    isClaudeProvider && claudeStatus?.state !== "connected";
  const showOpenRouterGate =
    isOpenRouterProvider && !chatSettings.openRouter.hasApiKey;
  const showAnthropicKeyGate =
    isClaudeApiProvider && !chatSettings.anthropic.hasApiKey;
  // A removed creation keeps its transcript entry — see `PlanDraftPreview.
  // removedAt` for why it cannot simply be spliced out — so every reader
  // filters here, and nothing downstream has to remember to.
  const planDrafts = timeline.flatMap((entry) =>
    entry.kind === "planDraft" && !entry.draft.removedAt ? [entry.draft] : []
  );
  /** What the Creations list shows: each creation once, as its newest version. */
  const listedCreations = planDrafts.filter((draft) =>
    isLatestVersion(versionIndex, draft.draftId)
  );

  /** Versions an event line already speaks for, so their own line is not drawn too. */
  const eventedDraftIds = new Set(
    timeline.flatMap((entry) => (entry.kind === "planEvent" ? [entry.event.draftId] : []))
  );
  const activeSession = sessions.find((session) => session.id === activeSessionId);
  /** Under the conversation's name: what it has made, and when it last moved. */
  const conversationSubtitle = [
    listedCreations.length
      ? plural("chat.creations", listedCreations.length)
      : "",
    activeSession?.messageCount ? t("chat.lastReply", { when: formatSessionRelativeTime(activeSession.updatedAt) }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  /* The transcript's preview is light; the steps a card reviews or edits come
     from the draft's document. */
  const documentOf = (draft: PlanDraftPreview) =>
    planDocuments[`${draft.draftId}:${draft.editedAt ?? 0}`];
  const withSources = (draft: PlanDraftPreview) => withDocumentSources(draft, documentOf(draft));
  const documentForDraft = (draftId: string) => {
    const card = planDrafts.find((draft) => draft.draftId === draftId);
    return card ? documentOf(card) : undefined;
  };
  /**
   * What a question's chip opens: a Coach creation in the Workbench, on the
   * session it names; a calendar session in the workout view; an activity on
   * its own screen. A day, a week, a plan of the Library and a creation since
   * removed open nothing.
   */
  const refOpener = (ref: PlanRef | ScheduleRef): (() => void) | undefined => {
    if ("draftId" in ref) {
      const artifactId = versionIndex.get(ref.draftId)?.artifactId;
      if (!artifactId) return undefined;
      const newest = planDrafts.find((card) => {
        const info = versionIndex.get(card.draftId);
        return !card.removedAt && info?.artifactId === artifactId && info.latest;
      });
      if (!newest) return undefined;
      const entryId =
        ref.scope === "session" && ref.sessionKey
          ? documentForDraft(newest.draftId)?.entries.find((entry) => (entry.workout.key || entry.id) === ref.sessionKey)?.id
          : undefined;
      return () => openCreation(newest.draftId, entryId);
    }
    const { activityId, day, planId, idInPlan } = ref;
    if (activityId) return onOpenActivity ? () => onOpenActivity(activityId) : undefined;
    if (ref.scope !== "session" || !day || !planId || !idInPlan || !api) return undefined;
    return () =>
      setViewedWorkout({
        views: [{ id: "current", label: "", source: { kind: "scheduled", happenDay: day, planId, idInPlan, planProgramId: "" } }],
        eyebrow: changeDayLabel(day)
      });
  };
  /* The one way into a creation's editor, from the card or the canvas. A
     workout's editor needs its steps, which only the document has. */
  const openCreationEditor = async (draftId: string) => {
    const draft = planDrafts.find((item) => item.draftId === draftId);
    if (!draft) return;
    if (draft.artifactType === "workout" && !documentOf(draft)) return;
    onError(null);
    if (draft.artifactType === "workout") {
      setEditingWorkoutDraftId(draftId);
      return;
    }
    // A plan on COROS is read against COROS first (D12): an edit made in the
    // Library comes in as the newest version, and the editor opens on that.
    let target = draftId;
    const sessionId = activeSessionIdRef.current;
    if (api && isOnCoros(versionIndex.get(draftId))) {
      const sync = await api
        .syncPlanFromCoros(draftId, unitSystem)
        .catch((): PlanCorosSync => ({ kind: "current" }));
      // Moved to another conversation while COROS answered: no editor opens there.
      if (activeSessionIdRef.current !== sessionId) return;
      if (sync.kind !== "current") {
        appendVersion(sync.written, sync.kind, sessionId);
        target = sync.written.preview.draftId;
      }
    }
    setEditingPlanDraftId(target);
  };
  /*
   * Opening a creation on COROS in the canvas asks the plan cache whether
   * COROS has moved on — no request — and brings a newer COROS version in.
   */
  const openCreation = (draftId: string, entryId?: string) => {
    setPlanPanelOpen(true);
    setOpenCreationId(draftId);
    setOpenCreationSession(entryId ? { entryId } : null);
    if (!api || !isOnCoros(versionIndex.get(draftId))) return;
    const sessionId = activeSessionIdRef.current;
    void api
      .syncPlanFromCoros(draftId, unitSystem, true)
      .then((sync) => {
        if (sync.kind !== "current") appendVersion(sync.written, sync.kind, sessionId);
      })
      .catch(() => undefined);
  };
  /* An older version made the newest again: a new card, and a line saying
     so where it happened, as an edit leaves one. */
  const handleRestoreVersion = async (draftId: string) => {
    if (!api) return;
    onError(null);
    const sessionId = activeSessionIdRef.current;
    try {
      appendVersion(await api.restorePlanVersion(draftId, unitSystem), "restored", sessionId);
    } catch (caught) {
      onError(remoteErrorMessage(caught, t("chat.err.restore")));
    }
  };
  const editingWorkoutDraft =
    editingWorkoutDraftId === null
      ? null
      : planDrafts.find((draft) => draft.draftId === editingWorkoutDraftId) ?? null;
  const editingWorkout = editingWorkoutDraft ? withSources(editingWorkoutDraft) : null;

  /*
   * The Creations list opens only when asked for (UAT): a creation is read in
   * the conversation, on its card, so a new one does not pull the list open.
   * Switching conversations closes it, with any details open.
   */
  useEffect(() => {
    setPlanPanelOpen(false);
    setOpenCreationId(null);
  }, [activeSessionId]);

  /*
   * The Workbench (R2): open while its index or a creation's details are.
   * While it is open on a window narrower than WORKBENCH_FOLD_WIDTH the
   * conversation list folds, so the conversation keeps its width — the reason
   * the details were once a modal screen (UAT #2). The fold is not the
   * athlete's own collapse: closing the Workbench brings the list back. Under
   * WORKBENCH_SHEET_WIDTH the Workbench is a sheet over the whole
   * conversation, composer included (UAT).
   */
  const workbenchOpen = (planPanelOpen || Boolean(openCreationId)) && listedCreations.length > 0;
  const closeWorkbench = () => {
    setPlanPanelOpen(false);
    setOpenCreationId(null);
  };
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const workbenchFoldsList = workbenchOpen && viewportWidth < WORKBENCH_FOLD_WIDTH;
  const workbenchCovers = workbenchOpen && viewportWidth < WORKBENCH_SHEET_WIDTH;

  /*
   * Keep the complete choice in this conversation. The main process remembers
   * it for new conversations without changing the AI in any existing one.
   */
  const coachRuntime = runtimeFromSettings(chatSettings);
  const changeCoachRuntime = (next: GeneratorRuntime) => {
    if (next.provider !== chatSettings.provider) void handleProviderChange(next.provider);
    else if (next.model !== coachRuntime.model) void handleModelChange(next.model);
    else if (next.effort !== coachRuntime.effort) void handleEffortChange(next.effort);
  };
  const changeConversationRuntime = (next: GeneratorRuntime) => {
    if (!conversationSettings) {
      changeCoachRuntime(next);
      return;
    }
    updateConversationSettings({
      ...conversationSettings,
      runtime: {
        provider: next.provider,
        model: next.model,
        ...(supportsReasoningEffort(next.provider) ? { effort: next.effort } : {})
      }
    });
    if (next.provider === "claude-code" && api) {
      void api.getClaudeCodeStatus().then(setClaudeStatus).catch(() => undefined);
    }
  };
  /** Each provider's models as this screen last read them (`providerModelOptions`). */
  const modelOptionsFor = (provider: ChatProvider) =>
    runtimeModelOptions(provider, chatSettings, claudeStatus);
  /*
   * The three pickers, for the sign-in gates: a gate is about Coach's own
   * provider, so its picks change Coach's settings — one scoped to the
   * conversation would leave the athlete standing in front of it. The
   * composer states the conversation's AI as one chip instead.
   */
  const renderProviderControls = (
    runtime: GeneratorRuntime,
    change: (next: GeneratorRuntime) => void
  ) => (
    <div className="chat-provider-controls">
      <ProviderSwitch
        provider={runtime.provider}
        disabled={savingSettings || isBusy}
        onChange={(provider) => change(runtimeFromSettings(chatSettings, provider))}
      />
      <ModelSwitch
        provider={runtime.provider}
        model={runtime.model}
        options={modelOptionsFor(runtime.provider)}
        disabled={savingSettings || isBusy}
        onChange={(model) => change({ ...runtime, model })}
      />
      <EffortSwitch
        provider={runtime.provider}
        model={runtime.model}
        modelOptions={modelOptionsFor(runtime.provider)}
        effort={runtime.effort}
        disabled={savingSettings || isBusy}
        onChange={(effort) => change({ ...runtime, effort })}
      />
    </div>
  );
  /*
   * The composer states the conversation's AI as one chip (UAT after R3):
   * three pickers under the words read as settings to fiddle with on every
   * turn. The chip opens "AI for this conversation", where it is changed.
   */
  const aiReadiness = coachProviderReadiness(chatSettings, authStatus, claudeStatus);
  /* Only once its status has been read: a sign-in still being checked is not
     a warning. */
  const aiStatusRead =
    (effectiveRuntime.provider !== "claude-code" || claudeStatus !== null) &&
    (effectiveRuntime.provider !== "chatgpt" || authStatus !== null);
  const aiBlocked = aiStatusRead && aiReadiness[effectiveRuntime.provider] === false;
  const aiModelLine = runtimeSummary(
    effectiveRuntime,
    runtimeModelOptions(effectiveRuntime.provider, chatSettings, claudeStatus)
  );
  // The chip names the model; a local one says it is local, since its name
  // alone ("No model chosen", "llama3") does not.
  const aiSummary = effectiveRuntime.provider === "local" ? `Local · ${aiModelLine}` : aiModelLine;
  /* What the question points at, previewed from the plans already in hand
     (UAT, option A): no request is made for it. */
  const composerRefs: ComposerRef[] = [
    ...pendingScheduleRefs.map((ref) => ({
      key: `s:${scheduleRefKey(ref)}`,
      preview: scheduleRefPreview(ref),
      onRemove: () =>
        setPendingScheduleRefs((current) => current.filter((item) => scheduleRefKey(item) !== scheduleRefKey(ref)))
    })),
    ...pendingRefs.map((ref) => ({
      key: `p:${refKey(ref)}`,
      preview: planRefPreview(ref, documentForDraft(ref.draftId), unitSystem, athlete, athletePending),
      onRemove: () => setPendingRefs((current) => current.filter((item) => refKey(item) !== refKey(ref)))
    }))
  ];
  const providerControls = (
    <button
      type="button"
      className={`chat-ai-chip${aiBlocked ? " is-blocked" : ""}`}
      data-action="conversationAi"
      disabled={savingSettings || isBusy}
      aria-haspopup="dialog"
      aria-label={t(aiBlocked ? "chat.ai.ariaBlocked" : "chat.ai.aria", { provider: COACH_PROVIDER_LABELS[effectiveRuntime.provider], summary: aiSummary })}
      title={t("chat.ai.title", { provider: COACH_PROVIDER_LABELS[effectiveRuntime.provider] })}
      onClick={() => setAiSheetOpen(true)}
    >
      {aiBlocked ? <AlertTriangle size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
      <span>{aiSummary}</span>
    </button>
  );
  const coachProviderControls = renderProviderControls(coachRuntime, changeCoachRuntime);

  const conversationSidebarOpen = chatSettings.sidebarOpen !== false;
  const sidebarProps = {
    // Folded, not collapsed, while the Workbench needs the width (R2).
    open: conversationSidebarOpen && !workbenchFoldsList,
    folded: workbenchFoldsList,
    overlay: false,
    sessions,
    activeSessionId,
    // The list stays open while Coach answers (UAT); the answering row says so.
    busy: exportingLatestActivity,
    answeringSessionId: streaming ? turnSessionId : null,
    analysingSessionIds,
    attention: sessionAttention,
    compactingSessionId,
    onClose: () => void handleUpdateChatSettings({ sidebarOpen: false }),
    onOpen: () => void handleUpdateChatSettings({ sidebarOpen: true }),
    onNewChat: () => void handleNewChat(),
    onSelectSession: (sessionId: string) => void handleSelectSession(sessionId),
    onTogglePinSession: (sessionId: string, pinned: boolean) =>
      void handleTogglePinSession(sessionId, pinned),
    onRenameSession: (sessionId: string, title: string) =>
      void handleRenameSession(sessionId, title),
    onCompactSession: (sessionId: string) => void handleCompactSession(sessionId),
    onShowSessionContext: (sessionId: string) =>
      void handleShowSessionContext(sessionId),
    onDeleteSession: (sessionId: string) => void handleDeleteSession(sessionId)
  };

  /**
   * Dev builds only, and portaled, so where it sits in the tree does not
   * matter — but it has to sit in *every* branch below, because the sidebar
   * that opens it renders in the sign-in gates too.
   */
  const contextHistoryDialog = contextInspection ? (
    <ContextHistoryDialog
      title={contextInspection.title}
      inspection={contextInspection.result}
      error={contextInspection.error}
      onClose={() => setContextInspection(null)}
    />
  ) : null;

  /* Coach's own settings are a dialog of their own (UAT after R3): as a
     section of the app's Settings they buried that page's content. */
  const openSettings = () => setSettingsOpen(true);
  const settingsModal = (
    <ChatSettingsModal
      api={api}
      open={settingsOpen}
      chatSettings={chatSettings}
      onClose={() => setSettingsOpen(false)}
      onSaveChatSettings={saveChatSettingsPatch}
      onCoachModelsChange={reloadCoachSettings}
    />
  );

  // Answers that place their charts, and the chart rows that then have no row
  // of their own: a settled answer's charts are the ones just above it. Worked
  // out once per timeline rather than on every streamed token, with each
  // answer's words split from its next steps once for the row that draws them.
  const settledAnswers = useMemo(() => {
    const placedCharts = new Set<number>();
    const placedAnswers = new Map<number, PlacedAnswer>();
    const answerParts = new Map<number, { text: string; steps: string[] }>();
    timeline.forEach((entry, index) => {
      if (entry.kind !== "message" || entry.role !== "assistant") return;
      const parts = splitNextSteps(entry.content);
      answerParts.set(index, parts);
      const placement = placeAnswerCharts(
        parts.text,
        chatSettings.visualizationsEnabled ? chartsAbove(timeline, index) : [],
        placedCharts
      );
      if (placement) placedAnswers.set(index, placement);
    });
    return { placedCharts, placedAnswers, answerParts };
  }, [timeline, chatSettings.visualizationsEnabled]);

  // The conversation as turns, and which turn each entry belongs to, for the
  // actions beside a message. Worked out when the timeline changes, not on
  // every streamed token.
  const { turns, turnByEntry } = useMemo(() => {
    const ranges = turnRanges(timeline);
    const byEntry = new Map<number, TurnRange>();
    for (const range of ranges) {
      for (let at = range.start; at < range.end; at += 1) byEntry.set(at, range);
    }
    return { turns: ranges, turnByEntry: byEntry };
  }, [timeline]);
  // The rail's marks, read again only when the turns or what is hidden move,
  // not on every token of a streaming answer. AI Plan's own "Draw the outline"
  // has no row, so it has no mark to jump to either.
  const railQuestions = useMemo(
    (): RailQuestion[] =>
      turns.flatMap((range) => {
        const entry = timeline[range.question];
        return entry?.kind === "message" && !entry.automation && !isAutomaticOutlineStep(timeline, range.question)
          ? [
              {
                index: range.question,
                text: displayStepText(entry.content),
                hidden: Boolean(entry.mid && hiddenTurns.has(entry.mid))
              }
            ]
          : [];
      }),
    [turns, timeline, hiddenTurns]
  );
  // A press on the rail, stable across renders so the memoised rail is not
  // drawn again for every token; it calls the jump the latest render made.
  const jumpToQuestionRef = useRef<(index: number) => void>(() => undefined);
  jumpToQuestionRef.current = jumpToQuestion;
  const onRailJump = useCallback((index: number) => jumpToQuestionRef.current(index), []);
  // An editor left open over a question that is no longer the last — a turn
  // asked from the composer, one synced in — has nothing left to edit.
  const lastQuestion = turns.at(-1)?.question;
  useEffect(() => {
    setEditingQuestion((current) => (current && current.index !== lastQuestion ? null : current));
  }, [lastQuestion]);

  if (checkingAuth) {
    return (
      <div className="chat-view chat-view-centered">
        <Loader2 className="chat-spinner" size={22} aria-hidden="true" />
      </div>
    );
  }

  if (showAnthropicKeyGate) {
    return (
      <div className="chat-view chat-view-login">
        <div className="chat-header">
          <div className="chat-header-title">
            <span>{t("chat.trainingCoach")}</span>
          </div>
          <div className="chat-header-end">
            <button
              type="button"
              className="chat-settings-button"
              onClick={() => openSettings()}
            >
              <Settings2 size={16} aria-hidden="true" />
              {t("chat.settings")}
            </button>
          </div>
        </div>
        <div className="chat-layout">
          <ChatSidebar {...sidebarProps} />
          <div className="chat-main chat-main-login">
            <div className="panel chat-login-panel chat-claude-login-panel">
              <KeyRound size={32} aria-hidden="true" />
              <h2>{t("chat.gate.anthropic.title")}</h2>
              <p>{t("chat.gate.anthropic.body")}</p>
              <div className="chat-login-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openSettings()}
                >
                  <KeyRound size={16} aria-hidden="true" />
                  {t("chat.gate.addKey")}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void api?.openAnthropicKeyGuide()}
                  disabled={!api}
                >
                  <ExternalLink size={16} aria-hidden="true" />
                  {t("chat.gate.getKey")}
                </button>
              </div>
              <p className="chat-login-note">
                {t("chat.gate.anthropic.note")}
              </p>
            </div>
            <div className="chat-composer-toolbar chat-composer-toolbar-login">
              {coachProviderControls}
            </div>
          </div>
        </div>
        {settingsModal}
        {contextHistoryDialog}
      </div>
    );
  }

  if (showClaudeGate) {
    const notInstalled = claudeStatus?.state === "not-installed";
    return (
      <div className="chat-view chat-view-login">
        <div className="chat-header">
          <div className="chat-header-title">
            <span>{t("chat.trainingCoach")}</span>
          </div>
          <div className="chat-header-end">
            <button
              type="button"
              className="chat-settings-button"
              onClick={() => openSettings()}
            >
              <Settings2 size={16} aria-hidden="true" />
              {t("chat.settings")}
            </button>
          </div>
        </div>
        <div className="chat-layout">
          <ChatSidebar {...sidebarProps} />
          <div className="chat-main chat-main-login">
            <div className="panel chat-login-panel chat-claude-login-panel">
              <Terminal size={32} aria-hidden="true" />
              <h2>Claude Code</h2>
              <p>{t("chat.gate.claude.body")}</p>
              <p className="chat-login-note">{t("chat.gate.claude.note")}</p>
              <div className="chat-login-actions">
                {notInstalled ? (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void api?.openClaudeCodeSetupGuide()}
                  >
                    <ExternalLink size={16} aria-hidden="true" />
                    {t("chat.gate.claude.install")}
                  </button>
                ) : (
                  <ClaudeCodeLoginCard
                    api={api}
                    onSignedIn={handleClaudeSignedIn}
                    onError={onError}
                  />
                )}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void refreshClaudeCodeStatus()}
                  disabled={checkingClaude || !api}
                >
                  {checkingClaude ? (
                    <Loader2
                      className="chat-spinner"
                      size={16}
                      aria-hidden="true"
                    />
                  ) : (
                    <RefreshCw size={16} aria-hidden="true" />
                  )}
                  {t("chat.gate.checkAgain")}
                </button>
              </div>
              <p className="chat-login-note">
                {claudeStatus?.message ?? t("chat.gate.claude.checking")}
              </p>
            </div>
            <div className="chat-composer-toolbar chat-composer-toolbar-login">
              {coachProviderControls}
            </div>
          </div>
        </div>
        {settingsModal}
        {contextHistoryDialog}
      </div>
    );
  }

  if (showOpenRouterGate) {
    return (
      <div className="chat-view chat-view-login">
        <div className="chat-header">
          <div className="chat-header-title">
            <span>{t("chat.trainingCoach")}</span>
          </div>
          <div className="chat-header-end">
            <button
              type="button"
              className="chat-settings-button"
              onClick={() => openSettings()}
              aria-label={t("chat.openSettings")}
            >
              <Settings2 size={16} aria-hidden="true" />
              {t("chat.settings")}
            </button>
          </div>
        </div>
        <div className="chat-layout">
          <ChatSidebar {...sidebarProps} />
          <div className="chat-main chat-main-login">
            <div className="panel chat-login-panel chat-openrouter-login-panel">
              <Network size={32} aria-hidden="true" />
              <div className="chat-login-title-row">
                <h2>{t("chat.gate.openrouter.title")}</h2>
                <span className="chat-beta-badge">BYOK</span>{/* i18n-ignore: OpenRouter's own term */}
              </div>
              <p>{t("chat.gate.openrouter.body")}</p>
              <div className="chat-login-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openSettings()}
                >
                  <KeyRound size={16} aria-hidden="true" />
                  {t("chat.gate.addKey")}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void api?.openOpenRouterKeys()}
                  disabled={!api}
                >
                  <ExternalLink size={16} aria-hidden="true" />
                  {t("chat.gate.openrouter.getKey")}
                </button>
              </div>
              <p className="chat-login-note">
                {t("chat.gate.openrouter.note")}
              </p>
            </div>
            <div className="chat-composer-toolbar chat-composer-toolbar-login">
              {coachProviderControls}
            </div>
          </div>
        </div>
        {settingsModal}
        {contextHistoryDialog}
      </div>
    );
  }

  if (showLoginGate) {
    return (
      <div
        className={["chat-view", "chat-view-login"]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="chat-header">
          <div className="chat-header-title">
            <span>{t("chat.trainingCoach")}</span>
          </div>
          <div className="chat-header-end">
            <button
              type="button"
              className="chat-settings-button"
              onClick={() => openSettings()}
              aria-label={t("chat.openSettings")}
            >
              <Settings2 size={16} aria-hidden="true" />
              {t("chat.settings")}
            </button>
          </div>
        </div>
        <div className="chat-layout">
          <ChatSidebar {...sidebarProps} />
          <div className="chat-main chat-main-login">
            <div className="panel chat-login-panel">
              <MentorIcon size={32} aria-hidden="true" />
              <h2>{t("chat.gate.chatgpt.title")}</h2>
              <p>{t("chat.gate.chatgpt.body")}</p>
              <button
                type="button"
                className="primary-button"
                onClick={() => void handleSignIn()}
                disabled={signingIn || !api}
              >
                {signingIn ? (
                  <Loader2 className="chat-spinner" size={16} aria-hidden="true" />
                ) : null}
                {t("chat.gate.chatgpt.signIn")}
              </button>
              <p className="chat-login-note">{t("chat.gate.chatgpt.note")}</p>
            </div>
            <div className="chat-composer-toolbar chat-composer-toolbar-login">
              {coachProviderControls}
            </div>
          </div>
        </div>
        {settingsModal}
        {contextHistoryDialog}
      </div>
    );
  }

  /* The running turn's bubble sits under the charts its turn draws and above
     its other cards, as it will once settled (`settleTurnEntries`). One array
     with keys, so nothing remounts.

     A pipeline step is the exception for its progress (UAT): the trail that
     says Coach is drawing the outline or writing the sessions is a row of its
     own at the very end, under whatever the step has produced so far — above
     a chart the step drew, it read as finished while it was still working.
     The step's words, when it has any, still stand where the turn began. */
  const runLive = Boolean(turnHere && stepRun && stepRun.requestId === activeRequestIdRef.current);
  const stepActive = runLive && stepRun?.step !== "turn";
  /* An ordinary turn shows its trail — a line per read, in the athlete's
     words — until the answer's words arrive (R1): it used to be one line
     naming the tool ("Using get activity detail…"). */
  const turnTrail =
    runLive && stepRun && stepRun.step === "turn" && stepRun.notes.trail.length && !compacting
      ? stepRun
      : null;
  const pendingStatus = (
    <div className="chat-stream-pending">
      {turnTrail ? (
        <CoachStepTrail run={turnTrail} quiet />
      ) : activeTool || !thinkingText ? (
        <span className="chat-stream-status">
          {compacting
            ? t("chat.status.compacting")
            : resumedCoachPromptRef.current.length > 0
              ? t("chat.status.resuming")
              : t("chat.status.working")}
        </span>
      ) : null}
      {thinkingText ? <ThinkingDisclosure content={thinkingText} live /> : null}
    </div>
  );
  // The streaming answer's charts are the ones its turn has drawn so far, which
  // is why a chart moves into the bubble when its placeholder arrives; it adds
  // them to a copy, so the settled answers' placement stays as it was worked out.
  const { placedAnswers, answerParts } = settledAnswers;
  const placedCharts = new Set(settledAnswers.placedCharts);
  const shownStreamingText = splitNextSteps(holdBackPartialPlaceholder(streamingText)).text;
  // The conversation's last answer, the only one whose next steps are drawn:
  // an earlier one's were offered about a moment that has passed.
  const lastAnswerIndex = (() => {
    for (let at = timeline.length - 1; at >= 0; at -= 1) {
      const entry = timeline[at];
      if (entry.kind === "message") return entry.role === "assistant" ? at : -1;
    }
    return -1;
  })();
  const turnActionsLive =
    Boolean(api && activeSessionId) &&
    !turnHere &&
    !turnDeletion &&
    !turnHiding &&
    !retrying &&
    !branching &&
    !liveAnalysis;
  const deleteTurnAt = (index: number) => {
    const turn = turnByEntry.get(index);
    return turnActionsLive && turn ? () => void askDeleteTurn(turn.question) : undefined;
  };
  /** Whether the turn holding this entry is hidden from Coach. */
  const hiddenAt = (index: number) => {
    const turn = turnByEntry.get(index);
    const mid = turn ? timeline[turn.question]?.mid : undefined;
    return Boolean(mid && hiddenTurns.has(mid));
  };
  const toggleHiddenAt = (index: number) => {
    const turn = turnByEntry.get(index);
    return turnActionsLive && turn ? () => void toggleTurnHidden(turn.question, !hiddenAt(index)) : undefined;
  };
  const branchAt = (index: number) => {
    const turn = turnByEntry.get(index);
    return turnActionsLive && turn ? () => void branchFromTurn(turn.question) : undefined;
  };
  railQuestionsRef.current = railQuestions;
  railStepRef.current = (direction) => {
    if (!railQuestions.length) return;
    const at = railQuestions.findIndex((question) => question.index === railActive);
    const from = at < 0 ? (direction < 0 ? railQuestions.length : -1) : at;
    const next = railQuestions[Math.max(0, Math.min(railQuestions.length - 1, from + direction))];
    if (next) jumpToQuestion(next.index);
  };
  /** Only the last question is written again: one further up would leave every later turn answering something never asked. */
  const editAt = (index: number) => {
    const entry = timeline[index];
    const editable =
      turnActionsLive &&
      turns.at(-1)?.question === index &&
      entry?.kind === "message" &&
      !entry.automation &&
      !isPipelineStepText(entry.content);
    const ref = editable ? turnRefAt(index) : null;
    return ref ? () => setEditingQuestion({ index, ref }) : undefined;
  };
  /*
   * The row under a last question that got no answer, or in place of the
   * notice a turn that stopped part-way left. Nothing for a step of the plan
   * pipeline (its card offers it again) or an analysis's playbook (its run
   * log says what happened), nor while anything still writes here.
   */
  const failure = ((): {
    kind: TurnFailureRowKind;
    detail?: string;
    replaces?: number;
    question: number;
  } | null => {
    const last = turns.at(-1);
    if (!last || turnHere || liveAnalysis || !activeSessionId) return null;
    const question = timeline[last.question];
    if (question?.kind !== "message" || question.automation || isPipelineStepText(question.content)) return null;
    const closing = last.end === timeline.length ? timeline[last.end - 1] : undefined;
    const stopped =
      closing?.kind === "toolNotice"
        ? stoppedEarlyReason(closing.message)
        : closing?.kind === "message" && closing.role === "assistant"
          ? stoppedEarlyReason(closing.content)
          : undefined;
    if (stopped !== undefined) {
      // Cut off by the plan's usage limit, the row says so, not just "stopped":
      // a Retry right away meets the same limit.
      return {
        kind: classifyTurnFailure(stopped) === "limit" ? "limit" : "partial",
        detail: stoppedReasonOnScreen(stopped),
        replaces: last.end - 1,
        question: last.question
      };
    }
    // A card counts: a turn can end on charts or a plan with no words after
    // them, and Retry would delete what it made. A plan event is the
    // athlete's own edit landing at the end, not an answer.
    const answered = timeline.slice(last.question + 1, last.end).some((entry) => entry.kind !== "planEvent");
    if (answered) return null;
    // What this window saw happen, if it happened to this question: a failure
    // under an earlier one says nothing about a question since synced in.
    const known =
      turnFailure?.sessionId === activeSessionId &&
      turnFailure.question?.index === last.question &&
      turnFailure.question.content === question.content
        ? turnFailure
        : null;
    return known
      ? { kind: known.kind, ...(known.detail ? { detail: known.detail } : {}), question: last.question }
      : {
          kind: unansweredKind(
            { askedAt: question.at, askedOn: entryDeviceFromMid(question.mid) },
            thisDevice,
            Date.now()
          ),
          question: last.question
        };
  })();
  const failureRow = failure ? (
    <ChatRow key="turn-failure" settled className="chat-row chat-row-assistant">
      <div className="chat-avatar chat-avatar-assistant">
        <MentorIcon size={16} aria-hidden="true" />
      </div>
      <div className="chat-bubble chat-bubble-plan">
        <TurnFailureRow
          kind={failure.kind}
          detail={failure.detail}
          busy={retrying || streaming}
          actions={{
            onRetry: () => void askLastTurnAgain(),
            onCondense: () => void askLastTurnAgain({ condense: true }),
            onOtherAi: () => setAiSheetOpen(true),
            onSettings: openSettings,
            onDelete: deleteTurnAt(failure.question)
          }}
        />
      </div>
    </ChatRow>
  ) : null;
  const turnCharts: TurnChart[] = [];
  if (turnHere && chatSettings.visualizationsEnabled) {
    timeline.forEach((entry, index) => {
      if (index >= turnStartRef.current && isChatVisualEntry(entry)) turnCharts.push({ entry, index });
    });
  }
  const streamingPlacement =
    turnHere && shownStreamingText
      ? placeAnswerCharts(shownStreamingText, turnCharts, placedCharts)
      : undefined;
  const streamedAnswer = streamingText ? (
    <>
      {thinkingText ? <ThinkingDisclosure content={thinkingText} live /> : null}
      <AnswerBody content={shownStreamingText} placement={streamingPlacement} streaming />
      {shownStreamingText.trim() ? <RespondingIndicator /> : null}
    </>
  ) : null;
  const assistantRow = (key: string, children: ReactNode, withCharts = false) => (
    <div key={key} className="chat-row chat-row-assistant">
      <div className="chat-avatar chat-avatar-assistant">
        <MentorIcon size={16} aria-hidden="true" />
      </div>
      <div className={`chat-bubble chat-bubble-streaming${withCharts ? " chat-bubble-with-charts" : ""}`}>
        {children}
      </div>
    </div>
  );
  const streamingRow = !turnHere
    ? null
    : stepActive
      ? streamedAnswer
        ? assistantRow("streaming-turn", streamedAnswer, Boolean(streamingPlacement?.charts.size))
        : null
      : assistantRow(
          "streaming-turn",
          <>
            {streamedAnswer ?? pendingStatus}
            {currentSource ? <SourceBadge source={currentSource} /> : null}
          </>,
          Boolean(streamingPlacement?.charts.size)
        );
  const stepTrailRow =
    stepActive && stepRun
      ? assistantRow(
          "streaming-step",
          <>
            <CoachStepTrail run={stepRun} />
            {streamedAnswer ? null : pendingStatus}
            {currentSource ? <SourceBadge source={currentSource} /> : null}
          </>
        )
      : null;
  /* A running turn's cards — a change set, a plan, a workout — wait for the
     answer that proposes them, as its questions do (`pendingCoachPromptsRef`):
     drawn the moment the tool returned, a card stood under an answer not yet
     written and read as unexplained. A pipeline step is the exception, the
     trail under its card is the step's progress. */
  const holdTurnCards = turnHere && !stepActive;
  // `rows` is the timeline mapped one to one, so a row's index is its entry's.
  // The answer streams where it will settle (`settleTurnEntries`): under the
  // turn's charts, with its other cards held back until it does.
  const withStreamingRow = (rows: ReactNode[]): ReactNode[] => {
    const at = Math.min(Math.max(0, turnStartRef.current), rows.length);
    const placed = streamingRow
      ? [
          ...rows.slice(0, at),
          ...orderTurn(
            rows.slice(at).map((row, offset) => ({ row, chart: isChatVisualEntry(timeline[at + offset]) })),
            [{ row: streamingRow, chart: false }],
            (item) => item.chart
          ).map((item) => item.row)
        ]
      : rows;
    const closed = failureRow && failure?.replaces === undefined ? [...placed, failureRow] : placed;
    return stepTrailRow ? [...closed, stepTrailRow] : closed;
  };

  return (
    <div className="chat-view">
      <ChatConversationHeader
        title={displaySessionTitle(activeSession?.title)}
        subtitle={conversationSubtitle}
        onRename={
          activeSessionId ? (title) => void handleRenameSession(activeSessionId, title) : undefined
        }
        analyses={
          <ConversationAnalyses
            api={api}
            sessionId={activeSessionId}
            refreshVersion={analysesVersion}
            onChanged={() => setAnalysesVersion((value) => value + 1)}
            onCreateAnalysis={() => {
              if (!activeSessionId) return;
              setAnalysisTarget({ kind: "create", sessionId: activeSessionId });
            }}
            onOpenAnalysis={(analysisId) =>
              setAnalysisTarget({ kind: "detail", analysisId })
            }
          />
        }
        creations={listedCreations.length}
        creationsOpen={workbenchOpen}
        onToggleCreations={() => (workbenchOpen ? closeWorkbench() : setPlanPanelOpen(true))}
        trailing={
          isChatGptProvider ? (
            <button
              type="button"
              className="chat-signout"
              onClick={() => void handleSignOut()}
            >
              <LogOut size={14} aria-hidden="true" />
              {t("chat.signOut")}
            </button>
          ) : null
        }
      />

      <div
        className={workbenchCovers ? "chat-layout is-workbench-sheet" : "chat-layout"}
      >
        <ChatSidebar {...sidebarProps} />
        <div className="chat-main">
          <div className="chat-transcript-frame">
          <div className="chat-transcript" ref={scrollRef} onScroll={handleTranscriptScroll}>
        <div className="chat-thread" ref={observeThread}>
          {/* What waits on the athlete here (R3), as a bar that jumps to each
              in turn: a question, a change to decide, a brief not yet a plan. */}
          {waitingIndices.length && !turnHere ? (
            <button
              type="button"
              className="chat-waiting-bar"
              onClick={() => {
                const target = waitingIndices[waitingCursor % waitingIndices.length];
                setWaitingCursor((value) => value + 1);
                withEntryRow(target, (row) =>
                  row.scrollIntoView({ block: "center", behavior: "smooth" })
                );
              }}
            >
              {/* No arrow: what waits is as often above the reader as below. */}
              {plural("chat.waiting", waitingCount)} · {t("chat.waitingJump")}
            </button>
          ) : null}
          {renderFrom > 0 ? (
            <TranscriptEarlier
              hidden={renderFrom}
              onReveal={revealEarlier}
              scrollRef={scrollRef}
            />
          ) : null}
          {nothingDrawn && !turnHere ? (
            <div className="chat-empty">
              <div className="chat-empty-icon">
                <MentorIcon size={36} aria-hidden="true" />
              </div>
              <h3>{t("chat.empty.title")}</h3>
              {/* Three things a conversation is for (R3), in place of eight
                  suggestions of equal weight — one of them a FIT download. A
                  plan starts on its brief, as AI Plan in the Library does. */}
              <div className="chat-intents">
                {emptyIntents().map((intent) => (
                  <section key={intent.key} className="chat-intent" aria-label={intent.title}>
                    <span className="chat-creation-kicker">{intent.title}</span>
                    {intent.prompts.map((prompt) => (
                      <button
                        key={prompt.text}
                        type="button"
                        className={prompt.plan ? "chat-suggestion is-plan" : "chat-suggestion"}
                        onClick={() => {
                          if (prompt.plan) {
                            setNewPlanSources({ activities: true, sleep: true, zones: true });
                            return;
                          }
                          composerRef.current?.setDraft(prompt.text);
                          composerRef.current?.focus();
                        }}
                      >
                        {prompt.text}
                        {prompt.detail ? <small>{prompt.detail}</small> : null}
                      </button>
                    ))}
                  </section>
                ))}
              </div>
              {/* Said once, where a conversation starts, rather than under
                  every turn of every conversation. */}
              <p className="chat-disclaimer">
                {t("chat.disclaimer")}
              </p>
            </div>
          ) : null}

          {withStreamingRow(timeline.map((entry, index) => {
            // Above the window: brought in by `TranscriptEarlier`. The row
            // stays in the list as a null so a row's index is still its entry's.
            if (index < renderFrom) return null;
            if (holdTurnCards && index >= turnStartRef.current && !isChatVisualEntry(entry)) {
              // Mounted by the settle, however the turn ends, so drawn as it is (`ChatRow`).
              settledEntriesRef.current.add(entry);
              return null;
            }
            if (!chatSettings.visualizationsEnabled && isChatVisualEntry(entry)) {
              return null;
            }
            // Drawn inside the answer that placed it.
            if (placedCharts.has(index)) return null;
            if (isAutomaticOutlineStep(timeline, index)) return null;
            // See `ChatRow`: every row a settle or a reload mounts is drawn as it is.
            const settled = settledEntriesRef.current.has(entry);

            if (index === failure?.replaces) return failureRow;
            if (entry.kind === "toolNotice") {
              return (
                <ChatRow
                  key={`tool-notice-${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-tool-notice">
                    {displayStoredNotice(entry.message)}
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "coachPrompt") {
              if (entry.prompt.answeredAt !== undefined) {
                // An answer that can still be changed: the last thing the
                // athlete said, so nothing asked since stands on it. A card
                // being changed stays up while its change is on its way.
                const changeable = streaming ? [] : changeableQuestionsAround(timeline, index);
                const changing =
                  changingAnswer?.sessionId === activeSessionId &&
                  changingAnswer.promptIds.includes(entry.prompt.promptId)
                    ? changeable
                    : [];
                if (changing.length) {
                  // Drawn once, at the first of its questions in the drawn window.
                  if (changing.find((at) => at >= renderFrom) !== index) return null;
                  const cancel = () => setChangingAnswer(null);
                  const prompts = questionsAt(timeline, changing);
                  const ids = prompts.map((prompt) => prompt.promptId);
                  return (
                    <ChatRow
                      key={`${entry.prompt.promptId}#change`}
                      settled={settled}
                      className="chat-row chat-row-assistant"
                      data-chat-entry-index={index}
                    >
                      <div className="chat-avatar chat-avatar-assistant">
                        <MentorIcon size={16} aria-hidden="true" />
                      </div>
                      <div className="chat-bubble chat-bubble-coach-prompt">
                        {prompts.length > 1 ? (
                          <CoachQuestionsCard
                            prompts={prompts}
                            picks={questionPicks}
                            disabled={streaming || exportingLatestActivity || retrying}
                            changing={{ onCancel: cancel }}
                            onPick={pickQuestion}
                            onSend={() => void changeAnswers(ids, questionPicks)}
                          />
                        ) : (
                          <CoachQuestionCard
                            prompt={entry.prompt}
                            disabled={streaming || exportingLatestActivity || retrying}
                            changing={{ pick: pickOf(entry.prompt), onCancel: cancel }}
                            onChoose={(choice) => void changeAnswers(ids, { [ids[0]!]: { choiceId: choice.id } })}
                            onAnswer={(words) => void changeAnswers(ids, { [ids[0]!]: { text: words } })}
                          />
                        )}
                      </div>
                    </ChatRow>
                  );
                }
                // Kept as one line rather than dropped: the question and what
                // was chosen are part of how the plan came to be, and the coach
                // reads them on every turn anyway.
                const chosen = entry.prompt.choices.find(
                  (choice) => choice.id === entry.prompt.selectedChoiceId
                );
                return (
                  <ChatRow
                    key={entry.prompt.promptId}
                    settled={settled}
                    className="chat-row chat-row-assistant chat-asked-line"
                    data-chat-entry-index={index}
                  >
                    <div className="chat-asked-row">
                      <span className="chat-asked-kicker">{t("chat.asked")}</span>
                      <span className="chat-asked-question">{entry.prompt.question}</span>
                      <span className={`chat-asked-answer${isSkipped(entry.prompt) ? " is-skipped" : ""}`}>
                        {isSkipped(entry.prompt) ? t("chat.prompt.skipped") : chosen?.label ?? entry.prompt.answer ?? ""}
                      </span>
                    </div>
                    {/* Outside the line's border, once, beside the last of the questions answered together. */}
                    {!retrying && changeable.at(-1) === index ? (
                      <button
                        type="button"
                        className="chat-local-action chat-asked-change"
                        onClick={() => startChangingAnswer(changeable)}
                      >
                        {t("chat.prompt.change")}
                      </button>
                    ) : null}
                  </ChatRow>
                );
              }
              const asked = waitingQuestionsAround(timeline, index);
              // A card of several questions is drawn once, at its first question
              // in the drawn window: one whose first question is above the
              // window's top still shows.
              if (asked.find((at) => at >= renderFrom) !== index) return null;
              if (asked.length > 1) {
                return (
                  <ChatRow
                    key={entry.prompt.promptId}
                    settled={settled}
                    className="chat-row chat-row-assistant"
                    data-chat-entry-index={index}
                  >
                    <div className="chat-avatar chat-avatar-assistant">
                      <MentorIcon size={16} aria-hidden="true" />
                    </div>
                    <div className="chat-bubble chat-bubble-coach-prompt">
                      <CoachQuestionsCard
                        prompts={questionsAt(timeline, asked)}
                        picks={questionPicks}
                        disabled={streaming || exportingLatestActivity}
                        onPick={pickQuestion}
                        onSend={() => void sendCoachAnswers(questionsAt(timeline, asked))}
                      />
                    </div>
                  </ChatRow>
                );
              }
              return (
                <ChatRow
                  key={entry.prompt.promptId}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                  data-chat-entry-index={index}
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-coach-prompt">
                    <CoachQuestionCard
                      prompt={entry.prompt}
                      disabled={streaming || exportingLatestActivity}
                      onChoose={(choice) =>
                        void handleCoachPromptChoice(entry.prompt, choice)
                      }
                      onAnswer={(words) => void handleCoachPromptWords(entry.prompt, words)}
                    />
                  </div>
                </ChatRow>
              );
            }

            // Drawn inside the question they belong to (R1): as a row of their
            // own they sat on the left, the question on the right.
            if ((entry.kind === "planRefs" || entry.kind === "scheduleRefs") && refsJoinQuestion(timeline, index)) {
              return null;
            }

            if (entry.kind === "planRefs") {
              return (
                <ChatRow
                  key={`refs#${index}`}
                  settled={settled}
                  className="chat-row chat-row-user chat-refs-row"
                  data-chat-entry-index={index}
                >
                  <span className="chat-asked-kicker">{t("chat.about")}</span>
                  {entry.refs.map((ref) => (
                    <RefChip
                      key={refKey(ref)}
                      text={`${ref.name}${ref.scope === "plan" ? "" : ` · ${ref.label}`}`}
                      open={refOpener(ref)}
                    />
                  ))}
                </ChatRow>
              );
            }

            if (entry.kind === "scheduleRefs") {
              return (
                <ChatRow
                  key={`scheduleRefs#${index}`}
                  settled={settled}
                  className="chat-row chat-row-user chat-refs-row"
                  data-chat-entry-index={index}
                >
                  <span className="chat-asked-kicker">{t("chat.about")}</span>
                  {entry.refs.map((ref) => (
                    <RefChip key={scheduleRefKey(ref)} text={ref.label} open={refOpener(ref)} />
                  ))}
                </ChatRow>
              );
            }

            if (entry.kind === "planBrief") {
              const brief = planBriefs[entry.artifactId];
              if (!brief) return null;
              return (
                <ChatRow
                  key={`brief:${entry.artifactId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                  data-chat-entry-index={index}
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <CoachBriefCard
                      brief={brief}
                      firstMonday={briefMonday}
                      sources={conversationSettings?.sources}
                      editing={editingBriefId === brief.artifactId}
                      onEdit={
                        // Once there is an outline the brief is settled: the
                        // outline is what is adjusted or redrawn from then on.
                        brief.outline || briefIsPlan(brief.artifactId)
                          ? undefined
                          : () => {
                              setBriefSave({ saving: false });
                              setEditingBriefId(brief.artifactId);
                            }
                      }
                      onDrawOutline={
                        brief.outline || briefOpenProblems(brief.request, conversationSettings?.sources).length
                          ? undefined
                          : () => void drawOutline(brief.artifactId)
                      }
                      onDiscard={briefIsPlan(brief.artifactId) ? undefined : () => setDiscardAsk(brief.artifactId)}
                      busy={streaming}
                    />
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "planOutline") {
              const brief = planBriefs[entry.artifactId];
              if (!brief?.outline) return null;
              if (outlineAnchors.get(entry.artifactId) !== index) {
                // Redrawn below: the artifact keeps one outline, the latest card draws it.
                return (
                  <ChatRow
                    key={`outline:${entry.artifactId}:${entry.outlineVersion}#${index}`}
                    settled={settled}
                    className="chat-row chat-row-assistant chat-asked-row chat-plan-event-row"
                    data-chat-entry-index={index}
                  >
                    <span className="chat-asked-kicker">{t("chat.outline")}</span>
                    <span className="chat-asked-question">v{entry.outlineVersion}</span>
                    <span className="chat-version-note">{t("chat.redrawnBelow")}</span>
                  </ChatRow>
                );
              }
              const outlined = brief as PlanBrief & { outline: NonNullable<PlanBrief["outline"]> };
              return (
                <ChatRow
                  key={`outline:${entry.artifactId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                  data-chat-entry-index={index}
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <CoachOutlineCard
                      brief={outlined}
                      busy={streaming}
                      editing={editingOutlineId === brief.artifactId}
                      written={briefIsPlan(brief.artifactId)}
                      blocked={briefOpenProblems(brief.request, conversationSettings?.sources)[0]}
                      onWriteSessions={() => void writeSessions(brief.artifactId)}
                      onAdjust={() => {
                        setOutlineSave({ saving: false });
                        setEditingOutlineId(brief.artifactId);
                      }}
                      onRedraw={(note) => void drawOutline(brief.artifactId, note)}
                    />
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "planEvent") {
              // A line where it happened, as the coach reads it; the card
              // below it already shows what the creation is now.
              const event = entry.event;
              const what = event.artifactType === "workout" ? t("chat.kind.workout") : t("chat.kind.plan");
              // Undo is a restore of the version this one replaced, offered
              // only while it is still the newest: after that, undoing it
              // would also undo whatever came since.
              const eventVersion = versionIndex.get(event.draftId);
              // The stored lines are English: a transcript is never translated.
              // Worked out again from the two versions, they read in the
              // language on screen; the stored ones stand in when a version
              // is not in hand.
              const fromDraft = event.fromVersion
                ? eventVersion?.siblings.find((version) => version.version === event.fromVersion)?.draftId
                : undefined;
              const before = fromDraft ? documentForDraft(fromDraft) : undefined;
              const after = documentForDraft(event.draftId);
              const changes = before && after ? planDiff(before, after).map((change) => change.text) : event.changes;
              const undoTo =
                api &&
                event.author === "athlete" &&
                event.fromVersion &&
                eventVersion?.latest &&
                !eventVersion.siblings.some((version) => version.uploadedAt)
                  ? eventVersion.siblings.filter((version) => version.version === event.fromVersion).at(-1)
                      ?.draftId
                  : undefined;
              const verb =
                event.action === "edited"
                  ? t("chat.event.edited")
                  : event.action === "restored"
                    ? t("chat.event.restored")
                    : event.action === "imported"
                      ? t("chat.event.imported")
                      : t("chat.event.deleted");
              return (
                <ChatRow
                  key={`${event.eventId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant chat-asked-row chat-plan-event-row"
                  data-chat-entry-index={index}
                >
                  <span className="chat-asked-kicker">{what}</span>
                  <span className="chat-asked-question">{event.name}</span>
                  {/* One line (R2): the first change and how many more, the
                      whole list on hover and in the Workbench's Versions. It
                      used to print every change, wrapping over three lines. */}
                  <span className="chat-version-note" title={changes?.join("\n")}>
                    {verb}
                    {changes?.length ? ` · ${changes[0]}` : ""}
                    {changes && changes.length > 1 ? ` · ${t("chat.event.more", { n: changes.length - 1 })}` : ""}
                  </span>
                  <button
                    type="button"
                    className="chat-local-action chat-plan-event-view"
                    onClick={() => openCreation(event.draftId)}
                  >
                    {t("chat.view")}
                  </button>
                  {undoTo ? (
                    <button
                      type="button"
                      className="chat-local-action chat-plan-event-undo"
                      onClick={() => void handleRestoreVersion(undoTo)}
                    >
                      {t("chat.undo")}
                    </button>
                  ) : null}
                </ChatRow>
              );
            }

            if (entry.kind === "planDraft") {
              // Removed by the athlete: the entry stays so the saved array
              // keeps its length, but nothing draws it.
              if (entry.draft.removedAt) {
                return null;
              }
              const draft = entry.draft;
              const versionInfo = versionIndex.get(draft.draftId);
              // An older version folds to a line: the newest one below it is
              // the card with buttons, and two full copies of one plan read as
              // two plans.
              if (versionInfo && !versionInfo.latest) {
                // One action, one line (R2): a version an edit, a restore or an
                // import made already has that event's line just before it.
                if (eventedDraftIds.has(draft.draftId)) return null;
                return (
                  <ChatRow
                    key={`${draft.draftId}#${index}`}
                    settled={settled}
                    className="chat-row chat-row-assistant chat-asked-row chat-version-row"
                    data-chat-entry-index={index}
                  >
                    <span className="chat-asked-kicker">
                      {draft.artifactType === "workout" ? t("chat.kind.workout") : t("chat.kind.plan")}
                    </span>
                    <span className="chat-asked-question">{draft.name}</span>
                    <span className="chat-version-note">{versionLine(versionInfo)}</span>
                    <button
                      type="button"
                      className="chat-local-action chat-plan-event-view"
                      onClick={() => openCreation(draft.draftId)}
                    >
                      {t("chat.view")}
                    </button>
                  </ChatRow>
                );
              }
              const documentKey = `${draft.draftId}:${draft.editedAt ?? 0}`;
              // One copy at every window width, and nothing measured: the
              // copy that used to live here was chosen by a width test, and
              // that test also decided whether the Creations button existed.
              return (
                <ChatRow
                  key={`${draft.draftId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                  data-chat-entry-index={index}
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <CoachCreationCard
                      draft={draft}
                      onJump={() => {
                        stickToEndRef.current = false;
                      }}
                      version={versionInfo?.version}
                      editing={draft.draftId === editingPlanDraftId || draft.draftId === editingWorkoutDraftId}
                      document={planDocuments[documentKey] ?? undefined}
                      uploading={uploadingDraftId === draft.draftId}
                      uploaded={uploadedPlans[draft.draftId]}
                      onUpload={(destination, scheduleDate, keepInLibrary, options) =>
                        void handleUploadPlanDraft(
                          draft.draftId,
                          destination,
                          scheduleDate,
                          keepInLibrary,
                          options
                        )
                      }
                      onCoros={isOnCoros(versionInfo)}
                      calendar={calendarOf(draft.draftId)}
                      onCalendar={api ? () => setCalendarFor(draft.draftId) : undefined}
                      onEdit={
                        api && (draft.artifactType !== "workout" || documentOf(draft))
                          ? () => void openCreationEditor(draft.draftId)
                          : undefined
                      }
                      onOpen={() => {
                        openCreation(draft.draftId);
                      }}
                      onOpenSession={(entryId) => openCreation(draft.draftId, entryId)}
                    />
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "workoutDelete") {
              return (
                <ChatRow
                  key={entry.preview.requestId}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <DeletePreviewCard preview={entry.preview} />
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "scheduleChange") {
              const changeSet = scheduleChanges[entry.changeSetId];
              if (!changeSet) return null;
              const busyLine = applyingChange?.changeSetId === entry.changeSetId ? applyingChange.lineId : null;
              return (
                // Position as well as id, as the preview rows key: a merged-in duplicate must not collapse.
                <ChatRow
                  key={`scheduleChange:${entry.changeSetId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                  data-chat-entry-index={index}
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <CoachScheduleChangeCard
                      changeSet={changeSet}
                      busyLine={busyLine}
                      disabled={Boolean(applyingChange) || streaming}
                      since={sincePrevious[entry.changeSetId]}
                      context={athlete}
                      onApply={(lineId) => void settleScheduleChange(entry.changeSetId, lineId, true)}
                      onDismiss={(lineId) => void settleScheduleChange(entry.changeSetId, lineId, false)}
                      onView={
                        api
                          ? (line) => {
                              const views = lineViews(line);
                              setViewedWorkout({
                                views,
                                eyebrow: lineViewEyebrow(line),
                                // What the line would write is the news; set against the session it acts on where both can be read.
                                initialView: line.workout ? "proposed" : undefined,
                                compare: lineCompare(views, line)
                              });
                            }
                          : undefined
                      }
                    />
                  </div>
                </ChatRow>
              );
            }

            if (isChatVisualEntry(entry)) {
              return (
                // Position as well as id. A `previewId` is unique by
                // construction and duplicates are always a bug elsewhere — but
                // this list also renders rows merged in from another machine,
                // and React's answer to a repeated key is to drop or duplicate
                // the row rather than to show what the transcript holds. The
                // id still carries identity across an in-place upsert, which is
                // what it is here for.
                <ChatRow
                  key={`${entry.preview.previewId}#${index}`}
                  settled={settled}
                  className="chat-row chat-row-assistant"
                >
                  <div className="chat-avatar chat-avatar-assistant">
                    <MentorIcon size={16} aria-hidden="true" />
                  </div>
                  <div className="chat-bubble chat-bubble-plan">
                    <ChartCard entry={entry} />
                  </div>
                </ChatRow>
              );
            }

            if (entry.kind === "automationSilent") {
              return (
                <AnalysisNoticeChip
                  key={`analysis-silent-${index}`}
                  marker={entry.automation}
                  at={entry.at}
                  index={index}
                  highlighted={highlightedChatEntryIndex === index}
                  settled={settled}
                />
              );
            }

            if (entry.kind === "automationStopped") {
              return (
                <AnalysisNoticeChip
                  key={`analysis-stopped-${index}`}
                  marker={entry.automation}
                  at={entry.at}
                  index={index}
                  highlighted={highlightedChatEntryIndex === index}
                  settled={settled}
                  stopped
                />
              );
            }

            if (entry.kind === "opaque") {
              return null;
            }

            if (entry.kind === "branchedFrom") {
              // A conversation deleted since has nothing to open.
              const original = sessions.some((session) => session.id === entry.sessionId);
              return (
                <div key={`branched-from-${index}`} className="chat-branched-from" data-chat-entry-index={index}>
                  <GitBranch size={13} aria-hidden="true" />
                  <span>{t("chat.branch.from", { title: displaySessionTitle(entry.title) })}</span>
                  {original ? (
                    <button type="button" onClick={() => void loadSession(entry.sessionId)}>
                      {t("chat.branch.open")}
                    </button>
                  ) : null}
                </div>
              );
            }

            // 5.6: the synthetic user turn an analysis sends is stored with
            // role "user", but it was never typed by the athlete — showing it as
            // their bubble would misattribute the playbook to them.
            if (entry.automation && entry.role === "user") {
              return (
                <AnalysisPromptChip
                  key={`message-${index}`}
                  marker={entry.automation}
                  prompt={entry.content}
                  index={index}
                  highlighted={highlightedChatEntryIndex === index}
                  settled={settled}
                />
              );
            }

            const hiddenTurn = hiddenAt(index);
            // Drawn while the question it opened on is still the last one, in
            // the words it opened on; it closes once the edit has gone through.
            const editing =
              entry.role === "user" &&
              editingQuestion?.index === index &&
              editingQuestion.ref.content === entry.content &&
              turns.at(-1)?.question === index
                ? editingQuestion
                : null;
            const row = editing ? (
              <ChatRow
                key={`message-${index}`}
                settled={settled}
                className="chat-row chat-row-user"
                data-chat-entry-index={index}
              >
                <QuestionEditor
                  initial={entry.content}
                  busy={retrying}
                  onCancel={() => setEditingQuestion(null)}
                  onSave={(text) => {
                    void askLastTurnAgain({ text, ref: editing.ref }).then((done) => {
                      if (done) setEditingQuestion((current) => (current === editing ? null : current));
                    });
                  }}
                />
              </ChatRow>
            ) : (
              <ChatRow
                key={`message-${index}`}
                settled={settled}
                className={`chat-row chat-row-${entry.role}${
                  highlightedChatEntryIndex === index
                    ? " is-chat-jump-target"
                    : ""
                }${hiddenTurn ? " is-hidden-turn" : ""}`}
                data-chat-entry-index={index}
              >
                <div className={`chat-avatar chat-avatar-${entry.role}`}>
                  {entry.role === "assistant" ? (
                    <MentorIcon size={16} aria-hidden="true" />
                  ) : (
                    <User size={16} aria-hidden="true" />
                  )}
                </div>
                <div
                  className={`chat-bubble${
                    placedAnswers.get(index)?.charts.size ? " chat-bubble-with-charts" : ""
                  }`}
                >
                  {entry.automation ? (
                    <AnalysisAttribution marker={entry.automation} />
                  ) : null}
                  {entry.role === "assistant" ? (
                    <>
                      {entry.reasoningSummary ? (
                        <ThinkingDisclosure content={entry.reasoningSummary} />
                      ) : null}
                      <AnswerBody
                        content={displayStoredNotice(answerParts.get(index)?.text ?? entry.content)}
                        placement={placedAnswers.get(index)}
                      />
                      {index === lastAnswerIndex && !turnHere ? (
                        <NextSteps
                          steps={answerParts.get(index)?.steps ?? []}
                          disabled={streaming || !api}
                          onPick={(text) => void sendMessage(text, undefined, [])}
                        />
                      ) : null}
                      {/* Where the answer came from and what it cost, as one
                          quiet line under it rather than two rows of pills,
                          and what can be done to it. */}
                      <div className="chat-answer-foot">
                        <MessageTime at={entry.at} />
                        {entry.source ? <SourceBadge source={entry.source} /> : null}
                        <TurnActions
                          copyText={() =>
                            displayStoredNotice(stripChartPlaceholders(answerParts.get(index)?.text ?? entry.content))
                          }
                          hidden={hiddenAt(index)}
                          onToggleHidden={toggleHiddenAt(index)}
                          onBranch={branchAt(index)}
                          onDelete={deleteTurnAt(index)}
                        />
                        <TurnCostFooter usage={entry.usage} model={entry.model} />
                      </div>
                    </>
                  ) : (
                    <>
                      <QuestionRefs
                        timeline={timeline}
                        index={index}
                        onOpen={openCreation}
                        openerOf={refOpener}
                        sportOf={(ref) =>
                          ref.scope === "session"
                            ? planRefPreview(ref, documentForDraft(ref.draftId), unitSystem, athlete, athletePending).sport
                            : undefined
                        }
                      />
                      <QuestionText text={displayStepText(entry.content)} />
                    </>
                  )}
                </div>
                {entry.role === "user" ? <MessageTime at={entry.at} /> : null}
                {/* Last in the row, which runs right to left: beside the time. */}
                {entry.role === "user" ? (
                  <TurnActions
                    copyText={() => displayStepText(entry.content)}
                    onEdit={editAt(index)}
                    onDelete={deleteTurnAt(index)}
                  />
                ) : null}
              </ChatRow>
            );
            // Said once, above the question, rather than on every row of the
            // turn. The row is always in a fragment, label or not: a row that
            // changed element type as its turn was hidden or shown would mount
            // again, and fade in from nothing (see `ChatRow`).
            const show = hiddenTurn && entry.role === "user" ? toggleHiddenAt(index) : undefined;
            return (
              <Fragment key={`message-${index}`}>
                {hiddenTurn && entry.role === "user" ? (
                  <div className="chat-hidden-turn-label">
                    <EyeOff size={13} aria-hidden="true" />
                    {t("chat.turn.hidden")}
                    {show ? (
                      <button type="button" onClick={show}>
                        {t("chat.turn.show")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {row}
              </Fragment>
            );
          }))}

          {/* Same avatar and bubble as the persisted answer this becomes, so
              the reload at the end of the run does not make the row jump. */}
          {liveAnalysis ? (
            <div className="chat-row chat-row-assistant">
              <div className="chat-avatar chat-avatar-assistant">
                <MentorIcon size={16} aria-hidden="true" />
              </div>
              <div className="chat-bubble chat-bubble-streaming">
                <span className="chat-analysis-attribution">
                  <Zap size={12} aria-hidden="true" />
                  {liveAnalysis.name}
                  <span className="chat-analysis-attribution-trigger">
                    · {t("chat.runningNow")}
                  </span>
                </span>
                {liveAnalysisText ? (
                  <>
                    <AssistantMarkdown content={liveAnalysisText} streaming />
                    {liveAnalysisText.trim() ? <RespondingIndicator /> : null}
                  </>
                ) : (
                  <div className="chat-stream-pending">
                    <span className="chat-stream-status">
                      {t("chat.readingTraining")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {exportingLatestActivity ? (
            <div className="chat-row chat-row-assistant">
              <div className="chat-avatar chat-avatar-assistant">
                <FileDown size={16} aria-hidden="true" />
              </div>
              <div className="chat-bubble">{t("chat.export.preparing")}</div>
            </div>
          ) : null}
        </div>
      </div>
          <QuestionRail questions={railQuestions} active={railActive} onJump={onRailJump} />
          </div>

          <ChatComposer
            ref={composerRef}
            providerControls={providerControls}
            attachments={
              composerRefs.length ? <ComposerRefs refs={composerRefs} /> : null
            }
            placeholder={refPlaceholder(composerRefs.map((item) => item.preview))}
            onOpenSettings={() => openSettings()}
            initialDraft={composerDraftRef.current}
            apiAvailable={Boolean(api)}
            streaming={turnHere}
            blockedReason={turnElsewhere ? answeringElsewhere : undefined}
            onBlocked={() => onMessage?.(answeringElsewhere)}
            exportingLatestActivity={exportingLatestActivity}
            waitingForCoachAnswer={waitingForCoachAnswer}
            isLocalProvider={isLocalProvider}
            localModelConfigured={localModelConfigured}
            onDraftChange={handleComposerDraftChange}
            onSend={sendMessage}
            onStop={handleStop}
            stopping={stopping}
          />
        </div>
        {workbenchOpen ? (
          <Suspense fallback={null}>
            <CoachCanvas
              api={api}
              artifactId={openCreationId}
              pickedSession={openCreationSession}
              creations={listedCreations}
              cards={planDrafts}
              versionIndex={versionIndex}
              documentFor={documentForDraft}
              uploadingDraftId={uploadingDraftId}
              editingDraftId={editingPlanDraftId ?? editingWorkoutDraftId}
              planSportStyle={planSportStyle}
              onOpen={(draftId) => openCreation(draftId)}
              onCloseList={closeWorkbench}
              onCloseDetails={() => {
                setPlanPanelOpen(true);
                setOpenCreationId(null);
              }}
              onUpload={(draftId, destination, scheduleDate, keepInLibrary, options) =>
                void handleUploadPlanDraft(draftId, destination, scheduleDate, keepInLibrary, options)
              }
              onEdit={api ? (draftId) => void openCreationEditor(draftId) : undefined}
              onRestore={api ? (draftId) => void handleRestoreVersion(draftId) : undefined}
              onRemove={(draftId) => {
                handleRemovePlanDraft(draftId);
                setOpenCreationId(null);
              }}
              onViewInChat={(draftId) => {
                // The card is in the conversation beside the Workbench; on a
                // narrow window the Workbench covers it, so it steps aside.
                if (workbenchCovers) closeWorkbench();
                handleScrollToPlanChat(draftId);
              }}
              onCalendar={api ? (draftId) => setCalendarFor(draftId) : undefined}
              calendarOf={calendarOf}
              onAsk={(ref) => {
                // Beside the Workbench the composer is live (R2): the chip goes
                // there and nothing closes. Under the sheet, which covers the
                // composer too (UAT), the sheet steps aside to show it.
                addRef(ref);
                if (workbenchCovers) closeWorkbench();
                requestAnimationFrame(() => composerRef.current?.focus());
              }}
            />
          </Suspense>
        ) : null}
      </div>
      {settingsModal}
      {contextHistoryDialog}
      {turnHiding && turnHiding.sessionId === activeSessionId ? (
        <HideTurnDialog
          hidden={turnHiding.hidden}
          summaryModel={turnHiding.summaryModel}
          busy={turnHiding.busy}
          onConfirm={(rewriteSummary) => void confirmTurnHiding(rewriteSummary)}
          onCancel={() => setTurnHiding(null)}
        />
      ) : null}
      {turnDeletion && turnDeletion.sessionId === activeSessionId ? (
        <DeleteTurnDialog
          description={turnDeletion.description}
          busy={turnDeletion.busy}
          onConfirm={(options) => void confirmDeleteTurn(options)}
          onCancel={() => setTurnDeletion(null)}
        />
      ) : null}
      {/* Held until a conversation is open: Coach mounting for the first time
          from the Calendar opens its newest one, and a pick made before that
          landed would be switched away from under the athlete. */}
      {askPending && askPending.picked === undefined && activeSessionId ? (
        <CoachAskPicker
          subject={askPickerSubject(askPending.request)}
          sessions={sessions}
          suggestedId={askPending.suggestedId}
          activeId={activeSessionId}
          onPick={(sessionId) => void askIn(sessionId)}
          onCancel={() => setAskPending(null)}
        />
      ) : null}
      <McpSessionPrompt
        servers={mcpPrompt}
        busy={mcpPromptBusy}
        onSkip={() => void handleMcpPromptSkip()}
        onLater={handleMcpPromptLater}
        onAuthorize={() => void handleMcpPromptAuthorize()}
      />
      {editingBriefId && planBriefs[editingBriefId] && conversationSettings ? (
        <Suspense fallback={null}>
          <CoachBriefEditor
            request={planBriefs[editingBriefId]!.request}
            firstMonday={briefMonday}
            sources={conversationSettings.sources}
            saving={briefSave.saving}
            error={briefSave.error}
            onSourcesChange={(sources) => updateConversationSettings({ ...conversationSettings, sources })}
            onSave={(request) => void saveBrief(editingBriefId, request)}
            onClose={() => setEditingBriefId(null)}
          />
        </Suspense>
      ) : null}
      {newPlanSources ? (
        // "Start a training plan…" from the empty conversation (R3): the same
        // brief screen AI Plan opens in the Library, and the same way on.
        <Suspense fallback={null}>
          <CoachBriefEditor
            mode="new"
            request={defaultPlanBriefRequest(firstPlanMonday())}
            firstMonday={firstPlanMonday()}
            sources={newPlanSources}
            onSourcesChange={setNewPlanSources}
            onSave={(request) => {
              const sources = newPlanSources;
              setNewPlanSources(null);
              void startPlanConversation({ request, sources });
            }}
            onClose={() => setNewPlanSources(null)}
          />
        </Suspense>
      ) : null}
      {editingOutlineId && planBriefs[editingOutlineId]?.outline ? (
        <Suspense fallback={null}>
          <CoachOutlineEditor
            brief={planBriefs[editingOutlineId] as PlanBrief & { outline: NonNullable<PlanBrief["outline"]> }}
            saving={outlineSave.saving}
            error={outlineSave.error}
            onSave={(outline) => void saveOutline(editingOutlineId, outline)}
            onClose={() => setEditingOutlineId(null)}
          />
        </Suspense>
      ) : null}
      {redrawAsk && planBriefs[redrawAsk]?.outline
        ? createPortal(
            <ConfirmDialog
              title={t("chat.redraw.title")}
              description={t("chat.redraw.body")}
              cancelLabel={t("chat.redraw.keep")}
              confirmLabel={t("chat.redraw.confirm")}
              onConfirm={() => {
                const artifactId = redrawAsk;
                setRedrawAsk(null);
                void drawOutline(artifactId);
              }}
              onCancel={() => setRedrawAsk(null)}
            />,
            document.body
          )
        : null}
      {discardAsk && planBriefs[discardAsk]
        ? createPortal(
            <ConfirmDialog
              title={t("chat.brief.discardTitle")}
              description={t("chat.brief.discardBody")}
              cancelLabel={t("chat.brief.keep")}
              confirmLabel={t("chat.brief.discard")}
              danger
              onConfirm={() => {
                const artifactId = discardAsk;
                setDiscardAsk(null);
                void discardBrief(artifactId);
              }}
              onCancel={() => setDiscardAsk(null)}
            />,
            document.body
          )
        : null}
      {aiSheetOpen ? (
        <Suspense fallback={null}>
          <ConversationAiSheet
            chatSettings={chatSettings}
            runtime={effectiveRuntime}
            readiness={aiReadiness}
            claudeStatus={claudeStatus}
            conversation={conversationSettings ?? undefined}
            onChange={changeConversationRuntime}
            onConversationChange={updateConversationSettings}
            onClose={() => setAiSheetOpen(false)}
            onOpenCoachSettings={() => {
              setAiSheetOpen(false);
              openSettings();
            }}
            onOpenProviders={() => {
              setAiSheetOpen(false);
              setProvidersOpen(true);
            }}
          />
        </Suspense>
      ) : null}
      {/* Portalled: inside `.chat-view` it would wear Coach's grey accent
          and surface, where Settings opens it in the app's own. */}
      {providersOpen
        ? createPortal(
            <CoachModelsModal
              api={api}
              open
              onClose={() => {
                setProvidersOpen(false);
                setAiSheetOpen(true);
              }}
              onChange={reloadCoachSettings}
            />,
            document.body
          )
        : null}
      {api && calendarFor ? (
        <Suspense fallback={null}>
          <CoachCalendarDialog
            api={api}
            draftId={calendarFor}
            saved={Boolean(
              planDrafts.find((draft) => draft.draftId === calendarFor)?.uploadedAt ||
                planDrafts.find((draft) => draft.draftId === calendarFor)?.uploadResult ||
                uploadedPlans[calendarFor]
            )}
            onSave={async () => {
              const result = await handleUploadPlanDraft(calendarFor, "nativePlan");
              return Boolean(result && !result.conflict);
            }}
            onClose={() => setCalendarFor(null)}
            onAdded={() => {
              setCalendarFor(null);
              setCalendarRead((value) => value + 1);
            }}
            onError={onError}
          />
        </Suspense>
      ) : null}
      {api && viewedWorkout ? (
        <Suspense fallback={null}>
          <WorkoutViewModal
            api={api}
            views={viewedWorkout.views}
            initialView={viewedWorkout.initialView}
            compare={viewedWorkout.compare}
            eyebrow={viewedWorkout.eyebrow}
            onClose={() => setViewedWorkout(null)}
          />
        </Suspense>
      ) : null}
      {corosConflict ? (
        <Suspense fallback={null}>
          <CorosConflictDialog
            name={corosConflict.name}
            onOverwrite={() =>
              void handleUploadPlanDraft(corosConflict.draftId, "nativePlan", undefined, undefined, {
                overwrite: true,
                updateCalendar: corosConflict.updateCalendar
              })
            }
            onSaveAsNew={() =>
              void handleUploadPlanDraft(corosConflict.draftId, "nativePlan", undefined, undefined, { asNew: true })
            }
            onCancel={() => setCorosConflict(null)}
          />
        </Suspense>
      ) : null}
      {api && editingPlanDraftId ? (
        <Suspense fallback={null}>
          <CoachPlanEditor
            api={api}
            draftId={editingPlanDraftId}
            onSaved={handlePlanDraftEdited}
            onClose={() => setEditingPlanDraftId(null)}
            onError={onError}
          />
        </Suspense>
      ) : null}
      {api && editingWorkout?.entries[0]?.source ? (
        <Suspense fallback={null}>
          <CoachWorkoutEditor
            api={api}
            draft={editingWorkout}
            workout={editingWorkout.entries[0].source}
            onSaved={handlePlanDraftEdited}
            onClose={() => setEditingWorkoutDraftId(null)}
            onError={onError}
          />
        </Suspense>
      ) : null}
      {/* An analysis's model picker is three components down; the context
          hands it the lists this screen has read. */}
      <ModelOptionsContext.Provider value={modelOptionsFor}>
        <AnalysesModal
          api={api}
          target={analysisTarget}
          provider={chatSettings.provider}
          onChanged={() => setAnalysesVersion((value) => value + 1)}
          onClose={() => {
            setAnalysisTarget(null);
            // Catch-all: anything the modal changed is reflected on close, even
            // a path that forgot to report itself.
            setAnalysesVersion((value) => value + 1);
          }}
          onOpenConversation={(sessionId) => void openRunConversation(sessionId)}
        />
      </ModelOptionsContext.Provider>
    </div>
  );
}
