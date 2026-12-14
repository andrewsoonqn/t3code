import * as Schema from "effect/Schema";
import { isNonBlank } from "./baseSchemas.ts";

const isObject = Schema.is(Schema.JsonObject);
const id = Schema.String.check(
  isNonBlank,
  Schema.isMaxLength(100),
  Schema.makeFilter((key) => !Object.hasOwn(Object.prototype, key)),
);
const label = Schema.String.check(isNonBlank, Schema.isMaxLength(300));
const header = { id, title: label };
const unique = Schema.makeFilter(
  (items: readonly { id: string }[]) =>
    new Set(items.map((item) => item.id)).size === items.length || "Duplicate decision item ID.",
);
const item = {
  id,
  label,
  description: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
};
const option = Schema.Struct(item);
const grouped = { ...item, group: Schema.optional(label) };
const choice = Schema.Struct({
  ...header,
  type: Schema.Literal("choice"),
  allowCustom: Schema.optional(Schema.Boolean),
  options: Schema.NonEmptyArray(
    Schema.Struct({
      ...item,
      recommended: Schema.optional(Schema.Boolean),
      tradeoff: Schema.optional(label),
    }),
  ).check(unique, Schema.isMaxLength(26)),
});
const checklist = Schema.Struct({
  ...header,
  type: Schema.Literal("checklist"),
  min: Schema.optional(Schema.Int),
  max: Schema.optional(Schema.Int),
  items: Schema.NonEmptyArray(
    Schema.Struct({
      ...grouped,
      requires: Schema.optional(Schema.Array(id).check(Schema.isMaxLength(100))),
    }),
  ).check(unique, Schema.isMaxLength(100)),
}).check(
  Schema.makeFilter(({ items, min = 1, max = items.length }) => {
    if (min < 0 || max < min || max > items.length) return false;
    const remaining = new Set(items.map((i) => i.id));
    while (remaining.size) {
      const size = remaining.size;
      for (const entry of items)
        if (
          entry.requires?.every((key) => !remaining.has(key) && items.some((i) => i.id === key)) ??
          true
        )
          remaining.delete(entry.id);
      if (remaining.size === size) return false;
    }
    return true;
  }),
);
const ranking = Schema.Struct({
  ...header,
  type: Schema.Literal("ranking"),
  items: Schema.NonEmptyArray(Schema.Struct(grouped)).check(unique, Schema.isMaxLength(100)),
});
const field = Schema.Struct({
  ...item,
  required: Schema.optional(Schema.Boolean),
  default: Schema.optional(Schema.String),
  when: Schema.optional(Schema.Struct({ field: id, equals: Schema.String })),
  kind: Schema.Literals(["text", "number", "email", "select", "multiline"]),
  options: Schema.optional(Schema.NonEmptyArray(option).check(unique, Schema.isMaxLength(100))),
  min: Schema.optional(Schema.Finite),
  max: Schema.optional(Schema.Finite),
});
type Field = typeof field.Type;
export function validDecisionField(field: Field, value: Schema.Json | undefined): boolean {
  if (value === undefined || value === null) return !field.required;
  if (typeof value !== "string" || value.length > 4000) return false;
  if (!value.trim()) return !field.required;
  switch (field.kind) {
    case "select":
      return field.options?.some((item) => item.id === value) ?? false;
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "number":
      return (
        /^-?(?:\d+\.?\d*|\.\d+)$/.test(value) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= (field.min ?? -Infinity) &&
        Number(value) <= (field.max ?? Infinity)
      );
    default:
      return true;
  }
}
const fields = Schema.NonEmptyArray(field).check(
  unique,
  Schema.isMaxLength(100),
  Schema.makeFilter((fields) =>
    fields.every((f, index) => {
      const condition = f.when;
      const parent =
        condition && fields.slice(0, index).find((candidate) => candidate.id === condition.field);
      return (
        (f.kind !== "select" || !!f.options) &&
        (f.min === undefined || f.max === undefined || f.min <= f.max) &&
        (f.default === undefined || validDecisionField(f, f.default)) &&
        (!condition || (!!parent && validDecisionField(parent, condition.equals)))
      );
    }),
  ),
);
export function decisionFields(fields: readonly Field[], answers: Schema.JsonObject) {
  const visible = new Set<string>();
  return fields.filter((f) => {
    if (f.when && (!visible.has(f.when.field) || answers[f.when.field] !== f.when.equals))
      return false;
    visible.add(f.id);
    return true;
  });
}
const comparison = Schema.Struct({
  ...header,
  type: Schema.Literal("comparison"),
  options: Schema.NonEmptyArray(option).check(
    unique,
    Schema.isMinLength(2),
    Schema.isMaxLength(20),
  ),
  criteria: Schema.NonEmptyArray(
    Schema.Struct({ id, label, values: Schema.Array(label).check(Schema.isMaxLength(20)) }),
  ).check(unique, Schema.isMaxLength(100)),
}).check(
  Schema.makeFilter(({ criteria, options }) =>
    criteria.every((row) => row.values.length === options.length),
  ),
);
export const DecisionBlock = Schema.Union([
  choice,
  checklist,
  ranking,
  Schema.Struct({ ...header, type: Schema.Literal("form"), fields }),
  Schema.Struct({ ...header, type: Schema.Literal("questionnaire"), fields }),
  comparison,
]);
export type DecisionBlock = typeof DecisionBlock.Type;

export function initialDecision(block: DecisionBlock): Schema.Json {
  switch (block.type) {
    case "choice":
      return null;
    case "checklist":
      return [];
    case "ranking":
      return block.items.map((item) => item.id);
    case "comparison":
      return {};
    case "form":
    case "questionnaire": {
      const defaults = Object.fromEntries(
        block.fields.flatMap((f) => (f.default === undefined ? [] : [[f.id, f.default]])),
      );
      return Object.fromEntries(
        decisionFields(block.fields, defaults).flatMap((f) =>
          f.default === undefined ? [] : [[f.id, f.default]],
        ),
      );
    }
  }
}
export function validDecision(
  block: DecisionBlock,
  value: Schema.Json,
  stage: "snapshot" | "answer" = "answer",
): boolean {
  const partial = stage === "snapshot";
  switch (block.type) {
    case "choice":
      return (
        (partial && value === null) ||
        block.options.some((item) => item.id === value) ||
        (!!block.allowCustom &&
          isObject(value) &&
          Object.keys(value).length === 1 &&
          typeof value.custom === "string" &&
          (partial || value.custom.trim().length > 0) &&
          value.custom.length <= 4000)
      );
    case "checklist":
    case "ranking": {
      if (!Array.isArray(value)) return false;
      const selected = new Set<unknown>(value);
      if (
        selected.size !== value.length ||
        block.items.filter((i) => selected.has(i.id)).length !== value.length
      )
        return false;
      if (block.type === "ranking") return value.length === block.items.length;
      return (
        (partial || value.length >= (block.min ?? 1)) &&
        value.length <= (block.max ?? block.items.length) &&
        block.items.every(
          (i) => !selected.has(i.id) || !i.requires || i.requires.every((key) => selected.has(key)),
        )
      );
    }
    case "form":
    case "questionnaire": {
      if (!isObject(value)) return false;
      const active = decisionFields(block.fields, value);
      return (
        Object.keys(value).every((key) => active.some((f) => f.id === key)) &&
        active.every((f) => {
          const present = Object.hasOwn(value, f.id);
          const answer = present ? value[f.id] : undefined;
          if (partial)
            return (
              !present ||
              answer === null ||
              (typeof answer === "string" &&
                answer.length <= 4000 &&
                (f.kind !== "select" ||
                  answer === "" ||
                  f.options?.some((option) => option.id === answer)))
            );
          return (block.type !== "questionnaire" || present) && validDecisionField(f, answer);
        })
      );
    }
    case "comparison":
      return (
        isObject(value) &&
        (partial || Object.keys(value).length === block.criteria.length) &&
        Object.entries(value).every(
          ([id, choice]) =>
            block.criteria.some((row) => row.id === id) &&
            block.options.some((item) => item.id === choice),
        )
      );
  }
}
