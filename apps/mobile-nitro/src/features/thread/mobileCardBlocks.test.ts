import type { AgentCardBlock, AgentCardValues } from "@t3tools/contracts";
import { mFallback } from "gt-i18n";
import { expect, it } from "vite-plus/test";
import { activeCardValues, mobileCardRows } from "./mobileCardBlocks.ts";

it("keeps a nested branch in the draft but excludes it from answers while hidden", () => {
  const block: AgentCardBlock = {
    type: "questionnaire",
    id: "visit",
    title: "Visit",
    fields: [
      {
        id: "tour",
        label: "Tour",
        kind: "select",
        options: [
          { id: "self", label: "Self" },
          { id: "guide", label: "Guide" },
        ],
      },
      {
        id: "language",
        label: "Language",
        kind: "text",
        default: "English",
        when: { field: "tour", equals: "guide" },
      },
      { id: "notes", label: "Notes", kind: "text", when: { field: "language", equals: "French" } },
    ],
  };
  let draft: AgentCardValues = { visit: { tour: "guide", language: "French", notes: null } };
  const choose = (label: string) => {
    const controls = mobileCardRows(
      block,
      draft,
      (visit) => {
        draft = { visit };
      },
      mFallback,
      {},
      () => {},
      true,
      [],
    ).flatMap((r) => r.controls);
    const button = controls.find((c) => c.label === label);
    if (button?.type !== "button") throw new Error(label);
    button.press();
  };
  choose("Self");
  expect(activeCardValues([block], draft)).toEqual({ visit: { tour: "self" } });
  choose("Guide");
  expect(activeCardValues([block], draft)).toEqual({
    visit: { tour: "guide", language: "French", notes: null },
  });
});

it("never gives thumbnails or gallery previews unrelated or non-image attachments", () => {
  const image = { id: "a", attachmentId: "photo", alt: "Photo" };
  const gallery: AgentCardBlock = {
    type: "gallery",
    id: "gallery",
    title: "Gallery",
    images: [
      image,
      { id: "b", attachmentId: "other-thread", alt: "Other thread" },
      { id: "c", attachmentId: "document", alt: "Document" },
    ],
  };
  const rows = mobileCardRows(
    gallery,
    { gallery: { favorites: [], marks: [] } },
    () => {},
    mFallback,
    {},
    () => {},
    true,
    [],
    [
      {
        attachments: [
          { type: "file", id: "photo", name: "photo.png", mimeType: "image/png", sizeBytes: 42 },
          {
            type: "file",
            id: "document",
            name: "report.pdf",
            mimeType: "application/pdf",
            sizeBytes: 42,
          },
        ],
      },
    ],
  );
  expect(rows.flatMap((r) => r.controls).filter((c) => c.type === "image")).toEqual([
    { type: "image", label: "Photo", attachmentId: "photo", images: [image] },
  ]);
});

it("keeps rejected changes and comments when accepting the remaining diff", () => {
  const block: AgentCardBlock = {
    type: "diff",
    id: "review",
    title: "Review",
    changes: [
      { id: "a", title: "A", before: "old", after: "new" },
      { id: "b", title: "B", before: "one", after: "two" },
    ],
  };
  const rejected = { id: "a", decision: "reject", comment: "Keep this" };
  const lineComments = [{ side: "after", start: 1, end: 1, comment: "Check wording" }];
  let answer: AgentCardValues[string] = {
    changes: [rejected, { id: "b", decision: null, comment: "", lineComments }],
  };
  const controls = mobileCardRows(
    block,
    { review: answer },
    (next) => {
      answer = next;
    },
    mFallback,
    { unresolved: "1" },
    () => {},
    true,
    [],
  ).flatMap((row) => row.controls);
  expect(controls).toContainEqual(
    expect.objectContaining({ type: "text", label: "+1: Check wording" }),
  );
  const accept = controls.find((c) => c.label === "Accept remaining");
  if (accept?.type !== "button") throw new Error("Missing batch action");
  accept.press();
  expect(answer).toEqual({
    changes: [rejected, { id: "b", decision: "accept", comment: "", lineComments }],
  });
});
