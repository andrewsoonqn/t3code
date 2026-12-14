import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  TextGenerationError,
  type ClassifyInput,
} from "@t3tools/contracts";
import { toJsonSchemaObject } from "@t3tools/provider-core/server/textGenerationUtils";
import {
  decodeJsonReply,
  fromRunner,
} from "@t3tools/provider-core/server/textGenerationOperations";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { ServerSettingsService } from "../serverSettings.ts";
import { TextGeneration } from "../textGeneration/TextGeneration.ts";
import { ClassifierService, layer } from "./ClassifierService.ts";

const input = {
  state: { tests: "failed" },
  questions: {
    stage: { type: "choice", criteria: { done: "Tests passed", blocked: "Tests failed" } },
    ready: { type: "boolean", instructions: "Ready to ship?" },
    risk: { type: "score", instructions: "How risky?", min: 1, max: 5 },
  },
} satisfies ClassifyInput;
const answers = {
  stage: { answer: "blocked", reason: "Tests failed", confidence: 1 },
  ready: { answer: false, reason: "Blocked" },
  risk: { answer: 4.5, reason: "High" },
};
const reply = JSON.stringify(answers);
const fake = (
  generateClassification: NonNullable<TextGeneration["Service"]["generateClassification"]>,
) =>
  layer.pipe(
    Layer.provide(
      Layer.succeed(TextGeneration, {
        ...fromRunner("fake", () => Effect.die("unexpected operation")),
        generateClassification,
      }),
    ),
    Layer.provide(ServerSettingsService.layerTest()),
    Layer.provide(NodeServices.layer),
  );

it.effect("asks a structured runner once for every answer and preserves the selected model", () =>
  Effect.gen(function* () {
    let calls = 0;
    const provider = fromRunner("fake", (request) => {
      calls++;
      expect(request.prompt).toContain('"tests":"failed"');
      expect(toJsonSchemaObject(request.outputSchema)).toMatchObject({
        additionalProperties: false,
        required: ["stage", "ready", "risk"],
        properties: {
          stage: {
            additionalProperties: false,
            properties: { answer: { enum: ["done", "blocked"] } },
          },
          ready: { properties: { answer: { type: "boolean" } } },
          risk: { properties: { answer: { minimum: 1, maximum: 5 } } },
        },
      });
      return decodeJsonReply(request, "fake", reply);
    });
    const modelSelection = {
      ...DEFAULT_SERVER_SETTINGS.textGenerationModelSelection,
      model: "fake-model",
    };
    const result = yield* Effect.flatMap(ClassifierService, (c) =>
      c.classify({ ...input, modelSelection }),
    ).pipe(Effect.provide(fake(provider.generateClassification)));
    expect(result).toMatchObject({ answers, model: "fake-model" });
    expect(calls).toBe(1);
  }),
);

it.effect("rejects invalid question sets and malformed answers", () =>
  Effect.gen(function* () {
    let output: unknown;
    const service = yield* ClassifierService.pipe(
      Effect.provide(fake(() => Effect.succeed({ model: "fake", output }))),
    );
    for (const questions of [
      {},
      { empty: { type: "choice", criteria: {} } },
      { risk: { ...input.questions.risk, min: 6 } },
    ] as const) {
      expect((yield* Effect.flip(service.classify({ ...input, questions }))).code).toBe(
        "invalid_request",
      );
    }
    for (output of [
      { ...answers, stage: { ...answers.stage, answer: "unknown" } },
      { ...answers, ready: { ...answers.ready, answer: "false" } },
      { ...answers, risk: { ...answers.risk, answer: 6 } },
      { ...answers, risk: { ...answers.risk, answer: 0 } },
      { ...answers, risk: { ...answers.risk, confidence: 1.1 } },
      { ...answers, extra: answers.risk },
      { ...answers, ready: { ...answers.ready, extra: true } },
      { stage: answers.stage },
    ]) {
      expect((yield* Effect.flip(service.classify(input))).code).toBe("invalid_response");
    }
  }),
);

it.effect("redacts provider errors and interrupts stalled calls", () =>
  Effect.gen(function* () {
    const classify = Effect.flatMap(ClassifierService, (c) => c.classify(input));
    const error = yield* Effect.flip(
      classify.pipe(
        Effect.provide(
          fake(() =>
            Effect.fail(
              new TextGenerationError({
                operation: "generateClassification",
                detail: "private-token",
              }),
            ),
          ),
        ),
      ),
    );
    expect(error).toMatchObject({ code: "provider_unavailable" });
    expect(JSON.stringify(error)).not.toContain("private-token");
    const fiber = yield* Effect.forkChild(
      Effect.flip(classify.pipe(Effect.provide(fake(() => Effect.never)))),
    );
    yield* TestClock.adjust("61 seconds");
    expect(yield* Fiber.join(fiber)).toMatchObject({ code: "timeout" });
  }),
);
