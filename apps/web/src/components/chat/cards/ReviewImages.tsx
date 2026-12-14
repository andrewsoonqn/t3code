import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ReviewAnswer } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { CheckIcon, ImageOffIcon, ExpandIcon, ArrowLeftIcon } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { useAssetUrlState, useAssetUrlRefresh } from "~/assets/assetUrls";
import { useQuietThreadProjection } from "~/state/entities";
import { isImageAttachment } from "~/types";
import { randomUUID } from "~/lib/utils";
import { Button } from "../../ui/button";
import type { Editor } from "./Review";
import { Note } from "./ReviewNote";
import { useReviewZoom } from "./ReviewZoom";

type ImageItem = Editor<"gallery">["block"]["images"][number];
type Marks = ReviewAnswer["gallery"]["marks"];
type Props = Pick<Editor<"gallery">, "readOnly" | "focused" | "environmentId" | "threadId"> & {
  images: readonly ImageItem[];
  marks: Marks;
  onMarks: (marks: Marks) => void;
  favorites?: readonly string[];
  onFavorites?: (favorites: readonly string[]) => void;
};
export function ReviewImages(props: Props) {
  const { images, favorites, onFavorites } = props;
  const [preview, setPreview] = useState<ImageItem | null>(null);
  const projection = useQuietThreadProjection(
    scopeThreadRef(props.environmentId, props.threadId),
  )?.projection;
  const ids = new Set(
    projection?.messages.flatMap(
      (message) => message.attachments?.filter(isImageAttachment).map((a) => a.id) ?? [],
    ),
  );
  const available = images.filter((image) => ids.has(image.attachmentId));
  if (!favorites || !onFavorites)
    return images[0] ? <Picture {...props} image={images[0]} /> : <T>No images.</T>;
  if (!projection)
    return (
      <p role="status">
        <T>Loading image…</T>
      </p>
    );
  if (!available.length && !props.marks.length && !favorites.length)
    return (
      <div
        data-gallery-unavailable=""
        role="status"
        className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground"
      >
        <ImageOffIcon className="size-4 shrink-0" />
        <T>Images unavailable</T>
      </div>
    );
  if (preview)
    return (
      <div className="space-y-2 p-1">
        <Button size="compact" variant="ghost-muted" onClick={() => setPreview(null)}>
          <ArrowLeftIcon />
          <T>Back</T>
        </Button>
        <Picture
          key={preview.id}
          {...props}
          image={preview}
          swipe={(direction) =>
            setPreview(available[available.indexOf(preview) + direction] ?? preview)
          }
        />
      </div>
    );
  return (
    <div
      className={
        images.length > 2
          ? "grid max-h-96 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3 overflow-y-auto p-1"
          : "grid grid-cols-2 gap-3 p-1"
      }
    >
      {images.map((image) => (
        <Tile
          key={image.id}
          image={image}
          {...props}
          selected={favorites.includes(image.id)}
          preview={() => setPreview(image)}
          toggle={() =>
            onFavorites(
              favorites.includes(image.id)
                ? favorites.filter((id) => id !== image.id)
                : [...favorites, image.id],
            )
          }
        />
      ))}
    </div>
  );
}
function usePicture(
  environmentId: Props["environmentId"],
  threadId: Props["threadId"],
  image: ImageItem,
) {
  const projection = useQuietThreadProjection(scopeThreadRef(environmentId, threadId))?.projection;
  const trusted = projection?.messages.some((message) =>
    message.attachments?.some((a) => a.id === image.attachmentId && isImageAttachment(a)),
  );
  const resource = trusted
    ? { _tag: "attachment" as const, attachmentId: image.attachmentId }
    : null;
  const asset = useAssetUrlState(environmentId, resource);
  return { projection, resource, asset };
}
function Tile({
  environmentId,
  threadId,
  image,
  selected,
  toggle,
  preview,
  readOnly,
  marks,
}: Props & { image: ImageItem; selected: boolean; toggle: () => void; preview: () => void }) {
  const gt = useGT();
  const { asset, resource } = usePicture(environmentId, threadId, image);
  const [failed, setFailed] = useState<string | null>(null);
  const url = asset._tag === "Success" && failed !== asset.url ? asset.url : null;
  const marked = marks.some((mark) => mark.imageId === image.id);
  return (
    <div className="group/tile relative min-w-0">
      <button
        type="button"
        disabled={readOnly || (!url && !selected)}
        aria-pressed={selected}
        aria-label={image.alt}
        onClick={toggle}
        className="relative flex aspect-[3/2] w-full items-center justify-center overflow-hidden rounded-lg bg-muted text-xs text-muted-foreground -outline-offset-2 enabled:cursor-pointer after:absolute after:inset-0 after:rounded-lg aria-pressed:after:border-2 aria-pressed:after:border-primary"
      >
        {url ? (
          <img
            loading="lazy"
            className="size-full object-contain"
            alt=""
            src={url}
            onError={() => setFailed(url)}
          />
        ) : resource && asset._tag === "Loading" ? (
          <T>Loading image…</T>
        ) : (
          <T>Image unavailable.</T>
        )}
        {(url || selected) && (
          <span
            className="absolute end-2 top-2 grid size-5 place-items-center rounded-full border border-white bg-black/25 text-white shadow-sm data-[selected=true]:bg-primary"
            data-selected={selected}
          >
            {selected && <CheckIcon className="size-3.5" />}
          </span>
        )}
      </button>
      {(resource || marked) && (
        <div className="absolute end-2 bottom-2 rounded-lg bg-background/90 shadow-sm opacity-0 focus-within:opacity-100 group-hover/tile:opacity-100 pointer-coarse:opacity-100">
          <Button size="icon-sm" variant="ghost" onClick={preview} aria-label={gt`Preview`}>
            <ExpandIcon />
          </Button>
        </div>
      )}
    </div>
  );
}
function position(e: PointerEvent) {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
  };
}
type Point = { x: number; y: number };
function box(start: Point, end: Point) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x),
    height: Math.abs(start.y - end.y),
  };
}
function Picture({
  environmentId,
  threadId,
  image,
  marks,
  onMarks,
  readOnly,
  focused,
  swipe,
  caption = true,
}: Props & {
  image: ImageItem;
  caption?: boolean;
  swipe?: ((direction: number) => void) | undefined;
}) {
  const { projection, resource, asset } = usePicture(environmentId, threadId, image);
  const trusted = resource !== null;
  const refresh = useAssetUrlRefresh(environmentId, resource);
  const [failed, setFailed] = useState<string | null>(null);
  const [drawing, draw] = useState(false);
  const { controls, handlers, zoom, transform } = useReviewZoom(swipe);
  const start = useRef<Point | null>(null);
  const [preview, show] = useState<ReturnType<typeof box> | null>(null);
  const notes = marks.filter((m) => m.imageId === image.id);
  const editing = drawing && !readOnly && marks.length < 200;
  function add(rect: ReturnType<typeof box>) {
    onMarks([
      ...marks,
      { ...rect, imageId: image.id, id: randomUUID(), resolved: false, comment: "" },
    ]);
    draw(false);
  }
  const url = asset._tag === "Success" ? asset.url : null;
  return (
    <div className="min-w-0 space-y-1.5">
      {caption && <p className="text-xs font-medium wrap-anywhere">{image.alt}</p>}
      {!projection || (trusted && asset._tag === "Loading") ? (
        <p className="py-8 text-center text-sm" role="status">
          <T>Loading image…</T>
        </p>
      ) : !url || failed === url ? (
        <div className="rounded-lg bg-muted/50 p-4 text-center text-sm" role="status">
          <T>Image unavailable.</T>
          {trusted && (
            <Button
              size="compact"
              variant="ghost"
              onClick={async () => {
                await refresh();
                setFailed(null);
              }}
            >
              <T>Retry</T>
            </Button>
          )}
        </div>
      ) : (
        <>
          <div
            className={`flex items-center justify-center overflow-hidden rounded-lg bg-muted/50 select-none ${editing || zoom > 1 ? "touch-none" : "touch-pan-y"} ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
            {...handlers}
          >
            <div
              className={`relative max-w-full ${editing ? "cursor-crosshair" : ""}`}
              style={{ transform }}
              onPointerDown={(e) => {
                if (!editing || !e.isPrimary || e.button !== 0) return;
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                start.current = position(e);
              }}
              onPointerMove={(e) => {
                if (start.current && e.isPrimary) show(box(start.current, position(e)));
              }}
              onPointerUp={(e) => {
                if (!start.current || !e.isPrimary || !editing) return;
                const origin = start.current;
                const rect = box(origin, position(e));
                add(rect.width < 0.01 || rect.height < 0.01 ? box(origin, origin) : rect);
                start.current = null;
                show(null);
              }}
              onLostPointerCapture={() => {
                start.current = null;
                show(null);
              }}
            >
              <img
                key={url}
                alt={image.alt}
                src={url}
                draggable={false}
                className={
                  focused
                    ? "block max-h-[62vh] max-w-full"
                    : "block max-h-[min(48vh,24rem)] max-w-full"
                }
                onError={() => setFailed(url)}
              />
              {[...notes, ...(preview ? [preview] : [])].map((m, i) => (
                <span
                  key={"id" in m ? m.id : "preview"}
                  className={`pointer-events-none absolute border-2 border-primary bg-primary/15 ${m.width ? "rounded-sm" : "size-5 -translate-1/2 rounded-full"}`}
                  style={{
                    left: `${m.x * 100}%`,
                    top: `${m.y * 100}%`,
                    ...(m.width
                      ? { width: `${m.width * 100}%`, height: `${m.height * 100}%` }
                      : {}),
                  }}
                >
                  <span className="absolute top-0 left-0 min-w-4 rounded-full bg-primary text-center text-2xs leading-4 text-primary-foreground">
                    {i + 1}
                  </span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1">
            {controls}
            {!readOnly && (
              <Button
                size="compact"
                variant={editing ? "secondary" : "outline"}
                aria-pressed={editing}
                disabled={marks.length >= 200}
                onClick={() => draw(!drawing)}
              >
                <T>Annotate</T>
              </Button>
            )}
          </div>
          {editing && (
            <div className="text-xs text-muted-foreground">
              <T>Tap to pin or drag a rectangle.</T>
              <Button
                size="compact"
                variant="ghost"
                onClick={() => add({ x: 0.5, y: 0.5, width: 0, height: 0 })}
              >
                <T>Pin center</T>
              </Button>
            </div>
          )}
        </>
      )}
      {notes.map((n, i) => (
        <div key={n.id} className="flex items-start gap-1 text-xs">
          <span className="pt-1.5">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <Note
              {...n}
              readOnly={readOnly}
              edit={(patch) => onMarks(marks.map((m) => (m.id === n.id ? { ...m, ...patch } : m)))}
              remove={() => onMarks(marks.filter((m) => m.id !== n.id))}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
