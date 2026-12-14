import { type DecisionBlock, validDecision } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { CheckCheckIcon, CheckIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { DecisionChoice, decisionRow } from "./DecisionChoice";
import { DecisionForm } from "./DecisionForm";
import { DecisionRanking } from "./DecisionRanking";

const isObject = Schema.is(Schema.JsonObject);
type Props = {
  block: DecisionBlock;
  value: Schema.Json;
  onChange: (value: Schema.Json) => void;
  onSubmit?: ((value: Schema.Json) => void) | undefined;
  readOnly: boolean;
  focused: boolean;
};
export type Control<K extends DecisionBlock["type"]> = Omit<Props, "block"> & {
  block: Extract<DecisionBlock, { type: K }>;
};
export function Decisions({ block, ...props }: Props) {
  switch (block.type) {
    case "choice":
      return <DecisionChoice {...props} block={block} />;
    case "checklist":
      return <Checklist {...props} block={block} />;
    case "ranking":
      return <DecisionRanking {...props} block={block} />;
    case "form":
    case "questionnaire":
      return <DecisionForm key={block.id} {...props} block={block} />;
    case "comparison":
      return <Comparison {...props} block={block} />;
  }
}
function Checklist({ block, value, onChange, readOnly }: Control<"checklist">) {
  const gt = useGT();
  const selected = new Set(
    Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [],
  );
  const byId = new Map(block.items.map((i) => [i.id, i]));
  const max = block.max ?? block.items.length;
  const min = block.min ?? 1;
  function toggle(keys: string[], checked: boolean) {
    const next = new Set(selected);
    function add(key: string) {
      if (next.has(key)) return;
      next.add(key);
      byId.get(key)?.requires?.forEach(add);
    }
    if (checked) keys.forEach(add);
    else {
      keys.forEach((key) => next.delete(key));
      let size;
      do {
        size = next.size;
        for (const item of block.items)
          if (item.requires?.some((key) => !next.has(key))) next.delete(item.id);
      } while (size !== next.size);
    }
    return [...next];
  }
  const groups = new Map<string | undefined, Array<(typeof block.items)[number]>>();
  for (const item of block.items) {
    const group = groups.get(item.group);
    if (group) group.push(item);
    else groups.set(item.group, [item]);
  }
  return (
    <div className="p-2 text-sm">
      <div
        className="flex items-center justify-between px-2 text-xs text-muted-foreground"
        aria-live="polite"
      >
        <span>{min === max ? gt`Choose ${{ min }}` : gt`Choose ${{ min }} to ${{ max }}`}</span>
        <span className="tabular-nums">{gt`${{ count: selected.size }} selected`}</span>
      </div>
      {[...groups].map(([group, items]) => {
        const all = items.every((i) => selected.has(i.id));
        const bulk = toggle(
          items.map((item) => item.id),
          !all,
        );
        return (
          <fieldset key={group ?? ""} className="mt-2 min-w-0">
            <legend className="flex w-full items-center justify-between ps-2 text-xs font-medium">
              <span>{group}</span>
              {!readOnly && (
                <Button
                  size="xs"
                  variant="ghost-muted"
                  disabled={bulk.length > max}
                  onClick={() => onChange(bulk)}
                >
                  {all ? gt`Clear group` : gt`Select all`}
                </Button>
              )}
            </legend>
            {items.map((item) => {
              const checked = selected.has(item.id);
              const next = toggle([item.id], !checked);
              const unavailable = !checked && next.length > max;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={cn(decisionRow, unavailable && "opacity-50")}
                  role="checkbox"
                  aria-checked={checked}
                  disabled={readOnly || unavailable}
                  onClick={() => onChange(next)}
                >
                  <span
                    className={cn(
                      "mx-1 grid size-4 shrink-0 place-items-center rounded-md border border-foreground/30",
                      checked && "bg-primary text-primary-foreground",
                    )}
                  >
                    {checked && <CheckIcon className="size-3.5" />}
                  </span>
                  <span>
                    {item.label}
                    {item.description && (
                      <span className="block text-xs text-muted-foreground">
                        {item.description}
                      </span>
                    )}
                    {!!item.requires?.length && (
                      <span className="block text-xs text-muted-foreground">{gt`Requires ${{ names: item.requires.map((key) => byId.get(key)?.label).join(", ") }}`}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </fieldset>
        );
      })}
      {!readOnly && selected.size > 0 && (
        <Button size="xs" variant="ghost-muted" onClick={() => onChange([])}>
          <T>Clear all</T>
        </Button>
      )}
    </div>
  );
}

function Comparison({ block, value, onChange, readOnly, focused }: Control<"comparison">) {
  const gt = useGT();
  const answers = isObject(value) ? value : {};
  const [differences, setDifferences] = useState(false);
  const visible = block.criteria.filter((row) => !differences || new Set(row.values).size > 1);
  return (
    <div className="min-w-0 space-y-2 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <Button
          variant="ghost"
          size="xs"
          aria-pressed={differences}
          onClick={() => setDifferences(!differences)}
        >
          {differences ? gt`Show all criteria` : gt`Differences only`}
        </Button>
        {gt`${{ count: Object.keys(answers).length }} of ${{ total: block.criteria.length }} selected`}
      </div>
      <div className="overflow-x-auto">
        <table
          aria-label={block.title}
          className={cn(
            "w-full table-fixed text-start text-xs wrap-anywhere",
            focused && "text-sm",
          )}
          style={{ minWidth: (block.options.length + 1) * 116 }}
        >
          <thead>
            <tr>
              <th scope="col" className="p-2 text-start text-xs font-normal text-muted-foreground">
                <T>Criteria</T>
              </th>
              {block.options.map((option) => (
                <th
                  scope="col"
                  key={option.id}
                  className="group/option px-2 py-1 text-start align-top font-medium"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {option.label}
                    {!readOnly && (
                      <span className="inline-flex pointer-fine:opacity-0 group-hover/option:opacity-100 focus-within:opacity-100 any-pointer-coarse:opacity-100">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                size="icon-xs"
                                variant="ghost-muted"
                                disabled={!visible.length}
                                aria-label={gt`Use ${{ name: option.label }} for all visible criteria`}
                                onClick={() =>
                                  onChange({
                                    ...answers,
                                    ...Object.fromEntries(
                                      visible.map((row) => [row.id, option.id]),
                                    ),
                                  })
                                }
                              >
                                <CheckCheckIcon />
                              </Button>
                            }
                          />
                          <TooltipPopup>
                            {differences ? gt`Use for visible` : gt`Use for all`}
                          </TooltipPopup>
                        </Tooltip>
                      </span>
                    )}
                  </div>
                  {option.description && (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {option.description}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((criterion) => (
              <tr key={criterion.id} className="border-t border-foreground/10">
                <th scope="row" className="p-2 text-start font-medium">
                  {criterion.label}
                </th>
                {block.options.map((option, i) => {
                  const selected = answers[criterion.id] === option.id;
                  return (
                    <td key={option.id} className="p-0.5">
                      <button
                        type="button"
                        className={cn(
                          "flex min-h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-start text-xs wrap-anywhere focus-visible:outline-ring",
                          selected ? "bg-foreground/8" : "enabled:hover:bg-foreground/5",
                        )}
                        aria-pressed={selected}
                        disabled={readOnly}
                        aria-label={gt`${{ criterion: criterion.label }}, ${{ name: option.label }}: ${{ value: criterion.values[i] }}`}
                        onClick={() => onChange({ ...answers, [criterion.id]: option.id })}
                      >
                        <span className="min-w-0">{criterion.values[i]}</span>
                        {selected && <CheckIcon className="size-3.5 shrink-0" />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <p className="p-2 text-sm text-muted-foreground">
          <T>All values match.</T>
        </p>
      )}
      {!readOnly &&
        differences &&
        !validDecision(block, answers) &&
        visible.every((row) => answers[row.id]) && (
          <Button size="xs" variant="ghost" onClick={() => setDifferences(false)}>
            <T>Choose the remaining criteria</T>
          </Button>
        )}
    </div>
  );
}
