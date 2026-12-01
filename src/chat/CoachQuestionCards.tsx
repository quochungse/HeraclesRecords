import { useState, type KeyboardEvent, type ReactNode } from "react";
import { MessageCircle, PencilLine, Send } from "lucide-react";
import type { CoachInputChoice, CoachInputPrompt } from "../../electron/types";
import { t } from "../i18n/core";
import { useI18n } from "../i18n/useI18n";
import { isPicked, type QuestionPick } from "./coachQuestions";

/**
 * Words of the athlete's own, in place under a question's choices: a field that
 * reads as one (a pencil, a placeholder, an input's ground), not a link to the
 * composer. With `onSubmit` it sends on Enter or its arrow — a single question
 * is answered from here; on a card of several the words wait for Send.
 * Enter while an input method is composing (Vietnamese Telex) is the IME's,
 * not a send.
 */
function AnswerField({
  questionId,
  value,
  disabled,
  onChange,
  onSubmit
}: {
  /** The question's heading, which names the field: on a card of several, each field is its question's. */
  questionId: string;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
  onSubmit?: () => void;
}) {
  return (
    <label className="chat-coach-prompt-field">
      <PencilLine size={14} aria-hidden="true" />
      <input
        type="text"
        value={value}
        placeholder={t("chat.composer.anotherAnswer")}
        aria-labelledby={questionId}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (onSubmit && event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSubmit();
          }
        }}
      />
      {onSubmit ? (
        <button
          type="button"
          className="chat-coach-prompt-field-send"
          aria-label={t("chat.composer.send")}
          disabled={disabled || !value.trim()}
          onClick={onSubmit}
        >
          <Send size={14} aria-hidden="true" />
        </button>
      ) : null}
    </label>
  );
}

/**
 * One of Coach's answers. `selected` on a card of several questions, where a
 * press picks and a second press unpicks, and on an answer being changed, to
 * mark the one given; otherwise on a single question a press is the answer,
 * an action rather than a toggle, so it carries no pressed state.
 */
function ChoiceButton({
  choice,
  recommended,
  selected,
  disabled,
  onClick
}: {
  choice: CoachInputChoice;
  recommended: boolean;
  selected?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`chat-coach-prompt-choice${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
    >
      <span>
        {choice.label}
        {recommended ? <em>{t("chat.prompt.recommended")}</em> : null}
      </span>
      {choice.description ? <small>{choice.description}</small> : null}
    </button>
  );
}

/** An answer already given, being changed: the way back to it. */
export interface ChangingAnswer {
  onCancel: () => void;
}

/**
 * Under a card whose answer is being changed: what answering again does to
 * Coach's reply, and Cancel. On a card of several, Send sits beside it.
 */
function ChangeFoot({
  disabled,
  onCancel,
  children
}: {
  disabled: boolean;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <footer className="chat-coach-prompt-foot">
      <span>{t("chat.turn.editNote")}</span>
      <button type="button" className="chat-plan-review" disabled={disabled} onClick={onCancel}>
        {t("common.cancel")}
      </button>
      {children}
    </footer>
  );
}

/** Escape on a card being changed leaves the answer as it was. */
function cancelOnEscape(changing: ChangingAnswer | undefined) {
  return changing
    ? (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          changing.onCancel();
        }
      }
    : undefined;
}

/**
 * One question: a press on a choice, or words in the field, answers it at
 * once. `changing` draws it again over an answer already given, with that
 * answer marked.
 */
export function CoachQuestionCard({
  prompt,
  disabled,
  changing,
  onChoose,
  onAnswer
}: {
  prompt: CoachInputPrompt;
  disabled: boolean;
  /** With what was picked, marked on the card. */
  changing?: ChangingAnswer & { pick?: QuestionPick };
  onChoose: (choice: CoachInputChoice) => void;
  onAnswer: (words: string) => void;
}) {
  useI18n();
  const [words, setWords] = useState(changing?.pick?.text ?? "");
  const answer = () => {
    const text = words.trim();
    if (text && !disabled) onAnswer(text);
  };
  return (
    <section
      className="chat-coach-prompt"
      aria-labelledby={`coach-prompt-${prompt.promptId}`}
      onKeyDown={cancelOnEscape(changing)}
    >
      <header className="chat-coach-prompt-header">
        <span className="chat-coach-prompt-status">
          <MessageCircle size={14} aria-hidden="true" />
          {changing ? t("chat.prompt.changing") : t("chat.prompt.waiting")}
        </span>
        <h4 id={`coach-prompt-${prompt.promptId}`}>{prompt.question}</h4>
      </header>
      <div className="chat-coach-prompt-choices" role="group" aria-label={t("chat.prompt.choices")}>
        {prompt.choices.map((choice, index) => (
          <ChoiceButton
            key={choice.id}
            choice={choice}
            recommended={index === 0}
            selected={changing ? changing.pick?.choiceId === choice.id : undefined}
            disabled={disabled}
            onClick={() => onChoose(choice)}
          />
        ))}
      </div>
      {prompt.allowCustom ? (
        <AnswerField
          questionId={`coach-prompt-${prompt.promptId}`}
          value={words}
          disabled={disabled}
          onChange={setWords}
          onSubmit={answer}
        />
      ) : null}
      {changing ? <ChangeFoot disabled={disabled} onCancel={changing.onCancel} /> : null}
    </section>
  );
}

/**
 * Coach's questions asked together, as one card: each picked or answered in
 * words, changed freely, then sent in one turn. What is left blank is skipped
 * — the coach goes on with its own assumption — so Send waits only for one
 * answer, not for all of them.
 */
export function CoachQuestionsCard({
  prompts,
  picks,
  disabled,
  changing,
  onPick,
  onSend
}: {
  prompts: CoachInputPrompt[];
  picks: Readonly<Record<string, QuestionPick>>;
  disabled: boolean;
  /** Drawn again over answers already given, which `picks` starts from. */
  changing?: ChangingAnswer;
  onPick: (promptId: string, pick: QuestionPick | undefined) => void;
  onSend: () => void;
}) {
  useI18n();
  const answered = prompts.filter((prompt) => isPicked(picks[prompt.promptId])).length;
  const status = changing ? t("chat.prompt.changing") : t("chat.prompt.waitingMany");
  const send = (
    <button type="button" className="chat-plan-upload" disabled={disabled || answered === 0} onClick={onSend}>
      {t("chat.prompt.send")}
    </button>
  );
  return (
    <section className="chat-coach-prompt" aria-label={status} onKeyDown={cancelOnEscape(changing)}>
      <header className="chat-coach-prompt-header">
        <span className="chat-coach-prompt-status">
          <MessageCircle size={14} aria-hidden="true" />
          {status}
        </span>
      </header>
      <ol className="chat-coach-prompt-list">
        {prompts.map((prompt, position) => {
          const pick = picks[prompt.promptId];
          return (
            <li key={prompt.promptId} className="chat-coach-prompt-item">
              <h4 id={`coach-prompt-${prompt.promptId}`}>
                <span className="chat-coach-prompt-number">{position + 1}</span>
                {prompt.question}
              </h4>
              <div
                className="chat-coach-prompt-choices"
                role="group"
                aria-labelledby={`coach-prompt-${prompt.promptId}`}
              >
                {prompt.choices.map((choice, index) => {
                  const selected = pick?.choiceId === choice.id;
                  return (
                    <ChoiceButton
                      key={choice.id}
                      choice={choice}
                      recommended={index === 0}
                      selected={selected}
                      disabled={disabled}
                      onClick={() => onPick(prompt.promptId, selected ? undefined : { choiceId: choice.id })}
                    />
                  );
                })}
              </div>
              {prompt.allowCustom ? (
                <AnswerField
                  questionId={`coach-prompt-${prompt.promptId}`}
                  value={pick?.choiceId ? "" : pick?.text ?? ""}
                  disabled={disabled}
                  onChange={(text) => onPick(prompt.promptId, text ? { text } : undefined)}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
      {changing ? (
        <ChangeFoot disabled={disabled} onCancel={changing.onCancel}>
          {send}
        </ChangeFoot>
      ) : (
        <footer className="chat-coach-prompt-foot">
          <span>
            {t("chat.prompt.progress", { answered, total: prompts.length })}
            {answered < prompts.length ? ` · ${t("chat.prompt.skipNote")}` : ""}
          </span>
          {send}
        </footer>
      )}
    </section>
  );
}
