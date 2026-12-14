import { useAtomValue } from "@effect/atom-react";
import {
  initialCardValues,
  validCardAnswer,
  validCardSnapshot,
  type AgentCardBlock,
  type AgentCardValues,
  type AgentCardView,
  type EnvironmentId,
  type OrchestrationV2ProjectedTurnItem,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts";
import type * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { CircleCheckIcon, PencilIcon, CheckIcon, XIcon, Undo2Icon, Redo2Icon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../../ui/button";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../../ui/tooltip";
import { useCardEditor } from "./cardEditor";

import { Decisions } from "./Decisions";

const CardDraft = lazy(async () => ({ default: (await import("./CardDraft")).CardDraft }));
const Data = lazy(async () => ({ default: (await import("./Data")).Data }));
const Review = lazy(async () => ({ default: (await import("./Review")).Review }));
const Work = lazy(async () => ({ default: (await import("./Work")).Work }));

type Props = {
  environmentId: EnvironmentId;
  item: Extract<OrchestrationV2TurnItem, { type: "ui_request" }>;
  visibility: OrchestrationV2ProjectedTurnItem["visibility"];
};

export function AgentCard(props: Props) {
  const { item, environmentId } = props;
  if (item.view.type !== "card") return null;
  const storageKey =
    "agent-card:v1:" + JSON.stringify([environmentId, item.threadId, item.id, props.visibility]);
  return <CardContent key={storageKey} {...props} storageKey={storageKey} view={item.view} />;
}

function answerSummary(block: AgentCardBlock, value: Schema.Json | undefined) {
  if ((block.type === "checklist" || block.type === "ranking") && Array.isArray(value)) {
    const labels = new Map(block.items.map((item) => [item.id, item.label]));
    return (
      value
        .flatMap((id) => (typeof id === "string" && labels.has(id) ? [labels.get(id)] : []))
        .join(block.type === "ranking" ? " → " : ", ") || null
    );
  }
  if (block.type !== "choice") return null;
  if (value && typeof value === "object" && "custom" in value && typeof value.custom === "string")
    return value.custom;
  return block.options.find((option) => option.id === value)?.label;
}

function CardContent({
  item,
  environmentId,
  visibility,
  view,
  storageKey,
}: Props & { view: AgentCardView; storageKey: string }) {
  const gt = useGT();
  const { threadId, id: turnItemId, result, cardEdit } = item;
  const hiddenKey = `${storageKey}:hidden`;
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(hiddenKey) === "1";
    } catch {
      return false;
    }
  });
  function hide(next: boolean) {
    setHidden(next);
    try {
      if (next) sessionStorage.setItem(hiddenKey, "1");
      else sessionStorage.removeItem(hiddenKey);
    } catch {
      /* Storage can be disabled. */
    }
  }
  const [pendingDrafts, setPendingDrafts] = useState<readonly string[]>([]);
  const [savedRevision, setSavedRevision] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [inspectOriginal, setInspectOriginal] = useState(false);
  const [inspectLatest, setInspectLatest] = useState(false);
  const { editor, state } = useCardEditor(storageKey);
  const answerCommand = serverEnvironment.answerUiRequest;
  const editCommand = serverEnvironment.editUiCard;
  const mayAnswer = useAtomValue(answerCommand.permissionAtom(environmentId));
  const mayEdit = useAtomValue(editCommand.permissionAtom(environmentId));
  const answer = useAtomCommand(answerCommand, { label: "answer card", reportFailure: false });
  const edit = useAtomCommand(editCommand, { label: "save card", reportFailure: false });
  const waiting = view.mode === "question" && result === null;
  const submitted = result?.status === "submitted" || cardEdit?.sent === true;
  const cancelled = result?.status === "cancelled";
  const receipt = submitted || cancelled;
  const permitted = visibility === "local" && (waiting ? mayAnswer : mayEdit);
  const revision = waiting ? -1 : (cardEdit?.revision ?? 0);
  const original =
    result?.status === "submitted" && result.answer.type === "card"
      ? result.answer.values
      : initialCardValues(view);
  const saved = cardEdit?.values ?? original;
  const correcting = submitted && state.draft !== null && state.busy === null;
  const showingOriginal =
    result?.status === "submitted" && !!cardEdit && !correcting && inspectOriginal;
  const conflict = state.draft != null && state.draft.revision !== revision;
  const locked =
    state.busy !== null ||
    !permitted ||
    cancelled ||
    (submitted && !correcting) ||
    (conflict && inspectLatest);
  const values = showingOriginal
    ? original
    : (submitted && !correcting) || cancelled || !permitted || (conflict && inspectLatest)
      ? saved
      : (state.draft?.values ?? saved);
  const single = view.blocks.length === 1 ? view.blocks[0] : null;
  const immediate = waiting && single?.type === "choice" && !view.actionLabel;
  const documentOnly = single?.type === "draft" && view.mode === "workspace" && !submitted;
  const draftPending = pendingDrafts.length > 0 || (documentOnly && revision < savedRevision);
  const show = !receipt || expanded || correcting;
  const summary =
    single && submitted && !correcting ? answerSummary(single, values[single.id]) : null;
  const action = correcting
    ? gt`Update answer`
    : (view.actionLabel ??
      (single?.type === "ranking"
        ? gt`Confirm order`
        : single?.type === "choice"
          ? gt`Confirm`
          : single?.type === "checklist" || single?.type === "comparison"
            ? gt`Confirm selection`
            : single?.type === "gallery"
              ? gt`Use selected`
              : single?.type === "diff"
                ? gt`Submit review`
                : single?.type === "draft"
                  ? gt`Use draft`
                  : gt`Submit`));
  const gallery = single?.type === "gallery" ? values[single.id] : null;
  const emptySelection =
    gallery &&
    typeof gallery === "object" &&
    "favorites" in gallery &&
    Array.isArray(gallery.favorites) &&
    !gallery.favorites.length &&
    "marks" in gallery &&
    Array.isArray(gallery.marks) &&
    !gallery.marks.length;
  const valid = !emptySelection && validCardAnswer(view, values);
  const canSave = state.draft !== null && !conflict && validCardSnapshot(view, values);
  const input = { threadId, turnItemId };

  function submit(next: AgentCardValues) {
    if (locked || draftPending || !waiting || !validCardAnswer(view, next)) return;
    void editor.send(
      "submit",
      async () =>
        (
          await answer({
            environmentId,
            input: {
              ...input,
              result: { status: "submitted", answer: { type: "card", values: next } },
            },
          })
        )._tag === "Success",
    );
  }
  function cancel() {
    if (locked || !waiting) return;
    void editor.send(
      "cancel",
      async () =>
        (
          await answer({
            environmentId,
            input: { ...input, result: { status: "cancelled", reason: "dismissed" } },
          })
        )._tag === "Success",
    );
  }
  function save(followUp: boolean) {
    if (locked || draftPending || waiting || conflict || !(followUp ? valid : canSave)) return;
    void editor.send(followUp ? "continue" : "save", async () => {
      const exit = await edit({
        environmentId,
        input: { ...input, expectedRevision: revision, values, followUp },
      });
      if (exit._tag !== "Success") return false;
      setInspectOriginal(false);
      setExpanded(false);
      return true;
    });
  }
  function control(block: AgentCardBlock) {
    const update = (value: Schema.Json, send = false) => {
      if (locked) return;
      const next = { ...values, [block.id]: value };
      const base = state.draft?.revision ?? revision;
      editor.change({ values, revision: base }, { values: next, revision: base });
      if (send) submit(next);
    };
    const props = {
      value: values[block.id] ?? null,
      onChange: (v: Schema.Json) => update(v),
      readOnly: locked,
      focused: false,
    };
    switch (block.type) {
      case "draft":
        return (
          <CardDraft
            headerAction={documentOnly ? dismiss : undefined}
            onPendingChange={(pending) =>
              setPendingDrafts((ids) => {
                if (ids.includes(block.id) === pending) return ids;
                return pending ? [...ids, block.id] : ids.filter((id) => id !== block.id);
              })
            }
            block={block}
            value={props.value}
            readOnly={locked}
            revision={revision}
            storageKey={JSON.stringify([storageKey, block.id])}
            onSave={async (value, expectedRevision) => {
              if (
                expectedRevision !== revision ||
                locked ||
                conflict ||
                editor.get().busy ||
                editor.get().draft !== state.draft
              )
                throw new Error("Stale draft");
              if (!documentOnly) {
                update(value);
                return;
              }
              const next = { ...values, [block.id]: value };
              if (!validCardSnapshot(view, next)) throw new Error("Invalid draft");
              const exit = await edit({
                environmentId,
                input: { ...input, expectedRevision, values: next, followUp: false },
              });
              if (exit._tag !== "Success") throw new Error("Draft save failed");
              setSavedRevision(expectedRevision + 1);
            }}
          />
        );
      case "choice":
      case "checklist":
      case "ranking":
      case "form":
      case "questionnaire":
      case "comparison":
        return (
          <Decisions
            {...props}
            block={block}
            onSubmit={immediate ? (v) => update(v, true) : undefined}
          />
        );
      case "chart":
      case "grid":
      case "metrics":
      case "artifacts":
      case "timeline":
      case "results":
        return <Data {...props} block={block} values={values} />;
      case "board":
      case "progress":
        return <Work {...props} block={block} environmentId={environmentId} threadId={threadId} />;
      default:
        return (
          <Review {...props} block={block} environmentId={environmentId} threadId={threadId} />
        );
    }
  }
  if (submitted && !correcting && single?.type === "choice") {
    const latest = saved[single.id];
    const description = single.options.find((option) => option.id === latest)?.description;
    return (
      <section
        data-v2-item-type="ui_request"
        aria-label={view.title}
        className="max-w-[540px] rounded-xl border border-border/70 bg-card px-4 py-3 text-sm"
      >
        <h3 className="mb-2 font-medium wrap-anywhere" dir="auto">
          {view.title}
        </h3>
        <div className="flex items-center gap-2">
          <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 font-medium wrap-anywhere" dir="auto">
            {summary}
          </span>
          {permitted && (
            <Button
              size="compact"
              variant="ghost-muted"
              disabled={!!state.busy}
              onClick={() => editor.begin({ values: saved, revision })}
            >
              <PencilIcon />
              <T>Change answer</T>
            </Button>
          )}
        </div>
        {description && (
          <p className="ps-6 text-xs leading-5 text-muted-foreground wrap-anywhere" dir="auto">
            {description}
          </p>
        )}
      </section>
    );
  }
  const dismissed =
    (hidden && !receipt) ||
    ((state.dismissing || state.busy === "cancel") && waiting) ||
    (cancelled && result.reason === "dismissed");
  if (dismissed || cancelled)
    return (
      <section
        data-v2-item-type="ui_request"
        aria-label={view.title}
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-2xl border border-foreground/10 bg-card px-4 py-2 text-sm text-muted-foreground",
          single?.type === "choice" && "max-w-[540px] rounded-xl border-border/70",
        )}
      >
        <span dir="auto" className="min-w-0 flex-1 truncate font-medium text-foreground">
          {view.title}
        </span>
        <span role="status" className="text-xs">
          {dismissed ? <T>Dismissed</T> : <T>Cancelled</T>}
        </span>
        {!cancelled && !state.busy && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-sm-pill"
                  onClick={() => (waiting ? editor.undoDismiss() : hide(false))}
                >
                  <Undo2Icon />
                  <span className="sr-only">{waiting ? <T>Undo</T> : <T>Reopen</T>}</span>
                </Button>
              }
            />
            <TooltipPopup>{waiting ? <T>Undo</T> : <T>Reopen</T>}</TooltipPopup>
          </Tooltip>
        )}
      </section>
    );
  const dismiss = permitted && !receipt && (
    <Button
      variant="ghost-muted"
      size="icon-sm-pill"
      aria-label={gt`Dismiss`}
      disabled={locked || draftPending}
      onClick={() => (waiting ? editor.dismiss(cancel) : hide(true))}
    >
      <XIcon />
    </Button>
  );
  return (
    <section
      data-v2-item-type="ui_request"
      aria-label={view.title}
      aria-busy={!!state.busy}
      onBlur={(event) => {
        if (
          view.mode === "workspace" &&
          !documentOnly &&
          !submitted &&
          permitted &&
          canSave &&
          !locked &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          save(false);
      }}
      className={cn(
        "min-w-0 text-sm text-foreground",
        emptySelection &&
          !correcting &&
          !submitted &&
          !state.error &&
          "has-[[data-gallery-unavailable]]:[&>footer]:hidden",
        !documentOnly && "rounded-2xl border border-foreground/10 bg-card",
        single?.type === "choice" && "max-w-[540px]",
      )}
    >
      {!documentOnly && (
        <header className="flex min-h-11 items-center gap-2 px-4 py-2">
          {submitted && !correcting ? (
            <button
              type="button"
              aria-expanded={show}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-start focus-visible:outline-ring"
              onClick={() => setExpanded(!expanded)}
            >
              <CheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span
                  dir="auto"
                  className={cn(
                    "block truncate",
                    summary ? "text-xs text-muted-foreground" : "font-medium",
                  )}
                >
                  {view.title}
                </span>
                {summary && (
                  <span dir="auto" className="block truncate font-medium">
                    {summary}
                  </span>
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                {show ? <T>Hide details</T> : <T>Details</T>}
              </span>
            </button>
          ) : (
            <h3 dir="auto" className="min-w-0 flex-1 text-sm leading-5 font-medium wrap-anywhere">
              {view.title}
            </h3>
          )}
          {show && !locked && (state.past.length > 0 || state.future.length > 0) && (
            <div className="flex gap-1">
              <Button
                variant="ghost-muted"
                size="icon-sm-pill"
                aria-label={gt`Undo`}
                disabled={!state.past.length}
                onClick={editor.undo}
              >
                <Undo2Icon />
              </Button>
              <Button
                variant="ghost-muted"
                size="icon-sm-pill"
                aria-label={gt`Redo`}
                disabled={!state.future.length}
                onClick={editor.redo}
              >
                <Redo2Icon />
              </Button>
            </div>
          )}
          {dismiss}
        </header>
      )}
      {show && (
        <>
          {result?.status === "submitted" && cardEdit && !correcting && (
            <div className="flex items-center justify-between gap-2 px-4 pb-2 text-xs text-muted-foreground">
              {showingOriginal ? <T>Original answer</T> : <T>Corrected answer</T>}
              <Button
                size="sm-pill"
                variant="ghost"
                onClick={() => setInspectOriginal(!showingOriginal)}
              >
                {showingOriginal ? <T>View latest</T> : <T>View original</T>}
              </Button>
            </div>
          )}
          {view.blocks.map((block) => (
            <div
              key={block.id}
              className={cn("min-w-0", !documentOnly && "border-t border-foreground/10")}
            >
              {block.title !== view.title && block.type !== "draft" && (
                <h4 className="px-4 pt-3 font-medium wrap-anywhere">{block.title}</h4>
              )}
              <Suspense
                fallback={
                  <p className="p-4 text-muted-foreground">
                    <T>Loading…</T>
                  </p>
                }
              >
                {control(block)}
              </Suspense>
            </div>
          ))}
          {state.error && (
            <p role="alert" className="px-4 py-2 text-destructive">
              {state.error === "cancel" ? (
                <T>Could not dismiss. Try again.</T>
              ) : (
                <T>Changes were not confirmed. Your edits are still here.</T>
              )}
            </p>
          )}
          {conflict && permitted && (
            <div role="status" className="flex flex-wrap items-center gap-2 px-4 py-2">
              <p className="basis-full">
                <T>A newer version is available. Compare it with your edits before continuing.</T>
              </p>
              <Button size="sm" variant="outline" onClick={() => setInspectLatest(!inspectLatest)}>
                {inspectLatest ? <T>View my edits</T> : <T>View latest</T>}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  editor.reset();
                  setInspectLatest(false);
                }}
              >
                <T>Discard my edits</T>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (state.draft)
                    editor.change(
                      { values: saved, revision },
                      { values: state.draft.values, revision },
                    );
                  setInspectLatest(false);
                }}
              >
                <T>Keep my edits</T>
              </Button>
            </div>
          )}
          {!permitted && !receipt && (
            <p className="px-4 pb-3 text-xs text-muted-foreground">
              <T>Read only</T>
            </p>
          )}

          {permitted &&
            (!documentOnly || view.actionLabel) &&
            (!immediate || state.error === "submit") && (
              <footer className="flex flex-wrap items-center justify-end gap-2 px-3 py-2">
                {state.busy && (
                  <span role="status" className="me-auto text-xs text-muted-foreground">
                    {state.busy === "save" ? <T>Saving…</T> : <T>Sending…</T>}
                  </span>
                )}
                {submitted && !correcting ? (
                  <Button
                    size="sm-pill"
                    variant="ghost"
                    onClick={() => {
                      setInspectOriginal(false);
                      editor.begin({ values: saved, revision });
                    }}
                  >
                    <T>Change answer</T>
                  </Button>
                ) : (
                  <>
                    {correcting && (
                      <Button
                        size="sm-pill"
                        variant="ghost"
                        disabled={locked}
                        onClick={() => {
                          editor.reset();
                          setPendingDrafts([]);
                          setInspectOriginal(false);
                        }}
                      >
                        <T>Cancel</T>
                      </Button>
                    )}
                    <Button
                      size="sm-pill"
                      disabled={
                        locked ||
                        draftPending ||
                        !valid ||
                        conflict ||
                        (correcting && JSON.stringify(values) === JSON.stringify(saved))
                      }
                      onClick={() => (waiting ? submit(values) : save(true))}
                    >
                      {state.error === "submit" ? <T>Retry</T> : action}
                    </Button>
                  </>
                )}
              </footer>
            )}
        </>
      )}
    </section>
  );
}
