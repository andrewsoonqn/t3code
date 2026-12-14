import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { CheckIcon, TriangleAlertIcon, Clock3Icon } from "lucide-react";
import { useState, useId } from "react";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import type { ForkUpdaterStaged } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
type Input = NonNullable<ForkUpdaterStaged["history"]> & { merges: number; conflicts: number };
const blue = "#78afff",
  mint = "#40d5ac",
  amber = "#f6bb60",
  neutral = "#b6bac1";
function RefChip({
  name,
  node,
  above,
}: {
  name: string;
  node: { x: number; y: number };
  above: boolean;
}) {
  const w = name.length * 7 + 16;
  const side = name === "Local" && node.x < 110;
  const x = side ? node.x + 13 : Math.max(1, Math.min(node.x - w / 2, 285 - w));
  const y = side ? node.y - 10.5 : above ? node.y - 34 : node.y + 13;
  const t = node.x - x;
  const fill = name === "Local" ? "#51142d" : above ? "#152e50" : "#10372f";
  const stroke = name === "Local" ? "#b9386c" : above ? "#315c92" : "#23644f";
  return (
    <g data-chip={name} transform={`translate(${x} ${y})`}>
      <path
        transform={above ? undefined : "translate(0 21) scale(1 -1)"}
        fill={fill}
        stroke={stroke}
        strokeLinejoin="round"
        d={
          side
            ? "M5 0H46q5 0 5 5v11q0 5 -5 5H5q-5 0 -5 -5v-1l-5 -4.5 5 -4.5V5q0 -5 5 -5Z"
            : `M5 0H${w - 5}q5 0 5 5v11q0 5 -5 5H${t + 5}l-5 5 -5 -5H5q-5 0 -5 -5V5Q0 0 5 0Z`
        }
      />
      <text
        x={w / 2}
        y="14.5"
        textAnchor="middle"
        fontWeight="500"
        fill={name === "Local" ? "#ffb3ce" : above ? "#a4ceff" : "#84eaca"}
      >
        {name}
      </text>
    </g>
  );
}
function HistoryGraph({ data }: { data: Input }) {
  const gt = useGT();
  const id = useId();
  const { ahead, behind } = data;
  const origin = { x: 34, y: 35, color: blue };
  const nodes = [origin],
    edges: { d: string; color: string; dashed: boolean }[] = [],
    dots: (typeof origin)[] = [];
  function connect(a: typeof origin, b: typeof origin, color: string, dashed = false) {
    const m = a === origin && b.y !== origin.y ? Math.min(103, (a.x + b.x) / 2) : (a.x + b.x) / 2;
    edges.push({
      d: "M" + a.x + " " + a.y + " C" + m + " " + a.y + " " + m + " " + b.y + " " + b.x + " " + b.y,
      color,
      dashed,
    });
  }
  function lane(
    start: typeof origin,
    count: number,
    x: number,
    y: number,
    color: string,
    span: number,
    capacity = 3,
  ) {
    if (!count) return start;
    const length = count > capacity ? capacity : count;
    const end = { x, y, color };
    const first = { x: x - ((length - 1) * span) / (capacity - 1), y, color };
    if (start === origin && y !== origin.y && !ahead) {
      edges.push({ d: `M34 35 C114 35 76 82 ${first.x} 82`, color, dashed: false });
    } else connect(start, first, color);
    if (length > 1) connect(first, end, color);
    for (let j = 0; j < length; j++) {
      const cx = x - (j * span) / (capacity - 1);
      if (count > capacity && j === Math.floor(capacity / 2)) dots.push({ x: cx, y, color });
      else nodes.push({ x: cx, y, color });
    }
    return end;
  }
  const { merges } = data;
  const main = lane(origin, behind, 217, 35, blue, 84),
    base = lane(origin, ahead, 93, 82, mint, 42);

  const local = lane(base, merges, behind ? 221 : 254, 82, "#ff5796", behind ? 96 : 126, 5);
  const countLabel = merges === 1 ? gt`1 merge` : gt`${{ merges }} merges`;
  const merge = { x: 275, y: 82, color: neutral };
  if (behind && (merges || ahead)) {
    connect(main, merge, blue, true);
    connect(merges ? local : { ...local, x: local.x + 70 }, merge, neutral, true);
    if (!data.conflicts) nodes.push(merge);
  }
  return (
    <svg
      className="my-3 w-full"
      role="img"
      aria-label={gt`fork/base: ${{ ahead }} ahead, ${{ behind }} behind upstream/main. Local: ${{ merges }} merges.`}
      viewBox="0 0 286 117"
      fill="none"
      fontSize="11.5"
      fontFamily="var(--font-mono)"
    >
      <defs>
        <mask id={id}>
          <rect width="286" height="117" fill="var(--color-white)" />
          {nodes.map((p) => (
            <circle key={p.x + ":" + p.y} cx={p.x} cy={p.y} r="4" fill="var(--color-black)" />
          ))}
          {!merges && !ahead && (
            <rect x="40" y="22" width="61" height="26" fill="var(--color-black)" />
          )}
          {dots.map(({ x, y }) => (
            <rect
              key={x + ":" + y}
              x={x - 10}
              y={y - 6}
              width="20"
              height="12"
              fill="var(--color-black)"
            />
          ))}
          {data.conflicts > 0 && (
            <circle cx={merge.x} cy={merge.y} r="8" fill="var(--color-black)" />
          )}
        </mask>
      </defs>
      <g mask={"url(#" + id + ")"} strokeWidth="1.8" strokeLinecap="round">
        {edges.map((e) => (
          <path key={e.d} d={e.d} stroke={e.color} strokeDasharray={e.dashed ? "3 4" : undefined} />
        ))}
      </g>
      {nodes.map((p) => (
        <circle
          key={p.x + ":" + p.y}
          cx={p.x}
          cy={p.y}
          r="3.6"
          stroke={p.color}
          strokeWidth="1.8"
        />
      ))}
      {dots.map(({ x, y, color }) => (
        <g key={x + ":" + y}>
          {[-5, 0, 5].map((dx) => (
            <circle key={dx} cx={x + dx} cy={y} r="1.25" fill={color} />
          ))}
        </g>
      ))}
      {data.conflicts > 0 && (
        <path d="M271 78l8 8m0 -8l-8 8" stroke={amber} strokeWidth="2" strokeLinecap="round" />
      )}
      <RefChip name="upstream/main" node={main} above />
      <RefChip name="fork/base" node={base} above={false} />
      <RefChip name="Local" node={local} above={false} />
      {merges > 0 && (
        <text x={behind ? 173 : 191} y="71" fill="var(--muted-foreground)" textAnchor="middle">
          {countLabel}
        </text>
      )}
      {behind > 0 && (
        <text x="175" y="51" fill="var(--muted-foreground)" textAnchor="middle">
          {behind === 1 ? gt`+1 commit` : gt`+${{ behind }} commits`}
        </text>
      )}
    </svg>
  );
}
export function ForkSync({
  data,
  run,
  busy,
  canRestart,
  action,
  error,
}: {
  data: Input;
  run: ForkUpdaterStaged;
  busy: boolean;
  canRestart: boolean;
  action: (kind: "sync" | "review") => Promise<boolean>;
  error: string;
}) {
  const gt = useGT();
  const { conflicts, offline, behind } = data;
  const building = run.status === "preparing" || run.status === "installing";
  const blocked = run.status === "conflict" || run.status === "failed";
  const [muted, setMuted] = useState(false),
    [open, setOpen] = useState(false);
  const warning = conflicts > 0 || offline;
  const rows = [
    {
      title: gt`Local build`,
      label: blocked
        ? gt`Blocked`
        : run.status === "installed"
          ? gt`Installed`
          : run.status === "installing"
            ? gt`Installing`
            : building
              ? gt`Building`
              : gt`Ready`,
      icon: blocked ? TriangleAlertIcon : building ? Clock3Icon : CheckIcon,
      color: blocked ? amber : building ? blue : mint,
    },
    {
      title: gt`Upstream`,
      label: conflicts
        ? conflicts === 1
          ? gt`1 conflict`
          : gt`${{ conflicts }} conflicts`
        : offline
          ? gt`Offline`
          : behind
            ? gt`Pending`
            : gt`Synced`,
      icon: warning ? TriangleAlertIcon : behind ? Clock3Icon : CheckIcon,
      color: warning ? amber : behind ? blue : mint,
    },
  ];
  const label = gt`Upstream sync`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        label={label}
        disabled={open}
        align="end"
        render={
          <PopoverTrigger
            aria-label={label}
            render={
              <button
                type="button"
                className={
                  "relative inline-flex size-7 items-center justify-center rounded-full " +
                  (muted || !warning
                    ? "bg-sidebar-provider-update text-sidebar-provider-update-foreground"
                    : "bg-warning/15 text-warning-foreground")
                }
              />
            }
          >
            <PullRequestGlyph.merged className="size-4" />
          </PopoverTrigger>
        }
      />
      <PopoverPopup
        width="md"
        padding="none"
        align="end"
        side="top"
        sideOffset={12}
        aria-label={gt`Fork update`}
      >
        <div className="p-4 text-sm">
          <strong>{gt`Fork update`}</strong>
          <HistoryGraph data={data} />
          <div className="grid grid-cols-2 gap-2">
            {rows.map(({ title, label, icon: Icon, color }) => (
              <div key={title} className="rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                <div className="mb-1 text-xs text-muted-foreground">{title}</div>
                <div className="flex items-center gap-1.5 font-medium" style={{ color }}>
                  <Icon className="size-3.5" />
                  {label}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2">
            {conflicts > 0 && (
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await action("review")) setOpen(false);
                }}
              >{gt`Review`}</Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !canRestart || building || blocked}
              onClick={() => void action("sync")}
            >{gt`Sync now`}</Button>
            {warning && (
              <div className="ms-auto">
                <Button
                  size="sm"
                  variant="ghost-muted"
                  onClick={() => {
                    setMuted(!muted);
                    setOpen(muted);
                  }}
                >
                  {muted ? gt`Unmute` : gt`Dismiss`}
                </Button>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-error-foreground">
              {error}
            </p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
