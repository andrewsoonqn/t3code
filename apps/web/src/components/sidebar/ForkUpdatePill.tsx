import { useAtom, useAtomValue } from "@effect/atom-react";
import type { ForkUpdaterState } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useGT, useMessages } from "gt-react";
import {
  CheckIcon,
  TriangleAlertIcon,
  CloudAlertIcon,
  CloudDownloadIcon,
  TerminalIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useSyncExternalStore, useRef, useState } from "react";

import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import type { getProviderUpdateRunToastView } from "../ProviderUpdateLaunchNotification.logic";
import { Button } from "../ui/button";
import {
  RUN_STATUS_LABELS,
  formatUpdateElapsed,
  UPDATE_SLOW_AFTER_MS,
} from "./updateEverything.logic";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { StagedForkUpdate } from "./StagedForkUpdate";
import { ForkUpdateMenu } from "./ForkUpdateMenu";
import {
  buildForkUpdateMenu,
  FORK_REBUILD_ROW_ID,
  FORK_UPSTREAM_ROW_ID,
  initialSelection,
  toggle,
  tooltipLabel as forkTooltipLabel,
} from "./forkUpdateMenu.logic";
import { useUpdateEverything } from "./useUpdateEverything";

// The sidebar can remount while the selected updates are still running.
const selectedRunAtom = Atom.make<{
  readonly controller: AbortController;
  readonly targets: ReadonlyArray<
    Omit<ReturnType<typeof useUpdateEverything>["activeProviderTargets"][number], "startedAt">
  >;
  readonly startedAt: number | null;
  readonly rebuildSelected: boolean;
  readonly tooltip: string;
} | null>(null).pipe(Atom.keepAlive);

const providerResultAtom = Atom.make<ReturnType<typeof getProviderUpdateRunToastView>>(null).pipe(
  Atom.keepAlive,
);

function useSlowMinutes(startedAt: number | null) {
  const snapshot = () => (startedAt === null ? 0 : Math.floor((Date.now() - startedAt) / 60_000));
  const minutes = useSyncExternalStore((notify) => {
    if (startedAt === null) return () => {};
    let timer: number;
    const schedule = () => {
      const next = Math.max(UPDATE_SLOW_AFTER_MS, (snapshot() + 1) * 60_000);
      timer = window.setTimeout(
        () => {
          notify();
          schedule();
        },
        startedAt + next - Date.now(),
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, snapshot);
  return minutes * 60_000 >= UPDATE_SLOW_AFTER_MS ? minutes : null;
}

const RING_RADIUS = 12.25;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function useForkUpdaterState(): ForkUpdaterState | null {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId !== null ? serverEnvironment.forkUpdaterLive({ environmentId, input: {} }) : null,
  );
  return query.data ?? null;
}

export function ForkUpdatePill({ state }: { readonly state: ForkUpdaterState }) {
  return (
    <li className="ms-auto flex shrink-0 items-center gap-1 empty:hidden">
      <LegacyForkUpdatePill
        state={state.staged ? { ...state, phase: "idle", progress: null, error: null } : state}
      />
      {state.staged && (state.staged.status !== "installed" || state.staged.history) && (
        <StagedForkUpdate key={state.staged.runId} run={state.staged} repoDir={state.repoDir} />
      )}
    </li>
  );
}

function LegacyForkUpdatePill({ state }: { readonly state: ForkUpdaterState }) {
  const gt = useGT();
  const messages = useMessages();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const restartForkUpdate = useAtomCommand(serverEnvironment.restartForkUpdate, {
    label: "fork update restart",
  });
  const cancelForkUpdate = useAtomCommand(serverEnvironment.cancelForkUpdate);
  const canCancelFork = useAtomValue(
    serverEnvironment.cancelForkUpdate.permissionAtom(environmentId),
  );
  const cancelProvider = useAtomCommand(serverEnvironment.updateProvider);
  const [selectedRun, setSelectedRun] = useAtom(selectedRunAtom);
  const [result, setResult] = useAtom(providerResultAtom);
  const canRestart = useAtomValue(
    serverEnvironment.restartForkUpdate.permissionAtom(environmentId),
  );

  // The app itself updates through the fork rebuild, never an upstream download, so no local version.
  const everything = useUpdateEverything(null);
  const [open, setOpen] = useState(false);
  const [alignOffset, setAlignOffset] = useState(0);
  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set());
  const triggerRef = useRef<HTMLButtonElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps popover alignment in step with the trigger's DOM position while the sidebar resizes
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const update = () => {
      setAlignOffset(8 - trigger.getBoundingClientRect().left);
    };
    update();
    return observeResize(trigger, update);
  }, [open]);

  const isRebuilding = state.phase === "rebuilding";
  const busy = isRebuilding || selectedRun !== null || everything.activeProviderTargets.length > 0;
  const auxiliaryUpdate = state.phase === "idle";
  const startedAt = everything.activeProviderTargets.reduce<number | null>((oldest, target) => {
    const time = target.startedAt ? Date.parse(target.startedAt) : NaN;
    return Number.isFinite(time) && (oldest === null || time < oldest) ? time : oldest;
  }, selectedRun?.startedAt ?? null);
  const slowMinutes = useSlowMinutes(auxiliaryUpdate ? startedAt : null);
  const elapsed = slowMinutes === null ? null : formatUpdateElapsed(slowMinutes * 60_000, messages);
  const notice = auxiliaryUpdate && !busy ? result : null;
  const failed = notice?.type === "error";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- expire success only after the badge is visible
  useEffect(() => {
    if (notice?.type !== "success") return;
    const timeout = window.setTimeout(() => setResult(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [notice, setResult]);
  const cancelRunId = isRebuilding ? state.progress?.cancellableRunId : null;
  const cancelTargets = (selectedRun?.targets ?? everything.activeProviderTargets).filter(
    (target) =>
      everything.machines.some(
        (machine) =>
          machine.environmentId === target.environmentId &&
          machine.serverConfig?.environment.capabilities.providerUpdateCancellation === true,
      ),
  );
  const canCancel =
    selectedRun?.rebuildSelected ||
    cancelTargets.length > 0 ||
    Boolean(cancelRunId && canCancelFork);
  const isError = state.phase === "error";
  const forkReady = state.phase === "ready";
  const stageLabels = {
    merge: gt`Merging branches`,
    build: gt`Building`,
    prepare: gt`Preparing app`,
    package: gt`Packaging`,
    install: gt`Installing`,
    relaunch: gt`Relaunching`,
  } as const;
  const progressLabel = state.progress
    ? gt`${{ stage: stageLabels[state.progress.stage] }}, step ${{
        index: state.progress.stageIndex + 1,
      }} of ${{ count: state.progress.stageCount }}`
    : null;

  const menu = buildForkUpdateMenu(
    {
      fork: state,
      machines: everything.machines.map((machine) => ({
        environmentId: machine.environmentId,
        label: machine.label,
        hostedByThisApp: machine.hostedByThisApp,
        serverVersion: machine.serverConfig?.environment.serverVersion ?? null,
      })),
      localEnvironmentId: environmentId,
      servers: everything.servers,
      providerMachines: everything.providerMachines,
    },
    messages,
  );
  const rows = menu.flatMap((machine) => [...machine.t3Rows, ...machine.providerRows]);
  const providerCount = rows.filter((row) => row.kind === "provider").length;
  const serverCount = rows.filter((row) => row.kind === "server").length;

  const tooltipLabel = isRebuilding
    ? (progressLabel ?? gt`Rebuilding fork...`)
    : isError
      ? (state.error ?? gt`Fork update failed`)
      : (selectedRun?.tooltip ??
        forkTooltipLabel(
          {
            fork: state,
            providerCount,
            serverCount,
            otherSummary: everything.summary,
          },
          messages,
        ));

  // Nothing to act on when the fork and every provider and server are up to date.
  if (!notice && !busy && state.phase === "idle" && menu.length === 0) return null;

  const rebuildFork = (fetchUpstream = false) => {
    if (environmentId === null || !canRestart) return;
    void restartForkUpdate({ environmentId, input: { fetchUpstream } });
  };

  const handleClick = () => {
    if (busy) {
      selectedRun?.controller.abort();
      for (const { environmentId, driver, instanceId } of cancelTargets) {
        void cancelProvider({
          environmentId,
          input: { provider: driver, instanceId, cancel: true },
        });
      }
      if (cancelRunId && canCancelFork && environmentId !== null) {
        void cancelForkUpdate({ environmentId, input: { runId: cancelRunId } });
      }
      return;
    }
    // A failed rebuild retries straight away; anything else opens the update menu.
    if (isError) {
      rebuildFork();
    }
  };

  const handleOpenChange = (nextOpen: boolean, details: { cancel: () => void }) => {
    if (nextOpen && (busy || isError || (!failed && menu.length === 0))) {
      details.cancel();
      return;
    }
    if (nextOpen) {
      const triggerLeft = triggerRef.current?.getBoundingClientRect().left;
      if (triggerLeft !== undefined) setAlignOffset(8 - triggerLeft);
      setSelection(initialSelection(menu));
    }
    setOpen(nextOpen);
  };

  const runSelectedUpdates = async () => {
    const selectedRows = rows.filter((row) => selection.has(row.id));
    const include = {
      provider: (rowEnvironmentId: typeof environmentId, instanceId: string) =>
        rowEnvironmentId !== null && selection.has(`provider:${rowEnvironmentId}:${instanceId}`),
      server: (rowEnvironmentId: typeof environmentId) =>
        rowEnvironmentId !== null && selection.has(`server:${rowEnvironmentId}`),
    };
    const hasProviderOrServerUpdates = selectedRows.some(
      (row) => row.kind === "provider" || row.kind === "server",
    );
    const rebuildSelected = selection.has(FORK_REBUILD_ROW_ID);
    const fetchUpstream = selection.has(FORK_UPSTREAM_ROW_ID);
    setOpen(false);
    if (hasProviderOrServerUpdates) {
      const controller = new AbortController();
      const targets = everything.providerMachines.flatMap(({ environmentId, candidates }) =>
        candidates
          .filter(({ instanceId }) => include.provider(environmentId, instanceId))
          .map(({ driver, instanceId }) => ({ environmentId, driver, instanceId })),
      );
      if (targets.length) setResult(null);
      setSelectedRun({
        controller,
        targets,
        startedAt: targets.length ? Date.now() : null,
        rebuildSelected,
        tooltip: tooltipLabel,
      });
      try {
        if (
          !(await everything.run({
            include,
            signal: controller.signal,
            onProviderResult: (view) => {
              if (!targets.length) return;
              setResult(view);
              setSelectedRun((run) => run && { ...run, startedAt: null });
            },
          })) ||
          controller.signal.aborted
        )
          return;
      } finally {
        setSelectedRun(null);
      }
    }
    if (rebuildSelected) rebuildFork(fetchUpstream);
  };

  const actionLabel =
    busy && !isRebuilding && canCancel
      ? gt`Cancel pending updates. Running installers will finish.`
      : tooltipLabel;
  const slowLabel = elapsed && `${messages(RUN_STATUS_LABELS.providers)} (${elapsed})`;
  const hover = notice ? (
    <div className="max-w-60 wrap-anywhere">
      <div className="font-medium">{notice.title}</div>
      <div className="line-clamp-3 whitespace-pre-line opacity-80">{notice.description}</div>
    </div>
  ) : slowLabel ? (
    <div className="max-w-52">
      <div className="first-letter:uppercase">{slowLabel}</div>
      {canCancel && <div className="opacity-80">{actionLabel}</div>}
    </div>
  ) : (
    tooltipLabel
  );
  const updateButton = (
    <button
      type="button"
      data-slot="fork-update-button"
      data-fork-phase={state.phase}
      aria-label={
        notice?.title ??
        (slowLabel ? (canCancel ? `${slowLabel}. ${actionLabel}` : slowLabel) : actionLabel)
      }
      aria-busy={busy}
      disabled={busy ? !canCancel : (forkReady || isError) && !canRestart}
      onClick={handleClick}
      ref={triggerRef}
      className={cn(
        "relative inline-flex size-7 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-64",
        failed
          ? "bg-error/15 text-error-foreground hover:bg-error/25"
          : notice
            ? "bg-success/15 text-success-foreground"
            : elapsed
              ? "bg-warning/15 text-warning enabled:cursor-pointer enabled:hover:bg-warning/25"
              : auxiliaryUpdate
                ? "bg-sidebar-provider-update text-sidebar-provider-update-foreground enabled:cursor-pointer enabled:hover:brightness-125"
                : isError
                  ? "bg-error/10 text-error-foreground hover:bg-error/16"
                  : busy
                    ? "bg-info text-white enabled:cursor-pointer"
                    : "bg-info text-white shadow-sm hover:bg-info/90",
      )}
    >
      {busy ? (
        <svg
          className={cn(
            "pointer-events-none absolute inset-y-0 start-0 my-auto size-7",
            !(isRebuilding && state.progress) && "animate-spin motion-reduce:animate-none",
          )}
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          aria-hidden="true"
        >
          <circle cx="14" cy="14" r={RING_RADIUS} strokeOpacity="0.28" />
          <circle
            cx="14"
            cy="14"
            r={RING_RADIUS}
            strokeLinecap="round"
            className={
              isRebuilding && state.progress
                ? "transition-[stroke-dasharray] ease-linear motion-reduce:transition-none"
                : undefined
            }
            style={isRebuilding && state.progress ? { transitionDuration: "5000ms" } : undefined}
            strokeDasharray={
              isRebuilding && state.progress
                ? `${state.progress.fraction * RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`
                : `${RING_CIRCUMFERENCE / 3} ${RING_CIRCUMFERENCE}`
            }
            transform={isRebuilding && state.progress ? "rotate(-90 14 14)" : undefined}
          />
        </svg>
      ) : null}
      {failed ? (
        <TriangleAlertIcon className="size-4" />
      ) : notice ? (
        <CheckIcon className="size-4" strokeWidth={2.6} />
      ) : auxiliaryUpdate ? (
        <TerminalIcon strokeWidth={2.2} className={cn("size-4", busy && "scale-85 opacity-90")} />
      ) : isError ? (
        <CloudAlertIcon className="size-4" />
      ) : (
        <CloudDownloadIcon className={cn("size-4", busy && "scale-85 opacity-90")} />
      )}
    </button>
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <SharedTooltipTrigger
        label={hover}
        align="end"
        disabled={open}
        render={<PopoverTrigger render={updateButton} />}
      />
      <PopoverPopup
        width="md"
        side="top"
        align="start"
        alignOffset={alignOffset}
        sideOffset={12}
        padding="none"
        initialFocus={false}
        aria-label={gt`Update`}
      >
        {failed && (
          <div className="w-80 p-3 text-sm">
            <div className="font-medium text-error-foreground">{notice.title}</div>
            <div className="my-2 max-h-40 overflow-auto whitespace-pre-line wrap-anywhere text-muted-foreground">
              {notice.description}
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false);
                setResult(null);
              }}
            >{gt`Dismiss`}</Button>
          </div>
        )}
        {menu.length > 0 && (
          <ForkUpdateMenu
            machines={menu}
            selection={selection}
            onToggle={(id) => setSelection((current) => toggle(current, id))}
            onCancel={() => setOpen(false)}
            onUpdate={() => void runSelectedUpdates()}
          />
        )}
      </PopoverPopup>
    </Popover>
  );
}
