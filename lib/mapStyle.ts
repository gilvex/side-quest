import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

/**
 * A flat, saturated "game radar" look over OpenFreeMap's OpenMapTiles vector tiles.
 * Free, no API key: https://openfreemap.org
 */
const C = {
  land: "#d8dbe6",
  block: "#cdd1de",
  building: "#bfc4d4",
  buildingLine: "#afb4c7",
  water: "#2f8fca",
  waterLabel: "#e6f5ff",
  park: "#6fb36b",
  grass: "#86c27a",
  sand: "#ecd58c",
  road: "#ffffff",
  roadMajor: "#fbeaa8",
  motorway: "#f5cf62",
  casing: "#aeb3c6",
  rail: "#9097ad",
  label: "#1b2038",
  halo: "#ffffff",
};

const name: ExpressionSpecification = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];

const classIn = (...classes: string[]): ExpressionSpecification => [
  "match",
  ["get", "class"],
  classes,
  true,
  false,
];

const width = (stops: [number, number][]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.5], ["zoom"], ...stops.flat()] as ExpressionSpecification;

export function questMapStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": C.land } },
      {
        id: "landuse-urban",
        type: "fill",
        source: "omt",
        "source-layer": "landuse",
        filter: classIn("residential", "commercial", "industrial", "retail"),
        paint: { "fill-color": C.block, "fill-opacity": 0.6 },
      },
      {
        id: "landcover-green",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: classIn("grass", "wood", "forest", "wetland", "farmland"),
        paint: { "fill-color": C.grass, "fill-opacity": 0.75 },
      },
      {
        id: "landcover-sand",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: classIn("sand"),
        paint: { "fill-color": C.sand },
      },
      {
        id: "park",
        type: "fill",
        source: "omt",
        "source-layer": "park",
        paint: { "fill-color": C.park, "fill-opacity": 0.85 },
      },
      {
        id: "landuse-green",
        type: "fill",
        source: "omt",
        "source-layer": "landuse",
        filter: classIn("cemetery", "pitch", "stadium", "golf"),
        paint: { "fill-color": C.park, "fill-opacity": 0.7 },
      },
      {
        id: "water",
        type: "fill",
        source: "omt",
        "source-layer": "water",
        paint: { "fill-color": C.water },
      },
      {
        id: "waterway",
        type: "line",
        source: "omt",
        "source-layer": "waterway",
        paint: { "line-color": C.water, "line-width": width([[10, 0.5], [16, 4]]) },
      },
      {
        id: "aeroway",
        type: "fill",
        source: "omt",
        "source-layer": "aeroway",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": C.building },
      },
      {
        id: "building",
        type: "fill",
        source: "omt",
        "source-layer": "building",
        minzoom: 13,
        paint: { "fill-color": C.building, "fill-outline-color": C.buildingLine },
      },
      {
        id: "road-casing",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: classIn("motorway", "trunk", "primary", "secondary", "tertiary"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.casing, "line-width": width([[8, 1], [12, 3], [18, 26]]) },
      },
      {
        id: "road-minor",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 12,
        filter: classIn("minor", "service"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.road, "line-width": width([[12, 0.6], [15, 3], [18, 14]]) },
      },
      {
        id: "road-mid",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: classIn("secondary", "tertiary"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.road, "line-width": width([[8, 0.5], [12, 1.8], [18, 22]]) },
      },
      {
        id: "road-major",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: classIn("primary", "trunk"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.roadMajor, "line-width": width([[6, 0.6], [12, 2.2], [18, 24]]) },
      },
      {
        id: "road-motorway",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: classIn("motorway"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.motorway, "line-width": width([[5, 0.8], [12, 3], [18, 28]]) },
      },
      {
        id: "rail",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 11,
        filter: classIn("rail", "transit"),
        paint: { "line-color": C.rail, "line-width": 1.2, "line-dasharray": [3, 2] },
      },
      {
        id: "water-name",
        type: "symbol",
        source: "omt",
        "source-layer": "water_name",
        filter: ["==", ["geometry-type"], "Point"],
        layout: {
          "text-field": name,
          "text-font": ["Noto Sans Italic"],
          "text-size": 13,
        },
        paint: { "text-color": C.waterLabel, "text-halo-color": C.water, "text-halo-width": 1.2 },
      },
      {
        id: "road-name",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 14,
        filter: classIn("primary", "secondary", "tertiary", "trunk", "minor"),
        layout: {
          "text-field": name,
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "symbol-placement": "line",
        },
        paint: { "text-color": "#4a5070", "text-halo-color": C.halo, "text-halo-width": 1.4 },
      },
      {
        id: "place-minor",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        minzoom: 11,
        filter: classIn("suburb", "neighbourhood", "quarter", "island"),
        layout: {
          "text-field": name,
          "text-font": ["Noto Sans Bold"],
          "text-size": width([[11, 11], [16, 14]]),
          "text-max-width": 8,
        },
        paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 1.6 },
      },
      {
        id: "place-major",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: classIn("city", "town", "village"),
        layout: {
          "text-field": name,
          "text-font": ["Noto Sans Bold"],
          "text-size": width([[4, 12], [10, 16], [14, 22]]),
          "text-max-width": 8,
        },
        paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 2 },
      },
    ],
  };
}
