import type { DataBlock, DataGridValue } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Empty, Export, Source, toggle } from "./DataControls";

const palette = [
  "text-info-foreground",
  "text-success-foreground",
  "text-warning-foreground",
  "text-guest-foreground",
  "text-error-foreground",
  "text-muted-foreground",
];
function x(index: number, count: number) {
  return count === 1 ? 50 : (100 * index) / (count - 1);
}
function y(value: number, min: number, max: number) {
  return min === max ? 50 : 96 - 92 * ((value - min) / (max - min));
}
function Line({
  points,
  min,
  max,
  dashed = false,
}: {
  points: readonly (number | null)[];
  min: number;
  max: number;
  dashed?: boolean;
}) {
  const path = points
    .map((v, i) =>
      v === null
        ? ""
        : `${points[i - 1] == null ? "M" : "L"}${x(i, points.length)} ${y(v, min, max)}`,
    )
    .join(" ");
  return (
    <>
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dashed ? "5 4" : undefined}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
      {points.map((v, i) =>
        v !== null && points[i - 1] == null && points[i + 1] == null ? (
          <path
            key={x(i, points.length)}
            d={`M${x(i, points.length)} ${y(v, min, max)}h0`}
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null,
      )}
    </>
  );
}
function numeric(cell: string | undefined) {
  return cell?.trim() && Number.isFinite(Number(cell)) ? Number(cell) : null;
}
export function DataChart({
  block,
  rows,
  focused,
}: {
  block: Extract<DataBlock, { type: "chart" }>;
  rows: DataGridValue["rows"];
  focused: boolean;
}) {
  const gt = useGT();
  const [hidden, hide] = useState<readonly string[]>([]);
  const [from, start] = useState(0);
  const [to, end] = useState<number | null>(null);
  const [inspect, show] = useState<number | null>(null);
  if (!rows.length) return <Empty />;
  const last = Math.min(to ?? rows.length - 1, rows.length - 1);
  const first = Math.min(from, last);
  const range = rows.slice(first, last + 1);
  const label = (i: number) => rows[i]?.cells[block.labelColumn] || String(i + 1);
  const series = block.series
    .map((item, i) => ({
      ...item,
      color: palette[i % palette.length],
      dashed: i >= palette.length,
      points: range.map((row) => numeric(row.cells[item.column])),
    }))
    .filter((s) => !hidden.includes(s.id));
  const numbers = series.flatMap((s) => s.points.filter((v) => v !== null));
  const min = Math.min(...numbers),
    max = Math.max(...numbers);
  const cursor = inspect === null ? null : Math.min(range.length - 1, Math.max(0, inspect));
  const left = x(cursor ?? 0, range.length);
  const reading = series.map((s) => `${s.label}: ${s.points[cursor ?? 0] ?? "-"} ${s.unit ?? ""}`);
  return (
    <div className="space-y-2 text-xs tabular-nums">
      <div className="flex flex-wrap items-center gap-1">
        {block.series.map((item, i) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={!hidden.includes(item.id)}
            className="flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-md px-2 hover:bg-muted aria-[pressed=false]:text-muted-foreground aria-[pressed=false]:line-through pointer-coarse:min-h-11"
            onClick={() => {
              if (hidden.includes(item.id) || series.length > 1) hide(toggle(hidden, item.id));
            }}
          >
            <span
              className={`w-3 shrink-0 border-t-2 ${palette[i % palette.length]} ${i >= palette.length ? "border-dashed" : ""}`}
            />
            <span className="truncate">
              {item.label} {item.unit}
            </span>
          </button>
        ))}
        <div className="ml-auto">
          <Export
            title={block.title}
            disabled={!series.length}
            rows={() => [
              ["", ...series.map((s) => [s.label, s.unit].filter(Boolean).join(" "))],
              ...range.map((row, i) => [
                label(i + first),
                ...series.map((s) => row.cells[s.column] ?? ""),
              ]),
            ]}
          />
        </div>
      </div>
      {numbers.length ? (
        <div className="flex gap-3 px-2">
          <div className="flex max-w-20 flex-col justify-between pb-5 text-right text-muted-foreground">
            <span className="truncate">{max}</span>
            {min !== max && <span className="truncate">{min}</span>}
          </div>
          <div className="min-w-0 flex-1">
            <div
              className={`relative has-focus-visible:ring-1 has-focus-visible:ring-inset has-focus-visible:ring-ring ${focused ? "h-[42vh]" : "h-44"}`}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse") {
                  const rect = e.currentTarget.getBoundingClientRect();
                  show(Math.round(((e.clientX - rect.left) / rect.width) * (range.length - 1)));
                }
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-within"))
                  show(null);
              }}
            >
              <svg
                className="size-full overflow-visible"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {[4, 50, 96].map((n) => (
                  <line
                    key={n}
                    x1="0"
                    x2="100"
                    y1={n}
                    y2={n}
                    stroke="currentColor"
                    className="text-border"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {series.map((s) => (
                  <g key={s.id} className={s.color}>
                    <Line points={s.points} min={min} max={max} dashed={s.dashed} />
                  </g>
                ))}
                {cursor !== null && (
                  <line
                    x1={left}
                    x2={left}
                    y1="0"
                    y2="100"
                    stroke="currentColor"
                    opacity="0.4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              <input
                type="range"
                min={0}
                max={range.length - 1}
                value={cursor ?? 0}
                aria-label={gt`Inspect chart`}
                aria-valuetext={[label(first + (cursor ?? 0)), ...reading].join(", ")}
                onChange={(e) => show(e.currentTarget.valueAsNumber)}
                onFocus={() => show(cursor ?? 0)}
                onBlur={() => show(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    e.currentTarget.blur();
                  }
                }}
                className="absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
              />
              {cursor !== null && (
                <div
                  className="pointer-events-none absolute top-0 z-10 max-w-full rounded-md border bg-popover px-1.5 py-0.75 text-2xs leading-4 shadow-md"
                  style={left > 50 ? { right: `${100 - left}%` } : { left: `${left}%` }}
                >
                  <strong className="block truncate">{label(first + cursor)}</strong>
                  {series.map((s, i) => (
                    <div key={s.id} className={`truncate ${s.color}`}>
                      {reading[i]}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex h-5 justify-between gap-2 text-muted-foreground">
              <span className="truncate">{label(first)}</span>
              {first !== last && <span className="truncate">{label(last)}</span>}
            </div>
          </div>
        </div>
      ) : (
        <p role="status">
          <T>No numeric values in this range.</T>
        </p>
      )}
      {rows.length > 1 && (
        <div className="flex items-center gap-3 px-1">
          <input
            className="h-7 min-w-0 flex-1 accent-foreground"
            aria-label={gt`Range start`}
            aria-valuetext={label(first)}
            type="range"
            min="0"
            max={rows.length - 1}
            value={first}
            onChange={(e) => start(Math.min(last, e.currentTarget.valueAsNumber))}
          />
          <input
            className="h-7 min-w-0 flex-1 accent-foreground"
            aria-label={gt`Range end`}
            aria-valuetext={label(last)}
            type="range"
            min="0"
            max={rows.length - 1}
            value={last}
            onChange={(e) => end(Math.max(first, e.currentTarget.valueAsNumber))}
          />
          <Button
            size="compact"
            variant="ghost-muted"
            disabled={!first && last === rows.length - 1}
            onClick={() => {
              start(0);
              end(null);
            }}
          >
            <T>Full range</T>
          </Button>
        </div>
      )}
    </div>
  );
}

export function Metrics({ block }: { block: Extract<DataBlock, { type: "metrics" }> }) {
  if (!block.items.length) return <Empty />;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-start gap-2 tabular-nums">
      {block.items.map((item) => {
        const points = item.history.map((point) => point.value);
        const delta = item.baseline === undefined ? null : item.value - item.baseline;
        return (
          <details
            key={item.id}
            className="min-w-0 rounded-xl border border-border/70 px-3 py-2 text-xs wrap-anywhere"
          >
            <summary className="cursor-pointer text-muted-foreground">
              {item.label}
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-2xl font-medium tracking-tight text-foreground">
                  {item.value} <span className="text-sm">{item.unit}</span>
                </span>
                {points.length > 0 && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="h-8 w-20 shrink-0 overflow-visible text-info-foreground"
                  >
                    <Line points={points} min={Math.min(...points)} max={Math.max(...points)} />
                  </svg>
                )}
              </div>
              {delta !== null && (
                <span>
                  {delta > 0 ? "+" : ""}
                  {Number(delta.toPrecision(6))} {item.unit} <T>vs.</T>{" "}
                  {item.baselineLabel ?? <T>Baseline</T>} ({item.baseline} {item.unit})
                </span>
              )}
            </summary>
            <dl className="mt-2 max-h-48 divide-y overflow-auto">
              {item.history.map((point, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- History is immutable and labels can repeat.
                <div className="flex justify-between gap-2 py-1" key={i}>
                  <dt>{point.label}</dt>
                  <dd>
                    {point.value} {item.unit}
                  </dd>
                </div>
              ))}
            </dl>
            {item.source && <Source url={item.source} />}
            {!item.history.length && !item.source && <T>No supporting data</T>}
          </details>
        );
      })}
    </div>
  );
}
