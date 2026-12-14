import { useAtomValue } from "@effect/atom-react";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { resolveSubagentStopTarget } from "@t3tools/client-runtime/state/thread-subagents";
import { workspacePreparationRetryRunIds } from "@t3tools/client-runtime/state/turn-item-presentation";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type OrchestrationV2PendingBackgroundTask,
  type WorkBlock,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { threadRelationshipStatusLabel } from "../ThreadRelationshipIcon";

type Props = {
  block: Extract<WorkBlock, { type: "progress" }>;
  projection: ThreadStructure;
  background: readonly OrchestrationV2PendingBackgroundTask[];
  environmentId: EnvironmentId;
  readOnly: boolean;
  focused: boolean;
};

type Entry = {
  key: string;
  title: string;
  status: string;
  logs: readonly string[];
  action?: { label: string; send: () => Promise<{ _tag: string }> } | undefined;
};

export function WorkProgress({
  block,
  projection,
  background,
  environmentId,
  readOnly,
  focused,
}: Props) {
  const gt = useGT();
  const threadId = projection.thread.id;
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const canStopWorkflow = useAtomValue(
    orchestrationEnvironment.stopWorkflow.permissionAtom(environmentId),
  );
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const cancelQueued = useAtomCommand(threadEnvironment.cancelQueuedRun, { reportFailure: false });
  const retry = useAtomCommand(threadEnvironment.retryWorkspacePreparation, {
    reportFailure: false,
  });
  const stopWorkflow = useAtomCommand(orchestrationEnvironment.stopWorkflow, {
    reportFailure: false,
  });
  const entries: Entry[] = [];
  const tasks = block.taskIds || block.runIds ? new Set(block.taskIds) : null;
  const runs = new Set(block.runIds);
  const included = new Set<string>();
  for (const task of projection.subagents) {
    if (task.threadId !== threadId || (tasks && !tasks.has(task.id))) continue;
    included.add(task.id);
    const target = resolveSubagentStopTarget(task);
    const action =
      target?.kind === "workflow" && canStopWorkflow
        ? {
            label: gt`Stop workflow`,
            send: () => stopWorkflow({ environmentId, input: target.input }),
          }
        : target?.kind === "subagent" && canOperate
          ? { label: gt`Stop`, send: () => interrupt({ environmentId, input: target.input }) }
          : undefined;
    entries.push({
      key: `task:${task.id}`,
      title: task.title?.trim() || task.prompt.trim().split("\n")[0] || task.id,
      status: task.status,
      logs: [task.progress, task.result].filter((line): line is string => !!line),
      action,
    });
  }
  for (const task of background) {
    if (included.has(task.taskId) || (tasks && !tasks.has(task.taskId))) continue;
    included.add(task.taskId);
    entries.push({
      key: `task:${task.taskId}`,
      title: task.description || task.command || task.taskId,
      status: task.needsUserAction ? "waiting" : "pending",
      logs: task.outputTail?.map((line) => line.text) ?? [],
    });
  }
  for (const id of tasks ?? [])
    if (!included.has(id))
      entries.push({ key: `task:${id}`, title: id, status: "missing", logs: [] });
  if (runs.size) {
    const retryable = workspacePreparationRetryRunIds(projection.runs, projection.turnItems);
    const logs = new Map<string, string[]>();
    for (const item of projection.turnItems) {
      if (item.threadId !== threadId || !item.runId || !runs.has(item.runId)) continue;
      const text =
        item.type === "error"
          ? item.failure.message
          : item.type === "command_execution"
            ? [item.input, item.output].filter(Boolean).join("\n")
            : item.type === "notification"
              ? [item.summary, item.detail].filter(Boolean).join("\n")
              : null;
      if (!text) continue;
      const lines = logs.get(item.runId) ?? [];
      lines.push(text);
      logs.set(item.runId, lines);
    }
    for (const run of projection.runs) {
      if (run.threadId !== threadId || !runs.delete(run.id)) continue;
      const input = { threadId, runId: run.id };
      let action: Entry["action"];
      if (canOperate) {
        if (retryable.has(run.id))
          action = { label: gt`Retry setup`, send: () => retry({ environmentId, input }) };
        else if (run.status === "queued")
          action = { label: gt`Cancel`, send: () => cancelQueued({ environmentId, input }) };
        else if (["preparing", "starting", "running", "waiting"].includes(run.status))
          action = { label: gt`Stop`, send: () => interrupt({ environmentId, input }) };
      }
      entries.push({
        key: `run:${run.id}`,
        title: gt`Run ${{ number: run.ordinal }}`,
        status: run.status,
        logs: logs.get(run.id) ?? [],
        action,
      });
    }
    for (const id of runs)
      entries.push({ key: `run:${id}`, title: id, status: "missing", logs: [] });
  }
  if (!entries.length)
    return (
      <p className="text-muted-foreground">
        <T>No tasks in this thread.</T>
      </p>
    );
  return (
    <ul className={cn("divide-y divide-border/60", !focused && "max-h-96 overflow-y-auto")}>
      {entries.map((entry) => (
        <ProgressRow key={entry.key} entry={entry} readOnly={readOnly} focused={focused} />
      ))}
    </ul>
  );
}

function ProgressRow({
  entry,
  readOnly,
  focused,
}: {
  entry: Entry;
  readOnly: boolean;
  focused: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<{
    status: string;
    state: "sending" | "failed" | "accepted";
  } | null>(null);
  const request = pending?.status === entry.status ? pending.state : null;
  const { title, status, logs, action } = entry;
  async function send() {
    if (!action || readOnly || request === "sending") return;
    setPending({ status, state: "sending" });
    const result = await action.send();
    setPending({ status, state: result._tag === "Success" ? "accepted" : "failed" });
  }
  return (
    <li className="py-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="flex min-w-0 flex-1 basis-32 items-center gap-1 rounded-md px-1 py-1 text-start hover:bg-accent/50"
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform",
              expanded && "rotate-90",
            )}
          />
          <span
            dir="auto"
            className={cn(
              "min-w-0 font-medium wrap-anywhere",
              !expanded && !focused && "line-clamp-2",
            )}
          >
            {title}
          </span>
        </button>
        <span
          role="status"
          className={cn(
            "text-xs text-muted-foreground",
            status === "failed" && "text-destructive",
            status === "completed" && "text-success-foreground",
          )}
        >
          {status === "missing"
            ? gt`Status unavailable`
            : status === "pending"
              ? gt`Pending`
              : threadRelationshipStatusLabel(status, m)}
        </span>
        {!readOnly && action && (
          <Button
            variant="outline"
            size="sm-pill"
            disabled={request === "sending" || request === "accepted"}
            onClick={send}
          >
            {request === "sending"
              ? gt`Sending…`
              : request === "accepted"
                ? gt`Requested`
                : action.label}
          </Button>
        )}
      </div>
      {request === "failed" && (
        <p role="alert" className="text-xs text-destructive">
          <T>Request failed. Try again.</T>
        </p>
      )}
      {expanded && (
        <div
          className={cn(
            "mt-1 overflow-auto rounded-lg bg-muted/50 p-2 text-xs",
            focused ? "max-h-96" : "max-h-48",
          )}
        >
          {logs.length ? (
            <pre className="whitespace-pre-wrap wrap-anywhere">{logs.join("\n\n")}</pre>
          ) : (
            <p className="text-muted-foreground">
              <T>No log entries available.</T>
            </p>
          )}
        </div>
      )}
    </li>
  );
}
