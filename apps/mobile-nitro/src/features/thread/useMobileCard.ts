import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  createEnvironmentThreadDetailAtoms,
  createEnvironmentThreadShellAtoms,
  createThreadEnvironmentAtoms,
} from "@t3tools/client-runtime/state/threads";
import type { createOrchestrationEnvironmentAtoms } from "@t3tools/client-runtime/state/orchestration";
import { resolveSubagentStopTarget } from "@t3tools/client-runtime/state/thread-subagents";
import { workspacePreparationRetryRunIds } from "@t3tools/client-runtime/state/turn-item-presentation";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import {
  initialCardValues,
  validCardAnswer,
  validCardSnapshot,
  validCardValue,
  type AgentCardValues,
  type AgentCardView,
  type EnvironmentId,
  type OrchestrationV2ProjectedTurnItem,
  type ThreadId,
  type OrchestrationV2TurnItem,
  type ShowUiAnswerResult,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { msg, type M } from "gt-i18n";
import { useContext, useEffect, useEffectEvent } from "react";
import {
  activeCardValues,
  mobileCardRows,
  type WorkEntry,
  type Row,
  type Control,
} from "./mobileCardBlocks.ts";

type Item = Extract<OrchestrationV2TurnItem, { type: "ui_request" }>;
export type CardProps = {
  environmentId: EnvironmentId;
  item: Item;
  visibility: OrchestrationV2ProjectedTurnItem["visibility"];
};
type Draft = { values: AgentCardValues; revision: number };
type Editor = {
  draft?: Draft;
  past: Draft[];
  future: Draft[];
  local: Record<string, Record<string, string>>;
  busy?: string;
  error?: string;
  correcting?: boolean;
  latest?: boolean;
  original?: boolean;
  expanded?: boolean;
  hidden?: boolean;
  dismissal?: ReturnType<typeof setTimeout>;
  previous?: AgentCardValues;
  acknowledged?: Draft;
};
const empty: Editor = { past: [], future: [], local: {} };
// Transcript cells can unmount during editing or the dismissal grace period.
const editors = Atom.family((_key: string) =>
  Atom.make<Editor>(empty).pipe(Atom.setIdleTTL(30 * 60_000)),
);
const noSource = Atom.make(null);
type CardRuntime = {
  details: Pick<
    ReturnType<typeof createEnvironmentThreadDetailAtoms>,
    "quietThreadAtom" | "statusAtom" | "errorAtom"
  >;
  shells: Pick<ReturnType<typeof createEnvironmentThreadShellAtoms>, "threadShellAtom">;
  commands: Pick<
    ReturnType<typeof createThreadEnvironmentAtoms>,
    "interruptTurn" | "retryWorkspacePreparation" | "cancelQueuedRun"
  >;
  stopWorkflow: ReturnType<typeof createOrchestrationEnvironmentAtoms>["stopWorkflow"];
  canOperate: boolean;
};
function cardView({ view }: Item, m: M): AgentCardView | null {
  const base = { type: "card", version: 1, title: view.title, mode: "question" } as const;
  const header = { id: "legacy", title: view.title };
  switch (view.type) {
    case "card":
      return view;
    case "plan":
      return {
        ...base,
        blocks: [
          {
            ...header,
            type: "choice",
            options: view.plans.map((p) => ({
              id: p.id,
              label: p.title,
              description: p.detail,
            })) as [
              { id: string; label: string; description: string },
              ...{ id: string; label: string; description: string }[],
            ],
          },
          {
            type: "form",
            id: "notes",
            title: view.title,
            fields: [{ id: "note", label: m(msg("Note")), kind: "multiline" }],
          },
        ],
      };
    case "checklist":
      return {
        ...base,
        blocks: [
          { ...header, type: "checklist", min: 0, items: [view.items[0]!, ...view.items.slice(1)] },
        ],
      };
    case "draft":
      return {
        ...base,
        mode: "workspace",
        blocks: [
          {
            ...header,
            type: "draft",
            body: view.body,
            suggestions: view.suggestions?.map((s, i) => ({ ...s, id: String(i) })) ?? [],
          },
        ],
      };
    case "composition":
      return null;
  }
}
function originalValues(item: Item, view: AgentCardView) {
  const answer = item.result?.status === "submitted" ? item.result.answer : null;
  switch (answer?.type) {
    case "card":
      return answer.values;
    case "plan":
      return { legacy: answer.planId, notes: { note: answer.note } };
    case "checklist":
      return { legacy: answer.checkedIds };
    default:
      return initialCardValues(view);
  }
}
function submission(item: Item, values: AgentCardValues): ShowUiAnswerResult {
  if (item.view.type === "plan")
    return {
      status: "submitted",
      answer: {
        type: "plan",
        planId: String(values.legacy),
        note: String((values.notes as { note?: string }).note ?? ""),
      },
    };
  if (item.view.type === "checklist")
    return {
      status: "submitted",
      answer: { type: "checklist", checkedIds: values.legacy as readonly string[] },
    };
  return { status: "submitted", answer: { type: "card", values } };
}
export function useMobileCard(
  { environmentId, threadId, item, visibility }: CardProps & { threadId: ThreadId },
  server: Pick<
    ReturnType<typeof createServerEnvironmentAtoms>,
    "answerUiRequest" | "editUiCard" | "editUiDraft"
  >,
  m: M,
  runtime: CardRuntime,
) {
  const registry = useContext(RegistryContext);
  const atom = editors(JSON.stringify([environmentId, item.threadId, item.id, visibility]));
  const state = useAtomValue(atom);
  const patch = (change: Partial<Editor>) => registry.update(atom, (s) => ({ ...s, ...change }));
  const { result, cardEdit, draftEdit } = item;
  const submitted = result?.status === "submitted" || cardEdit?.sent === true;
  const cancelled = result?.status === "cancelled";
  const view = cardView(item, m);
  const ref = scopeThreadRef(environmentId, threadId);
  const tracking = view?.blocks.some((b) => b.type === "board" || b.type === "progress");
  const images = view?.blocks.some(
    (b) => b.type === "gallery" || (b.type === "annotation" && b.image),
  );
  const source = useAtomValue(
    tracking || images ? runtime.details.quietThreadAtom(ref) : noSource,
  )?.projection;
  const background = useAtomValue(
    tracking ? runtime.shells.threadShellAtom(ref) : noSource,
    (shell) => shell?.pendingBackgroundTasks,
  );
  const status = useAtomValue(tracking ? runtime.details.statusAtom(ref) : noSource);
  const error = useAtomValue(tracking ? runtime.details.errorAtom(ref) : noSource);
  const canStopWorkflow = useAtomValue(
    tracking ? runtime.stopWorkflow.permissionAtom(environmentId) : noSource,
  );
  const waiting = result === null && view?.mode === "question";
  const legacyDraft = item.view.type === "draft";
  const canAnswer = useAtomValue(server.answerUiRequest.permissionAtom(environmentId));
  const canEdit = useAtomValue(server.editUiCard.permissionAtom(environmentId));
  const canDraft = useAtomValue(server.editUiDraft.permissionAtom(environmentId));
  const allowed =
    visibility === "local" &&
    (waiting ? canAnswer : legacyDraft ? canDraft : item.view.type === "card" && canEdit);
  const rows: Row[] = [];
  const header: Control[] = [];
  const footer: Control[] = [];
  const button = (
    label: string,
    press: () => void,
    disabled = false,
    primary = false,
  ): Control => ({ type: "button", label, press, disabled, primary });
  const text = (label: string, emphasis = false): Control => ({ type: "text", label, emphasis });
  const title = item.view.title;
  const documentOnly =
    view?.mode === "workspace" &&
    view.blocks.length === 1 &&
    view.blocks[0].type === "draft" &&
    !submitted;
  const projectedRevision = waiting ? -1 : (cardEdit?.revision ?? draftEdit?.revision ?? 0);
  // RPC completion can precede the corresponding thread update.
  const acknowledged =
    documentOnly && state.acknowledged && state.acknowledged.revision > projectedRevision
      ? state.acknowledged
      : undefined;
  const revision = acknowledged?.revision ?? projectedRevision;
  const pendingSave =
    documentOnly &&
    allowed &&
    !cancelled &&
    !state.error &&
    !state.busy &&
    state.draft?.revision === revision
      ? state.draft
      : undefined;
  const saveDocument = useEffectEvent(() => {
    if (pendingSave && registry.get(atom).draft === pendingSave) void send("save");
  });
  useEffect(() => {
    if (!pendingSave) return;
    const timer = setTimeout(saveDocument, 800);
    return () => clearTimeout(timer);
  }, [pendingSave]);
  if (!view) {
    const controls = [
      text(title, true),
      text(
        submitted
          ? m(msg("Submitted"))
          : cancelled
            ? m(msg("Cancelled"))
            : m(msg("Open this card on web or desktop.")),
      ),
    ];
    if (result?.status === "submitted" && result.answer.type === "composition")
      controls.push(text(JSON.stringify(result.answer.values, null, 2)));
    return [{ key: "legacy", controls }];
  }
  const original: AgentCardValues = originalValues(item, view);
  const saved: AgentCardValues =
    acknowledged?.values ??
    cardEdit?.values ??
    (legacyDraft && draftEdit
      ? {
          legacy: {
            body: draftEdit.body,
            decisions: (draftEdit.reviewed ?? []).map((id) => ({
              id: String(id),
              decision: "reviewed",
            })),
          },
        }
      : original);
  const conflict = !!state.draft && state.draft.revision !== revision;
  const receipt = cancelled || (submitted && !state.correcting);
  const editable = allowed && !receipt && !(conflict && state.latest);
  const draftValues =
    receipt && state.original ? original : editable ? (state.draft?.values ?? saved) : saved;
  const values = activeCardValues(view.blocks, draftValues);
  const single = view.blocks.length === 1 ? view.blocks[0] : null;
  const immediate = waiting && single?.type === "choice" && !view.actionLabel;
  const action = state.correcting
    ? m(msg("Update answer"))
    : (view.actionLabel ??
      (single?.type === "ranking"
        ? m(msg("Confirm order"))
        : single?.type === "choice"
          ? m(msg("Confirm"))
          : single?.type === "checklist" || single?.type === "comparison"
            ? m(msg("Confirm selection"))
            : single?.type === "gallery"
              ? m(msg("Use selected"))
              : single?.type === "diff"
                ? m(msg("Submit review"))
                : single?.type === "draft"
                  ? m(msg("Use draft"))
                  : m(msg("Submit"))));
  const valid =
    (legacyDraft
      ? (values.legacy as { body: string }).body.length <= 12000
      : validCardAnswer(view, values)) &&
    (item.view.type !== "plan" || ((values.notes as { note?: string }).note?.length ?? 0) <= 2000);
  const canSave =
    !!state.draft && !conflict && (legacyDraft ? valid : validCardSnapshot(view, values));
  const input = { threadId: item.threadId, turnItemId: item.id };
  async function send(kind: "submit" | "cancel" | "save" | "followUp", next = values) {
    if (!editable || registry.get(atom).busy || conflict || (kind === "save" && !canSave)) return;
    patch({ busy: kind, error: undefined });
    const opts = { reportFailure: false };
    try {
      const draft = next.legacy as { body: string; decisions: { id: string }[] };
      const outcome = waiting
        ? await runAtomCommand(
            registry,
            server.answerUiRequest,
            {
              environmentId,
              input: {
                ...input,
                result:
                  kind === "cancel"
                    ? { status: "cancelled", reason: "dismissed" }
                    : submission(item, next),
              },
            },
            opts,
          )
        : legacyDraft
          ? await runAtomCommand(
              registry,
              server.editUiDraft,
              {
                environmentId,
                input: {
                  ...input,
                  expectedRevision: revision,
                  body: draft.body,
                  reviewed: draft.decisions.map((d) => Number(d.id)),
                },
              },
              opts,
            )
          : await runAtomCommand(
              registry,
              server.editUiCard,
              {
                environmentId,
                input: {
                  ...input,
                  expectedRevision: revision,
                  values: next,
                  followUp: kind === "followUp",
                },
              },
              opts,
            );
      if (outcome._tag === "Success") {
        registry.update(atom, (current) => {
          if (kind !== "save" || !documentOnly) return { ...empty, local: current.local };
          // A save can finish after another keystroke. Only acknowledge the snapshot we sent.
          const draft =
            current.draft && current.draft !== state.draft
              ? { ...current.draft, revision: revision + 1 }
              : undefined;
          return {
            ...current,
            previous: saved,
            acknowledged: { values: next, revision: revision + 1 },
            draft,
            busy: undefined,
          };
        });
        return;
      }
    } catch {
      /* Keep the draft available for retry after a disconnected command. */
    }
    patch({ busy: undefined, error: kind, dismissal: undefined });
  }
  const choice = single?.type === "choice" ? values[single.id] : null;
  const choiceLabel =
    single?.type === "choice"
      ? (single.options.find((o) => o.id === choice)?.label ??
        (choice && typeof choice === "object" && "custom" in choice ? String(choice.custom) : null))
      : null;
  const quiet = (label: string, press: () => void): Control => ({
    type: "button",
    label,
    press,
    quiet: true,
  });
  if (cancelled || (!receipt && (state.hidden || state.dismissal !== undefined))) {
    const label =
      cancelled && result.reason !== "dismissed" ? m(msg("Cancelled")) : m(msg("Dismissed"));
    const controls: Control[] = [{ type: "text", label: `${title} - ${label}`, compact: true }];
    if (!cancelled && !state.busy)
      controls.push(
        quiet(waiting ? m(msg("Undo")) : m(msg("Reopen")), () => {
          clearTimeout(state.dismissal);
          patch({ dismissal: undefined, hidden: false });
        }),
      );
    return [{ key: "receipt", controls }];
  }
  if (receipt) {
    const selected = single && values[single.id];
    const summary =
      (single?.type === "ranking" || single?.type === "checklist") && Array.isArray(selected)
        ? selected
            .map((id) => single.items.find((i) => id === i.id)?.label)
            .join(single.type === "ranking" ? " → " : ", ")
        : choiceLabel;
    header.push(
      {
        type: "text",
        label: `✓ ${title}${summary ? `: ${summary}` : ""}`,
        compact: !state.expanded,
        emphasis: true,
      },
      quiet(state.expanded ? m(msg("Hide details")) : m(msg("Details")), () =>
        patch({ expanded: !state.expanded }),
      ),
    );
    if (!state.expanded) return [{ key: "receipt", controls: header }];
    if (result?.status === "submitted" && cardEdit)
      header.push(
        quiet(state.original ? m(msg("View latest")) : m(msg("View original answer")), () =>
          patch({ original: !state.original }),
        ),
      );
  } else {
    header.push(text(title, true));
    if (allowed && !state.correcting && !state.busy && !conflict)
      (documentOnly ? footer : header).push(
        quiet(m(msg("Dismiss")), () => {
          if (registry.get(atom).busy || registry.get(atom).dismissal !== undefined) return;
          if (!waiting) return patch({ hidden: true });
          const dismissal = setTimeout(() => {
            if (registry.get(atom).dismissal === dismissal) void send("cancel");
          }, 5000);
          patch({ dismissal });
        }),
      );
  }
  const tools = documentOnly ? footer : header;
  const externalSave =
    documentOnly &&
    state.acknowledged !== undefined &&
    state.acknowledged.revision < projectedRevision;
  if (documentOnly && !externalSave && editable && state.previous && !state.busy && !conflict) {
    const previous = state.previous;
    tools.push(
      quiet(m(msg("Restore previous save")), () =>
        patch({
          draft: { values: previous, revision },
          past: [{ values: draftValues, revision }],
          future: [],
          error: undefined,
        }),
      ),
    );
  }
  if (
    editable &&
    (state.draft ||
      (documentOnly && !externalSave && (state.past.length || state.future.length))) &&
    !conflict
  ) {
    const { past, future } = state;
    const draft = state.draft ?? { values: saved, revision };
    tools.push(
      button(
        m(msg("Undo")),
        () =>
          patch({
            draft: { ...past.at(-1)!, revision },
            past: past.slice(0, -1),
            future: [draft, ...future],
          }),
        !past.length || !!state.busy,
      ),
      button(
        m(msg("Redo")),
        () =>
          patch({
            draft: { ...future[0]!, revision },
            past: [...past, draft],
            future: future.slice(1),
          }),
        !future.length || !!state.busy,
      ),
    );
    if (!documentOnly)
      tools.push(
        button(
          m(msg("Reset")),
          () => registry.set(atom, { ...empty, correcting: state.correcting }),
          !!state.busy,
        ),
      );
  }
  if (header.length) rows.push({ key: "title", controls: header });
  const work: WorkEntry[] = [];
  if (tracking && source) {
    const live =
      status === "live" && error === null && editable && !conflict && item.threadId === threadId;
    const operate = live && runtime.canOperate;
    const command = (label: string, sendCommand: () => Promise<{ _tag: string }>) =>
      button(label, async () => {
        if (registry.get(atom).busy) return;
        patch({ busy: "work", error: undefined });
        const outcome = await sendCommand();
        patch({ busy: undefined, error: outcome._tag === "Success" ? undefined : "work" });
      });
    const opts = { reportFailure: false };
    const included = new Set<string>();
    for (const task of source.subagents) {
      if (task.threadId !== threadId) continue;
      included.add(task.id);
      const target = resolveSubagentStopTarget(task);
      work.push({
        taskId: task.id,
        label: `${task.title ?? task.id}: ${task.status}`,
        logs: [task.progress, task.result].filter((line): line is string => !!line),
        action:
          target?.kind === "workflow" && live && canStopWorkflow
            ? command(m(msg("Stop workflow")), () =>
                runAtomCommand(
                  registry,
                  runtime.stopWorkflow,
                  { environmentId, input: target.input },
                  opts,
                ),
              )
            : target?.kind === "subagent" && operate
              ? command(m(msg("Stop")), () =>
                  runAtomCommand(
                    registry,
                    runtime.commands.interruptTurn,
                    { environmentId, input: target.input },
                    opts,
                  ),
                )
              : undefined,
      });
    }
    for (const task of background ?? []) {
      if (included.has(task.taskId)) continue;
      work.push({
        taskId: task.taskId,
        label: `${task.description || task.command || task.taskId}: ${task.needsUserAction ? m(msg("Waiting")) : m(msg("Pending"))}`,
        logs: task.outputTail?.map((line) => line.text) ?? [],
      });
    }
    const runs = new Set(
      view.blocks.flatMap((b) => (b.type === "progress" ? (b.runIds ?? []) : [])),
    );
    if (runs.size) {
      const retryable = workspacePreparationRetryRunIds(source.runs, source.turnItems);
      const logs = new Map<string, string[]>();
      for (const entry of source.turnItems) {
        if (entry.threadId !== threadId || !entry.runId || !runs.has(entry.runId)) continue;
        const line =
          entry.type === "error"
            ? entry.failure.message
            : entry.type === "command_execution"
              ? [entry.input, entry.output].filter(Boolean).join("\n")
              : entry.type === "notification"
                ? [entry.summary, entry.detail].filter(Boolean).join("\n")
                : null;
        if (!line) continue;
        const lines = logs.get(entry.runId) ?? [];
        lines.push(line);
        logs.set(entry.runId, lines);
      }
      for (const run of source.runs) {
        if (run.threadId !== threadId || !runs.has(run.id)) continue;
        const args = { environmentId, input: { threadId, runId: run.id } };
        let action: Control | undefined;
        if (operate) {
          if (retryable.has(run.id))
            action = command(m(msg("Retry setup")), () =>
              runAtomCommand(registry, runtime.commands.retryWorkspacePreparation, args, opts),
            );
          else if (run.status === "queued")
            action = command(m(msg("Cancel")), () =>
              runAtomCommand(registry, runtime.commands.cancelQueuedRun, args, opts),
            );
          else if (["preparing", "starting", "running", "waiting"].includes(run.status))
            action = command(m(msg("Stop")), () =>
              runAtomCommand(registry, runtime.commands.interruptTurn, args, opts),
            );
        }
        work.push({
          runId: run.id,
          label: m(msg`Run ${{ number: run.ordinal }}: ${{ status: run.status }}`),
          logs: logs.get(run.id) ?? [],
          action,
        });
      }
    }
  }
  for (const block of view.blocks) {
    const local = state.local[block.id] ?? {};
    const setLocal = (key: string, value: string) =>
      patch({ local: { ...state.local, [block.id]: { ...local, [key]: value } } });
    const update = (value: AgentCardValues[string], instant = false) => {
      if (
        !editable ||
        (registry.get(atom).busy && !(documentOnly && registry.get(atom).busy === "save"))
      )
        return;
      const next = { ...draftValues, [block.id]: value };
      const base = state.draft?.revision ?? revision;
      patch({
        draft: { values: next, revision: base },
        ...(externalSave ? { acknowledged: undefined, previous: undefined } : {}),
        past: [
          ...(externalSave ? [] : state.past.slice(-29)),
          { values: draftValues, revision: base },
        ],
        future: [],
        error: undefined,
      });
      if (instant && immediate && validCardAnswer(view, next)) void send("submit", next);
    };
    const key = JSON.stringify(block.id);
    if (block.title !== title && !documentOnly)
      rows.push({ key, controls: [text(block.title, true)] });
    const controls = mobileCardRows(
      block,
      draftValues,
      update,
      m,
      local,
      setLocal,
      editable,
      work,
      source?.messages,
    );
    for (const row of controls)
      rows.push({
        key: `${key}:${row.key}`,
        controls: row.controls.map((c) =>
          state.busy &&
          (c.type === "button" || (c.type === "field" && !(documentOnly && state.busy === "save")))
            ? { ...c, disabled: true }
            : c,
        ),
      });
    if (
      editable &&
      state.draft &&
      (legacyDraft
        ? !valid
        : documentOnly
          ? !validCardSnapshot(view, values)
          : !validCardValue(block, values[block.id] ?? null))
    )
      rows.push({
        key: `${key}:invalid`,
        controls: [text(m(msg("Check the required answers and limits.")))],
      });
  }
  if (state.error)
    footer.push(
      text(
        state.error === "work"
          ? m(msg("Action failed. Try again."))
          : state.error === "cancel"
            ? m(msg("Could not dismiss. Try again."))
            : m(msg("Changes were not confirmed. Your edits are still here.")),
      ),
    );
  if (state.busy) footer.push(text(state.busy === "save" ? m(msg("Saving…")) : m(msg("Sending…"))));
  else if (!allowed && !receipt) footer.push(text(m(msg("Read only"))));
  else if (allowed && !cancelled) {
    if (submitted && !state.correcting)
      footer.push(
        button(m(msg("Change answer")), () =>
          patch({ correcting: true, original: false, expanded: true }),
        ),
      );
    else if (conflict && state.draft) {
      const draft = state.draft;
      footer.push(
        text(m(msg("A newer version is available. Compare it with your edits before continuing."))),
        button(state.latest ? m(msg("View my edits")) : m(msg("View latest")), () =>
          patch({ latest: !state.latest }),
        ),
        button(m(msg("Discard my edits")), () => registry.set(atom, empty)),
        button(m(msg("Keep my edits")), () =>
          patch({
            draft: { ...draft, revision },
            past: [{ values: saved, revision }],
            future: [],
            latest: false,
          }),
        ),
      );
    } else {
      if (state.correcting) footer.push(quiet(m(msg("Cancel")), () => registry.set(atom, empty)));
      if (view.mode === "workspace" && !submitted && state.draft && (!documentOnly || state.error))
        footer.push(button(m(msg("Save")), () => void send("save"), !canSave));
      if (
        !legacyDraft &&
        (!documentOnly || view.actionLabel) &&
        (!immediate || state.error === "submit" || (typeof choice === "object" && choice !== null))
      )
        footer.push(
          button(
            state.error === "submit" ? m(msg("Retry")) : action,
            () => void send(waiting ? "submit" : "followUp"),
            !valid || (!!state.correcting && JSON.stringify(values) === JSON.stringify(saved)),
            true,
          ),
        );
    }
  }
  if (footer.length) rows.push({ key: "actions", controls: footer });
  return rows;
}
