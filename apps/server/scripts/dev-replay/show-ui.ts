import * as NodeServices from "@effect/platform-node/NodeServices";
import { ShowUiResult, type ShowUiInput } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";
import { McpClient, McpProtocol } from "effect/ai";
import * as ChildProcess from "effect/process/ChildProcess";

type View = ShowUiInput["view"];
const views = {
  plan: {
    type: "card",
    version: 1,
    mode: "question",
    title: "How should we roll this out?",
    blocks: [
      {
        id: "rollout",
        type: "choice",
        title: "How should we roll this out?",
        allowCustom: true,
        options: [
          {
            id: "pilot",
            label: "Pilot first",
            description: "Start with one team. Check feedback before expanding.",
            recommended: true,
          },
          {
            id: "launch",
            label: "Launch to everyone",
            description: "Release in one step. Monitor errors and keep a rollback ready.",
          },
        ],
      },
    ],
  },
  checklist: {
    type: "card",
    version: 1,
    mode: "question",
    title: "Which release checks are complete?",
    blocks: [
      {
        id: "checks",
        type: "checklist",
        min: 0,
        title: "Which release checks are complete?",
        items: [
          { id: "owner", label: "Assign a rollout owner" },
          { id: "monitor", label: "Review the monitoring dashboard" },
          { id: "rollback", label: "Verify the rollback procedure" },
        ],
      },
    ],
  },
  ranking: {
    type: "card",
    version: 1,
    mode: "question",
    title: "What should we tackle first?",
    actionLabel: "Use this order",
    blocks: [
      {
        id: "priorities",
        type: "ranking",
        title: "What should we tackle first?",
        items: [
          { id: "mobile", label: "Fix the mobile checkout" },
          { id: "search", label: "Speed up product search" },
          { id: "returns", label: "Simplify the returns form" },
        ],
      },
    ],
  },
  workspace: {
    type: "card",
    version: 1,
    mode: "workspace",
    title: "Release announcement",
    blocks: [
      {
        id: "announcement",
        type: "draft",
        title: "Release announcement",
        body: "We're launching the new checkout this Friday. Everyone can try it from 9am.",
        suggestions: [{ id: "pilot", before: "Everyone", after: "Pilot teams" }],
      },
    ],
  },
} satisfies Record<string, View>;

const T3Bridge = Schema.Struct({
  name: Schema.Literal("t3-code"),
  command: Schema.String,
  args: Schema.Array(Schema.String),
  env: Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.String })),
});

export async function askShowUi(
  kind: keyof typeof views | View | View[],
  servers: unknown,
  signal: AbortSignal,
) {
  const entries: ReadonlyArray<unknown> = Array.isArray(servers) ? servers : [];
  const bridge = entries.find(Schema.is(T3Bridge));
  if (!bridge) throw new Error("Replay did not receive the thread's T3 MCP stdio server.");
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* McpClient.McpClient;
      const tool = (yield* client.listTools()).find(({ name }) => name === "show_ui");
      if (tool === undefined)
        return yield* new Cause.NoSuchElementError(
          "The thread's T3 MCP server does not offer show_ui.",
        );
      const call = (view: View, clientRequestId: string) =>
        client.callTool({
          tool,
          arguments: { view, clientRequestId },
          schema: ShowUiResult,
        });
      if (Array.isArray(kind)) {
        const results = yield* Effect.forEach(kind, (view, index) =>
          call(view, `playground-${index}`),
        );
        return results.at(-1) ?? (yield* new Cause.NoSuchElementError("No playground cards."));
      }
      return typeof kind === "string"
        ? yield* call(views[kind], `rollout-${kind}`)
        : yield* call(kind, "playground");
    }).pipe(
      Effect.provide(
        McpClient.layerStdio({
          name: "t3-dev-replay",
          version: "1",
          protocol: McpProtocol.v2025_06_18,
          command: ChildProcess.make(bridge.command, bridge.args, {
            env: Object.fromEntries(bridge.env.map(({ name, value }) => [name, value])),
            extendEnv: true,
          }),
        }).pipe(Layer.provide(NodeServices.layer)),
      ),
    ),
    { signal },
  );
  if (result.status === "cancelled") return "cancelled.";
  if (result.status === "displayed") return "displayed.";
  const { answer } = result;
  if (answer.type === "plan")
    return `submitted plan ${answer.planId}${answer.note ? ` with note: ${answer.note}` : "."}`;
  if (answer.type === "composition" || answer.type === "card")
    return `submitted values: ${JSON.stringify(answer.values)}`;
  return `submitted checklist (${answer.checkedIds.join(", ") || "none checked"}).`;
}
