// Context compaction: the rolling summary shared by the interactive chat and
// by automation runs.
//
// The runner suite covers what a *run* does with a plan. This one covers the
// mechanism itself — the window, the wire transcript, and the roll — because it
// is now load-bearing for the athlete's own messages too, and a defect here
// costs turns nobody asked for or drops turns nobody notices.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distUrl = (file) =>
  pathToFileURL(path.join(repoRoot, "dist-electron", file)).href;

const {
  CONTEXT_BUDGETS,
  DEFAULT_CONTEXT_BUDGET,
  DEFAULT_COMPACT_CONTEXT,
  normalizeCompactModelChoice,
  normalizeContextDetail,
  DEFAULT_CONTEXT_KEEP,
  DEFAULT_CONTEXT_LIMIT,
  DEFAULT_CONTEXT_WINDOW,
  MAX_CONTEXT_LIMIT,
  MIN_CONTEXT_GAP,
  MIN_CONTEXT_KEEP,
  applyTranscriptContext,
  buildRollingSummaryTurn,
  contextMessages,
  normalizeContextWindow,
  creationIndex,
  planEventNote,
  planRefsNote,
  planTranscriptContext,
  summaryContextMessage,
  toWireMessages,
  withCreationIndex,
  withCreationNote,
  scheduleRefsNote
} = await import(
  `${distUrl("chatContextCompaction.js")}?cacheBust=${Date.now()}`
);
const { foldForSearch, recallEarlierTurns } = await import(
  `${distUrl("chatRecall.js")}?cacheBust=${Date.now()}`
);

const message = (index) => ({
  kind: "message",
  role: index % 2 === 0 ? "user" : "assistant",
  content: `entry ${index}`
});
const transcript = (count) =>
  Array.from({ length: count }, (_, index) => message(index));
const contentsOf = (entries) => entries.map((entry) => entry.content);

// ---------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------

assert.deepEqual(DEFAULT_CONTEXT_WINDOW, {
  limit: DEFAULT_CONTEXT_LIMIT,
  keep: DEFAULT_CONTEXT_KEEP
});
assert.deepEqual(DEFAULT_COMPACT_CONTEXT, {
  enabled: true,
  limit: DEFAULT_CONTEXT_LIMIT,
  keep: DEFAULT_CONTEXT_KEEP
});
assert.ok(
  DEFAULT_CONTEXT_KEEP + MIN_CONTEXT_GAP <= DEFAULT_CONTEXT_LIMIT,
  "the shipped pair must itself satisfy the rule typed pairs are held to"
);

// Nothing stored, nothing typed: the shipped pair.
assert.deepEqual(normalizeContextWindow(), DEFAULT_CONTEXT_WINDOW);
assert.deepEqual(normalizeContextWindow(null), DEFAULT_CONTEXT_WINDOW);
assert.deepEqual(normalizeContextWindow({}), DEFAULT_CONTEXT_WINDOW);

// A pair that is already legal is returned as it was typed.
assert.deepEqual(normalizeContextWindow({ limit: 120, keep: 30 }), {
  limit: 120,
  keep: 30
});

// `keep` wins a disagreement. Sending fewer recent turns verbatim than the
// athlete asked for is the change they would notice; rolling more often than
// they asked for is the one they would not.
assert.deepEqual(normalizeContextWindow({ limit: 10, keep: 40 }), {
  limit: 40 + MIN_CONTEXT_GAP,
  keep: 40
});
assert.deepEqual(normalizeContextWindow({ limit: 20, keep: 20 }), {
  limit: 20 + MIN_CONTEXT_GAP,
  keep: 20,
});

// Both ends are bounded, and a fraction is not a count of entries.
assert.deepEqual(normalizeContextWindow({ limit: 1e9, keep: 1e9 }), {
  limit: MAX_CONTEXT_LIMIT,
  keep: MAX_CONTEXT_LIMIT - MIN_CONTEXT_GAP
});
assert.deepEqual(normalizeContextWindow({ limit: -5, keep: -5 }), {
  limit: MIN_CONTEXT_KEEP + MIN_CONTEXT_GAP,
  keep: MIN_CONTEXT_KEEP
});
assert.deepEqual(normalizeContextWindow({ limit: 60.4, keep: 20.6 }), {
  limit: 60,
  keep: 21
});

// A half-written pair — one key from an older version, the other absent — reads
// as "this half was set, the other is the default", never as NaN.
assert.deepEqual(normalizeContextWindow({ keep: 50 }), {
  limit: DEFAULT_CONTEXT_LIMIT,
  keep: 50
});
assert.deepEqual(normalizeContextWindow({ keep: 100 }), {
  limit: 104,
  keep: 100
});
assert.deepEqual(normalizeContextWindow({ limit: "80", keep: undefined }), {
  limit: 80,
  keep: DEFAULT_CONTEXT_KEEP
});
assert.deepEqual(normalizeContextWindow({ limit: "abc", keep: {} }), {
  limit: DEFAULT_CONTEXT_LIMIT,
  keep: DEFAULT_CONTEXT_KEEP
});

// ---------------------------------------------------------------------------
// Transcript → wire
// ---------------------------------------------------------------------------

// Only entries that carry words. The cards are renderings of tool output the
// model already narrated, and replaying them would be the same facts twice.
assert.deepEqual(
  toWireMessages([
    message(0),
    { kind: "planDraft", draft: { id: "d1" } },
    { kind: "activityVisual", preview: { previewId: "p1" } },
    { kind: "fitnessTrend", preview: { previewId: "p2" } },
    { kind: "hrZoneSummary", preview: { previewId: "p3" } },
    { kind: "workoutDelete", preview: { requestId: "r1" } },
    message(1)
  ]),
  [
    { role: "user", content: "entry 0" },
    { role: "assistant", content: "entry 1" }
  ]
);

// Blank content is not a turn.
assert.deepEqual(
  toWireMessages([{ kind: "message", role: "user", content: "   " }]),
  []
);

// A chart placeholder names a chart of its own turn, so it is not replayed:
// on a later turn it would name nothing, or the wrong chart.
assert.deepEqual(
  toWireMessages([
    { kind: "message", role: "assistant", content: "The pace fell.\n\n[[chart:c1]]\n\nHR held [[chart:c2]] flat." }
  ]),
  [{ role: "assistant", content: "The pace fell.\n\nHR held flat." }]
);

// A coachPrompt is a turn of the conversation and is expanded, not dropped.
// The main-process copy used to drop it, so a coach could not see what it had
// asked and asked again; that divergence is why there is now one function.
{
  const answered = toWireMessages([
    {
      kind: "coachPrompt",
      prompt: {
        promptId: "p1",
        question: "Which day is your long run?",
        choices: [{ id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
        answer: "Saturday",
        answeredAt: 1
      }
    }
  ]);
  assert.equal(answered.length, 2);
  assert.equal(answered[0].role, "assistant");
  assert.match(answered[0].content, /Which day is your long run\?/);
  assert.match(answered[0].content, /- Saturday/);
  assert.deepEqual(answered[1], { role: "user", content: "Saturday" });

  const unanswered = toWireMessages([
    {
      kind: "coachPrompt",
      prompt: { promptId: "p2", question: "How is the calf?", choices: [] }
    }
  ]);
  assert.equal(unanswered.length, 1, "an unanswered prompt is the question alone");
  assert.equal(unanswered[0].role, "assistant");
}

// The questions of one call were answered together (one `answeredAt`): one
// exchange, numbered, a question left blank said to be so, so the transcript
// still ends on the athlete — an assistant turn last would be a prefill.
{
  const question = (promptId, text, answer) => ({
    kind: "coachPrompt",
    prompt: {
      promptId,
      question: text,
      choices: [{ id: "a", label: "Yes" }, { id: "b", label: "No" }],
      answer,
      answeredAt: 7
    }
  });
  const wire = toWireMessages([
    { kind: "message", role: "assistant", content: "Sunday held up." },
    question("q1", "Carbs at 40–45 g an hour?", "Yes, stomach fine"),
    question("q2", "Why was Thursday missed?", ""),
    question("q3", "Gym tomorrow?", "No")
  ]);
  assert.deepEqual(wire.map((message) => message.role), ["assistant", "assistant", "user"]);
  assert.match(wire[1].content, /^I need the athlete's answers before continuing:\n1\. Carbs[\s\S]*\n2\. Why was Thursday missed\?\n- Yes\n- No\n3\. Gym tomorrow\?/);
  assert.equal(wire[2].content, "1. Yes, stomach fine\n2. (no answer)\n3. No");

  // Closed with nothing picked still answers, so the transcript ends on the
  // athlete — even where compaction cut it inside the card, or the card was
  // a single question.
  const allSkipped = toWireMessages([question("q1", "One?", ""), question("q2", "Two?", "")]);
  assert.deepEqual(allSkipped.map((message) => message.role), ["assistant", "user"]);
  assert.equal(allSkipped[1].content, "1. (no answer)\n2. (no answer)");
  assert.deepEqual(toWireMessages([question("q3", "Three?", "")]).map((message) => message.content.split("\n")[0]),
    ["I need the athlete's answer before continuing:", "(no answer)"]);
  // Still waiting: the questions alone.
  const waiting = (promptId) => ({ kind: "coachPrompt", prompt: { promptId, question: "Later?", choices: [] } });
  assert.deepEqual(toWireMessages([waiting("w1"), waiting("w2")]).map((message) => message.role), ["assistant"]);

  // Two single questions answered apart stay two exchanges.
  const apart = toWireMessages([
    { kind: "coachPrompt", prompt: { promptId: "s1", question: "First?", choices: [], answer: "A", answeredAt: 1 } },
    { kind: "coachPrompt", prompt: { promptId: "s2", question: "Second?", choices: [], answer: "B", answeredAt: 2 } }
  ]);
  assert.deepEqual(apart.map((message) => message.content.split("\n")[0]), [
    "I need the athlete's answer before continuing:", "A",
    "I need the athlete's answer before continuing:", "B"
  ]);
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

// Exactly at the limit is under it; one past trips the roll.
{
  const settled = planTranscriptContext(transcript(DEFAULT_CONTEXT_LIMIT), {
    through: 0
  });
  assert.deepEqual(settled.toSummarise, []);
  assert.equal(settled.tail.length, DEFAULT_CONTEXT_LIMIT);
  assert.equal(settled.through, 0);

  const rolling = planTranscriptContext(transcript(DEFAULT_CONTEXT_LIMIT + 1), {
    through: 0
  });
  assert.equal(rolling.tail.length, DEFAULT_CONTEXT_KEEP);
  assert.equal(
    rolling.through,
    DEFAULT_CONTEXT_LIMIT + 1 - DEFAULT_CONTEXT_KEEP
  );
  // Nothing is ever dropped: every entry is in the summary or in the tail.
  assert.deepEqual(
    [...contentsOf(rolling.toSummarise), ...contentsOf(rolling.tail)],
    contentsOf(transcript(DEFAULT_CONTEXT_LIMIT + 1))
  );
}

// The count is measured from the summary, not from the start: a settled
// conversation costs no roll at all until it runs `limit` past what is covered.
{
  const plan = planTranscriptContext(transcript(100), {
    summary: "So far.",
    through: 80
  });
  assert.deepEqual(plan.toSummarise, []);
  assert.equal(plan.summary, "So far.");
  assert.equal(plan.tail.length, 20);
}

// A custom window is obeyed in both directions.
{
  const narrow = planTranscriptContext(transcript(30), { through: 0 }, {
    limit: 20,
    keep: 6
  });
  assert.equal(narrow.toSummarise.length, 24);
  assert.equal(narrow.tail.length, 6);

  const wide = planTranscriptContext(transcript(100), { through: 0 }, {
    limit: 200,
    keep: 20
  });
  assert.deepEqual(wide.toSummarise, [], "a wider window defers the roll");
  assert.equal(wide.tail.length, 100);
}

// The pair is one fact. A summary with no count, a count with no summary, and a
// count past the end all read as *no summary* rather than as half of one.
for (const stored of [
  { summary: "Orphan." },
  { summary: "Orphan.", through: 0 },
  { summary: "Orphan.", through: -1 },
  { through: 40 },
  { summary: "Stale.", through: 999 }
]) {
  const plan = planTranscriptContext(transcript(100), stored);
  assert.equal(plan.summary, undefined, JSON.stringify(stored));
  assert.equal(
    plan.toSummarise.length + plan.tail.length,
    100,
    "and the whole transcript is accounted for from the top"
  );
}

// `force` rolls below the limit — but not below the tail, where a roll would
// spend a model call to summarise turns it then sends in full anyway.
{
  const forced = planTranscriptContext(transcript(30), { through: 0 }, DEFAULT_CONTEXT_WINDOW, {
    force: true
  });
  assert.equal(forced.toSummarise.length, 30 - DEFAULT_CONTEXT_KEEP);
  assert.equal(forced.tail.length, DEFAULT_CONTEXT_KEEP);

  const nothingToDo = planTranscriptContext(
    transcript(DEFAULT_CONTEXT_KEEP),
    { through: 0 },
    DEFAULT_CONTEXT_WINDOW,
    { force: true }
  );
  assert.deepEqual(nothingToDo.toSummarise, []);
  assert.equal(nothingToDo.tail.length, DEFAULT_CONTEXT_KEEP);

  // A forced roll leaves the conversation in the same shape a triggered one
  // does, so the two cannot disagree about where the tail starts.
  const triggered = planTranscriptContext(transcript(61), { through: 0 });
  const alsoForced = planTranscriptContext(transcript(61), { through: 0 }, DEFAULT_CONTEXT_WINDOW, {
    force: true
  });
  assert.deepEqual(alsoForced.through, triggered.through);
  assert.deepEqual(contentsOf(alsoForced.tail), contentsOf(triggered.tail));
}

// The budgets: a handful of long answers is condensed, and then summarised,
// long before the entry window would notice. Measured, a 16-entry
// conversation sent ~16k tokens a turn and was never rolled.
{
  const long = (index, chars) => ({
    kind: "message",
    role: index % 2 === 0 ? "user" : "assistant",
    content: `${index} `.padEnd(chars, "x")
  });
  const tokensIn = (entries) => entries.reduce((total, entry) => total + Math.ceil(entry.content.length / 3), 0);
  // 16 entries, every answer ~2.7k tokens: over `rollAt`, far under the limit.
  const heavy = Array.from({ length: 16 }, (_, index) => long(index, index % 2 ? 8_000 : 300));
  const plan = planTranscriptContext(heavy, { through: 0 });
  assert.ok(plan.condensedThrough > 0, "the verbatim part is condensed below the entry limit");
  assert.ok(
    tokensIn(plan.tail) <= DEFAULT_CONTEXT_BUDGET.keep,
    `the tail is held to the budget (${tokensIn(plan.tail)} > ${DEFAULT_CONTEXT_BUDGET.keep})`
  );
  assert.ok(plan.toSummarise.length > 0, "with no digests the condensed part is over its budget too, and rolls");
  assert.deepEqual(
    [...contentsOf(plan.toSummarise), ...contentsOf(plan.middle), ...contentsOf(plan.tail)],
    contentsOf(heavy),
    "nothing is dropped"
  );

  // With digests, the condensed part fits, so nothing is summarised: the
  // athlete's words go as written and each answer as its digest.
  const digests = new Map(heavy.filter((entry) => entry.role === "assistant").map((entry) => [entry.content, `digest of ${entry.content.slice(0, 2).trim()}`]));
  const digestOf = (answer) => digests.get(answer);
  const condensed = planTranscriptContext(heavy, { through: 0 }, DEFAULT_CONTEXT_WINDOW, { digestOf });
  assert.deepEqual(condensed.toSummarise, [], "a digested condensed layer is under its budget");
  assert.equal(condensed.condensedThrough, plan.condensedThrough, "the batch boundary does not depend on the digests");
  assert.deepEqual(condensed.toDigest, [], "and every answer in it has one");
  const wire = toWireMessages(condensed.middle, digestOf);
  assert.ok(wire.every((message) => message.role === "user" || message.content.startsWith("[condensed] digest of")));
  assert.ok(wire.some((message) => message.role === "user" && message.content.startsWith("0 ")), "the athlete's words go as written");

  // What has no digest yet is asked for, with the question it answered.
  const missing = planTranscriptContext(heavy, { through: 0 }, DEFAULT_CONTEXT_WINDOW, { digestOf: () => undefined });
  assert.ok(missing.toDigest.length > 0);
  for (const request of missing.toDigest) {
    const at = heavy.findIndex((entry) => entry.content === request.answer);
    assert.ok(at >= missing.through && at < missing.condensedThrough, "only the condensed layer's answers");
    assert.equal(request.question, heavy[at - 1].content, "each with the question it answered");
  }

  // A batch whose digests are on their way is weighed as those digests, not
  // whole: whole, it rolled the summary on the turn it moved.
  const fresh = Array.from({ length: 12 }, (_, index) => long(index, index % 2 ? 6_000 : 300));
  assert.ok(planTranscriptContext(fresh, { through: 0 }).toSummarise.length > 0, "with no digests to come it rolls");
  const waiting = planTranscriptContext(fresh, { through: 0 }, DEFAULT_CONTEXT_WINDOW, { digestOf: () => undefined });
  assert.ok(waiting.condensedThrough > 0 && waiting.toDigest.length > 0);
  assert.deepEqual(waiting.toSummarise, [], "a batch waiting for its digests does not roll");

  // The boundary is stored and moves in batches: one more short turn does not
  // move it, so what a provider caches ahead of it stays put.
  const next = planTranscriptContext(
    [...heavy, long(16, 60), long(17, 60)],
    { through: 0, condensedThrough: condensed.condensedThrough },
    DEFAULT_CONTEXT_WINDOW,
    { digestOf }
  );
  assert.equal(next.condensedThrough, condensed.condensedThrough);
  assert.equal(next.tail.length, heavy.length - condensed.condensedThrough + 2);
  // A stored boundary outside the transcript, or before the summary, is not trusted.
  assert.equal(planTranscriptContext(transcript(4), { through: 0, condensedThrough: 99 }).condensedThrough, 0);

  // A forced compact folds the condensed layer into the summary as well.
  const forcedAll = planTranscriptContext(heavy, { through: 0, condensedThrough: condensed.condensedThrough }, DEFAULT_CONTEXT_WINDOW, {
    force: true,
    digestOf
  });
  assert.deepEqual(forcedAll.middle, []);
  assert.equal(forcedAll.through, forcedAll.condensedThrough);

  // Each preset is a whole budget, and an unknown one reads as the default.
  for (const detail of ["lean", "balanced", "full"]) {
    const budget = CONTEXT_BUDGETS[detail];
    assert.ok(budget.keep < budget.rollAt && budget.middle > 0, detail);
  }
  assert.equal(normalizeContextDetail("nonsense"), "balanced");
  assert.equal(CONTEXT_BUDGETS.lean.keep < CONTEXT_BUDGETS.full.keep, true);

  // The question and the answer before it go in whole, however long.
  const huge = [long(0, 300), long(1, 60_000), long(2, 300)];
  const kept = planTranscriptContext(huge, { through: 0 }, DEFAULT_CONTEXT_WINDOW, { force: true });
  assert.equal(kept.tail.length, 2, "the last answer is kept whole even past the budget");

  // Over budget with barely anything to fold is not a roll: one long answer
  // would otherwise be summarised a turn at a time.
  const lone = [long(0, 300), long(1, 40_000), long(2, 300), long(3, 300), long(4, 300)];
  assert.deepEqual(planTranscriptContext(lone, { through: 0 }).toSummarise, []);

  // Cards cost nothing: they are not sent.
  const cards = Array.from({ length: 40 }, () => ({
    kind: "planDraft",
    draft: { draftId: "d", name: "x".repeat(20_000) }
  }));
  assert.deepEqual(
    planTranscriptContext([...cards, ...transcript(4)], { through: 0 }).toSummarise,
    [],
    "a transcript of cards is not over budget"
  );

  // A budget passed in is obeyed; the default leaves short transcripts alone.
  assert.ok(
    planTranscriptContext(transcript(30), { through: 0 }, DEFAULT_CONTEXT_WINDOW, {
      budget: { rollAt: 10, keep: 5, middle: 5 }
    }).toSummarise.length > 0
  );
  assert.deepEqual(planTranscriptContext(transcript(30), { through: 0 }).toSummarise, []);

  // Applying a plan stores the moved boundary even without a roll, asks for the
  // missing digests without waiting on them, and sends the condensed layer
  // between the summary and the tail.
  const stored = [];
  const asked = [];
  const applied = await applyTranscriptContext({
    entries: heavy,
    stored: { through: 0 },
    digestOf,
    roll: async () => ({ summary: "rolled" }),
    store: () => stored.push("summary"),
    storeCondensed: (through) => stored.push(through),
    digest: (requests) => asked.push(...requests)
  });
  assert.equal(applied.rolled, false);
  assert.deepEqual(stored, [condensed.condensedThrough]);
  assert.deepEqual(asked, []);
  assert.equal(applied.tailStart, condensed.condensedThrough);
  const sent = contextMessages(applied);
  assert.equal(sent.length, applied.middle.length + toWireMessages(applied.tail).length);
  assert.ok(sent[0].role === "user" && sent.slice(0, applied.middle.length).some((message) => message.content.startsWith("[condensed]")));

  const unasked = [];
  const failedRoll = await applyTranscriptContext({
    entries: heavy,
    stored: { through: 0 },
    roll: async () => ({ summary: null, reason: "no" }),
    store: () => assert.fail("a failed roll stores nothing"),
    digestOf: () => undefined,
    digest: (requests) => unasked.push(...requests)
  });
  assert.equal(failedRoll.failed, true);
  assert.ok(unasked.length > 0, "the digests still missing are asked for");
  assert.equal(
    failedRoll.middle.length + toWireMessages(failedRoll.tail).length,
    toWireMessages(heavy).length,
    "a failed roll sends everything the summary does not cover"
  );

  // A stored model choice: named, or automatic when it cannot be read.
  assert.deepEqual(normalizeCompactModelChoice("conversation"), { kind: "conversation" });
  assert.deepEqual(normalizeCompactModelChoice('{"kind":"fixed","provider":"claude-code","model":"haiku"}'), {
    kind: "fixed",
    provider: "claude-code",
    model: "haiku"
  });
  for (const unreadable of [undefined, "", "{", '{"kind":"fixed","provider":"nope","model":"x"}', { kind: "fixed", provider: "chatgpt" }]) {
    assert.deepEqual(normalizeCompactModelChoice(unreadable), { kind: "auto" }, JSON.stringify(unreadable));
  }
}

// ---------------------------------------------------------------------------
// Digests: the check a digest passes before it stands in for its answer
// ---------------------------------------------------------------------------

{
  const { digestProblems, digestUserPrompt, DIGEST_CHARS } = await import(
    `${distUrl("answerDigest.js")}?cacheBust=${Date.now()}`
  );
  const answer = [
    "Buổi easy 25/08: pace TB 7:19/km, HR TB 152, max 160, load 183 (20/08: 204).",
    "Nếu long run T7 decoupling >5%, Tuần 2 giữ nguyên khối lượng. T5 chạy như kê, 10.4 km.",
    "Mục tiêu sub 4:30 tháng 3/2027."
  ].join("\n\n");
  // The shapes measured on real answers: each passes.
  for (const good of [
    "Easy 25/08: 7:19/km, HR 152/160, load 183. Long run T7 decoupling >5% → giữ khối lượng Tuần 2. T5 như kê.",
    "25/8: pace 7:19, HR 152 (max 160), 10,4 km. Mục tiêu 4:30 T3/27.",
    "Load 183 < 204 (20/08). Sub-4:30 3/2027."
  ]) {
    assert.deepEqual(digestProblems(good, answer), [], good);
  }
  // A weekday read as a date — "T7" as 7/7, "T5" as 5/9 — is refused.
  assert.match(digestProblems("Long run 7/7: decoupling >5%. 5/9 run as planned.", answer).join(), /dates the answer does not \(7\/7, 5\/9\)/);
  // So is a date turned round (US order), and a figure the answer never gave.
  assert.match(digestProblems("Easy 08/25/2026.", answer).join(), /figures|dates/);
  assert.match(digestProblems("HR 152, max 165.", answer).join(), /figures the answer does not \(165\)/);
  // And one that ignores the length it was asked for.
  assert.match(digestProblems("x".repeat(DIGEST_CHARS * 2), answer).join(), /characters/);
  assert.deepEqual(digestProblems("   ", answer), ["it was empty"]);
  // A question's figures count as known: the digest may restate them.
  assert.deepEqual(digestProblems("Long run 13km 19/09.", "Kỷ luật HR tốt.", "Long run 13km ngày 19/09"), []);
  // A retry carries the reasons.
  assert.match(digestUserPrompt("a", "q", ["it states dates the answer does not (7/7)"]), /refused: it states dates[\s\S]*Copy every figure/);
}

// Which model `auto` compresses with: the smallest family the provider's own
// list names, never an id written in the build.
{
  const { compressionModelFor } = await import(`${distUrl("chatModels.js")}?cacheBust=${Date.now()}`);
  const claudeCode = [
    { value: "", label: "Default (Opus 5.5)" },
    { value: "opus", label: "Opus 5.5" },
    { value: "sonnet", label: "Sonnet 5.5" },
    { value: "haiku", label: "Haiku 4.5" }
  ];
  assert.equal(compressionModelFor("claude-code", claudeCode)?.value, "haiku");
  assert.equal(compressionModelFor("claude-code", claudeCode.slice(0, 3))?.value, "sonnet", "no Haiku listed: the next family");
  assert.equal(compressionModelFor("claude-code", claudeCode.slice(0, 2)), undefined, "none listed: the conversation's own");
  assert.equal(compressionModelFor("claude-api", [{ value: "claude-opus-5-5", label: "Claude Opus 5.5" }, { value: "claude-haiku-4-5", label: "Claude Haiku 4.5" }])?.value, "claude-haiku-4-5");
  assert.equal(compressionModelFor("chatgpt", [{ value: "gpt-5.6-sol", label: "GPT-5.6 Sol" }, { value: "gpt-5.6-terra", label: "GPT-5.6 Terra" }]), undefined, "names that say nothing about size");
  assert.equal(compressionModelFor("openrouter", [{ value: "anthropic/claude-haiku-4.5", label: "Haiku" }]), undefined);
}

// ---------------------------------------------------------------------------
// Recall
// ---------------------------------------------------------------------------

{
  assert.equal(foldForSearch("Tốc độ ĐẠP xe"), "toc do dap xe", "accents, đ and case fold away");

  const earlier = [
    { kind: "message", role: "user", content: "Pace easy của tôi nên là bao nhiêu?", mid: "1-019a0b1c2d3e-0001-aa" },
    { kind: "message", role: "assistant", content: "Easy pace: 6:40–7:00/km, HR dưới 145." },
    { kind: "activityVisual", preview: { previewId: "p1" } },
    { kind: "message", role: "user", content: "Tuần sau tôi bị đau bắp chân." },
    {
      kind: "message",
      role: "assistant",
      content: ["Nghỉ hai ngày.", ...Array.from({ length: 30 }, (_, i) => `Đoạn ${i} `.padEnd(400, "y")), "Bắp chân: giãn cơ mỗi tối."].join("\n\n")
    },
    {
      kind: "coachPrompt",
      prompt: { promptId: "q", question: "Long run ngày nào?", choices: [{ label: "Chủ nhật" }], answer: "Chủ nhật" }
    }
  ];

  // Accents optional, and the date comes off the entry's `mid`.
  const pace = recallEarlierTurns(earlier, "toc do pace easy");
  assert.match(pace, /1 of the 3 earlier exchanges/);
  assert.match(pace, /Exchange 1 · 20\d\d-\d\d-\d\d/);
  assert.match(pace, /6:40–7:00\/km/);

  // A long answer is cut to its opening and the paragraphs that match.
  const calf = recallEarlierTurns(earlier, "bap chan");
  assert.match(calf, /Nghỉ hai ngày\./);
  assert.match(calf, /giãn cơ mỗi tối/);
  assert.ok(calf.length < 5_000, "a recall costs a bounded amount");

  // A question Coach asked, and its answer, are an exchange too.
  const asked = recallEarlierTurns(earlier, "long run");
  assert.match(asked, /1 of the 3 earlier exchanges/);
  assert.match(asked, /Coach: I need the athlete's answer[\s\S]*Long run ngày nào\?[\s\S]*\nAthlete: Chủ nhật/);

  // Nothing found says so, rather than returning the nearest miss.
  assert.match(recallEarlierTurns(earlier, "marathon"), /No earlier exchange mentions/);
  assert.match(recallEarlierTurns([], "pace"), /Nothing in this conversation/);

  // Best matches first, returned in the order they happened, and capped.
  const many = Array.from({ length: 12 }, (_, i) => ({
    kind: "message",
    role: i % 2 ? "assistant" : "user",
    content: i === 10 ? "tempo tempo threshold" : `tempo ${i}`
  }));
  const both = recallEarlierTurns(many, "tempo threshold", 5);
  assert.match(both, /1 of the 6 earlier exchanges/, "a near miss is not returned beside a full match");
  assert.match(both, /tempo tempo threshold/);
  const ranked = recallEarlierTurns(many, "tempo");
  assert.match(ranked, /2 of the 6 earlier exchanges/, "two by default");
  assert.ok(ranked.indexOf("Exchange 5") < ranked.indexOf("Exchange 6"), "oldest first");
  assert.match(recallEarlierTurns(many, "tempo", 99), /5 of the 6/, "capped at five");

  // Terms side by side as the query has them outrank the same terms apart.
  const apart = [
    { kind: "message", role: "user", content: "chân tôi ổn, bắp tay hơi mỏi" },
    { kind: "message", role: "user", content: "bắp chân phải căng" },
    { kind: "message", role: "user", content: "chân trái ổn, bắp đùi mỏi" }
  ];
  assert.match(recallEarlierTurns(apart, "bắp chân", 1), /Exchange 2[\s\S]*bắp chân phải căng/);

  // What a question points at stays on it, across a card, as it does on the wire.
  const pointed = [
    { kind: "message", role: "user", content: "hello" },
    { kind: "message", role: "assistant", content: "hi" },
    { kind: "scheduleRefs", refs: [{ scope: "session", label: "Tempo on Tuesday", day: "20260929" }] },
    { kind: "activityVisual", preview: { previewId: "p2" } },
    { kind: "message", role: "user", content: "what pace for this?" },
    { kind: "message", role: "assistant", content: "4:50/km" }
  ];
  const onQuestion = recallEarlierTurns(pointed, "pace");
  assert.match(onQuestion, /1 of the 2 earlier exchanges/, "the note opens no exchange of its own");
  assert.match(onQuestion, /Tempo on Tuesday[\s\S]*what pace for this\?[\s\S]*4:50\/km/);
}

// ---------------------------------------------------------------------------
// The summariser's own turn
// ---------------------------------------------------------------------------

{
  const first = buildRollingSummaryTurn(undefined, transcript(2));
  assert.match(first, /opening turns/);
  assert.doesNotMatch(first, /Running summary/);
  assert.match(first, /Athlete: entry 0/);
  assert.match(first, /Coach: entry 1/);

  const later = buildRollingSummaryTurn("Marathon in October.", transcript(2));
  assert.match(later, /--- Running summary ---/);
  assert.match(later, /Marathon in October\./);
  assert.match(later, /--- Newer turns ---/);
}

// The summary reaches the model as a labelled user turn, so it reads the same
// way to four providers and is obviously a compression rather than something
// the athlete just said.
{
  const framed = summaryContextMessage("Calf grumbling.");
  assert.equal(framed.role, "user");
  assert.match(framed.content, /\[Earlier in this conversation, summarised\]/);
  assert.match(framed.content, /Calf grumbling\./);
  assert.match(framed.content, /the recent turns in full/);
}

// ---------------------------------------------------------------------------
// Applying a plan
// ---------------------------------------------------------------------------

/** A world that records what the roll was asked for and what was stored. */
function harness({ result = "Rolled.", usage, reason } = {}) {
  const state = { rolls: [], writes: [] };
  return {
    state,
    roll: async (previous, entries) => {
      state.rolls.push({ previous, count: entries.length });
      return {
        summary: result,
        ...(usage ? { usage } : {}),
        ...(reason ? { reason } : {})
      };
    },
    store: (summary, through) => state.writes.push({ summary, through })
  };
}

// A short transcript costs nothing and writes nothing.
{
  const world = harness();
  const result = await applyTranscriptContext({
    entries: transcript(10),
    stored: { through: 0 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.rolled, false);
  assert.equal(result.failed, false);
  assert.equal(result.tailStart, 0);
  assert.deepEqual(world.state.rolls, []);
  assert.deepEqual(world.state.writes, []);
  assert.deepEqual(contextMessages(result).map((m) => m.content), contentsOf(transcript(10)));
}

// A long one rolls once, stores the pair, and reports where the tail starts.
{
  const world = harness({ usage: { inputTokens: 90, outputTokens: 20 } });
  const result = await applyTranscriptContext({
    entries: transcript(100),
    stored: { through: 0 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.rolled, true);
  assert.equal(result.failed, false);
  assert.equal(result.summary, "Rolled.");
  assert.equal(result.through, 80);
  assert.equal(result.tailStart, 80, "the caller can slice its own array by this");
  assert.deepEqual(world.state.rolls, [{ previous: undefined, count: 80 }]);
  assert.deepEqual(world.state.writes, [{ summary: "Rolled.", through: 80 }]);
  assert.deepEqual(result.usage, { inputTokens: 90, outputTokens: 20 });

  const wire = contextMessages(result);
  assert.match(wire[0].content, /Rolled\./);
  assert.equal(wire.length, 1 + DEFAULT_CONTEXT_KEEP);
}

// A roll that fails costs more this once and loses nothing: everything the
// stored summary does not already cover still goes, untrimmed.
{
  const world = harness({ result: null, usage: { inputTokens: 40, outputTokens: 0 } });
  const result = await applyTranscriptContext({
    entries: transcript(100),
    stored: { summary: "Earlier.", through: 10 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.rolled, true);
  assert.equal(result.failed, true);
  assert.equal(result.summary, "Earlier.", "the stored summary still stands");
  assert.equal(result.through, 10, "and the count does not move");
  assert.deepEqual(world.state.writes, [], "nothing is stored that was not written");
  // What the roll would have folded goes out in the condensed layer, ahead of
  // the verbatim tail, so the caller still sends all 90.
  assert.equal(result.tailStart, 80);
  assert.equal(result.tail.length, 20);
  assert.equal(result.middle.length, 70);
  assert.deepEqual(
    contextMessages(result).slice(1).map((message) => message.content),
    contentsOf(transcript(100).slice(10))
  );
  assert.deepEqual(
    result.usage,
    { inputTokens: 40, outputTokens: 0 },
    "a summariser that spent and then declined still spent"
  );
}

// A failure carries its reason out. Best-effort silence is right for the
// per-turn pass, but the athlete's own "Compact context" needs to say why
// nothing happened — a dead button with a generic message is how a real
// provider error reads as a bug in the feature.
{
  const world = harness({ result: null, reason: "the summariser answered with nothing" });
  const result = await applyTranscriptContext({
    entries: transcript(100),
    stored: { through: 0 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.failed, true);
  assert.equal(result.failureReason, "the summariser answered with nothing");
}

// A roll that succeeds carries no reason, so a caller cannot render one.
{
  const world = harness();
  const result = await applyTranscriptContext({
    entries: transcript(100),
    stored: { through: 0 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.failed, false);
  assert.equal(result.failureReason, undefined);
}

// A roll that failed without saying why still reports the failure — the reason
// is optional, and a caller must not depend on it being there.
{
  const world = harness({ result: null });
  const result = await applyTranscriptContext({
    entries: transcript(100),
    stored: { through: 0 },
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.failed, true);
  assert.equal(result.failureReason, undefined);
}

// A forced roll on a conversation the window would have left alone.
{
  const world = harness();
  const result = await applyTranscriptContext({
    entries: transcript(30),
    stored: { through: 0 },
    force: true,
    roll: world.roll,
    store: world.store
  });
  assert.equal(result.rolled, true);
  assert.equal(result.tailStart, 10);
  assert.deepEqual(world.state.writes, [{ summary: "Rolled.", through: 10 }]);

  // The same conversation without `force` is left alone, which is what makes
  // the assertion above about `force` rather than about the transcript.
  const untouched = harness();
  const same = await applyTranscriptContext({
    entries: transcript(30),
    stored: { through: 0 },
    roll: untouched.roll,
    store: untouched.store
  });
  assert.equal(same.rolled, false);
  assert.deepEqual(untouched.state.rolls, []);
}

// The tail the caller is told about is the tail it gets: `tailStart` must index
// the array that was handed in, or a caller slicing by it sends the wrong turns.
for (const [count, stored] of [
  [100, { through: 0 }],
  [100, { summary: "Earlier.", through: 40 }],
  [10, { through: 0 }]
]) {
  const world = harness();
  const entries = transcript(count);
  const result = await applyTranscriptContext({
    entries,
    stored,
    roll: world.roll,
    store: world.store
  });
  assert.deepEqual(
    contentsOf(entries.slice(result.tailStart)),
    contentsOf(result.tail),
    `tailStart must index the caller's array (${count}, ${JSON.stringify(stored)})`
  );
}

// ---------------------------------------------------------------------------
// The IPC entry point's policy
// ---------------------------------------------------------------------------

const { compactChatSessionContext, inspectChatSessionContext } = await import(
  `${distUrl("chatContextService.js")}?cacheBust=${Date.now()}`
);

/** The three decisions the handler makes, with nothing behind them. */
function handlerWorld({ enabled = true, stored = transcript(50) } = {}) {
  const state = { compacts: [], loads: 0 };
  return {
    state,
    deps: {
      enabled: () => enabled,
      loadEntries: (sessionId) => {
        state.loads += 1;
        state.loadedFor = sessionId;
        return stored;
      },
      compact: async (sessionId, entries, options) => {
        state.compacts.push({ sessionId, count: entries.length, options });
        return {
          summary: "Rolled.",
          tail: entries.slice(-5),
          tailStart: Math.max(0, entries.length - 5),
          through: Math.max(0, entries.length - 5),
          rolled: true,
          failed: false
        };
      }
    }
  };
}

// Entries the window handed over are used as they are: reading them back from
// disk would race the window's own saves.
{
  const world = handlerWorld();
  const result = await compactChatSessionContext(
    "s1",
    transcript(12),
    {},
    world.deps
  );
  assert.equal(world.state.loads, 0, "nothing is read back from disk");
  assert.equal(world.state.compacts[0].count, 12);
  assert.equal(result.entryCount, 12);
  assert.equal(result.tailStart, 7);
  assert.equal(result.tailLength, 5);
  assert.equal(result.summary, "Rolled.");
  assert.equal(result.rolled, true);
}

// Omitted entries — the conversation menu on a thread the window never opened.
{
  const world = handlerWorld({ stored: transcript(40) });
  const result = await compactChatSessionContext(
    "s9",
    undefined,
    { force: true },
    world.deps
  );
  assert.equal(world.state.loads, 1);
  assert.equal(world.state.loadedFor, "s9");
  assert.equal(world.state.compacts[0].count, 40);
  assert.equal(result.entryCount, 40);
}

// The switch off means send it whole — and costs no model call.
{
  const world = handlerWorld({ enabled: false });
  const result = await compactChatSessionContext(
    "s1",
    transcript(500),
    {},
    world.deps
  );
  assert.deepEqual(world.state.compacts, [], "no roll while it is switched off");
  assert.equal(result.tailStart, 0);
  assert.equal(result.rolled, false);
  assert.equal(result.summary, undefined);
  assert.equal(result.tailLength, 500, "the whole transcript is the tail");
  assert.equal(result.entryCount, 500);
}

// ...but the athlete asking for one by name still gets one. The switch governs
// the per-turn pass, not the menu action.
{
  const world = handlerWorld({ enabled: false });
  const result = await compactChatSessionContext(
    "s1",
    transcript(30),
    { force: true },
    world.deps
  );
  assert.equal(world.state.compacts.length, 1);
  assert.deepEqual(world.state.compacts[0].options, { force: true });
  assert.equal(result.rolled, true);
}

// `force` is passed on only when it was asked for, so a per-turn pass can never
// roll a conversation the window would have left alone.
{
  const world = handlerWorld();
  await compactChatSessionContext("s1", transcript(30), {}, world.deps);
  assert.deepEqual(world.state.compacts[0].options, {});
}

// The handler passes a failure reason on to the window rather than flattening
// it into a bare `failed`, which is what the menu action shows.
{
  const world = handlerWorld();
  world.deps.compact = async (_sessionId, entries) => ({
    tail: entries,
    tailStart: 0,
    through: 0,
    rolled: true,
    failed: true,
    failureReason: "Claude request failed (429)"
  });
  const result = await compactChatSessionContext(
    "s1",
    transcript(100),
    { force: true },
    world.deps
  );
  assert.equal(result.failed, true);
  assert.equal(result.failureReason, "Claude request failed (429)");
  assert.equal(result.tailLength, 100, "and the whole tail is still what to send");
}

// An empty transcript answers "send it whole" rather than erroring, which is
// what a conversation that has been deleted out from under the menu looks like.
{
  const world = handlerWorld({ stored: [] });
  const result = await compactChatSessionContext(
    "gone",
    undefined,
    { force: true },
    world.deps
  );
  assert.equal(result.entryCount, 0);
  assert.equal(result.tailStart, 0);
  assert.equal(result.tailLength, 0);
}

// ---------------------------------------------------------------------------
// The dev-build inspector
// ---------------------------------------------------------------------------

function inspectWorld({
  enabled = true,
  window: contextWindow = DEFAULT_CONTEXT_WINDOW,
  stored = { through: 0 },
  entries = transcript(10)
} = {}) {
  const state = { loads: 0, rolls: 0, writes: 0 };
  return {
    state,
    deps: {
      enabled: () => enabled,
      window: () => contextWindow,
      stored: () => stored,
      loadEntries: (sessionId) => {
        state.loads += 1;
        state.loadedFor = sessionId;
        return entries;
      }
    }
  };
}

// A settled conversation: no summary, everything verbatim, nothing pending.
{
  const world = inspectWorld({ entries: transcript(6) });
  const view = inspectChatSessionContext("s1", transcript(6), world.deps);
  assert.equal(world.state.loads, 0, "the handed-over transcript is used as-is");
  assert.equal(view.summary, undefined);
  assert.equal(view.through, 0);
  assert.equal(view.entryCount, 6);
  assert.equal(view.tailStart, 0);
  assert.deepEqual(view.pending, []);
  assert.equal(view.tail.length, 6);
  assert.equal(view.enabled, true);
  assert.deepEqual(view.window, DEFAULT_CONTEXT_WINDOW);
  assert.equal(
    view.characterCount,
    contentsOf(transcript(6)).join("").length,
    "characters count the turns, not the entries"
  );
}

// A rolled conversation reports the stored summary and where the tail begins.
{
  const world = inspectWorld({ stored: { summary: "Marathon in October.", through: 80 } });
  const view = inspectChatSessionContext("s1", transcript(100), world.deps);
  assert.equal(view.summary, "Marathon in October.");
  assert.equal(view.through, 80);
  assert.equal(view.tailStart, 80);
  assert.deepEqual(view.pending, [], "nothing is due yet");
  assert.equal(view.tail.length, 20);
  // The summary turn is part of what the next message sends, so it counts.
  assert.ok(
    view.characterCount >
      contentsOf(transcript(100).slice(80)).join("").length,
    "the summary turn is included in the character count"
  );
}

// A roll due but not run: `through` is what the summary covers **now**, not
// what it will cover, and the turns about to be folded in are still going over
// in full — which is the whole reason this view separates the two.
{
  const world = inspectWorld({ stored: { summary: "Earlier.", through: 10 } });
  const view = inspectChatSessionContext("s1", transcript(100), world.deps);
  assert.equal(view.through, 10, "not 80 — that is the count after the roll");
  assert.equal(view.pending.length, 70);
  assert.equal(view.tail.length, 20);
  assert.equal(view.tailStart, 80);
  assert.equal(
    view.pending.length + view.tail.length,
    100 - 10,
    "and together they are everything the summary does not cover"
  );
}

// An invalid pair reads as no summary here too, so the inspector agrees with
// what a turn would actually send rather than reporting the broken row.
{
  const world = inspectWorld({ stored: { summary: "Stale.", through: 999 } });
  const view = inspectChatSessionContext("s1", transcript(20), world.deps);
  assert.equal(view.summary, undefined);
  assert.equal(view.through, 0);
  assert.equal(view.tail.length, 20);
}

// Switched off: the plan is still shown — "what would this send if it were on"
// is the question the inspector is open to answer — and `enabled` says which.
{
  const world = inspectWorld({ enabled: false, stored: { summary: "Earlier.", through: 10 } });
  const view = inspectChatSessionContext("s1", transcript(100), world.deps);
  assert.equal(view.enabled, false);
  assert.equal(view.pending.length, 70, "the plan is reported regardless");
}

// The configured window is reported and obeyed, not the shipped default.
{
  const world = inspectWorld({ window: { limit: 20, keep: 6 } });
  const view = inspectChatSessionContext("s1", transcript(30), world.deps);
  assert.deepEqual(view.window, { limit: 20, keep: 6 });
  assert.equal(view.tail.length, 6);
  assert.equal(view.pending.length, 24);
}

// Entries omitted — the menu on a conversation the window never opened.
{
  const world = inspectWorld({ entries: transcript(7) });
  const view = inspectChatSessionContext("s9", undefined, world.deps);
  assert.equal(world.state.loads, 1);
  assert.equal(world.state.loadedFor, "s9");
  assert.equal(view.entryCount, 7);
}

// It is synchronous and touches no roll or write seam at all: there is nothing
// in its deps that could spend a token, which is the guarantee that matters.
assert.deepEqual(
  Object.keys(inspectWorld().deps).sort(),
  ["enabled", "loadEntries", "stored", "window"],
  "the inspector must have no way to roll or to write"
);

// ---------------------------------------------------------------------------
// The coach is told what it has made, and what was done to it (P1.3)
// ---------------------------------------------------------------------------
{
  const planCard = (overrides = {}) => ({
    kind: "planDraft",
    draft: {
      draftId: "d1",
      artifactType: "plan",
      name: "Base block",
      summary: "2 weeks · 2 sessions a week · Run",
      entries: [
        { key: "a", name: "Easy", scheduleDate: "2099-08-03", volume: "45 min", saveToLibrary: true, workoutType: "Easy", stepsSummary: "Z2" },
        { key: "b", name: "Long", scheduleDate: "2099-08-09", volume: "90 min", saveToLibrary: true, workoutType: "Long" }
      ],
      conflicts: [],
      warnings: [],
      ...overrides
    }
  });
  const conversation = [
    { kind: "message", role: "user", content: "Write me a block" },
    planCard(),
    { kind: "message", role: "assistant", content: "Here it is" },
    { kind: "message", role: "user", content: "Is Sunday too long?" }
  ];

  assert.equal(creationIndex(conversation.filter((entry) => entry.kind === "message"), []), null, "nothing made, nothing said");
  const index = creationIndex(conversation, []);
  assert.match(index, /newest version of each/);
  assert.match(
    index,
    /- Plan "Base block" · draft_id d1 · v1 by you · 2 weeks · 2 sessions a week · Run · not saved/,
    "a card the version list does not know is its own first version"
  );
  const wire = withCreationIndex(toWireMessages(conversation), conversation, []);
  assert.equal(wire.length, 3, "the card never goes on the wire, and the index is no message of its own");
  assert.ok(wire[2].content.startsWith(index), "it rides in front of the latest question");
  assert.ok(wire[2].content.endsWith("Is Sunday too long?"), "which is kept whole");
  assert.equal(wire[0].content, "Write me a block", "earlier turns are untouched");
  // A conversation's turn sends the index beside its wire, for the system
  // prompt: in front of the latest question it changed the question before it
  // on every turn, and a provider caching by prefix wrote the whole
  // conversation again. Only a wire sent once still carries it.
  assert.deepEqual(withCreationNote(toWireMessages(conversation), index), wire, "the same wire from an index already written");
  assert.equal(withCreationNote(wire, null), wire, "no index, the wire as it was");

  // Two versions of one creation: only the newest is listed, with who made it.
  const v2 = planCard({ draftId: "d2", name: "Base block, Sunday long", editedAt: 9 });
  const versioned = [...conversation, v2];
  const versions = [
    { draftId: "d1", artifactId: "d1", version: 1, author: "coach", name: "Base block", createdAt: 1 },
    { draftId: "d2", artifactId: "d1", version: 2, author: "athlete", name: "Base block, Sunday long", createdAt: 2 }
  ];
  const listed = creationIndex(versioned, versions);
  assert.doesNotMatch(listed, /draft_id d1/, "an older version is not listed");
  assert.match(listed, /Plan "Base block, Sunday long" · draft_id d2 · v2 by the athlete · edited by the athlete/);

  const saved = creationIndex(
    [planCard({ uploadedAt: 7, uploadResult: { workoutsScheduled: 0, workoutsCreated: 2, destination: "nativePlan", planId: "P9" } })],
    []
  );
  assert.match(saved, /saved to COROS as plan P9$/);
  assert.match(
    creationIndex([planCard({ artifactType: "workout", uploadedAt: 7, uploadResult: { workoutsScheduled: 1, workoutsCreated: 1, destination: "calendar" } })], []),
    /- Workout "Base block" .* · on the calendar$/
  );
  assert.equal(creationIndex([planCard({ removedAt: 6 })], []), null, "a card taken out of the conversation is not listed");

  // An edit is said once, where it happened, riding on the athlete's next message.
  const event = {
    kind: "planEvent",
    event: {
      eventId: "e1",
      artifactId: "d1",
      draftId: "d1",
      action: "edited",
      author: "athlete",
      name: "Base block",
      artifactType: "plan",
      at: 8
    }
  };
  const edited = [
    conversation[0],
    conversation[1],
    conversation[2],
    event,
    { kind: "message", role: "user", content: "Is Sunday too long?" },
    { kind: "message", role: "assistant", content: "No." }
  ];
  const editedWire = toWireMessages(edited);
  assert.deepEqual(editedWire.map((item) => item.role), ["user", "assistant", "user", "assistant"], "roles still alternate");
  assert.match(editedWire[2].content, /^\[The athlete edited the plan "Base block" in the editor\. Its newest version is draft_id d1; read it with get_plan_draft/);
  assert.ok(editedWire[2].content.endsWith("Is Sunday too long?"));

  // With nothing after it, it goes on the athlete's last message; after an
  // answer with no question since, it stands as the athlete's turn.
  const trailing = toWireMessages([conversation[0], event]);
  assert.equal(trailing.length, 1);
  assert.ok(trailing[0].content.startsWith("Write me a block\n\n[The athlete edited"));
  const afterAnswer = toWireMessages([conversation[0], conversation[2], event]);
  assert.deepEqual(afterAnswer.map((item) => item.role), ["user", "assistant", "user"]);

  const restored = planEventNote({ ...event.event, action: "restored", fromVersion: 3, toVersion: 4, changes: ["Long run back to Saturday"] });
  assert.match(restored, /restored an earlier version of the plan "Base block" \(v3 → v4\)\. Changes: Long run back to Saturday\./);
  assert.match(planEventNote({ ...event.event, action: "imported", author: "coros" }), /changed in the Training Library or on COROS/);
}

// ---------------------------------------------------------------------------
// What the athlete pointed at rides on their question (P1.7)
// ---------------------------------------------------------------------------
{
  const refs = {
    kind: "planRefs",
    refs: [
      {
        artifactId: "d1",
        draftId: "d3",
        version: 3,
        name: "Base block",
        artifactType: "plan",
        scope: "session",
        weekIndex: 5,
        sessionKey: "long",
        label: "Week 6 (Build) · Sun · Long run"
      }
    ]
  };
  const wire = toWireMessages([
    { kind: "message", role: "user", content: "Write me a block" },
    { kind: "message", role: "assistant", content: "Here it is" },
    refs,
    { kind: "message", role: "user", content: "Is this too long?" }
  ]);
  assert.deepEqual(wire.map((item) => item.role), ["user", "assistant", "user"], "no message of its own");
  assert.equal(
    wire[2].content,
    '[The athlete is asking about the plan "Base block" v3 (draft_id d3) — Week 6 (Build) · Sun · Long run. Read it with get_plan_draft if you need more than this.]\n\nIs this too long?'
  );
  assert.match(
    planRefsNote([{ ...refs.refs[0], scope: "plan", version: undefined, label: "the whole plan" }]),
    /the plan "Base block" \(draft_id d3\) — the whole of it/
  );
}

// P3.3: what became of each calendar proposal is said to the coach, from the row.
{
  const proposal = {
    changeSetId: "sc-1",
    summary: "Rest while ill",
    lines: [
      { lineId: "l1", op: "move", label: 'Move "Long run" from Sat 27 Sep to Sun 28 Sep', status: "applied" },
      { lineId: "l2", op: "replace", label: 'Replace "Tempo" on Thu 25 Sep with "Easy 30"', status: "stale", reason: "It is now \"Hills\"." },
      { lineId: "l3", op: "remove", label: 'Remove "Strides" from Fri 26 Sep', status: "dismissed" },
      { lineId: "l4", op: "add", label: 'Add "Walk" on Mon 29 Sep', status: "proposed" }
    ],
    createdAt: "x",
    updatedAt: "x"
  };
  const entries = [
    { kind: "message", role: "user", content: "I am ill" },
    { kind: "scheduleChange", changeSetId: "sc-1" },
    { kind: "scheduleChange", changeSetId: "sc-gone" }
  ];
  const index = creationIndex(entries, [], [], [proposal]);
  assert.match(index, /A calendar proposal is applied by the athlete, line by line, from its card\./);
  assert.match(
    index,
    /- Calendar proposal "Rest while ill" · 1 applied · 1 out of date \(Replace "Tempo" on Thu 25 Sep with "Easy 30": It is now "Hills"\.\) · 1 dismissed · 1 not decided yet$/m
  );
  assert.equal(index.split("\n").length, 2, "a set the store no longer holds is not listed");
  assert.equal(creationIndex(entries, [], [], []), null, "with nothing read, nothing is said");
}

// P3.5: the calendar or a COROS plan, pointed at, rides on the question with the ids the tools take.
{
  const wire = toWireMessages([
    { kind: "message", role: "assistant", content: "Hi" },
    {
      kind: "scheduleRefs",
      refs: [
        { scope: "week", day: "20260921", label: "Week of 21–27 Sep" },
        { scope: "session", day: "20260920", activityId: "act-9", label: "Sun 20 Sep · Long run" },
        { scope: "session", planId: "T1", idInPlan: "4", label: "Tempo · Week 2 · Thu · Base block" }
      ]
    },
    { kind: "message", role: "user", content: "Too much?" }
  ]);
  assert.equal(wire.length, 2, "no message of its own");
  assert.equal(
    wire[1].content,
    "[The athlete is asking about the week Week of 21–27 Sep (from 20260921; read it with list_scheduled_workouts); " +
      "and the activity Sun 20 Sep · Long run (activity_id act-9); " +
      "and the session Tempo · Week 2 · Thu · Base block (plan_id T1, id_in_plan 4). " +
      "Read what you need with list_scheduled_workouts, get_training_plan or get_activity_detail.]\n\nToo much?"
  );

  // Two activities at once is a comparison, and one call reads it.
  const compared = scheduleRefsNote([
    { scope: "session", activityId: "act-9", label: "Sun 20 Sep · Long run" },
    { scope: "session", activityId: "act-2", label: "Sun 6 Sep · Long run" }
  ]);
  assert.match(compared, /or get_activity_detail, whose compare_with sets one run against others in one read\.\]$/);
}

console.log("chat context compaction tests passed");
