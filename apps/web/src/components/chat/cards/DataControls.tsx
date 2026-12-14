import { T, useGT } from "gt-react";
import { DownloadIcon, ArrowUpRightIcon } from "lucide-react";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { csv } from "./data.logic";

export function Filter({ query, change }: { query: string; change: (q: string) => void }) {
  const gt = useGT();
  return (
    <div className="min-w-28 flex-1">
      <Input
        size="compact"
        type="search"
        placeholder={gt`Filter`}
        aria-label={gt`Filter`}
        value={query}
        onChange={(e) => change(e.currentTarget.value)}
      />
    </div>
  );
}
export function Empty() {
  return (
    <p role="status" className="px-3 py-5 text-center text-sm text-muted-foreground">
      <T>No matching data</T>
    </p>
  );
}
export function Source({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
    >
      <span className="truncate">{new URL(url).host}</span>
      <ArrowUpRightIcon className="size-3 shrink-0" />
    </a>
  );
}
export function download(doc: Document, name: string, content: string) {
  const link = doc.createElement("a");
  link.download = name.replace(/[/\\:<>"|?*\u202a-\u202e\u2066-\u2069]/g, "_");
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Export({
  title,
  rows,
  disabled,
}: {
  title: string;
  rows: () => readonly (readonly string[])[];
  disabled: boolean;
}) {
  return (
    <Button
      size="compact"
      variant="ghost-muted"
      disabled={disabled}
      onClick={(e) => download(e.currentTarget.ownerDocument, `${title}.csv`, csv(rows()))}
    >
      <DownloadIcon />
      <T>Export CSV</T>
    </Button>
  );
}
export function toggle(ids: readonly string[], id: string) {
  return ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id];
}
