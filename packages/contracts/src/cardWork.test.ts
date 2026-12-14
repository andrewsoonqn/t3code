import { expect, it } from "vitest";
import * as Schema from "effect/Schema";
import { workExamples } from "./cardWork.examples.ts";
import { WorkBlock, initialWork, validWork, workPlanFor } from "./cardWork.ts";

const isWorkBlock = Schema.is(WorkBlock);

it("allows planning edits without accepting forged orchestration state or changing task identity", () => {
  const [board, progress] = workExamples;
  const plan = workPlanFor(board, initialWork(board));
  const edited = plan.map((task) => ({ ...task, owner: "Lee" })).reverse();
  expect(validWork(board, edited)).toBe(true);
  expect(
    validWork(
      board,
      edited.map((task) => ({ ...task, status: "completed" })),
    ),
  ).toBe(false);
  expect(
    validWork(
      board,
      edited.map((task) => ({ ...task, taskId: "other-task" })),
    ),
  ).toBe(false);
  expect(
    validWork(
      board,
      edited.map((task) => ({ ...task, id: "replacement", dependsOn: [] })),
    ),
  ).toBe(false);
  expect(validWork(progress, { status: "completed" })).toBe(false);
});

it("rejects indirect dependency cycles in both the board and saved edits", () => {
  const [board] = workExamples;
  const tasks = board.tasks.map((task) =>
    task.id === "migration" ? { ...task, dependsOn: ["notes"] } : task,
  );
  expect(isWorkBlock({ ...board, tasks })).toBe(false);
  expect(
    validWork(
      board,
      tasks.map(({ id, priority, owner, dependsOn }) => ({ id, priority, owner, dependsOn })),
    ),
  ).toBe(false);
});
