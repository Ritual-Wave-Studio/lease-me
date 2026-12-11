import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef } from "react";
import type { Zones } from "@leaseme/shared";

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: "anchor" | "card" | "poi";
  active?: boolean;
}

export interface MapViewProps {
  pins: MapPin[];
  zones?: Zones | null;
  showBlue?: boolean;
  /** Anillos de minutos a pie alrededor de un punto. */
  rings?: { lat: number; lng: number; minutes: number[] } | null;
  routes?: GeoJSON.LineString[];
  /** Centra el mapa aquí cuando cambia. */
  focus?: { lat: number; lng: number; zoom: number } | null;
  onMapClick?: (p: { lat: number; lng: number }) => void;
  onPinClick?: (id: string) => void;
}

maplibregl.setWorkerUrl(workerUrl);

/** Fondo liso, para demos sin red: VITE_MAP_STYLE=blank. */
const BLANK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#EFEDE6" } }],
};
const configured = import.meta.env.VITE_MAP_STYLE as string | undefined;
const STYLE: string | maplibregl.StyleSpecification =
  configured === "blank" ? BLANK_STYLE : (configured ?? "https://tiles.openfreemap.org/styles/positron");
const CDMX: [number, number] = [-99.1332, 19.4326];
const GOLD = "#F5B83D";
const BLUE = "#3D7BF5";
const VIOLET = "#5B3DF5";
const WALK_METERS_PER_MIN = 80;

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

const feature = (geometry: GeoJSON.Geometry | null | undefined): GeoJSON.Feature[] =>
  geometry ? [{ type: "Feature", properties: {}, geometry }] : [];

/** Círculo de `meters` de radio como polígono de 48 lados. */
function circle(lat: number, lng: number, meters: number): GeoJSON.Polygon {
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return { type: "Polygon", coordinates: [ring] };
}

const SOURCES = ["blue", "gold", "rings", "routes"] as const;

function addLayers(map: maplibregl.Map) {
  for (const id of SOURCES) map.addSource(id, { type: "geojson", data: collection([]) });
  map.addLayer({ id: "blue-fill", type: "fill", source: "blue", paint: { "fill-color": BLUE, "fill-opacity": 0.35 } });
  map.addLayer({ id: "blue-line", type: "line", source: "blue", paint: { "line-color": BLUE, "line-width": 2 } });
  map.addLayer({ id: "gold-fill", type: "fill", source: "gold", paint: { "fill-color": GOLD, "fill-opacity": 0.35 } });
  map.addLayer({ id: "gold-line", type: "line", source: "gold", paint: { "line-color": GOLD, "line-width": 2.5 } });
  map.addLayer({
    id: "rings-line",
    type: "line",
    source: "rings",
    paint: { "line-color": VIOLET, "line-width": 1.5, "line-dasharray": [2, 2] },
  });
  map.addLayer({
    id: "routes-line",
    type: "line",
    source: "routes",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": VIOLET, "line-width": 4 },
  });
}

export function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const latest = useRef(props);
  latest.current = props;

  const { pins, zones, showBlue = true, rings, routes, focus } = props;
  const focusKey = focus ? `${focus.lat},${focus.lng},${focus.zoom}` : "";

  useEffect(() => {
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current!,
        style: STYLE,
        center: CDMX,
        zoom: 11,
        attributionControl: { compact: true },
      });
    } catch {
      // Sin WebGL no hay mapa, pero el panel lateral sigue funcionando.
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.on("load", () => {
      addLayers(map);
      mapRef.current = map;
      draw(map, latest.current);
      const f = latest.current.focus;
      if (f) map.jumpTo({ center: [f.lng, f.lat], zoom: f.zoom });
    });
    map.on("click", (e) => latest.current.onMapClick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (mapRef.current) draw(mapRef.current, latest.current);
  }, [zones, showBlue, rings, routes]);

  useEffect(() => {
    const f = latest.current.focus;
    if (mapRef.current && f) mapRef.current.easeTo({ center: [f.lng, f.lat], zoom: f.zoom, duration: 600 });
  }, [focusKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    drawPins(map, markers.current, latest.current);
  }, [pins]);

  function draw(map: maplibregl.Map, p: MapViewProps) {
    const set = (id: (typeof SOURCES)[number], features: GeoJSON.Feature[]) =>
      (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(collection(features));
    set("gold", feature(p.zones?.gold));
    set("blue", (p.showBlue ?? true) ? feature(p.zones?.blue) : []);
    set(
      "rings",
      p.rings
        ? p.rings.minutes.flatMap((m) => feature(circle(p.rings!.lat, p.rings!.lng, m * WALK_METERS_PER_MIN)))
        : [],
    );
    set("routes", (p.routes ?? []).flatMap((r) => feature(r)));
    drawPins(map, markers.current, p);
  }

  return <div ref={container} className="map" role="application" aria-label="Mapa" />;
}

function drawPins(map: maplibregl.Map, markers: maplibregl.Marker[], p: MapViewProps) {
  for (const m of markers.splice(0)) m.remove();
  for (const pin of p.pins) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `pin pin--${pin.kind}${pin.active ? " pin--active" : ""}`;
    el.textContent = pin.label;
    el.title = pin.label;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      p.onPinClick?.(pin.id);
    });
    markers.push(new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([pin.lng, pin.lat]).addTo(map));
  }
}
