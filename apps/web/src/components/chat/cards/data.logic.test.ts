import { expect, it } from "vite-plus/test";
import { csv, pasteCells } from "./data.logic";

it("pastes in visible order without changing filtered rows or persisted row order", () => {
  const first = { id: "a", cells: ["April", "0", "0"] };
  const hidden = { id: "b", cells: ["May", "0", "0"] };
  const last = { id: "c", cells: ["June", "0", "0"] };
  const rows = [first, hidden, last];
  const visible = [last, first];
  expect(pasteCells(rows, visible, 0, 1, "10\t20\r\n30\t40\r\n")).toEqual([
    { id: "a", cells: ["April", "30", "40"] },
    hidden,
    { id: "c", cells: ["June", "10", "20"] },
  ]);
  expect(pasteCells(rows, visible, 1, 1, "10\n20")).toBeNull();
  expect(pasteCells(rows, visible, 0, 2, "10\t20")).toBeNull();
});
it("exports spreadsheet-safe quoted fields without losing numeric signs or embedded delimiters", () => {
  expect(
    csv([
      ["=1+2", 'a,"b"', "-12"],
      [" @SUM(1)", "x\ny", ""],
    ]),
  ).toBe(`"'=1+2","a,""b""","-12"\r\n"' @SUM(1)","x\ny",""`);
});
