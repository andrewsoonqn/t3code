import * as Schema from "effect/Schema";
import { expect, it } from "vitest";
import { validCardAnswer, validCardSnapshot, type AgentCardView } from "./agentCard.ts";
import { DecisionBlock, initialDecision, validDecision } from "./cardDecisions.ts";
import { decisionExamples } from "./cardDecisions.examples.ts";

const decode = Schema.decodeUnknownSync(DecisionBlock);
function example(type: DecisionBlock["type"]) {
  return decode(decisionExamples.find((block) => block.type === type));
}

it("keeps a write-in distinct from an option ID and rejects empty or extra answer data", () => {
  const choice = example("choice");
  expect(validDecision(choice, "friday")).toBe(true);
  expect(validDecision(choice, "Tuesday")).toBe(false);
  expect(validDecision(choice, { custom: "Tuesday" })).toBe(true);
  expect(validDecision(choice, { custom: " " })).toBe(false);
  expect(validDecision(choice, { custom: "Tuesday", extra: "Friday" })).toBe(false);
});
it("enforces checklist dependencies and limits on direct submissions and rejects dependency cycles", () => {
  const list = example("checklist");
  expect(validDecision(list, ["lights", "projector"])).toBe(true);
  expect(validDecision(list, ["projector"])).toBe(false);
  expect(validDecision(list, ["lights", "projector", "guides", "signs"])).toBe(false);
  expect(() =>
    decode({
      ...list,
      max: 2,
      items: [
        { id: "a", label: "A", requires: ["b"] },
        { id: "b", label: "B", requires: ["a"] },
      ],
    }),
  ).toThrow();
});
it("requires a complete permutation even when the rank count is unchanged", () => {
  const rank = example("ranking");
  expect(validDecision(rank, ["prints", "river", "audio", "map"])).toBe(true);
  expect(validDecision(rank, ["prints", "river", "river", "map"])).toBe(false);
  expect(validDecision(rank, ["prints", "river", "audio", "unknown"])).toBe(false);
});
it("applies defaults and validates only the active branch without accepting hidden answers", () => {
  const form = example("form");
  const workspace: AgentCardView = {
    type: "card",
    version: 1,
    mode: "workspace",
    title: "Tour",
    blocks: [form],
  };
  const partial = { [form.id]: { size: "8", tour: "guided" } };
  expect(validCardSnapshot(workspace, partial)).toBe(true);
  expect(validCardAnswer(workspace, partial)).toBe(false);
  expect(validCardSnapshot(workspace, { [form.id]: { tour: "self", language: "French" } })).toBe(
    false,
  );
  expect(validCardSnapshot(workspace, { [form.id]: { tour: "invented" } })).toBe(false);
  expect(initialDecision(form)).toEqual({ size: "8", tour: "self" });
  expect(validDecision(form, { size: "31", tour: "self" })).toBe(false);
  expect(validDecision(form, { size: "8", tour: "guided" })).toBe(false);
  expect(validDecision(form, { size: "8", tour: "guided", language: "French" })).toBe(true);
  expect(validDecision(form, { size: "8", tour: "self", language: "French" })).toBe(false);
});
it("distinguishes unanswered questions from optional skips and blocks abandoned branches", () => {
  const q = example("questionnaire");
  expect(validDecision(q, { invite: "paper" })).toBe(false);
  expect(validDecision(q, { invite: "paper", notes: null })).toBe(true);
  expect(validDecision(q, { invite: "email", reply: null, notes: null })).toBe(false);
  expect(validDecision(q, { invite: "paper", reply: "user@example.org", notes: null })).toBe(false);
});
it("requires a known proposal for each criterion, including equal rows", () => {
  const compare = example("comparison");
  expect(validDecision(compare, { print: "north", binding: "south", quantity: "north" })).toBe(
    true,
  );
  expect(validDecision(compare, { print: "north", binding: "south" })).toBe(false);
  expect(validDecision(compare, { print: "north", binding: "south", quantity: "other" })).toBe(
    false,
  );
});
