import type { DataBlock, DataGridValue } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ArrowUpIcon, ArrowDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Empty, Export, Filter, toggle } from "./DataControls";
import { pasteCells } from "./data.logic";

type Props = {
  block: Extract<DataBlock, { type: "grid" }>;
  value: DataGridValue;
  onChange: (value: DataGridValue) => void;
  focused: boolean;
  readOnly: boolean;
};
export function DataGrid({ block, value, onChange, focused, readOnly }: Props) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: number; direction: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<{
    original: string;
    row: string;
    column: number;
    order: readonly string[];
  } | null>(null);
  const byId = new Map(value.rows.map((row) => [row.id, row]));
  const filtered = value.rows.filter((row) =>
    row.cells.some((cell) => cell.toLowerCase().includes(query.toLowerCase())),
  );
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const ordered = sort
    ? filtered.toSorted(
        (a, b) => sort.direction * collator.compare(a.cells[sort.column]!, b.cells[sort.column]!),
      )
    : filtered;
  const visible = editing ? editing.order.flatMap((id) => byId.get(id) ?? []) : ordered;
  const selected = new Set(value.selected);
  const checked = visible.filter((row) => selected.has(row.id));
  const pageSize = Math.min(50, Math.ceil(600 / block.columns.length));
  const current = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
  const offset = current * pageSize;
  const all = checked.length === visible.length;
  function update(id: string, column: number, text: string) {
    const rows = value.rows.map((row) =>
      row.id === id ? { ...row, cells: row.cells.with(column, text) } : row,
    );
    setFailed(false);
    onChange({ ...value, rows });
  }
  return (
    <div className="space-y-2 text-sm leading-5 tabular-nums">
      <div className="flex flex-wrap items-center gap-2">
        <Filter
          query={query}
          change={(q) => {
            setQuery(q);
            setPage(0);
          }}
        />
        {selected.size > 0 && (
          <span className="text-xs text-muted-foreground">{gt`${{ count: selected.size }} selected`}</span>
        )}
        <Export
          title={block.title}
          disabled={!visible.length || (!!selected.size && !checked.length)}
          rows={() => [
            block.columns,
            ...(selected.size ? checked : visible).map((row) => row.cells),
          ]}
        />
      </div>
      {failed && (
        <p role="alert" className="text-destructive">
          <T>Paste exceeds the grid or cell limit. Nothing was changed.</T>
        </p>
      )}
      <div
        className={`overflow-auto rounded-lg border border-border/70 ${focused ? "max-h-[65vh]" : "max-h-80"}`}
      >
        <table
          aria-label={block.title}
          className="w-full border-separate border-spacing-0 text-left"
        >
          <thead className="sticky top-0 z-10 bg-popover text-xs text-muted-foreground">
            <tr>
              <th className="px-2">
                <Checkbox
                  aria-label={gt`Select filtered rows`}
                  checked={all && visible.length > 0}
                  indeterminate={!all && checked.length > 0}
                  disabled={readOnly || !visible.length}
                  onCheckedChange={() => {
                    const next = new Set(selected);
                    for (const row of visible) {
                      if (all) next.delete(row.id);
                      else next.add(row.id);
                    }
                    onChange({ ...value, selected: [...next] });
                  }}
                />
              </th>
              {block.columns.map((name, i) => (
                <th
                  // oxlint-disable-next-line react/no-array-index-key -- The grid schema identifies columns by position, not label.
                  key={i}
                  aria-sort={
                    sort?.column !== i ? "none" : sort.direction === 1 ? "ascending" : "descending"
                  }
                >
                  <button
                    type="button"
                    className="flex min-h-8 w-full cursor-pointer items-center justify-between gap-1 px-2 text-left font-medium wrap-anywhere hover:bg-muted pointer-coarse:min-h-11"
                    onClick={() => {
                      setSort(
                        sort?.column !== i
                          ? { column: i, direction: 1 }
                          : sort.direction === 1
                            ? { column: i, direction: -1 }
                            : null,
                      );
                      setPage(0);
                    }}
                  >
                    {name}
                    {sort?.column === i &&
                      (sort.direction === 1 ? (
                        <ArrowUpIcon className="size-3" />
                      ) : (
                        <ArrowDownIcon className="size-3" />
                      ))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice(offset, offset + pageSize).map((row, r) => (
              <tr key={row.id} className={selected.has(row.id) ? "bg-accent" : "hover:bg-muted/40"}>
                <td className="w-9 border-t px-2">
                  <Checkbox
                    aria-label={gt`Select row ${{ number: r + offset + 1 }}`}
                    checked={selected.has(row.id)}
                    disabled={readOnly}
                    onCheckedChange={() =>
                      onChange({ ...value, selected: toggle(value.selected, row.id) })
                    }
                  />
                </td>
                {row.cells.map((cell, c) => (
                  // oxlint-disable-next-line react/no-array-index-key -- Cell identity is a fixed column within a keyed row.
                  <td key={c} className="min-w-28 border-t border-l p-0">
                    <input
                      className="block h-8 w-full bg-transparent px-2 text-ellipsis outline-none focus:bg-background focus:ring-1 focus:ring-ring focus:ring-inset pointer-coarse:h-11"
                      aria-label={gt`${{ column: block.columns[c]! }}, row ${{ number: r + offset + 1 }}`}
                      value={cell}
                      readOnly={readOnly}
                      maxLength={4096}
                      onFocus={() =>
                        setEditing({
                          row: row.id,
                          column: c,
                          original: cell,
                          order: ordered.map((item) => item.id),
                        })
                      }
                      onBlur={() => setEditing(null)}
                      onChange={(e) => update(row.id, c, e.currentTarget.value)}
                      onPaste={(e) => {
                        if (readOnly) return;
                        const text = e.clipboardData.getData("text/plain");
                        if (!/[\t\r\n]/.test(text) && text.length <= 4096) return;
                        e.preventDefault();
                        const rows = pasteCells(value.rows, visible, offset + r, c, text);
                        setFailed(!rows);
                        if (rows) onChange({ ...value, rows });
                      }}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        const input = e.currentTarget;
                        if (e.key === "Escape" && editing) {
                          e.preventDefault();
                          e.stopPropagation();
                          if (
                            !readOnly &&
                            editing.row === row.id &&
                            editing.column === c &&
                            editing.original !== cell
                          )
                            update(row.id, c, editing.original);
                          input.blur();
                          return;
                        }
                        if (!["Enter", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const delta =
                          e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 1;
                        const target = input
                          .closest("tbody")
                          ?.rows[r + delta]?.cells[c + 1]?.querySelector("input");
                        if (target) {
                          target.focus();
                          target.select();
                        } else input.blur();
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <Empty />}
      </div>
      {visible.length > pageSize && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>
            {offset + 1}-{Math.min(offset + pageSize, visible.length)} / {visible.length}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Previous page`}
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Next page`}
            disabled={offset + pageSize >= visible.length}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      )}
    </div>
  );
}
