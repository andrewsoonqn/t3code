import type { DataBlock } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";
import { useState } from "react";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { download, Empty, Filter, Source, toggle } from "./DataControls";

type List = Extract<DataBlock, { type: "results" | "artifacts" | "timeline" }>;
type Result = Extract<List, { type: "results" }>["items"][number];
type Artifact = Extract<List, { type: "artifacts" }>["items"][number];
type Item = List["items"][number];

function Comparison({ items: selected }: { items: readonly Result[] }) {
  const gt = useGT();
  const [page, setPage] = useState(0);
  const current = Math.min(page, Math.ceil(selected.length / 6) - 1);
  const items = selected.slice(current * 6, current * 6 + 6);
  const labels = [...new Set(items.flatMap((item) => item.facts?.map((fact) => fact.label) ?? []))];
  return (
    <>
      {selected.length > 6 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <Button
            size="compact"
            variant="ghost-muted"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >{gt`Previous page`}</Button>
          {current * 6 + 1}-{current * 6 + items.length} / {selected.length}
          <Button
            size="compact"
            variant="ghost-muted"
            disabled={current * 6 + 6 >= selected.length}
            onClick={() => setPage(current + 1)}
          >{gt`Next page`}</Button>
        </div>
      )}
      <div className="max-h-72 overflow-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0 text-start text-xs leading-5">
          <thead className="sticky top-0 z-10 bg-background">
            <tr>
              <th className="p-2 text-start">
                <T>Compare</T>
              </th>
              {items.map((item) => (
                <th
                  scope="col"
                  key={item.id}
                  className="min-w-40 p-2 text-start align-top font-medium"
                >
                  {item.title}
                  <br />
                  <Source url={item.source} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th
                scope="row"
                className="sticky left-0 border-t bg-background p-2 text-start align-top font-medium"
              >
                <T>Summary</T>
              </th>
              {items.map((item) => (
                <td key={item.id} className="border-t p-2 align-top">
                  {item.summary}
                </td>
              ))}
            </tr>
            {labels.map((label) => (
              <tr key={label}>
                <th
                  scope="row"
                  className="sticky left-0 border-t bg-background p-2 text-start align-top font-medium"
                >
                  {label}
                </th>
                {items.map((item) => (
                  <td key={item.id} className="border-t p-2 align-top whitespace-pre-wrap">
                    {item.facts
                      ?.filter((f) => f.label === label)
                      .map((f) => f.value)
                      .join("\n") || "-"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
function ArtifactTools({ item }: { item: Artifact }) {
  const gt = useGT();
  const [failed, setFailed] = useState(false);
  const { isCopied, copyToClipboard } = useCopyToClipboard({
    onError: () => setFailed(true),
    onCopy: () => setFailed(false),
  });
  const filename = /\.(txt|md|json|log|yaml|yml)$/i.test(item.filename)
    ? item.filename
    : `${item.filename}.txt`;
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {failed && (
        <span role="alert" className="text-xs text-destructive">
          <T>Copy failed</T>
        </span>
      )}
      <Button
        size="icon-sm-pill"
        variant="ghost-muted"
        disabled={!item.content}
        aria-label={isCopied ? gt`Copied` : gt`Copy ${{ name: item.filename }}`}
        onClick={() => copyToClipboard(item.content)}
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
      </Button>
      <Button
        size="icon-sm-pill"
        variant="ghost-muted"
        aria-label={gt`Download ${{ name: filename }}`}
        onClick={(e) => download(e.currentTarget.ownerDocument, filename, item.content)}
      >
        <DownloadIcon />
      </Button>
    </div>
  );
}
function Preview({ item }: { item: Item }) {
  if ("content" in item)
    return (
      <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted/50 p-2 text-xs leading-5 whitespace-pre-wrap">
        {item.content || <T>Empty file</T>}
      </pre>
    );
  if ("detail" in item) return <p className="mt-1 whitespace-pre-wrap">{item.detail}</p>;
  return (
    <>
      <p className="mt-1 whitespace-pre-wrap">{item.preview || item.summary}</p>
      <dl>
        {item.facts?.map((fact, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- Facts are immutable and labels can repeat.
          <div key={i} className="mt-1 grid grid-cols-[1fr_2fr] gap-2">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
function matches(item: Item, q: string) {
  if (!q) return true;
  const body =
    "content" in item
      ? [item.filename, item.content]
      : "detail" in item
        ? [item.time, item.detail]
        : [item.summary, item.preview, ...(item.facts?.flatMap((f) => [f.label, f.value]) ?? [])];
  return [item.title, item.source, "group" in item ? item.group : undefined, ...body].some((text) =>
    text?.toLowerCase().includes(q),
  );
}
type Props = {
  block: List;
  selected: readonly string[];
  onChange: (ids: readonly string[]) => void;
  focused: boolean;
  readOnly: boolean;
};
export function DataList({ block, selected, onChange, focused, readOnly }: Props) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [compare, setCompare] = useState(false);
  const [grouped, setGrouped] = useState(true);
  const groups = new Map<string, Item[]>();
  const q = query.trim().toLowerCase();
  for (const item of block.items) {
    if (!matches(item, q)) continue;
    const group = grouped && "group" in item ? (item.group ?? "") : "";
    const items = groups.get(group);
    if (items) items.push(item);
    else groups.set(group, [item]);
  }
  const chosen = new Set(selected);
  const compared =
    block.type === "results" ? block.items.filter((item) => chosen.has(item.id)) : [];
  if (!block.items.length) return <Empty />;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Filter query={query} change={setQuery} />
        {chosen.size > 0 && (
          <span className="text-xs text-muted-foreground">{gt`${{ count: chosen.size }} selected`}</span>
        )}
        {compared.length > 1 && (
          <Button
            variant="outline"
            size="compact"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
          >
            {compare ? <T>Hide comparison</T> : <T>Compare</T>}
          </Button>
        )}
        {block.type === "timeline" && (
          <Button
            variant="ghost-muted"
            size="compact"
            aria-pressed={grouped}
            onClick={() => setGrouped(!grouped)}
          >
            {grouped ? <T>Ungroup</T> : <T>Group</T>}
          </Button>
        )}
      </div>
      {compare && compared.length > 1 && <Comparison items={compared} />}
      <div className={`overflow-auto ${focused ? "max-h-[65vh]" : "max-h-96"}`}>
        {!groups.size && <Empty />}
        {[...groups].map(([group, items]) => (
          <div key={group}>
            {group && (
              <h5 className="sticky top-0 z-10 bg-background py-1.5 text-xs font-medium text-muted-foreground">
                {group}
              </h5>
            )}
            <div className="divide-y divide-foreground/10">
              {items.map((item) => (
                <div key={item.id} className="flex items-start gap-2.5 py-2">
                  {"time" in item ? (
                    <span className="w-20 shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
                      {item.time}
                    </span>
                  ) : (
                    <div className="flex min-h-5 items-center">
                      <Checkbox
                        aria-label={gt`Select ${{ name: item.title }}`}
                        disabled={readOnly}
                        checked={chosen.has(item.id)}
                        onCheckedChange={() => onChange(toggle(selected, item.id))}
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <details className="group">
                      <summary className="cursor-pointer rounded-sm font-medium marker:text-muted-foreground hover:bg-muted/50">
                        {item.title}
                        {"summary" in item && (
                          <span className="line-clamp-2 font-normal text-muted-foreground group-open:hidden">
                            {item.summary}
                          </span>
                        )}
                        {"content" in item && (
                          <span className="block truncate text-xs font-normal text-muted-foreground">
                            {item.filename}
                          </span>
                        )}
                      </summary>
                      <Preview item={item} />
                    </details>
                    {item.source && <Source url={item.source} />}
                  </div>
                  {"content" in item && <ArtifactTools item={item} />}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
