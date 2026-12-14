import { randomUUID } from "~/lib/utils";
import * as ThreadUndo from "@t3tools/client-runtime/state/thread-undo";
import {
  type AgentCardBlock,
  type ReviewAnswer,
  ReviewAnswers,
  validCardValue,
} from "@t3tools/contracts";
import { wordChanges } from "./wordChanges";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon, BookmarkIcon, ClockIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { showThreadUndoNotice } from "../../../hooks/showThreadUndoNotice";
import { useCopyToClipboard } from "../../../hooks/useCopyToClipboard";
import { useClientSettings } from "../../../hooks/useSettings";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { formatFullTimestamp } from "../../../timestampFormat";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Toggle } from "../../ui/toggle";
import { DraftDocument } from "../DraftDocument";

type Draft = ReviewAnswer["draft"];
type Block = Extract<AgentCardBlock, { type: "draft" }>;
type Props = {
  block: Block;
  value: Schema.Json;
  readOnly: boolean;
  revision: number;
  storageKey: string;
  headerAction?: ReactNode;
  onPendingChange?: (pending: boolean) => void;
  onSave: (value: Schema.Json, expectedRevision: number) => Promise<void>;
};
const Version = Schema.Struct({
  id: Schema.String,
  draft: ReviewAnswers.draft,
  name: Schema.String,
  date: Schema.String,
});
type Version = typeof Version.Type;
const decodeVersions = Schema.decodeUnknownSync(Schema.Array(Version));
const isDraft = Schema.is(ReviewAnswers.draft);
function versions(key: string): readonly Version[] {
  const raw = sessionStorage.getItem(key);
  return raw ? decodeVersions(JSON.parse(raw)) : [];
}
function remember(key: string, draft: Draft, name = "") {
  const history = versions(key);
  if (!name && history[0] && same(history[0].draft, draft)) return;
  const entry = { id: randomUUID(), draft, name, date: new Date().toISOString() };
  const kept = [entry, ...history];
  const automatic = kept.filter((v) => !v.name).slice(0, 30);
  sessionStorage.setItem(key, JSON.stringify(kept.filter((v) => v.name || automatic.includes(v))));
}
function same(a: Draft, b: Draft) {
  return a.body === b.body && JSON.stringify(a.decisions) === JSON.stringify(b.decisions);
}

export function CardDraft({
  block,
  value,
  readOnly,
  revision,
  storageKey,
  headerAction,
  onPendingChange,
  onSave,
}: Props) {
  const gt = useGT();
  const key = `draft-history:v1:${storageKey}`;
  const current = isDraft(value) ? value : { body: block.body, decisions: [] };
  const suggestions = block.suggestions ?? [];
  const reviewed = current.decisions.map((d) => suggestions.findIndex((s) => s.id === d.id));
  const [history, setHistory] = useState<{
    draft: Draft;
    revision: number;
    entries: readonly Version[];
  } | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onError: () => setCopyError(true),
    onCopy: () => setCopyError(false),
  });

  function snapshot(name = "") {
    try {
      remember(key, current, name);
      setStorageError(false);
      return true;
    } catch {
      setStorageError(true);
      return false;
    }
  }
  function openHistory() {
    let entries: readonly Version[] = [];
    try {
      entries = versions(key).filter((v) => validCardValue(block, v.draft, "snapshot"));
    } catch {
      setStorageError(true);
    }
    setHistory({ draft: current, revision, entries });
  }
  const undo = useStableCallback(async (previous: Draft, saved: Draft, base: number) => {
    if (readOnly || !same(current, saved) || (revision !== base && revision !== base + 1))
      throw new Error(gt`This draft changed elsewhere.`);
    await onSave(previous, revision);
    snapshot();
    return AsyncResult.success(undefined);
  });
  return (
    <>
      <DraftDocument
        key={storageKey}
        undoKey={storageKey}
        title={block.title}
        headerAction={headerAction}
        onPendingChange={onPendingChange}
        body={current.body}
        revision={revision}
        changes={suggestions}
        reviewed={reviewed}
        editable={!readOnly}
        copied={isCopied}
        onCopy={(text) => void copyToClipboard(text, undefined)}
        onHistory={openHistory}
        onSave={async (body, expected, done, decision) => {
          const decisions = [...current.decisions];
          if (decision) {
            for (const index of done) {
              const suggestion = suggestions[index];
              if (suggestion && !reviewed.includes(index))
                decisions.push({ id: suggestion.id, decision });
            }
          }
          const next = { body, decisions };
          if (!validCardValue(block, next, "snapshot")) throw new Error("Invalid draft");
          await onSave(next, expected);
          snapshot();
          if (!decision) {
            ThreadUndo.invalidate("draft-review", storageKey);
            return;
          }
          showThreadUndoNotice({
            action: "Reviewed",
            inlineKey: done.length - reviewed.length > 1 ? storageKey : undefined,
            claim: ThreadUndo.begin("draft-review", storageKey),
            failureTitle: gt`Failed to undo draft review`,
            undo: () => undo(current, next, expected),
          });
        }}
      />
      {copyError && (
        <p role="alert">
          <T>Could not copy to clipboard.</T>
        </p>
      )}
      {storageError && !history && (
        <p role="alert">
          <T>Version history is unavailable in this tab.</T>
        </p>
      )}
      {history && (
        <DraftHistory
          block={block}
          current={history.draft}
          entries={history.entries}
          readOnly={readOnly}
          stale={history.revision !== revision || !same(history.draft, current)}
          storageError={storageError}
          close={() => setHistory(null)}
          nameVersion={(name) => {
            if (snapshot(name)) openHistory();
          }}
          restore={async (draft) => {
            if (!snapshot()) return;
            await onSave(draft, history.revision);
            ThreadUndo.invalidate("draft-review", storageKey);
            setHistory(null);
          }}
        />
      )}
    </>
  );
}

function DraftHistory({
  block,
  current,
  entries,
  readOnly,
  stale,
  storageError,
  close,
  nameVersion,
  restore,
}: {
  block: Block;
  current: Draft;
  entries: readonly Version[];
  readOnly: boolean;
  stale: boolean;
  storageError: boolean;
  close: () => void;
  nameVersion: (name: string) => void;
  restore: (draft: Draft) => Promise<void>;
}) {
  const gt = useGT();
  const format = useClientSettings((s) => s.timestampFormat);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<Version | null>(null);
  const [changes, setChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const original = { body: block.body, decisions: [] };
  const list: readonly Version[] = [
    ...entries,
    ...(!same(original, current) && !entries.some((v) => same(original, v.draft))
      ? [{ id: "original", name: gt`Original draft`, draft: original, date: "" }]
      : []),
    ...(block.revisions ?? []).map((v) => ({
      id: `revision:${v.id}`,
      name: v.title,
      draft: { body: v.body, decisions: [] },
      date: "",
    })),
  ];
  const title = (v: Version) => v.name || formatFullTimestamp(v.date, format);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Version history</T>
          </DialogTitle>
          <p className="text-sm text-muted-foreground wrap-anywhere">{block.title}</p>
        </DialogHeader>
        <DialogPanel>
          {stale ? (
            <p role="alert">
              <T>This draft changed. Reopen history to see the latest version.</T>
            </p>
          ) : storageError ? (
            <p role="alert">
              <T>Version history is unavailable in this tab.</T>
            </p>
          ) : null}
          {preview ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  size="sm"
                  variant="ghost-muted"
                  disabled={saving}
                  onClick={() => {
                    setPreview(null);
                    setFailed(false);
                  }}
                >
                  <ArrowLeftIcon />
                  <T>All versions</T>
                </Button>
                {preview.draft.body !== current.body && (
                  <Toggle
                    variant="outline"
                    size="xs"
                    pressed={changes}
                    onPressedChange={setChanges}
                  >
                    <T>Show changes</T>
                  </Toggle>
                )}
              </div>
              <div className="space-y-3 border-t pt-4 wrap-anywhere">
                <h3 className="font-medium">{title(preview)}</h3>
                <div className="whitespace-pre-wrap text-base leading-7">
                  {changes ? (
                    <DraftChanges before={current.body} after={preview.draft.body} />
                  ) : (
                    preview.draft.body
                  )}
                </div>
                {current.body === preview.draft.body && !same(current, preview.draft) && (
                  <p className="text-sm text-muted-foreground">
                    <T>Only suggestion decisions differ.</T>
                  </p>
                )}
              </div>
              {failed && (
                <p role="alert">
                  <T>Could not restore this version. Try again.</T>
                </p>
              )}
            </>
          ) : (
            <>
              {!readOnly && (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!name.trim() || stale) return;
                    nameVersion(name.trim());
                    setName("");
                  }}
                >
                  <Input
                    aria-label={gt`Name current version`}
                    placeholder={gt`Name current version`}
                    maxLength={100}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <Button
                    size="sm"
                    type="submit"
                    variant="outline"
                    disabled={!name.trim() || stale}
                  >
                    <T>Save version</T>
                  </Button>
                </form>
              )}
              <div className="divide-y divide-border/60">
                {list.map((v) => (
                  <button
                    type="button"
                    key={v.id}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-muted focus-visible:outline-ring"
                    onClick={() => {
                      setChanges(false);
                      setPreview(v);
                    }}
                  >
                    {v.name ? (
                      <BookmarkIcon className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{title(v)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {v.name && v.date ? formatFullTimestamp(v.date, format) : v.draft.body}
                      </span>
                    </span>
                    {same(v.draft, current) && (
                      <span className="text-xs text-muted-foreground">
                        <T>Current</T>
                      </span>
                    )}
                  </button>
                ))}
                {!list.length && (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    <T>No earlier versions yet.</T>
                  </p>
                )}
              </div>
            </>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={close}>
            <T>Close</T>
          </Button>
          {preview && !readOnly && (
            <Button
              disabled={saving || stale || same(preview.draft, current)}
              onClick={async () => {
                setSaving(true);
                setFailed(false);
                try {
                  await restore(preview.draft);
                } catch {
                  setFailed(true);
                }
                setSaving(false);
              }}
            >
              <T>Restore version</T>
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function DraftChanges({ before, after }: { before: string; after: string }) {
  const parts = wordChanges(before, after, 400);
  const fragments = parts.map((part) => {
    return part.removed ? (
      <del
        key={part.offset}
        className="rounded-sm bg-diff-deletion/15 text-diff-deletion-foreground"
      >
        {part.value}
      </del>
    ) : part.added ? (
      <ins
        key={part.offset}
        className="rounded-sm bg-diff-addition/15 text-diff-addition-foreground no-underline"
      >
        {part.value}
      </ins>
    ) : (
      part.value
    );
  });
  return (
    <div className="divide-y divide-border/60">
      <p className="pb-3">
        <span aria-hidden className="me-2 text-diff-deletion-foreground">
          −
        </span>
        {fragments.filter((_, i) => !parts[i]?.added)}
      </p>
      <p className="pt-3">
        <span aria-hidden className="me-2 text-diff-addition-foreground">
          +
        </span>
        {fragments.filter((_, i) => !parts[i]?.removed)}
      </p>
    </div>
  );
}
