import {
  FusionObserverError,
  FusionObserverFinding,
  type FusionObserverSetEnabledInput,
  type FusionObserverSnapshot,
  type FusionObserverSubscribeInput,
  type MessageId,
  type OrchestrationV2StoredEvent,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as ClassifierService from "../classifier/ClassifierService.ts";
import { contextBoundaryOrdinal } from "../orchestration-v2/contextBoundary.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { forkParked } from "../serverActivation.ts";
import { observationFinding, observationInput } from "./FusionObserverLogic.ts";

export class FusionObserverService extends Context.Service<
  FusionObserverService,
  {
    readonly setEnabled: (
      input: FusionObserverSetEnabledInput,
    ) => Effect.Effect<FusionObserverSnapshot, FusionObserverError>;
    readonly subscribe: (
      input: FusionObserverSubscribeInput,
    ) => Stream.Stream<FusionObserverSnapshot, FusionObserverError>;
  }
>()("t3/fusionObserver/FusionObserverService") {}

const encodeIds = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));
const findingsJson = Schema.fromJsonString(Schema.Array(FusionObserverFinding));
const decodeFindings = Schema.decodeEffect(findingsJson);
const encodeFindings = Schema.encodeEffect(findingsJson);
const unavailable = () => new FusionObserverError({ message: "Fusion Observer unavailable." });

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const sink = yield* EventSink.EventSinkV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const classifier = yield* ClassifierService.ClassifierService;
  const changes = yield* PubSub.unbounded<ThreadId>();
  const ready = yield* Effect.cached(sql`
    CREATE TABLE IF NOT EXISTS fusion_observer_threads (
      thread_id TEXT PRIMARY KEY REFERENCES orchestration_v2_projection_threads(thread_id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL,
      generation INTEGER NOT NULL DEFAULT 1,
      after_sequence INTEGER NOT NULL,
      last_ordinal INTEGER NOT NULL DEFAULT 0,
      findings TEXT NOT NULL DEFAULT '[]'
    )
  `);

  const snapshot = Effect.fn("FusionObserverService.snapshot")(function* (threadId: ThreadId) {
    yield* ready;
    const [row] = yield* sql<{ enabled: number; findings: string }>`
      SELECT enabled, findings FROM fusion_observer_threads
      JOIN orchestration_v2_projection_threads USING(thread_id)
      WHERE thread_id = ${threadId} AND deleted_at IS NULL
    `;
    return {
      threadId,
      enabled: row?.enabled === 1,
      findings: row ? yield* decodeFindings(row.findings) : [],
    };
  }, Effect.mapError(unavailable));

  const setEnabled = Effect.fn("FusionObserverService.setEnabled")(function* ({
    threadId,
    enabled,
  }: FusionObserverSetEnabledInput) {
    yield* ready;
    const thread = yield* projections.getThread(threadId);
    if (thread.deletedAt !== null) return yield* unavailable();
    const cursor = yield* sink.latestSequence();
    yield* sql`
      INSERT INTO fusion_observer_threads (thread_id, enabled, after_sequence)
      VALUES (${threadId}, ${enabled ? 1 : 0}, ${cursor})
      ON CONFLICT(thread_id) DO UPDATE SET enabled = excluded.enabled,
        generation = generation + 1, after_sequence = excluded.after_sequence
      WHERE enabled <> excluded.enabled
    `;
    yield* PubSub.publish(changes, threadId);
    return yield* snapshot(threadId);
  }, Effect.mapError(unavailable));

  const observe = Effect.fn("FusionObserverService.observe")(
    function* ({ event, sequence }: OrchestrationV2StoredEvent) {
      if (event.type !== "run.updated") return;
      const run = event.payload;
      if (run.startedAt === null) return;
      if (
        run.status !== "completed" &&
        run.status !== "failed" &&
        run.status !== "cancelled" &&
        run.status !== "interrupted"
      )
        return;
      const { threadId } = run;
      yield* ready;
      const active = yield* sql`
        SELECT 1 FROM fusion_observer_threads
        WHERE thread_id = ${threadId} AND enabled = 1 AND after_sequence < ${sequence}
          AND last_ordinal < ${run.ordinal}
      `;
      if (active.length === 0) return;
      // Checkpoint finalization can publish the same terminal run again.
      const [claim] = yield* sql<{ generation: number }>`
      UPDATE fusion_observer_threads SET last_ordinal = ${run.ordinal}
      WHERE thread_id = ${threadId} AND enabled = 1 AND after_sequence < ${sequence}
        AND last_ordinal < ${run.ordinal}
      RETURNING generation
    `;
      if (!claim) return;
      const thread = yield* projections.getThread(threadId);
      if (thread.deletedAt !== null) return;
      const records = yield* projections.getThreadRecords(threadId, ["runs"]);
      const runs = records.runs.filter(
        (r) =>
          r.ordinal <= run.ordinal &&
          r.startedAt !== null &&
          r.status !== "queued" &&
          r.status !== "rolled_back",
      );
      if (!runs.some((r) => r.id === run.id)) return;
      const fresh = runs.filter((r) => r.freshContext).map((r) => r.id);
      const { turnItems } =
        fresh.length === 0
          ? { turnItems: [] }
          : yield* projections.getThreadRecords(threadId, ["turnItems"], {
              turnItemRunIds: fresh,
              turnItemTypes: ["user_message"],
            });
      const boundary = contextBoundaryOrdinal({ runs, turnItems });
      const eligible = encodeIds(runs.filter((r) => r.ordinal >= boundary).map((r) => r.id));
      // Retain the initial instructions and the latest exchange even in very long threads.
      const messages = yield* sql<{ message_id: MessageId; role: string; text: string }>`
      WITH history AS NOT MATERIALIZED (
        SELECT message_id, created_at, role, substr(json_extract(payload_json, '$.text'), 1, 1200) AS text
        FROM orchestration_v2_projection_messages
        WHERE thread_id = ${threadId} AND streaming = 0 AND role IN ('user', 'assistant')
          AND run_id IN (SELECT value FROM json_each(${eligible}))
      )
      SELECT * FROM (SELECT * FROM history ORDER BY created_at, message_id LIMIT 24)
      UNION SELECT * FROM (SELECT * FROM history ORDER BY created_at DESC, message_id DESC LIMIT 176)
      ORDER BY created_at, message_id
    `;
      if (messages.length === 0) return;
      if (messages.length < 20) {
        const markers = yield* sql`
        SELECT 1 FROM orchestration_v2_projection_turn_items
        WHERE thread_id = ${threadId} AND type = 'compaction' AND status = 'completed'
          AND run_id IN (SELECT value FROM json_each(${eligible})) LIMIT 1
      `;
        if (markers.length === 0) return;
      }
      const result = yield* classifier.classify(
        observationInput(messages, run.status),
        thread.projectId,
      );
      const finding = observationFinding(
        messages,
        run.id,
        DateTime.formatIso(yield* DateTime.now),
        result,
      );
      if (!finding) return;
      const saved = yield* sql.withTransaction(
        Effect.gen(function* () {
          const current = yield* snapshot(threadId);
          const findings = yield* encodeFindings([finding, ...current.findings.slice(0, 4)]);
          // A disable, even followed by a re-enable, invalidates outstanding model responses.
          return yield* sql`
        UPDATE fusion_observer_threads SET findings = ${findings}
        WHERE thread_id = ${threadId} AND enabled = 1 AND generation = ${claim.generation}
        RETURNING thread_id
      `;
        }),
      );
      if (saved.length > 0) yield* PubSub.publish(changes, threadId);
    },
    Effect.catchCause(() => Effect.logWarning("Fusion Observer skipped a run.")),
  );

  yield* forkParked(
    Stream.unwrap(
      sink
        .latestSequence()
        .pipe(
          Effect.map((afterSequence) => sink.stream({ afterSequence, eventType: "run.updated" })),
        ),
    ).pipe(
      Stream.mapEffect(observe, { concurrency: 4, unordered: true }),
      Stream.runDrain,
      Effect.retry({ schedule: Schedule.spaced("5 seconds"), times: 5 }),
      Effect.catchCause(() => Effect.logWarning("Fusion Observer subscription stopped.")),
    ),
  );

  return FusionObserverService.of({
    setEnabled,
    subscribe: ({ threadId }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(changes);
          return Stream.concat(
            Stream.succeed(threadId),
            Stream.fromSubscription(subscription).pipe(Stream.filter((id) => id === threadId)),
          ).pipe(Stream.mapEffect(snapshot));
        }),
      ),
  });
});

export const layer = Layer.effect(FusionObserverService, make);
