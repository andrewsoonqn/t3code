import { useAtomValue } from "@effect/atom-react";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationReadScope,
  type FusionObserverSnapshot,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { Atom } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { EyeIcon } from "lucide-react";
import { fusionObserverSnapshot, setFusionObserverEnabled } from "~/state/fusionObserver";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatDateTimeTimestamp } from "~/timestampFormat";
import { InlineButton } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { toastManager } from "../ui/toast";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

const idle = Atom.make(null);

function FusionActivity({
  findings,
  timestampFormat,
}: {
  findings: FusionObserverSnapshot["findings"];
  timestampFormat: TimestampFormat;
}) {
  const gt = useGT();
  return (
    <Popover>
      <PopoverTrigger render={<InlineButton />}>
        <T>View activity</T>
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" width="lg" aria-label={gt`Fusion activity`}>
        <div className="space-y-3 text-sm wrap-anywhere">
          <h3 className="font-medium">
            <T>Fusion activity</T>
          </h3>
          <p className="text-xs text-muted-foreground">
            <T>
              Fusion checks long or compacted threads for missed instructions. Findings stay here
              and never go to the agent.
            </T>
          </p>
          {findings.length === 0 ? (
            <p>
              <T>No findings yet</T>
            </p>
          ) : null}
          {findings.map(({ runId, createdAt, level, finding, suggestion, citedExcerpts }) => (
            <article key={runId} className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span
                  className={level === "L2" ? "text-warning-foreground" : "text-info-foreground"}
                >
                  {level}
                </span>
                <time dateTime={createdAt}>
                  {formatDateTimeTimestamp(createdAt, timestampFormat)}
                </time>
              </div>
              <p>{finding}</p>
              {suggestion ? <p className="text-muted-foreground">{suggestion}</p> : null}
              {citedExcerpts.map(({ messageId, text }) => (
                <Tooltip key={messageId}>
                  <TooltipTrigger
                    render={<blockquote className="border-s-2 border-border ps-3 text-xs" />}
                  >
                    <p className="whitespace-pre-wrap">{text}</p>
                  </TooltipTrigger>
                  <TooltipPopup>
                    <span className="wrap-anywhere">{messageId}</span>
                  </TooltipPopup>
                </Tooltip>
              ))}
            </article>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function useFusionObserver(
  { environmentId, threadId }: ScopedThreadRef,
  available: boolean,
  timestampFormat: TimestampFormat,
) {
  const gt = useGT();
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const canSet = useAtomValue(setFusionObserverEnabled.permissionAtom(environmentId));
  const setEnabled = useAtomCommand(setFusionObserverEnabled);
  const result = useAtomValue(
    available && canRead ? fusionObserverSnapshot({ environmentId, input: { threadId } }) : idle,
  );
  const snapshot = result?._tag === "Success" ? result.value : null;
  const change = async (enabled?: boolean) => {
    if (!snapshot || !canSet) {
      toastManager.add({ type: "warning", title: gt`Fusion is unavailable in this thread` });
      return;
    }
    const update = await setEnabled({
      environmentId,
      input: { threadId, enabled: enabled ?? !snapshot.enabled },
    });
    if (update._tag === "Failure" && !isAtomCommandInterrupted(update)) {
      toastManager.add({ type: "error", title: gt`Could not update Fusion` });
    }
  };
  const banner: ComposerBannerStackItem | null = snapshot?.enabled
    ? {
        id: "fusion-observer",
        variant: "default",
        icon: <EyeIcon />,
        title: gt`Fusion is observing`,
        description: snapshot.findings[0]?.finding,
        actions: (
          <div className="flex items-center gap-3">
            <FusionActivity findings={snapshot.findings} timestampFormat={timestampFormat} />
            {canSet ? (
              <InlineButton tone="muted" onClick={() => void change(false)}>
                <T>Turn off</T>
              </InlineButton>
            ) : null}
          </div>
        ),
      }
    : null;
  return { banner, change, enabled: canSet && snapshot ? snapshot.enabled : null };
}
