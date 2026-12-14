import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  MessageId,
  type OrchestrationV2DomainEvent,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as ClassifierService from "../classifier/ClassifierService.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as EventStore from "../orchestration-v2/EventStore.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as Observer from "./FusionObserverService.ts";

const stores = EventSink.layer.pipe(
  Layer.provideMerge(Layer.merge(EventStore.layer, ProjectionStore.layer)),
  Layer.provideMerge(Sqlite.layerMemory),
  Layer.provide(NodeCrypto.layerDigest),
);

it.effect(
  "streams only scoped, verbatim evidence after compaction or a long run, without steering",
  () => {
    const calls: Array<{ state: unknown; project: string | undefined | null }> = [];
    const classifier = Layer.succeed(ClassifierService.ClassifierService, {
      classify: ({ state }, project) => {
        calls.push({ state, project });
        return Effect.succeed({
          model: "test",
          elapsedMs: 0,
          answers: {
            level: { answer: "L2", reason: "The summary footer was omitted." },
            category: { answer: "omission", reason: "Add the requested footer." },
            evidence: { answer: "m1", reason: "Original instruction." },
            corroboration: { answer: "none", reason: "No other citation." },
          },
        });
      },
    });
    return Effect.gen(function* () {
      const observer = yield* Observer.FusionObserverService;
      const sink = yield* EventSink.EventSinkV2;
      const now = yield* DateTime.now;
      const providerInstanceId = ProviderInstanceId.make("codex");
      const modelSelection = { instanceId: providerInstanceId, model: "test" };
      const instruction = 'Append {"_summary":true,"count":N} with includeFooter: true.';
      const seed = Effect.fn("seed")(function* (name: string, count: number, compacted: boolean) {
        const threadId = ThreadId.make(name);
        const base = { threadId, occurredAt: now };
        const events: OrchestrationV2DomainEvent[] = [
          {
            ...base,
            type: "thread.created",
            id: EventId.make(name + "-created"),
            payload: {
              createdBy: "user",
              creationSource: "web",
              id: threadId,
              projectId: ProjectId.make("project:" + name),
              title: name,
              providerInstanceId,
              modelSelection,
              runtimeMode: "full-access",
              interactionMode: "default",
              branch: null,
              worktreePath: null,
              activeProviderThreadId: null,
              lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
              forkedFrom: null,
              createdAt: now,
              updatedAt: now,
              archivedAt: null,
              settledAt: null,
              settledOverride: null,
              lastVisitedAt: null,
              deletedAt: null,
            },
          },
        ];
        const ignored = ["rolled_back", "cancelled", "queued", "completed"] as const;
        const target = finish(threadId);
        if (target.type !== "run.updated") return yield* Effect.die("Expected run event");
        for (const [i, status] of ignored.entries()) {
          const runId = RunId.make(name + "-excluded-" + i);
          events.push({
            ...target,
            id: EventId.make(runId),
            runId,
            payload: {
              ...target.payload,
              id: runId,
              status,
              ordinal: i === 3 ? 5 : i + 1,
              startedAt: status === "queued" || status === "cancelled" ? null : now,
            },
          });
        }
        for (let i = 0; i < count + ignored.length; i++) {
          const id = name + "-" + i;
          events.push({
            ...base,
            type: "message.updated",
            id: EventId.make(id),
            payload: {
              id: MessageId.make(id),
              threadId,
              runId:
                i < count ? (target.runId ?? null) : RunId.make(name + "-excluded-" + (i - count)),
              nodeId: null,
              role: i === 0 ? "user" : "assistant",
              createdBy: i === 0 ? "user" : "agent",
              creationSource: i === 0 ? "web" : "provider",
              text: i >= count ? "hidden update" : i === 0 ? instruction : name + " update",
              attachments: [],
              streaming: false,
              createdAt: now,
              updatedAt: now,
            },
          });
        }
        if (compacted)
          events.push({
            ...base,
            type: "turn-item.updated",
            id: EventId.make(name + "-compact"),
            payload: {
              id: TurnItemId.make(name + "-item"),
              threadId,
              runId: target.payload.id,
              nodeId: null,
              providerThreadId: null,
              providerTurnId: null,
              nativeItemRef: null,
              parentItemId: null,
              ordinal: 1,
              status: "completed",
              title: null,
              driver: null,
              type: "compaction",
              startedAt: now,
              completedAt: now,
              updatedAt: now,
            },
          });
        yield* sink.write({ events });
        return threadId;
      });
      const finish = (threadId: ThreadId): OrchestrationV2DomainEvent => ({
        id: EventId.make(threadId + "-finish"),
        threadId,
        occurredAt: now,
        type: "run.updated",
        runId: RunId.make(threadId + "-run"),
        payload: {
          id: RunId.make(threadId + "-run"),
          threadId,
          ordinal: 4,
          providerInstanceId,
          modelSelection,
          providerThreadId: null,
          userMessageId: MessageId.make(threadId + "-0"),
          rootNodeId: null,
          activeAttemptId: null,
          status: "completed",
          requestedAt: now,
          startedAt: now,
          completedAt: now,
          checkpointId: null,
          contextHandoffId: null,
        },
      });
      const off = yield* seed("disabled", 20, false);
      const short = yield* seed("short", 19, false);
      const compacted = yield* seed("compact", 2, true);
      const long = yield* seed("long", 20, false);
      yield* observer.setEnabled({ threadId: short, enabled: true });
      yield* sink.write({ events: [finish(off), finish(short)] });
      for (const threadId of [compacted, long]) {
        const pull = yield* Stream.toPull(observer.subscribe({ threadId }));
        assert.isFalse((yield* pull)[0].enabled);
        yield* observer.setEnabled({ threadId, enabled: true });
        assert.isTrue((yield* pull)[0].enabled);
        const first = finish(threadId);
        const committed = yield* sink.write({
          events: [first, { ...first, id: EventId.make(threadId + "-checkpoint") }],
        });
        const finding = (yield* pull)[0].findings[0];
        assert.isDefined(finding);
        assert.deepEqual(finding.citedExcerpts, [
          { messageId: MessageId.make(threadId + "-0"), text: instruction },
        ]);
        assert.equal(yield* sink.latestSequence(), committed.at(-1)?.sequence);
        yield* observer.setEnabled({ threadId, enabled: false });
        assert.isFalse((yield* pull)[0].enabled);
        const reopened = yield* Stream.toPull(observer.subscribe({ threadId }));
        assert.deepEqual((yield* reopened)[0].findings, [finding]);
      }
      assert.deepEqual(
        calls.map((call) => call.project),
        ["project:compact", "project:long"],
      );
      assert.notInclude(JSON.stringify(calls), "disabled update");
      assert.notInclude(JSON.stringify(calls), "hidden update");
    }).pipe(
      Effect.provide(Observer.layer.pipe(Layer.provideMerge(stores), Layer.provide(classifier))),
    );
  },
);
