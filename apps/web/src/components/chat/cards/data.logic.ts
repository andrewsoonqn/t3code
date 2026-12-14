import type { DataGridValue } from "@t3tools/contracts";

type Rows = DataGridValue["rows"];

// The screen can be sorted and filtered. Edits never reorder the persisted rows.
export function pasteCells(rows: Rows, visible: Rows, start: number, column: number, text: string) {
  const edits = new Map<string, readonly string[]>();
  const lines = text.replaceAll(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  for (const [index, line] of lines.entries()) {
    const row = visible[start + index];
    const cells = line.split("\t");
    if (
      !row ||
      column + cells.length > row.cells.length ||
      cells.some((cell) => cell.length > 4096)
    )
      return null;
    edits.set(row.id, [
      ...row.cells.slice(0, column),
      ...cells,
      ...row.cells.slice(column + cells.length),
    ]);
  }
  return rows.map((row) => {
    const cells = edits.get(row.id);
    return cells ? { ...row, cells } : row;
  });
}

function csvCell(value: string) {
  // Quoting alone does not prevent spreadsheet programs from evaluating formulas.
  const prefix = /^\s*[=+@-]/.test(value) && !Number.isFinite(Number(value)) ? "'" : "";
  return `"${prefix}${value.replaceAll('"', '""')}"`;
}
export function csv(rows: readonly (readonly string[])[]) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
