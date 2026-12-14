import { useGT } from "gt-react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { WorkLogBlock } from "./WorkLog";
import { lazy, Suspense, use } from "react";
import { V2LifecycleRow } from "./V2LifecycleRow";
import { FeedbackRequestCard } from "./FeedbackRequestCard";
import { HandoffRequestCard } from "./HandoffRequestCard";
import { LinkRequestCard } from "./LinkRequestCard";
import { SecretRequestCard } from "./SecretRequestCard";
import { TimelineRowCtx, type TimelineRow } from "./timelineRowContext";

import { MessageId } from "@t3tools/contracts";
import { AssistantCitationSource } from "./AssistantCitationSource";

const UiRequestCard = lazy(() => import("./UiRequestCard"));

export function V2EventTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "event" }> }) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const { item, visibility } = row.projectedItem;
  const retryRunId =
    visibility === "local" &&
    item.type === "run_interrupt_result" &&
    item.runId !== null &&
    ctx.retryableWorkspacePreparationRunIds.has(item.runId)
      ? item.runId
      : null;
  if (item.type === "subagent") {
    const disclosure = row.agentDisclosure;
    const Chevron = disclosure?.expanded ? ChevronUpIcon : ChevronDownIcon;
    return (
      <WorkLogBlock continues={row.continuesWorkLog}>
        {(row.subagents ?? [row.projectedItem]).map(({ item: child }) => (
          <V2LifecycleRow
            key={child.id}
            environmentId={ctx.activeThreadEnvironmentId}
            item={child}
            runs={ctx.runs}
            onOpenThread={ctx.onOpenThread}
          />
        ))}
        {disclosure ? (
          <button
            type="button"
            aria-expanded={disclosure.expanded}
            data-scroll-anchor-ignore
            onClick={() => ctx.onToggleWorkGroup(disclosure.groupId, row.id)}
            className="ms-7 flex min-h-6 cursor-pointer select-none items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
          >
            {disclosure.expanded ? gt`Show less` : gt`Show ${{ count: disclosure.count }} more`}
            <Chevron aria-hidden className="size-3.5 shrink-0" />
          </button>
        ) : null}
      </WorkLogBlock>
    );
  }
  if (
    item.type === "ui_request" ||
    item.type === "link_request" ||
    item.type === "handoff_request"
  ) {
    const view = item.type === "ui_request" ? item.view : null;
    return (
      <div
        data-citation-kind={view ? (view.type === "draft" ? "draft" : "card") : "tool"}
        data-citation-title={view?.title ?? item.type}
        data-citation-revision={
          item.type === "ui_request" && item.view.type === "draft"
            ? (item.draftEdit?.revision ?? 0)
            : undefined
        }
      >
        <AssistantCitationSource
          messageId={MessageId.make(item.id)}
          {...(ctx.threadRef ? { threadRef: ctx.threadRef } : {})}
          itemKey={row.id}
          request={ctx.citationRequest}
          listRef={ctx.listRef}
        >
          {item.type === "ui_request" ? (
            <Suspense fallback={<p data-card-loading="">{item.view.title}</p>}>
              <UiRequestCard
                environmentId={ctx.activeThreadEnvironmentId}
                item={item}
                visibility={visibility}
              />
            </Suspense>
          ) : item.type === "link_request" ? (
            <LinkRequestCard
              environmentId={ctx.activeThreadEnvironmentId}
              item={item}
              visibility={visibility}
            />
          ) : (
            <HandoffRequestCard
              environmentId={ctx.activeThreadEnvironmentId}
              item={item}
              visibility={visibility}
            />
          )}
        </AssistantCitationSource>
      </div>
    );
  }
  if (item.type === "secret_request") {
    return (
      <SecretRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  if (item.type === "feedback_request") {
    return (
      <FeedbackRequestCard
        environmentId={ctx.activeThreadEnvironmentId}
        item={item}
        visibility={visibility}
      />
    );
  }
  const lifecycleRow = (
    <V2LifecycleRow
      environmentId={ctx.activeThreadEnvironmentId}
      item={item}
      resourceSummary={row.resourceSummary}
      runs={ctx.runs}
      onOpenThread={ctx.onOpenThread}
      onRetryWorkspacePreparation={
        retryRunId === null ? undefined : () => ctx.onRetryWorkspacePreparation?.(retryRunId)
      }
    />
  );
  return item.type === "run_interrupt_result" ? (
    <WorkLogBlock continues={row.continuesWorkLog}>{lifecycleRow}</WorkLogBlock>
  ) : (
    lifecycleRow
  );
}
