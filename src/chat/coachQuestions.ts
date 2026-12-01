import type { CoachInputPrompt } from "../../electron/types";
import type { ChatEntry } from "./chatTypes";

/**
 * Coach's questions asked in one call (up to three, `request_coach_input`) sit
 * side by side in the transcript, each its own `coachPrompt` entry. While they
 * wait they are one card, picked one by one and sent together; the answers go
 * back in one turn (`toWireMessages` numbers them). A question left without a
 * pick is closed as skipped: answered at the same moment, with no words.
 *
 * Nothing here is a new stored field — an answer is the entry's own `answer`,
 * `selectedChoiceId` and `answeredAt` — so a build that knows only single
 * questions reads every one of them.
 */

/** What the athlete has picked on a waiting question: a choice, or words of their own. */
export interface QuestionPick {
  choiceId?: string;
  text?: string;
}

export function isPicked(pick: QuestionPick | undefined): boolean {
  return Boolean(pick?.choiceId || pick?.text?.trim());
}

function isWaiting(entry: ChatEntry | undefined): entry is Extract<ChatEntry, { kind: "coachPrompt" }> {
  return entry?.kind === "coachPrompt" && entry.prompt.answeredAt === undefined;
}

/** The indices of the waiting questions asked with the one at `index`, in order; none if it is not waiting. */
export function waitingQuestionsAround(entries: readonly ChatEntry[], index: number): number[] {
  if (!isWaiting(entries[index])) return [];
  let start = index;
  while (isWaiting(entries[start - 1])) start -= 1;
  const indices: number[] = [];
  for (let at = start; isWaiting(entries[at]); at += 1) indices.push(at);
  return indices;
}

/** The last waiting question's group — what words typed in the composer now answer, or close. */
export function lastWaitingQuestions(entries: readonly ChatEntry[]): number[] {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (isWaiting(entries[index])) return waitingQuestionsAround(entries, index);
  }
  return [];
}

/** A question with its pick written in: the choice's response or the athlete's words, or skipped. */
export function answerQuestion(prompt: CoachInputPrompt, pick: QuestionPick | undefined, at: number): CoachInputPrompt {
  const { selectedChoiceId: _previous, ...rest } = prompt;
  const choice = pick?.choiceId ? prompt.choices.find((option) => option.id === pick.choiceId) : undefined;
  return {
    ...rest,
    answer: choice ? choice.response : pick?.text?.trim() ?? "",
    answeredAt: at,
    ...(choice ? { selectedChoiceId: choice.id } : {})
  };
}

/**
 * The entries with these questions answered from their picks, all at one
 * moment — the moment that says, on the wire, they were answered together.
 * Named by id, not position: what a card was drawn from may have moved by the
 * time it is sent.
 */
export function answerQuestions(
  entries: readonly ChatEntry[],
  promptIds: ReadonlySet<string>,
  picks: Readonly<Record<string, QuestionPick>>,
  at: number
): ChatEntry[] {
  return entries.map((entry): ChatEntry =>
    entry.kind === "coachPrompt" && entry.prompt.answeredAt === undefined && promptIds.has(entry.prompt.promptId)
      ? { ...entry, prompt: answerQuestion(entry.prompt, picks[entry.prompt.promptId], at) }
      : entry
  );
}

/** The questions at these positions. */
export function questionsAt(entries: readonly ChatEntry[], indices: readonly number[]): CoachInputPrompt[] {
  return indices.flatMap((index) => {
    const entry = entries[index];
    return entry?.kind === "coachPrompt" ? [entry.prompt] : [];
  });
}

/** A question closed with nothing picked. */
export function isSkipped(prompt: CoachInputPrompt): boolean {
  return prompt.answeredAt !== undefined && !prompt.answer && !prompt.selectedChoiceId;
}

/**
 * The indices of the questions answered together with the one at `index` —
 * side by side, closed at one moment — when their answer can still be
 * changed: nothing the athlete asked stands after it, so Coach's answer
 * to it is the last thing said (`reopenQuestions` in main holds the same
 * rule). None otherwise.
 */
export function changeableQuestionsAround(entries: readonly ChatEntry[], index: number): number[] {
  const entry = entries[index];
  if (entry?.kind !== "coachPrompt" || entry.prompt.answeredAt === undefined) return [];
  const answeredAt = entry.prompt.answeredAt;
  const together = (at: number) => {
    const other = entries[at];
    return other?.kind === "coachPrompt" && other.prompt.answeredAt === answeredAt;
  };
  let start = index;
  while (together(start - 1)) start -= 1;
  const indices: number[] = [];
  for (let at = start; together(at); at += 1) indices.push(at);
  const after = indices[indices.length - 1]! + 1;
  if (entries.slice(after).some((later) => later.kind === "message" && later.role === "user")) return [];
  return indices;
}

/** What was picked on an answered question, to pick again from: its choice, its words, or nothing if skipped. */
export function pickOf(prompt: CoachInputPrompt): QuestionPick | undefined {
  if (prompt.selectedChoiceId && prompt.choices.some((choice) => choice.id === prompt.selectedChoiceId)) {
    return { choiceId: prompt.selectedChoiceId };
  }
  return prompt.answer?.trim() ? { text: prompt.answer } : undefined;
}
