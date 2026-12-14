import * as Schema from "effect/Schema";
import { isNonBlank } from "./baseSchemas.ts";

const id = Schema.String.check(isNonBlank, Schema.isMaxLength(100));
const title = Schema.String.check(isNonBlank, Schema.isMaxLength(300));
const taskId = Schema.String.check(isNonBlank, Schema.isMaxLength(512));
const planning = {
  id,
  priority: Schema.Literals(["high", "normal", "low"]),
  owner: Schema.String.check(Schema.isMaxLength(120)),
  dependsOn: Schema.Array(id).check(Schema.isMaxLength(99)),
};
const plan = Schema.Array(Schema.Struct(planning)).check(Schema.isMaxLength(100));
export type WorkPlan = typeof plan.Type;

function validGraph(tasks: WorkPlan) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const done = new Set<string>();
  function visit(key: string): boolean {
    if (done.has(key)) return true;
    const task = byId.get(key);
    if (!task || visiting.has(key) || new Set(task.dependsOn).size !== task.dependsOn.length)
      return false;
    visiting.add(key);
    if (!task.dependsOn.every(visit)) return false;
    visiting.delete(key);
    done.add(key);
    return true;
  }
  return tasks.length === byId.size && tasks.every((task) => visit(task.id));
}

const board = Schema.Struct({
  type: Schema.Literal("board"),
  id,
  title,
  tasks: Schema.Array(
    Schema.Struct({ ...planning, title, taskId: Schema.optionalKey(taskId) }),
  ).check(
    Schema.isMaxLength(100),
    Schema.makeFilter(
      (tasks) => validGraph(tasks) || "Use unique IDs and acyclic dependencies within this board.",
    ),
  ),
});
const targets = Schema.Array(taskId).check(
  Schema.isMaxLength(100),
  Schema.makeFilter((ids) => new Set(ids).size === ids.length),
);
const progress = Schema.Struct({
  type: Schema.Literal("progress"),
  id,
  title,
  taskIds: Schema.optionalKey(targets),
  runIds: Schema.optionalKey(targets),
});
export const WorkBlock = Schema.Union([board, progress]);
export type WorkBlock = typeof WorkBlock.Type;

function defaultPlan(block: typeof board.Type): WorkPlan {
  return block.tasks.map(({ id, priority, owner, dependsOn }) => ({
    id,
    priority,
    owner,
    dependsOn,
  }));
}

export function initialWork(block: WorkBlock): Schema.Json {
  return block.type === "progress" ? null : defaultPlan(block);
}

const isPlan = Schema.is(plan);
function matchesBoard(block: typeof board.Type, value: Schema.Json): value is WorkPlan {
  if (!isPlan(value) || value.length !== block.tasks.length) return false;
  const ids = new Set(block.tasks.map((task) => task.id));
  return (
    value.every((task) => Object.keys(task).length === 4 && ids.has(task.id)) && validGraph(value)
  );
}

export function validWork(block: WorkBlock, value: Schema.Json): boolean {
  return block.type === "progress" ? value === null : matchesBoard(block, value);
}

export function workPlanFor(block: typeof board.Type, value: Schema.Json): WorkPlan {
  return matchesBoard(block, value) ? value : defaultPlan(block);
}
