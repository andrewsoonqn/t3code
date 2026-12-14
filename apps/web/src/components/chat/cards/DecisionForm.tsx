import { decisionFields, validDecisionField } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useId, useRef, useState } from "react";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "../../ui/select";
import { DecisionChoice } from "./DecisionChoice";
import type { Control } from "./Decisions";

const isObject = Schema.is(Schema.JsonObject);
type FieldsControl = Control<"form" | "questionnaire">;
type Field = FieldsControl["block"]["fields"][number];
export function DecisionForm({ block, value, onChange, readOnly }: FieldsControl) {
  const gt = useGT();
  const answers = isObject(value) ? value : {};
  const fields = decisionFields(block.fields, answers);
  const hidden = useRef<Schema.JsonObject>({});
  const [step, setStep] = useState<string | null>(
    fields.find((f) => !Object.hasOwn(answers, f.id) || !validDecisionField(f, answers[f.id]))
      ?.id ?? null,
  );
  const index = fields.findIndex((field) => field.id === step);
  const current = fields[index];
  function edit(field: Field, answer: Schema.Json) {
    const all: Record<string, Schema.Json> = { ...hidden.current, ...answers, [field.id]: answer };
    for (const candidate of block.fields) {
      if (!Object.hasOwn(all, candidate.id) && candidate.default !== undefined)
        all[candidate.id] = candidate.default;
    }
    const visible = decisionFields(block.fields, all);
    const next: Record<string, Schema.Json> = {};
    for (const candidate of visible) {
      const entry = all[candidate.id];
      if (entry !== undefined) next[candidate.id] = entry;
      delete all[candidate.id];
    }
    hidden.current = all;
    onChange(next);
    return visible;
  }
  function input(field: Field) {
    if (
      block.type === "questionnaire" &&
      field.kind === "select" &&
      field.options &&
      field.options.length <= 26
    ) {
      return (
        <div key={field.id}>
          <p className="text-sm font-medium wrap-anywhere">{field.label}</p>
          {field.description && (
            <p className="text-xs text-muted-foreground">{field.description}</p>
          )}
          <DecisionChoice
            block={{ type: "choice", id: field.id, title: field.label, options: field.options }}
            value={answers[field.id] ?? null}
            readOnly={readOnly}
            focused={false}
            onChange={(answer) => {
              const visible = edit(field, answer);
              setStep(visible[index + 1]?.id ?? null);
            }}
          />
        </div>
      );
    }
    return (
      <FieldInput
        key={field.id}
        field={field}
        value={answers[field.id]}
        onEdit={(entry) => edit(field, entry)}
      />
    );
  }
  if (!readOnly && block.type === "form")
    return <div className="grid gap-3 p-2">{fields.map(input)}</div>;
  if (readOnly || !current)
    return (
      <dl className="divide-y divide-border/60 p-2 text-sm">
        {fields.map((field) => {
          const entry = answers[field.id];
          const text =
            field.options?.find((option) => option.id === entry)?.label ??
            (typeof entry === "string" ? entry : "");
          return (
            <div key={field.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0 wrap-anywhere">
                <dt className="text-xs text-muted-foreground">{field.label}</dt>
                <dd className="whitespace-pre-wrap">
                  {text || (entry === null ? gt`Skipped` : gt`Not answered`)}
                </dd>
              </div>
              {!readOnly && (
                <Button
                  variant="ghost-muted"
                  size="xs"
                  aria-label={gt`Edit ${{ name: field.label }}`}
                  onClick={() => setStep(field.id)}
                >
                  <T>Edit</T>
                </Button>
              )}
            </div>
          );
        })}
      </dl>
    );
  const entry = answers[current.id];
  const valid = validDecisionField(current, entry);
  function advance(skip: boolean) {
    if (!current) return;
    const visible = skip || entry === undefined ? edit(current, null) : fields;
    setStep(visible[index + 1]?.id ?? null);
  }
  return (
    <div className="space-y-3 p-2">
      <div
        aria-live="polite"
        className="text-xs text-muted-foreground tabular-nums"
      >{gt`Question ${{ number: index + 1 }} of ${{ count: fields.length }}`}</div>
      {input(current)}
      <div className="flex items-center gap-1">
        <Button
          variant="ghost-muted"
          size="xs"
          disabled={index === 0}
          onClick={() => setStep(fields[index - 1]?.id ?? null)}
        >
          <T>Back</T>
        </Button>
        <div className="flex-1" />
        {!current.required && (
          <Button size="xs" variant="ghost-muted" onClick={() => advance(true)}>
            <T>Skip</T>
          </Button>
        )}
        <Button size="xs" variant="outline" disabled={!valid} onClick={() => advance(false)}>
          {index + 1 === fields.length ? gt`Review answers` : gt`Next`}
        </Button>
      </div>
    </div>
  );
}
function FieldInput({
  field,
  value,
  onEdit,
}: {
  field: Field;
  value: Schema.Json | undefined;
  onEdit: (value: string) => void;
}) {
  const gt = useGT();
  const id = useId();
  const [touched, setTouched] = useState(false);
  const text = typeof value === "string" ? value : "";
  const invalid = !validDecisionField(field, value) && (touched || !!text);
  const props = {
    id,
    "aria-required": !!field.required,
    "aria-invalid": invalid,
    "aria-describedby": `${id}-help`,
    onBlur: () => setTouched(true),
  };
  const bounds =
    field.kind !== "number"
      ? null
      : field.min !== undefined && field.max !== undefined
        ? gt`Enter a number from ${{ min: field.min }} to ${{ max: field.max }}.`
        : field.min !== undefined
          ? gt`Enter at least ${{ min: field.min }}.`
          : field.max !== undefined
            ? gt`Enter at most ${{ max: field.max }}.`
            : null;
  const error = !text.trim()
    ? gt`This field is required.`
    : field.kind === "email"
      ? gt`Enter a valid email address.`
      : field.kind === "number"
        ? (bounds ?? gt`Enter a number.`)
        : gt`Choose a valid answer.`;
  return (
    <div className="grid min-w-0 gap-1.5 text-sm wrap-anywhere">
      <label htmlFor={id}>
        {field.label}
        {!field.required && (
          <span className="ms-2 text-xs text-muted-foreground">
            <T>Optional</T>
          </span>
        )}
      </label>
      {field.kind === "select" ? (
        <Select<string>
          value={text || null}
          items={field.options?.map((option) => ({ value: option.id, label: option.label })) ?? []}
          onValueChange={(choice) => onEdit(choice ?? "")}
        >
          <SelectTrigger {...props}>
            <SelectValue placeholder={gt`Choose an option`} />
          </SelectTrigger>
          <SelectPopup>
            {field.options?.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      ) : field.kind === "multiline" ? (
        <Textarea
          {...props}
          rows={3}
          maxLength={4000}
          value={text}
          onChange={(event) => onEdit(event.currentTarget.value)}
        />
      ) : (
        <Input
          {...props}
          maxLength={4000}
          type={field.kind === "email" ? "email" : "text"}
          inputMode={field.kind === "number" ? "decimal" : undefined}
          value={text}
          onChange={(event) => onEdit(event.currentTarget.value)}
        />
      )}
      <div id={`${id}-help`} className="text-xs text-muted-foreground empty:hidden">
        {field.description}
        {invalid ? (
          <p role="alert" className="text-destructive-foreground">
            {error}
          </p>
        ) : (
          bounds && <p>{bounds}</p>
        )}
      </div>
    </div>
  );
}
