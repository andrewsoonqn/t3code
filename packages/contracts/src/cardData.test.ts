import { describe, expect, it } from "vitest";
import * as Schema from "effect/Schema";
import { DataBlock, validData, initialData } from "./cardData.ts";
import { ShowUiInput, ShowUiView } from "./showUi.ts";
import { dataExamples } from "./cardData.examples.ts";

const decodeView = Schema.decodeUnknownSync(ShowUiView);
const isInput = Schema.is(ShowUiInput);
const decode = Schema.decodeSync(DataBlock);
const isBlock = Schema.is(DataBlock);

describe("card data answers", () => {
  it("keeps historical grids editable but rejects new grids and forged edits", () => {
    const block = decode({
      id: "g",
      title: "Costs",
      type: "grid",
      columns: ["Cost"],
      rows: [{ id: "a", cells: ["21"] }],
    });
    const view = { type: "card", version: 1, title: "Costs", mode: "workspace", blocks: [block] };
    expect(decodeView(view)).toEqual(view);
    expect(isInput({ view, clientRequestId: "new-grid" })).toBe(false);
    const rows = [{ id: "a", cells: ["22"] }];
    expect(validData(block, { rows, selected: ["a"] })).toBe(true);
    expect(validData(block, { rows, selected: ["b"] })).toBe(false);
    expect(validData(block, { rows: [{ id: "b", cells: ["22"] }], selected: [] })).toBe(false);
    expect(validData(block, { rows: [{ id: "a", cells: [] }], selected: [] })).toBe(false);
  });
  it("rejects executable source links", () => {
    expect(
      isBlock({
        type: "timeline",
        id: "t",
        title: "T",
        items: [
          {
            id: "one",
            title: "Update",
            group: "Events",
            time: "Today",
            detail: "",
            source: "javascript:alert(1)",
          },
        ],
      }),
    ).toBe(false);
  });
  it("accepts all initial values across JSON serialization", () => {
    for (const example of dataExamples) {
      const block = decode(example);
      expect(validData(block, JSON.parse(JSON.stringify(initialData(block))))).toBe(true);
    }
  });
});
