import * as Schema from "effect/Schema";
import { IsoDateTime, MessageId, RunId, ThreadId } from "./baseSchemas.ts";

export const FusionObserverSubscribeInput = Schema.Struct({ threadId: ThreadId });
export type FusionObserverSubscribeInput = typeof FusionObserverSubscribeInput.Type;

export const FusionObserverSetEnabledInput = Schema.Struct({
  threadId: ThreadId,
  enabled: Schema.Boolean,
});
export type FusionObserverSetEnabledInput = typeof FusionObserverSetEnabledInput.Type;

export const FusionObserverFinding = Schema.Struct({
  runId: RunId,
  createdAt: IsoDateTime,
  level: Schema.Literals(["L1", "L2"]),
  category: Schema.String,
  finding: Schema.String,
  suggestion: Schema.String,
  citedExcerpts: Schema.Array(Schema.Struct({ messageId: MessageId, text: Schema.String })),
});
export type FusionObserverFinding = typeof FusionObserverFinding.Type;

export const FusionObserverSnapshot = Schema.Struct({
  threadId: ThreadId,
  enabled: Schema.Boolean,
  findings: Schema.Array(FusionObserverFinding),
});
export type FusionObserverSnapshot = typeof FusionObserverSnapshot.Type;

export class FusionObserverError extends Schema.TaggedError<FusionObserverError>()(
  "FusionObserverError",
  {
    message: Schema.String,
  },
) {}
