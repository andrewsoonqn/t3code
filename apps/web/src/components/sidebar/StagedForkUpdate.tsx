import type { ForkUpdaterStaged as StagedRun } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { CloudAlertIcon, CloudDownloadIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ForkSync } from "./ForkSync";
import { conflictReviewInput } from "./forkConflictReview";

const stages = ["fetch", "rebase", "assemble", "build", "verify"] as const;

function BranchSpinner() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="6" cy="6" r="5" strokeOpacity="0.2" />
      <path
        ref={observeVisibleAnimation}
        className="origin-center motion-safe:visible-animate-spin"
        style={{ animationDuration: "800ms" }}
        d="M6 1a5 5 0 0 1 5 5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BranchDiagram({ run }: { run: StagedRun }) {
  const gt = useGT();
  const blocked = run.status === "conflict";
  const replay = blocked ? run.conflict?.kind === "upstream" : run.stage === "rebase";
  const stable = replay && run.stableCount !== undefined;
  const labels = {
    waiting: gt`Waiting`,
    cached: gt`Cached`,
    rebased: gt`Rebased`,
    rebasing: gt`Rebasing`,
    merging: gt`Merging`,
    merged: gt`Merged`,
  };
  return (
    <div className="mt-3 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <code>
          {stable ? "fork/base" : replay ? "main" : run.features ? gt`Beta build` : "fork/live"}
        </code>
        {stable && run.stableCount !== undefined && (
          <small className="text-muted-foreground">{gt`${{ count: run.stableCount }} stable`}</small>
        )}
      </div>
      <svg
        viewBox="0 0 280 44"
        className="w-full"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M3 7H269" className={stable ? "stroke-success" : "stroke-muted-foreground"} />
        <path
          d="M24 7C51 7 35 38 72 38H149"
          className={run.baseMerge ? "stroke-muted-foreground" : "stroke-info"}
        />
        <path
          d="M149 38C203 38 203 7 236 7"
          className={run.baseMerge ? "stroke-muted-foreground" : "stroke-info"}
          strokeDasharray={run.baseMerge || (blocked && !replay) ? undefined : "3 4"}
        />
        <circle
          cx="24"
          cy="7"
          r="3.5"
          className={stable ? "fill-success" : "fill-muted-foreground"}
        />
        <circle
          cx="149"
          cy="38"
          r="3.5"
          className={run.baseMerge ? "fill-muted-foreground" : "fill-info"}
        />
        {run.baseMerge && !blocked && <circle cx="236" cy="7" r="3.5" className="fill-success" />}
        {blocked && <path d="M232 3l8 8m0 -8l-8 8" className="stroke-error-foreground" />}
      </svg>
      <div className="flex items-baseline gap-2">
        <code className="min-w-0 break-all">{run.branch}</code>
        {!blocked && run.total !== undefined && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {`(${run.completed ?? 0}/${run.total})`}
          </span>
        )}
      </div>
      {blocked && run.conflict?.paths[0] && (
        <code className="mt-2 block text-xs wrap-anywhere text-error-foreground">
          {run.conflict.paths[0].split(/(?<=\/)/).map((part, index, parts) => (
            <span
              key={parts.slice(0, index + 1).join("")}
              className="inline-block max-w-full align-top"
            >
              {part}
            </span>
          ))}
        </code>
      )}
      {run.features && (
        <ul className="mt-5 max-h-44 space-y-1.5 overflow-y-auto text-xs">
          {run.features.map(({ name, status }) => {
            const current = name === run.branch;
            const active =
              current &&
              run.status === "preparing" &&
              (status === "merging" || status === "rebasing");
            const done = status === "cached" || status === "rebased" || status === "merged";
            return (
              <li key={name} className="flex items-baseline justify-between gap-2">
                <code className="min-w-0 wrap-anywhere">{name.replace(/^fork\//, "")}</code>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 text-muted-foreground",
                    current && "text-info",
                    current && (blocked || run.status === "failed") && "text-error-foreground",
                  )}
                >
                  {current && blocked
                    ? gt`Conflict`
                    : current && run.status === "failed"
                      ? gt`Failed`
                      : labels[status]}
                  {(active || done) && (
                    <span
                      aria-hidden="true"
                      className="grid size-3 place-items-center leading-none"
                    >
                      {active ? <BranchSpinner /> : "✓"}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function StagedForkUpdate({
  run,
  repoDir,
}: {
  run: StagedRun;
  repoDir: string | undefined;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const restart = useAtomCommand(serverEnvironment.restartForkUpdate);
  const canRestart = useAtomValue(
    serverEnvironment.restartForkUpdate.permissionAtom(environmentId),
  );
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn);
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const preparing = run.status === "preparing";
  const installing = run.status === "installing";
  const ready = run.status === "ready";
  const installError = ready ? run.error : undefined;
  const installReady = ready && !installError;
  const conflict = run.status === "conflict";
  const failed = run.status === "failed";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- interpolate between the launcher's timestamped progress events
  useEffect(() => {
    if (!preparing) return;
    const id = window.setInterval(() => setNow(Date.now() / 1000), 250);
    return () => window.clearInterval(id);
  }, [preparing]);
  const branch = run.stage === "rebase" || run.stage === "assemble";
  const index = stages.indexOf(run.stage);
  const elapsed = Math.max(
    0,
    now - (branch ? (run.branchStartedAt ?? run.stageStartedAt) : run.stageStartedAt),
  );
  const totalSeconds = Math.max(0, Math.floor(now - run.startedAt));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const estimatedStep = 0.95 * (1 - Math.exp(-elapsed / 5.2));
  const fraction =
    branch && run.total
      ? Math.min(1, ((run.completed ?? 0) + estimatedStep) / run.total)
      : estimatedStep;
  const overall = (index + fraction) / 5;
  const name = {
    fetch: gt`Fetch upstream`,
    rebase: run.baseMerge
      ? gt`Merging upstream`
      : run.features
        ? gt`Rebasing features`
        : gt`Rebase branches`,
    assemble: run.features ? gt`Assembling Beta` : gt`Assemble fork`,
    build: gt`Build app`,
    verify: gt`Verify and clean up`,
  }[run.stage];
  const upstream = run.conflict?.kind === "upstream";
  const title = installError
    ? gt`Installation failed`
    : conflict
      ? upstream
        ? run.features && run.stableCount !== undefined
          ? gt`Rebase conflict`
          : gt`Upstream conflict`
        : gt`Fork conflict`
      : failed
        ? run.stage === "verify"
          ? gt`Verification failed`
          : gt`Fork update failed`
        : branch
          ? name
          : gt`Fork update`;
  const description =
    installError ??
    (conflict
      ? upstream
        ? run.baseMerge
          ? gt`Upstream conflicts with fork/base.`
          : run.stableCount !== undefined
            ? gt`This feature could not replay on fork/base.`
            : gt`The feature commit could not replay on main.`
        : run.features
          ? gt`This feature conflicts with the Beta build.`
          : gt`The incoming branch could not merge into fork/live.`
      : failed
        ? run.stage === "verify"
          ? gt`The staged package did not pass verification. The installed app is unchanged.`
          : (run.error ?? gt`The installed app is unchanged.`)
        : {
            fetch: gt`Checking upstream for a new revision.`,
            rebase: run.baseMerge
              ? gt`Merge upstream into fork/base.`
              : run.stableCount !== undefined
                ? gt`Replay feature commits on fork/base.`
                : gt`Replay feature commits on the updated main.`,
            assemble: run.features
              ? gt`Merge active features into a temporary build.`
              : gt`Merge rebased branches into fork/live.`,
            build: gt`Compile and package the desktop app.`,
            verify: gt`Check the package and remove temporary build files.`,
          }[run.stage]);
  const label = installError
    ? gt`Review installation failure`
    : ready
      ? gt`Reload`
      : installing
        ? gt`Installing and relaunching`
        : conflict
          ? upstream
            ? gt`Review upstream conflict`
            : gt`Review fork conflict`
          : failed
            ? title
            : gt`Preparing update…`;
  const [syncError, setSyncError] = useState("");
  const action = async (kind: "retry" | "install" | "review" | "sync") => {
    if (!environmentId || pending.current) return false;
    setSyncError("");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (kind === "review") {
        const input = conflictReviewInput(environmentId, repoDir, run);
        const result = await startTurn({ environmentId, input });
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        await navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, input.threadId)),
        });
        setOpen(false);
      } else {
        const result = await restart({
          environmentId,
          input: { runId: run.runId, stagedAction: kind },
        });
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      }
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (kind === "sync" || (kind === "review" && run.upstreamConflict)) setSyncError(message);
      else {
        setError(message);
        setOpen(true);
      }
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const position = gt`Stage ${{ position: index + 1 }} of 5`;
  const track = (
    <div
      aria-label={position}
      role="progressbar"
      aria-valuenow={Math.round(overall * 100)}
      className={cn("flex h-0.75 gap-0.75", branch ? "absolute inset-x-0 bottom-0" : "my-2.5")}
    >
      {stages.map((stage, i) => (
        <div key={stage} className="flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-info transition-[width] duration-200 ease-linear motion-reduce:transition-none"
            style={{ width: `${i < index ? 100 : i === index ? fraction * 100 : 0}%` }}
          />
        </div>
      ))}
    </div>
  );
  const button = (
    <button
      type="button"
      data-slot="staged-fork-update-button"
      aria-label={label}
      aria-busy={installing || busy}
      disabled={installing || busy || (installReady && !canRestart)}
      onClick={installReady ? () => void action("install") : undefined}
      className={cn(
        "relative inline-flex size-7 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        installReady || installing
          ? "bg-info text-white"
          : conflict || failed || installError
            ? "bg-error/10 text-error-foreground"
            : "text-foreground",
      )}
    >
      {(preparing || installing) && (
        <svg
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          aria-hidden="true"
          className={cn(
            "absolute inset-0 size-7",
            installing && "animate-spin motion-reduce:animate-none",
          )}
        >
          <circle cx="14" cy="14" r="11" strokeOpacity=".28" />
          <circle
            cx="14"
            cy="14"
            r="11"
            pathLength="100"
            strokeLinecap="round"
            transform="rotate(-90 14 14)"
            strokeDasharray={`${installing ? 32 : 100 * overall} 100`}
          />
        </svg>
      )}
      {installReady || installing ? (
        <CloudDownloadIcon className="size-4" />
      ) : conflict || failed || installError ? (
        <CloudAlertIcon className="size-4" />
      ) : null}
    </button>
  );
  return (
    <>
      {run.status !== "installed" && (
        <Popover
          open={open && (!installReady || !!error) && !installing}
          onOpenChange={(next) => {
            if (next && (installReady || installing)) return;
            setOpen(next);
            setLog(false);
            setError("");
          }}
        >
          <SharedTooltipTrigger
            label={label}
            disabled={open && !installReady && !installing}
            align="end"
            render={<PopoverTrigger render={button} />}
          />
          <PopoverPopup
            side="top"
            align="end"
            sideOffset={12}
            width="md"
            padding="none"
            aria-label={gt`Fork update`}
          >
            <div className="relative p-4 text-sm">
              {log ? (
                <>
                  <strong>{gt`Update log`}</strong>
                  <pre className="my-2 max-h-64 overflow-auto text-xs whitespace-pre-wrap break-all">
                    {run.logTail || gt`Log output is unavailable.`}
                  </pre>
                  <code className="mb-2 block break-all text-xs text-muted-foreground">
                    {run.logPath}
                  </code>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setLog(false)}
                  >{gt`Back`}</Button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <strong>{title}</strong>
                    {preparing && (
                      <small className="tabular-nums text-muted-foreground">
                        {minutes > 0 ? gt`${{ minutes }}m ${{ seconds }}s` : gt`${{ seconds }}s`}
                      </small>
                    )}
                  </div>
                  <p className="mt-1 mb-2 text-muted-foreground">{description}</p>
                  {(branch || conflict) && <BranchDiagram run={run} />}
                  {preparing && !branch && (
                    <>
                      {track}
                      <div className="flex justify-between">
                        {name}
                        <small className="text-muted-foreground">{position}</small>
                      </div>
                    </>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    {!conflict && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setLog(true)}
                      >{gt`View log`}</Button>
                    )}
                    {installError && (
                      <Button
                        size="sm"
                        disabled={busy || !canRestart}
                        onClick={() => void action("install")}
                      >{gt`Retry installation`}</Button>
                    )}
                    {(conflict || failed) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !canRestart}
                        onClick={() => void action("retry")}
                      >{gt`Retry`}</Button>
                    )}
                    {conflict && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void action("review")}
                      >{gt`Review conflict`}</Button>
                    )}
                    {preparing && branch && (
                      <small className="ms-auto text-muted-foreground">{position}</small>
                    )}
                  </div>
                  {preparing && (run.upstreamConflict || run.history?.offline) && (
                    <div className="mt-3 border-t pt-3 text-xs text-warning-foreground">{gt`Upstream sync deferred`}</div>
                  )}
                  {preparing && branch && track}
                </>
              )}
              {error && (
                <p role="alert" className="mt-2 break-words text-error-foreground">
                  {error}
                </p>
              )}
            </div>
          </PopoverPopup>
        </Popover>
      )}
      {run.history && run.merges !== undefined && (
        <ForkSync
          run={run}
          data={{
            ...run.history,
            merges: run.merges,
            conflicts: run.upstreamConflict?.paths.length ?? 0,
          }}
          busy={busy}
          canRestart={canRestart}
          action={action}
          error={syncError}
        />
      )}
    </>
  );
}
