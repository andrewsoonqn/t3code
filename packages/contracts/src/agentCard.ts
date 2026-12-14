import * as Schema from "effect/Schema";
import { isNonBlank, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { DecisionBlock, initialDecision, validDecision } from "./cardDecisions.ts";
import { DataBlock, initialData, validData } from "./cardData.ts";
import { ReviewBlock, initialReview, validReview } from "./cardReview.ts";
import { WorkBlock, initialWork, validWork } from "./cardWork.ts";

export const AgentCardBlock = Schema.Union([DecisionBlock, DataBlock, ReviewBlock, WorkBlock]);
export type AgentCardBlock = typeof AgentCardBlock.Type;

const withinBudget = (value: unknown) => JSON.stringify(value).length <= 96_000;
function cardView<Block extends Schema.Constraint & { readonly Type: AgentCardBlock }>(
  block: Block,
) {
  return Schema.Struct({
    type: Schema.Literal("card"),
    version: Schema.Literal(1),
    title: TrimmedNonEmptyString.check(Schema.isMaxLength(160)),
    mode: Schema.Literals(["question", "display", "workspace"]),
    actionLabel: Schema.optionalKey(
      Schema.String.check(
        isNonBlank,
        Schema.isMaxLength(48),
        Schema.isPattern(/^[^\r\n\u2028\u2029]+$/),
      ).annotate({
        description:
          'Short response label, e.g. "Use this itinerary". Never claim to execute an action or grant permission.',
      }),
    ),
    blocks: Schema.NonEmptyArray(block).check(Schema.isMaxLength(12)),
  }).check(
    Schema.makeFilter(
      ({ blocks }) =>
        new Set(blocks.map((b) => b.id)).size === blocks.length || "Block IDs must be unique.",
    ),
    Schema.makeFilter(
      ({ blocks }) =>
        blocks.every((block) => {
          if (block.type !== "chart" || block.gridId === undefined) return true;
          const grid = blocks.find((b) => b.id === block.gridId);
          return (
            grid?.type === "grid" &&
            grid.columns.length > Math.max(block.labelColumn, ...block.series.map((s) => s.column))
          );
        }) || "Chart columns must exist in the linked grid.",
    ),
    Schema.makeFilter((view) => withinBudget(view) || "Card exceeds 96,000 characters."),
  );
}
export const AgentCardView = cardView(AgentCardBlock);
export type AgentCardView = typeof AgentCardView.Type;

// Stored views retain every historical block. Only new tool calls use this subset.
const review = ReviewBlock.pipe(Schema.toTaggedUnion("type")).cases;
export const AgentCardRequest = cardView(
  Schema.Union([DecisionBlock, review.draft, review.diff, review.gallery]),
);

function shallowEnough(value: Schema.Json, depth = 0): boolean {
  return (
    value === null ||
    typeof value !== "object" ||
    (depth < 10 && Object.values(value).every((child) => shallowEnough(child, depth + 1)))
  );
}
export const AgentCardValues = Schema.JsonObject.check(
  Schema.isMaxProperties(12),
  Schema.makeFilter(
    (value) =>
      (shallowEnough(value) && withinBudget(value)) || "Card response exceeds size or depth limit.",
  ),
);
export type AgentCardValues = typeof AgentCardValues.Type;

function initialBlock(block: AgentCardBlock): Schema.Json {
  switch (block.type) {
    case "choice":
    case "checklist":
    case "form":
    case "ranking":
    case "questionnaire":
    case "comparison":
      return initialDecision(block);
    case "grid":
    case "results":
    case "chart":
    case "metrics":
    case "artifacts":
    case "timeline":
      return initialData(block);
    case "board":
    case "progress":
      return initialWork(block);
    default:
      return initialReview(block);
  }
}
export function initialCardValues(view: AgentCardView): AgentCardValues {
  return Object.fromEntries(view.blocks.map((block) => [block.id, initialBlock(block)]));
}
export function validCardValue(
  block: AgentCardBlock,
  value: Schema.Json,
  stage: "snapshot" | "answer" = "answer",
): boolean {
  switch (block.type) {
    case "choice":
    case "checklist":
    case "form":
    case "ranking":
    case "questionnaire":
    case "comparison":
      return validDecision(block, value, stage);
    case "grid":
    case "results":
    case "chart":
    case "metrics":
    case "artifacts":
    case "timeline":
      return validData(block, value);
    case "board":
    case "progress":
      return validWork(block, value);
    default:
      return validReview(block, value, stage);
  }
}
const isCardValues = Schema.is(AgentCardValues);
export function validCardSnapshot(view: AgentCardView, values: AgentCardValues): boolean {
  return view.mode === "workspace" && validateValues(view, values, "snapshot");
}
export function validCardAnswer(view: AgentCardView, values: AgentCardValues): boolean {
  return validateValues(view, values, "answer");
}
function validateValues(
  view: AgentCardView,
  values: AgentCardValues,
  stage: "snapshot" | "answer",
): boolean {
  return (
    isCardValues(values) &&
    Object.keys(values).length === view.blocks.length &&
    view.blocks.every((block) => {
      const value = values[block.id];
      return (
        Object.hasOwn(values, block.id) &&
        value !== undefined &&
        validCardValue(block, value, stage)
      );
    })
  );
}
