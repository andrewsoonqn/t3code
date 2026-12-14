import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type EnvironmentId,
  type ThreadId,
  type WorkBlock,
  type WorkPlan,
  workPlanFor,
} from "@t3tools/contracts";
import type * as Schema from "effect/Schema";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon, GripVerticalIcon, Link2Icon, UserRoundIcon } from "lucide-react";
import { useState } from "react";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { cn } from "~/lib/utils";
import { useQuietThreadProjection, useQuietThreadShell } from "~/state/entities";
import { environmentThreadDetails } from "~/state/threads";
import { threadRelationshipStatusLabel } from "../ThreadRelationshipIcon";
import { WorkProgress } from "./WorkProgress";

type Props = {
  block: WorkBlock;
  value: Schema.Json;
  onChange: (value: Schema.Json) => void;
  readOnly: boolean;
  focused: boolean;
  environmentId: EnvironmentId;
  threadId: ThreadId;
};

type Board = Extract<WorkBlock, { type: "board" }>;
type Task = WorkPlan[number];

export function Work({
  block,
  value,
  onChange,
  readOnly,
  focused,
  environmentId,
  threadId,
}: Props) {
  const ref = scopeThreadRef(environmentId, threadId);
  const tracking =
    block.type === "progress" || block.tasks.some((task) => task.taskId !== undefined);
  const projection = useQuietThreadProjection(tracking ? ref : null)?.projection;
  const background = useQuietThreadShell(tracking ? ref : null)?.pendingBackgroundTasks ?? [];
  const statuses = new Map<string, string>();
  if (block.type === "board") {
    for (const task of background)
      statuses.set(task.taskId, task.needsUserAction ? "waiting" : "pending");
    for (const task of projection?.subagents ?? [])
      if (task.threadId === threadId) statuses.set(task.id, task.status);
  }
  const status = useAtomValue(environmentThreadDetails.statusAtom(ref));
  const error = useAtomValue(environmentThreadDetails.errorAtom(ref));
  const live = status === "live" && error === null;

  return (
    <div className="space-y-2 px-3 py-2 text-sm leading-5">
      {tracking && !live && (
        <p role="status" className="text-xs text-muted-foreground">
          {error !== null || status === "deleted" ? (
            <T>Task updates unavailable.</T>
          ) : projection ? (
            <T>Showing last known task status.</T>
          ) : (
            <T>Loading tasks…</T>
          )}
        </p>
      )}
      {block.type === "progress" ? (
        projection && (
          <WorkProgress
            block={block}
            projection={projection}
            background={background}
            environmentId={environmentId}
            readOnly={readOnly || !live}
            focused={focused}
          />
        )
      ) : (
        <TaskBoard
          block={block}
          plan={workPlanFor(block, value)}
          onChange={onChange}
          readOnly={readOnly}
          focused={focused}
          statuses={statuses}
        />
      )}
    </div>
  );
}

function TaskBoard({
  block,
  plan,
  onChange,
  readOnly,
  focused,
  statuses,
}: {
  block: Board;
  plan: WorkPlan;
  onChange: Props["onChange"];
  readOnly: boolean;
  focused: boolean;
  statuses: ReadonlyMap<string, string>;
}) {
  const gt = useGT();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const keys = plan.map((task) => task.id);
  const definitions = new Map(block.tasks.map((task) => [task.id, task]));
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!plan.length)
    return (
      <p className="text-muted-foreground">
        <T>No planned tasks.</T>
      </p>
    );
  return (
    <>
      <p className="text-xs text-muted-foreground">
        <T>Plan only. Changes do not start or reassign work.</T>
      </p>
      <DndContext
        sensors={sensors}
        modifiers={[restrictToVerticalAxis]}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (readOnly || !over || active.id === over.id) return;
          const from = keys.indexOf(String(active.id)),
            to = keys.indexOf(String(over.id));
          if (from >= 0 && to >= 0) onChange(arrayMove([...plan], from, to));
        }}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ol aria-label={gt`Planned order`} className="space-y-1.5">
            {plan.map((task, index) => {
              const definition = definitions.get(task.id);
              if (!definition) return null;
              return (
                <TaskRow
                  key={task.id}
                  task={task}
                  definition={definition}
                  definitions={definitions}
                  statuses={statuses}
                  plan={plan}
                  expanded={expanded === task.id}
                  focused={focused}
                  toggle={() => setExpanded(expanded === task.id ? null : task.id)}
                  readOnly={readOnly}
                  update={(patch) =>
                    onChange(plan.map((item, i) => (index === i ? { ...item, ...patch } : item)))
                  }
                />
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
    </>
  );
}

function dependentsOf(id: string, plan: WorkPlan) {
  const blocked = new Set([id]);
  const pending = [id];
  for (const key of pending) {
    for (const task of plan) {
      if (!blocked.has(task.id) && task.dependsOn.includes(key)) {
        blocked.add(task.id);
        pending.push(task.id);
      }
    }
  }
  return blocked;
}

type Definition = Board["tasks"][number];
function TaskRow({
  task,
  definition,
  definitions,
  statuses,
  plan,
  expanded,
  focused,
  toggle,
  readOnly,
  update,
}: {
  task: Task;
  definition: Definition;
  definitions: ReadonlyMap<string, Definition>;
  statuses: ReadonlyMap<string, string>;
  plan: WorkPlan;
  expanded: boolean;
  focused: boolean;
  toggle: () => void;
  readOnly: boolean;
  update: (patch: Partial<Pick<Task, "owner" | "priority" | "dependsOn">>) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: readOnly });
  const priority = { high: gt`High`, normal: gt`Normal`, low: gt`Low` };
  const blocked = expanded ? dependentsOf(task.id, plan) : null;
  const { title, taskId } = definition;
  const status = taskId === undefined ? undefined : statuses.get(taskId);
  const dependencies = task.dependsOn.map((key) => definitions.get(key)?.title).join(", ");
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group/task rounded-xl border border-border/70 bg-background motion-reduce:transition-none!",
        isDragging && "relative z-10 shadow-md",
      )}
    >
      <div className="flex items-center gap-1 px-2 py-1.5">
        {!readOnly && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={gt`Reorder ${{ title }}`}
            className="flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground/70 hover:bg-accent hover:text-foreground active:cursor-grabbing pointer-coarse:size-10"
          >
            <GripVerticalIcon className="size-4" />
          </button>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={toggle}
          className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-1 text-left hover:bg-accent/50"
        >
          <span className="min-w-0 flex-1">
            <span
              dir="auto"
              className={cn(
                "block font-medium wrap-anywhere",
                !expanded && !focused && "line-clamp-2",
              )}
            >
              {title}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1">
                <UserRoundIcon className="size-3 shrink-0" />
                <span className="truncate">{task.owner.trim() || gt`Unassigned`}</span>
              </span>
              {dependencies && (
                <span className="flex min-w-0 items-center gap-1">
                  <Link2Icon className="size-3 shrink-0" />
                  <span className="truncate">{dependencies}</span>
                </span>
              )}
              {taskId !== undefined && (
                <span
                  className={cn(
                    "font-medium",
                    status === "failed" && "text-destructive",
                    status === "completed" && "text-success-foreground",
                  )}
                >
                  {status
                    ? status === "pending"
                      ? gt`Pending`
                      : threadRelationshipStatusLabel(status, m)
                    : gt`Status unavailable`}
                </span>
              )}
            </span>
          </span>
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform",
              expanded && "rotate-90",
            )}
          />
        </button>
        {readOnly ? (
          <span className="px-2 text-xs">{priority[task.priority]}</span>
        ) : (
          <Select<Task["priority"]>
            value={task.priority}
            items={priority}
            onValueChange={(value) => {
              if (value) update({ priority: value });
            }}
          >
            <SelectTrigger
              variant="ghost"
              size="compact"
              aria-label={gt`Priority for ${{ title }}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(["high", "normal", "low"] as const).map((key) => (
                <SelectItem key={key} value={key}>
                  {priority[key]}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        )}
      </div>
      {expanded && (
        <div className="space-y-2 border-t border-border/50 px-3 py-2.5 text-xs">
          <label className="flex items-center gap-3">
            <span>
              <T>Owner</T>
            </span>
            <Input
              size="compact"
              readOnly={readOnly}
              maxLength={120}
              value={task.owner}
              placeholder={gt`Unassigned`}
              onChange={(event) => update({ owner: event.currentTarget.value })}
            />
          </label>
          {plan.length > 1 && (
            <fieldset>
              <legend className="mb-1 font-medium">
                <T>Depends on</T>
              </legend>
              <div className="max-h-48 overflow-y-auto">
                {plan
                  .filter((other) => task.id !== other.id)
                  .map((other) => {
                    const checked = task.dependsOn.includes(other.id);
                    const cyclic = blocked?.has(other.id);
                    const link = definitions.get(other.id);
                    const state = link?.taskId && statuses.get(link.taskId);
                    return (
                      <label
                        key={other.id}
                        className="flex items-center gap-2 rounded-md py-1.5 pe-1 ps-0.5 hover:bg-muted/50"
                      >
                        <Checkbox
                          disabled={readOnly || cyclic}
                          checked={checked}
                          onCheckedChange={(next) =>
                            update({
                              dependsOn: next
                                ? [...task.dependsOn, other.id]
                                : task.dependsOn.filter((key) => key !== other.id),
                            })
                          }
                        />
                        <span className="flex-1 wrap-anywhere">{link?.title}</span>
                        <span className="text-muted-foreground">
                          {cyclic
                            ? gt`Would create a cycle`
                            : state
                              ? state === "pending"
                                ? gt`Pending`
                                : threadRelationshipStatusLabel(state, m)
                              : null}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </fieldset>
          )}
        </div>
      )}
    </li>
  );
}
