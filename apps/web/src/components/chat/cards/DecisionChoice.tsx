import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ArrowUpIcon } from "lucide-react";
import { useRef } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import type { Control } from "./Decisions";
const isObject = Schema.is(Schema.JsonObject);
export const decisionRow =
  "flex min-w-0 w-full items-center gap-2 rounded-2xl p-1.75 text-start text-sm leading-5 wrap-anywhere transition-colors duration-140 enabled:hover:bg-foreground/5 enabled:hover:duration-0 enabled:active:bg-foreground/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none";
const keycap =
  "grid size-6 shrink-0 place-items-center rounded-lg border border-foreground/15 bg-muted text-xs font-medium text-muted-foreground";
function letter(i: number) {
  return i < 26 ? String.fromCharCode(65 + i) : "+";
}
export function DecisionChoice({ block, value, onChange, onSubmit, readOnly }: Control<"choice">) {
  const gt = useGT();
  const custom = useRef<HTMLInputElement>(null);
  const answer = isObject(value) && typeof value.custom === "string" ? value.custom : "";
  const choose = onSubmit ?? onChange;
  return (
    <div
      className="flex flex-col gap-px p-2"
      role="group"
      aria-label={block.title}
      onKeyDown={(event) => {
        if (
          readOnly ||
          event.target === custom.current ||
          event.nativeEvent.isComposing ||
          event.repeat ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey ||
          !/^[a-z]$/i.test(event.key)
        )
          return;
        const index = event.key.toUpperCase().charCodeAt(0) - 65;
        const option = block.options[index];
        if (!option && !(block.allowCustom && index === block.options.length)) return;
        event.preventDefault();
        event.stopPropagation();
        if (option) choose(option.id);
        else custom.current?.focus();
      }}
    >
      {block.options.map((option, i) => (
        <button
          type="button"
          key={option.id}
          className={decisionRow}
          aria-keyshortcuts={letter(i).toLowerCase()}
          aria-pressed={value === option.id}
          disabled={readOnly}
          onClick={() => choose(option.id)}
        >
          <span
            aria-hidden
            className={cn(keycap, value === option.id && "bg-primary text-primary-foreground")}
          >
            {letter(i)}
          </span>
          <span className="min-w-0 flex-1 ps-1">
            <span dir="auto">{option.label}</span>
            {option.recommended && (
              <span className="ms-2 text-xs font-medium text-muted-foreground">
                <T>Recommended</T>
              </span>
            )}
            {option.description && (
              <span dir="auto" className="block text-xs leading-4.25 text-muted-foreground">
                {option.description}
              </span>
            )}
            {option.tradeoff && (
              <span className="block text-xs leading-4.25 text-muted-foreground">{gt`Trade-off: ${{ detail: option.tradeoff }}`}</span>
            )}
          </span>
        </button>
      ))}
      {block.allowCustom && (
        <div className="flex items-center gap-3 rounded-2xl p-2 hover:bg-foreground/5 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring">
          <span
            aria-hidden
            className={cn(keycap, answer.trim() && "bg-primary text-primary-foreground")}
          >
            {letter(block.options.length)}
          </span>
          <input
            ref={custom}
            aria-label={gt`Custom answer`}
            aria-keyshortcuts={
              block.options.length < 26 ? letter(block.options.length).toLowerCase() : undefined
            }
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            disabled={readOnly}
            value={answer}
            maxLength={4000}
            placeholder={gt`Type your own answer`}
            onChange={(e) => onChange({ custom: e.currentTarget.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey && onSubmit) {
                e.preventDefault();
                e.stopPropagation();
                if (answer.trim()) onSubmit(value);
              }
            }}
          />
          {onSubmit && !readOnly && (
            <Button
              size="xs"
              variant="ghost"
              aria-label={gt`Submit custom answer`}
              disabled={!answer.trim()}
              onClick={() => onSubmit(value)}
            >
              <ArrowUpIcon />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
