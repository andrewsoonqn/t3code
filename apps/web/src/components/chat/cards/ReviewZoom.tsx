import { useGT } from "gt-react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { Button } from "../../ui/button";

export function useReviewZoom(swipe?: (direction: number) => void) {
  const gt = useGT();
  const [zoom, setZoom] = useState(1);
  const [offset, move] = useState({ x: 0, y: 0 });
  const pan = useRef<{ x: number; y: number; id: number } | null>(null);
  function resize(next: number) {
    setZoom(next);
    if (next === 1) move({ x: 0, y: 0 });
  }
  const handlers = {
    onPointerDown(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pan.current = { id: e.pointerId, x: e.clientX - offset.x, y: e.clientY - offset.y };
    },
    onPointerMove(e: PointerEvent) {
      const p = pan.current;
      if (!p || p.id !== e.pointerId || zoom === 1) return;
      const { width, height } = e.currentTarget.getBoundingClientRect();
      const maxX = (width * (zoom - 1)) / 2,
        maxY = (height * (zoom - 1)) / 2;
      move({
        x: Math.max(-maxX, Math.min(maxX, e.clientX - p.x)),
        y: Math.max(-maxY, Math.min(maxY, e.clientY - p.y)),
      });
    },
    onPointerUp(e: PointerEvent) {
      const p = pan.current;
      if (!p || p.id !== e.pointerId) return;
      pan.current = null;
      const dx = e.clientX - p.x;
      if (zoom === 1 && Math.abs(dx) > Math.max(40, Math.abs(e.clientY - p.y)))
        swipe?.(dx < 0 ? 1 : -1);
    },
    onLostPointerCapture() {
      pan.current = null;
    },
  };
  const controls = (
    <div className="flex items-center">
      <Button
        size="icon-sm"
        variant="ghost-muted"
        aria-label={gt`Zoom out`}
        disabled={zoom <= 1}
        onClick={() => resize(zoom - 0.5)}
      >
        <MinusIcon />
      </Button>
      <Button size="compact" variant="ghost" aria-label={gt`Reset view`} onClick={() => resize(1)}>
        <span className="w-10 tabular-nums">{zoom * 100}%</span>
      </Button>
      <Button
        size="icon-sm"
        variant="ghost-muted"
        aria-label={gt`Zoom in`}
        disabled={zoom >= 4}
        onClick={() => resize(zoom + 0.5)}
      >
        <PlusIcon />
      </Button>
    </div>
  );
  return {
    controls,
    handlers,
    zoom,
    transform: `translate(${offset.x}px,${offset.y}px) scale(${zoom})`,
  };
}
