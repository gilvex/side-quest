"use client";

import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import type { MapPin } from "./QuestMap";
import { TypeIcon } from "./icons";

interface Props {
  /** Stable id for this place, used to label the list. */
  id: string;
  pins: MapPin[];
  selectedId?: string | null;
  onPick: (id: string) => void;
  /** "alone": nothing picked yet, so the list stands in for the quest card. "attached": sits on top of the open card. */
  variant: "alone" | "attached";
}

/** The quests at one place on the map, to pick from. */
export default function SpotList({ id, pins, selectedId, onPick, variant }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  const n = pins.length;
  const labelId = `spot-${id}`;

  // Keep the open quest visible when the list scrolls. Only the list moves, never the page.
  useLayoutEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !item) return;
    const top = item.offsetTop - list.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top + item.offsetHeight - list.clientHeight;
  }, [selectedId]);

  const items = (
    <Scroller listRef={listRef} labelId={labelId}>
      {pins.map((p) => {
        const on = p.id === selectedId;
        return (
          <li key={p.id}>
            <button
              type="button"
              className={`spot__item${on ? " spot__item--on" : ""}${p.done ? " spot__item--done" : ""}`}
              aria-current={on ? "true" : undefined}
              // Picking the one already open does nothing; the pin itself hides the card.
              onClick={() => !on && onPick(p.id)}
            >
              <TypeIcon type={p.type} size={15} />
              <span className="spot__title">{p.title ?? "Quest"}</span>
              {p.sub && <span className="spot__sub">{p.sub}</span>}
              {p.badge && <span className={`badge ${p.badge.cls}`}>{p.badge.text}</span>}
            </button>
          </li>
        );
      })}
    </Scroller>
  );

  if (variant === "attached") {
    return (
      <div className="spot spot--attached">
        <p className="spot__label" id={labelId}>
          {n} quests here
        </p>
        {items}
      </div>
    );
  }

  return (
    <div className="card spot spot--alone">
      <div className="card__head">
        <span className="spot__count" aria-hidden>
          {n}
        </span>
        <h2 className="card__title" id={labelId}>
          {n} quests here
        </h2>
      </div>
      <p className="spot__hint">Pick one to see it.</p>
      {items}
    </div>
  );
}

/**
 * A list that scrolls natively (wheel, touch, keys) but draws its own square scrollbar:
 * the native one is hidden, and the thumb can be dragged or the track tapped to page.
 */
function Scroller({
  listRef,
  labelId,
  children,
}: {
  listRef: React.RefObject<HTMLUListElement | null>;
  labelId: string;
  children: React.ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; top: number; ratio: number } | null>(null);

  // Size and place the thumb straight on the DOM, so scrolling never re-renders.
  useLayoutEffect(() => {
    const list = listRef.current;
    const wrap = wrapRef.current;
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!list || !wrap || !rail || !thumb) return;

    const update = () => {
      const { scrollTop, scrollHeight, clientHeight } = list;
      const max = scrollHeight - clientHeight;
      const overflow = max > 1;
      wrap.toggleAttribute("data-overflow", overflow);
      wrap.toggleAttribute("data-top", scrollTop > 1);
      wrap.toggleAttribute("data-end", scrollTop >= max - 1);
      if (!overflow) return;
      const railH = rail.clientHeight;
      const h = Math.max(22, (clientHeight / scrollHeight) * railH);
      thumb.style.height = `${h}px`;
      thumb.style.transform = `translateY(${(scrollTop / max) * (railH - h)}px)`;
    };

    update();
    list.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(list);
    // Rows come and go as quests change; the list itself may not resize when capped.
    const mo = new MutationObserver(update);
    mo.observe(list, { childList: true, subtree: true });
    return () => {
      list.removeEventListener("scroll", update);
      ro.disconnect();
      mo.disconnect();
    };
  }, [listRef]);

  function onThumbDown(e: ReactPointerEvent<HTMLDivElement>) {
    const list = listRef.current;
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!list || !rail || !thumb) return;
    e.preventDefault();
    e.stopPropagation();
    const room = rail.clientHeight - thumb.offsetHeight;
    drag.current = {
      y: e.clientY,
      top: list.scrollTop,
      ratio: room > 0 ? (list.scrollHeight - list.clientHeight) / room : 0,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    wrapRef.current?.setAttribute("data-drag", "");
  }

  function onThumbMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const list = listRef.current;
    if (!d || !list) return;
    list.scrollTop = d.top + (e.clientY - d.y) * d.ratio;
  }

  function onThumbUp() {
    drag.current = null;
    wrapRef.current?.removeAttribute("data-drag");
  }

  // Tapping the track above or below the thumb pages that way.
  function onRailDown(e: ReactPointerEvent<HTMLDivElement>) {
    const list = listRef.current;
    const thumb = thumbRef.current;
    if (!list || !thumb || e.target === thumb) return;
    const above = e.clientY < thumb.getBoundingClientRect().top;
    list.scrollBy({ top: (above ? -1 : 1) * list.clientHeight * 0.9, behavior: "smooth" });
  }

  return (
    <div ref={wrapRef} className="spot__scroll">
      <ul ref={listRef} className="spot__list" aria-labelledby={labelId}>
        {children}
      </ul>
      <div ref={railRef} className="spot__rail" aria-hidden onPointerDown={onRailDown}>
        <div
          ref={thumbRef}
          className="spot__thumb"
          onPointerDown={onThumbDown}
          onPointerMove={onThumbMove}
          onPointerUp={onThumbUp}
          onPointerCancel={onThumbUp}
        />
      </div>
    </div>
  );
}
