import * as Schema from "effect/Schema";
import { NonNegativeInt } from "./baseSchemas.ts";

export const ForkUpdaterPhase = Schema.Literals(["idle", "ready", "rebuilding", "error"]);
export type ForkUpdaterPhase = typeof ForkUpdaterPhase.Type;

export const ForkUpdaterStage = Schema.Literals([
  "merge",
  "build",
  "prepare",
  "package",
  "install",
  "relaunch",
]);
export type ForkUpdaterStage = typeof ForkUpdaterStage.Type;

export const ForkUpdaterProgress = Schema.Struct({
  cancellableRunId: Schema.optional(Schema.String),
  stage: ForkUpdaterStage,
  stageIndex: NonNegativeInt,
  stageCount: NonNegativeInt,
  fraction: Schema.Number,
});
export type ForkUpdaterProgress = typeof ForkUpdaterProgress.Type;

const RunId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/));
const ObjectId = Schema.String.check(Schema.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/));
export const ForkUpdaterStaged = Schema.Struct({
  runId: RunId,
  installAttemptId: Schema.optional(RunId),
  candidate: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  status: Schema.Literals(["preparing", "conflict", "failed", "ready", "installing", "installed"]),
  stage: Schema.Literals(["fetch", "rebase", "assemble", "build", "verify"]),
  startedAt: NonNegativeInt,
  stageStartedAt: NonNegativeInt,
  localKey: Schema.optional(Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))),
  merges: Schema.optional(NonNegativeInt),
  history: Schema.optional(
    Schema.Struct({
      ahead: NonNegativeInt,
      behind: NonNegativeInt,
      offline: Schema.Boolean,
    }),
  ),
  upstreamConflict: Schema.optional(
    Schema.Struct({
      kind: Schema.Literal("upstream"),
      baseSha: ObjectId,
      incomingSha: ObjectId,
      onBase: Schema.Boolean,
      paths: Schema.Array(Schema.String),
    }),
  ),
  stableCount: Schema.optional(NonNegativeInt),
  baseMerge: Schema.optional(Schema.Boolean),
  features: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        status: Schema.Literals(["waiting", "cached", "rebasing", "rebased", "merging", "merged"]),
      }),
    ),
  ),
  branchStartedAt: Schema.optional(NonNegativeInt),
  completed: Schema.optional(NonNegativeInt),
  total: Schema.optional(NonNegativeInt),
  branch: Schema.optional(Schema.String),
  logPath: Schema.String,
  logTail: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  conflict: Schema.optional(
    Schema.Struct({
      kind: Schema.Literals(["upstream", "fork"]),
      baseSha: ObjectId,
      incomingSha: ObjectId,
      paths: Schema.Array(Schema.String),
    }),
  ),
});
export type ForkUpdaterStaged = typeof ForkUpdaterStaged.Type;

export const ForkUpdaterRestartInput = Schema.Struct({
  fetchUpstream: Schema.optional(Schema.Boolean),
  stagedAction: Schema.optional(Schema.Literals(["retry", "install", "sync"])),
  runId: Schema.optional(RunId),
});
export type ForkUpdaterRestartInput = typeof ForkUpdaterRestartInput.Type;

export const ForkUpdaterState = Schema.Struct({
  repoDir: Schema.optional(Schema.String),
  staged: Schema.optional(ForkUpdaterStaged),
  enabled: Schema.Boolean,
  phase: ForkUpdaterPhase,
  branch: Schema.NullOr(Schema.String),
  runningSha: Schema.NullOr(Schema.String),
  headSha: Schema.NullOr(Schema.String),
  aheadCount: NonNegativeInt,
  upstreamCount: NonNegativeInt,
  error: Schema.NullOr(Schema.String),
  progress: Schema.NullOr(ForkUpdaterProgress),
});
export type ForkUpdaterState = typeof ForkUpdaterState.Type;

export class ForkUpdaterError extends Schema.TaggedError<ForkUpdaterError>()("ForkUpdaterError", {
  operation: Schema.Literals(["subscribe", "check", "restart", "cancel"]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return `Fork updater ${this.operation} failed.`;
  }
}
