import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";

const finite = Schema.Number.check(Schema.isFinite());
export const ClassifyQuestion = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("choice"),
    criteria: Schema.Record(TrimmedNonEmptyString, TrimmedNonEmptyString).check(
      Schema.isMinProperties(1),
    ),
  }),
  Schema.Struct({ type: Schema.Literal("boolean"), instructions: TrimmedNonEmptyString }),
  Schema.Struct({
    type: Schema.Literal("score"),
    instructions: TrimmedNonEmptyString,
    min: Schema.optionalKey(finite),
    max: Schema.optionalKey(finite),
  }).check(
    Schema.makeFilter(({ min, max }) => min === undefined || max === undefined || min <= max),
  ),
]);
export type ClassifyQuestion = typeof ClassifyQuestion.Type;

export const ClassifyInput = Schema.Struct({
  state: Schema.Json,
  questions: Schema.Record(TrimmedNonEmptyString, ClassifyQuestion).check(
    Schema.isMinProperties(1),
  ),
  modelSelection: Schema.optionalKey(ModelSelection),
});
export type ClassifyInput = typeof ClassifyInput.Type;

export const ClassifyAnswer = Schema.Struct({
  answer: Schema.Union([Schema.String, Schema.Boolean, finite]),
  confidence: Schema.optionalKey(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))),
  reason: TrimmedNonEmptyString.check(Schema.isMaxLength(500)),
});
export type ClassifyAnswer = typeof ClassifyAnswer.Type;

export const ClassifyResult = Schema.Struct({
  answers: Schema.Record(Schema.String, ClassifyAnswer),
  model: TrimmedNonEmptyString,
  elapsedMs: Schema.Natural,
});
export type ClassifyResult = typeof ClassifyResult.Type;

export class ClassifierError extends Schema.TaggedError<ClassifierError>()("ClassifierError", {
  code: Schema.Literals(["invalid_request", "provider_unavailable", "invalid_response", "timeout"]),
  message: Schema.String,
}) {}
