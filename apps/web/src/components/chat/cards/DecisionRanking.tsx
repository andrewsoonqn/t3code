import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { validDecision } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon } from "lucide-react";
import { Fragment } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import type { Control } from "./Decisions";

type RankedItem = Control<"ranking">["block"]["items"][number];
export function DecisionRanking({ block, value, onChange, readOnly }: Control<"ranking">) {
  const gt = useGT();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const original = block.items.map((item) => item.id);
  const order =
    Array.isArray(value) && validDecision(block, value)
      ? value.filter((key): key is string => typeof key === "string")
      : original;
  const items = new Map(block.items.map((item) => [item.id, item]));
  function move(from: number, to: number) {
    if (readOnly || from === to || from < 0 || to < 0 || to >= order.length) return;
    onChange(arrayMove(order, from, to));
  }
  return (
    <div className="p-2">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={({ active, over }) => {
          if (over) move(order.indexOf(String(active.id)), order.indexOf(String(over.id)));
        }}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol aria-label={block.title} className="space-y-px">
            {order.map((key, index) => {
              const item = items.get(key);
              const group = block.items[index]?.group;
              if (!item) return null;
              return (
                <Fragment key={key}>
                  {group && block.items[index - 1]?.group !== group && (
                    <li
                      role="presentation"
                      className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                    >
                      {group}
                    </li>
                  )}
                  <RankRow
                    item={item}
                    index={index}
                    count={order.length}
                    readOnly={readOnly}
                    move={(to) => move(index, to)}
                  />
                </Fragment>
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      <span className="sr-only" aria-live="polite">
        {order.map((key, i) => `${i + 1}. ${items.get(key)?.label}`).join(", ")}
      </span>
      {!readOnly && (
        <div className="mt-1 flex items-center justify-between gap-2 ps-2 text-xs text-muted-foreground">
          <span>{gt`Drag or use the arrow keys to reorder`}</span>
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={original.every((key, i) => key === order[i])}
            onClick={() => onChange(original)}
          >
            <T>Reset order</T>
          </Button>
        </div>
      )}
    </div>
  );
}
function RankRow({
  item,
  index,
  count,
  readOnly,
  move,
}: {
  item: RankedItem;
  index: number;
  count: number;
  readOnly: boolean;
  move: (to: number) => void;
}) {
  const gt = useGT();
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: item.id,
      disabled: readOnly,
      transition: { duration: 140, easing: "ease-out" },
    });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group relative flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm wrap-anywhere motion-reduce:transition-none!",
        !readOnly && !isDragging && "hover:bg-foreground/5 focus-within:bg-foreground/5",
        isDragging && "z-10 bg-popover shadow-md ring-1 ring-border",
      )}
    >
      {!readOnly && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          aria-keyshortcuts="ArrowUp ArrowDown Home End"
          aria-label={gt`Reorder ${{ name: item.label }}, position ${{ position: index + 1 }} of ${{ count }}`}
          className="grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground hover:text-foreground active:cursor-grabbing"
          onKeyDown={(e) => {
            const to =
              e.key === "ArrowUp"
                ? index - 1
                : e.key === "ArrowDown"
                  ? index + 1
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? count - 1
                      : null;
            if (to === null) return;
            e.preventDefault();
            e.stopPropagation();
            move(to);
          }}
        >
          <GripVerticalIcon className="size-4" />
        </button>
      )}
      <span className="min-w-5 text-center text-xs text-muted-foreground tabular-nums">
        {index + 1}
      </span>
      <span className="min-w-0 flex-1">
        {item.label}
        {item.description && (
          <span className="block text-xs leading-4.25 text-muted-foreground">
            {item.description}
          </span>
        )}
      </span>
      {!readOnly && (
        <div className="flex items-center group-focus-within:opacity-100 group-hover:opacity-100 pointer-fine:opacity-0">
          <Button
            size="xs"
            variant="ghost-muted"
            aria-label={gt`Move ${{ name: item.label }} up`}
            disabled={!index}
            onClick={() => move(index - 1)}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            size="xs"
            variant="ghost-muted"
            aria-label={gt`Move ${{ name: item.label }} down`}
            disabled={index === count - 1}
            onClick={() => move(index + 1)}
          >
            <ArrowDownIcon />
          </Button>
        </div>
      )}
    </li>
  );
}
