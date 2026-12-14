import * as Schema from "effect/Schema";
import { isNonBlank, NonNegativeInt } from "./baseSchemas.ts";
import { ChatAttachmentId } from "./chatAttachment.ts";
import { ShowUiDraftBody } from "./showUiDraft.ts";

const id = Schema.String.check(isNonBlank, Schema.isMaxLength(128));
const label = Schema.String.check(isNonBlank, Schema.isMaxLength(512));
const common = { id, title: label };
const text = ShowUiDraftBody;
const image = Schema.Struct({ id, attachmentId: ChatAttachmentId, alt: label });
const fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));
const point = { x: fraction, y: fraction };
const node = Schema.Struct({ id, name: label, parentId: Schema.NullOr(id) });
const change = { id, before: text, after: text };
function unique(items: readonly { id: string }[]) {
  return new Set(items.map((item) => item.id)).size === items.length;
}
function list<S extends Schema.Constraint>(schema: S, max = 200) {
  return Schema.Array(schema).check(Schema.isMaxLength(max));
}
function forest(nodes: readonly (typeof node.Type)[]) {
  const parents = new Map(nodes.map((n) => [n.id, n.parentId]));
  const seen = new Set<string>();
  for (const n of nodes) {
    let current: string | null = n.id;
    const path = new Set<string>();
    while (current !== null && !seen.has(current)) {
      if (path.has(current) || !parents.has(current)) return false;
      path.add(current);
      current = parents.get(current) ?? null;
    }
    for (const item of path) seen.add(item);
  }
  return unique(nodes);
}
const nodes = list(node, 1000).check(Schema.makeFilter(forest));
export const ReviewBlock = Schema.Union([
  Schema.Struct({
    ...common,
    type: Schema.Literal("draft"),
    body: text,
    suggestions: Schema.optionalKey(list(Schema.Struct(change), 50)),
    revisions: Schema.optionalKey(list(Schema.Struct({ ...common, body: text }), 20)),
  }).check(
    Schema.makeFilter(
      (b) =>
        unique(b.suggestions ?? []) &&
        unique(b.revisions ?? []) &&
        (b.suggestions ?? []).every(
          (s) =>
            s.before.length > 0 &&
            b.body.includes(s.before) &&
            b.body.indexOf(s.before) === b.body.lastIndexOf(s.before),
        ),
    ),
  ),
  Schema.Struct({
    ...common,
    type: Schema.Literal("diff"),
    changes: list(
      Schema.Struct({
        ...change,
        title: label,
        file: Schema.optionalKey(label),
        section: Schema.optionalKey(label),
      }),
    ),
  }).check(Schema.makeFilter((b) => unique(b.changes))),
  Schema.Struct({
    ...common,
    type: Schema.Literal("annotation"),
    text: Schema.optionalKey(text),
    image: Schema.optionalKey(image),
  }).check(Schema.makeFilter((b) => Boolean(b.text || b.image))),
  Schema.Struct({ ...common, type: Schema.Literal("gallery"), images: list(image, 100) }).check(
    Schema.makeFilter((b) => unique(b.images)),
  ),
  Schema.Struct({ ...common, type: Schema.Literal("tree"), nodes }),
  Schema.Struct({
    ...common,
    type: Schema.Literal("canvas"),
    nodes: list(Schema.Struct({ ...common, ...point, detail: Schema.optionalKey(text) })),
    edges: list(Schema.Struct({ from: id, to: id, label: Schema.optionalKey(label) }), 500),
  }).check(
    Schema.makeFilter((b) => {
      const ids = new Set(b.nodes.map((n) => n.id));
      return (
        unique(b.nodes) &&
        new Set(b.edges.map((e) => JSON.stringify([e.from, e.to, e.label]))).size ===
          b.edges.length &&
        b.edges.every((e) => ids.has(e.from) && ids.has(e.to))
      );
    }),
  ),
]);
export type ReviewBlock = typeof ReviewBlock.Type;
const decision = Schema.Literals(["accept", "reject"]);
const note = { id, comment: text, resolved: Schema.Boolean };
const mark = Schema.Struct({
  ...note,
  imageId: id,
  ...point,
  width: fraction,
  height: fraction,
}).check(
  Schema.makeFilter(
    (m) => m.x + m.width <= 1 && m.y + m.height <= 1 && (m.width === 0) === (m.height === 0),
  ),
);
const marks = list(mark);
export const ReviewAnswers = {
  draft: Schema.Struct({ body: text, decisions: list(Schema.Struct({ id, decision })) }),
  diff: Schema.Struct({
    changes: list(
      Schema.Struct({
        id,
        decision: Schema.NullOr(decision),
        comment: text,
        lineComments: Schema.optionalKey(
          list(
            Schema.Struct({
              side: Schema.Literals(["before", "after"]),
              start: NonNegativeInt,
              end: NonNegativeInt,
              comment: text,
            }),
          ),
        ),
      }),
    ),
  }),
  annotation: Schema.Struct({
    ranges: list(Schema.Struct({ ...note, start: NonNegativeInt, end: NonNegativeInt })),
    marks,
  }),
  gallery: Schema.Struct({ favorites: list(id), marks }),
  tree: Schema.Struct({ nodes, selected: list(id, 1000) }),
  canvas: Schema.Struct({ nodes: list(Schema.Struct({ id, ...point, comment: text })) }),
};
export type ReviewAnswer = { [K in keyof typeof ReviewAnswers]: (typeof ReviewAnswers)[K]["Type"] };
export function initialReview(block: ReviewBlock): Schema.Json {
  switch (block.type) {
    case "draft":
      return { body: block.body, decisions: [] };
    case "diff":
      return { changes: block.changes.map(({ id }) => ({ id, decision: null, comment: "" })) };
    case "annotation":
      return { ranges: [], marks: [] };
    case "gallery":
      return { favorites: [], marks: [] };
    case "tree":
      return { nodes: block.nodes, selected: [] };
    case "canvas":
      return { nodes: block.nodes.map(({ id, x, y }) => ({ id, x, y, comment: "" })) };
  }
}
function subset(items: readonly string[], source: readonly { id: string }[], complete = false) {
  const ids = new Set(source.map((n) => n.id));
  return (
    (!complete || items.length === ids.size) &&
    new Set(items).size === items.length &&
    items.every((key) => ids.has(key))
  );
}
function matches<S extends Schema.Decoder<Schema.Json>>(
  schema: S,
  value: unknown,
): value is S["Type"] {
  return Schema.decodeUnknownOption(schema, { onExcessProperty: "error" })(value)._tag === "Some";
}
function validLineComments(
  change: { before: string; after: string },
  notes: NonNullable<ReviewAnswer["diff"]["changes"][number]["lineComments"]>,
) {
  const lineCount = (body: string) =>
    body ? (body.match(/\n/g)?.length ?? 0) + Number(!body.endsWith("\n")) : 0;
  const lengths = { before: lineCount(change.before), after: lineCount(change.after) };
  const seen = new Set<string>();
  for (const { side, start, end, comment } of notes) {
    const key = `${side}:${start}:${end}`;
    if (start < 1 || end < start || end > lengths[side] || !comment.trim() || seen.has(key))
      return false;
    seen.add(key);
  }
  return true;
}
export function validReview(
  block: ReviewBlock,
  value: Schema.Json,
  stage: "snapshot" | "answer" = "answer",
): boolean {
  const partial = stage === "snapshot";
  switch (block.type) {
    case "draft":
      return (
        matches(ReviewAnswers.draft, value) &&
        (partial || !!value.body.trim()) &&
        subset(
          value.decisions.map((d) => d.id),
          block.suggestions ?? [],
        )
      );
    case "diff":
      return (
        matches(ReviewAnswers.diff, value) &&
        subset(
          value.changes.map((d) => d.id),
          block.changes,
          true,
        ) &&
        value.changes.every((d) => {
          if (!partial && d.decision === null) return false;
          if (!d.lineComments?.length) return true;
          const source = block.changes.find((c) => c.id === d.id);
          return !!source && validLineComments(source, d.lineComments);
        })
      );
    case "annotation":
      return (
        matches(ReviewAnswers.annotation, value) &&
        unique([...value.ranges, ...value.marks]) &&
        value.ranges.every(
          (r) =>
            r.start < r.end &&
            r.end <= (block.text?.length ?? 0) &&
            (partial || !!r.comment.trim()),
        ) &&
        value.marks.every((m) => m.imageId === block.image?.id && (partial || !!m.comment.trim()))
      );
    case "gallery":
      return (
        matches(ReviewAnswers.gallery, value) &&
        subset(value.favorites, block.images) &&
        unique(value.marks) &&
        value.marks.every(
          (m) => block.images.some((i) => i.id === m.imageId) && (partial || !!m.comment.trim()),
        )
      );
    case "tree":
      return (
        matches(ReviewAnswers.tree, value) &&
        subset(
          value.nodes.map((n) => n.id),
          block.nodes,
          true,
        ) &&
        subset(value.selected, block.nodes)
      );
    case "canvas":
      return (
        matches(ReviewAnswers.canvas, value) &&
        subset(
          value.nodes.map((n) => n.id),
          block.nodes,
          true,
        )
      );
  }
}
