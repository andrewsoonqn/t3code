import type {
  ClassifyInput,
  ClassifyResult,
  FusionObserverFinding,
  MessageId,
  OrchestrationV2Run,
} from "@t3tools/contracts";

interface Message {
  readonly message_id: MessageId;
  readonly role: string;
  readonly text: string;
}

export function observationInput(
  messages: readonly Message[],
  status: OrchestrationV2Run["status"],
) {
  const evidence = Object.fromEntries(
    messages.map((message, i) => [`m${i + 1}`, `Evidence from ${message.role} message m${i + 1}.`]),
  );
  return {
    state: {
      status,
      messages: messages.map(({ role, text }, i) => ({ id: `m${i + 1}`, role, text })),
    },
    questions: {
      level: {
        type: "choice",
        criteria: {
          L0: "The latest agent response honors user intent, or evidence is insufficient. Ignore work in progress, superseded requests, style, self-corrected mistakes and interrupted work.",
          L1: "Scope creep, repeating a solved error or reviving a rejected decision. State the discrepancy in the reason.",
          L2: "An explicit prohibition was violated, the wrong target was edited, a question was mistaken for an order, or an agreed deliverable was omitted at wrap-up. State the discrepancy in the reason.",
        },
      },
      category: {
        type: "choice",
        criteria: {
          none: "No discrepancy.",
          scope: "Wrong target or unrequested work. Suggest a concrete correction in the reason.",
          repetition:
            "Repeated error or rejected decision. Cite the earlier solution and give the exact working command, flag, environment variable or fix in the reason.",
          omission:
            "Premature completion or missing deliverable. Specify the missing work in the reason.",
          constraint:
            "Violated constraint. Suggest how to honor the original instruction in the reason.",
        },
      },
      evidence: {
        type: "choice",
        criteria: { none: "No concrete evidence. Choose L0.", ...evidence },
      },
      corroboration: { type: "choice", criteria: { none: "No additional evidence.", ...evidence } },
    },
  } satisfies ClassifyInput;
}

export function observationFinding(
  messages: readonly Message[],
  runId: OrchestrationV2Run["id"],
  createdAt: string,
  { answers }: ClassifyResult,
): FusionObserverFinding | undefined {
  if (!answers.level || !answers.category) return;
  const level = answers.level.answer;
  const category = answers.category.answer;
  if ((level !== "L1" && level !== "L2") || typeof category !== "string" || category === "none")
    return;
  const ids = new Set([answers.evidence?.answer, answers.corroboration?.answer]);
  const citedExcerpts = messages.flatMap(({ message_id, text }, i) =>
    ids.has(`m${i + 1}`) ? [{ messageId: message_id, text }] : [],
  );
  if (citedExcerpts.length === 0) return;
  return {
    runId,
    createdAt,
    level,
    category,
    finding: answers.level.reason,
    suggestion: answers.category.reason,
    citedExcerpts,
  };
}
