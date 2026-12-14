import { randomUUID } from "~/lib/utils";
import { Note } from "./ReviewNote";
import {
  ReviewAnswers,
  type EnvironmentId,
  type ReviewBlock,
  type ReviewAnswer,
  type ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";
import { Button } from "../../ui/button";
import { Diff } from "./ReviewDiff";
import { ReviewImages } from "./ReviewImages";
import { Canvas, Tree } from "./ReviewLayout";

type Props = {
  block: Exclude<ReviewBlock, { type: "draft" }>;
  value: Schema.Json;
  onChange: (value: Schema.Json) => void;
  readOnly: boolean;
  focused: boolean;
  environmentId: EnvironmentId;
  threadId: ThreadId;
};
export type Editor<K extends Props["block"]["type"]> = Omit<
  Props,
  "block" | "value" | "onChange"
> & {
  block: Extract<ReviewBlock, { type: K }>;
  value: ReviewAnswer[K];
  onChange: (next: ReviewAnswer[K]) => void;
};
const isDiff = Schema.is(ReviewAnswers.diff);
const isGallery = Schema.is(ReviewAnswers.gallery);
const isAnnotation = Schema.is(ReviewAnswers.annotation);
const isTree = Schema.is(ReviewAnswers.tree);
const isCanvas = Schema.is(ReviewAnswers.canvas);
export function Review(props: Props) {
  return (
    <div className={props.block.type === "diff" ? "overflow-hidden" : "p-2"}>
      <ReviewControl {...props} />
    </div>
  );
}
function ReviewControl({ block, value, ...props }: Props) {
  switch (block.type) {
    case "diff":
      if (isDiff(value)) return <Diff {...props} block={block} value={value} />;
      break;
    case "annotation":
      if (isAnnotation(value)) return <Annotation {...props} block={block} value={value} />;
      break;
    case "gallery":
      if (isGallery(value)) {
        const { marks, favorites } = value;
        return (
          <ReviewImages
            {...props}
            images={block.images}
            marks={marks}
            favorites={favorites}
            onMarks={(next) => props.onChange({ favorites, marks: next })}
            onFavorites={(next) => props.onChange({ marks, favorites: next })}
          />
        );
      }
      break;
    case "tree":
      if (isTree(value)) return <Tree {...props} block={block} value={value} />;
      break;
    case "canvas":
      if (isCanvas(value)) return <Canvas {...props} block={block} value={value} />;
      break;
  }
  return (
    <p role="alert">
      <T>This review could not be loaded.</T>
    </p>
  );
}

function Annotation({ block, value, onChange, readOnly, ...props }: Editor<"annotation">) {
  const gt = useGT();
  const [selection, select] = useState<{ start: number; end: number } | null>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="space-y-2">
      {block.text && (
        <>
          <textarea
            className="block field-sizing-content max-h-80 min-h-16 w-full resize-y rounded-lg px-2 py-1 text-base leading-6 focus-visible:ring-inset focus-visible:ring-1 focus-visible:ring-ring"
            readOnly
            aria-label={block.title}
            ref={source}
            value={block.text}
            onSelect={(e) => {
              const { selectionStart: start, selectionEnd: end } = e.currentTarget;
              select(start === end ? null : { start, end });
            }}
          />
          {!readOnly && (
            <Button
              size="compact"
              variant="outline"
              disabled={!selection || value.ranges.length >= 200}
              onClick={() => {
                if (selection)
                  onChange({
                    ...value,
                    ranges: [
                      ...value.ranges,
                      { ...selection, id: randomUUID(), comment: "", resolved: false },
                    ],
                  });
                select(null);
              }}
            >{gt`Comment on selection`}</Button>
          )}
          {value.ranges.map((r) => (
            <div key={r.id} className="space-y-1 border-l-2 pl-2 text-sm">
              <button
                type="button"
                className="block cursor-pointer text-start wrap-anywhere hover:underline"
                onClick={() => {
                  const el = source.current;
                  if (!el) return;
                  el.focus();
                  el.setSelectionRange(r.start, r.end);
                }}
              >
                <q>{block.text?.slice(r.start, r.end)}</q>
              </button>
              <Note
                {...r}
                readOnly={readOnly}
                edit={(patch) =>
                  onChange({
                    ...value,
                    ranges: value.ranges.map((item) =>
                      item.id === r.id ? { ...item, ...patch } : item,
                    ),
                  })
                }
                remove={() =>
                  onChange({ ...value, ranges: value.ranges.filter((item) => item.id !== r.id) })
                }
              />
            </div>
          ))}
        </>
      )}
      {block.image && (
        <ReviewImages
          {...props}
          readOnly={readOnly}
          images={[block.image]}
          marks={value.marks}
          onMarks={(marks) => onChange({ ...value, marks })}
        />
      )}
    </div>
  );
}
