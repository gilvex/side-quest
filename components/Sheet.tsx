"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

/**
 * A side panel on wide screens; on phones, a bottom sheet that rests at fixed heights.
 *
 * Phone behaviour (modelled on Vael UI's BottomSheet):
 * - The panel keeps one height (the largest snap) and only moves with translateY, so a drag never re-lays it out.
 * - Drag the handle or header; a release settles with a spring that keeps the flick's speed.
 *   A quick flick steps one snap point; speed is judged over the last 80 ms.
 * - Dragging the body up expands the sheet first; dragging down at the top of the list shrinks it.
 * - The handle is a button: tap to toggle, ArrowUp/ArrowDown to step.
 * - Sets --sheet-h (visible height) on the parent so overlays (the docked quest card) can sit on top of it.
 */

export interface SheetHandle {
  snapTo(index: number): void;
  readonly snap: number;
  readonly isPhone: boolean;
}

interface Props {
  /** Resting heights, smallest first: a fraction of the screen (≤ 1) or pixels (> 1). */
  snaps: number[];
  initialSnap?: number;
  /** Drag zone at the top (title, tabs…). */
  header: ReactNode;
  /** Scrolls inside the sheet. */
  children: ReactNode;
  /** Pinned under the body on wide screens only. */
  footer?: ReactNode;
  label: string;
  className?: string;
}

const PHONE_QUERY = "(max-width: 760px)";
/** Room kept between a field being typed in and the keyboard (or the bottom of the screen). */
const TYPING_GAP = 40;
/** Clearance under the header's fade when a field has to scroll down into view. */
const TOP_GAP = 24;
const FLICK = 0.45; // px/ms
const SAMPLE_MS = 80;

const cssLen = (s: number) => (s <= 1 ? `${s * 100}dvh` : `${s}px`);

/** Elastic resistance past the ends. */
const rubber = (d: number) => 36 * Math.log1p(d / 36);

const Sheet = forwardRef<SheetHandle, Props>(function Sheet(
  { snaps, initialSnap = 0, header, children, footer, label, className = "" },
  ref,
) {
  const panelRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [isPhone, setIsPhone] = useState(false);
  const [snap, setSnap] = useState(initialSnap);

  // Mutable motion state; drags never go through React state.
  const m = useRef({
    phone: false,
    snap: initialSnap,
    heights: [] as number[],
    max: 0,
    y: 0,
    raf: 0,
    drag: null as null | { startY: number; startSheetY: number; moved: boolean; samples: { t: number; y: number }[] },
  });

  const yFor = (i: number) => m.current.max - m.current.heights[i];

  const apply = useCallback((y: number) => {
    const s = m.current;
    s.y = y;
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transform = `translate3d(0, ${y}px, 0)`;
    panel.parentElement?.style.setProperty("--sheet-h", `${Math.max(0, s.max - y)}px`);
  }, []);

  // Callers usually pass an inline array; key on its values so parent re-renders don't reset the sheet.
  const snapKey = snaps.join(",");
  const measure = useCallback(() => {
    const s = m.current;
    const panel = panelRef.current;
    const H = panel?.parentElement?.clientHeight || window.innerHeight;
    s.heights = snapKey.split(",").map(Number).map((v) => Math.min(v <= 1 ? v * H : v, H));
    s.max = s.heights[s.heights.length - 1];
    if (panel) panel.style.height = `${s.max}px`;
  }, [snapKey]);

  /** Spring to a snap point, carrying the release velocity (px/s). */
  const settle = useCallback(
    (index: number, velocity = 0) => {
      const s = m.current;
      const i = Math.max(0, Math.min(snaps.length - 1, index));
      const target = yFor(i);
      cancelAnimationFrame(s.raf);
      s.snap = i;
      setSnap(i);
      panelRef.current?.removeAttribute("data-dragging");

      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const done = () => {
        apply(target);
        // Let the last items scroll into view while part of the sheet is below the screen.
        if (bodyRef.current) bodyRef.current.style.paddingBottom = `${target + 24}px`;
      };
      if (reduce) return done();

      const omega = (2 * Math.PI) / 0.42; // response 0.42 s
      const zeta = 0.86; // a touch of overshoot, settles fast
      let x = s.y;
      let v = velocity;
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        const a = -omega * omega * (x - target) - 2 * zeta * omega * v;
        v += a * dt;
        x += v * dt;
        if (Math.abs(x - target) < 0.5 && Math.abs(v) < 12) return done();
        apply(x);
        s.raf = requestAnimationFrame(step);
      };
      s.raf = requestAnimationFrame(step);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apply, snaps.length],
  );

  useImperativeHandle(
    ref,
    () => ({
      snapTo: (i: number) => m.current.phone && settle(i),
      get snap() {
        return m.current.snap;
      },
      get isPhone() {
        return m.current.phone;
      },
    }),
    [settle],
  );

  // Phone vs wide layout.
  useLayoutEffect(() => {
    const mq = matchMedia(PHONE_QUERY);
    const sync = () => {
      const s = m.current;
      s.phone = mq.matches;
      setIsPhone(mq.matches);
      const panel = panelRef.current;
      if (!panel || s.drag) return;
      if (mq.matches) {
        measure();
        apply(yFor(s.snap));
        if (bodyRef.current) bodyRef.current.style.paddingBottom = `${yFor(s.snap) + 24}px`;
      } else {
        cancelAnimationFrame(s.raf);
        panel.style.transform = "";
        panel.style.height = "";
        panel.parentElement?.style.removeProperty("--sheet-h");
        if (bodyRef.current) bodyRef.current.style.paddingBottom = "";
      }
    };
    sync();
    const onResize = () => {
      const s = m.current;
      if (!s.phone || s.drag) return;
      measure();
      apply(yFor(s.snap));
      if (bodyRef.current) bodyRef.current.style.paddingBottom = `${yFor(s.snap) + 24}px`;
    };
    mq.addEventListener("change", sync);
    window.addEventListener("resize", onResize);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(m.current.raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, apply]);

  // ----- drag core (shared by pointer drags on the header and touch drags on the body) -----
  const begin = (clientY: number) => {
    const s = m.current;
    cancelAnimationFrame(s.raf);
    s.drag = { startY: clientY, startSheetY: s.y, moved: false, samples: [{ t: performance.now(), y: s.y }] };
  };

  const move = (clientY: number) => {
    const s = m.current;
    const d = s.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.abs(clientY - d.startY) < 6) return;
      d.moved = true;
      panelRef.current?.setAttribute("data-dragging", "");
    }
    let y = d.startSheetY + (clientY - d.startY);
    const min = yFor(0);
    if (y < 0) y = -rubber(-y);
    else if (y > min) y = min + rubber(y - min);
    apply(y);
    const now = performance.now();
    d.samples.push({ t: now, y });
    while (d.samples.length > 2 && now - d.samples[0].t > SAMPLE_MS) d.samples.shift();
  };

  const end = () => {
    const s = m.current;
    const d = s.drag;
    s.drag = null;
    if (!d?.moved) return false;
    const first = d.samples[0];
    const lastS = d.samples[d.samples.length - 1];
    // A finger that stopped before lifting carries no velocity.
    const held = performance.now() - lastS.t > SAMPLE_MS;
    const v = !held && lastS.t > first.t ? (lastS.y - first.y) / (lastS.t - first.t) : 0; // px/ms, + is down

    // Nearest snap to where the motion would carry it…
    const projected = s.y + v * 180;
    let target = 0;
    s.heights.forEach((_, i) => {
      if (Math.abs(yFor(i) - projected) < Math.abs(yFor(target) - projected)) target = i;
    });
    // …and a quick flick always moves at least one step.
    if (Math.abs(v) > FLICK && target === s.snap) target = s.snap + (v > 0 ? -1 : 1);
    settle(target, v * 1000);
    return true;
  };

  // Pointer drags on the header/handle zone.
  useEffect(() => {
    const head = headRef.current;
    if (!head) return;
    let swallowClick = false;
    const down = (e: PointerEvent) => {
      // A drag that ended without a click (common on touch) must not eat the next tap.
      swallowClick = false;
      if (!m.current.phone || e.button !== 0) return;
      begin(e.clientY);
    };
    const mv = (e: PointerEvent) => {
      const d = m.current.drag;
      if (!d) return;
      const wasMoved = d.moved;
      move(e.clientY);
      if (!wasMoved && d.moved && head.isConnected) {
        try {
          head.setPointerCapture(e.pointerId);
        } catch {} // the pointer may already be gone (cancelled gesture)
      }
    };
    const up = () => {
      if (end()) swallowClick = true;
    };
    const click = (e: MouseEvent) => {
      if (swallowClick) {
        e.stopPropagation();
        e.preventDefault();
        swallowClick = false;
      }
    };
    head.addEventListener("pointerdown", down);
    head.addEventListener("pointermove", mv);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
    head.addEventListener("click", click, true);
    return () => {
      head.removeEventListener("pointerdown", down);
      head.removeEventListener("pointermove", mv);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
      head.removeEventListener("click", click, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Touch drags on the body: expand before scrolling, shrink when pulled down at the top.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let startY = 0;
    let decided: "sheet" | "scroll" | null = null;
    const start = (e: TouchEvent) => {
      if (!m.current.phone) return;
      startY = e.touches[0].clientY;
      decided = null;
    };
    const tmove = (e: TouchEvent) => {
      if (!m.current.phone) return;
      const y = e.touches[0].clientY;
      if (!decided) {
        const dy = y - startY;
        if (Math.abs(dy) < 6) return;
        const s = m.current;
        const top = s.heights.length - 1;
        decided = (dy < 0 && s.snap < top) || (dy > 0 && body.scrollTop <= 0) ? "sheet" : "scroll";
        if (decided === "sheet") begin(startY);
      }
      if (decided === "sheet") {
        e.preventDefault();
        move(y);
      }
    };
    const tend = () => {
      if (decided === "sheet") end();
      decided = null;
    };
    body.addEventListener("touchstart", start, { passive: true });
    body.addEventListener("touchmove", tmove, { passive: false });
    body.addEventListener("touchend", tend);
    body.addEventListener("touchcancel", tend);
    return () => {
      body.removeEventListener("touchstart", start);
      body.removeEventListener("touchmove", tmove);
      body.removeEventListener("touchend", tend);
      body.removeEventListener("touchcancel", tend);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While typing, keep the field a little above the keyboard: on focus, while the keyboard slides in
  // (the screen resizes), and as the text grows. A field that already sits clear of it stays where it is.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const vv = window.visualViewport;
    let raf = 0;
    const keep = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || !body.contains(el)) return;
        if (!el.matches("input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, [contenteditable]"))
          return;
        // The part of the list that can be seen: inside the sheet, above the keyboard and the screen's edge.
        const view = body.getBoundingClientRect();
        const top = Math.max(view.top, vv?.offsetTop ?? 0) + TOP_GAP;
        const bottom = Math.min(view.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight) - TYPING_GAP;
        const r = el.getBoundingClientRect();
        let dy = 0;
        if (r.height > bottom - top) dy = r.top - top; // taller than the space: show where it starts
        else if (r.bottom > bottom) dy = r.bottom - bottom;
        else if (r.top < top) dy = r.top - top;
        if (Math.abs(dy) > 1) body.scrollBy({ top: dy, behavior: "smooth" });
      });
    };
    // A short wait on focus lets the keyboard start opening (and the browser's own scroll run) first.
    const onFocus = () => setTimeout(keep, 60);
    body.addEventListener("focusin", onFocus);
    body.addEventListener("input", keep);
    vv?.addEventListener("resize", keep);
    window.addEventListener("resize", keep);
    return () => {
      cancelAnimationFrame(raf);
      body.removeEventListener("focusin", onFocus);
      body.removeEventListener("input", keep);
      vv?.removeEventListener("resize", keep);
      window.removeEventListener("resize", keep);
    };
  }, []);

  // Fade the top edge once the body scrolls.
  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    e.currentTarget.toggleAttribute("data-scrolled", e.currentTarget.scrollTop > 2);
  }

  function onHandleKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowUp") settle(m.current.snap + 1);
    else if (e.key === "ArrowDown") settle(m.current.snap - 1);
    else return;
    e.preventDefault();
  }

  function onHandleClick() {
    const top = snaps.length - 1;
    settle(m.current.snap === top ? initialSnap : top);
  }

  const style = {
    "--sheet-max": cssLen(snaps[snaps.length - 1]),
    "--sheet-init": cssLen(snaps[initialSnap]),
  } as CSSProperties;

  return (
    <aside ref={panelRef} className={`sheet ${className}`} style={style} aria-label={label} data-snap={snap}>
      <div ref={headRef} className="sheet__head">
        {isPhone && snaps.length > 1 && (
          <button
            type="button"
            className="sheet__handle"
            aria-label="Resize sheet"
            aria-description="Arrow keys move between sizes"
            onClick={onHandleClick}
            onKeyDown={onHandleKey}
          >
            <span />
          </button>
        )}
        {header}
      </div>
      <div ref={bodyRef} className="sheet__body" onScroll={onScroll}>
        {children}
      </div>
      {footer && <div className="sheet__foot">{footer}</div>}
    </aside>
  );
});

export default Sheet;
