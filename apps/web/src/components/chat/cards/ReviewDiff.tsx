import type { DiffLineAnnotation, SelectedLineRange } from "@pierre/diffs";
import { SHOW_UI_DRAFT_MAX_LENGTH } from "@t3tools/contracts";
import { MultiFileDiff } from "@pierre/diffs/react";
import { DiffWorkerPoolProvider } from "../../DiffWorkerPoolProvider";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { DIFF_SURFACE_THEME_UNSAFE_CSS, useDiffThemeName } from "~/lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "~/lib/syntaxHighlighting";
import { Menu, MenuTrigger, MenuPopup, MenuItem } from "../../ui/menu";
import { T, useGT } from "gt-react";
import {
  CheckIcon,
  EllipsisIcon,
  Columns2Icon,
  Rows2Icon,
  FileTextIcon,
  MessageSquareIcon,
  PencilIcon,
  Trash2Icon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";

import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import type { Editor } from "./Review";

type Props = Editor<"diff">;
type Change = Props["block"]["changes"][number];
type Answer = Props["value"]["changes"][number];
type Grouping = "file" | "section";

// Keep the plus over the line number, clear of the first character in narrow excerpts.
const reviewCSS = `${DIFF_SURFACE_THEME_UNSAFE_CSS}
[data-utility-button] { margin-right: 0.4ch; }`;

type LineComment = NonNullable<Answer["lineComments"]>[number];
type Anchor = Omit<LineComment, "comment">;
function sameRange(a: Anchor, b: Anchor) {
  return a.side === b.side && a.start === b.start && a.end === b.end;
}
function viewerSide(anchor: Anchor) {
  return anchor.side === "after" ? "additions" : "deletions";
}
function rangeLabel(anchor: Anchor) {
  return `${anchor.side === "after" ? "+" : "-"}${anchor.start}${anchor.start === anchor.end ? "" : `-${anchor.end}`}`;
}
function Comparison({
  change,
  split,
  readOnly,
  notes,
  onChange,
}: {
  change: Change;
  split: boolean;
  readOnly: boolean;
  notes: readonly LineComment[];
  onChange: (notes: readonly LineComment[]) => void;
}) {
  const [editing, setEditing] = useState<Anchor | null>(null);
  const active = readOnly ? null : editing;
  const interactive = !readOnly && !active;
  function begin(range: SelectedLineRange | null) {
    if (!interactive || !range?.side || (range.endSide && range.endSide !== range.side)) return;
    setEditing({
      side: range.side === "additions" ? "after" : "before",
      start: Math.min(range.start, range.end),
      end: Math.max(range.start, range.end),
    });
  }
  function write(anchor: Anchor, comment: string) {
    if (!comment.trim()) {
      onChange(notes.filter((n) => !sameRange(n, anchor)));
    } else if (notes.some((n) => sameRange(n, anchor))) {
      onChange(notes.map((n) => (sameRange(n, anchor) ? { ...n, comment } : n)));
    } else {
      onChange([...notes, { ...anchor, comment }]);
    }
  }
  const groups = new Map<string, DiffLineAnnotation<LineComment[]>>();
  const visible =
    active && !notes.some((n) => sameRange(n, active))
      ? [...notes, { ...active, comment: "" }]
      : notes;
  for (const note of visible) {
    const key = `${note.side}:${note.end}`;
    const group = groups.get(key) ?? { side: viewerSide(note), lineNumber: note.end, metadata: [] };
    group.metadata.push(note);
    groups.set(key, group);
  }
  const appearance = useRenderedAppearance();
  const theme = useDiffThemeName(appearance);
  // These are excerpts, not files. Preserve an actual trailing-newline change.
  const terminate = !change.before.endsWith("\n") && !change.after.endsWith("\n");
  const excerpt = (text: string) => (terminate && text ? text + "\n" : text);
  const name = change.file || "change.txt";
  return (
    <MultiFileDiff<LineComment[]>
      lineAnnotations={[...groups.values()]}
      selectedLines={
        active ? { start: active.start, end: active.end, side: viewerSide(active) } : null
      }
      renderAnnotation={({ metadata }) => (
        <div
          className="font-sans text-foreground"
          data-diff-comment-annotation
          onPointerDown={(e) => e.stopPropagation()}
        >
          {metadata.map((note) => (
            <Comment
              key={rangeLabel(note)}
              name={`${change.title} ${rangeLabel(note)}`}
              file={change.file}
              comment={note.comment}
              readOnly={readOnly}
              showComment={!!active && sameRange(active, note)}
              edit={() => setEditing(note)}
              finishComment={() => setEditing(null)}
              write={(text) => write(note, text)}
            />
          ))}
        </div>
      )}
      oldFile={{ name, contents: excerpt(change.before) }}
      newFile={{ name, contents: excerpt(change.after) }}
      options={{
        diffStyle: split ? "split" : "unified",
        disableFileHeader: true,
        enableGutterUtility: interactive,
        enableLineSelection: interactive,
        ...(interactive ? { onGutterUtilityClick: begin, onLineSelectionEnd: begin } : {}),
        overflow: "wrap",
        theme,
        themeType: appearance,
        preferredHighlighter: PREFERRED_HIGHLIGHTER,
        unsafeCSS: reviewCSS,
      }}
    />
  );
}

function ChangeRow({
  change,
  answer,
  split,
  readOnly,
  update,
}: {
  change: Change;
  answer: Answer;
  split: boolean;
  readOnly: boolean;
  update: (patch: Partial<Omit<Answer, "id">>) => void;
}) {
  const gt = useGT();
  const [commenting, setCommenting] = useState(false);
  const { decision, comment } = answer;
  return (
    <section aria-label={change.title}>
      <div className="flex min-h-10 flex-wrap items-center gap-1 px-3 py-1.5">
        <h4 className="me-auto min-w-0 text-xs font-medium wrap-anywhere">{change.title}</h4>
        {decision && (
          <span
            className={
              decision === "accept"
                ? "text-xs text-diff-addition-foreground"
                : "text-xs text-diff-deletion-foreground"
            }
          >
            {decision === "accept" ? <T>Accepted</T> : <T>Rejected</T>}
          </span>
        )}
        {!readOnly && (
          <>
            {!comment && !commenting && (
              <div className="sr-only focus-within:not-sr-only pointer-coarse:not-sr-only">
                <Button
                  size="icon-sm"
                  variant="ghost-muted"
                  aria-label={gt`Add comment`}
                  onClick={() => setCommenting(true)}
                >
                  <MessageSquareIcon />
                </Button>
              </div>
            )}
            {decision ? (
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Undo`}
                onClick={() => update({ decision: null })}
              >
                <Undo2Icon />
              </Button>
            ) : (
              <>
                <Button
                  size="compact"
                  variant="ghost-muted"
                  onClick={() => update({ decision: "reject" })}
                >
                  <XIcon />
                  <T>Reject</T>
                </Button>
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() => update({ decision: "accept" })}
                >
                  <CheckIcon />
                  <T>Accept</T>
                </Button>
              </>
            )}
          </>
        )}
      </div>
      <Comparison
        change={change}
        split={split}
        readOnly={readOnly}
        notes={answer.lineComments ?? []}
        onChange={(lineComments) => update({ lineComments })}
      />
      {(comment || commenting) && (
        <Comment
          name={change.title}
          file={change.file}
          comment={comment}
          readOnly={readOnly}
          showComment={!readOnly && commenting}
          edit={() => setCommenting(true)}
          finishComment={() => setCommenting(false)}
          write={(comment) => update({ comment })}
        />
      )}
    </section>
  );
}

function Comment({
  name,
  file,
  comment,
  readOnly,
  showComment,
  edit,
  finishComment,
  write,
}: {
  name: string;
  file: string | undefined;
  comment: string;
  readOnly: boolean;
  showComment: boolean;
  edit: () => void;
  finishComment: () => void;
  write: (text: string) => void;
}) {
  const gt = useGT();
  return (
    <div className="m-2 rounded-lg border border-border/70 bg-background px-3 py-2 focus-within:border-ring/60">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {showComment ? (
          <>
            <FileTextIcon className="size-3.5 shrink-0" />
            {file && <span className="truncate">{file}</span>}
            {file && <span aria-hidden>/</span>}
            <span className="truncate">{name}</span>
          </>
        ) : (
          <>
            <MessageSquareIcon className="size-3.5" />
            <span className="font-medium text-foreground">
              <T>You</T>
            </span>
            {!readOnly && (
              <span>
                <T>Draft</T>
              </span>
            )}
            {!readOnly && (
              <div className="ms-auto flex items-center gap-1">
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Edit comment`}
                  onClick={edit}
                >
                  <PencilIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Delete comment`}
                  onClick={() => write("")}
                >
                  <Trash2Icon />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {showComment ? (
        <div className="mt-1 flex items-end gap-2">
          <textarea
            className="field-sizing-content max-h-40 min-h-12 min-w-0 flex-1 resize-none bg-transparent caret-foreground py-1 text-sm leading-5 outline-none wrap-anywhere"
            rows={2}
            autoFocus
            aria-label={gt`Comment on ${{ name }}`}
            placeholder={gt`Add comment`}
            value={comment}
            maxLength={SHOW_UI_DRAFT_MAX_LENGTH}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
                event.preventDefault();
                event.stopPropagation();
                finishComment();
              }
            }}
          />
          <Button size="compact" variant="outline" onClick={finishComment}>
            <T>Done</T>
          </Button>
        </div>
      ) : (
        <p dir="auto" className="mt-1 text-sm leading-5 whitespace-pre-wrap wrap-anywhere">
          {comment}
        </p>
      )}
    </div>
  );
}

export function Diff({ block, value, onChange, readOnly, focused }: Props) {
  const gt = useGT();
  const [filter, setFilter] = useState(false);
  const [split, setSplit] = useState(false);
  const hasFiles = block.changes.some((c) => c.file);
  const hasSections = block.changes.some((c) => c.section);
  const [grouping, setGrouping] = useState<Grouping>(hasFiles ? "file" : "section");
  const answers = new Map(value.changes.map((d) => [d.id, d]));
  const remaining = value.changes.filter((c) => !c.decision).length;
  const groups = new Map<string, Change[]>();
  for (const change of block.changes) {
    if (filter && answers.get(change.id)?.decision) continue;
    const key = change[grouping] ?? "";
    const group = groups.get(key);
    if (group) group.push(change);
    else groups.set(key, [change]);
  }
  function batch(decision: NonNullable<Answer["decision"]>) {
    onChange({ changes: value.changes.map((c) => (c.decision ? c : { ...c, decision })) });
  }
  const singleFile = grouping === "file" && groups.size === 1 ? [...groups.keys()][0] : null;
  return (
    <DiffWorkerPoolProvider>
      <div className="flex items-center gap-2 px-3 py-2">
        {singleFile && (
          <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{singleFile}</span>
          </h3>
        )}
        <span className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">
          {value.changes.length - remaining} / {value.changes.length} <T>Reviewed</T>
        </span>
        <ToggleGroup
          aria-label={gt`Diff layout`}
          value={[split ? "split" : "inline"]}
          onValueChange={([mode]) => {
            if (mode) setSplit(mode === "split");
          }}
        >
          <Toggle value="inline" aria-label={gt`Inline`}>
            <Rows2Icon className="size-4" />
          </Toggle>
          <Toggle value="split" aria-label={gt`Side by side`}>
            <Columns2Icon className="size-4" />
          </Toggle>
        </ToggleGroup>
        <Menu>
          <MenuTrigger
            render={<Button size="icon-sm" variant="ghost-muted" />}
            aria-label={gt`More options`}
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => setFilter(!filter)}>
              {filter && <CheckIcon />}
              <T>Unresolved only</T>
            </MenuItem>
            {hasFiles && hasSections && (
              <MenuItem onClick={() => setGrouping(grouping === "file" ? "section" : "file")}>
                <T>Group changes by</T> {grouping === "file" ? <T>Section</T> : <T>File</T>}
              </MenuItem>
            )}
            {!readOnly && remaining > 0 && (
              <>
                <MenuItem onClick={() => batch("accept")}>
                  <T>Accept remaining</T>
                </MenuItem>
                <MenuItem onClick={() => batch("reject")}>
                  <T>Reject remaining</T>
                </MenuItem>
              </>
            )}
          </MenuPopup>
        </Menu>
      </div>
      <div
        className={`divide-y overflow-y-auto ${focused ? "max-h-[75vh]" : "max-h-[min(55vh,32rem)]"}`}
      >
        {!groups.size && (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {filter ? <T>No unresolved changes.</T> : <T>No changes.</T>}
          </p>
        )}
        {Array.from(groups, ([name, changes]) => (
          <div key={name} className="divide-y divide-border/60">
            {!singleFile && (hasFiles || hasSections) && (
              <h3 className="flex items-center gap-2 bg-muted/40 px-2 py-1.5 text-sm font-medium wrap-anywhere">
                {grouping === "file" && (
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                {name || <T>Other changes</T>}
              </h3>
            )}
            {changes.map((change) => {
              const answer = answers.get(change.id);
              if (!answer) return null;
              return (
                <ChangeRow
                  key={change.id}
                  change={change}
                  answer={answer}
                  readOnly={readOnly}
                  split={split}
                  update={(patch) =>
                    onChange({
                      changes: value.changes.map((d) =>
                        d.id === change.id ? { ...d, ...patch } : d,
                      ),
                    })
                  }
                />
              );
            })}
          </div>
        ))}
      </div>
    </DiffWorkerPoolProvider>
  );
}
