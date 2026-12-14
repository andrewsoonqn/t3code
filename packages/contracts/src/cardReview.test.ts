import * as Schema from "effect/Schema";
import { describe, expect, it } from "vitest";
import { validCardAnswer, validCardSnapshot, type AgentCardView } from "./agentCard.ts";
import { initialReview, ReviewBlock, validReview } from "./cardReview.ts";

const common = { id: "review", title: "Review" };
const decode = Schema.decodeUnknownSync(ReviewBlock);
const note = { id: "a", comment: "Crop", resolved: false };

describe("review answer boundaries", () => {
  it("requires one decision per original change and rejects invented actions", () => {
    const block = decode({
      ...common,
      type: "diff",
      changes: [
        { ...common, before: "hi", after: "hello" },
        {
          ...common,
          id: "two",
          file: "guide.md",
          section: "Closing",
          before: "bye",
          after: "goodbye",
        },
      ],
    });
    expect(block).toMatchObject({
      changes: [{ id: common.id }, { file: "guide.md", section: "Closing" }],
    });
    const first = { id: common.id, decision: "accept", comment: "" };
    const second = { id: "two", decision: "reject", comment: "Too formal" };
    const workspace: AgentCardView = {
      type: "card",
      version: 1,
      mode: "workspace",
      title: "Review",
      blocks: [block],
    };
    const pending = { review: { changes: [first, { ...second, decision: null }] } };
    expect(validCardSnapshot(workspace, pending)).toBe(true);
    expect(validCardAnswer(workspace, pending)).toBe(false);
    expect(validCardSnapshot(workspace, { review: { changes: [first, first] } })).toBe(false);
    expect(validReview(block, initialReview(block))).toBe(false);
    expect(validReview(block, { changes: [first, second] })).toBe(true);
    expect(validReview(block, { changes: [first, first] })).toBe(false);
    expect(validReview(block, { changes: [first, { ...second, action: "publish" }] })).toBe(false);
  });
  it("bounds comments to one-based lines on the selected side of the change", () => {
    const block = decode({
      ...common,
      type: "diff",
      changes: [{ ...common, before: "old\n", after: "new\nsecond\n" }],
    });
    const note = { side: "after", start: 1, end: 2, comment: "Check both" };
    const valid = (...lineComments: (typeof note)[]) =>
      validReview(block, {
        changes: [{ id: common.id, decision: "accept", comment: "", lineComments }],
      });
    expect(valid(note, { ...note, side: "before", end: 1 })).toBe(true);
    expect(valid({ ...note, side: "before" })).toBe(false);
    expect(valid({ ...note, end: 3 })).toBe(false);
    expect(valid({ ...note, start: 0 })).toBe(false);
    expect(valid({ ...note, start: 2, end: 1 })).toBe(false);
    expect(valid(note, note)).toBe(false);
  });
  it("allows a move but not a cycle, a missing ancestor, or dropped nodes", () => {
    const a = { id: "a", name: "One", parentId: null },
      b = { id: "b", name: "Two", parentId: "a" };
    const block = decode({ ...common, type: "tree", nodes: [a, b] });
    const moved = { ...a, parentId: "b" };
    expect(validReview(block, { nodes: [moved, { ...b, parentId: null }], selected: ["b"] })).toBe(
      true,
    );
    expect(validReview(block, { nodes: [moved, b], selected: [] })).toBe(false);
    expect(validReview(block, { nodes: [a, { ...b, parentId: "missing" }], selected: [] })).toBe(
      false,
    );
    expect(validReview(block, { nodes: [a], selected: [] })).toBe(false);
  });
  it("anchors annotations to the original text and attachment, never to arbitrary image URLs", () => {
    const image = { id: "cover", alt: "Cover", attachmentId: "cover_01" };
    const block = decode({ ...common, type: "annotation", text: "abc", image });
    const mark = { ...note, imageId: "cover", x: 0.5, y: 0.2, width: 0.3, height: 0.2 };
    const range = { ...note, id: "b", start: 0, end: 3 };
    expect(validReview(block, { marks: [mark], ranges: [range] })).toBe(true);
    expect(validReview(block, { marks: [{ ...mark, width: 0.6 }], ranges: [] })).toBe(false);
    expect(validReview(block, { marks: [{ ...mark, imageId: "other" }], ranges: [] })).toBe(false);
    expect(validReview(block, { marks: [], ranges: [{ ...range, end: 4 }] })).toBe(false);
    expect(() =>
      decode({
        ...common,
        type: "gallery",
        images: [{ ...image, attachmentId: "https://example.org/tracker.png" }],
      }),
    ).toThrow();
  });
});
