"use client";

import { Image as ImageIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cropToAvatar, loadPhoto } from "@/lib/avatar";

/** Space between the stage edge and the crop circle, where the rest of the photo shows dimmed. */
const PAD = 22;
const MAX_ZOOM = 4;

type View = { z: number; x: number; y: number };
const START: View = { z: 1, x: 0, y: 0 };

/**
 * Lets someone frame a new profile pic before it's used: drag (or arrow keys) to move it,
 * slider, wheel or pinch to zoom, and the round preview shows what friends will see.
 */
export default function AvatarCropper({
  file,
  onApply,
  onCancel,
  onError,
}: {
  file: File;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
  onError: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState(0);
  const [view, setViewState] = useState<View>(START);
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // Keep the latest callbacks without re-running the load effect when the parent re-renders.
  const handlers = useRef({ onCancel, onError });
  useEffect(() => {
    handlers.current = { onCancel, onError };
  });

  useEffect(() => {
    let release = () => {};
    let gone = false;
    loadPhoto(file).then(
      (p) => {
        if (gone) return p.release();
        release = p.release;
        setImg(p.img);
      },
      () => !gone && handlers.current.onError(),
    );
    return () => {
      gone = true;
      release();
    };
  }, [file]);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const crop = size - PAD * 2;
  const base = img && crop > 0 ? Math.max(crop / img.naturalWidth, crop / img.naturalHeight) : 0;

  /** Moves/zooms the photo, never letting it leave a gap inside the circle's square. */
  const setView = useCallback(
    (next: (v: View) => View) => {
      if (!img || !base) return;
      const v = next(viewRef.current);
      const z = Math.min(MAX_ZOOM, Math.max(1, v.z));
      const maxX = Math.max(0, (img.naturalWidth * base * z - crop) / 2);
      const maxY = Math.max(0, (img.naturalHeight * base * z - crop) / 2);
      const clamped = {
        z,
        x: Math.min(maxX, Math.max(-maxX, v.x)),
        y: Math.min(maxY, Math.max(-maxY, v.y)),
      };
      viewRef.current = clamped;
      setViewState(clamped);
    },
    [img, base, crop],
  );

  // Re-clamp when the stage resizes (rotating a phone).
  useEffect(() => setView((v) => v), [setView]);

  /** Zooms to `z` keeping the point `(px, py)` (from the stage centre) still under the finger/cursor. */
  const zoomAt = useCallback(
    (z: number, px = 0, py = 0, fromX = px, fromY = py) =>
      setView((v) => {
        const nz = Math.min(MAX_ZOOM, Math.max(1, z));
        const k = nz / v.z;
        return { z: nz, x: px - (fromX - v.x) * k, y: py - (fromY - v.y) * k };
      }),
    [setView],
  );

  const fromCentre = (clientX: number, clientY: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };

  // Wheel zoom needs a non-passive listener so the page doesn't scroll too.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = fromCentre(e.clientX, e.clientY);
      zoomAt(viewRef.current.z * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  function down(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try {
      // Keep getting moves when the finger slides off the stage.
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function move(e: React.PointerEvent) {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev) return;
    const before = [...map.values()];
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (map.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      return;
    }
    // Two fingers: pinch to zoom and drag the midpoint to move, together.
    const after = [...map.values()];
    const [a0, b0] = before;
    const [a1, b1] = after;
    const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y);
    const d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y);
    if (!d0) return;
    const m0 = fromCentre((a0.x + b0.x) / 2, (a0.y + b0.y) / 2);
    const m1 = fromCentre((a1.x + b1.x) / 2, (a1.y + b1.y) / 2);
    zoomAt(viewRef.current.z * (d1 / d0), m1.x, m1.y, m0.x, m0.y);
  }

  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
  }

  function key(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) {
      const [dx, dy] = moves[e.key];
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === "+" || e.key === "=") {
      zoomAt(viewRef.current.z + 0.2);
    } else if (e.key === "-" || e.key === "_") {
      zoomAt(viewRef.current.z - 0.2);
    } else return;
    e.preventDefault();
  }

  function apply() {
    if (!img || !base) return;
    const { z, x, y } = viewRef.current;
    const s = base * z;
    const left = size / 2 + x - (img.naturalWidth * s) / 2;
    const top = size / 2 + y - (img.naturalHeight * s) / 2;
    onApply(cropToAvatar(img, (PAD - left) / s, (PAD - top) / s, crop / s));
    dialog.current?.close();
  }

  const w = img ? img.naturalWidth * base * view.z : 0;
  const h = img ? img.naturalHeight * base * view.z : 0;

  return (
    // A modal <dialog> sits in the top layer, above the page and its transitions.
    <dialog
      ref={dialog}
      className="crop"
      aria-labelledby="crop-title"
      // Esc closes the dialog; treat that as Cancel.
      onClose={() => handlers.current.onCancel()}
    >
      <div className="crop__body card">
        <h2 className="card__title" id="crop-title">
          Edit image
        </h2>
        <div
          ref={stage}
          className="crop__stage"
          tabIndex={0}
          role="group"
          aria-roledescription="photo framer"
          aria-label="Drag the photo, or use the arrow keys, to move it inside the circle. Plus and minus zoom."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={key}
        >
          {img && base > 0 && (
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="crop__img"
              style={{
                width: w,
                height: h,
                transform: `translate(${size / 2 + view.x - w / 2}px, ${size / 2 + view.y - h / 2}px)`,
              }}
            />
          )}
          <div className="crop__ring" style={{ inset: PAD }} aria-hidden />
        </div>
        <div className="crop__zoom">
          <ImageIcon size={14} aria-hidden />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            aria-label="Zoom"
            value={view.z}
            disabled={!img}
            onChange={(e) => zoomAt(Number(e.target.value))}
          />
          <ImageIcon size={22} aria-hidden />
        </div>
        <div className="crop__actions">
          <button type="button" className="link" onClick={() => setView(() => START)} disabled={!img}>
            Reset
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={apply} disabled={!img}>
            Apply
          </button>
        </div>
      </div>
    </dialog>
  );
}
