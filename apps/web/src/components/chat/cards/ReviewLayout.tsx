import { SHOW_UI_DRAFT_MAX_LENGTH } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronRightIcon, GripVerticalIcon, PencilIcon, XIcon } from "lucide-react";
import { useId, useRef, useState, type PointerEvent } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import type { Editor } from "./Review";
import { useReviewZoom } from "./ReviewZoom";

type Node = Editor<"tree">["value"]["nodes"][number];
function rows(nodes: readonly Node[], closed: readonly string[]) {
  const children = new Map<string | null, Node[]>();
  for (const n of nodes) {
    const group = children.get(n.parentId);
    if (group) group.push(n);
    else children.set(n.parentId, [n]);
  }
  const hidden = new Set(closed);
  const visible: { node: Node; depth: number; branch: boolean }[] = [];
  function walk(parent: string | null, depth: number) {
    for (const node of children.get(parent) ?? []) {
      visible.push({ node, depth, branch: children.has(node.id) });
      if (!hidden.has(node.id)) walk(node.id, depth + 1);
    }
  }
  walk(null, 0);
  return visible;
}
export function Tree({ value, onChange, readOnly, focused, block }: Editor<"tree">) {
  const gt = useGT();
  const [closed, collapse] = useState<string[]>([]);
  const [edit, rename] = useState<{ id: string; name: string } | null>(null);
  const [moving, move] = useState<string | null>(null);
  const [drop, highlight] = useState<string | null>(null);
  const tree = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const { nodes, selected } = value;
  const active = new Set(selected);
  const visible = rows(nodes, closed);
  const blocked = new Set<string>();
  if (moving) {
    blocked.add(moving);
    let depth = -1;
    for (const row of rows(nodes, [])) {
      if (row.node.id === moving) depth = row.depth;
      else if (depth >= 0) {
        if (row.depth <= depth) break;
        blocked.add(row.node.id);
      }
    }
  }
  function cancel() {
    move(null);
    highlight(null);
  }
  function transfer(parentId: string | null) {
    if (!moving || readOnly || (parentId !== null && blocked.has(parentId))) return;
    onChange({ ...value, nodes: nodes.map((n) => (n.id === moving ? { ...n, parentId } : n)) });
    collapse(closed.filter((id) => id !== parentId));
    cancel();
  }
  function target(e: PointerEvent) {
    const item = e.currentTarget.ownerDocument
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-destination]");
    return item && tree.current?.contains(item) ? (item.dataset.destination ?? null) : null;
  }
  function save() {
    if (!edit?.name.trim() || readOnly) return;
    onChange({
      ...value,
      nodes: nodes.map((n) => (n.id === edit.id ? { ...n, name: edit.name.trim() } : n)),
    });
    rename(null);
  }
  if (!nodes.length) return <T>No items.</T>;
  return (
    <div
      ref={tree}
      role="group"
      aria-label={block.title}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          cancel();
          rename(null);
        }
      }}
      className={`relative overflow-auto ${focused ? "max-h-[75vh]" : "max-h-96"}`}
    >
      {moving && !readOnly && (
        <div
          aria-hidden
          ref={ghost}
          className="pointer-events-none absolute top-0 left-0 z-20 hidden max-w-48 truncate rounded-lg border bg-popover px-3 py-1.5 text-sm shadow-sm"
        >
          {nodes.find((n) => n.id === moving)?.name}
        </div>
      )}
      {moving && !readOnly ? (
        <div className="sticky top-0 z-10 flex items-center gap-1 bg-card">
          <Button
            size="compact"
            variant={drop === "" ? "secondary" : "outline"}
            data-destination=""
            onClick={() => transfer(null)}
          >
            <T>Move to top level</T>
          </Button>
          <Button size="compact" variant="ghost" onClick={cancel}>
            <T>Cancel</T>
          </Button>
        </div>
      ) : (
        <div className="sticky top-0 z-10 flex items-center gap-1 bg-card">
          <Button size="compact" variant="ghost-muted" onClick={() => collapse([])}>
            <T>Expand all</T>
          </Button>
          <Button
            size="compact"
            variant="ghost-muted"
            onClick={() => collapse(nodes.map((n) => n.id))}
          >
            <T>Collapse all</T>
          </Button>
        </div>
      )}
      {visible.map(({ node: n, depth, branch }) => {
        const expanded = !closed.includes(n.id);
        const renaming = edit?.id === n.id && !readOnly;
        const picked = active.has(n.id);
        return (
          <div
            key={n.id}
            data-destination={n.id}
            style={{ paddingInlineStart: Math.min(depth * 16, 128) }}
            className={cn(
              "group flex min-h-9 items-center gap-1 rounded-xl pr-1 text-sm transition-colors duration-150 hover:bg-foreground/5 hover:duration-0 motion-reduce:transition-none",
              picked && "bg-foreground/5",
              drop === n.id && !blocked.has(n.id) && "ring-1 ring-ring ring-inset",
              moving === n.id && "opacity-50",
            )}
          >
            {branch ? (
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-expanded={expanded}
                aria-label={
                  expanded ? gt`Collapse ${{ name: n.name }}` : gt`Expand ${{ name: n.name }}`
                }
                onClick={() =>
                  collapse(expanded ? [...closed, n.id] : closed.filter((id) => id !== n.id))
                }
              >
                <ChevronRightIcon
                  className={cn(
                    "transition-transform motion-reduce:transition-none",
                    expanded && "rotate-90",
                  )}
                />
              </Button>
            ) : (
              <span className="size-6 shrink-0" />
            )}
            {renaming ? (
              <>
                <div className="min-w-0 flex-1">
                  <Input
                    size="compact"
                    aria-label={gt`Name`}
                    maxLength={512}
                    value={edit.name}
                    onChange={(e) => rename({ ...edit, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        save();
                      }
                    }}
                  />
                </div>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  disabled={!edit.name.trim()}
                  aria-label={gt`Save name`}
                  onClick={save}
                >
                  <CheckIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Cancel`}
                  onClick={() => rename(null)}
                >
                  <XIcon />
                </Button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={readOnly || blocked.has(n.id)}
                  aria-pressed={picked}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 text-start wrap-anywhere enabled:cursor-pointer"
                  onClick={() =>
                    moving
                      ? transfer(n.id)
                      : onChange({
                          ...value,
                          selected: picked
                            ? selected.filter((id) => id !== n.id)
                            : [...selected, n.id],
                        })
                  }
                >
                  {picked && <CheckIcon className="size-3.5 shrink-0" />}
                  {n.name}
                </button>
                {!readOnly && !moving && (
                  <div className="opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 pointer-fine:opacity-0">
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={gt`Rename ${{ name: n.name }}`}
                      onClick={() => rename({ id: n.id, name: n.name })}
                    >
                      <PencilIcon />
                    </Button>
                  </div>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="grid size-7 shrink-0 touch-none cursor-grab place-items-center rounded-lg text-muted-foreground hover:bg-muted active:cursor-grabbing"
                    aria-label={gt`Move ${{ name: n.name }}`}
                    aria-pressed={moving === n.id}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !e.isPrimary) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      rename(null);
                      move(n.id);
                    }}
                    onPointerMove={(e) => {
                      if (
                        !tree.current ||
                        !ghost.current ||
                        !e.currentTarget.hasPointerCapture(e.pointerId)
                      )
                        return;
                      const bounds = tree.current.getBoundingClientRect();
                      const x = e.clientX - bounds.left;
                      const y = e.clientY - bounds.top + tree.current.scrollTop;
                      ghost.current.style.display = "block";
                      ghost.current.style.transform = `translate(calc(${x}px - 90%),calc(${y}px - 50%))`;
                      highlight(target(e));
                    }}
                    onPointerCancel={cancel}
                    onPointerUp={(e) => {
                      if (ghost.current) ghost.current.style.display = "none";
                      const id = target(e);
                      if (id !== null && id !== n.id) transfer(id || null);
                      highlight(null);
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) move(moving === n.id ? null : n.id);
                    }}
                  >
                    <GripVerticalIcon className="size-4" />
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

type Position = { id: string; x: number; y: number };
function bound(n: number) {
  return Math.min(1, Math.max(0, n));
}
export function Canvas({ block, value, onChange, focused, readOnly }: Editor<"canvas">) {
  const gt = useGT();
  const marker = useId();
  const { controls, handlers, transform, zoom } = useReviewZoom();
  const [selection, select] = useState<string | null>(null);
  const [preview, show] = useState<Position | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; bounds: DOMRect } | null>(null);
  const positions = new Map(value.nodes.map((n) => [n.id, n]));
  const details = block.nodes.find((n) => n.id === selection);
  const selected = selection ? positions.get(selection) : null;
  function point(id: string) {
    return preview?.id === id ? preview : positions.get(id);
  }
  function update(id: string, patch: { x?: number; y?: number; comment?: string }) {
    if (!readOnly)
      onChange({ nodes: value.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  }
  function position(e: PointerEvent) {
    const d = drag.current;
    if (!d) return null;
    return {
      id: d.id,
      x: bound((e.clientX - d.x) / d.bounds.width),
      y: bound((e.clientY - d.y) / d.bounds.height),
    };
  }
  if (!block.nodes.length) return <T>No nodes.</T>;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {controls}
        {!readOnly && <T>Drag nodes or use arrow keys.</T>}
      </div>
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border bg-muted/30",
          focused ? "h-[56vh]" : "h-72",
          zoom > 1 ? "touch-none cursor-grab" : "touch-pan-y",
        )}
        {...handlers}
      >
        <div className="absolute inset-0" style={{ transform }}>
          <div className="absolute inset-x-[min(20%,56px)] inset-y-6">
            <svg className="pointer-events-none absolute size-full overflow-visible" aria-hidden>
              <defs>
                <marker
                  id={marker}
                  markerWidth="6"
                  markerHeight="6"
                  refX="5"
                  refY="3"
                  orient="auto"
                >
                  <path d="M0 0 L6 3 L0 6Z" fill="currentColor" />
                </marker>
              </defs>
              {block.edges.map((edge) => {
                const a = point(edge.from),
                  b = point(edge.to);
                if (!a || !b) return null;
                const x = `${(a.x + b.x) * 50}%`,
                  y = `${(a.y + b.y) * 50}%`;
                return (
                  <g
                    key={JSON.stringify([edge.from, edge.to, edge.label])}
                    className="text-muted-foreground"
                  >
                    <line
                      x1={`${a.x * 100}%`}
                      y1={`${a.y * 100}%`}
                      x2={x}
                      y2={y}
                      stroke="currentColor"
                      markerEnd={`url(#${marker})`}
                    />
                    <line
                      x1={x}
                      y1={y}
                      x2={`${b.x * 100}%`}
                      y2={`${b.y * 100}%`}
                      stroke="currentColor"
                    />
                    {edge.label && (
                      <text
                        x={x}
                        y={y}
                        dy="-6"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize={11}
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            {block.nodes.map((n) => {
              const p = point(n.id);
              if (!p) return null;
              return (
                <button
                  type="button"
                  key={n.id}
                  aria-pressed={n.id === selection}
                  className={cn(
                    "absolute max-w-28 -translate-1/2 truncate rounded-xl border bg-card px-2.5 py-2 text-sm font-medium shadow-xs select-none hover:border-ring aria-pressed:z-10 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-ring",
                    !readOnly && "touch-none cursor-grab active:cursor-grabbing",
                  )}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  onClick={() => select(n.id)}
                  onKeyDown={(e) => {
                    if (readOnly) return;
                    const step = e.shiftKey ? 0.1 : 0.02;
                    const dx = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
                    const dy = e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
                    if (dx || dy) {
                      e.preventDefault();
                      e.stopPropagation();
                      select(n.id);
                      update(n.id, { x: bound(p.x + dx), y: bound(p.y + dy) });
                    }
                  }}
                  onPointerDown={(e) => {
                    if (!e.isPrimary || e.button !== 0) return;
                    e.stopPropagation();
                    if (readOnly) return;
                    const bounds = e.currentTarget.parentElement!.getBoundingClientRect();
                    drag.current = {
                      id: n.id,
                      x: e.clientX - p.x * bounds.width,
                      y: e.clientY - p.y * bounds.height,
                      bounds,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    select(n.id);
                  }}
                  onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) show(position(e));
                  }}
                  onPointerUp={(e) => {
                    const next = position(e);
                    if (
                      next &&
                      next.id === n.id &&
                      (Math.abs(next.x - (positions.get(n.id)?.x ?? 0)) > 0.0001 ||
                        Math.abs(next.y - (positions.get(n.id)?.y ?? 0)) > 0.0001)
                    )
                      update(n.id, next);
                    drag.current = null;
                    show(null);
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                    show(null);
                  }}
                >
                  {n.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {selected && details && (
        <section className="space-y-1 text-sm wrap-anywhere">
          <h4 className="font-medium">{details.title}</h4>
          <p>{details.detail}</p>
          {block.edges
            .filter((e) => e.from === selected.id)
            .map((e) => (
              <Button
                key={JSON.stringify([e.from, e.to, e.label])}
                variant="ghost"
                size="compact"
                onClick={() => select(e.to)}
              >
                {e.label} → {block.nodes.find((n) => n.id === e.to)?.title}
              </Button>
            ))}
          <Textarea
            size="sm"
            rows={1}
            readOnly={readOnly}
            maxLength={SHOW_UI_DRAFT_MAX_LENGTH}
            aria-label={gt`Annotation`}
            placeholder={gt`Add annotation`}
            value={selected.comment}
            onChange={(e) => update(selected.id, { comment: e.target.value })}
          />
        </section>
      )}
    </div>
  );
}
