import * as Schema from "effect/Schema";
import { isNonBlank } from "./baseSchemas.ts";

const id = Schema.String.check(isNonBlank, Schema.isMaxLength(100));
const label = Schema.String.check(isNonBlank, Schema.isMaxLength(300));
const detail = Schema.String.check(Schema.isMaxLength(16_384));
const header = { id, title: label };
const unique = Schema.makeFilter(
  (items: readonly { readonly id: string }[]) =>
    new Set(items.map((item) => item.id)).size === items.length || "Duplicate item ID.",
);
const source = Schema.String.check(
  Schema.isMaxLength(2048),
  Schema.makeFilter((value) => {
    const url = URL.parse(value);
    return (
      !!url &&
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
    );
  }),
);
const rows = Schema.Array(
  Schema.Struct({
    id,
    cells: Schema.Array(Schema.String.check(Schema.isMaxLength(4096))).check(
      Schema.isMaxLength(64),
    ),
  }),
).check(Schema.isMaxLength(5000), unique);
const selection = Schema.Array(id).check(Schema.isMaxLength(5000));
export const DataGridValue = Schema.Struct({ rows, selected: selection });
export type DataGridValue = typeof DataGridValue.Type;
const grid = Schema.Struct({
  ...header,
  type: Schema.Literal("grid"),
  columns: Schema.NonEmptyArray(label).check(Schema.isMaxLength(64)),
  rows,
}).check(
  Schema.makeFilter(
    (block) =>
      block.rows.every((row) => row.cells.length === block.columns.length) ||
      "Each row needs one cell per column.",
  ),
);
const column = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 63 }));
const chart = Schema.Struct({
  ...header,
  type: Schema.Literal("chart"),
  gridId: Schema.optionalKey(id),
  rows: Schema.optionalKey(rows),
  labelColumn: column,
  series: Schema.NonEmptyArray(
    Schema.Struct({ id, label, column, unit: Schema.optionalKey(label) }),
  ).check(Schema.isMaxLength(12), unique),
}).check(
  Schema.makeFilter((block) => {
    if (block.rows === undefined) return block.gridId !== undefined;
    const last = Math.max(block.labelColumn, ...block.series.map((s) => s.column));
    return block.gridId === undefined && block.rows.every((row) => row.cells.length > last);
  }),
);
const results = Schema.Struct({
  ...header,
  type: Schema.Literal("results"),
  items: Schema.Array(
    Schema.Struct({
      ...header,
      source,
      summary: detail,
      preview: Schema.optionalKey(detail),
      facts: Schema.optionalKey(
        Schema.Array(Schema.Struct({ label, value: detail })).check(Schema.isMaxLength(32)),
      ),
    }),
  ).check(Schema.isMaxLength(500), unique),
});
const metrics = Schema.Struct({
  ...header,
  type: Schema.Literal("metrics"),
  items: Schema.Array(
    Schema.Struct({
      id,
      label,
      unit: Schema.optionalKey(label),
      value: Schema.Finite,
      baseline: Schema.optionalKey(Schema.Finite),
      baselineLabel: Schema.optionalKey(label),
      history: Schema.Array(Schema.Struct({ label, value: Schema.Finite })).check(
        Schema.isMaxLength(1000),
      ),
      source: Schema.optionalKey(source),
    }),
  ).check(Schema.isMaxLength(64), unique),
});
const artifacts = Schema.Struct({
  ...header,
  type: Schema.Literal("artifacts"),
  items: Schema.Array(
    Schema.Struct({
      ...header,
      filename: label,
      content: Schema.String.check(Schema.isMaxLength(100_000)),
      source: Schema.optionalKey(source),
      group: Schema.optionalKey(label),
    }),
  ).check(Schema.isMaxLength(100), unique),
});
const timeline = Schema.Struct({
  ...header,
  type: Schema.Literal("timeline"),
  items: Schema.Array(
    Schema.Struct({
      ...header,
      time: label,
      group: label,
      detail,
      source: Schema.optionalKey(source),
    }),
  ).check(Schema.isMaxLength(1000), unique),
});

export const DataBlock = Schema.Union([grid, results, chart, metrics, artifacts, timeline]);
export type DataBlock = typeof DataBlock.Type;

export function initialData(block: DataBlock): Schema.Json {
  switch (block.type) {
    case "grid":
      return { rows: block.rows, selected: [] };
    case "results":
    case "artifacts":
      return [];
    default:
      return null;
  }
}

function validSelection(items: readonly { readonly id: string }[], ids: readonly string[]) {
  const known = new Set(items.map((item) => item.id));
  return new Set(ids).size === ids.length && ids.every((id) => known.has(id));
}
const isGrid = Schema.is(DataGridValue);
const isSelection = Schema.is(selection);
export function validData(block: DataBlock, value: Schema.Json): boolean {
  switch (block.type) {
    case "grid":
      return (
        isGrid(value) &&
        Object.keys(value).length === 2 &&
        value.rows.length === block.rows.length &&
        value.rows.every(
          (row, i) =>
            Object.keys(row).length === 2 &&
            row.id === block.rows[i]?.id &&
            row.cells.length === block.columns.length,
        ) &&
        validSelection(block.rows, value.selected)
      );
    case "results":
    case "artifacts":
      return isSelection(value) && validSelection(block.items, value);
    default:
      return value === null;
  }
}
