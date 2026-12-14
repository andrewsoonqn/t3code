import { ClassifyInput, ClassifyResult, OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { McpSchema, Tool } from "effect/ai";
import { hiddenFromOutsideClients, McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import { assertLiveCaller, readCaller } from "../mcp/threadAccess.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ClassifierService } from "./ClassifierService.ts";

export const tool = Tool.make("t3_classify", {
  description:
    "Classify JSON state in one model call. Supply named questions with choice criteria (label to description), boolean instructions, or score instructions and optional min/max. Defaults to the server's text generation model.",
  parameters: ClassifyInput,
  success: ClassifyResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [McpInvocationContext, ThreadManagementService, ClassifierService],
})
  .annotate(Tool.Title, "Classify state")
  .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients);

export const handler = McpToolAccess.readsAsCaller(
  Effect.fn("mcp.classify")(function* (input: ClassifyInput) {
    const { caller } = yield* readCaller().pipe(Effect.tap(assertLiveCaller));
    const classifier = yield* ClassifierService;
    return yield* classifier.classify(input, caller?.projectId).pipe(
      Effect.mapError(
        (error) =>
          new OrchestratorMcpFailure({
            code: error.code === "invalid_request" ? "invalid_request" : "provider_unavailable",
            message: error.message,
          }),
      ),
    );
  }),
);
