"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { ViewTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { questMapStyle } from "@/lib/mapStyle";
import type { LatLng, QuestType } from "@/lib/types";
import { TypeIcon } from "./icons";
import SpotList from "./SpotList";

const DEFAULT_CENTER: LatLng = { lat: 25.7907, lng: -80.13 }; // Miami Beach, until someone has looked around

/** Where the map was last left, on this device, so a reopened app or page starts there. */
const VIEW_KEY = "sq:map-view";
type SavedView = { lat: number; lng: number; zoom: number };

function savedView(): SavedView | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
    if (v && [v.lat, v.lng, v.zoom].every(Number.isFinite) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180) {
      return {
        lat: v.lat,
        lng: v.lng,
        zoom: Math.min(20, Math.max(1, v.zoom)),
      };
    }
  } catch {}
  return null;
}

function saveView(map: MLMap) {
  const c = map.getCenter();
  const v: SavedView = {
    lat: +c.lat.toFixed(5),
    lng: +c.lng.toFixed(5),
    zoom: +map.getZoom().toFixed(2),
  };
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(v));
  } catch {}
}

export interface MapPin extends LatLng {
  id: string;
  type: QuestType;
  /** Drawn faded, e.g. completed quests. */
  done?: boolean;
  /** For the list shown when several quests share a spot. */
  title?: string;
  sub?: string;
  badge?: { text: string; cls: string };
}

interface Props {
  pins: MapPin[];
  selectedId?: string | null;
  /** Card shown beside the selected pin. */
  card?: ReactNode;
  /** Makes the map pickable: a tap reports the spot. */
  onPick?: (p: LatLng) => void;
  onPinClick?: (id: string) => void;
  /** Clear the selection, e.g. when a list of quests at another spot opens. */
  onClear?: () => void;
  /** Bump to fly to the selected pin. */
  flyKey?: number;
  /** Bump to fit all pins in view. */
  fitKey?: number;
  /** Cinematic zoom-in to the selected pin on load. */
  intro?: boolean;
  hint?: string;
  /** Skip the card on narrow maps (where it would dock over the map). */
  cardOnlyWhenWide?: boolean;
}

/** Quests closer together than this share one pin: they're at the same spot. */
const SAME_SPOT_M = 15;

/** One place on the map and the quests there, in list order. */
interface Spot {
  /** The first quest's id; stable while that quest stays first. */
  key: string;
  lat: number;
  lng: number;
  pins: MapPin[];
}

function metersBetween(a: LatLng, b: LatLng) {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function groupSpots(pins: MapPin[]): Spot[] {
  const spots: Spot[] = [];
  for (const p of pins) {
    const spot = spots.find((s) => metersBetween(s, p) <= SAME_SPOT_M);
    if (spot) spot.pins.push(p);
    else spots.push({ key: p.id, lat: p.lat, lng: p.lng, pins: [p] });
  }
  return spots;
}

/**
 * One map for the whole app. Pages come and go, but the map (its WebGL canvas, style and loaded tiles)
 * is kept and moved into whichever page shows it, so switching pages never starts from a blank map.
 */
interface Owner {
  /** The showing page's latest props. */
  current: { onPick?: (p: LatLng) => void };
  /** Runs once the map's style has loaded. */
  onLoad: (map: MLMap) => void;
}
const shared: {
  el: HTMLDivElement | null;
  lib: Promise<{ map: MLMap; Marker: typeof Marker }> | null;
  loaded: boolean;
  /** The map first opened at a saved view, so the first page shouldn't reframe it. */
  fromSaved: boolean;
  owner: Owner | null;
} = { el: null, lib: null, loaded: false, fromSaved: false, owner: null };

function sharedMap(start: { center: LatLng; zoom: number }) {
  shared.lib ??= import("maplibre-gl").then(({ Map, Marker, AttributionControl, setWorkerUrl, getVersion }) => {
    setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${getVersion()}`);
    let map: MLMap;
    try {
      map = new Map({
        container: shared.el!,
        style: questMapStyle(),
        center: [start.center.lng, start.center.lat],
        zoom: start.zoom,
        attributionControl: false,
        pitchWithRotate: false,
        dragRotate: false,
      });
    } catch (err) {
      shared.lib = null; // let a later page try again
      throw err;
    }
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");
    map.touchZoomRotate.disableRotation();
    // Like an open quest card, an open list stays put on taps elsewhere; only its pin closes it.
    map.on("click", (e) => shared.owner?.current.onPick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    // On small maps keep the credits collapsed to their (i) button; a tap expands them.
    // MapLibre expands them once when attribution data first arrives, so undo that one time.
    const collapseCredits = () => {
      const el = map.getContainer().querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show");
      if (!el) return;
      if (docked(map)) {
        el.classList.remove("maplibregl-compact-show");
        el.removeAttribute("open");
      }
      map.off("styledata", collapseCredits);
      map.off("sourcedata", collapseCredits);
    };
    map.on("styledata", collapseCredits);
    map.on("sourcedata", collapseCredits);
    map.on("load", () => {
      shared.loaded = true;
      shared.owner?.onLoad(map);
    });
    map.on("moveend", () => saveView(map));
    return { map, Marker };
  });
  return shared.lib;
}

/** Below this map width the card docks along the bottom instead of sitting beside the pin. */
const NARROW = 560;

/** Visible height of the phone drawer over the map (set by <Sheet> as --sheet-h). */
function coverOf(el: HTMLElement) {
  return parseFloat(getComputedStyle(el).getPropertyValue("--sheet-h")) || 0;
}
const drawerCover = (map: MLMap) => coverOf(map.getContainer());

/** Dock the card along the bottom when the map is narrow or a drawer sits over it. */
const dockedEl = (el: HTMLElement) => el.clientWidth < NARROW || coverOf(el) > 0;
const docked = (map: MLMap) => dockedEl(map.getContainer());

/** Height of whatever covers the bottom of the map: the docked card (which sits on the drawer) or the drawer. */
function bottomCover(map: MLMap) {
  const root = map.getContainer().parentElement;
  const sheet = root?.querySelector<HTMLElement>(".questmap__sheet");
  return sheet ? map.getContainer().clientHeight - sheet.offsetTop : drawerCover(map);
}

/** Camera offset that keeps the pin and its card in view together. */
function cardOffset(map: MLMap): [number, number] {
  const w = map.getContainer().clientWidth;
  if (docked(map)) return [0, 28 - bottomCover(map) / 2]; // center the pin in the space above the docked card
  const card = map.getContainer().querySelector(".qm__card");
  const span = 58 + (card?.clientWidth ?? 330); // pin-to-card gap + card width
  const pinX = Math.max(36, (w - span) / 2);
  return [pinX - w / 2, 40];
}

export default function QuestMap({
  pins,
  selectedId,
  card,
  onPick,
  onPinClick,
  onClear,
  flyKey,
  fitKey,
  intro,
  hint,
  cardOnlyWhenWide,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markerClassRef = useRef<typeof Marker | null>(null);
  const markersRef = useRef(new Map<string, Marker>());
  const spots = useMemo(() => groupSpots(pins), [pins]);
  // A place with several quests opens as a list first; the card shows once one is picked.
  const [listKey, setListKey] = useState<string | null>(null);
  const [seenSel, setSeenSel] = useState(selectedId);
  if (seenSel !== selectedId) {
    setSeenSel(selectedId);
    if (selectedId) setListKey(null); // something got picked, here or from the drawer
  }
  const latest = useRef({ pins, spots, selectedId, onPick, onPinClick, onClear, listKey });
  const [els, setEls] = useState<Record<string, HTMLElement>>({});
  const [ready, setReady] = useState(() => shared.loaded);
  const [failed, setFailed] = useState(false);
  const [mapVersion, setMapVersion] = useState(0);
  const [narrow, setNarrow] = useState(false);

  latest.current = { pins, spots, selectedId, onPick, onPinClick, onClear, listKey };

  const selected = pins.find((p) => p.id === selectedId) ?? null;
  const selectedSpot = spots.find((s) => s.pins.some((p) => p.id === selectedId)) ?? null;
  const listSpot = (!selected && spots.find((s) => s.key === listKey && s.pins.length > 1)) || null;
  const activeSpot = selectedSpot ?? listSpot;

  function fitAll(map: MLMap, animate: boolean) {
    const list = latest.current.pins;
    if (!list.length) return;
    if (list.length === 1) {
      map.easeTo({
        center: [list[0].lng, list[0].lat],
        zoom: 14,
        offset: [0, -drawerCover(map) / 2],
        duration: animate ? 900 : 0,
      });
      return;
    }
    const lngs = list.map((p) => p.lng);
    const lats = list.map((p) => p.lat);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      {
        padding:
          docked(map)
            ? { top: 60, bottom: 50 + drawerCover(map), left: 40, right: 40 }
            : { top: 90, bottom: 90, left: 70, right: 260 },
        maxZoom: 15,
        duration: animate ? 900 : 0,
      },
    );
  }

  /** Frames the map for this page: the opened quest, else (on a first visit) all pins, else where it was left. */
  function frame(map: MLMap, first: boolean) {
    const { pins: p, selectedId: sel } = latest.current;
    const target = p.find((x) => x.id === sel);
    if (intro && target) {
      map.flyTo({
        center: [target.lng, target.lat],
        zoom: 15.4,
        offset: cardOffset(map),
        duration: 3200,
        curve: 1.6,
        essential: true,
      });
    } else if (target) {
      map.easeTo({
        center: [target.lng, target.lat],
        offset: cardOffset(map),
        duration: 0,
      });
    } else if (first && p.length && !shared.fromSaved) {
      fitAll(map, false);
    }
  }

  // Move the shared map into this page (creating it the first time). A layout effect, so it is in
  // place before the page transition takes its picture of the new page.
  useLayoutEffect(() => {
    const wrap = wrapRef.current!;
    const el = (shared.el ??= Object.assign(document.createElement("div"), { className: "questmap__canvas" }));
    wrap.prepend(el);
    containerRef.current = el;
    const markers = markersRef.current;
    const owner: Owner = {
      get current() {
        return latest.current;
      },
      onLoad(map) {
        setReady(true);
        frame(map, true);
      },
    };
    shared.owner = owner;

    let cancelled = false;
    const reused = !!shared.lib;
    const { pins: startPins, selectedId: startSel } = latest.current;
    const focus = startPins.find((p) => p.id === startSel);
    // A quest being opened wins; otherwise pick up where the map was left last time.
    const saved = focus ? null : savedView();
    if (!reused) shared.fromSaved = !!saved;
    const center = focus ?? saved ?? startPins[0] ?? DEFAULT_CENTER;
    const zoom = saved ? saved.zoom : intro ? 10.5 : startPins.length ? 14 : 12.5;

    sharedMap({ center, zoom }).then(
      ({ map, Marker }) => {
        if (cancelled) return;
        markerClassRef.current = Marker;
        mapRef.current = map;
        if (reused) {
          map.resize();
          if (shared.loaded) frame(map, false);
        }
        setMapVersion((n) => n + 1); // run the marker sync now that the map is here
      },
      () => !cancelled && setFailed(true),
    );

    return () => {
      cancelled = true;
      markers.forEach((m) => m.remove());
      markers.clear();
      mapRef.current?.stop(); // don't carry this page's fly-to into the next one
      mapRef.current = null;
      if (shared.owner === owner) shared.owner = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync markers with spots: one marker per place, however many quests are there.
  const spotKey = spots.map((s) => `${s.key}:${s.lat}:${s.lng}`).join("|");
  useEffect(() => {
    const map = mapRef.current;
    const MarkerClass = markerClassRef.current;
    if (!map || !MarkerClass) return;
    const markers = markersRef.current;
    const next: Record<string, HTMLElement> = {};
    const keys = new Set(spots.map((s) => s.key));

    for (const [key, m] of markers) {
      if (!keys.has(key)) {
        m.remove();
        markers.delete(key);
      }
    }
    for (const s of spots) {
      let m = markers.get(s.key);
      if (!m) {
        const el = document.createElement("div");
        el.className = "qm";
        const key = s.key;
        // The card lives inside the marker: dragging, scrolling or tapping it must not pan, zoom or reach the map.
        const inCard = (e: Event) => !!(e.target as Element).closest(".qm__card");
        for (const type of ["mousedown", "touchstart", "wheel", "dblclick"]) {
          el.addEventListener(type, (e) => inCard(e) && e.stopPropagation(), { passive: true });
        }
        el.addEventListener("click", (e) => {
          if (inCard(e)) {
            e.stopPropagation();
            return;
          }
          const { onPinClick: onClick, onClear: clear, spots: all, selectedId: sel, listKey: openList } = latest.current;
          const spot = all.find((x) => x.key === key);
          if (!onClick || !spot) return;
          e.stopPropagation();
          // Tapping the open spot closes it: passing its open quest hides that quest.
          const open = spot.pins.find((p) => p.id === sel);
          if (open) {
            setListKey(null);
            onClick(open.id);
          } else if (spot.pins.length === 1) {
            setListKey(null);
            onClick(spot.pins[0].id);
          } else if (openList === key) {
            setListKey(null);
          } else {
            // Several quests here: list them, and let go of a quest open elsewhere.
            if (sel) {
              if (clear) clear();
              else onClick(sel);
            }
            setListKey(key);
          }
        });
        m = new MarkerClass({ element: el, anchor: "bottom" }).setLngLat([s.lng, s.lat]).addTo(map);
        markers.set(s.key, m);
      } else {
        m.setLngLat([s.lng, s.lat]);
      }
      next[s.key] = m.getElement();
    }
    setEls(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotKey, mapVersion]);

  // Track whether the map is narrow enough to dock the card (measured before paint so the wrong card never flashes).
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setNarrow(dockedEl(el));
    const ro = new ResizeObserver(() => setNarrow(dockedEl(el)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Bring an opened list into view beside (or above) its pin, once it has rendered and can be measured.
  useEffect(() => {
    const map = mapRef.current;
    const spot = latest.current.spots.find((s) => s.key === listKey);
    if (!map || !spot) return;
    map.easeTo({
      center: [spot.lng, spot.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      offset: cardOffset(map),
      duration: 700,
      essential: true,
    });
  }, [listKey]);

  // Keep the selected marker on top.
  const selectedKey = activeSpot?.key;
  useEffect(() => {
    for (const [key, m] of markersRef.current) {
      const el = m.getElement();
      el.style.zIndex = key === selectedKey ? "2" : "";
      el.classList.toggle("qm--selected", key === selectedKey);
    }
  }, [selectedKey, els]);

  // Fly to the selected pin when asked.
  useEffect(() => {
    const map = mapRef.current;
    const p = latest.current.pins.find((x) => x.id === latest.current.selectedId);
    if (!map || !p || !flyKey) return;
    map.flyTo({
      center: [p.lng, p.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      offset: cardOffset(map),
      duration: 1200,
      essential: true,
    });
  }, [flyKey]);

  // Fit all pins when asked.
  useEffect(() => {
    if (mapRef.current && fitKey) fitAll(mapRef.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  if (failed) {
    return (
      <div className="nomap">
        <p>This browser can&apos;t draw the map. Turn on hardware acceleration (WebGL) and reload.</p>
      </div>
    );
  }

  // Named only while a page switch runs: the leaving and arriving pages' maps pair up and hold still
  // (see .map-stay in globals.css). A permanent view-transition-name would stop the canvas showing redraws.
  const stay = { "nav-forward": "map-stay", "nav-back": "map-stay", default: "none" };

  return (
    <ViewTransition name="questmap" share={stay} enter="none" exit="none" update="none" default="none">
      <div ref={wrapRef} className={`questmap${onPick ? " questmap--pick" : ""}${narrow ? " questmap--narrow" : ""}`}>
        {!ready && <div className="questmap__loading">Loading your map…</div>}
        {hint && ready && <div className="questmap__hint">{hint}</div>}
        {spots.map((s) => {
          const el = els[s.key];
          if (!el) return null;
          const isSel = s === activeSpot;
          // Show the open quest's icon, else the first one still to do.
          const shown = (isSel && selected) || s.pins.find((p) => !p.done) || s.pins[0];
          const done = s.pins.every((p) => p.done);
          const count = s.pins.length;
          return createPortal(
            <>
              <div
                className={`qm__pin${done ? " qm__pin--done" : ""}${onPinClick ? " qm__pin--click" : ""}`}
                aria-label={count > 1 ? `${count} quests here` : undefined}
              >
                {(isSel || pins.length === 1) && <span className="qm__pulse" />}
                <svg viewBox="0 0 44 56" className="qm__drop" aria-hidden>
                  <path d="M22 54C22 54 41 33.5 41 21A19 19 0 0 0 3 21C3 33.5 22 54 22 54Z" />
                </svg>
                <span className="qm__icon">
                  <TypeIcon type={shown.type} size={18} />
                </span>
                {count > 1 && (
                  <span className="qm__count" aria-hidden>
                    {count}
                  </span>
                )}
              </div>
              {s === selectedSpot && card && !narrow && (
                <div className="qm__card">
                  {count > 1 && onPinClick && (
                    <SpotList id={s.key} pins={s.pins} selectedId={selectedId} onPick={onPinClick} variant="attached" />
                  )}
                  {card}
                </div>
              )}
              {s === listSpot && onPinClick && !narrow && (
                <div className="qm__card">
                  <SpotList id={s.key} pins={s.pins} onPick={onPinClick} variant="alone" />
                </div>
              )}
            </>,
            el,
            s.key,
          );
        })}
        {narrow && selected && card && !cardOnlyWhenWide && (
          <div className="questmap__sheet" key={selected.id}>
            {selectedSpot && selectedSpot.pins.length > 1 && onPinClick && (
              <SpotList
                id={selectedSpot.key}
                pins={selectedSpot.pins}
                selectedId={selectedId}
                onPick={onPinClick}
                variant="attached"
              />
            )}
            {card}
          </div>
        )}
        {narrow && listSpot && onPinClick && !cardOnlyWhenWide && (
          <div className="questmap__sheet" key={`list-${listSpot.key}`}>
            <SpotList id={listSpot.key} pins={listSpot.pins} onPick={onPinClick} variant="alone" />
          </div>
        )}
      </div>
    </ViewTransition>
  );
}
